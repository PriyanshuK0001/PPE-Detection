# Architecture Document — AI-based PPE Non-Compliance Detection

**Problem statement:** #23 (Safety & Surveillance) + SAIL "AI-powered PPE Detection System for Worker Compliance and Safety"
**Objective:** Real-time detection of PPE compliance (helmet, vest, and extensible to gloves/goggles/boots) from CCTV streams, with alerts, dashboards, and high-risk zone heatmaps.

**Architecture decisions (locked):**
- Database: **MongoDB** (semi-structured, high-frequency alert/detection events — time-series friendly).
- Production deployment: **Hybrid (edge inference + cloud dashboard)**.
- PoC inference: **CPU, single/few camera streams** — documented as scalable to GPU server / edge (Jetson).
- App layer: **Python FastAPI backend + React frontend + MongoDB.** Because the CV model is Python, the backend is consolidated into a single FastAPI service (inference + API + persistence + realtime) rather than a separate Node/Express tier — one runtime, no extra network hop, model runs in-process. (This is the one project that diverges from the MERN convention used by ESG and Rake tracking, for exactly this reason.)

---

## 1. Technical Details (Local PoC Setup)

The PoC runs entirely on one developer machine (CPU only). A **single Python FastAPI backend** owns inference, persistence, and realtime; the React app is the only other process.

```
[Video source]            [Python FastAPI backend (single service)]      [Frontend]
 webcam / sample      ->   YOLOv8 (CPU) + OpenCV  (in-process)       ->   React dashboard
 CCTV .mp4 clip            frame sampling + PPE compliance rules           (live feed,
                           -> persist events to MongoDB                      alerts, KPIs,
                           -> push live events via WebSocket                 heatmap)
```

**Components**

1. **FastAPI backend (Python — single service):** captures frames from a video source, samples 2–5 FPS (CPU constraint), runs YOLOv8 detection in-process, applies compliance rules (person bbox ↔ helmet/vest overlap), persists detection events to MongoDB, and pushes live events to the dashboard over a WebSocket. No separate API tier — inference and API are the same service.
2. **Dashboard (React):** live annotated feed (MJPEG stream), alert feed, compliance KPIs, zone heatmap. Talks to FastAPI over REST + WebSocket (events) and an MJPEG endpoint (video).

**Key library & performance choices (PoC-accelerating):**

- **`supervision` (Roboflow)** for all detection post-processing — box/zone annotators, polygon zones, line-crossing, and detection filtering. Replaces hand-written OpenCV drawing and person↔PPE association boilerplate, and makes the demo look polished with far less code.
- **ByteTrack** (via `supervision` / Ultralytics `model.track`) for stable per-person IDs across frames. This is what makes the "flag only if non-compliance persists ≥ N frames" debounce reliable, and is the foundation for repeat-offender/dwell analytics later.
- **OpenVINO (or ONNX Runtime) for CPU inference** — export YOLOv8 with `model.export(format="openvino")` and load the OpenVINO model. On Intel CPUs this is typically a 2–3x speedup for free, turning a sluggish 2–3 FPS demo into a smooth one. No architecture change — same model, faster runtime.
- **MJPEG `StreamingResponse`** is the simplest way to get the annotated video into the browser for a demo; the WebSocket carries only the lightweight event/alert stream.

**Why a single FastAPI backend (not Node/Express):** the CV model is Python-only, so a separate Node API would just proxy to Python — an extra runtime and network hop with no benefit. FastAPI handles REST, WebSockets, and async I/O natively, and the YOLO model stays loaded in memory in the same process.

**Local setup steps (PoC)**

```bash
# FastAPI backend (inference + API + realtime)
python -m venv venv && source venv/bin/activate
pip install ultralytics supervision opencv-python fastapi "uvicorn[standard]" \
            motor pydantic numpy python-multipart websockets openvino
# download YOLOv8 weights (or fine-tuned PPE weights), then export for fast CPU inference:
#   yolo export model=ppe.pt format=openvino
uvicorn app:app --port 8000 --reload          # REST + WebSocket + MJPEG on :8000

# MongoDB (Docker)
docker run -d -p 27017:27017 --name ppe-mongo mongo:7

# Dashboard
cd web && npm install && npm run dev           # Vite React on :5173
```

**PoC scope note:** CPU inference at 2–5 FPS on 1–2 streams is sufficient to demo. Production moves inference to a GPU server or edge devices (NVIDIA Jetson) per site, with the cloud receiving only event metadata and snapshot thumbnails (bandwidth-friendly for mines).

---

## 2. Tech Stack

| Layer | PoC | Production (Hybrid) |
|-------|-----|---------------------|
| CV model | YOLOv8n/s (Ultralytics), CPU | YOLOv8m/l on GPU, or YOLOv8n on edge (Jetson) |
| Inference runtime | **OpenVINO** (CPU) / ONNX Runtime | TensorRT (GPU/edge), OpenVINO (Intel edge) |
| Detection post-processing | **`supervision`** (annotators, zones) + **ByteTrack** | Same |
| Backend (inference + API + realtime) | **Python 3.11 + FastAPI** (single service) | FastAPI containerized; TensorRT on edge; cloud API autoscaled |
| Video ingest | OpenCV (webcam/file), MJPEG out | RTSP from CCTV/NVR, GStreamer pipeline |
| Realtime | FastAPI WebSockets (or `python-socketio`) | WebSockets / MQTT for edge→cloud event push |
| Async / workers | `asyncio` (frame loop), background tasks | Celery / RQ or async workers for heavy jobs |
| Database | MongoDB 7 (via Motor async driver) | MongoDB Atlas / replica set + time-series collections |
| Object storage | local disk (snapshots) | S3 / Azure Blob (snapshot evidence) |
| Frontend | React (Vite) + Tailwind + Recharts | Same, served via CDN |
| Auth | none (PoC) | JWT (FastAPI deps) + RBAC (site/role-based) |
| Containerization | Docker Compose | Docker + Kubernetes (cloud), edge agents |

