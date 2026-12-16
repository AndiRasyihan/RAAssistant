const { app, BrowserWindow, ipcMain, screen, Tray, Menu, nativeImage, shell, Notification, globalShortcut, powerMonitor, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { EventEmitter } = require('events');
const { JsonStore } = require('./store');
const DEFAULTS = require('./defaults');
const i18n = require('../shared/i18n');
const { PSHelper } = require('./pshost');

app.setName('RAAssistant');
app.setAppUserModelId('RA.Assistant');
// Keep the footprint small: no GPU-heavy features we don't need.
app.commandLine.appendSwitch('disable-features', 'HardwareMediaKeyHandling,MediaSessionService,SpareRendererForSitePerProcess,CalculateNativeWinOcclusion,Vulkan,WebGPU');
// SwiftShader (vk_swiftshader.dll) is unsigned and gets blocked by Smart App Control; never fall back to it.
app.commandLine.appendSwitch('disable-software-rasterizer');
app.commandLine.appendSwitch('use-angle', 'd3d11');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

if (!app.requestSingleInstanceLock()) {
  // Another copy owns the island; record which exe handed off so "it vanished" reports are diagnosable.
  try { fs.appendFileSync(path.join(app.getPath('userData'), 'events.log'), `${new Date().toISOString()} second instance (${path.basename(process.execPath)}) -> handed off, exiting\n`); } catch {}
  app.quit(); process.exit(0);
}

const DEBUG_LOG = process.env.RA_DEBUG ? require('path').join(require('os').tmpdir(), 'ra_debug.log') : null;
function dlog(...a) { if (DEBUG_LOG) try { require('fs').appendFileSync(DEBUG_LOG, new Date().toISOString().slice(11, 23) + ' ' + a.map((x) => typeof x === 'string' ? x : JSON.stringify(x)).join(' ') + '\n'); } catch {} }
// Errors always go to %APPDATA%\RAAssistant\error.log (small, rotated) so problems can be diagnosed.
function errlog(where, e) {
  try {
    const f = require('path').join(app.getPath('userData'), 'error.log');
    const fs0 = require('fs');
    if (fs0.existsSync(f) && fs0.statSync(f).size > 512 * 1024) fs0.renameSync(f, f + '.old');
    fs0.appendFileSync(f, `${new Date().toISOString()} [${where}] ${e && e.stack || e}\n`);
  } catch {}
  dlog('ERR', where, String(e && e.stack || e));
}
process.on('uncaughtException', (e) => { errlog('uncaught', e); evlog('uncaught exception: ' + (e && e.message)); });
process.on('unhandledRejection', (e) => errlog('unhandled', e));
// Every way the main process ends leaves a line in events.log.
process.on('exit', (code) => { let q = false; try { q = quitting; } catch {} evlog(`process exit (code ${code}, ${q ? 'requested' : 'UNEXPECTED'}, ${path.basename(process.execPath)})`); });

const ROOT = path.join(__dirname, '..');
const APP_DIR = path.join(ROOT, '..');
const PACKAGED = app.isPackaged;
// Files that other programs (PowerShell, Windows shell) must open live outside app.asar.
const unpacked = (p) => p.replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');
const ASSETS = unpacked(path.join(ROOT, 'assets'));
const PS_DIR = unpacked(path.join(ROOT, 'ps'));
const OFFICE = ['winword.exe', 'excel.exe', 'powerpnt.exe', 'outlook.exe', 'olk.exe', 'onenote.exe', 'msaccess.exe', 'mspub.exe', 'visio.exe'];
const SELF_EXES = [...new Set(['electron.exe', 'ra assistant.exe', path.basename(process.execPath).toLowerCase()])];

const paths = {
  userData: app.getPath('userData'),
  cache: path.join(process.env.LOCALAPPDATA || app.getPath('temp'), 'RAAssistant', 'Cache')
};
const settings = new JsonStore(path.join(paths.userData, 'settings.json'), DEFAULTS);
// Software compositing: measured, GPU compositing costs ~+90 MB and slightly more CPU for this small transparent
// window. Motion smoothness is a CSS frame budget instead (appearance.motion: smooth ~30 fps | eco ~5 fps).
if (!process.argv.includes('--gpu')) app.disableHardwareAcceleration();
// Tabs added in later versions are appended to a saved tab list.
for (const t of DEFAULTS.behaviour.tabs) if (!settings.data.behaviour.tabs.some((x) => x.id === t.id)) settings.data.behaviour.tabs.push({ ...t });
const data = new JsonStore(path.join(paths.userData, 'data.json'), {
  todos: [], events: [], reminders: [], drink: {}, lyricOffsets: {}, lyricSkip: {}, shelf: [], stats: {}
});
i18n.setLang(settings.get('lang'));

const bus = new EventEmitter();
bus.setMaxListeners(50);
const stateCache = {};
const handlers = {};
let island = null, settingsWin = null, tray = null, lyricsWin = null, pillWin = null;
let focusRequestedAt = 0;
const view = { fg: { exe: '', full: false, top: false }, activity: false, forcedHidden: false, mode: 'normal', hovering: false };

let perf = null; // CPU watchdog, see startPerf()
const ctx = {
  app, bus, paths, settingsStore: settings, data, i18n, ASSETS, APP_DIR,
  settings: () => settings.data,
  state(key, value) {
    stateCache[key] = value;
    if (perf) perf.countState(key);
    for (const w of [island, settingsWin, lyricsWin, pillWin]) if (w && !w.isDestroyed()) w.webContents.send('ra:state', key, value);
  },
  getState: (k) => stateCache[k],
  dlog: (...a) => dlog(...a),
  evlog: (m) => evlog(m),
  handle(name, fn) { handlers[name] = fn; },
  island: () => island,
  toast(item) { ctx.state('toast', { id: Date.now() + Math.random(), at: Date.now(), ...item }); },
  osNotify(title, body, onClick) {
    if (!Notification.isSupported()) return;
    const n = new Notification({ title, body, icon: path.join(ASSETS, 'icon.png'), silent: false });
    if (onClick) n.on('click', onClick);
    n.show();
  },
  sys: null
};

// ------------------------------------------------------------------ windows
function targetDisplay() {
  const m = settings.get('appearance.monitor');
  if (m && m !== 'primary') {
    const d = screen.getAllDisplays().find((x) => String(x.id) === String(m));
    if (d) return d;
  }
  return screen.getPrimaryDisplay();
}

function scale() {
  const s = settings.get('appearance.size');
  if (s === 'auto' || !s) {
    const d = targetDisplay();
    return d.workArea.width < 1400 ? 0.9 : 1;
  }
  return Number(s) / 100;
}

const BASE_W = 760, BASE_H = 560;
function placeIsland() {
  if (!islandAlive()) return;
  const d = targetDisplay();
  const k = scale();
  const w = Math.round(BASE_W * k), h = Math.round(BASE_H * k);
  island.setBounds({ x: Math.round(d.bounds.x + (d.bounds.width - w) / 2), y: d.bounds.y, width: w, height: h });
  island.webContents.setZoomFactor(k);
  ctx.state('zoom', k);
}

function webPrefs(extra = {}) {
  return {
    preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false,
    sandbox: true, spellcheck: false, ...extra
  };
}

// Lifecycle events (close attempts, crashes, recreation) go to %APPDATA%\RAAssistant\events.log.
function evlog(msg) {
  try {
    const f = path.join(app.getPath('userData'), 'events.log');
    if (fs.existsSync(f) && fs.statSync(f).size > 256 * 1024) fs.renameSync(f, f + '.old');
    fs.appendFileSync(f, `${new Date().toISOString()} ${msg}\n`);
  } catch {}
  dlog('EV', msg);
}
ctx.evlog = evlog;
ctx.quit = (src) => quit(src);
ctx.rebuildTray = () => rebuildTrayMenu();

let quitting = false;
const islandAlive = () => !!island && !island.isDestroyed();
let recreateT = null, recreateCount = 0, recreateWindowStart = 0;
// Bring the island back after it was destroyed or its renderer died. Backs off if it keeps failing.
function recreateIsland(reason) {
  if (quitting || recreateT) return;
  const now = Date.now();
  if (now - recreateWindowStart > 60000) { recreateWindowStart = now; recreateCount = 0; }
  recreateCount++;
  const delay = recreateCount <= 3 ? 500 : 15000;
  evlog(`island recreate (${reason}) #${recreateCount} in ${delay}ms`);
  recreateT = setTimeout(() => {
    recreateT = null;
    if (quitting) return;
    const old = island;
    island = null; softHidden = false; pointerInside = false; hitRects = [];
    try { if (old && !old.isDestroyed()) old.destroy(); } catch {}
    try { createIsland(); } catch (e) { errlog('createIsland', e); recreateIsland('create failed'); }
  }, delay);
}

function createIsland() {
  island = new BrowserWindow({
    // 'toolbar' = WS_EX_TOOLWINDOW: Windows never gives it a taskbar button or Alt+Tab entry. skipTaskbar alone
    // (ITaskbarList::DeleteTab) is not durable: Explorer re-adds the button after some show/focus changes.
    type: 'toolbar',
    width: BASE_W, height: BASE_H, frame: false, transparent: true, resizable: false, movable: false,
    skipTaskbar: true, alwaysOnTop: true, hasShadow: false, show: false, focusable: false, fullscreenable: false,
    minimizable: false, maximizable: false, backgroundColor: '#00000000', title: 'RA Assistant',
    webPreferences: webPrefs({ backgroundThrottling: false })
  });
  island.setAlwaysOnTop(true, 'screen-saver');
  island.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  island.setIgnoreMouseEvents(true, { forward: true });
  island.setContentProtection(!!settings.get('capture.hideFromCapture'));
  island.loadFile(path.join(ROOT, 'renderer', 'island', 'island.html'));
  const win = island;
  win.once('ready-to-show', () => { if (win !== island) return; placeIsland(); island.showInactive(); applyVisibility(true); evlog('island shown'); });
  win.on('blur', () => {
    if (win !== island) return;
    if (Date.now() - focusRequestedAt < 1000) return; // spurious blur while we are taking focus
    island.webContents.send('ra:blur');
    if (island.isFocusable()) { setIslandFocusable(false); applyIgnore(); }
  });
  // The island is not a normal window: Alt+F4, "End task" or WM_CLOSE must never remove it.
  // Only the tray's "Quit" ends RA Assistant.
  win.on('close', (e) => { if (!quitting) { e.preventDefault(); evlog('island close blocked'); } });
  win.on('closed', () => { if (win === island) { island = null; if (!quitting) recreateIsland('closed'); } });
  win.webContents.on('render-process-gone', (e, d) => { evlog(`island renderer gone: ${d.reason} (${d.exitCode})`); if (win === island) recreateIsland('renderer ' + d.reason); });
  win.on('unresponsive', () => {
    evlog('island unresponsive');
    setTimeout(() => { if (win === island && !quitting) { evlog('island still unresponsive -> reload'); recreateIsland('unresponsive'); } }, 8000);
  });
  win.on('responsive', () => evlog('island responsive again'));
  win.webContents.on('did-fail-load', (e, code, desc) => { evlog(`island load failed ${code} ${desc}`); if (win === island) recreateIsland('load failed'); });
}
// Re-assert topmost occasionally; some fullscreen apps steal it. Also a watchdog: the island must exist.
setInterval(() => {
  if (quitting) return;
  if (!islandAlive()) { if (app.isReady()) recreateIsland('watchdog'); return; }
  if (!softHidden) island.setAlwaysOnTop(true, 'screen-saver');
}, 15000);

// Make the island visible again (second launch, tray, after Explorer restarts…).
function restoreIsland(reason) {
  evlog('restore island: ' + reason);
  if (!islandAlive()) { recreateIsland(reason); return; }
  view.forcedHidden = false; view.trayShown = true;
  island.setAlwaysOnTop(true, 'screen-saver');
  if (!island.isVisible()) island.showInactive();
  placeIsland();
  applyVisibility(true);
  rebuildTrayMenu();
}

function openSettings(section) {
  if (settingsWin && !settingsWin.isDestroyed()) {
    settingsWin.show(); settingsWin.focus();
    if (section) settingsWin.webContents.send('ra:section', section);
    return;
  }
  settingsWin = new BrowserWindow({
    width: 1000, height: 720, minWidth: 820, minHeight: 560, show: false, title: i18n.t('set.title'),
    backgroundColor: '#111216', autoHideMenuBar: true, icon: path.join(ASSETS, 'icon.png'),
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#111216', symbolColor: '#d6d6e0', height: 36 },
    webPreferences: webPrefs()
  });
  settingsWin.loadFile(path.join(ROOT, 'renderer', 'settings', 'settings.html'), { query: section ? { section } : {} }).catch((e) => errlog('settings load', e));
  settingsWin.once('ready-to-show', () => { dlog('settings ready'); settingsWin.show(); });
  settingsWin.webContents.on('console-message', (e, level, msg, line, src) => { if (level >= 2) errlog('settings console', `${msg} @${src}:${line}`); });
  // Destroyed on close to free memory; recreated on demand.
  settingsWin.on('closed', () => { settingsWin = null; });
}

function createTray() {
  const img = nativeImage.createFromPath(path.join(ASSETS, 'tray.png'));
  tray = new Tray(img.isEmpty() ? nativeImage.createEmpty() : img);
  tray.setToolTip('RA Assistant');
  tray.on('click', () => toggleForcedHidden());
  rebuildTrayMenu();
}

function rebuildTrayMenu() {
  if (!tray) return;
  const t = i18n.t;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'RA Assistant', enabled: false },
    { type: 'separator' },
    { label: view.forcedHidden || settings.get('behaviour.visibility') === 'hidden' ? t('tray.show') : t('tray.hide'), click: () => toggleForcedHidden() },
    { label: t('tray.capture'), click: () => bus.emit('capture:menu') },
    { label: t('tray.focus'), click: () => ctx.state('cmd', { cmd: 'focus', at: Date.now() }) },
    { label: t('tray.settings'), click: () => openSettings() },
    ...(stateCache.update && stateCache.update.status === 'available' ? [{ label: `${t('update.available')} ? v${stateCache.update.version}`, click: () => handlers['update.install']() }] : []),
    { type: 'separator' },
    { label: t('tray.quit'), click: () => quit('tray') }
  ]));
}

