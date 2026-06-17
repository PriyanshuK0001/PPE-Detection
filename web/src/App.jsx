import { useState, useEffect, useRef, useCallback } from "react";
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis,
  Tooltip, ResponsiveContainer, Cell, Area, AreaChart
} from "recharts";

const ZONES = {
  "CAM-01": { zoneId: "CRUSHER-A",    risk: "high"   },
  "CAM-02": { zoneId: "LOADING-YARD", risk: "medium" },
  "CAM-03": { zoneId: "OFFICE-GATE",  risk: "low"    },
};

const PPE_TOTAL  = 3; // helmet, vest, gloves
const VIOL_TYPES = [
  "no_helmet",
  "no_vest",
  "no_gloves",
  "no_helmet,no_vest",
  "no_helmet,no_gloves",
  "no_vest,no_gloves",
  "no_helmet,no_vest,no_gloves",
];

const compliancePct = (vtype) => {
  if (!vtype) return 100;
  const missing = vtype.split(",").filter(Boolean).length;
  return Math.round((PPE_TOTAL - missing) / PPE_TOTAL * 100);
};

const pctColor = (pct) =>
  pct === 100 ? "#00ff88" : pct >= 50 ? "#ffa94d" : "#ff4d6d";

const pctGlow = (pct) =>
  pct === 100
    ? "rgba(0,255,136,0.25)"
    : pct >= 67
    ? "rgba(255,169,77,0.35)"
    : "rgba(255,77,109,0.45)";
const RISK_COLOR = { high: "#ff4d6d", medium: "#ffa94d", low: "#4dabf7" };
const RISK_GLOW  = { high: "rgba(255,77,109,0.4)", medium: "rgba(255,169,77,0.4)", low: "rgba(77,171,247,0.4)" };
const RISK_BG    = { high: "rgba(255,77,109,0.12)", medium: "rgba(255,169,77,0.12)", low: "rgba(77,171,247,0.12)" };

const rand   = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a;
const randEl = (arr)  => arr[rand(0, arr.length - 1)];
const nowStr = ()     => new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

function buildSeedData() {
  const hourly   = Array(24).fill(0);
  const zoneStats = {
    "CRUSHER-A":    { viol: 0, comp: 0, total: 0 },
    "LOADING-YARD": { viol: 0, comp: 0, total: 0 },
    "OFFICE-GATE":  { viol: 0, comp: 0, total: 0 },
  };
  return { hourly, noHelmet: 0, noVest: 0, totalViol: 0, compFrame: 0, totalFrame: 0, zoneStats };
}

