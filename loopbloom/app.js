/* LoopBloom sample site: front end only. */
(() => {
'use strict';
const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const TAU = Math.PI * 2;
const PRICE = 34; // placeholder price
const PENS = [
  ['Pink', '#ff3d9a'], ['Red', '#e53935'], ['Orange', '#ff8a1f'], ['Yellow', '#f2c200'],
  ['Lime', '#7cb342'], ['Green', '#1f9d55'], ['Teal', '#00a99d'], ['Sky', '#1e9bf0'],
  ['Blue', '#2b4fd8'], ['Purple', '#7b3fbf'], ['Brown', '#8d5524'], ['Black', '#222222'],
];
const GEAR_META = {
  G63: { label: '63', color: '#f2851a', name: 'Gear 63', blurb: '4 big lobes' },
  G60: { label: '60', color: '#ee5a86', name: 'Gear 60', blurb: '7 bold loops' },
  T40: { label: 'Trefoil', color: '#5fd3ee', name: 'Trefoil 40', blurb: 'triangle gear' },
  G32: { label: '32', color: '#f0dc1e', name: 'Gear 32', blurb: '21 strands' },
  G27: { label: '27', color: '#a6dc3c', name: 'Gear 27', blurb: '28 petals' },
};
const ORDER = ['G63', 'G60', 'T40', 'G32', 'G27'];

/* ---------------- rolling kinematics (mirrors the design's pattern math) ---------------- */
const gcd = (a, b) => b ? gcd(b, a % b) : a;
const lcm = (a, b) => a * b / gcd(a, b);

class Curve {
  constructor(pts) {
    this.pts = pts; this.s = [0];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      this.s.push(this.s[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    this.L = this.s[pts.length];
  }
  interp(s) {
    s = ((s % this.L) + this.L) % this.L;
    let lo = 0, hi = this.pts.length; // s[hi] = L
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.s[m] <= s) lo = m; else hi = m; }
    const a = this.pts[lo % this.pts.length], b = this.pts[(lo + 1) % this.pts.length];
    const seg = this.s[lo + 1] - this.s[lo]; const t = seg > 0 ? (s - this.s[lo]) / seg : 0;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }
  at(s) {
    const e = 0.05, p = this.interp(s), p1 = this.interp(s + e), p0 = this.interp(s - e);
    return { p, ang: Math.atan2(p1[1] - p0[1], p1[0] - p0[0]) };
  }
}

let DATA = null;
const gears = {}; // name -> {N, holes, outlines, curve, smax, color...}

function setupGears(data) {
  DATA = data;
  for (const name of ORDER) {
    const g = data.gears[name];
    gears[name] = {
      name, N: g.teeth, shape: g.shape, holes: g.holes, outlines: g.outlines,
      curve: new Curve(g.pc), smax: lcm(g.teeth, data.ring.teeth) * data.ring.pitch,
      ...GEAR_META[name],
    };
  }
}

// pose of gear after rolling arc length s (start = starting ring tooth offset)
function pose(gear, s, start) {
  const R = DATA.ring.R, pitch = DATA.ring.pitch;
  const ss = s + start * pitch;
  const a = ss / R;
  const Q = [R * Math.cos(a), R * Math.sin(a)];
  const { p, ang } = gear.curve.at(s);
  const th = a + Math.PI / 2 - ang;
  const c = Math.cos(th), si = Math.sin(th);
  return { th, c, si, tx: Q[0] - (c * p[0] - si * p[1]), ty: Q[1] - (si * p[0] + c * p[1]) };
}
function applyPose(P, x, y) { return [P.c * x - P.si * y + P.tx, P.si * x + P.c * y + P.ty]; }
function penAt(gear, holeIdx, s, start) { const h = gear.holes[holeIdx]; return applyPose(pose(gear, s, start), h[0], h[1]); }

function tracePoints(gear, holeIdx, start, ds = 0.45) {
  const pts = [];
  for (let s = 0; s <= gear.smax + 1e-6; s += ds) pts.push(penAt(gear, holeIdx, Math.min(s, gear.smax), start));
  return pts;
}

/* ---------------- helpers for drawing gears ---------------- */
function gearPath(ctx, gear, P, scale, ox, oy) {
  ctx.beginPath();
  for (const o of gear.outlines) {
    for (const ring of [o.ext, ...o.holes]) {
      ring.forEach(([x, y], i) => {
        const [wx, wy] = applyPose(P, x, y);
        const X = ox + wx * scale, Y = oy - wy * scale;
        i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y);
      });
      ctx.closePath();
    }
  }
}
function drawGearShape(ctx, gear, P, scale, ox, oy, opts = {}) {
  gearPath(ctx, gear, P, scale, ox, oy);
  ctx.fillStyle = opts.fill || gear.color; ctx.fill('evenodd');
  ctx.lineWidth = opts.lw || 1.5; ctx.strokeStyle = 'rgba(29,27,58,.75)'; ctx.stroke();
  // pen holes
  gear.holes.forEach((h, i) => {
    const [wx, wy] = applyPose(P, h[0], h[1]);
    const X = ox + wx * scale, Y = oy - wy * scale;
    ctx.beginPath(); ctx.arc(X, Y, Math.max(1.6, 1.9 * scale), 0, TAU);
    ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(29,27,58,.6)'; ctx.stroke();
    if (i === opts.activeHole) {
      ctx.beginPath(); ctx.arc(X, Y, Math.max(4, 4.2 * scale), 0, TAU);
      ctx.lineWidth = 3; ctx.strokeStyle = opts.activeColor || '#1d1b3a'; ctx.stroke();
    }
  });
  // centre knob
  const [cx, cy] = applyPose(P, 0, 0);
  if (!opts.noKnob) {
    ctx.beginPath(); ctx.arc(ox + cx * scale, oy - cy * scale, 5.2 * scale, 0, TAU);
    ctx.fillStyle = gear.color; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(29,27,58,.7)'; ctx.stroke();
  }
}

/* ================= HERO: patterns drawing themselves ================= */
function initHero() {
  const cv = $('#heroCanvas'); if (!cv || !DATA) return;
  const ctx = cv.getContext('2d');
  let W = 0, H = 0, dpr = 1;
  const palette = PENS.map(p => p[1]);
  const picks = [
    ['G27', -1], ['G63', -1], ['G32', -1], ['T40', -1], ['G60', -1], ['G27', -3], ['G32', -4], ['G60', -6], ['T40', -4], ['G63', -9],
  ];
  const slots = [];
  function layout() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = cv.clientWidth; H = cv.clientHeight;
    cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    slots.length = 0;
    const mobile = W < 820;
    const defs = mobile
      ? [[0.18, 0.12, 0.34], [0.86, 0.2, 0.32], [0.1, 0.86, 0.3], [0.9, 0.9, 0.34]]
      : [[0.06, 0.22, 0.2], [0.93, 0.72, 0.26], [0.52, 0.08, 0.14], [0.02, 0.9, 0.18], [0.62, 0.95, 0.16], [0.98, 0.12, 0.16]];
    defs.forEach((d, i) => {
      const [name, hk] = picks[i % picks.length];
      const g = gears[name]; const hi = hk < 0 ? g.holes.length + hk : hk - 1;
      slots.push({ x: d[0] * W, y: d[1] * H, r: d[2] * Math.min(W, H) * (mobile ? 1 : 1.1), gear: g, hole: hi, start: 0,
        pts: tracePoints(g, hi, 0, 0.9), prog: REDUCED ? 1 : Math.random() * 0.5, color: palette[(i * 3 + 1) % palette.length],
        alpha: 0.55, hold: 0, speed: 0.11 + Math.random() * 0.06, pickIdx: i });
    });
  }
  function drawSlot(s) {
    const n = Math.floor(s.prog * (s.pts.length - 1));
    if (n < 1) return;
    const k = s.r / 78;
    ctx.save(); ctx.globalAlpha = s.alpha * (s.hold > 0 ? Math.max(0, 1 - s.hold / 2.2) ** 1.5 * 0 + (1 - Math.min(1, Math.max(0, (s.hold - 1.2) / 1.0))) : 1);
    ctx.translate(s.x, s.y); ctx.scale(k, -k);
    ctx.beginPath(); s.pts.forEach((p, i) => { if (i > n) return; i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); });
    ctx.strokeStyle = s.color; ctx.lineWidth = 1.6 / k * 1.2; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke();
    if (s.hold === 0 && n < s.pts.length - 1) {
      const p = s.pts[n]; ctx.beginPath(); ctx.arc(p[0], p[1], 3.2 / k * 1.2, 0, TAU); ctx.fillStyle = s.color; ctx.fill();
    }
    ctx.restore();
  }
  let last = performance.now(), visible = true, raf = 0;
  function frame(now) {
    const dt = Math.min(0.25, (now - last) / 1000); last = now;
    ctx.clearRect(0, 0, W, H);
    for (const s of slots) {
      if (s.hold > 0) { s.hold += dt; if (s.hold > 2.2) { s.hold = 0; s.prog = 0; s.pickIdx = (s.pickIdx + 3) % picks.length;
          const [nm, hk] = picks[s.pickIdx]; s.gear = gears[nm]; s.hole = hk < 0 ? s.gear.holes.length + hk : hk - 1;
          s.start = Math.floor(Math.random() * 6); s.pts = tracePoints(s.gear, s.hole, s.start, 0.9);
          s.color = palette[Math.floor(Math.random() * palette.length)]; } }
      else { s.prog += dt * s.speed; if (s.prog >= 1) { s.prog = 1; s.hold = 0.0001; } }
      drawSlot(s);
    }
    raf = visible ? requestAnimationFrame(frame) : 0;
  }
  layout();
  if (REDUCED) { ctx.clearRect(0, 0, W, H); slots.forEach(drawSlot); }
  else raf = requestAnimationFrame(frame);
  window.addEventListener('resize', () => { layout(); if (REDUCED) { ctx.clearRect(0, 0, W, H); slots.forEach(drawSlot); } });
  new IntersectionObserver(es => { visible = es[0].isIntersecting; if (visible && !raf && !REDUCED) { last = performance.now(); raf = requestAnimationFrame(frame); } }).observe(cv);
}