function toggleForcedHidden() {
  if (settings.get('behaviour.visibility') === 'hidden') {
    view.forcedHidden = false;
    view.trayShown = !view.trayShown;
  } else {
    view.forcedHidden = !view.forcedHidden;
  }
  applyVisibility(true);
  rebuildTrayMenu();
}

// ------------------------------------------------------------------ visibility / fullscreen / shrink
function computeMode() {
  const b = settings.get('behaviour');
  const fg = view.fg;
  if (view.qaNormal) return 'normal'; // QA measurements: keep the pill visible regardless of the foreground window
  if (view.forcedHidden) return 'hidden';
  if (b.visibility === 'hidden' && !view.trayShown) return 'hidden';
  const exe = (fg.exe || '').toLowerCase();
  if (exe && b.hideApps.map((x) => x.toLowerCase()).includes(exe)) return 'hidden';
  if (fg.full && b.autoHideFullscreen) return 'fullscreen';
  if (b.visibility === 'activity' && !view.activity && !view.hovering && !view.trayShown) return 'peek';
  if (isBrowserFg() && !view.hovering && !revealed()) return 'browser';
  if (b.onTop === 'shrink' && fg.top && !view.hovering && !revealed()) {
    const noShrink = OFFICE.concat(b.noShrinkApps.map((x) => x.toLowerCase()));
    if (!noShrink.includes(exe)) return 'shrink';
  }
  return 'normal';
}

// Keyboard-triggered panels (e.g. the capture shortcut) unfold a tucked island for a moment.
let revealUntil = 0, revealTimer = null;
function revealed() { return Date.now() < revealUntil; }
ctx.reveal = (ms = 4500) => {
  revealUntil = Date.now() + ms;
  clearTimeout(revealTimer);
  revealTimer = setTimeout(() => applyVisibility(), ms + 50);
  applyVisibility();
};

function isBrowserFg() {
  const b = settings.get('behaviour');
  const exe = (view.fg.exe || '').toLowerCase();
  return !!(b.browserNotch && exe && (b.browserApps || []).map((x) => x.toLowerCase()).includes(exe));
}

function applyVisibility(force) {
  if (!islandAlive()) return;
  const mode = computeMode();
  const notch = isBrowserFg();
  if (mode === view.mode && notch === view.notch && !force) return;
  view.mode = mode; view.notch = notch;
  ctx.state('layout', { mode, notch });
  const hide = mode === 'hidden' || mode === 'fullscreen';
  softHide(hide);
  updateLyricsOverlay();
}

// hide()/show() on this transparent window breaks click delivery afterwards, so "hiding" is done by
// making it fully transparent and click-through instead.
let softHidden = false;
function softHide(on) {
  if (!islandAlive() || on === softHidden) return;
  softHidden = on;
  island.setOpacity(on ? 0 : 1);
  if (on) { pointerInside = false; island.setIgnoreMouseEvents(true); }
  else { island.setAlwaysOnTop(true, 'screen-saver'); island.setIgnoreMouseEvents(true, { forward: true }); }
}
ctx.islandHidden = () => softHidden;
ctx.overlays = () => [island, lyricsWin, pillWin];
ctx.fg = () => view.fg;

