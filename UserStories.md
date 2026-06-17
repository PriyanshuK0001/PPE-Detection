# PPE Detection — User Stories, Acceptance Criteria & Cursor Build Prompts

**Stack (locked):** Python 3.11 + FastAPI (single backend: inference + API + realtime) · YOLOv8 (Ultralytics) exported to OpenVINO for CPU · `supervision` + ByteTrack · MongoDB 7 (Motor async) · React (Vite) + Tailwind + Recharts · MJPEG video stream + WebSocket events.

---

## PART A — Epics, User Stories & Acceptance Criteria

### Epic E1 — Foundation & Infrastructure
**US-1.1** As a developer, I want the project scaffolded with a FastAPI backend and a React frontend so the team has a consistent base to build on.
- **AC1 (Given/When/Then):** Given a clean machine with Python 3.11, Node 20, and Docker, when I follow the README, then both backend (`:8000`) and frontend (`:5173`) start without errors.
- **AC2:** MongoDB runs via Docker and the backend connects on startup, logging a successful connection.
- **AC3:** Visiting `/health` returns `{"status":"ok","db":"connected"}`.

### Epic E2 — CV Inference Pipeline
**US-2.1** As a safety officer, I want a live annotated video feed showing detected people and PPE so I can monitor compliance in real time.
- **AC1:** Given a video source (webcam or sample `.mp4`), when inference runs, then the backend exposes an MJPEG stream at `/video` showing bounding boxes for `person`, `helmet`, `vest`.
- **AC2:** Boxes are color-coded — green = compliant person, red = violation.
- **AC3:** Inference runs at ≥ 4 FPS on CPU using the OpenVINO-exported model.

**US-2.2** As a developer, I want stable tracking IDs per person so detections are consistent across frames.
- **AC1:** Given a person moving across frames, when tracking runs, then the same person keeps the same numeric ID via ByteTrack.
- **AC2:** Each rendered box shows its track ID.