/* ================= PLAYGROUND ================= */
const PG = {
  gear: 'G32', hole: 9, color: PENS[0][1], start: 0,
  s: 0, playing: false, speed: 5, layers: [], cur: null, dirtyPaper: true,
  W: 900, scale: 1, cx: 450, cy: 450,
};
function initPlayground() {
  const cv = $('#stage'); if (!cv || !DATA) return;
  const ctx = cv.getContext('2d');
  const paper = document.createElement('canvas'); paper.width = cv.width; paper.height = cv.height;
  const pctx = paper.getContext('2d');
  const gearPick = $('#gearPick'), holeRange = $('#holeRange'), swatches = $('#swatches');
  const playBtn = $('#playBtn'), badge = $('#stageBadge'), hint = $('#stageHint');

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = cv.clientWidth || 900;
    const px = Math.round(cssW * dpr);
    if (cv.width !== px) { cv.width = cv.height = px; paper.width = paper.height = px; PG.dirtyPaper = true; }
    PG.W = cv.width; PG.scale = cv.width / 252; PG.cx = PG.cy = cv.width / 2;
  }

  // gear picker buttons
  ORDER.forEach(name => {
    const g = gears[name];
    const b = document.createElement('button');
    b.className = 'gear-opt'; b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.gear = name;
    b.setAttribute('aria-checked', name === PG.gear); b.setAttribute('aria-label', g.name);
    const c = document.createElement('canvas'); c.width = c.height = 120; b.appendChild(c);
    const lab = document.createElement('span'); lab.textContent = g.label; b.appendChild(lab);
    const gx = c.getContext('2d');
    const ext = Math.max(...g.outlines[0].ext.map(p => Math.hypot(p[0], p[1])));
    const sc = 52 / ext;
    drawGearShape(gx, g, { c: 1, si: 0, tx: 0, ty: 0 }, sc, 60, 60, { noKnob: true });
    b.addEventListener('click', () => setGear(name));
    gearPick.appendChild(b);
  });
  PENS.forEach(([nm, hex], i) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'swatch'; b.style.setProperty('--c', hex);
    b.setAttribute('role', 'radio'); b.setAttribute('aria-label', nm); b.title = nm; b.setAttribute('aria-checked', hex === PG.color);
    b.addEventListener('click', () => setColor(hex));
    swatches.appendChild(b);
  });

  function commitCurrent() {
    if (PG.cur && PG.cur.pts.length > 1) PG.layers.push(PG.cur);
    PG.cur = null; PG.dirtyPaper = true;
  }
  function resetStroke() { PG.s = 0; PG.cur = null; }
  function setGear(name) {
    if (name === PG.gear) return;
    commitCurrent(); PG.gear = name; PG.start = 0;
    const g = gears[name];
    const frac = PG.hole / Math.max(1, +holeRange.max - 1);
    holeRange.max = g.holes.length;
    PG.hole = Math.min(g.holes.length - 1, Math.round(frac * (g.holes.length - 1)));
    holeRange.value = PG.hole + 1;
    resetStroke();
    $$('.gear-opt', gearPick).forEach(b => b.setAttribute('aria-checked', b.dataset.gear === name));
    updateInfo();
  }
  function setHole(i) {
    const g = gears[PG.gear];
    i = Math.max(0, Math.min(g.holes.length - 1, i));
    if (i === PG.hole) return;
    commitCurrent(); PG.hole = i; holeRange.value = i + 1; resetStroke(); updateInfo();
  }
  function setColor(hex) {
    if (hex === PG.color) return;
    commitCurrent(); PG.color = hex;
    if (PG.s > 0 && PG.s < gears[PG.gear].smax) { /* keep position: continue from here with new colour */
      const p = penAt(gears[PG.gear], PG.hole, PG.s, PG.start); PG.cur = { color: hex, pts: [p], lw: 1.1 }; PG.dirtyPaper = true;
    } else { commitCurrent(); resetStroke(); }
    $$('.swatch', swatches).forEach((b, i) => b.setAttribute('aria-checked', PENS[i][1] === hex));
  }
  function updateInfo() {
    const g = gears[PG.gear];
    holeRange.max = g.holes.length;
    $('#gearInfo').textContent = g.name + ' · ' + g.blurb;
    $('#holeInfo').textContent = 'hole ' + (PG.hole + 1) + ' of ' + g.holes.length;
    badge.textContent = g.name + ' · hole ' + (PG.hole + 1) + (PG.start ? ' · start +' + PG.start : '');
  }
  holeRange.addEventListener('input', () => setHole(+holeRange.value - 1));
  $('#speedRange').addEventListener('input', e => PG.speed = +e.target.value);

  function setPlaying(on) { PG.playing = on; playBtn.textContent = on ? '❚❚ Pause' : '▶ Play'; if (on) hint.classList.add('hide'); }
  playBtn.addEventListener('click', () => {
    const g = gears[PG.gear];
    if (PG.s >= g.smax) { commitCurrent(); resetStroke(); }
    setPlaying(!PG.playing);
  });
  $('#finishBtn').addEventListener('click', () => { advanceTo(gears[PG.gear].smax); setPlaying(false); });
  $('#shiftBtn').addEventListener('click', () => {
    commitCurrent(); resetStroke(); PG.start = (PG.start + 3) % 84; updateInfo();
    if (!REDUCED) setPlaying(true);
  });
  $('#undoBtn').addEventListener('click', () => {
    if (PG.cur || PG.s > 0) { PG.cur = null; PG.s = 0; }
    else PG.layers.pop();
    PG.dirtyPaper = true; setPlaying(false);
  });
  $('#clearBtn').addEventListener('click', () => { PG.layers = []; PG.cur = null; PG.s = 0; PG.start = 0; PG.dirtyPaper = true; setPlaying(false); updateInfo(); });
  $('#saveBtn').addEventListener('click', () => {
    const out = document.createElement('canvas'); out.width = out.height = 1600;
    const o = out.getContext('2d');
    renderPaper(o, out.width, true);
    // current partial stroke
    const k = out.width / PG.W;
    o.save(); o.scale(k, k); drawStroke(o, PG.cur, PG.scale, PG.cx, PG.cy); o.restore();
    out.toBlob(blob => {
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
      a.download = 'loopbloom-pattern.png'; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      toast('Saved your pattern as a PNG 🎨');
    }, 'image/png');
  });

  // surprise presets: sequences of [gear, holeFromOuter(negative) , start, colorIdx]
  const PRESETS = [
    [['G60', -1, 0, 1], ['G60', -8, 0, 2], ['G60', -16, 0, 3], ['G60', -24, 0, 5]],
    [['G63', -1, 0, 1], ['G63', -1, 3, 2], ['G63', -1, 6, 3], ['G63', -1, 9, 5], ['G63', -1, 12, 7], ['G63', -1, 15, 9], ['G63', -1, 18, 0]],
    [['G27', -1, 0, 9], ['G32', -1, 0, 2], ['G60', -1, 0, 6]],
    [['T40', -3, 0, 0], ['G27', -1, 0, 7]],
    [['G32', -1, 0, 9], ['G32', -4, 0, 0], ['G32', -7, 0, 2]],
    [['G60', -1, 0, 1], ['G27', -1, 4, 5], ['T40', -1, 0, 3]],
    [['G63', -1, 0, 8], ['G63', -10, 0, 7], ['G63', -20, 0, 4]],
    [['T40', -1, 0, 8], ['T40', -1, 7, 0], ['T40', -1, 14, 3]],
  ];
  let presetIdx = 0, queue = [];
  function runQueue() {
    if (!queue.length) return;
    const [name, hk, st, ci] = queue.shift();
    commitCurrent(); resetStroke();
    PG.gear = name; PG.start = st; const g = gears[name];
    PG.hole = hk < 0 ? g.holes.length + hk : hk - 1; PG.color = PENS[ci][1];
    holeRange.max = g.holes.length; holeRange.value = PG.hole + 1;
    $$('.gear-opt', gearPick).forEach(b => b.setAttribute('aria-checked', b.dataset.gear === name));
    $$('.swatch', swatches).forEach((b, i) => b.setAttribute('aria-checked', PENS[i][1] === PG.color));
    updateInfo();
    if (REDUCED) { advanceTo(g.smax); runQueue(); }
    else setPlaying(true);
  }
  function startPreset(p) { PG.layers = []; PG.cur = null; PG.s = 0; queue = p.slice(); runQueue(); hint.classList.add('hide'); }
  $('#randomBtn').addEventListener('click', () => {
    const n = 1 + Math.floor(Math.random() * 3); const seq = [];
    for (let i = 0; i < n; i++) { const name = ORDER[Math.floor(Math.random() * ORDER.length)]; const g = gears[name];
      seq.push([name, -(1 + Math.floor(Math.random() * Math.min(4, g.holes.length))), Math.floor(Math.random() * 4) * 3, Math.floor(Math.random() * PENS.length)]); }
    startPreset(seq);
  });
  $('#rainbowBtn').addEventListener('click', () => { startPreset(PRESETS[presetIdx % PRESETS.length]); presetIdx++; });

  function ensureCur() {
    if (!PG.cur) { const p = penAt(gears[PG.gear], PG.hole, PG.s, PG.start); PG.cur = { color: PG.color, pts: [p], lw: 1.1 }; }
  }
  // advance drawing to arc position target (monotonic within a stroke)
  function advanceTo(target) {
    const g = gears[PG.gear];
    target = Math.max(0, Math.min(g.smax, target));
    if (target <= PG.s) return;
    ensureCur();
    const ds = 0.4;
    for (let s = PG.s + ds; s < target; s += ds) PG.cur.pts.push(penAt(g, PG.hole, s, PG.start));
    PG.cur.pts.push(penAt(g, PG.hole, target, PG.start));
    PG.s = target;
    if (PG.s >= g.smax - 1e-6) {
      commitCurrent();
      if (queue.length) { setTimeout(runQueue, REDUCED ? 0 : 350); }
      else setPlaying(false);
      if (!queue.length && PG.layers.length && PG.layers.length % 3 === 0) burst(cv);
    }
  }

  // pointer dragging: follow the pointer's angle around the centre
  let dragging = false, lastAng = 0, moved = 0;
  const angOf = e => { const r = cv.getBoundingClientRect(); return Math.atan2(-(e.clientY - r.top - r.height / 2), e.clientX - r.left - r.width / 2); };
  cv.addEventListener('pointerdown', e => {
    dragging = true; moved = 0; lastAng = angOf(e); cv.setPointerCapture(e.pointerId); cv.classList.add('dragging'); setPlaying(false);
    hint.classList.add('hide');
    if (PG.s >= gears[PG.gear].smax) { commitCurrent(); resetStroke(); }
  });
  cv.addEventListener('pointermove', e => {
    if (!dragging) return;
    const a = angOf(e); let d = a - lastAng;
    while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU;
    lastAng = a;
    if (d > 0) { moved += d; advanceTo(PG.s + d * DATA.ring.R); }
  });
  const endDrag = () => { dragging = false; cv.classList.remove('dragging'); };
  cv.addEventListener('pointerup', endDrag); cv.addEventListener('pointercancel', endDrag);

  // keyboard: arrows roll the gear
  cv.tabIndex = 0;
  cv.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { advanceTo(PG.s + gears[PG.gear].smax / 60); e.preventDefault(); }
  });

  function drawStroke(c, layer, scale, cx, cy) {
    if (!layer || layer.pts.length < 2) return;
    c.beginPath();
    layer.pts.forEach((p, i) => { const X = cx + p[0] * scale, Y = cy - p[1] * scale; i ? c.lineTo(X, Y) : c.moveTo(X, Y); });
    c.strokeStyle = layer.color; c.lineWidth = Math.max(1.2, layer.lw * scale); c.lineJoin = 'round'; c.lineCap = 'round'; c.stroke();
  }
  function renderPaper(c, size, forExport) {
    const scale = size / 200, cx = size / 2, cy = size / 2;
    c.save();
    c.fillStyle = '#fffdf7'; c.fillRect(0, 0, size, size);
    // faint dot grid
    c.fillStyle = 'rgba(29,27,58,.07)';
    const step = 10 * scale;
    for (let x = step / 2; x < size; x += step) for (let y = step / 2; y < size; y += step) { c.beginPath(); c.arc(x, y, Math.max(0.8, scale * 0.35), 0, TAU); c.fill(); }
    if (!forExport) {
      // frame (top view, simplified to its real outline proportions)
      drawFrame(c, scale, cx, cy);
    } else {
      // export: thin guide ring only
      c.beginPath(); c.arc(cx, cy, 84 * scale, 0, TAU); c.strokeStyle = 'rgba(29,27,58,.08)'; c.lineWidth = 1; c.stroke();
    }
    for (const L of PG.layers) drawStroke(c, L, scale, cx, cy);
    c.restore();
  }
  function drawFrame(c, scale, cx, cy) {
    const S = 236, rc = 28, a = S / 2;
    c.save();
    const rr = (x, y, w, h, r) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
    c.translate(cx, cy);
    rr(-a * scale, -a * scale, S * scale, S * scale, rc * scale);
    c.fillStyle = '#3b86f7'; c.fill(); c.lineWidth = Math.max(2, 1.2 * scale); c.strokeStyle = '#1d4fb0'; c.stroke();
    // opening
    c.beginPath(); c.arc(0, 0, 80 * scale, 0, TAU); c.fillStyle = '#fffdf7'; c.fill();
    // ring teeth
    c.save(); c.beginPath(); c.arc(0, 0, 84.5 * scale, 0, TAU); c.clip();
    c.fillStyle = '#3b86f7';
    for (let i = 0; i < 84; i++) { const t = i / 84 * TAU; c.save(); c.rotate(t); c.fillRect(-1.5 * scale, -84.5 * scale, 3 * scale, 5 * scale); c.restore(); }
    c.restore();
    c.beginPath(); c.arc(0, 0, 80 * scale, 0, TAU); c.strokeStyle = 'rgba(29,79,176,.55)'; c.lineWidth = Math.max(1, .6 * scale); c.stroke();
    // coin pockets
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      c.beginPath(); c.arc(sx * 90 * scale, sy * 90 * scale, 12.9 * scale, 0, TAU);
      c.fillStyle = '#d6d9e2'; c.fill(); c.lineWidth = Math.max(1, .6 * scale); c.strokeStyle = '#1d4fb0'; c.stroke();
      c.beginPath(); c.arc(sx * 90 * scale, sy * 90 * scale, 9 * scale, 0, TAU); c.strokeStyle = 'rgba(29,27,58,.18)'; c.stroke();
    }
    // finger scallops
    for (const [x, y] of [[0, -a], [0, a], [-a, 0], [a, 0]]) {
      c.save(); c.beginPath(); rr(-a * scale, -a * scale, S * scale, S * scale, rc * scale); c.clip();
      c.beginPath(); c.arc(x * scale, y * scale, 13 * scale, 0, TAU); c.fillStyle = '#fffdf7'; c.fill(); c.strokeStyle = '#1d4fb0'; c.stroke(); c.restore();
    }
    // start ticks
    c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = Math.max(1, .5 * scale);
    for (let i = 0; i < 84; i += 3) { const t = i / 84 * TAU; const r1 = 86 * scale, r2 = (i % 12 === 0 ? 92 : 89.5) * scale;
      c.beginPath(); c.moveTo(Math.cos(t) * r1, Math.sin(t) * r1); c.lineTo(Math.cos(t) * r2, Math.sin(t) * r2); c.stroke(); }
    c.restore();
  }

  function drawPen(c, x, y, color, scale) {
    c.save(); c.translate(x, y);
    c.rotate(-0.55);
    const L = 34 * scale, w = 3.2 * scale;
    c.fillStyle = 'rgba(29,27,58,.18)'; c.beginPath(); c.ellipse(2 * scale, 1 * scale, 5 * scale, 2.2 * scale, 0, 0, TAU); c.fill();
    c.fillStyle = '#cfd3dc'; c.beginPath(); c.moveTo(0, 0); c.lineTo(-w * .7, -6 * scale); c.lineTo(w * .7, -6 * scale); c.closePath(); c.fill();
    c.fillStyle = color; c.strokeStyle = '#1d1b3a'; c.lineWidth = Math.max(1, .5 * scale);
    c.beginPath(); c.roundRect(-w, -L, 2 * w, L - 6 * scale, w); c.fill(); c.stroke();
    c.fillStyle = 'rgba(255,255,255,.45)'; c.fillRect(-w * .5, -L + 3 * scale, w * .35, L - 12 * scale);
    c.restore();
  }

  let last = performance.now(), visible = true;
  function frame(now) {
    const dt = Math.min(0.25, (now - last) / 1000); last = now;
    resize();
    const g = gears[PG.gear];
    if (PG.playing) {
      // constant pen speed-ish: full pattern in ~ (16 / speed*1.6) s
      const dur = 22 - PG.speed * 1.7;
      advanceTo(PG.s + g.smax / dur * dt);
    }
    if (PG.dirtyPaper) { renderPaper(pctx, paper.width, false); PG.dirtyPaper = false; }
    ctx.clearRect(0, 0, PG.W, PG.W);
    ctx.drawImage(paper, 0, 0);
    drawStroke(ctx, PG.cur, PG.scale, PG.cx, PG.cy);
    // gear
    const P = pose(g, PG.s, PG.start);
    drawGearShape(ctx, g, P, PG.scale, PG.cx, PG.cy, { activeHole: PG.hole, activeColor: PG.color, lw: Math.max(1.2, .45 * PG.scale) });
    const pen = penAt(g, PG.hole, PG.s, PG.start);
    drawPen(ctx, PG.cx + pen[0] * PG.scale, PG.cy - pen[1] * PG.scale, PG.color, PG.scale);
    requestAnimationFrame(frame);
  }
  updateInfo();
  requestAnimationFrame(frame);
  window.addEventListener('resize', () => { PG.dirtyPaper = true; });
  // expose for demo/testing
  window.__pg = { PG, advanceTo, startPreset, PRESETS, setPlaying, gears, penAt, pose };
}