const css = `
  @import url('https://fonts.googleapis.com/css2?family=Rajdhani:wght@400;500;600;700&family=Share+Tech+Mono&display=swap');

  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

  body {
    background: #020b12;
    font-family: 'Rajdhani', sans-serif;
    color: #c8d8e8;
    min-height: 100vh;
  }

  .dash-root {
    min-height: 100vh;
    background:
      radial-gradient(ellipse 80% 50% at 20% 0%, rgba(0,180,255,0.07) 0%, transparent 60%),
      radial-gradient(ellipse 60% 40% at 80% 100%, rgba(0,255,150,0.05) 0%, transparent 60%),
      radial-gradient(ellipse 40% 60% at 50% 50%, rgba(0,80,160,0.04) 0%, transparent 70%),
      #020b12;
    padding: 14px 18px 24px;
  }

  .dash-root::before {
    content: '';
    position: fixed;
    inset: 0;
    background-image:
      linear-gradient(rgba(0,200,255,0.018) 1px, transparent 1px),
      linear-gradient(90deg, rgba(0,200,255,0.018) 1px, transparent 1px);
    background-size: 48px 48px;
    pointer-events: none;
    z-index: 0;
  }

  .dash-content { position: relative; z-index: 1; }

  /* ── Top bar ── */
  .topbar {
    display: flex; align-items: center; gap: 14px;
    margin-bottom: 16px; flex-wrap: wrap;
    border-bottom: 1px solid rgba(0,200,255,0.12);
    padding-bottom: 12px;
  }
  .logo {
    font-family: 'Rajdhani', sans-serif;
    font-size: 20px; font-weight: 700;
    letter-spacing: 0.12em;
    color: #e0f4ff;
    text-shadow: 0 0 20px rgba(0,200,255,0.5);
  }
  .logo span { color: #00c8ff; }
  .status-pill {
    display: flex; align-items: center; gap: 6px;
    font-family: 'Share Tech Mono', monospace;
    font-size: 11px; color: #00ff88;
    background: rgba(0,255,136,0.08);
    border: 1px solid rgba(0,255,136,0.2);
    padding: 4px 12px; border-radius: 20px;
  }
  .status-dot {
    width: 7px; height: 7px; border-radius: 50%;
    background: #00ff88;
    box-shadow: 0 0 8px #00ff88;
    animation: pulse-dot 1.4s infinite;
  }
  @keyframes pulse-dot { 0%,100%{opacity:1;transform:scale(1)} 50%{opacity:.5;transform:scale(.8)} }

  .ctrl-select {
    font-family: 'Share Tech Mono', monospace;
    font-size: 11px; padding: 5px 10px;
    border-radius: 6px;
    border: 1px solid rgba(0,200,255,0.25);
    background: rgba(0,200,255,0.06);
    color: #a0d8ef; cursor: pointer;
    outline: none;
  }
  .ctrl-select:hover { border-color: rgba(0,200,255,0.5); }

  .ctrl-btn {
    font-family: 'Share Tech Mono', monospace;
    font-size: 11px; padding: 5px 14px;
    border-radius: 6px; cursor: pointer;
    border: 1px solid rgba(0,200,255,0.2);
    background: rgba(0,200,255,0.05);
    color: #80c8e8; transition: all .2s;
    letter-spacing: .04em;
  }
  .ctrl-btn:hover { background: rgba(0,200,255,0.12); border-color: rgba(0,200,255,0.4); color: #c0e8f8; }
  .ctrl-btn.active-live { background: rgba(0,255,136,0.1); border-color: rgba(0,255,136,0.4); color: #00ff88; }
  .ctrl-btn.active-pause { background: rgba(255,169,77,0.1); border-color: rgba(255,169,77,0.35); color: #ffa94d; }
  .ctrl-btn.export { background: rgba(120,80,255,0.08); border-color: rgba(120,80,255,0.3); color: #b090ff; }
  .ctrl-btn.export:hover { background: rgba(120,80,255,0.18); }

  /* ── Panels ── */
  .panel {
    background: rgba(5,20,35,0.75);
    border: 1px solid rgba(0,200,255,0.12);
    border-radius: 12px;
    padding: 14px 16px;
    backdrop-filter: blur(12px);
    position: relative;
    overflow: hidden;
  }
  .panel::before {
    content: '';
    position: absolute; top: 0; left: 0; right: 0; height: 1px;
    background: linear-gradient(90deg, transparent, rgba(0,200,255,0.35), transparent);
  }
  .panel-title {
    font-family: 'Share Tech Mono', monospace;
    font-size: 10px; letter-spacing: .1em;
    text-transform: uppercase; color: rgba(0,200,255,0.6);
    margin-bottom: 12px; display: flex; align-items: center; gap: 8px;
  }
  .panel-title::before {
    content: '';
    display: inline-block; width: 6px; height: 6px;
    border-radius: 50%; background: #00c8ff;
    box-shadow: 0 0 8px #00c8ff;
  }

  /* ── KPI tiles ── */
  .kpi-grid { display: grid; grid-template-columns: repeat(5,1fr); gap: 10px; margin-bottom: 12px; }
  .kpi-tile {
    background: rgba(5,20,35,0.8);
    border: 1px solid rgba(0,200,255,0.12);
    border-radius: 10px; padding: 14px 16px;
    display: flex; flex-direction: column; gap: 5;
    position: relative; overflow: hidden;
    transition: border-color .3s;
  }
  .kpi-tile:hover { border-color: rgba(0,200,255,0.3); }
  .kpi-tile::after {
    content: '';
    position: absolute; bottom: 0; left: 0; right: 0; height: 2px;
    background: var(--kpi-accent, linear-gradient(90deg, #00c8ff, #00ff88));
  }
  .kpi-label {
    font-family: 'Share Tech Mono', monospace;
    font-size: 9px; letter-spacing: .1em;
    text-transform: uppercase; color: rgba(160,210,240,0.5);
  }
  .kpi-value {
    font-family: 'Rajdhani', sans-serif;
    font-size: 32px; font-weight: 700; line-height: 1;
    color: var(--kpi-color, #00c8ff);
    text-shadow: 0 0 20px var(--kpi-glow, rgba(0,200,255,0.4));
  }
  .kpi-sub { font-size: 11px; color: rgba(160,210,240,0.4); }

  /* ── Main grid ── */
  .main-grid {
    display: grid;
    grid-template-columns: 1fr 1fr 320px;
    grid-template-rows: auto auto;
    gap: 12px; margin-bottom: 12px;
  }
  .feed-panel { grid-column: 1 / 3; }
  .alert-panel { grid-column: 3; grid-row: 1 / 3; }

  /* ── Video mock ── */
  .video-wrap {
    background: #000;
    border-radius: 8px;
    aspect-ratio: 16/9;
    position: relative; overflow: hidden;
  }
  .video-grid {
    position: absolute; inset: 0;
    background-image:
      linear-gradient(rgba(0,255,136,.02) 1px, transparent 1px),
      linear-gradient(90deg, rgba(0,255,136,.02) 1px, transparent 1px);
    background-size: 36px 36px;
  }
  .scanline {
    position: absolute; left:0; right:0; height:2px;
    background: linear-gradient(90deg, transparent, rgba(0,255,136,.2), transparent);
    animation: scan 2.5s linear infinite;
  }
  @keyframes scan { 0%{top:0} 100%{top:100%} }
  .corner { position: absolute; width:16px; height:16px; }
  .corner.tl { top:8px; left:8px; border-top:2px solid #00ff88; border-left:2px solid #00ff88; }
  .corner.tr { top:8px; right:8px; border-top:2px solid #00ff88; border-right:2px solid #00ff88; }
  .corner.bl { bottom:8px; left:8px; border-bottom:2px solid #00ff88; border-left:2px solid #00ff88; }
  .corner.br { bottom:8px; right:8px; border-bottom:2px solid #00ff88; border-right:2px solid #00ff88; }
  .hud-top { position:absolute; top:14px; left:16px; right:16px; display:flex; justify-content:space-between; z-index:10; }
  .hud-bot { position:absolute; bottom:14px; left:16px; right:16px; display:flex; justify-content:space-between; z-index:10; }
  .hud-text { font-family:'Share Tech Mono',monospace; font-size:10px; color:#00ff88; text-shadow:0 0 8px rgba(0,255,136,.6); }
  .hud-warn { color:#ffd43b; text-shadow:0 0 8px rgba(255,212,59,.5); }
  .person-box { position:absolute; border-radius:3px; box-sizing:border-box; }
  .person-label {
    position:absolute; top:-18px; left:0;
    font-family:'Share Tech Mono',monospace; font-size:9px; font-weight:600;
    padding:1px 5px; border-radius:2px 2px 0 0; white-space:nowrap;
  }
  .paused-overlay {
    position:absolute; inset:0; background:rgba(0,0,0,.65);
    display:flex; align-items:center; justify-content:center;
    font-family:'Share Tech Mono',monospace; font-size:16px;
    color:#ffd43b; letter-spacing:.15em;
    text-shadow: 0 0 20px rgba(255,212,59,.5);
  }

  /* ── Alerts ── */
  .alert-list { display:flex; flex-direction:column; gap:7px; max-height:480px; overflow-y:auto; padding-right:2px; }
  .alert-list::-webkit-scrollbar { width:3px; }
  .alert-list::-webkit-scrollbar-thumb { background:rgba(0,200,255,0.2); border-radius:4px; }
  .alert-item {
    border-radius:8px; padding:10px 12px;
    border:1px solid rgba(0,200,255,0.1);
    background:rgba(5,20,35,0.6);
    display:flex; flex-direction:column; gap:4px;
    animation: slideDown .3s ease;
    border-left: 3px solid var(--risk-color);
  }
  @keyframes slideDown { from{opacity:0;transform:translateY(-10px)} to{opacity:1;transform:translateY(0)} }
  .alert-zone { font-size:13px; font-weight:600; color:#e0f4ff; }
  .alert-time { font-family:'Share Tech Mono',monospace; font-size:10px; color:rgba(160,210,240,0.45); }
  .alert-types { font-size:11px; color:rgba(160,210,240,0.55); }
  .alert-track { font-family:'Share Tech Mono',monospace; font-size:10px; color:rgba(160,210,240,0.35); }
  .risk-badge {
    font-family:'Share Tech Mono',monospace; font-size:9px; font-weight:600;
    padding:2px 8px; border-radius:20px; letter-spacing:.06em;
    border:1px solid var(--risk-color);
    background:var(--risk-bg); color:var(--risk-color);
    text-transform:uppercase;
  }

  /* ── Charts ── */
  .charts-row { display:grid; grid-template-columns:1fr 1fr; gap:12px; }

  /* ── Zone table ── */
  .zone-table { width:100%; border-collapse:collapse; }
  .zone-table th {
    font-family:'Share Tech Mono',monospace; font-size:9px;
    text-transform:uppercase; letter-spacing:.08em;
    color:rgba(0,200,255,0.4); padding:7px 10px;
    text-align:left; border-bottom:1px solid rgba(0,200,255,0.1);
  }
  .zone-table td { padding:10px 10px; border-bottom:1px solid rgba(0,200,255,0.06); font-size:13px; color:#c0d8e8; }
  .zone-table tr:last-child td { border-bottom:none; }
  .zone-table tr:hover td { background:rgba(0,200,255,0.03); }
  .heat-bar { height:6px; border-radius:3px; background:rgba(0,200,255,0.08); overflow:hidden; min-width:80px; }
  .heat-fill { height:100%; border-radius:3px; transition:width .6s ease; }

  /* ── Add Camera Modal ── */
  .modal-overlay {
    position: fixed; inset: 0; z-index: 1000;
    background: rgba(0,0,0,0.7);
    display: flex; align-items: center; justify-content: center;
    backdrop-filter: blur(4px);
  }
  .modal-box {
    background: #030f1c;
    border: 1px solid rgba(0,200,255,0.25);
    border-radius: 14px;
    padding: 28px 32px;
    width: 460px;
    box-shadow: 0 0 40px rgba(0,200,255,0.12);
  }
  .modal-title {
    font-family: 'Share Tech Mono', monospace;
    font-size: 13px; letter-spacing: .1em;
    color: #00c8ff; margin-bottom: 20px;
    text-transform: uppercase;
  }
  .modal-field { margin-bottom: 14px; }
  .modal-label {
    font-family: 'Share Tech Mono', monospace;
    font-size: 10px; letter-spacing: .08em;
    color: rgba(160,210,240,0.5);
    text-transform: uppercase; margin-bottom: 5px; display: block;
  }
  .modal-input {
    width: 100%; padding: 9px 12px;
    background: rgba(0,200,255,0.05);
    border: 1px solid rgba(0,200,255,0.2);
    border-radius: 7px; color: #e0f4ff;
    font-family: 'Share Tech Mono', monospace;
    font-size: 12px; outline: none;
  }
  .modal-input:focus { border-color: rgba(0,200,255,0.5); }
  .modal-input::placeholder { color: rgba(160,210,240,0.25); }
  .modal-row { display: flex; gap: 10px; margin-top: 20px; }
  .modal-btn {
    flex: 1; padding: 10px;
    border-radius: 8px; cursor: pointer;
    font-family: 'Share Tech Mono', monospace;
    font-size: 12px; letter-spacing: .06em;
    border: 1px solid; transition: all .2s;
  }
  .modal-btn-confirm {
    background: rgba(0,200,255,0.1);
    border-color: rgba(0,200,255,0.4);
    color: #00c8ff;
  }
  .modal-btn-confirm:hover { background: rgba(0,200,255,0.2); }
  .modal-btn-confirm:disabled { opacity: .4; cursor: not-allowed; }
  .modal-btn-cancel {
    background: rgba(255,255,255,0.03);
    border-color: rgba(255,255,255,0.1);
    color: rgba(160,210,240,0.4);
  }
  .modal-btn-cancel:hover { background: rgba(255,255,255,0.07); }
  .modal-hint {
    font-family: 'Share Tech Mono', monospace;
    font-size: 10px; color: rgba(160,210,240,0.3);
    margin-top: 6px; line-height: 1.5;
  }
  .modal-status {
    margin-top: 12px; font-family: 'Share Tech Mono', monospace;
    font-size: 11px; text-align: center; min-height: 18px;
  }

  .live-badge {
    font-family:'Share Tech Mono',monospace; font-size:10px;
    padding:3px 10px; border-radius:20px;
    background:rgba(255,77,109,0.12);
    border:1px solid rgba(255,77,109,0.35);
    color:#ff6b8a; letter-spacing:.06em;
    animation: blink-badge 1.4s infinite;
  }
  @keyframes blink-badge { 0%,100%{opacity:1} 50%{opacity:.5} }
  @keyframes blink { 0%,100%{opacity:1} 50%{opacity:.4} }
  @keyframes slideIn { from{opacity:0;transform:translateY(-8px)} to{opacity:1;transform:translateY(0)} }
  @keyframes scanline { 0%{top:0%} 100%{top:100%} }

  ::-webkit-scrollbar { width:4px; }
  ::-webkit-scrollbar-thumb { background:rgba(0,200,255,0.15); border-radius:4px; }
`;