// Lyrics stay on top over borderless-fullscreen games (click-through window).
function updateLyricsOverlay() {
  const want = view.mode === 'fullscreen' && settings.get('behaviour.musicFullscreen') && !!(stateCache.media && stateCache.media.status === 4);
  if (want && !lyricsWin) {
    const d = targetDisplay();
    lyricsWin = new BrowserWindow({
      type: 'toolbar',
      width: 900, height: 100, x: Math.round(d.bounds.x + (d.bounds.width - 900) / 2), y: d.bounds.y + 6,
      frame: false, transparent: true, resizable: false, skipTaskbar: true, focusable: false, alwaysOnTop: true,
      hasShadow: false, show: false, backgroundColor: '#00000000', webPreferences: webPrefs()
    });
    lyricsWin.setAlwaysOnTop(true, 'screen-saver');
    lyricsWin.setIgnoreMouseEvents(true);
    lyricsWin.setContentProtection(!!settings.get('capture.hideFromCapture'));
    lyricsWin.loadFile(path.join(ROOT, 'renderer', 'island', 'lyrics-overlay.html'));
    lyricsWin.once('ready-to-show', () => lyricsWin && lyricsWin.showInactive());
    lyricsWin.on('closed', () => { lyricsWin = null; });
  } else if (!want && lyricsWin) {
    lyricsWin.destroy(); lyricsWin = null;
  }
}

// Detachable, draggable timer pill.
function openPill(open) {
  if (!open) { if (pillWin) { pillWin.destroy(); pillWin = null; } return; }
  if (pillWin) return;
  const d = targetDisplay();
  pillWin = new BrowserWindow({
    type: 'toolbar',
    width: 190, height: 54, x: d.workArea.x + d.workArea.width - 230, y: d.workArea.y + 90, frame: false, transparent: true,
    resizable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, focusable: false, backgroundColor: '#00000000',
    webPreferences: webPrefs()
  });
  pillWin.setAlwaysOnTop(true, 'screen-saver');
  pillWin.setContentProtection(!!settings.get('capture.hideFromCapture'));
  pillWin.loadFile(path.join(ROOT, 'renderer', 'island', 'pill.html'));
  pillWin.on('closed', () => { pillWin = null; ctx.state('pillOpen', false); });
  ctx.state('pillOpen', true);
}

// ------------------------------------------------------------------ shortcuts / autostart
function shortcutPaths() {
  const programs = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs');
  return { start: path.join(programs, 'RA Assistant.lnk'), startup: path.join(programs, 'Startup', 'RA Assistant.lnk') };
}
function shortcutSpec() {
  // Installed build: the shortcut runs "RA Assistant.exe" directly. Dev copy: stock electron.exe + app folder.
  if (PACKAGED) {
    return { target: process.execPath, args: '', cwd: path.dirname(process.execPath), description: 'RA Assistant', icon: process.execPath, iconIndex: 0, appUserModelId: 'RA.Assistant' };
  }
  return {
    target: process.execPath, args: `"${APP_DIR}"`, cwd: APP_DIR, description: 'RA Assistant',
    icon: path.join(ASSETS, 'icon.ico'), iconIndex: 0, appUserModelId: 'RA.Assistant'
  };
}
// A shortcut is stale when it launches another copy of RA (e.g. the old dev copy after installing the .exe).
function shortcutStale(file) {
  try {
    const l = shell.readShortcutLink(file), s = shortcutSpec();
    return path.resolve(l.target).toLowerCase() !== path.resolve(s.target).toLowerCase() || (l.args || '') !== s.args;
  } catch { return true; }
}
// Installed build owns the shortcuts: repoint any that still start the dev copy, so only one RA starts.
function healShortcuts() {
  const p = shortcutPaths();
  if (fs.existsSync(p.start) && shortcutStale(p.start)) { evlog('repoint Start Menu shortcut'); ensureShortcuts(); return; }
  // The autostart shortcut must match the setting (it can go missing, or still start the dev copy).
  const want = !!settings.get('autostart'), has = fs.existsSync(p.startup);
  if (want !== has || (has && shortcutStale(p.startup))) { evlog(`sync autostart shortcut (want ${want}, had ${has})`); setAutostart(want); }
  cleanStrayShortcut();
  removeLegacyTask();
}
// Early source-only builds registered a logon task that starts the repo copy (node_modules\electron). It wins the
// single-instance race at logon, so the installed app exits and the stale dev copy owns the island.
function removeLegacyTask() {
  const { execFile } = require('child_process');
  const TN = 'RA Assistant AutoStart';
  execFile('schtasks.exe', ['/Query', '/TN', TN, '/XML'], { windowsHide: true }, (err, out) => {
    if (err || !/node_modules\\electron\\dist\\electron\.exe/i.test(out || '')) return;
    execFile('schtasks.exe', ['/Delete', '/TN', TN, '/F'], { windowsHide: true }, (e2) => evlog(e2 ? 'legacy logon task: delete failed' : 'legacy logon task removed'));
  });
}
function ensureShortcuts() {
  const p = shortcutPaths();
  try { shell.writeShortcutLink(p.start, fs.existsSync(p.start) ? 'replace' : 'create', shortcutSpec()); } catch (e) { errlog('shortcut', e); }
  cleanStrayShortcut();
  setAutostart(settings.get('autostart'));
}
// Electron may add a bare "Electron.lnk" for our AUMID; it shadows "RA Assistant" in Start search.
function cleanStrayShortcut() {
  try {
    const stray = path.join(path.dirname(shortcutPaths().start), 'Electron.lnk');
    if (!fs.existsSync(stray)) return;
    const l = shell.readShortcutLink(stray);
    const t = path.resolve(l.target).toLowerCase();
    const ours = t === path.resolve(process.execPath).toLowerCase() || /raassistant[\\/]node_modules[\\/]electron[\\/]/.test(t);
    if (ours && !l.args) fs.unlinkSync(stray);
  } catch (e) { errlog('shortcut-cleanup', e); }
}
function setAutostart(on) {
  const p = shortcutPaths();
  try {
    if (on) shell.writeShortcutLink(p.startup, fs.existsSync(p.startup) ? 'replace' : 'create', shortcutSpec());
    else if (fs.existsSync(p.startup)) fs.unlinkSync(p.startup);
  } catch (e) { errlog('autostart', e); }
}

let captureAccel = null;
function registerCaptureShortcut() {
  if (captureAccel) { try { globalShortcut.unregister(captureAccel); } catch {} captureAccel = null; }
  const acc = settings.get('capture.shortcut');
  if (!acc) return;
  try { if (globalShortcut.register(acc, () => bus.emit('capture:shortcut'))) captureAccel = acc; } catch {}
}

// ------------------------------------------------------------------ IPC
ipcMain.handle('ra', async (e, cmd, args) => {
  const fn = handlers[cmd];
  if (!fn) return { error: 'unknown ' + cmd };
  if (perf) perf.countIpc(cmd);
  try { return await fn(...(args || []), e.sender); } catch (err) { return { error: String(err && err.message || err) }; }
});
ipcMain.on('ra:ignore', (e, ignore) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (w) w.setIgnoreMouseEvents(!!ignore, { forward: true });
});
ipcMain.on('ra:hover', (e, on) => {
  view.hovering = !!on;
  applyVisibility();
});
ipcMain.on('ra:focus', (e, on) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (!w) return;
  if (islandAlive() && w === island) {
    // The island is normally non-focusable so clicking it never steals focus; text inputs opt in.
    if (on) {
      focusRequestedAt = Date.now();
      setIslandFocusable(true);
      // Windows' foreground lock blocks focus() from a background app (and isFocused() may still
      // report true), so ask the helper to bring the island to the foreground.
      if (ctx.sys) {
        const hb = island.getNativeWindowHandle();
        ctx.sys.send({ c: 'focusHwnd', h: hb.length >= 8 ? Number(hb.readBigUInt64LE(0)) : hb.readUInt32LE(0) });
      }
    } else if (island.isFocusable()) { setIslandFocusable(false); }
    applyIgnore();
    return;
  }
  if (on) w.focus(); else w.blur();
});