/* ================= coming soon canvases ================= */
function initSoon() {
  $$('.soon-canvas').forEach((cv, idx) => {
    const size = 360; cv.width = cv.height = size; const c = cv.getContext('2d');
    const g = gears[idx ? 'T40' : 'G27'];
    const pts = tracePoints(g, g.holes.length - 1, 0, 0.8);
    let prog = REDUCED ? 1 : 0, last = performance.now();
    const colors = ['#7b5cff', '#ff4fa3'];
    function draw() {
      c.clearRect(0, 0, size, size);
      const n = Math.floor(prog * (pts.length - 1));
      c.save(); c.translate(size / 2, size / 2); const k = size / 170; c.scale(k, -k);
      c.beginPath(); pts.forEach((p, i) => { if (i > n) return; i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]); });
      c.strokeStyle = colors[idx]; c.lineWidth = 1.4 / k * 1.5; c.stroke(); c.restore();
    }
    function loop(now) { const dt = (now - last) / 1000; last = now; prog += dt * 0.15; if (prog > 1.6) prog = 0; draw(); requestAnimationFrame(loop); }
    draw(); if (!REDUCED) requestAnimationFrame(loop);
  });
}

/* ================= marquee ================= */
function initMarquee() {
  const m = $('#marquee'); if (!m) return;
  const items = ['Spin it!', '✿', 'Layer the colors', '★', 'Draw a mandala', '✿', 'Stays put', '★', 'Family art night', '✿', 'Five gears, endless loops', '★'];
  const html = items.map(t => '<span>' + t + '</span>').join('');
  m.innerHTML = html + html + html + html;
}