function KpiTile({ label, value, sub, color, glow, accent }) {
  return (
    <div className="kpi-tile" style={{ "--kpi-color": color, "--kpi-glow": glow, "--kpi-accent": accent }}>
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
      <div className="kpi-sub">{sub}</div>
    </div>
  );
}

function RiskBadge({ risk }) {
  return (
    <span className="risk-badge" style={{
      "--risk-color": RISK_COLOR[risk],
      "--risk-bg":    RISK_BG[risk],
    }}>
      {risk}
    </span>
  );
}

const BACKEND    = "http://localhost:8000";
const WS_BACKEND = "ws://localhost:8000";

function useBackendStatus() {
  const [alive, setAlive] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const check = () =>
      fetch(`${BACKEND}/`)
        .then(r => r.ok && !cancelled && setAlive(true))
        .catch(() => !cancelled && setAlive(false));
    check();
    const id = setInterval(check, 5000);
    return () => { cancelled = true; clearInterval(id); };
  }, []);
  return alive;
}

function useFrameStream(active, camId) {
  const [src, setSrc]   = useState("");
  const prevUrl         = useRef(null);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;

    const fetchFrame = async () => {
      try {
        const res = await fetch(`${BACKEND}/frame/${camId}`);
        if (!res.ok || cancelled) return;
        const blob = await res.blob();
        if (cancelled) return;
        const url = URL.createObjectURL(blob);
        setSrc(url);
        if (prevUrl.current) URL.revokeObjectURL(prevUrl.current);
        prevUrl.current = url;
      } catch { /* backend not ready yet */ }
    };

    fetchFrame();
    const id = setInterval(fetchFrame, 200);
    return () => {
      cancelled = true;
      clearInterval(id);
      if (prevUrl.current) URL.revokeObjectURL(prevUrl.current);
    };
  }, [active, camId]);

  return src;
}