// Interactive regions reported by the island renderer; everything else is click-through.
let hitRects = [];
let pointerInside = false;
let lastCursor = null;
let dwellSince = 0;
const TUCKED = ['shrink', 'peek', 'browser'];
ctx.handle('log', (...a) => { dlog('[renderer]', ...a.slice(0, -1)); });
ctx.handle('rects', (rects) => { hitRects = Array.isArray(rects) ? rects : []; return true; });
// setFocusable() rewrites the window's extended style (dropping WS_EX_TOOLWINDOW), which made the
// island appear in the taskbar where "Close window" could target it. Re-assert skipTaskbar every time.
function setIslandFocusable(on) {
  if (!islandAlive()) return;
  island.setFocusable(on);
  island.setSkipTaskbar(true);
}
// setFocusable() rewrites the window's extended style, so re-assert click-through state afterwards.
function applyIgnore() {
  if (!islandAlive()) return;
  if (pointerInside) island.setIgnoreMouseEvents(false); else island.setIgnoreMouseEvents(true, { forward: true });
}
function pollCursor() {
  if (!islandAlive() || !island.isVisible() || softHidden) return;
  const p = screen.getCursorScreenPoint();
  const b = island.getBounds();
  const x = p.x - b.x, y = p.y - b.y;
  const raw = hitRects.some(([l, t, w, h]) => x >= l - 2 && x <= l + w + 2 && y >= t - 2 && y <= t + h + 2);
  // A tucked-away island only opens once the cursor rests on it, so passing by doesn't pop it open.
  let inside = raw;
  if (!raw) dwellSince = 0;
  else if (!pointerInside && TUCKED.includes(view.mode)) {
    if (!dwellSince) dwellSince = Date.now();
    if (Date.now() - dwellSince < (settings.get('behaviour.hoverDelay') || 0)) inside = false;
  }
  if (inside !== pointerInside) {
    pointerInside = inside;
    if (inside) island.setIgnoreMouseEvents(false); else island.setIgnoreMouseEvents(true, { forward: true });
    view.hovering = inside;
    applyVisibility();
    ctx.state('pointer', { inside });
  }
  if (settings.get('mascot.eyeMotion') === 'follow' && (!lastCursor || lastCursor.x !== p.x || lastCursor.y !== p.y)) {
    lastCursor = p;
    island.webContents.send('ra:state', 'cursor', { x: x / b.width, y: y / b.height });
  }
}
setInterval(pollCursor, 120);
ipcMain.on('ra:drag-out', (e, file) => {
  try { e.sender.startDrag({ file, icon: nativeImage.createFromPath(path.join(ASSETS, 'tray.png')) }); } catch {}
});
ipcMain.on('ra:pill-move', (e, dx, dy) => {
  if (!pillWin) return;
  const b = pillWin.getBounds();
  pillWin.setPosition(b.x + dx, b.y + dy);
});

function motionMode() { return process.env.RA_QA_MOTION || (settings.get('appearance.motion') === 'eco' ? 'eco' : 'smooth'); }
ctx.motion = motionMode;
ctx.handle('init', () => ({ settings: settings.data, state: stateCache, lang: i18n.getLang(), platform: process.platform, version: require('../../package.json').version, qaMotion: process.env.RA_QA_MOTION || '' }));
ctx.handle('settings.set', (p, v) => {
  settings.set(p, v);
  return true;
});
ctx.handle('settings.get', () => settings.data);
ctx.handle('data.get', (p) => data.get(p));
ctx.handle('data.set', (p, v) => { data.set(p, v); return true; });
ctx.handle('openSettings', (section) => openSettings(section));
ctx.handle('activity', (on) => { view.activity = !!on; applyVisibility(); });
ctx.handle('pill', (open) => openPill(open));
ctx.handle('timer.state', (s) => { ctx.state('timer', s); return true; });
ctx.handle('timer.cmd', (a) => { ctx.state('cmd', { cmd: 'timer', a, at: Date.now() }); return true; });
ctx.handle('openPath', (p) => shell.openPath(p));
ctx.handle('showItem', (p) => shell.showItemInFolder(p));
ctx.handle('openExternal', (u) => { if (/^(https?|ms-settings|zoommtg|msteams):/i.test(u)) shell.openExternal(u); });
ctx.handle('displays', () => screen.getAllDisplays().map((d, i) => ({ id: String(d.id), label: `${i + 1}: ${d.size.width}×${d.size.height}${d.id === screen.getPrimaryDisplay().id ? ' (utama)' : ''}` })));
ctx.handle('paths', () => ({ ...paths, pictures: app.getPath('pictures'), videos: app.getPath('videos'), downloads: app.getPath('downloads'), appDir: APP_DIR }));
// Settings' "Quit" button: confirm first so a stray click never ends RA Assistant.
ctx.handle('quit', async () => {
  const id = settings.get('lang') !== 'en';
  const opts = {
    type: 'question', buttons: id ? ['Keluar', 'Batal'] : ['Quit', 'Cancel'], defaultId: 1, cancelId: 1, noLink: true,
    title: 'RA Assistant', message: id ? 'Keluar dari RA Assistant?' : 'Quit RA Assistant?',
    detail: id ? 'Island akan hilang sampai RA Assistant dibuka lagi.' : 'The island will be gone until RA Assistant is started again.'
  };
  const parent = settingsWin && !settingsWin.isDestroyed() ? settingsWin : undefined;
  const r = parent ? await dialog.showMessageBox(parent, opts) : await dialog.showMessageBox(opts);
  if (r.response === 0) quit('settings'); else evlog('quit cancelled (settings)');
});

settings.onChange((p, v) => {
  if (p === 'lang') { i18n.setLang(v); rebuildTrayMenu(); }
  if (p.startsWith('appearance.size') || p.startsWith('appearance.monitor')) placeIsland();
  if (p === 'capture.hideFromCapture') for (const w of [island, lyricsWin, pillWin]) if (w && !w.isDestroyed()) w.setContentProtection(!!v);
  if (p === 'capture.shortcut') registerCaptureShortcut();
  if (p === 'autostart') setAutostart(v);
  if (p.startsWith('behaviour')) { applyVisibility(true); rebuildTrayMenu(); }
  for (const w of [island, settingsWin, lyricsWin, pillWin]) if (w && !w.isDestroyed()) w.webContents.send('ra:settings', settings.data, p);
  bus.emit('settings', p, v);
});

// ------------------------------------------------------------------ system helper
function startSystemHelper() {
  const sys = new PSHelper(path.join(PS_DIR, 'sys.ps1'));
  ctx.sys = sys;
  sys.on('fg', (m) => {
    if (SELF_EXES.includes(m.exe)) return; // our own windows got focus; keep previous decision
    view.fg = m;
    bus.emit('fg', m);
    applyVisibility();
  });
  sys.on('vol', (m) => { const first = !stateCache.volume; ctx.state('volume', { v: m.v, muted: m.muted, osd: !first, at: Date.now() }); });
  sys.on('caps', (m) => ctx.state('caps', { on: m.on, at: Date.now() }));
  sys.on('bri', (m) => ctx.state('brightness', { v: m.v, at: Date.now() }));
  sys.on('media', (m) => { bus.emit('media', m); });
  sys.on('privacy', (m) => bus.emit('privacy', m));
  sys.on('mics', (m) => bus.emit('mics', m));
  sys.on('netcat', (m) => bus.emit('netcat', m));
  sys.on('bt', (m) => bus.emit('bt', m));
  sys.on('pnp', (m) => bus.emit('pnp', m));
  sys.on('wifi', (m) => bus.emit('wifi', m));
  sys.on('clip', (m) => bus.emit('clip', m));
  sys.on('focusAck', (m) => dlog('focusAck', m));
  sys.on('stderr', (s) => { dlog('[sys]', s); });
  sys.on('perf', (m) => perf && perf.onHelperPerf(m));
  sys.start();
  ctx.handle('media', (a, v) => sys.send({ c: 'media', a, v }));
  ctx.handle('volume', (v) => sys.send({ c: 'vol', v }));
  ctx.handle('volumeDelta', (d) => {
    const cur = stateCache.volume ? stateCache.volume.v : 0.5;
    sys.send({ c: 'vol', v: Math.max(0, Math.min(1, Math.round((cur + d) * 100) / 100)) });
  });
  ctx.handle('mics', (mute) => sys.send({ c: 'mics', v: !!mute }));
  ctx.focusApp = (exe, title) => { sys.send({ c: 'focus', exe: exe.toLowerCase(), title: title || '' }); return { ok: true }; };
  ctx.uia = (req) => new Promise((resolve) => {
    const { spawn } = require('child_process');
    const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(PS_DIR, 'uia.ps1')], { windowsHide: true });
    let out = '';
    const t = setTimeout(() => { try { p.kill(); } catch {} resolve({ ok: false, error: 'timeout' }); }, 20000);
    p.stdout.on('data', (d) => { out += d; });
    p.on('close', () => {
      clearTimeout(t);
      const line = out.split(/\r?\n/).find((l) => l.startsWith('{'));
      try { resolve(JSON.parse(line)); } catch { resolve({ ok: false, error: 'no result' }); }
    });
    p.stdin.end(JSON.stringify(req));
  });
}

