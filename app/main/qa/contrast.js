// Contrast audit, executed inside the island renderer by `--qa-ui` (see main.js). Self-contained: it is
// serialised with Function.prototype.toString, so it must not reference anything outside itself.
// Text needs >= 4.5:1 (>= 3:1 when large), icons/graphics >= 3:1 against their effective background.
module.exports = async function contrastAudit(opts) {
  const THEMES = opts.themes, ACCENTS = opts.accents, COVERS = opts.covers, EYES = opts.eyes;
  const out = { checked: 0, failures: [] };
  const seen = new Set();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const root = document.documentElement, body = document.body;
  const noAnim = document.createElement('style');
  noAnim.textContent = '*, *::before, *::after { transition: none !important; animation-play-state: paused !important; }';
  document.head.appendChild(noAnim);

  // ---- colour maths
  function parse(c) {
    if (!c) return null;
    let m = c.match(/^rgba?\(([^)]+)\)$/);
    if (m) { const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; }
    m = c.match(/^color\(srgb ([^)]+)\)$/);
    if (m) { const p = m[1].split(/[ /]+/).filter(Boolean).map(Number); return { r: p[0] * 255, g: p[1] * 255, b: p[2] * 255, a: p.length > 3 ? p[3] : 1 }; }
    return null;
  }
  const over = (f, b) => ({ r: f.r * f.a + b.r * (1 - f.a), g: f.g * f.a + b.g * (1 - f.a), b: f.b * f.a + b.b * (1 - f.a), a: 1 });
  const lum = (c) => { const ch = [c.r, c.g, c.b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2]; };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const hex = (c) => '#' + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

  // Candidate backgrounds behind `el` (several when a gradient is involved): composited from the root up.
  const DESK = [{ r: 255, g: 255, b: 255, a: 1 }, { r: 20, g: 20, b: 24, a: 1 }]; // whatever is behind a translucent island
  function backgrounds(el) {
    const chain = [];
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) chain.unshift(e);
    let layers = DESK.slice();
    for (const e of chain) {
      const cs = getComputedStyle(e);
      const stops = (cs.backgroundImage.match(/(rgba?\([^)]+\)|color\(srgb [^)]+\))/g) || []).map(parse).filter(Boolean);
      const bc = parse(cs.backgroundColor);
      if (stops.length) layers = stops.flatMap((s) => layers.map((l) => over(s, l)));
      else if (bc && bc.a > 0) layers = layers.map((l) => over(bc, l));
      if (layers.length > 12) layers = layers.slice(0, 12);
    }
    return layers;
  }
  function opacityOf(el) { let o = 1; for (let e = el; e && e.nodeType === 1; e = e.parentElement) o *= +getComputedStyle(e).opacity; return o; }
  function visible(el) {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    if (opts.mode === 'settings') { for (let e = el; e && e.nodeType === 1; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') return false; } return true; }
    const isl = document.getElementById('island').getBoundingClientRect();
    if (r.right < isl.left + 2 || r.left > isl.right - 2 || r.bottom < isl.top + 2 || r.top > isl.bottom - 2) return false;
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') return false; }
    return true;
  }
  const SKIP = '.zz, .hl, .ring, .glow, .dvbolt, .bars, .art-mini, .ticon[style*="background-image"], .acc2, [data-decor]';

  function check(where, combo) {
    const isl = opts.mode === 'settings' ? document.body : document.getElementById('island');
    for (const el of isl.querySelectorAll('*')) {
      if (el.closest(SKIP) || !visible(el)) continue;
      const op = opacityOf(el);
      if (op < 0.5) continue; // disabled/decorative (e.g. other-month days)
      const cs = getComputedStyle(el);
      const isGfx = el instanceof SVGGeometryElement || el instanceof SVGTextContentElement;
      const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (!isGfx && !hasText) continue;
      let fg;
      if (isGfx) { const f = parse(cs.fill), s = parse(cs.stroke); fg = f && f.a > 0 && cs.fill !== 'none' ? f : (s && s.a > 0 ? s : null); if (!fg) continue; }
      else fg = parse(cs.color);
      if (!fg) continue;
      fg = { ...fg, a: fg.a * op * (isGfx ? +(cs.fillOpacity || 1) : 1) };
      const size = parseFloat(cs.fontSize), bold = +cs.fontWeight >= 600;
      const need = isGfx ? 3 : (size >= 18 || (size >= 14 && bold)) ? 3 : 4.5;
      let worst = 99, wb = null;
      for (const b of backgrounds(el)) { const r = ratio(over(fg, b), b); if (r < worst) { worst = r; wb = b; } }
      out.checked++;
      if (worst + 0.01 < need) {
        const host = el.closest('[class]');
        const cls = host ? String(host.className.baseVal != null ? host.className.baseVal : host.className) : el.tagName;
        const id = (isGfx ? 'icon ' : 'text ') + where + ' .' + cls.split(' ')[0] + (hasText ? ' "' + el.textContent.trim().slice(0, 18) + '"' : '');
        const key = id + '|' + combo.theme;
        if (seen.has(key)) continue;
        seen.add(key);
        out.failures.push({ where, theme: combo.theme, accent: combo.accent, cover: combo.cover, eye: combo.eye, what: id, fg: hex(over(fg, wb)), bg: hex(wb), ratio: Math.round(worst * 100) / 100, need });
      }
    }
  }

  const settle = async () => { for (const a of document.getAnimations()) { try { if (a.effect.getComputedTiming().iterations !== Infinity) a.finish(); } catch {} } await sleep(30); };
  // ---- Settings window: every section once per accent (one fixed dark look)
  if (opts.mode === 'settings') {
    for (const accent of ACCENTS) {
      root.style.setProperty('--accent', accent);
      if (typeof RA.applyInk === 'function') RA.applyInk();
      for (const b of [...document.querySelectorAll('#nav button')]) { b.click(); await sleep(60); await settle(); check('settings ' + b.dataset.id, { theme: 'settings', accent, cover: '', eye: '' }); }
    }
    noAnim.remove();
    return out;
  }
  // ---- surfaces
  const S0 = JSON.parse(JSON.stringify(RA.S));
  const set = (combo) => {
    for (const c of [...body.classList]) if (c.startsWith('theme-')) body.classList.remove(c);
    body.classList.add('theme-' + combo.theme);
    body.classList.toggle('notch', combo.notch);
    root.style.setProperty('--accent', combo.accent);
    if (typeof RA.applyInk === 'function') RA.applyInk();
    root.style.setProperty('--cover', /^cover/.test(combo.theme) ? combo.cover : combo.accent);
    if (typeof RA.applyInk === 'function') RA.applyInk();
    RA.S.mascot.eye = combo.eye;
    RA.applyMascot && RA.applyMascot();
  };
  const toasts = [
    ['toast notif', { kind: 'notif', title: 'WhatsApp', body: 'Pesan baru dari teman', icon: 'reminders' }],
    ['toast drink', { kind: 'drink', title: 'Waktunya minum', body: '3/8 gelas', emoji: '💧', actions: [{ label: '+1 gelas', pri: true }] }],
    ['toast otp', { kind: 'notif', title: 'Bank', body: 'Kode 123456', icon: 'reminders', actions: [{ label: 'Salin 123456', pri: true }] }]
  ];
  const tabs = RA.visibleTabs().map((t) => t.id);
  RA.pins = 1;
  const combos = [];
  for (const theme of THEMES) for (const accent of ACCENTS) for (const notch of [false, true]) combos.push({ theme, accent, notch, cover: COVERS[0], eye: EYES[0] });
  for (const theme of THEMES.filter((t) => /^cover/.test(t))) for (const cover of COVERS) combos.push({ theme, accent: ACCENTS[0], notch: false, cover, eye: EYES[0] });
  for (const theme of THEMES) for (const eye of EYES) combos.push({ theme, accent: ACCENTS[0], notch: false, cover: COVERS[0], eye, mascotOnly: true });
  for (const combo of combos) {
    set(combo);
    RA.expand(false); RA.dismissToast && RA.dismissToast(); body.classList.remove('osd');
    RA.refresh(); await sleep(20); await settle();
    check('compact', combo);
    if (combo.mascotOnly) continue;
    for (const [ic, label] of [['volume', null], ['sun', null], ['caps', 'Caps Lock aktif']]) { RA.osd(ic, label ? null : 0.6, label); await settle(); check('osd ' + ic, combo); }
    body.classList.remove('osd');
    for (const [name, item] of toasts) { RA.toast({ ...item, ms: 60000, force: true }); await settle(); check(name, combo); RA.dismissToast(); }
    if (RA.deviceView) {
      for (const dev of [{ type: 'bt', kind: 'tws', name: 'Earbuds', battery: 80, on: true }, { type: 'usb', kind: 'drive', name: 'Flashdisk', extra: 'E:', on: true }, { type: 'charger', level: 0.15, on: true }]) {
        const v = RA.deviceView(dev); RA.toast({ kind: 'device', html: v.html, cls: 'dvbox', w: v.w, h: v.h, title: 'x', ms: 60000, force: true }); await settle(); check('device ' + dev.type, combo); RA.dismissToast();
      }
    }
    if (RA.questionToast) { RA.questionToast({ key: 'qa:contrast', source: 'copilot', sourceLabel: 'Copilot app', title: 'QA', question: 'Lanjutkan perubahan?', choices: ['Ya', 'Tidak'], actions: { reply: true } }); await settle(); check('toast question', combo); RA.dropToast && RA.dropToast('qa:contrast'); RA.dismissToast(); }
    if (!combo.notch) {
      for (const id of tabs) { RA.expand(true, id); await settle(); check('tab ' + id, combo); }
      RA.expand(false);
    }
  }
  RA.pins = 0;
  Object.assign(RA.S, S0);
  noAnim.remove();
  return out;
};