function LiveFeed({ cam, persons, paused, isLive }) {
  const zone        = ZONES[cam] || { zoneId: cam, risk: "medium" };
  const ts          = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const showBackend = isLive && !paused;
  const showSim     = !showBackend;
  const frameSrc    = useFrameStream(showBackend, cam);

  return (
    <div className="video-wrap">

      {/* Polled JPEG frame — works in Safari + all browsers */}
      {showBackend && frameSrc && (
        <img
          src={frameSrc}
          alt="live"
          style={{
            position:"absolute", inset:0,
            width:"100%", height:"100%",
            objectFit:"cover", zIndex:1,
          }}
        />
      )}

      {/* Simulated overlay — shown when backend unavailable or not CAM-01 */}
      {showSim && (
        <>
          <div className="video-grid" />
          {!paused && <div className="scanline" />}
          {persons.map(p => {
            const pct   = p.viol ? compliancePct(p.vtype) : 100;
            const color = pctColor(pct);
            const glow  = pctGlow(pct);
            const border= pct < 100 ? "3px" : "2px";
            return (
              <div key={p.id} className="person-box" style={{
                left:`${p.x}%`, top:`${p.y}%`, width:`${p.w}%`, height:`${p.h}%`,
                border:`${border} solid ${color}`,
                boxShadow:`0 0 12px ${glow}`,
                zIndex:2,
              }}>
                <div className="person-label" style={{
                  background: color,
                  color: pct === 100 ? "#001a0a" : "#fff",
                  fontWeight: 700,
                }}>
                  #{p.id} | {pct}%
                </div>
                {p.viol && (
                  <div style={{
                    position:"absolute", bottom:-18, left:0,
                    fontFamily:"'Share Tech Mono',monospace",
                    fontSize:"8px", color: color,
                    whiteSpace:"nowrap",
                    textShadow:`0 0 6px ${glow}`,
                  }}>
                    {p.vtype.replace(/_/g," ").replace(/no /g,"✕ ").toUpperCase()}
                  </div>
                )}
              </div>
            );
          })}
        </>
      )}

      <div className="corner tl" style={{zIndex:3}} /><div className="corner tr" style={{zIndex:3}} />
      <div className="corner bl" style={{zIndex:3}} /><div className="corner br" style={{zIndex:3}} />

      <div className="hud-top" style={{zIndex:4}}>
        <span className="hud-text">{cam} | {zone.zoneId} | {zone.risk.toUpperCase()} RISK</span>
        <span className="hud-text">{ts}</span>
      </div>
      <div className="hud-bot" style={{zIndex:4}}>
        <span className="hud-text" style={{color:"rgba(0,255,136,.55)"}}>
          {showBackend ? "● LIVE · YOLOv8 + OpenVINO" : "○ SIM · YOLOv8 + OpenVINO"}
        </span>
        <span className="hud-text hud-warn">▲ {persons.filter(p=>p.viol).length > 0 ? persons.filter(p=>p.viol).length : ""} VIOLATIONS</span>
      </div>
      {paused && <div className="paused-overlay" style={{zIndex:5}}>⏸ FEED PAUSED</div>}
    </div>
  );
}