/* ================= cart ================= */
const cart = { qty: 0 };
function renderCart() {
  const body = $('#cartBody'), foot = $('#cartFoot');
  $('#cartCount').textContent = cart.qty;
  if (!cart.qty) {
    body.innerHTML = '<div class="cart-empty"><div class="big">🌀</div><p>Your cart is empty.<br>Add the Starter Set and start spinning!</p></div>';
    foot.innerHTML = '<a class="btn btn-primary" href="#buy" id="cartShop">Shop the Starter Set</a>';
    $('#cartShop').addEventListener('click', closeCart);
    return;
  }
  body.innerHTML = '<div class="cart-item"><img src="images/starter_hero.webp" alt=""><div><h3>Spirograph Starter Set</h3><div>Frame + 5 gears · $' + PRICE + '</div>' +
    '<div class="mini-qty"><button data-d="-1" aria-label="Decrease">−</button><span>' + cart.qty + '</span><button data-d="1" aria-label="Increase">+</button><button class="linklike" data-rm>Remove</button></div></div></div>';
  const sub = cart.qty * PRICE;
  foot.innerHTML = '<div class="row"><span>Subtotal</span><span>$' + sub.toFixed(2) + '</span></div><div class="row"><span>Shipping</span><span>Calculated at checkout</span></div>' +
    '<div class="row total"><span>Total</span><span>$' + sub.toFixed(2) + '</span></div><button class="btn btn-primary btn-lg" id="checkoutBtn">Checkout (demo)</button><p class="fineprint" style="margin:0;text-align:center">Sample site: no payment is taken.</p>';
  $$('.mini-qty button', body).forEach(b => b.addEventListener('click', () => {
    if (b.hasAttribute('data-rm')) cart.qty = 0; else cart.qty = Math.max(0, cart.qty + (+b.dataset.d));
    renderCart();
  }));
  $('#checkoutBtn').addEventListener('click', () => toast('This is a sample site, so checkout is not connected yet 🙂'));
}
function openCart() { const d = $('#cartDrawer'); d.classList.add('open'); d.setAttribute('aria-hidden', 'false'); $('#overlay').hidden = false; $('#cartClose').focus(); }
function closeCart() { const d = $('#cartDrawer'); d.classList.remove('open'); d.setAttribute('aria-hidden', 'true'); $('#overlay').hidden = true; }
function initCart() {
  let q = 1; const qv = $('#qtyVal');
  $('#qtyMinus').addEventListener('click', () => { q = Math.max(1, q - 1); qv.textContent = q; });
  $('#qtyPlus').addEventListener('click', () => { q = Math.min(20, q + 1); qv.textContent = q; });
  $('#addBtn').addEventListener('click', e => {
    cart.qty += q; renderCart();
    const cc = $('#cartCount'); cc.classList.remove('bump'); void cc.offsetWidth; cc.classList.add('bump');
    burst(e.currentTarget); toast('Added to cart 🎉');
    setTimeout(openCart, REDUCED ? 0 : 450);
  });
  $('#cartBtn').addEventListener('click', openCart);
  $('#cartClose').addEventListener('click', closeCart);
  $('#overlay').addEventListener('click', closeCart);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeCart(); closeLightbox(); } });
  renderCart();
}

