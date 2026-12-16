// End-to-end update check against a local fake GitHub release (no real release needed).
// Usage: node scripts/qa-update.js <dir with "RA Assistant Setup X.exe" + latest.yml> <version>
// Starts the installed RA with RA_UPDATE_URL pointing here, waits for the notice, triggers the update and
// verifies the new version installed and restarted.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn, execFileSync } = require('child_process');

const [dir, version] = process.argv.slice(2);
const exeName = fs.readdirSync(dir).find((f) => /\.exe$/i.test(f));
const EXE = path.join(process.env.LOCALAPPDATA, 'Programs', 'RA Assistant', 'RA Assistant.exe');
const EV = path.join(process.env.APPDATA, 'RAAssistant', 'events.log');
const ps = (c) => execFileSync('powershell.exe', ['-NoProfile', '-Command', c], { encoding: 'utf8' }).trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (n, ok, info = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info ? '  (' + info + ')' : ''}`); };
const evSince = (t) => (fs.existsSync(EV) ? fs.readFileSync(EV, 'utf8').split('\n').filter((l) => l.slice(0, 24) > t) : []);
const mainPid = () => +ps("Get-CimInstance Win32_Process -Filter \"Name='RA Assistant.exe'\" | ? { $_.CommandLine -notmatch '--type=' } | select -First 1 -ExpandProperty ProcessId") || 0;

const srv = http.createServer((req, res) => {
  const base = `http://127.0.0.1:${srv.address().port}`;
  if (req.url === '/releases/latest') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ tag_name: 'v' + version, name: 'RA Assistant ' + version, body: '## QA test release\n- update flow check',
      assets: [{ name: exeName.replace(/ /g, '.'), size: fs.statSync(path.join(dir, exeName)).size, browser_download_url: `${base}/dl/${encodeURIComponent(exeName)}` },
        { name: 'latest.yml', browser_download_url: `${base}/dl/latest.yml` }] }));
  }
  const m = req.url.match(/^\/dl\/(.+)$/);
  if (m) {
    const f = path.join(dir, decodeURIComponent(m[1]));
    if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-length': fs.statSync(f).size });
    return fs.createReadStream(f).pipe(res);
  }
  res.writeHead(404); res.end();
});

srv.listen(0, '127.0.0.1', async () => {
  const url = `http://127.0.0.1:${srv.address().port}/releases/latest`;
  const old = mainPid(); if (old) { ps(`Stop-Process -Id ${old} -Force`); await sleep(2500); }
  const before = ps(`(Get-Item '${EXE.replace(/'/g, "''")}').VersionInfo.ProductVersion`);
  const t0 = new Date().toISOString();
  spawn(EXE, [], { detached: true, stdio: 'ignore', env: { ...process.env, RA_UPDATE_URL: url } }).unref();
  let ok = false;
  for (let i = 0; i < 40 && !ok; i++) { await sleep(1000); ok = evSince(t0).some((l) => l.includes(`update: v${version} available`)); }
  check(`notice: v${version} found (installed ${before})`, ok);
  const t1 = new Date().toISOString();
  spawn(EXE, ['--qa-update-install'], { detached: true, stdio: 'ignore' }).unref();
  let installed = false, ver = '';
  for (let i = 0; i < 180 && !installed; i++) {
    await sleep(1000);
    try { ver = ps(`(Get-Item '${EXE.replace(/'/g, "''")}').VersionInfo.ProductVersion`); } catch {}
    installed = ver.startsWith(version) && !!mainPid();
  }
  const lines = evSince(t1);
  check('download verified and installer started', lines.some((l) => l.includes(`update: installing v${version}`)), lines.find((l) => /qa update install/.test(l)) || '');
  check(`installed exe is v${version} and RA restarted`, installed, ver);
  await sleep(9000);
  check('"updated" notice logged by new version', evSince(t1).some((l) => /island shown/.test(l)));
  srv.close();
  console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
  process.exit(results.every(Boolean) ? 0 : 1);
});