function loadFeatures() {
  const dir = path.join(__dirname, 'features');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.js')).sort()) {
    try { require(path.join(dir, f)).init(ctx); } catch (e) { errlog('feature ' + f, e); }
  }
}

function quit(src) {
  if (quitting) return;
  quitting = true;
  evlog('quit (' + (src || 'unknown') + ')');
  bus.emit('quit');
  settings.flush(); data.flush();
  if (ctx.sys) ctx.sys.stop();
  if (agents) agents.stop();
  globalShortcut.unregisterAll();
  setTimeout(() => app.exit(0), 300);
}

// QA: `--qa-perf` (second launch) measures CPU per island state and writes %TEMP%\ra_perf.json + perf.log.
async function qaPerf() {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const cum = () => { const o = {}; for (const m of app.getAppMetrics()) o[m.pid] = { t: m.type, c: m.cpu.cumulativeCPUUsage }; return o; };
  const ex = (js) => (islandAlive() ? island.webContents.executeJavaScript(js, true) : Promise.resolve(null));
  const out = [];
  async function measure(name, setup, ms = 12000) {
    await setup(); await wait(1500);
    const a = cum(), t0 = Date.now(); await wait(ms);
    const b = cum(), dt = (Date.now() - t0) / 1000;
    const isl = islandAlive() ? island.webContents.getOSProcessId() : -1;
    const r = {};
    for (const pid of Object.keys(b)) { if (!a[pid]) continue; const lab = +pid === isl ? 'island' : b[pid].t.toLowerCase(); r[lab] = (r[lab] || 0) + (b[pid].c - a[pid].c) / dt * 100; }
    const info = await ex('RA.perfInfo()').catch(() => null);
    for (const k of Object.keys(r)) r[k] = Math.round(r[k] * 10) / 10;
    out.push({ name, cpu: r, anims: info && info.anims, names: info && info.names });
    perf.log(`qa-perf ${name}: ${Object.entries(r).map(([k, v]) => `${k}=${v}%`).join(' ')} anims=${info ? info.anims : '?'} ${info ? JSON.stringify(info.names) : ''}`);
  }
  const busyAgent = (step) => ctx.state('agents', { list: [{ key: 'qa:perf', source: 'copilot', sourceLabel: 'Copilot app', title: 'QA perf ' + 'panjang '.repeat(12), status: 'busy', step, lastMessage: 'x '.repeat(80), startedAt: Date.now() - 60000 }] });
  await measure('compact', () => ex('RA.pins = 0; RA.expand(false); 1'));
  // Music playing in the compact pill (equalizer + dancing mascot): the most common long-running state.
  const fakeMusic = (status) => bus.emit('media', { t: 'media', app: 'Spotify.exe', title: 'QA Perf Song', artist: 'RA', album: '', status, pos: 30, dur: 240, newTrack: true });
  await measure('compact+music', () => { ctx.state('layout', { mode: 'normal', notch: false }); fakeMusic(4); }, 15000);
  if (process.env.RA_QA_SHRINK) {
    const b = island.getBounds();
    await measure('compact+music small window', () => { ctx.state('layout', { mode: 'normal', notch: false }); island.setBounds({ ...b, height: 80 }); }, 15000);
    island.setBounds(b);
  }
  if (process.env.RA_QA_ANIM) {
    const pauseOnly = (names) => ex(`for (const a of document.getAnimations()) { if (${JSON.stringify(names)}.includes(a.animationName)) a.pause(); else a.play(); } 1`);
    for (const set of [[], ['glow'], ['blink'], ['spin'], ['bob', 'note'], ['glow', 'blink', 'spin', 'bob', 'note']]) {
      await measure('anim paused:' + (set.join('+') || 'none'), async () => { ctx.state('layout', { mode: 'normal', notch: false }); await pauseOnly(set); }, 12000);
    }
    await ex('for (const a of document.getAnimations()) a.play(); 1');
  }
  fakeMusic(2); applyVisibility(true);
  const tabs = (await ex('RA.visibleTabs().map((t) => t.id)')) || [];
  for (const id of tabs) await measure('tab:' + id, () => ex(`RA.pins = 1; RA.expand(true, ${JSON.stringify(id)}); 1`));
  await measure('compact+busy agent', async () => { await ex('RA.pins = 0; RA.expand(false); 1'); busyAgent('Running a very long tool step description that does not fit in the island pill at all ' + Date.now()); });
  await measure('tab:agents busy', () => ex('RA.pins = 1; RA.expand(true, "agents"); 1'));
  await measure('toast storm', async () => { await ex('RA.pins = 0; RA.expand(false); 1'); for (let i = 0; i < 40; i++) ctx.toast({ kind: 'notif', title: 'QA ' + i, body: 'y'.repeat(120), ms: 300 }); });
  await measure('device animations', () => { bus.emit('devices:demo'); });
  // Tucked notch (browser) with long texts everywhere: nothing may keep animating (regression of 0.2.4).
  await measure('tucked browser notch', async () => {
    await ex('RA.pins = 0; RA.expand(false); 1');
    busyAgent('Running a very long tool step description that does not fit in the island pill at all ' + Date.now());
    for (let i = 0; i < 40 && (await ex('!!RA.toastShowing()')); i++) await wait(1000); // let queued toasts drain
    ctx.state('layout', { mode: 'browser', notch: true });
  }, 20000);
  applyVisibility(true);
  ctx.state('agents', { list: [] });
  await ex('RA.pins = 0; RA.expand(false); 1');
  fs.writeFileSync(path.join(require('os').tmpdir(), 'ra_perf.json'), JSON.stringify(out, null, 1));
  evlog('qa perf done');
}

// QA: `--qa-profile` (second launch) records a 15 s CPU profile of main and the island renderer and writes
// the hottest functions to perf.log (full .cpuprofile files go to %TEMP%).
function topOfProfile(prof, n = 14) {
  const self = new Map();
  const byId = new Map(prof.nodes.map((x) => [x.id, x]));
  const dt = (prof.endTime - prof.startTime) / Math.max(1, prof.samples.length) / 1000; // ms per sample
  const counts = new Map();
  for (const id of prof.samples) counts.set(id, (counts.get(id) || 0) + 1);
  for (const [id, c] of counts) {
    const nd = byId.get(id); if (!nd) continue;
    const f = nd.callFrame;
    const k = `${f.functionName || '(anon)'} ${(f.url || '').split(/[\\/]/).pop()}:${f.lineNumber + 1}`;
    self.set(k, (self.get(k) || 0) + c * dt);
  }
  const total = (prof.endTime - prof.startTime) / 1000;
  return [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, ms]) => `${(ms / total * 100).toFixed(1)}% ${k}`);
}
async function qaProfile() {
  const os = require('os');
  const MS = 15000;
  // main
  const inspector = require('inspector');
  const s = new inspector.Session(); s.connect();
  const post = (m, p) => new Promise((res, rej) => s.post(m, p || {}, (e, r) => (e ? rej(e) : res(r))));
  await post('Profiler.enable'); await post('Profiler.setSamplingInterval', { interval: 500 }); await post('Profiler.start');
  // island renderer
  let dbg = null;
  if (islandAlive()) {
    dbg = island.webContents.debugger;
    try { dbg.attach('1.3'); await dbg.sendCommand('Profiler.enable'); await dbg.sendCommand('Profiler.setSamplingInterval', { interval: 500 }); await dbg.sendCommand('Profiler.start'); } catch (e) { dbg = null; errlog('qa-profile attach', e); }
  }
  await new Promise((r) => setTimeout(r, MS));
  const pm = (await post('Profiler.stop')).profile; s.disconnect();
  fs.writeFileSync(path.join(os.tmpdir(), 'ra_main.cpuprofile'), JSON.stringify(pm));
  perf.log('profile main (self time of 15 s):\n  ' + topOfProfile(pm).join('\n  '));
  if (dbg) {
    try {
      const pr = (await dbg.sendCommand('Profiler.stop')).profile; dbg.detach();
      fs.writeFileSync(path.join(os.tmpdir(), 'ra_island.cpuprofile'), JSON.stringify(pr));
      const info = await island.webContents.executeJavaScript('RA.perfInfo()', true).catch(() => null);
      perf.log('profile island (self time of 15 s):\n  ' + topOfProfile(pr).join('\n  ') + '\n  state ' + JSON.stringify(info));
    } catch (e) { errlog('qa-profile renderer', e); }
  }
  evlog('qa profile done');
}