/* ================= confetti ================= */
function burst(el) {
  if (REDUCED) return;
  const cv = $('#confetti'); const c = cv.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const r = el.getBoundingClientRect(); const ox = r.left + r.width / 2, oy = r.top + r.height / 2;
  const cols = PENS.map(p => p[1]);
  const parts = Array.from({ length: 70 }, () => ({ x: ox, y: oy, vx: (Math.random() - .5) * 520, vy: -Math.random() * 520 - 80, s: 5 + Math.random() * 6, a: Math.random() * TAU, va: (Math.random() - .5) * 12, col: cols[Math.floor(Math.random() * cols.length)], life: 1 }));
  let last = performance.now();
  function step(now) {
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    c.clearRect(0, 0, innerWidth, innerHeight); let alive = false;
    for (const p of parts) { p.life -= dt * .6; if (p.life <= 0) continue; alive = true; p.vy += 900 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.va * dt;
      c.save(); c.globalAlpha = Math.max(0, p.life); c.translate(p.x, p.y); c.rotate(p.a); c.fillStyle = p.col; c.fillRect(-p.s / 2, -p.s / 3, p.s, p.s * .66); c.restore(); }
    if (alive) requestAnimationFrame(step); else c.clearRect(0, 0, innerWidth, innerHeight);
  }
  requestAnimationFrame(step);
}

