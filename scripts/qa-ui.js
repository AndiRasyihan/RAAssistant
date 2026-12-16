// UI regression checks. Usage: npm run qa:ui (RA must be running; uses the running build).
// Empty panels, tab tooltips, agent questions, clickable toast actions, agenda on another date,
// adhan replay after an island reload, and a contrast audit of all icons/text across themes.
const { execFileSync, spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const OUT = path.join(os.tmpdir(), 'ra_ui.json');
const ps = (c) => execFileSync('powershell.exe', ['-NoProfile', '-Command', c], { encoding: 'utf8' }).trim();
const exe = ps("Get-CimInstance Win32_Process | ? { ($_.Name -eq 'RA Assistant.exe' -or ($_.Name -eq 'electron.exe' -and $_.CommandLine -match 'RAAssistant')) -and $_.CommandLine -notmatch '--type=' } | select -First 1 -ExpandProperty ExecutablePath");
if (!exe) { console.log('RA Assistant is not running'); process.exit(2); }
const args = /electron\.exe$/i.test(exe) ? [path.join(__dirname, '..'), '--qa-ui'] : ['--qa-ui'];
try { fs.unlinkSync(OUT); } catch {}
spawn(exe, args, { detached: true, stdio: 'ignore' }).unref();
const t0 = Date.now();
(function wait() {
  if (!fs.existsSync(OUT)) { if (Date.now() - t0 > 900000) { console.log('timeout'); process.exit(1); } return setTimeout(wait, 3000); }
  const r = JSON.parse(fs.readFileSync(OUT, 'utf8'));
  if (r.error) { console.log('ERROR ' + r.error); process.exit(1); }
  for (const x of r.res) console.log(`${x.pass ? 'PASS' : 'FAIL'}  ${x.name}${x.info ? '  (' + x.info + ')' : ''}`);
  const byWhat = {};
  for (const f of r.contrast) (byWhat[f.what] = byWhat[f.what] || []).push(f);
  for (const [w, l] of Object.entries(byWhat).slice(0, 40)) console.log(`   contrast ${w}: ${l.length} theme(s) e.g. ${l[0].theme} ${l[0].fg} on ${l[0].bg} = ${l[0].ratio} (need ${l[0].need})${/^cover/.test(l[0].theme) ? ' cover ' + l[0].cover : ''} accent ${l[0].accent} eye ${l[0].eye}`);
  const bad = r.res.filter((x) => !x.pass).length;
  console.log(`\n${r.res.length - bad}/${r.res.length} passed`);
  process.exit(bad ? 1 : 0);
})();
