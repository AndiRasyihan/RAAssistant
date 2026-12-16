// Update notices. One small request to GitHub Releases ~45 s after start and every 6 h (silent when offline).
// "Perbarui" downloads the NSIS installer, checks its SHA-512 against latest.yml, runs it silently per-user
// (--updated --force-run restarts RA afterwards) and quits. No updater library, nothing runs in between checks.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { app, net } = require('electron');

const REPO = 'AndiRasyihan/RAAssistant';
const API = () => process.env.RA_UPDATE_URL || `https://api.github.com/repos/${REPO}/releases/latest`;
const EVERY = 6 * 3600 * 1000;

// ---------------------------------------------------------------- pure helpers (unit-tested)
// Semver-ish compare of "0.2.10" vs "v0.2.9" (pre-release suffixes sort before the release).
function cmpVersion(a, b) {
  const p = (v) => { const m = String(v || '').trim().replace(/^v/i, '').match(/^(\d+)\.(\d+)\.(\d+)(?:-(.+))?/); return m ? [+m[1], +m[2], +m[3], m[4] || ''] : null; };
  const x = p(a), y = p(b);
  if (!x || !y) return 0;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i] ? 1 : -1;
  if (x[3] === y[3]) return 0;
  if (!x[3]) return 1;
  if (!y[3]) return -1;
  return x[3] > y[3] ? 1 : -1;
}
function pickAssets(rel) {
  const assets = (rel && rel.assets) || [];
  const exe = assets.find((a) => /setup.*\.exe$/i.test(a.name) && !/blockmap/i.test(a.name));
  const yml = assets.find((a) => /^latest\.yml$/i.test(a.name));
  return { exe, yml };
}
// latest.yml (electron-builder): version, path, sha512 (base64)
function parseLatestYml(text) {
  const g = (k) => { const m = String(text || '').match(new RegExp('^' + k + ':\\s*[\'"]?([^\'"\\r\\n]+)', 'm')); return m ? m[1].trim() : ''; };
  return { version: g('version'), path: g('path'), sha512: g('sha512') };
}
// Release notes as a short plain-text paragraph for the island / Settings.
function shortNotes(body, max = 280) {
  const t = String(body || '').replace(/<!--[\s\S]*?-->/g, '').replace(/[#*_`>]/g, '').replace(/\r/g, '').split('\n').map((l) => l.trim()).filter(Boolean).join(' · ');
  return t.length > max ? t.slice(0, max - 1).trimEnd() + '…' : t;
}

// ---------------------------------------------------------------- runtime
function init(ctx) {
  const t = ctx.i18n.t, L = ctx.i18n.L;
  const U = () => ctx.settings().update || {};
  let st = { status: 'idle', current: app.getVersion() };
  const pub = (patch) => { st = { ...st, ...patch }; ctx.state('update', st); ctx.rebuildTray && ctx.rebuildTray(); };
  let busy = false;

  async function getJson(url) {
    const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), 15000);
    try {
      const r = await net.fetch(url, { signal: ac.signal, headers: { 'User-Agent': 'RA-Assistant/' + app.getVersion(), Accept: 'application/vnd.github+json' }, cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } finally { clearTimeout(tm); }
  }
  async function getText(url) {
    const r = await net.fetch(url, { headers: { 'User-Agent': 'RA-Assistant' }, cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.text();
  }

  async function check(manual) {
    if (busy || st.status === 'downloading') return st;
    if (!manual && U().auto === false) return st;
    busy = true;
    try {
      if (manual) pub({ status: 'checking' });
      const rel = await getJson(API());
      const version = String(rel.tag_name || rel.name || '').replace(/^v/i, '');
      const { exe, yml } = pickAssets(rel);
      const newer = cmpVersion(version, app.getVersion()) > 0 && exe;
      if (!newer) { pub({ status: 'latest', checkedAt: Date.now(), version: '', error: '' }); return st; }
      const info = { status: 'available', version, notes: shortNotes(rel.body), exeUrl: exe.browser_download_url, ymlUrl: yml ? yml.browser_download_url : '', size: exe.size || 0, checkedAt: Date.now(), error: '' };
      const quiet = !manual && (U().skip === version || (U().remindUntil || 0) > Date.now());
      const isNew = st.version !== version;
      if (isNew) ctx.evlog && ctx.evlog(`update: v${version} available${quiet ? ' (quiet)' : ''}`);
      pub(info);
      if (!quiet && (manual || isNew || st.notified !== version)) {
        st.notified = version;
        ctx.toast({ kind: 'update', version, title: `${t('update.available')} · v${version}`, body: info.notes || L('Versi baru RA Assistant siap dipasang.', 'A new RA Assistant version is ready.'), icon: 'download', urgent: true, ms: 20000 });
      }
    } catch (e) {
      // Offline / rate-limited: stay silent unless the user asked.
      pub(manual ? { status: 'error', error: String(e.message || e) } : { status: st.status === 'checking' ? 'idle' : st.status });
    } finally { busy = false; }
    return st;
  }

  async function install() {
    if (st.status !== 'available' && st.status !== 'error') await check(true);
    if (!st.exeUrl) return { error: 'no update' };
    if (st.status === 'downloading') return { ok: true };
    const dir = path.join(os.tmpdir(), 'RAAssistant-update');
    try { fs.mkdirSync(dir, { recursive: true }); } catch {}
    const file = path.join(dir, `RA Assistant Setup ${st.version}.exe`);
    try {
      pub({ status: 'downloading', progress: 0, error: '' });
      const want = st.ymlUrl ? parseLatestYml(await getText(st.ymlUrl)).sha512 : '';
      const r = await net.fetch(st.exeUrl, { headers: { 'User-Agent': 'RA-Assistant' } });
      if (!r.ok || !r.body) throw new Error('HTTP ' + r.status);
      const total = +r.headers.get('content-length') || st.size || 0;
      const hash = crypto.createHash('sha512');
      const out = fs.createWriteStream(file);
      const reader = r.body.getReader();
      let got = 0, lastPub = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const b = Buffer.from(value);
        hash.update(b); got += b.length;
        if (!out.write(b)) await new Promise((res) => out.once('drain', res));
        if (total && Date.now() - lastPub > 400) { lastPub = Date.now(); pub({ progress: Math.min(0.99, got / total) }); }
      }
      await new Promise((res, rej) => out.end((e) => (e ? rej(e) : res())));
      const sha = hash.digest('base64');
      if (want && sha !== want) { try { fs.unlinkSync(file); } catch {} throw new Error(L('File pembaruan rusak (checksum tidak cocok)', 'Update file is corrupt (checksum mismatch)')); }
      pub({ status: 'installing', progress: 1 });
      ctx.evlog && ctx.evlog(`update: installing v${st.version}`);
      ctx.data.set('updatedFrom', app.getVersion());
      // NSIS per-user, silent; --force-run starts the new version when done. The installer also closes us.
      spawn(file, ['/S', '--updated', '--force-run'], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
      setTimeout(() => ctx.quit ? ctx.quit('update') : app.exit(0), 600);
      return { ok: true };
    } catch (e) {
      pub({ status: 'error', error: String(e.message || e) });
      return { error: String(e.message || e) };
    }
  }

  ctx.handle('update.check', () => check(true));
  ctx.handle('update.install', () => install());
  ctx.handle('update.later', () => { ctx.settingsStore.set('update.remindUntil', Date.now() + 24 * 3600 * 1000); return true; });
  ctx.handle('update.skip', () => { ctx.settingsStore.set('update.skip', st.version || ''); return true; });
  ctx.handle('update.state', () => st);
  ctx.updateState = () => st;
  ctx.updateInstall = install;

  // After an update: say so once.
  const from = ctx.data.get('updatedFrom');
  if (from && cmpVersion(app.getVersion(), from) > 0) {
    ctx.data.set('updatedFrom', '');
    setTimeout(() => ctx.toast({ kind: 'notif', title: `${t('update.done')} v${app.getVersion()}`, body: L('Dari v', 'From v') + from, icon: 'check', ms: 8000 }), 6000);
  }
  ctx.state('update', st);
  const first = setTimeout(() => check(false), process.env.RA_UPDATE_URL ? 3000 : 45000);
  const every = setInterval(() => check(false), EVERY);
  ctx.bus.on('quit', () => { clearTimeout(first); clearInterval(every); });
}

module.exports = { init, cmpVersion, pickAssets, parseLatestYml, shortNotes };