---

## 3. Packages Used

**Python (FastAPI backend — inference + API + realtime, single service)**
- `ultralytics` — YOLOv8 detection + `model.track` (ByteTrack)
- `supervision` — detection annotators, polygon zones, line-crossing, filtering (replaces hand-rolled OpenCV/association code)
- `openvino` — fast CPU inference runtime (export target); `onnxruntime` as alternative
- `opencv-python` — frame capture, RTSP, MJPEG encoding
- `fastapi`, `uvicorn[standard]` — REST + WebSocket + MJPEG server
- `motor` — async MongoDB driver (or `pymongo` for sync); `beanie` optional ODM
- `pydantic` — request/response & event schemas
- `numpy` — geometry / IoU calculations
- `python-multipart` — snapshot/file uploads
- `websockets` (bundled via uvicorn[standard]) or `python-socketio` — realtime push
- `python-jose[cryptography]`, `passlib[bcrypt]` (prod auth — JWT/RBAC)
- (prod) `tensorrt`, `onnxruntime-gpu` — accelerated inference

**React (dashboard)**
- `react`, `react-dom`, `vite`
- native `WebSocket` API (or `socket.io-client` if `python-socketio` is used)
- `axios` — REST calls to FastAPI
- `recharts` — KPI charts
- `tailwindcss`
- `react-leaflet` (optional, for site/zone map) or a heatmap lib (`heatmap.js`)

---

## 4. Parameters (per project)

**Model / detection parameters**
- Classes: `person`, `helmet`, `no_helmet`, `vest`, `no_vest` (extensible: `gloves`, `goggles`, `boots`).
- Confidence threshold: 0.45 (tunable).
- IoU / NMS threshold: 0.5.
- Frame sampling rate: 2–5 FPS (PoC CPU, raw); higher with OpenVINO export; 15–25 FPS (GPU/edge prod).
- Person↔PPE association rule: PPE bbox center within person bbox upper region (helmet) / torso region (vest) — implemented via `supervision` zone/detection utilities.
- Tracker: ByteTrack for stable person IDs (enables reliable debounce and per-person analytics).

**Operational parameters**
- Camera/zone ID, zone risk level (low/med/high).
- Alert debounce window: e.g., flag only if non-compliance persists ≥ N consecutive sampled frames (reduces false alerts).
- Snapshot capture on violation (evidence).
- Shift/time window for reporting.

**Scale parameters (prod planning)**
- Streams per inference node, retention period for events (e.g., 90 days), snapshot retention (e.g., 30 days).

---

## 5. Dashboard Details

- **Live monitor:** annotated feed/snapshot with bounding boxes; compliant = green, violation = red.
- **Alert feed:** real-time list (timestamp, camera/zone, violation type, snapshot thumbnail).
- **Compliance KPIs:** overall compliance %, violations today, violations by type (no-helmet / no-vest), by zone, by shift.
- **Zone heatmap:** site map shaded by violation density (identifies high-risk zones).
- **Trends:** compliance % over time (line), violations by hour/shift (bar).
- **Reports:** auto-generated daily/weekly compliance report, CSV/PDF export.

---

## 6. Data to Collect

**Per detection event (stored in MongoDB)**
- `eventId`, `timestamp`, `cameraId`, `zoneId`, `zoneRisk`
- `personCount`, `violations[]` (type, confidence, bbox)
- `snapshotUrl` (evidence image)
- `complianceStatus` (compliant / non-compliant)

**Reference/master data**
- Camera registry (id, location, zone, RTSP URL).
- Zone definitions and risk levels.
- PPE policy per zone (which gear is mandatory where).

**Training data (for model improvement)**
- Labeled CCTV frames from the client's actual sites (helmet/vest/no-helmet/no-vest) — drives accuracy beyond public datasets.

---

## 7. Other Analytics (roadmap)

- **Fall / accident detection** (extends #23) — pose-based fall detection.
- **Loitering / man-down** detection (no movement for N seconds).
- **Headcount & occupancy** per zone (safety capacity).
- **Repeat-offender / crew-level compliance** scoring (with worker ID via integration).
- **Predictive risk scoring** — zones/shifts with rising violation trends flagged before incidents.
- **Foreign-object detection (#3, #13)** — same pipeline, different classes (reuse).
- **Unauthorized zone entry (#24)** — virtual fence breach using the same detector.

---

## 8. Mock Data Flow (PoC Demo)

```
1. Sample CCTV clip (or webcam) is fed to the FastAPI backend's frame loop.
2. YOLOv8 (in-process) detects persons + PPE every sampled frame.
3. Compliance rule fires -> builds a detection event (Pydantic model):
   { timestamp, cameraId:"CAM-01", zoneId:"CRUSHER-A", zoneRisk:"high",
     violations:[{type:"no_helmet", confidence:0.82, bbox:[...]}],
     snapshotUrl:"/snap/evt123.jpg", complianceStatus:"non-compliant" }
4. Same FastAPI service writes the event to MongoDB (Motor) and
   broadcasts it to connected clients over the WebSocket.
5. React dashboard updates live: red box on feed, new alert row,
   KPI counters increment, zone heatmap intensifies for CRUSHER-A.
```

**Mock data generator (for demo without a live feed):** a small script emits synthetic events at random intervals across a few cameras/zones so the dashboard, KPIs, and heatmap are fully populated even if the live model isn't running — useful as a demo-day fallback.
