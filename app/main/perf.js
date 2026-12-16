// Built-in CPU watchdog. Every 10 s it samples the CPU of each RA process (main, renderers by window, GPU,
// utility, PowerShell helper). When one stays above the threshold for 3 samples in a row (30 s) it writes
// a snapshot of what was active to %APPDATA%\RAAssistant\perf.log and applies a safe mitigation.
const fs = require('fs');
const path = require('path');

// Pure: update per-process streaks and report processes that crossed the limit `need` times in a row.
function detect(streaks, samples, limit, need = 3) {
  const out = [];
  const seen = new Set();
  for (const s of samples) {
    seen.add(s.label);
    const n = s.pct > (s.limit || limit) ? (streaks.get(s.label) || 0) + 1 : 0;
    streaks.set(s.label, n);
    if (n === need) out.push(s);
  }
  for (const k of [...streaks.keys()]) if (!seen.has(k)) streaks.delete(k);
  return out;
}

function createPerf(o) {
  const { app, BrowserWindow, getSys, getIsland, userData, evlog, onRunaway } = o;
  const LIMIT = o.limit || 15;          // % of one core
  // The island's visible ~30 fps motion may use up to ~15 %; only clearly runaway loads are acted on there.
  const limitFor = (label) => (label === 'renderer:island' ? Math.max(LIMIT, 25) : LIMIT);
  const file = path.join(userData, 'perf.log');
  const counters = { ipc: {}, state: {} };
  const streaks = new Map();
  let helperPrev = null, lastLine = '';
  const history = [];                    // last 6 samples (1 min) for the snapshot

  const log = (line) => {
    try {
      if (fs.existsSync(file) && fs.statSync(file).size > 512 * 1024) fs.renameSync(file, file + '.old');
      fs.appendFileSync(file, `${new Date().toISOString()} ${line}\n`);
    } catch {}
  };

  // Renderer processes are named after their window (island, settings, listen…).
  function labelFor(m) {
    if (m.type === 'Browser') return 'main';
    if (m.type === 'GPU') return 'gpu';
    if (m.type === 'Tab') {
      for (const w of BrowserWindow.getAllWindows()) {
        try {
          if (w.webContents.getOSProcessId() !== m.pid) continue;
          const u = w.webContents.getURL();
          const f = (u.match(/\/renderer\/([^/]+)\/([^/.?]+)/) || []);
          return 'renderer:' + (f[2] && f[2] !== f[1] ? f[2] : f[1] || 'window');
        } catch {}
      }
      return 'renderer:?';
    }
    return (m.type || 'proc').toLowerCase();
  }

  // The helper reports its own CPU time (cheaper than querying the OS from here).
  let helperPct = null, helperInfo = null;
  function onHelperPerf(m) {
    const now = Date.now();
    if (helperPrev && m.cpuMs >= helperPrev.cpuMs) helperPct = (m.cpuMs - helperPrev.cpuMs) / (now - helperPrev.at) * 100;
    helperPrev = { cpuMs: m.cpuMs, at: now };
    helperInfo = m;
  }

  // cumulativeCPUUsage (seconds) is used instead of percentCPUUsage, which resets on every call.
  const prevCpu = new Map();
  function sample() {
    const samples = [];
    const now = Date.now();
    for (const m of app.getAppMetrics()) {
      const cum = m.cpu.cumulativeCPUUsage;
      const p = prevCpu.get(m.pid);
      prevCpu.set(m.pid, { cum, at: now });
      const pct = p && cum != null ? (cum - p.cum) / ((now - p.at) / 1000) * 100 : m.cpu.percentCPUUsage;
      samples.push({ label: labelFor(m), pid: m.pid, pct: Math.round(pct * 10) / 10, mb: Math.round((m.memory.workingSetSize || 0) / 1024) });
    }
    for (const pid of [...prevCpu.keys()]) if (now - prevCpu.get(pid).at > 30000) prevCpu.delete(pid);
    const sys = getSys();
    if (sys) {
      if (helperPct != null) samples.push({ label: 'helper:sys', pid: sys.pid, pct: Math.round(helperPct * 10) / 10, mb: helperInfo ? Math.round(helperInfo.ws / 1048576) : 0 });
      sys.send({ c: 'perf' });
    }
    history.push({ at: Date.now(), samples, helperMsgs: sys ? { ...sys.counts } : {}, ipc: { ...counters.ipc }, state: { ...counters.state } });
    if (history.length > 6) history.shift();
    if (sys) sys.counts = {};
    counters.ipc = {}; counters.state = {};
    // A compact line every minute keeps a baseline without growing the log much.
    const line = samples.filter((s) => s.pct >= 1).map((s) => `${s.label}=${s.pct}%`).join(' ');
    if (history.length === 6 && Date.now() - (sample.lastMinute || 0) > 60000) { sample.lastMinute = Date.now(); if (line !== lastLine) { log('sample ' + (line || 'idle')); lastLine = line; } }
    for (const s of detect(streaks, samples.map((x) => ({ ...x, limit: limitFor(x.label) })), LIMIT)) runaway(s);
  }

  async function runaway(s) {
    let island = null;
    const isl = getIsland();
    if (isl) { try { island = await isl.webContents.executeJavaScript('window.RA && RA.perfInfo ? RA.perfInfo() : null', true); } catch {} }
    const top = (obj) => Object.entries(obj || {}).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k}:${v}`).join(',');
    const h = history.map((x) => x.samples.find((y) => y.label === s.label)).filter(Boolean).map((y) => y.pct).join('/');
    const last = history[history.length - 1] || {};
    log(`RUNAWAY ${s.label} pid ${s.pid} ${h}% (limit ${limitFor(s.label)}%) helper msgs [${top(last.helperMsgs)}] ipc [${top(last.ipc)}] state [${top(last.state)}] helper jobs [${helperInfo ? (helperInfo.jobs || []).join(',') : ''}] island ${island ? JSON.stringify(island) : '-'}`);
    evlog(`perf: ${s.label} ${s.pct}% for 30 s (see perf.log)`);
    try { onRunaway && onRunaway(s, log); } catch {}
  }

  const timer = setInterval(sample, 10000);
  return {
    countIpc: (name) => { counters.ipc[name] = (counters.ipc[name] || 0) + 1; },
    countState: (key) => { counters.state[key] = (counters.state[key] || 0) + 1; },
    onHelperPerf,
    log,
    history: () => history,
    stop: () => clearInterval(timer)
  };
}

module.exports = { createPerf, detect };