// QA: `--qa-ui` (second launch) runs the island UI regression checks (empty panels, tooltips, agent question,
// clickable toast actions, agenda on another date, adhan replay, contrast) and writes %TEMP%\ra_ui.json.
async function qaUi() {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const ex = (js) => island.webContents.executeJavaScript(js, true);
  const res = [];
  const ok = (name, pass, info) => { res.push({ name, pass: !!pass, info: info == null ? '' : info }); };
  const layout0 = { mode: view.mode, notch: view.notch };
  ctx.state('layout', { mode: 'normal', notch: false });
  await wait(300);

  // 1. Every tab shows its content, also while a perf "calm" or asleep freeze is active.
  const panelCheck = `(async () => {
    const out = [];
    for (const t of RA.visibleTabs()) {
      RA.pins = 1; RA.expand(true, t.id);
      await new Promise((r) => setTimeout(r, 450));
      const p = document.querySelector('.pane.on');
      const r = p ? p.getBoundingClientRect() : null;
      const hit = r ? document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(40, r.height / 2)) : null;
      let o = 1; for (let e = p; e; e = e.parentElement) o *= +getComputedStyle(e).opacity;
      out.push({ id: t.id, ok: !!(p && p.dataset.tab === t.id && p.innerText.trim().length > 0 && o > 0.9 && hit && p.contains(hit)), o: Math.round(o * 100) / 100, len: p ? p.innerText.trim().length : 0 });
      RA.expand(false);
      await new Promise((r) => setTimeout(r, 250));
    }
    RA.pins = 0; return out;
  })()`;
  for (const [label, pre] of [['normal', ''], ['during perf calm', 'RA.perfCalm();'], ['while asleep class', "document.body.classList.add('asleep');"]]) {
    const r = await ex(`${pre} ${panelCheck}`);
    const bad = r.filter((x) => !x.ok);
    ok('panels not empty (' + label + ')', !bad.length, bad.length ? JSON.stringify(bad) : r.length + ' tabs');
    await ex("RA.perfUncalm && RA.perfUncalm(); document.body.classList.remove('asleep'); 1");
  }

  // 2. Tab tooltips name the icon they sit on (own tooltip, no native title).
  const tips = await ex(`[...document.querySelectorAll('#tabbar button[data-tab]')].map((b) => ({ id: b.dataset.tab, tip: b.dataset.tip, want: RA.t('tab.' + b.dataset.tab), title: b.getAttribute('title') }))`);
  const badTips = tips.filter((x) => x.tip !== x.want || x.title);
  ok('tab tooltips match their icons', tips.length && !badTips.length, badTips.length ? JSON.stringify(badTips) : tips.length + ' tabs');

  // 3. Agent question (structured ask_user) appears in the notch with its text and choices.
  ctx.state('agents', { list: [{ key: 'qa:ask', source: 'copilot', sourceLabel: 'Copilot app', title: 'QA', status: 'waiting', step: 'ask_user', question: 'Tidurkan laptop lalu klik Sudah. — Status', choices: ['Sudah', 'Lewati'], permission: false, startedAt: Date.now(), actions: { approve: false, reply: true } }] });
  bus.emit('agent:waiting', { key: 'qa:ask', sourceLabel: 'Copilot app', title: 'QA', status: 'waiting', question: 'Tidurkan laptop lalu klik Sudah. — Status', choices: ['Sudah', 'Lewati'], actions: { reply: true } });
  await wait(900);
  const q = await ex(`(() => { const b = document.getElementById('toast'); return { on: document.body.classList.contains('toasting'), text: b.innerText }; })()`);
  ok('agent question shows question + choices', q.on && /Tidurkan laptop/.test(q.text) && /Sudah/.test(q.text) && /Lewati/.test(q.text) && !/^\s*ask_user\s*$/m.test(q.text), q.text.replace(/\s+/g, ' ').slice(0, 120));
  ctx.state('agents', { list: [] });
  await ex("RA.dropToast && RA.dropToast('qa:ask'); RA.dismissToast && RA.dismissToast(); 1");
  await wait(400);

  // 4. Drink reminder: hovering keeps the toast (no expand) and "+1" is clickable.
  const drink = await ex(`(async () => {
    const calls = []; const inv = RA.invoke; RA.invoke = (c, ...a) => { calls.push(c); return c === 'drink.add' ? Promise.resolve(true) : inv(c, ...a); };
    RA.emit('toast', { kind: 'drink', title: 'Waktunya minum', body: '3/8', emoji: '💧', ms: 20000 });
    await new Promise((r) => setTimeout(r, 300));
    RA.setPointer(true);
    await new Promise((r) => setTimeout(r, 600));
    const btn = document.querySelector('#toast [data-i="0"]');
    const r = btn && btn.getBoundingClientRect();
    const hit = r && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    const expanded = RA.expanded;
    if (btn && hit && btn.contains(hit)) hit.click();
    await new Promise((r) => setTimeout(r, 100));
    RA.invoke = inv; RA.setPointer(false);
    return { btn: !!btn, hit: !!(btn && hit && btn.contains(hit)), expanded, added: calls.includes('drink.add') };
  })()`);
  ok('drink toast: hover does not expand, +1 clickable', drink.btn && drink.hit && !drink.expanded && drink.added, JSON.stringify(drink));
  await wait(600);

  // 5. Agenda on a non-today date (10 days ahead, and 50 days ahead beyond the old 35-day window).
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d; };
  const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const d10 = day(10), k10 = key(d10);
  const cal = await ex(`(async () => {
    RA.pins = 1; RA.expand(true, 'today'); await new Promise((r) => setTimeout(r, 300));
    const p = document.querySelector('.pane[data-tab=today]');
    const mon = new Date(${d10.getFullYear()}, ${d10.getMonth()}, 1), cur = new Date(); cur.setDate(1);
    if (mon.getMonth() !== cur.getMonth()) { p.querySelector('[data-mon="1"]').click(); await new Promise((r) => setTimeout(r, 100)); }
    const cell = p.querySelector('[data-day="${k10}"]'); if (!cell) return { err: 'day cell missing' };
    cell.click(); await new Promise((r) => setTimeout(r, 100));
    const dateVal = p.querySelector('[data-q=date]').value;
    p.querySelector('[data-q=time]').value = '09:30'; p.querySelector('[data-q=title]').value = 'QA agenda 10d';
    p.querySelector('[data-addev]').click();
    await new Promise((r) => setTimeout(r, 700));
    const shown = p.innerText.includes('QA agenda 10d');
    RA.expand(false); RA.pins = 0;
    return { dateVal, shown };
  })()`);
  const ag = stateCache.agenda || { events: [] };
  const ev10 = ag.events.find((e) => e.title === 'QA agenda 10d');
  const at10 = ev10 ? new Date(ev10.start) : null;
  ok('agenda on another date: form uses the selected date', cal.dateVal === k10, JSON.stringify(cal));
  ok('agenda on another date: saved at that date 09:30 and listed', !!(ev10 && key(at10) === k10 && at10.getHours() === 9 && at10.getMinutes() === 30 && cal.shown), ev10 ? at10.toString() : 'not saved');
  const d50 = day(50); d50.setHours(8, 0, 0, 0);
  const id50 = handlers['events.add']('QA agenda 50d', d50.getTime(), 3600000);
  await wait(200);
  ok('agenda 50 days ahead is published', (stateCache.agenda.events || []).some((e) => e.id === id50));
  for (const e of (stateCache.agenda.events || []).filter((x) => /^QA agenda/.test(x.title) && x.source === 'local')) handlers['events.remove'](e.id);

  // 6. A recreated island must not replay an adhan.
  ctx.state('adzan', { play: true, src: 'file:///nonexistent-qa.ogg', volume: 0, key: 'qa', at: Date.now() - 120000 });
  await wait(300);
  const stale = await ex("document.getElementById('adzan').getAttribute('src') || ''");
  ok('stale adhan request is ignored', !/nonexistent-qa/.test(stale), stale);
  ctx.state('adzan', { play: true, src: 'file:///nonexistent-qa.ogg', volume: 0, key: 'qa', at: Date.now() });
  const oldIsland = island;
  recreateIsland('qa-ui');
  for (let i = 0; i < 60 && !(islandAlive() && island !== oldIsland && !island.webContents.isLoading()); i++) await wait(250);
  await wait(2500);
  const replay = await ex("document.getElementById('adzan').getAttribute('src') || ''");
  ok('recreated island does not replay adhan', !/nonexistent-qa/.test(replay), replay);
  ctx.state('adzan', { play: false, at: Date.now() });

  // 7. Contrast of every icon and text across themes / accents / covers / eye colours.
  const audit = require('./qa/contrast.js').toString();
  const c = await ex(`(${audit})(${JSON.stringify({ themes: ['graphite', 'frost', 'lagoon', 'covertint', 'coverglow'], accents: ['#8b7cff', '#38bdf8', '#2dd4bf', '#a3e635', '#fbbf24', '#fb7185', '#e5e7eb'], covers: ['#ffffff', '#f5d76e', '#e63946', '#1d3557', '#000000'], eyes: ['#5eead4', '#38bdf8', '#8b7cff', '#f472b6', '#fbbf24', '#2b2440', '#ffffff'] })})`);
  ok('contrast (text >= 4.5:1, icons >= 3:1)', !c.failures.length, `${c.checked} checks, ${c.failures.length} failures`);
  // Settings window, every section × accent.
  const hadSettings = !!(settingsWin && !settingsWin.isDestroyed());
  openSettings();
  for (let i = 0; i < 40 && (!settingsWin || settingsWin.webContents.isLoading()); i++) await wait(250);
  await wait(1200);
  const cs = await settingsWin.webContents.executeJavaScript(`(${audit})(${JSON.stringify({ mode: 'settings', themes: [], accents: ['#8b7cff', '#38bdf8', '#2dd4bf', '#a3e635', '#fbbf24', '#fb7185', '#e5e7eb'], covers: [], eyes: [] })})`, true);
  ok('settings contrast (text >= 4.5:1, icons >= 3:1)', !cs.failures.length, `${cs.checked} checks, ${cs.failures.length} failures`);
  c.failures.push(...cs.failures);
  if (!hadSettings && settingsWin && !settingsWin.isDestroyed()) settingsWin.close();
  ctx.state('layout', layout0); applyVisibility(true);
  settings.emitAll && settings.emitAll();
  for (const w of [island]) if (w && !w.isDestroyed()) w.webContents.send('ra:settings', settings.data, 'qa');
  fs.writeFileSync(path.join(require('os').tmpdir(), 'ra_ui.json'), JSON.stringify({ res, contrast: c.failures }, null, 1));
  evlog('qa ui done');
}