function AlertFeed({ alerts }) {
  return (
    <div className="alert-list">
      {alerts.length === 0 && (
        <div style={{ color:"rgba(160,210,240,0.3)", fontSize:12, textAlign:"center", padding:"40px 0", fontFamily:"'Share Tech Mono',monospace" }}>
          — awaiting events —
        </div>
      )}
      {alerts.map((a, i) => (
        <div key={i} className="alert-item" style={{ "--risk-color": a.isEntry ? "#00c8ff" : RISK_COLOR[a.risk] }}>
          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center" }}>
            <span className="alert-zone">{a.zone}</span>
            <span className="alert-time">{a.time}</span>
          </div>


          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginTop:4 }}>
            {a.isEntry ? (
              <span className="alert-types" style={{color:"#00c8ff"}}>→ Person entered frame</span>
            ) : (
              <span className="alert-types">
                {a.types.split(",").map(v => "⚠ "+v.replace(/_/g," ")).join("  ")}
              </span>
            )}
            <RiskBadge risk={a.risk} />
          </div>
          <span className="alert-track">Track #{a.track} · {a.cam}</span>
        </div>
      ))}
    </div>
  );
}

function ZoneTable({ zoneStats }) {
  const rows = [
    { cam:"CAM-01", id:"CRUSHER-A",    risk:"high"   },
    { cam:"CAM-02", id:"LOADING-YARD", risk:"medium" },
    { cam:"CAM-03", id:"OFFICE-GATE",  risk:"low"    },
  ];
  const maxV = Math.max(...rows.map(r => zoneStats[r.id]?.viol || 0), 1);
  return (
    <table className="zone-table">
      <thead>
        <tr>{["Zone","Camera","Risk","Violations","Compliance","Density"].map(h=><th key={h}>{h}</th>)}</tr>
      </thead>
      <tbody>
        {rows.map(r => {
          const s    = zoneStats[r.id] || { viol:0, comp:0, total:0 };
          const comp = s.total>0 ? Math.round((s.comp/s.total)*100) : 100;
          const pct  = Math.round((s.viol/maxV)*100);
          const cc   = comp>80?"#00ff88":comp>60?"#ffa94d":"#ff4d6d";
          return (
            <tr key={r.id}>
              <td style={{fontWeight:600, color:"#e0f4ff"}}>{r.id}</td>
              <td style={{fontFamily:"'Share Tech Mono',monospace", fontSize:11, color:"rgba(160,210,240,0.5)"}}>{r.cam}</td>
              <td><RiskBadge risk={r.risk}/></td>
              <td style={{fontFamily:"'Share Tech Mono',monospace", fontWeight:700, color:RISK_COLOR[r.risk], textShadow:`0 0 10px ${RISK_GLOW[r.risk]}`}}>{s.viol}</td>
              <td style={{fontFamily:"'Share Tech Mono',monospace", fontWeight:700, color:cc, textShadow:`0 0 10px ${cc}60`}}>{comp}%</td>
              <td>
                <div className="heat-bar">
                  <div className="heat-fill" style={{width:`${pct}%`, background:`linear-gradient(90deg, ${RISK_COLOR[r.risk]}88, ${RISK_COLOR[r.risk]})`}}/>
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background:"rgba(5,20,35,0.95)", border:"1px solid rgba(0,200,255,0.25)", borderRadius:8, padding:"8px 12px", fontFamily:"'Share Tech Mono',monospace", fontSize:11, color:"#a0d8ef" }}>
      <div style={{marginBottom:3, color:"#00c8ff"}}>{label}</div>
      {payload.map((p,i)=><div key={i} style={{color:p.color}}>{p.name}: {p.value}{p.name==="compliance"?"%":""}</div>)}
    </div>
  );
};

function AddCameraModal({ onClose, onAdded }) {
  const [form,   setForm]   = useState({ id:"", name:"", rtsp_url:"", risk:"medium" });
  const [status, setStatus] = useState("");
  const [busy,   setBusy]   = useState(false);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const handleSubmit = async () => {
    if (!form.id || !form.rtsp_url) { setStatus("Camera ID and RTSP URL are required."); return; }
    setBusy(true); setStatus("Connecting…");
    try {
      const res  = await fetch(`${BACKEND}/cameras/add`, {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify(form),
      });
      const data = await res.json();
      if (data.ok) {
        setStatus(`✓ ${data.name} connected — switching feed…`);
        setTimeout(() => { onAdded(data.cam_id); onClose(); }, 1200);
      } else {
        setStatus(`✗ ${data.error}`);
        setBusy(false);
      }
    } catch {
      setStatus("✗ Could not reach backend");
      setBusy(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={e => e.target===e.currentTarget && onClose()}>
      <div className="modal-box">
        <div className="modal-title">⊕ Add RTSP Camera</div>

        <div className="modal-field">
          <label className="modal-label">Camera ID</label>
          <input className="modal-input" placeholder="e.g. CAM-04"
            value={form.id} onChange={e => set("id", e.target.value.toUpperCase())}/>
        </div>

        <div className="modal-field">
          <label className="modal-label">Zone Name</label>
          <input className="modal-input" placeholder="e.g. GATE-ENTRY"
            value={form.name} onChange={e => set("name", e.target.value)}/>
        </div>

        <div className="modal-field">
          <label className="modal-label">RTSP URL</label>
          <input className="modal-input"
            placeholder="rtsp://admin:pass@192.168.0.XX:554/h264/ch01/main/av_stream"
            value={form.rtsp_url} onChange={e => set("rtsp_url", e.target.value)}/>
          <div className="modal-hint">
            EZVIZ: rtsp://admin:PASSWORD@CAMERA_IP:554/h264/ch01/main/av_stream
          </div>
        </div>

        <div className="modal-field">
          <label className="modal-label">Risk Level</label>
          <select className="modal-input" value={form.risk} onChange={e => set("risk", e.target.value)}>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </div>

        <div className="modal-row">
          <button className="modal-btn modal-btn-cancel" onClick={onClose}>Cancel</button>
          <button className="modal-btn modal-btn-confirm" onClick={handleSubmit} disabled={busy}>
            {busy ? "Connecting…" : "Connect Camera"}
          </button>
        </div>
        <div className="modal-status" style={{color: status.startsWith("✓") ? "#00ff88" : status.startsWith("✗") ? "#ff4d6d" : "#a0d8ef"}}>
          {status}
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [cam,          setCam]          = useState("CAM-01");
  const [paused,       setPaused]       = useState(false);
  const [showAddCam,   setShowAddCam]   = useState(false);
  const [cameras,      setCameras]      = useState([
    { id:"CAM-01", name:"CRUSHER-A",    risk:"high",   type:"webcam", enabled:true,  live:false },
    { id:"CAM-02", name:"LOADING-YARD", risk:"medium", type:"rtsp",   enabled:false, live:false },
    { id:"CAM-03", name:"OFFICE-GATE",  risk:"low",    type:"rtsp",   enabled:false, live:false },
  ]);
  const [alerts,       setAlerts]       = useState([]);
  const [activeTracks, setActiveTracks] = useState(0);
  const [noHelmet,     setNoHelmet]     = useState(0);
  const [noVest,       setNoVest]       = useState(0);
  const [totalViol,    setTotalViol]    = useState(0);
  const [compRate,     setCompRate]     = useState(100);
  const [hourly,       setHourly]       = useState(Array(24).fill(0));
  const [zoneStats,    setZoneStats]    = useState({
    "CRUSHER-A":    { viol:0, comp:0, total:0 },
    "LOADING-YARD": { viol:0, comp:0, total:0 },
    "OFFICE-GATE":  { viol:0, comp:0, total:0 },
  });
  const [trendData, setTrendData] = useState(Array(12).fill(100));

  const pausedRef     = useRef(false);
  const hourlyRef     = useRef(Array(24).fill(0));
  const zoneStatsRef  = useRef({ "CRUSHER-A":{viol:0,comp:0,total:0}, "LOADING-YARD":{viol:0,comp:0,total:0}, "OFFICE-GATE":{viol:0,comp:0,total:0} });
  const trendRef      = useRef(Array(12).fill(100));
  const alertsRef     = useRef([]);

  // ── Fetch camera list from backend ────────────────────────────────────────
  useEffect(() => {
    const load = () =>
      fetch(`${BACKEND}/cameras`)
        .then(r => r.json())
        .then(list => setCameras(list))
        .catch(() => {});
    load();
    const id = setInterval(load, 10000);
    return () => clearInterval(id);
  }, []);

  // ── Poll real backend stats every 3 s ────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    const pollStats = async () => {
      try {
        const res = await fetch(`${BACKEND}/stats`);
        if (!res.ok || cancelled) return;
        const s = await res.json();
        setNoHelmet(s.no_helmet);
        setNoVest(s.no_vest);
        setTotalViol(s.total_violations);
        setActiveTracks(s.active_persons ?? 0);
        const rate = s.compliance_rate ?? 100;
        setCompRate(rate);
        trendRef.current = [...trendRef.current.slice(1), rate];
        setTrendData([...trendRef.current]);
      } catch {}
    };
    pollStats();
    const id = setInterval(pollStats, 3000);
    return () => { cancelled = true; clearInterval(id); };
  }, []);

  // ── WebSocket: real-time violation + entry events (AC2/AC3) ─────────────
  const seenEventsRef = useRef(new Set());

  const handleEvent = useCallback((e) => {
    const key = e.eventId || e.timestamp;
    if (seenEventsRef.current.has(key)) return;
    seenEventsRef.current.add(key);

    const t = new Date(e.timestamp).toLocaleTimeString("en-GB",
      {hour:"2-digit", minute:"2-digit", second:"2-digit"});

    let alert;
    if (e.type === "entry") {
      alert = { time:t, cam:"CAM-01", zone:"CRUSHER-A", risk:"low",
                track:e.track_id||e.trackId, types:"entry", isEntry:true, snapshotUrl:null };
    } else {
      const violations = e.violations || [];
      const hour = new Date(e.timestamp).getHours();
      hourlyRef.current = hourlyRef.current.map((v,i) => i===hour ? v+1 : v);
      const zs = {...zoneStatsRef.current};
      zs["CRUSHER-A"] = {...zs["CRUSHER-A"],
        viol: zs["CRUSHER-A"].viol+1, total: zs["CRUSHER-A"].total+1};
      zoneStatsRef.current = zs;
      setHourly([...hourlyRef.current]);
      setZoneStats({...zs});
      alert = { time:t, cam:"CAM-01", zone: e.zoneId||"CRUSHER-A",
                risk: e.zoneRisk||"high", track: e.trackId||e.track_id||100,
                types: violations.map(v=>`no_${v}`).join(","),
                isEntry:false, snapshotUrl: e.snapshotUrl||null };
    }

    alertsRef.current = [alert, ...alertsRef.current].slice(0, 100);
    setAlerts([...alertsRef.current]);
  }, []);

  useEffect(() => {
    let ws, retryId;
    const connect = () => {
      ws = new WebSocket(`${WS_BACKEND}/ws`);
      ws.onmessage = (ev) => { try { handleEvent(JSON.parse(ev.data)); } catch {} };
      ws.onclose   = () => { retryId = setTimeout(connect, 3000); };
      ws.onerror   = () => ws.close();
    };
    connect();
    // Also hydrate historical events on mount
    fetch(`${BACKEND}/events/live`)
      .then(r => r.json()).then(events => events.forEach(handleEvent))
      .catch(() => {});
    return () => { clearTimeout(retryId); ws?.close(); };
  }, [handleEvent]);

  const hourlyData=hourly.map((v,i)=>({hour:`${String(i).padStart(2,"0")}:00`,violations:v}));
  const trendChartData=trendData.map((v,i)=>({t:`-${11-i}m`,compliance:v}));

  const handleExport = async () => {
    try {
      // Fetch the authoritative CSV from the backend (all cameras, MongoDB + in-memory)
      const res  = await fetch(`${BACKEND}/export/csv`);
      const text = await res.text();
      const blob = new Blob([text], { type: "text/csv" });
      const url  = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href     = url;
      link.download = `ppe_violations_${new Date().toISOString().slice(0,10)}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      // Fallback: export what's in memory if backend unreachable
      const rows = ["eventId,timestamp,cameraId,zoneId,zoneRisk,trackId,violationTypes,complianceStatus"];
      alertsRef.current
        .filter(a => !a.isEntry)
        .forEach(a => rows.push(
          `${a.eventId||""},${a.time},${a.cam},${a.zone},${a.risk},${a.track},"${a.types}","non-compliant"`
        ));
      const blob = new Blob([rows.join("\n")], { type: "text/csv" });
      const url  = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url; link.download = "ppe_violations.csv"; link.click();
    }
  };

  const compColor = compRate>=80?"#00ff88":compRate>=60?"#ffa94d":"#ff4d6d";
  const compGlow  = compRate>=80?"rgba(0,255,136,0.4)":compRate>=60?"rgba(255,169,77,0.4)":"rgba(255,77,109,0.4)";

  return (
    <>
      {showAddCam && (
        <AddCameraModal
          onClose={() => setShowAddCam(false)}
          onAdded={(camId) => {
            setCam(camId);
            fetch(`${BACKEND}/cameras`).then(r=>r.json()).then(list=>setCameras(list)).catch(()=>{});
          }}
        />
      )}
      <style>{css}</style>
      <div className="dash-root">
        <div className="dash-content">

          {/* Top bar */}
          <div className="topbar">
            <div className="logo">PPE<span>.</span>MONITOR</div>
            <div className="status-pill"><div className="status-dot"/>SYSTEM ONLINE</div>
            <div style={{flex:1}}/>
            <select className="ctrl-select" value={cam} onChange={e => setCam(e.target.value)}>
              {cameras.map(c => (
                <option key={c.id} value={c.id}>
                  {c.id} / {c.name} {c.live ? "● LIVE" : c.enabled ? "◎ CONNECTING" : "○ OFFLINE"}
                </option>
              ))}
            </select>
            <button className={`ctrl-btn ${!paused?"active-live":""}`} onClick={()=>{setPaused(false);pausedRef.current=false;}}>▶ LIVE</button>
            <button className={`ctrl-btn ${paused?"active-pause":""}`} onClick={()=>{setPaused(true);pausedRef.current=true;}}>⏸ PAUSE</button>
            <button className="ctrl-btn" onClick={() => setShowAddCam(true)}
              style={{borderColor:"rgba(0,200,255,0.3)",color:"#00c8ff"}}>+ Camera</button>
            <button className="ctrl-btn export" onClick={handleExport}>↓ EXPORT CSV</button>
          </div>

          {/* KPIs */}
          <div className="kpi-grid">
            <KpiTile label="Compliance Rate" value={`${compRate}%`} sub="Today overall" color={compColor} glow={compGlow} accent={`linear-gradient(90deg,${compColor}88,${compColor})`}/>
            <KpiTile label="Violations Today" value={totalViol} sub="All zones" color="#ff4d6d" glow="rgba(255,77,109,0.4)" accent="linear-gradient(90deg,#ff4d6d88,#ff4d6d)"/>
            <KpiTile label="No Helmet" value={noHelmet} sub="Violations" color="#ffa94d" glow="rgba(255,169,77,0.4)" accent="linear-gradient(90deg,#ffa94d88,#ffa94d)"/>
            <KpiTile label="No Vest" value={noVest} sub="Violations" color="#ffa94d" glow="rgba(255,169,77,0.4)" accent="linear-gradient(90deg,#ffa94d88,#ffa94d)"/>
            <KpiTile label="Active Tracks" value={activeTracks} sub="Persons detected" color="#4dabf7" glow="rgba(77,171,247,0.4)" accent="linear-gradient(90deg,#4dabf788,#4dabf7)"/>
          </div>

          {/* Main grid */}
          <div className="main-grid">
            {/* Live feed */}
            <div className="panel feed-panel">
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}>
                <div className="panel-title" style={{marginBottom:0}}>Live Feed — {cam} / {cameras.find(c=>c.id===cam)?.name || cam}</div>
                <span className="live-badge">⬤ LIVE</span>
              </div>
              <LiveFeed cam={cam} persons={[]} paused={paused}
                isLive={cameras.find(c => c.id === cam)?.live ?? false}/>
              <div style={{display:"flex",gap:16,marginTop:10,alignItems:"center"}}>
                {[["#00ff88","Compliant"],["#ff4d6d","Violation"]].map(([c,l])=>(
                  <div key={l} style={{display:"flex",alignItems:"center",gap:6,fontSize:11,fontFamily:"'Share Tech Mono',monospace",color:"rgba(160,210,240,0.5)"}}>
                    <span style={{width:10,height:10,border:`2px solid ${c}`,borderRadius:2,display:"inline-block",boxShadow:`0 0 6px ${c}66`}}/>
                    {l}
                  </div>
                ))}
                <div style={{flex:1}}/>
                <span style={{fontSize:10,fontFamily:"'Share Tech Mono',monospace",color:"rgba(0,200,255,0.4)"}}>YOLOv8 · ByteTrack · OpenVINO</span>
              </div>
            </div>

            {/* Alert feed */}
            <div className="panel alert-panel">
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}>
                <div className="panel-title" style={{marginBottom:0}}>Violation Feed</div>
                <span style={{fontFamily:"'Share Tech Mono',monospace",fontSize:10,color:"#ff6b8a",background:"rgba(255,77,109,0.1)",border:"1px solid rgba(255,77,109,0.3)",padding:"2px 10px",borderRadius:20,animation:"blink 1.4s infinite"}}>
                  {alerts.length} events
                </span>
              </div>
              <AlertFeed alerts={alerts}/>
            </div>

            {/* Charts */}
            <div className="panel">
              <div className="panel-title">Violations by Hour</div>
              <ResponsiveContainer width="100%" height={155}>
                <BarChart data={hourlyData} barSize={7}>
                  <XAxis dataKey="hour" tick={{fontSize:9,fontFamily:"'Share Tech Mono',monospace",fill:"rgba(0,200,255,0.4)"}} interval={3}/>
                  <YAxis tick={{fontSize:9,fontFamily:"'Share Tech Mono',monospace",fill:"rgba(0,200,255,0.4)"}}/>
                  <Tooltip content={<CustomTooltip/>}/>
                  <Bar dataKey="violations" radius={[3,3,0,0]}>
                    {hourlyData.map((_,i)=><Cell key={i} fill={hourlyData[i].violations>8?"#ff4d6d":"#ffa94d"}/>)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="panel">
              <div className="panel-title">Compliance Trend</div>
              <ResponsiveContainer width="100%" height={155}>
                <AreaChart data={trendChartData}>
                  <defs>
                    <linearGradient id="compGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#00ff88" stopOpacity={0.2}/>
                      <stop offset="95%" stopColor="#00ff88" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="t" tick={{fontSize:9,fontFamily:"'Share Tech Mono',monospace",fill:"rgba(0,200,255,0.4)"}}/>
                  <YAxis tick={{fontSize:9,fontFamily:"'Share Tech Mono',monospace",fill:"rgba(0,200,255,0.4)"}} domain={[50,100]}/>
                  <Tooltip content={<CustomTooltip/>}/>
                  <Area type="monotone" dataKey="compliance" name="compliance" stroke="#00ff88" strokeWidth={2} fill="url(#compGrad)" dot={{r:2,fill:"#00ff88"}} activeDot={{r:4,boxShadow:"0 0 8px #00ff88"}}/>
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Zone heatmap */}
          <div className="panel">
            <div className="panel-title">Zone Heatmap</div>
            <ZoneTable zoneStats={zoneStats}/>
          </div>

        </div>
      </div>
    </>
  );
}