/* ================= misc UI ================= */
let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2400); }
function closeLightbox() { $('#lightbox').hidden = true; }
function initUI() {
  $$('[data-price]').forEach(e => e.textContent = '$' + PRICE);
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.12 });
  $$('.reveal').forEach((e, i) => { e.style.transitionDelay = (i % 4) * 0.08 + 's'; io.observe(e); });
  if (REDUCED) $$('.reveal').forEach(e => e.classList.add('in'));
  const mb = $('#menuBtn'), nl = $('.nav-links');
  mb.addEventListener('click', () => { const open = nl.classList.toggle('open'); mb.setAttribute('aria-expanded', open); });
  $$('.nav-links a').forEach(a => a.addEventListener('click', () => nl.classList.remove('open')));
  // product thumbs
  $$('#thumbs .thumb').forEach(t => t.addEventListener('click', () => {
    $$('#thumbs .thumb').forEach(x => x.classList.remove('active')); t.classList.add('active');
    const img = $('#buyMain'); img.src = t.dataset.src; img.style.objectFit = t.dataset.src.includes('pattern') ? 'cover' : 'contain';
  }));
  // lightbox
  $$('.gal').forEach(f => f.addEventListener('click', () => {
    $('#lbImg').src = f.dataset.full; $('#lbImg').alt = $('img', f).alt; $('#lbCap').textContent = $('figcaption', f).textContent.replace(/\s+/g, ' ').trim();
    $('#lightbox').hidden = false;
  }));
  $('#lightbox').addEventListener('click', closeLightbox);
}

/* ================= boot ================= */
async function boot() {
  initUI(); initCart(); initMarquee();
  try {
    if (window.SPIRO_GEARS) setupGears(window.SPIRO_GEARS);
    else { const res = await fetch('gears.json'); setupGears(await res.json()); }
  } catch (err) {
    console.error('Could not load gear data', err);
    const st = $('#stage'); if (st) { const c = st.getContext('2d'); c.font = '24px Nunito'; c.fillText('Open this site through a web server to use the playground.', 40, 80); }
    return;
  }
  initHero(); initPlayground(); initSoon();
}
boot();
})();