// QA: `--qa-fps` (second launch): visible frame rate of the compact pill (distinct frames/s via capturePage)
// plus CPU and memory, for spinner (busy agent) and dancing mascot + equalizer (music). Writes %TEMP%\ra_fps.json.
async function qaFps() {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const ex = (js) => island.webContents.executeJavaScript(js, true);
  const crypto = require('crypto');
  const cum = () => { const o = {}; for (const m of app.getAppMetrics()) o[m.pid] = { t: m.type, c: m.cpu.cumulativeCPUUsage, mb: (m.memory.privateBytes || m.memory.workingSetSize) / 1024 }; return o; };
  const out = { motion: motionMode(), gpu: app.getGPUFeatureStatus().gpu_compositing, scenes: [] };
  view.qaNormal = true; applyVisibility(true);
  const scenes = [
    ['busy agent spinner', () => ctx.state('agents', { list: [{ key: 'qa:fps', source: 'copilot', sourceLabel: 'Copilot app', title: 'QA', status: 'busy', step: 'Running tests', startedAt: Date.now() }] })],
    ['music: mascot dance + equalizer', () => { ctx.state('agents', { list: [] }); bus.emit('media', { t: 'media', app: 'Spotify.exe', title: 'QA', artist: 'RA', status: 4, pos: 30, dur: 240, newTrack: true }); }]
  ];
  for (const [name, setup] of scenes) {
    setup(); await ex('RA.pins = 0; RA.expand(false); RA.refresh(); 1'); await wait(2500);
    if (process.env.RA_QA_SETTLED) { await ex("document.body.classList.add('settled'); RA.alignFrames(); 1"); await wait(300); }
    const r = await ex("(() => { const b = document.getElementById('island').getBoundingClientRect(); const z = RA.zoom || 1; return { x: Math.round(b.x * z), y: Math.round(b.y * z), width: Math.round(b.width * z), height: Math.round(b.height * z) }; })()");
    // CPU over 10 s without capturing (capturing itself costs CPU)
    const a = cum(), t0 = Date.now(); await wait(10000); const b = cum(), dt = (Date.now() - t0) / 1000;
    const cpu = {}, mem = {};
    for (const pid of Object.keys(b)) { if (!a[pid]) continue; const k = b[pid].t.toLowerCase(); cpu[k] = Math.round(((cpu[k] || 0) + (b[pid].c - a[pid].c) / dt * 100) * 10) / 10; mem[k] = Math.round((mem[k] || 0) + b[pid].mb); }
    // frames: distinct images over 3 s
    let last = '', distinct = 0, shots = 0; const f0 = Date.now();
    while (Date.now() - f0 < 3000) { const img = await island.webContents.capturePage(r); const h = crypto.createHash('md5').update(img.toBitmap()).digest('hex'); shots++; if (h !== last) { distinct++; last = h; } }
    const secs = (Date.now() - f0) / 1000;
    const anims = await ex("document.getAnimations().filter((a) => a.playState === 'running').map((a) => { let t = ''; try { const c = a.effect.getComputedTiming(); t = ' ph=' + (((a.currentTime || 0) % 33.333)).toFixed(1) + ' it=' + c.iterations; } catch (e) { t = ' ?'; } return (a.animationName || '?') + t; })");
    out.scenes.push({ name, fps: Math.round(distinct / secs * 10) / 10, captureRate: Math.round(shots / secs), cpu, mem, anims });
  }
  ctx.state('agents', { list: [] }); bus.emit('media', { t: 'media', app: 'Spotify.exe', title: 'QA', artist: 'RA', status: 2, pos: 30, dur: 240 });
  view.qaNormal = false; applyVisibility(true);
  fs.writeFileSync(path.join(require('os').tmpdir(), 'ra_fps.json'), JSON.stringify(out, null, 1));
  evlog('qa fps done');
}

let agents = null;
// While locked / in standby nothing on screen needs animating; resume a moment after wake so the
// wake-up burst (device re-scan, network reconnect) isn't stacked with animation work.
let asleepT = null;
function setAsleep(on) {
  clearTimeout(asleepT);
  if (on) ctx.state('asleep', true);
  else asleepT = setTimeout(() => ctx.state('asleep', false), 3000);
  evlog(on ? 'power: asleep/locked' : 'power: awake');
}
// CPU watchdog (perf.js). Mitigations are conservative: a runaway helper is restarted (it is stateless);
// a runaway island renderer gets its animations paused once and is reloaded if it is still hot next time.
function startPerf() {
  const { createPerf } = require('./perf');
  const hot = new Map();
  perf = createPerf({
    app, BrowserWindow, userData: app.getPath('userData'), evlog,
    getSys: () => ctx.sys, getIsland: () => (islandAlive() ? island : null),
    onRunaway: (s, log) => {
      const n = (hot.get(s.label) || 0) + 1; hot.set(s.label, n);
      if (s.label === 'helper:sys') { log('mitigate: restart helper'); ctx.sys.restart(); }
      else if (s.label === 'renderer:island') {
        // Calm first; a reload (drops island state, flickers) at most once per 30 min.
        const now = Date.now();
        if (n === 1 || now - (hot.get('reloadAt') || 0) < 30 * 60000) { log('mitigate: pause island ambient loops'); island.webContents.executeJavaScript('RA.perfCalm && RA.perfCalm()', true).catch(() => {}); }
        else { log('mitigate: reload island'); hot.set(s.label, 0); hot.set('reloadAt', now); recreateIsland('perf'); }
      } else if (s.label === 'gpu') { log('mitigate: recreate island (drops its compositor surfaces)'); recreateIsland('perf gpu'); }
      else if (/^renderer:(listen|capture)/.test(s.label)) { log('note: ' + s.label + ' is user-started work (transcription/recording)'); }
    }
  });
  ctx.perf = perf;
}
// QA: `electron.exe <app> --qa-stress` (second launch) floods the island with events and logs memory/listener counts.
async function qaStress() {
  const snap = (label) => {
    const m = app.getAppMetrics();
    const ws = m.reduce((a, x) => a + (x.memory ? x.memory.workingSetSize : 0), 0);
    const rend = m.filter((x) => x.type === 'Tab').map((x) => Math.round(x.memory.workingSetSize / 1024)).join('/');
    const bl = bus.eventNames().reduce((a, n) => a + bus.listenerCount(n), 0);
    evlog(`qa ${label}: total WS ${Math.round(ws / 1024)} MB, renderers ${rend} MB, main heap ${Math.round(process.memoryUsage().heapUsed / 1048576)} MB, bus listeners ${bl}, ipc handlers ${Object.keys(handlers).length}`);
  };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  snap('before');
  for (let round = 0; round < 3; round++) {
    for (let i = 0; i < 150; i++) {
      ctx.toast({ kind: 'notif', title: `QA ${round}-${i}`, body: 'x'.repeat(i % 200), ms: 50 });
      ctx.state('volume', { v: (i % 100) / 100, muted: false, osd: true, at: Date.now() });
      if (i % 10 === 0) ctx.state('agents', { list: [{ key: 'qa', source: 'copilot', sourceLabel: 'QA', title: 'QA ' + i, status: i % 20 ? 'busy' : 'waiting', question: 'Q?', choices: ['A', 'B'], startedAt: Date.now() }] });
      await wait(10);
    }
    ctx.state('agents', { list: [] });
    await wait(4000);
    snap('round ' + round);
  }
  await wait(8000);
  for (const w of BrowserWindow.getAllWindows()) try { w.webContents.executeJavaScript('window.gc && gc()'); } catch {}
  snap('after');
  // Language switch reloads the island renderer (leak-free re-translation); make sure it comes back.
  const lang = settings.get('lang');
  settings.set('lang', lang === 'en' ? 'id' : 'en'); await wait(3000);
  settings.set('lang', lang); await wait(3000);
  snap('after lang switch x2');
}

