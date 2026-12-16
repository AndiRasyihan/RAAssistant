/* RA Assistant island core. Plain DOM, no framework. */
(function () {
  const I = window.RAI18N;
  const P = (d) => `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`;
  const icons = {
    play: P('M8 5v14l11-7z'), pause: P('M6 5h4v14H6zM14 5h4v14h-4z'),
    next: P('M6 6l8.5 6L6 18zM16 6h2v12h-2z'), prev: P('M18 6l-8.5 6L18 18zM6 6h2v12H6z'),
    music: P('M12 3v10.55A4 4 0 1 0 14 17V7h4V3z'),
    agents: P('M10 2l1.6 4.9L16.5 8.5l-4.9 1.6L10 15l-1.6-4.9L3.5 8.5l4.9-1.6zM18 12l.9 2.6 2.6.9-2.6.9L18 19l-.9-2.6-2.6-.9 2.6-.9z'),
    today: P('M7 2v2H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2V2h-2v2H9V2zM5 9h14v10H5zm2 2v3h3v-3z'),
    prayer: P('M14.5 2A9.5 9.5 0 1 0 22 16.6 7.5 7.5 0 0 1 14.5 2z'),
    shelf: P('M3 13l3-8h12l3 8v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zm2.2 0H9a3 3 0 0 0 6 0h3.8l-2.2-6H7.4z'),
    timer: P('M9 1h6v2H9zM12 4a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm1 9.4V8h-2v6.2l4 2.4 1-1.7z'),
    reminders: P('M12 22a2.5 2.5 0 0 0 2.5-2.5h-5A2.5 2.5 0 0 0 12 22zm7-6V11a7 7 0 0 0-5.5-6.8V3a1.5 1.5 0 0 0-3 0v1.2A7 7 0 0 0 5 11v5l-2 2v1h18v-1z'),
    drink: P('M12 2.5s-7 7.6-7 12.5a7 7 0 0 0 14 0c0-4.9-7-12.5-7-12.5z'),
    capture: P('M4 4h6v2H6v4H4zm10 0h6v6h-2V6h-4zM4 14h2v4h4v2H4zm14 0h2v6h-6v-2h4z'),
    camera: P('M9 3L7.2 5H4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3.2L15 3zm3 5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9z'),
    mic: P('M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-3.1A7 7 0 0 0 19 11z'),
    micOff: P('M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-3.1A7 7 0 0 0 19 11zM3.3 2.3L2 3.6l18.4 18.4 1.3-1.3z'),
    gear: P('M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm9 4.9v-1.8l-2.3-.6a7 7 0 0 0-.7-1.6l1.2-2.1-1.3-1.3-2.1 1.2a7 7 0 0 0-1.6-.7L13.9 3h-1.8l-.6 2.3a7 7 0 0 0-1.6.7L7.8 4.8 6.5 6.1l1.2 2.1a7 7 0 0 0-.7 1.6L4.7 10.4v1.8l2.3.6c.2.6.4 1.1.7 1.6l-1.2 2.1 1.3 1.3 2.1-1.2c.5.3 1 .5 1.6.7l.6 2.3h1.8l.6-2.3c.6-.2 1.1-.4 1.6-.7l2.1 1.2 1.3-1.3-1.2-2.1c.3-.5.5-1 .7-1.6z'),
    x: P('M6.4 5L5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12 19 6.4 17.6 5 12 10.6z'),
    plus: P('M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z'),
    volume: P('M4 9v6h4l5 4V5L8 9zm12.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4z'),
    sun: P('M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM11 1h2v3h-2zm0 19h2v3h-2zM1 11h3v2H1zm19 0h3v2h-3zM4.2 5.6l1.4-1.4 2.1 2.1-1.4 1.4zm12.1 12.1l1.4-1.4 2.1 2.1-1.4 1.4zM4.2 18.4l2.1-2.1 1.4 1.4-2.1 2.1zM16.3 6.3l2.1-2.1 1.4 1.4-2.1 2.1z'),
    caps: P('M12 4l-7 8h4v4h6v-4h4zM9 18h6v2H9z'),
    check: P('M9 16.2L4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z'),
    open: P('M14 3h7v7h-2V6.4l-9.3 9.3-1.4-1.4L17.6 5H14zM5 5h6v2H5v12h12v-6h2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z'),
    record: P('M12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12z'),
    pin: P('M16 3l5 5-3 1-4 4 1 5-2 2-4-4-5 5-1-1 5-5-4-4 2-2 5 1 4-4z'),
    phone: P('M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm0 3v13h10V5z'),
    listen: P('M11 3h2v18h-2zM7 7h2v10H7zm8 0h2v10h-2zM3 10h2v4H3zm16 0h2v4h-2z'),
    screen: P('M3 4h18a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-7v2h3v2H7v-2h3v-2H3a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zm1 2v9h16V6z'),
    clip: P('M9 2h6v2h3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h3zm0 4H6v14h12V6h-3v2H9z'),
    download: P('M11 3h2v9.2l3.3-3.3 1.4 1.4L12 16 6.3 10.3l1.4-1.4 3.3 3.3zM5 18h14v2H5z'),
    bt: P('M11 2h1l5 5-4.3 5 4.3 5-5 5h-1v-7.6L7.2 18 5.8 16.6 10.4 12 5.8 7.4 7.2 6 11 9.6zm2 3.4v4.2l2.1-2.1zm0 9v4.2l2.1-2.1z'),
    cloud: P('M6.5 19a4.5 4.5 0 0 1-.4-9A6 6 0 0 1 17.7 9 5 5 0 0 1 17.5 19z'),
    net: P('M12 4C7.3 4 3.4 6 1 9l11 13L23 9c-2.4-3-6.3-5-11-5z'),
    trash: P('M9 3h6l1 2h4v2H4V5h4zM6 9h12l-1 12H7z'),
    focus: P('M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 4a6 6 0 1 1 0 12 6 6 0 0 1 0-12zm0 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6z')
  };

  const RA = window.RA = {
    S: null, st: {}, icons, ver: '',
    t: (k, f) => I.t(k, f), L: (a, b) => I.L(a, b),
    tabs: [], activities: [], subs: {},
    expanded: false, tab: 'music', pins: 0, mode: 'normal',
    invoke: (...a) => window.ra.invoke(...a)
  };

  // ------------------------------------------------------------- helpers
  RA.$ = (s, r) => (r || document).querySelector(s);
  RA.el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  RA.esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  RA.pad = (n) => String(n).padStart(2, '0');
  // Text width in px for the compact bar's 12px font (used to size the island to fit a lyric line).
  const measureCtx = document.createElement('canvas').getContext('2d');
  RA.textW = (s, font = '12px "Segoe UI Variable Text", "Segoe UI", sans-serif') => { measureCtx.font = font; return measureCtx.measureText(String(s || '')).width; };

  // Single-line labels that don't fit scroll back and forth instead of ending in "…".
  const MQ_SEL = '.ell, .act .txt, #toast .ttitle, #toast.q .qopt span';
  RA.marquee = (root) => {
    for (const el of (root || document).querySelectorAll(MQ_SEL)) {
      const w = el.clientWidth;
      if (!w) continue;
      let inner = el.firstElementChild && el.firstElementChild.classList.contains('mqi') && el.childNodes.length === 1 ? el.firstElementChild : null;
      const over = (inner ? inner.scrollWidth : el.scrollWidth) - w;
      if (over > 2) {
        if (!inner) { inner = document.createElement('span'); inner.className = 'mqi'; while (el.firstChild) inner.appendChild(el.firstChild); el.appendChild(inner); }
        el.classList.add('mq');
        inner.style.setProperty('--mq', -over + 'px');
        const mqd = 3 + over / 28;
        inner.style.setProperty('--mqd', mqd.toFixed(1) + 's');
        // one step per frame of the motion budget (30 fps smooth / 6 fps eco)
        inner.style.setProperty('--mqs', Math.max(2, Math.round(+mqd.toFixed(1) * (document.body.classList.contains('motion-eco') ? 6 : 30))));
        RA.alignSoon && RA.alignSoon();
      } else if (inner) {
        el.classList.remove('mq');
        while (inner.firstChild) el.insertBefore(inner.firstChild, inner);
        inner.remove();
      }
    }
  };
  let mqTimer = null;
  RA.marqueeSoon = (ms = 450) => { if (!mqTimer) mqTimer = setTimeout(() => { mqTimer = null; RA.marquee(RA.$('#island')); }, ms); };
  // Re-check after content changes, ignoring the progress clock and lyric scrolling that tick constantly.
  new MutationObserver((recs) => {
    if (recs.every((r) => r.target.nodeType === 1 && r.target.closest && r.target.closest('.times, .lyrics, .prog'))) return;
    RA.marqueeSoon();
  }).observe(document.documentElement, { childList: true, subtree: true });
  RA.hm = (d) => { d = d instanceof Date ? d : new Date(d); return RA.pad(d.getHours()) + '.' + RA.pad(d.getMinutes()); };
  RA.mmss = (s) => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); return (h ? h + ':' + RA.pad(m) : m) + ':' + RA.pad(s % 60); };
  RA.ago = (ms) => {
    const s = Math.max(0, Math.floor((Date.now() - ms) / 1000));
    if (s < 60) return s + ' ' + RA.t('common.sec');
    if (s < 3600) return Math.floor(s / 60) + ' ' + RA.t('common.min');
    return Math.floor(s / 3600) + 'j ' + (Math.floor(s / 60) % 60) + 'm';
  };
  RA.dur = (sec) => {
    sec = Math.max(0, Math.round(sec));
    if (sec < 60) return sec + ' ' + RA.t('common.sec');
    const m = Math.floor(sec / 60);
    if (m < 60) return m + ' ' + RA.t('common.min');
    return Math.floor(m / 60) + RA.L(' j ', ' h ') + (m % 60) + ' ' + RA.t('common.min');
  };
  RA.dayKey = (d = new Date()) => d.getFullYear() + '-' + RA.pad(d.getMonth() + 1) + '-' + RA.pad(d.getDate());

  // pub/sub for state keys pushed from main
  RA.on = (key, fn) => { (RA.subs[key] = RA.subs[key] || []).push(fn); };
  RA.emit = (key, val) => { for (const fn of RA.subs[key] || []) try { fn(val); } catch (e) { console.error(key, e); } };
  RA.set = (p, v) => RA.invoke('settings.set', p, v);
  RA.data = { get: (p) => RA.invoke('data.get', p), set: (p, v) => RA.invoke('data.set', p, v) };

  // ------------------------------------------------------------- tabs & activities
  RA.tab = (def) => { RA.tabs.push(def); };
  // provider() -> null | { pri, html | el, w }
  RA.activity = (id, provider) => { RA.activities.push({ id, provider }); };

  let compactQueued = false;
  RA.refresh = () => {
    if (compactQueued) return;
    compactQueued = true;
    requestAnimationFrame(() => { compactQueued = false; renderCompact(); });
  };

  function batteryHtml() {
    const b = RA.st.battery;
    if (!b) return '';
    const pct = Math.round(b.level * 100);
    const cls = (b.charging ? 'charging' : '') + (pct <= 20 && !b.charging ? ' low' : '');
    return `<div class="batt ${cls}"><span>${pct}%</span><div class="shell"><div class="lvl" style="width:${pct}%"></div></div></div>`;
  }

  let lastCompactKey = '';
  function renderCompact() {
    const S = RA.S; if (!S) return;
    const content = S.appearance.content;
    const acts = [];
    for (const a of RA.activities) {
      try { const r = a.provider(); if (r) acts.push({ id: a.id, ...r }); } catch (e) { console.error(a.id, e); }
    }
    acts.sort((a, b) => b.pri - a.pri);
    const top = acts[0];
    const now = new Date();
    const clock = `<span class="clock">${RA.hm(now)}</span>`;
    let left = '', right = '', center = '', w = 210;
    if (content === 'mascot') {
      left = top ? RA.mascotHtml() : '';
      center = top ? '' : RA.mascotHtml();
      w = top ? 0 : 120;
    } else {
      left = clock;
      right = content === 'clock-mascot' ? RA.mascotHtml() : batteryHtml();
    }
    if (top) { center = top.html; w = Math.max(w, top.w || 300); }
    const key = left + '|' + center + '|' + right;
    if (key !== lastCompactKey) {
      lastCompactKey = key;
      RA.$('#slotLeft').innerHTML = left;
      RA.$('#slotCenter').innerHTML = center;
      RA.$('#slotRight').innerHTML = right;
      RA.applyMascot && RA.applyMascot();
      RA.alignSoon();
      const kind = (top ? top.id : '-') + '|' + content;
      if (kind !== RA._kind) { RA._kind = kind; RA.wake(); }
    }
    RA.compactW = w;
    RA.$('#shrinkClock') || RA.$('#island').appendChild(RA.el('<div id="shrinkClock"></div>'));
    const sc = S.behaviour.clockPill;
    RA.$('#shrinkClock').textContent = sc === 'timedate' ? RA.hm(now) + ' · ' + now.getDate() + '/' + (now.getMonth() + 1) : sc === 'time' ? RA.hm(now) : '';
    document.body.classList.toggle('clock-off', sc === 'off');
    RA.activityOn = acts.some((a) => a.counts !== false);
    sizeIsland();
  }

  // ------------------------------------------------------------- contrast-safe ink
  // Themes, accents and album covers are user-chosen, so the colours drawn on top of them are derived:
  // --on-accent (text on an accent fill), --accent-ink (accent used as a text/icon colour) and --muted are
  // nudged towards --fg until they reach WCAG contrast against the island background. Runs on look changes only.
  const C = RA.color = {
    parse(c) {
      c = String(c || '').trim();
      let m = c.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
      if (m) { const h = m[1].length === 3 ? m[1].replace(/./g, '  // ------------------------------------------------------------- sizing  // ------------------------------------------------------------- sizing') : m[1]; return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: 1 }; }
      m = c.match(/^rgba?\(([^)]+)\)$/);
      if (m) { const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; }
      m = c.match(/^color\(srgb ([^)]+)\)$/);
      if (m) { const p = m[1].split(/[ /]+/).filter(Boolean).map(Number); return { r: p[0] * 255, g: p[1] * 255, b: p[2] * 255, a: p.length > 3 ? p[3] : 1 }; }
      return null;
    },
    over: (f, b) => ({ r: f.r * f.a + b.r * (1 - f.a), g: f.g * f.a + b.g * (1 - f.a), b: f.b * f.a + b.b * (1 - f.a), a: 1 }),
    lum(c) { const ch = [c.r, c.g, c.b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2]; },
    ratio(a, b) { const x = C.lum(a), y = C.lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); },
    mix: (a, b, t) => ({ r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t, a: 1 }),
    css: (c) => `rgb(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)})`,
    // Move colour c towards `to` until it reaches `need` against every background in bgs.
    ink(c, bgs, need, to) { for (let t = 0; t <= 1.0001; t += 0.05) { const x = C.mix(c, to, t); if (bgs.every((b) => C.ratio(x, b) >= need)) return x; } return to; }
  };
  RA.islandBgs = () => {
    // The island, or (Settings window) the page surface behind the content.
    const host = RA.$('#island') || document.getElementById('main') || document.body;
    let cs = getComputedStyle(host);
    if (host !== RA.$('#island') && !/(rgb|color)\(/.test(cs.backgroundImage) && (C.parse(cs.backgroundColor) || { a: 0 }).a === 0) cs = getComputedStyle(document.body);
    const stops = (cs.backgroundImage.match(/(rgba?\([^)]+\)|color\(srgb [^)]+\))/g) || []).map(C.parse).filter(Boolean);
    const base = stops.length ? stops : [C.parse(cs.backgroundColor) || { r: 11, g: 11, b: 14, a: 1 }];
    return [{ r: 255, g: 255, b: 255, a: 1 }, { r: 20, g: 20, b: 24, a: 1 }].flatMap((d) => base.map((s) => C.over(s, d)));
  };
  RA.inkFor = (color, need = 3) => {
    const c = C.parse(color); if (!c) return color;
    const fg = C.parse(getComputedStyle(document.body).getPropertyValue('--fg')) || { r: 243, g: 243, b: 246, a: 1 };
    return C.css(C.ink(c, RA.islandBgs(), need, fg));
  };
  RA.applyInk = () => {
    const b = document.body, root = document.documentElement;
    for (const p of ['--muted', '--accent-ink', '--on-accent', '--danger-ink', '--warn-ink', '--info-ink']) b.style.removeProperty(p);
    const bs = getComputedStyle(b);
    // Text sits on the island itself and on cards/buttons (--card overlay): both must pass.
    const card = C.parse(bs.getPropertyValue('--card'));
    const base = RA.islandBgs();
    const bgs = card ? base.concat(base.map((x) => C.over(card, x))) : base;
    const fg = C.parse(bs.getPropertyValue('--fg')) || { r: 243, g: 243, b: 246, a: 1 };
    const acc = C.parse(getComputedStyle(root).getPropertyValue('--accent')) || { r: 139, g: 124, b: 255, a: 1 };
    const dark = { r: 11, g: 11, b: 14, a: 1 }, white = { r: 255, g: 255, b: 255, a: 1 };
    b.style.setProperty('--on-accent', C.ratio(dark, acc) > C.ratio(white, acc) ? '#0b0b0e' : '#ffffff');
    b.style.setProperty('--accent-ink', C.css(C.ink(acc, bgs, 4.5, fg)));
    for (const [p, c] of [['--danger-ink', '#fb7185'], ['--warn-ink', '#fbbf24'], ['--info-ink', '#38bdf8']]) b.style.setProperty(p, C.css(C.ink(C.parse(c), bgs, 4.5, fg)));
    const mu = C.parse(bs.getPropertyValue('--muted'));
    if (mu && !bgs.every((x) => C.ratio(mu, x) >= 4.5)) b.style.setProperty('--muted', C.css(C.ink(mu, bgs, 4.5, fg)));
  };

  // ------------------------------------------------------------- sizing
  RA.paneHeight = 330;
  let osdTimer = null, toastShowing = null, lastSize = '';
  function sizeIsland() {
    const isl = RA.$('#island');
    let w, h;
    if (RA.expanded) { w = 620; h = RA.paneHeight; }
    else if (toastShowing) { w = toastShowing.w || 440; h = toastShowing.h || 64; }
    else if (document.body.classList.contains('osd')) { w = 300; h = 36; }
    else { w = RA.compactW || 210; h = 36; }
    isl.style.setProperty('--w', w + 'px');
    isl.style.setProperty('--h', h + 'px');
    isl.style.setProperty('--eh', RA.paneHeight + 'px');
    if (w + 'x' + h !== lastSize) { lastSize = w + 'x' + h; RA.marqueeSoon(); }
    positionMicBtn(w);
    reportRects(w, h);
  }
  RA.size = sizeIsland;

  function positionMicBtn(w) {
    const b = RA.$('#micBtn');
    b.style.left = `calc(50% + ${w / 2 + 8}px)`;
  }

  // Tell main where the interactive regions are, so the rest of the window stays click-through.
  // Computed from the *target* size (not measured mid-animation) to avoid hover races.
  let lastRectKey = '';
  function reportRects(w, h) {
    const notch = document.body.classList.contains('notch');
    let top = notch ? 0 : 8;
    const mode = RA.mode;
    if ((mode === 'shrink' || mode === 'peek' || mode === 'browser') && !toastShowing && !document.body.classList.contains('osd')) {
      if (RA.S && RA.S.behaviour.hoverZone === 'wide') { w = 140; h = 30; top = 0; }
      else {
        // Only the visible notch/pill (plus the screen edge above it) opens the island.
        const off = RA.S && RA.S.behaviour.clockPill === 'off';
        const vis = mode === 'browser' ? [120, 7, 0] : mode === 'peek' ? [120, 6, top] : off ? [46, 6, top] : [92, 22, top];
        w = vis[0] + 8; h = vis[1] + vis[2] + 3; top = 0;
      }
    }
    const W = document.documentElement.clientWidth;
    const z = RA.zoom || 1;
    const rects = [[(W - w) / 2 * z, 0, w * z, (top + h) * z]];
    if (document.body.classList.contains('meeting') && RA.S && RA.S.meetings.micButton) rects.push([((W + w) / 2 + 8) * z, top * z, 36 * z, 36 * z]);
    const key = JSON.stringify(rects);
    if (key === lastRectKey) return;
    lastRectKey = key;
    window.ra.invoke('rects', rects);
  }

  // ------------------------------------------------------------- expand / collapse
  let hoverT = null, leaveT = null;
  RA.pointerInside = false;
  RA.setPointer = (inside) => {
    RA.pointerInside = inside;
    if (inside) RA.wake && RA.wake();
    clearTimeout(hoverT); clearTimeout(leaveT);
    if (inside) {
      if (RA.mode === 'shrink' || RA.mode === 'peek' || RA.mode === 'browser') return; // main switches mode first
      if (toastShowing) return; // let the user click the toast (answer, "+1 glass", …) in place
      hoverT = setTimeout(() => RA.expand(true), 160);
    } else {
      leaveT = setTimeout(() => { if (!RA.keepOpen() && !RA.pointerInside) RA.expand(false); }, 450);
    }
  };
  RA.pin = (d) => { RA.pins = Math.max(0, RA.pins + d); if (!RA.keepOpen() && !RA.pointerInside) RA.setPointer(false); };
  // Typing is read from the live focus (not counted) so a re-rendered input can't leave the island stuck open.
  const typing = () => {
    const a = document.activeElement;
    return document.hasFocus() && !!a && a.matches('input:not([type=checkbox]):not([type=radio]):not([type=range]), select, textarea');
  };
  RA.keepOpen = () => RA.pins > 0 || typing();
  document.addEventListener('focusout', () => setTimeout(() => { if (RA.expanded && !RA.keepOpen() && !RA.pointerInside) RA.setPointer(false); }, 0));

  RA.expand = (on, tab) => {
    if (tab) RA.showTab(tab);
    if (on === RA.expanded) return;
    RA.expanded = on;
    // The user is interacting: never keep a calm/asleep freeze on what they are about to see.
    if (on) { if (RA._calmed) RA.perfUncalm(); document.body.classList.remove('asleep'); }
    document.body.classList.toggle('expanded', on);
    if (!on) window.ra.focus(false);
    const cur = RA.tabs.find((t) => t.id === RA.tab);
    if (cur) (on ? cur.onShow : cur.onHide) && (on ? cur.onShow() : cur.onHide());
    sizeIsland();
    RA.marqueeSoon();
    if (!on) setTimeout(() => RA.flushToasts(), 400);
    else if (toastShowing) { const t = toastShowing; queue.unshift(t); toastShowing = null; document.body.classList.remove('toasting'); }
  };

  RA.visibleTabs = () => {
    const order = (RA.S.behaviour.tabs || []).filter((t) => t.show).map((t) => t.id);
    return order.map((id) => RA.tabs.find((t) => t.id === id)).filter(Boolean);
  };

  RA.buildTabs = () => {
    const bar = RA.$('#tabbar'); const panes = RA.$('#panes');
    bar.innerHTML = ''; 
    const vis = RA.visibleTabs();
    for (const t of RA.tabs) {
      if (!t.pane) { t.pane = RA.el(`<div class="pane" data-tab="${t.id}"></div>`); panes.appendChild(t.pane); t.render(t.pane); }
    }
    for (const t of vis) {
      const b = RA.el(`<button data-tab="${t.id}" data-tip="${RA.esc(RA.t('tab.' + t.id))}" aria-label="${RA.esc(RA.t('tab.' + t.id))}">${icons[t.id] || ''}<span>${RA.esc(RA.t('tab.' + t.id))}</span></button>`);
      b.onclick = () => RA.showTab(t.id);
      bar.appendChild(b);
    }
    bar.appendChild(RA.el('<div class="spacer"></div>'));
    const g = RA.el(`<button data-tip="${RA.esc(RA.t('tray.settings'))}" aria-label="${RA.esc(RA.t('tray.settings'))}">${icons.gear}</button>`);
    g.onclick = () => { RA.invoke('openSettings'); RA.expand(false); };
    bar.appendChild(g);
    if (!vis.find((t) => t.id === RA.tab) && vis[0]) RA.tab = vis[0].id;
    RA.showTab(RA.tab, true);
  };

  RA.showTab = (id, force) => {
    if (id === RA.tab && !force) return;
    const prev = RA.tabs.find((t) => t.id === RA.tab);
    if (prev && prev.onHide && RA.expanded) prev.onHide();
    RA.tab = id;
    for (const b of document.querySelectorAll('#tabbar button[data-tab]')) b.classList.toggle('on', b.dataset.tab === id);
    for (const t of RA.tabs) if (t.pane) t.pane.classList.toggle('on', t.id === id);
    RA.marqueeSoon && RA.marqueeSoon();
    const cur = RA.tabs.find((t) => t.id === id);
    RA.paneHeight = (cur && cur.height) || 330;
    if (cur && cur.onShow && RA.expanded) cur.onShow();
    sizeIsland();
  };

  RA.cycleTab = (dir) => {
    const vis = RA.visibleTabs();
    const i = vis.findIndex((t) => t.id === RA.tab);
    const n = vis[(i + dir + vis.length) % vis.length];
    if (n) RA.showTab(n.id);
  };

  // ------------------------------------------------------------- OSD
  RA.osd = (iconName, value, label) => {
    if (RA.expanded) return;
    const o = RA.$('#osd');
    o.querySelector('.ico').innerHTML = icons[iconName] || '';
    o.querySelector('.bar').style.display = value == null ? 'none' : '';
    o.querySelector('.bar b').style.width = Math.round((value || 0) * 100) + '%';
    o.querySelector('.val').textContent = label != null ? label : Math.round((value || 0) * 100);
    document.body.classList.add('osd');
    sizeIsland();
    clearTimeout(osdTimer);
    osdTimer = setTimeout(() => { document.body.classList.remove('osd'); sizeIsland(); }, 1400);
  };

  // ------------------------------------------------------------- toasts (shown inside the island)
  const queue = [];
  RA.held = [];
  RA.holding = () => RA.focusActive || RA.meetingActive;
  RA.toast = (item) => {
    // Short-lived notices (device plugged, Wi‑Fi…) are dropped rather than held for later.
    if (RA.holding() && item.transient && !item.force) return;
    if (RA.holding() && !item.urgent && !item.otp && !item.force) { RA.held.push(item); RA.refresh(); return; }
    if (item.interactive) {
      // Questions jump the queue and replace a plain toast that is currently showing.
      for (let i = queue.length - 1; i >= 0; i--) if (queue[i].key && queue[i].key === item.key) queue.splice(i, 1);
      queue.unshift(item);
      if (toastShowing && !toastShowing.interactive) { queue.splice(1, 0, toastShowing); toastShowing._done(); return; }
    } else queue.push(item);
    if (!toastShowing && !RA.expanded) nextToast();
  };
  RA.toastShowing = () => toastShowing;
  // Drop a pending/visible question once the agent no longer waits for it.
  RA.dropToast = (key) => {
    for (let i = queue.length - 1; i >= 0; i--) if (queue[i].key === key) queue.splice(i, 1);
    if (toastShowing && toastShowing.key === key) toastShowing._done();
  };
  // Toasts wait while the panel is open (they would cover it) and play once it collapses.
  RA.flushToasts = () => { if (!toastShowing && !RA.expanded && queue.length) nextToast(); };
  function nextToast() {
    let item = queue.shift();
    // Stale short-lived notices (queued while the panel was open) are skipped.
    while (item && item.expires && Date.now() > item.expires) item = queue.shift();
    toastShowing = item || null;
    const box = RA.$('#toast');
    if (!item) { document.body.classList.remove('toasting'); sizeIsland(); if (RA.pointerInside) RA.setPointer(true); return; }
    box.classList.toggle('q', !!item.html && !item.cls);
    box.classList.toggle('dvbox', item.cls === 'dvbox');
    if (item.html) {
      box.innerHTML = item.html;
    } else {
      const icon = item.image ? `<div class="ticon" style="background-image:url('${item.image}')"></div>` : `<div class="ticon">${item.emoji || icons[item.icon] || icons.reminders}</div>`;
      const acts = (item.actions || []).map((a, i) => `<button class="btn ${a.pri ? 'pri' : ''} sm" data-i="${i}">${RA.esc(a.label)}</button>`).join('');
      box.innerHTML = `${icon}<div class="tbody"><div class="ttitle">${RA.esc(item.title || '')}</div><div class="ttext">${RA.esc(item.body || '')}</div></div><div class="tact">${acts}</div>`;
      box.querySelector('.ticon svg') && (box.querySelector('.ticon svg').style.cssText = 'width:20px;height:20px;fill:var(--accent-ink, var(--accent))');
    }
    box.onclick = (e) => {
      const b = e.target.closest('[data-i]');
      if (b) { const a = item.actions[+b.dataset.i]; if (a.run) a.run(); if (a.keep) return; }
      else if (item.interactive) { if (!e.target.closest('[data-close]')) return; }
      else if (item.onClick) item.onClick();
      else if (item.tab) RA.expand(true, item.tab);
      done();
    };
    document.body.classList.add('toasting');
    sizeIsland();
    if (item.after) try { item.after(box); } catch {}
    const ms = item.ms || (item.urgent ? 9000 : 5000);
    let t = setTimeout(done, ms);
    function done() { clearTimeout(t); if (toastShowing !== item) return; if (item.interactive) window.ra.focus(false); nextToast(); }
    item._done = done;
  }
  // Put every endless stepped loop on one shared frame grid (1/30 s in smooth mode) so their step changes
  // coincide: the window is composited ~30x/s instead of once per loop per step.
  RA.alignFrames = () => {
    const grid = document.body.classList.contains('motion-smooth') ? 1000 / 30 : 50;
    for (const a of document.getAnimations()) {
      try {
        const tm = a.effect.getComputedTiming();
        if (a.playState !== 'running' || a.startTime == null || (tm.iterations !== Infinity && tm.activeDuration < 2000)) continue;
        const s = Math.round(a.startTime / grid) * grid;
        if (Math.abs(s - a.startTime) > 0.5) a.startTime = s;
      } catch {}
    }
  };
  let alignQueued = false;
  RA.alignSoon = () => { if (alignQueued) return; alignQueued = true; setTimeout(() => { alignQueued = false; RA.alignFrames(); }, 60); };
  // Full 30 fps while something just changed or the user is near the island; 15 fps once it has been
  // unchanged for 30 s (a spinner can run for an hour while an agent works).
  let settleT = null;
  RA.wake = () => {
    if (document.body.classList.contains('settled')) { document.body.classList.remove('settled'); RA.alignSoon(); }
    clearTimeout(settleT);
    settleT = setTimeout(() => { if (!RA.expanded && !RA.pointerInside) { document.body.classList.add('settled'); RA.alignSoon(); } else RA.wake(); }, 30000);
  };
  RA.dismissToast = () => toastShowing && toastShowing._done && toastShowing._done();
  // Perf watchdog hooks (main/perf.js): what the island is doing, and a way to calm it down.
  RA.perfInfo = () => {
    const run = document.getAnimations().filter((a) => a.playState === 'running');
    const names = {};
    for (const a of run) { const n = a.animationName || (a.effect && a.effect.target && a.effect.target.className) || '?'; names[n] = (names[n] || 0) + 1; }
    return { expanded: RA.expanded, tab: RA.tab, mode: RA.mode, toast: !!toastShowing, hidden: document.hidden, anims: run.length, names, w: document.documentElement.clientWidth, h: document.documentElement.clientHeight };
  };
  RA.perfCalm = () => {
    // Only endless ambient loops are paused; one-shot entry animations must finish or content stays hidden.
    RA._calmed = document.getAnimations().filter((a) => a.effect && a.effect.getComputedTiming().iterations === Infinity && a.playState === 'running');
    for (const a of RA._calmed) a.pause();
    clearTimeout(RA._calmT);
    RA._calmT = setTimeout(RA.perfUncalm, 120000);
  };
  RA.perfUncalm = () => { clearTimeout(RA._calmT); for (const a of RA._calmed || []) try { a.play(); } catch {} RA._calmed = null; };
  RA.releaseHeld = (summaryTitle) => {
    const n = RA.held.length;
    if (!n) return;
    const items = RA.held.splice(0);
    RA.toast({ title: summaryTitle || RA.t('meeting.summary'), body: `${n} ${RA.t('meeting.held')}: ` + items.map((x) => x.title).slice(0, 4).join(', '), icon: 'reminders', ms: 8000, force: true });
  };
})();
