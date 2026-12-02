// Perf regression check. Usage: npm run qa:perf (RA must be running; uses the installed build if present).
// Runs `--qa-perf` (CPU per island state) and fails if any state is above the budget or perf.log has
// RUNAWAY lines from this run.
const { execFileSync, spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const BUDGET = { island: 20, gpu: 10, browser: 10 }; // % of one core, per state
const OUT = path.join(os.tmpdir(), 'ra_perf.json');
const PERF = path.join(process.env.APPDATA, 'RAAssistant', 'perf.log');
const ps = (c) => execFileSync('powershell.exe', ['-NoProfile', '-Command', c], { encoding: 'utf8' }).trim();
const exe = ps("Get-CimInstance Win32_Process | ? { ($_.Name -eq 'RA Assistant.exe' -or ($_.Name -eq 'electron.exe' -and $_.CommandLine -match 'RAAssistant')) -and $_.CommandLine -notmatch '--type=' } | select -First 1 -ExpandProperty ExecutablePath");
if (!exe) { console.log('RA Assistant is not running'); process.exit(2); }
const args = /electron\.exe$/i.test(exe) ? [path.join(__dirname, '..'), '--qa-perf'] : ['--qa-perf'];
try { fs.unlinkSync(OUT); } catch {}
const startedAt = new Date().toISOString();
spawn(exe, args, { detached: true, stdio: 'ignore' }).unref();

const t0 = Date.now();
(function wait() {
  if (!fs.existsSync(OUT)) { if (Date.now() - t0 > 400000) { console.log('timeout'); process.exit(1); } return setTimeout(wait, 3000); }
  const res = JSON.parse(fs.readFileSync(OUT, 'utf8'));
  let bad = 0;
  for (const r of res) {
    const over = Object.entries(BUDGET).filter(([k, v]) => (r.cpu[k] || 0) > v);
    // A tucked notch shows nothing that moves: no running animations and near-idle CPU.
    if (/^tucked/.test(r.name) && ((r.anims || 0) > 0 || (r.cpu.island || 0) > 4)) over.push(['tucked', `anims=${r.anims} ${JSON.stringify(r.names)}`]);
    if (over.length) bad++;
    console.log(`${over.length ? 'FAIL' : 'PASS'}  ${r.name.padEnd(22)} ${Object.entries(r.cpu).map(([k, v]) => `${k}=${v}%`).join(' ')} anims=${r.anims}`);
  }
  const runaway = fs.existsSync(PERF) ? fs.readFileSync(PERF, 'utf8').split('\n').filter((l) => l > startedAt && /RUNAWAY/.test(l)) : [];
  if (runaway.length) { bad++; console.log('FAIL  perf watchdog reported:\n  ' + runaway.join('\n  ')); }
  console.log(`\n${res.length + 1 - bad}/${res.length + 1} passed (budget % of one core: ${JSON.stringify(BUDGET)})`);
  process.exit(bad ? 1 : 0);
})();