// Launching RA again while it runs brings the island back (and opens Settings, like before).
app.on('second-instance', (e, argv) => {
  dlog('second-instance');
  if ((argv || []).some((a) => a.startsWith('--listen-test='))) return;
  if ((argv || []).includes('--qa-stress')) { qaStress().catch((err) => errlog('qa', err)); return; }
  if ((argv || []).includes('--qa-perf')) { qaPerf().catch((err) => errlog('qa-perf', err)); return; }
  if ((argv || []).includes('--qa-profile')) { qaProfile().catch((err) => errlog('qa-profile', err)); return; }
  if ((argv || []).includes('--qa-update-install')) { if (ctx.updateInstall) ctx.updateInstall().then((r) => evlog('qa update install: ' + JSON.stringify(r))); return; }
  if ((argv || []).includes('--qa-fps')) { qaFps().catch((err) => errlog('qa-fps', err)); return; }
  if ((argv || []).includes('--qa-ui')) { qaUi().catch((err) => { errlog('qa-ui', err); try { fs.writeFileSync(path.join(require('os').tmpdir(), 'ra_ui.json'), JSON.stringify({ error: String(err && err.stack || err) })); } catch {} }); return; }
  if ((argv || []).includes('--qa-focus')) {
    // Same path as clicking a text field in the island: focusable on, then off.
    if (islandAlive()) { setIslandFocusable(true); applyIgnore(); setTimeout(() => { if (islandAlive()) { setIslandFocusable(false); applyIgnore(); } }, 2000); }
    return;
  }
  const qs = (argv || []).find((a) => a.startsWith('--qa-settings='));
  if ((argv || []).includes('--qa-tabs')) {
    // Opens every island tab in turn and saves a frame of each to %TEMP%\ra_tabs\<tab>.png.
    (async () => {
      const dir = path.join(require('os').tmpdir(), 'ra_tabs');
      try { fs.mkdirSync(dir, { recursive: true }); } catch {}
      const ids = await island.webContents.executeJavaScript('RA.visibleTabs().map((t) => t.id)');
      for (const id of ids) {
        await island.webContents.executeJavaScript(`RA.pins++; RA.expand(true, ${JSON.stringify(id)}); 1`);
        await new Promise((r) => setTimeout(r, 1200));
        const img = await island.webContents.capturePage();
        fs.writeFileSync(path.join(dir, id + '.png'), img.toPNG());
      }
      await island.webContents.executeJavaScript('RA.pins = 0; RA.expand(false); 1');
      evlog('qa tabs: ' + ids.join(','));
    })().catch((err) => errlog('qa-tabs', err));
    return;
  }
  if (qs) {
    const [sec, pos] = qs.split('=')[1].split(':');
    openSettings(sec);
    setTimeout(async () => {
      try {
        if (pos === 'end') await settingsWin.webContents.executeJavaScript('for (const e of document.querySelectorAll("*")) if (e.scrollHeight > e.clientHeight + 20) e.scrollTop = e.scrollHeight; 1');
        await new Promise((r) => setTimeout(r, 300));
        const img = await settingsWin.webContents.capturePage(); fs.writeFileSync(path.join(require('os').tmpdir(), 'ra_settings.png'), img.toPNG());
      } catch (err) { errlog('qa-settings', err); }
    }, 2500);
    return;
  }
  if ((argv || []).includes('--qa-devices')) {
    bus.emit('devices:demo');
    // Frames of every animation via capturePage (works even while the screen is locked).
    const dir = path.join(require('os').tmpdir(), 'ra_dv');
    try { fs.mkdirSync(dir, { recursive: true }); } catch {}
    for (let i = 0; i < 11; i++) {
      setTimeout(async () => {
        if (!islandAlive()) return;
        try { const img = await island.webContents.capturePage(); fs.writeFileSync(path.join(dir, `f${i}.png`), img.toPNG()); } catch (err) { errlog('qa-devices', err); }
      }, 1300 + i * 2650);
    }
    return;
  }
  restoreIsland('second launch');
  try { openSettings(); } catch (err) { errlog('openSettings', err); }
});
app.on('window-all-closed', (e) => { /* keep running in tray */ });
// Only quit() (tray / confirmed Settings button) may end RA; any other app.quit() path is refused.
// Windows logoff/shutdown is allowed through via 'session-end'.
app.on('session-end', () => { evlog('session end'); quitting = true; });
app.on('before-quit', (e) => {
  if (quitting) return;
  e.preventDefault();
  evlog('before-quit blocked (not from tray)');
  restoreIsland('blocked quit');
});
app.on('render-process-gone', (e, wc, d) => { if (!islandAlive() || wc !== island.webContents) evlog(`renderer gone (${d.reason})`); });
app.on('child-process-gone', (e, d) => evlog(`child process gone: ${d.type} ${d.reason}`));

app.whenReady().then(() => {
  if (process.argv.includes('--install-shortcuts')) { ensureShortcuts(); }
  // Self-heal: keep the Start Menu entry present and named "RA Assistant".
  else if (PACKAGED) healShortcuts();
  else if (!settings.get('firstRun')) { if (!fs.existsSync(shortcutPaths().start)) ensureShortcuts(); else cleanStrayShortcut(); }
  createIsland();
  createTray();
  startSystemHelper();
  startPerf();
  const { Agents } = require('./agents');
  agents = new Agents(ctx);
  agents.start();
  ctx.agents = agents;
  ctx.handle('agents.ext', () => agents.extensionStatus());
  ctx.handle('agents.act', (key, a) => agents.act(key, a || {}));
  const ext = require('./agents/install');
  ctx.handle('agents.extInfo', () => ext.info(agents.extensionStatus()));
  ctx.handle('agents.installExt', () => ext.install());
  loadFeatures();
  registerCaptureShortcut();
  if (settings.get('firstRun')) {
    ensureShortcuts();
    settings.set('firstRun', false);
    openSettings('today');
  }
  screen.on('display-metrics-changed', placeIsland);
  screen.on('display-added', placeIsland);
  screen.on('display-removed', placeIsland);
  powerMonitor.on('lock-screen', () => { bus.emit('lock', true); setAsleep(true); });
  powerMonitor.on('unlock-screen', () => { bus.emit('lock', false); setAsleep(false); });
  powerMonitor.on('suspend', () => { bus.emit('lock', true); setAsleep(true); });
  powerMonitor.on('resume', () => { bus.emit('lock', false); setAsleep(false); });
  bus.on('agent:done', (s) => {
    if (!settings.get('agents.notifyDone')) return;
    ctx.toast({ kind: 'agent', title: `${s.sourceLabel} · ${i18n.t('agents.doneNotif')}`, body: s.title, tab: 'agents' });
    if (view.mode === 'fullscreen' || view.mode === 'hidden') ctx.osNotify(i18n.t('agents.doneNotif'), `${s.sourceLabel}: ${s.title}`);
  });
  bus.on('agent:waiting', (s) => {
    ctx.toast({
      kind: 'agentq', key: s.key, source: s.source, product: s.product, sourceLabel: s.sourceLabel, title: s.title,
      workspace: s.workspace, question: s.question || s.step || s.title, choices: s.choices || null, permission: !!s.permission, urgent: true
    });
    if (view.mode === 'fullscreen' || view.mode === 'hidden') ctx.osNotify(i18n.t('agents.waitNotif'), `${s.sourceLabel}: ${s.question || s.title}`);
  });
  bus.on('activity', (on) => { view.activity = on; applyVisibility(); });
  bus.on('openSettings', openSettings);
  bus.on('lyricsOverlay', updateLyricsOverlay);
});

module.exports = { ctx };