### Epic E3 — Compliance Detection & Alerting
**US-3.1** As a safety officer, I want non-compliance automatically detected so I'm not watching feeds constantly.
- **AC1:** Given a tracked person whose `helmet`/`vest` is absent (PPE box not associated within the person's region), when this persists ≥ N consecutive sampled frames (default 5), then a violation event is created.
- **AC2:** A duplicate violation for the same track ID + violation type is not re-fired within a cooldown window (default 30 s).

**US-3.2** As a safety officer, I want each violation logged with evidence so I can act and audit.
- **AC1:** Given a violation fires, when it is persisted, then a MongoDB document is stored with `eventId, timestamp, cameraId, zoneId, zoneRisk, trackId, violations[], snapshotUrl, complianceStatus`.
- **AC2:** A snapshot image of the violation frame is saved and reachable via `snapshotUrl`.
- **AC3:** The violation is pushed to all connected dashboard clients over WebSocket within 1 second.

### Epic E4 — Dashboard & Visualization
**US-4.1** As a safety manager, I want a dashboard with live feed, alert feed, and KPIs so I can assess compliance at a glance.
- **AC1:** Dashboard shows the live MJPEG feed, a live-updating alert list (timestamp, zone, type, snapshot thumbnail), and KPI tiles (overall compliance %, violations today, by type, by zone).
- **AC2:** New violations appear in the alert feed in real time without page refresh.
- **AC3:** A zone heatmap/table shows violation density per zone.
- **AC4:** Trend charts show compliance % over time and violations by hour.

### Epic E5 — Reporting & Demo Readiness
**US-5.1** As a safety manager, I want to export a compliance report so I can share it.
- **AC1:** Clicking "Export" downloads a CSV (and/or PDF) of violations for a selected date range with summary KPIs.

**US-5.2** As a demo presenter, I want a mock-event generator so the dashboard is fully populated without a live camera.
- **AC1:** Running a documented command emits synthetic violation events across multiple cameras/zones so all KPIs, charts, and the heatmap render with data.

---

## PART B — Cursor Build Prompts (sequential, copy-paste)

> Paste these into Cursor **in order**. Each prompt is self-contained. Do not skip; later prompts assume earlier ones completed. After each prompt, run the stated verification before moving on.

### Prompt 0 — Repository scaffold
```
Create a monorepo named "ppe-detection" with this structure and nothing else yet:

ppe-detection/
  backend/        # Python FastAPI service (inference + API + realtime)
  frontend/       # React + Vite + Tailwind dashboard
  docker-compose.yml   # MongoDB only
  README.md
  .gitignore

Requirements:
- Python target: 3.11. Node target: 20.
- docker-compose.yml must define one service: mongo (image mongo:7) on port 27017 with a named volume "ppe_mongo_data".
- .gitignore must cover Python (venv, __pycache__, *.pyc), Node (node_modules, dist), env files (.env), and a /backend/snapshots/ folder.
- README.md must have placeholder sections: Overview, Prerequisites, Setup, Run, Demo. Leave the steps to be filled in later prompts.
Do not add application code yet. Show me the final tree.
```

### Prompt 1 — Backend foundation (FastAPI + Mongo connection + health)
```
In ppe-detection/backend, set up a Python 3.11 FastAPI application.

1. Create requirements.txt with exactly:
   fastapi
   uvicorn[standard]
   motor
   pydantic
   pydantic-settings
   python-multipart
   ultralytics
   supervision
   opencv-python
   numpy
   openvino
2. Create app/config.py using pydantic-settings to read from .env:
   MONGO_URI (default mongodb://localhost:27017), DB_NAME (default ppe), VIDEO_SOURCE (default "0" meaning webcam; can be a file path),
   CONF_THRESHOLD (default 0.45), IOU_THRESHOLD (default 0.5), SAMPLE_FPS (default 4),
   VIOLATION_FRAMES (default 5), COOLDOWN_SECONDS (default 30), MODEL_PATH (default "models/ppe_openvino_model/").
3. Create app/db.py: an async Motor client + get_db() dependency. On startup, ping the DB.
4. Create app/main.py: FastAPI app with CORS open to http://localhost:5173, a startup event that connects to Mongo, and GET /health returning {"status":"ok","db":"connected"} (or "disconnected" on failure).
5. Create a .env.example mirroring config defaults.
6. Add run instructions for the backend to the README Setup/Run sections.

Verify: `uvicorn app.main:app --port 8000 --reload` starts and GET http://localhost:8000/health returns status ok with db connected (after `docker compose up -d mongo`).
```

### Prompt 2 — Data models & violation repository
```
In ppe-detection/backend/app, define the data layer.

1. Create app/models.py with Pydantic models:
   - Violation: { type: str (one of "no_helmet","no_vest"), confidence: float, bbox: list[float] (x1,y1,x2,y2) }
   - DetectionEvent: { eventId: str (uuid4), timestamp: datetime (UTC), cameraId: str, zoneId: str, zoneRisk: str (low|medium|high), trackId: int, violations: list[Violation], snapshotUrl: str, complianceStatus: str ("compliant"|"non-compliant") }
2. Create app/repository.py with async functions using Motor:
   - save_event(event) -> inserts into collection "events"
   - list_events(start, end, zoneId=None, limit=200) -> returns events sorted by timestamp desc
   - kpi_summary(start, end) -> returns { totalEvents, complianceRate, byType: {...}, byZone: {...}, byHour: [...] } computed via aggregation pipelines
3. Ensure an index on (timestamp) and (zoneId).
4. Add a camera/zone registry as a static config in app/zones.py: a dict of cameraId -> { zoneId, zoneRisk }. Seed with CAM-01->CRUSHER-A(high), CAM-02->LOADING-YARD(medium), CAM-03->OFFICE-GATE(low).

Verify: write a tiny script or test that inserts one DetectionEvent and reads it back via list_events.
```

### Prompt 3 — Model export helper & inference core
```
In ppe-detection/backend, add the CV inference core.

1. Create scripts/export_model.py that: downloads or loads a YOLOv8 PPE weights file (.pt) from MODEL_PATH or a provided path, and exports it to OpenVINO format using ultralytics `model.export(format="openvino")`. Print the output dir. Document that for the PoC we use a public PPE model (helmet/vest classes) and note where to drop the .pt file.
2. Create app/detector.py with a Detector class that:
   - Loads the OpenVINO model via ultralytics YOLO(MODEL_PATH).
   - Maps model class names to our canonical set: person, helmet, vest (ignore others).
   - Exposes detect(frame) -> uses model.track(..., persist=True, tracker="bytetrack.yaml") to return tracked detections wrapped in a supervision.Detections object (with tracker_id).
   - Uses CONF_THRESHOLD and IOU_THRESHOLD from config.
3. Create app/compliance.py with a function evaluate(detections) that:
   - For each tracked person, checks whether a helmet box overlaps the person's upper region and a vest box overlaps the torso region (use supervision / simple IoU + region rules).
   - Returns a list of (trackId, [violation types]) for persons missing required PPE.

Verify: a small script runs detector on one sample image and prints tracked detections and compliance evaluation.
```

### Prompt 4 — Streaming, violation state machine & WebSocket
```
In ppe-detection/backend/app, wire the live pipeline.

1. Create app/annotator.py using supervision box & label annotators: draws boxes (green for compliant person, red for violations) with track IDs, and overlays zone name + live compliance count.
2. Create app/pipeline.py with a VideoPipeline class that:
   - Opens VIDEO_SOURCE with OpenCV, samples at SAMPLE_FPS.
   - For each sampled frame: runs Detector, runs compliance.evaluate, updates a per-trackId violation counter.
   - When a trackId has a violation type for >= VIOLATION_FRAMES consecutive samples AND is outside the COOLDOWN_SECONDS window for that (trackId,type): saves a snapshot to backend/snapshots/, builds a DetectionEvent (cameraId from config, zone from zones.py), persists via repository, and broadcasts it over WebSocket.
   - Continuously produces annotated frames for the MJPEG stream.
3. In app/main.py add:
   - GET /video -> StreamingResponse of multipart/x-mixed-replace MJPEG from the pipeline's annotated frames.
   - WS /ws/events -> a ConnectionManager that broadcasts each new DetectionEvent as JSON.
   - GET /events (query: start, end, zoneId) and GET /kpis (query: start, end) using the repository.
   - GET /snapshots/{file} -> serves saved snapshot images.
   - Start the pipeline in a background task on startup; stop cleanly on shutdown.

Verify: with a sample .mp4 as VIDEO_SOURCE, open http://localhost:8000/video in a browser and see annotated frames; connect to /ws/events and see a JSON event when a no-helmet/no-vest person persists.
```

### Prompt 5 — Frontend scaffold & API client
```
In ppe-detection/frontend, create a React + Vite + TypeScript app with Tailwind.

1. Initialize Vite React-TS, install and configure tailwindcss, and install: axios, recharts.
2. Create src/api.ts with:
   - REST helpers: getEvents(params), getKpis(params) pointing to http://localhost:8000.
   - connectEvents(onEvent) -> opens a WebSocket to ws://localhost:8000/ws/events and calls onEvent(parsed) on each message, with auto-reconnect.
   - VIDEO_URL constant = http://localhost:8000/video.
3. Set up a basic layout shell: top bar "PPE Compliance Monitor", a main grid area, Tailwind dark theme.
4. Add frontend run instructions to README.

Verify: `npm run dev` serves the shell at http://localhost:5173 with no console errors.
```

### Prompt 6 — Dashboard: live feed, alert feed, KPIs
```
In ppe-detection/frontend/src, build the dashboard against the backend API.

Build these components and compose them on the main page:
1. LiveFeed: shows the MJPEG stream via <img src={VIDEO_URL}> in a bordered panel with a "LIVE" badge.
2. AlertFeed: subscribes via connectEvents; shows a scrolling list of violations (time, zoneId with risk color, violation types, and the snapshot thumbnail from snapshotUrl). Newest on top, cap at 100 items.
3. KpiTiles: on load and every 15s, calls getKpis(today) and renders tiles: Overall Compliance %, Violations Today, Top Violation Type, Highest-Risk Zone.
4. Charts (recharts): a line chart of violations by hour and a bar chart of violations by type, from the /kpis response.
5. ZonePanel: a table of zones with violation counts and a color-coded risk indicator (acts as the heatmap for the PoC).

Wire real-time: when a new event arrives over WS, prepend to AlertFeed and optimistically increment the relevant KPI counters.

Verify: with the backend pipeline running on a sample video, the dashboard shows live video, alerts appear in real time, and KPIs/charts populate.
```

### Prompt 7 — Reporting export
```
Add compliance report export.

Backend: add GET /report/csv?start=&end= that streams a CSV of events in range (columns: timestamp, cameraId, zoneId, zoneRisk, trackId, violationTypes, complianceStatus, snapshotUrl) plus a summary header row with totals and compliance rate.
Frontend: add a date-range picker and an "Export CSV" button that downloads from the endpoint.

Verify: selecting a range and clicking Export downloads a well-formed CSV that opens cleanly in Excel.
```

### Prompt 8 — Mock event generator (demo fallback)
```
In ppe-detection/backend/scripts, create seed_mock.py.

It must:
- Connect to Mongo using the same config.
- Insert ~300 synthetic DetectionEvents spread across the last 24 hours, across cameras CAM-01/02/03 with their zones, with a realistic mix (~70% of frames compliant; violations weighted toward CRUSHER-A). Use placeholder snapshotUrls.
- Print a summary of inserted counts per zone.

Also add an OPTIONAL endpoint POST /demo/emit that fabricates and broadcasts one random violation over WS (for live-on-stage demos without a camera).

Document in README a "Demo" section: option A (live video file), option B (run seed_mock.py for a populated dashboard, then use POST /demo/emit to show live alerts).

Verify: after running seed_mock.py and reloading the dashboard, all KPIs, charts, and the zone panel are populated; calling /demo/emit makes a new alert appear live.
```

### Prompt 9 — Polish, Docker, and final README
```
Finalize the project.

1. Add backend/Dockerfile (python:3.11-slim, install requirements, copy app, run uvicorn) and extend docker-compose.yml with a "backend" service (depends_on mongo, mounts ./backend/snapshots, passes env) and optionally a "frontend" build. Keep mongo as-is.
2. Ensure CORS, env handling, and graceful pipeline shutdown are correct.
3. Complete README: Overview, Prerequisites (Python 3.11, Node 20, Docker), Setup (clone, docker compose up -d mongo, backend venv + pip install + export_model, frontend npm install), Run (uvicorn, npm run dev), and the Demo section.
4. Add a brief "Configuration" table documenting every .env variable.

Verify: a new developer can go from clone to a populated, live dashboard following only the README.
```

---

### Build order recap
0 scaffold → 1 FastAPI+Mongo → 2 models/repo → 3 detector/compliance → 4 pipeline/stream/WS → 5 frontend shell → 6 dashboard → 7 reporting → 8 mock data → 9 docker/README.
