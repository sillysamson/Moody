// Clear liquid glass: backdrop blur + lens refraction (port of the pack's rounded-rect lens shader)
// + chromatic aberration (R, G, B displaced by slightly different amounts), as an SVG filter on backdrop-filter.
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';

const NS = 'http://www.w3.org/2000/svg';
export const SUPPORT = typeof CSS !== 'undefined' && !!CSS.supports && CSS.supports('backdrop-filter', 'url(#a)');
let n = 0;

// Effects tier. 'full' = lens refraction; 'lite' = plain blur + tint (no SVG filters). 'auto' picks by device.
// Reduced transparency always forces lite. Subscribers rebuild when this changes.
const rtq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-transparency: reduce)') : null;
let fxMode = null; // null = auto
const subs = new Set();
const notify = () => subs.forEach((f) => f());
rtq && rtq.addEventListener && rtq.addEventListener('change', notify);
export const setFx = (m) => { if (m !== fxMode) { fxMode = m; notify(); } };
export const fxDefault = () => 'full'; // never downgraded silently; Settings > Visual effects > Simple is opt-in
const plain = () => (rtq && rtq.matches) || (fxMode || fxDefault()) === 'lite';
// Glass blur setting: 0 off, 1 low (default), 2 medium, 3 high. It adds to each element's own blur, except elements
// marked noblur (the navbar highlight), and also drives the CSS fallback blur through --gblur.
let blurIdx = 1;
const BLV = [0, 0.6, 1, 2], CSSB = ['0px', '2px', '4px', '8px']; // Kawase strength per setting; CSS fallback blur
if (typeof document !== 'undefined') document.documentElement.style.setProperty('--gblur', CSSB[1]);
export const setBlur = (i) => {
  i = Math.max(0, Math.min(3, Number(i) || 0));
  if (i === blurIdx) return;
  blurIdx = i;
  document.documentElement.style.setProperty('--gblur', CSSB[i]);
  notify();
};
const snap = () => (plain() ? 'L' : 'F') + blurIdx;
const useFxSnap = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, snap);
const circle = (x) => 1 - Math.sqrt(Math.max(0, 1 - x * x));

function defs() {
  let s = document.getElementById('glass-defs');
  if (!s) {
    s = document.createElementNS(NS, 'svg');
    s.id = 'glass-defs';
    s.setAttribute('width', '0'); s.setAttribute('height', '0');
    s.style.cssText = 'position:absolute;pointer-events:none';
    document.body.appendChild(s);
  }
  return s;
}

// Displacement map: sample offset = -circleMap(depth) * amount along the SDF normal, packed into R,G around 128
function dispMap(w, h, r, H, A) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d'), im = g.createImageData(w, h), hx = w / 2, hy = h / 2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const cx = x + 0.5 - hx, cy = y + 0.5 - hy;
      const qx = Math.abs(cx) - (hx - r), qy = Math.abs(cy) - (hy - r);
      const ox = Math.max(qx, 0), oy = Math.max(qy, 0), len = Math.hypot(ox, oy);
      const sd = len - r + Math.min(Math.max(qx, qy), 0);
      let dx = 0, dy = 0;
      if (-sd < H) {
        const d = circle(1 + Math.min(sd, 0) / H) * A;
        let gx, gy;
        if (qx >= 0 || qy >= 0) { const l = len || 1; gx = (Math.sign(cx) * ox) / l; gy = (Math.sign(cy) * oy) / l; }
        else if (qx > qy) { gx = Math.sign(cx); gy = 0; } else { gx = 0; gy = Math.sign(cy); }
        dx = -d * gx; dy = -d * gy;
      }
      const i = (y * w + x) * 4;
      im.data[i] = 128 + (127 * dx) / A; im.data[i + 1] = 128 + (127 * dy) / A; im.data[i + 2] = 128; im.data[i + 3] = 255;
    }
  }
  g.putImageData(im, 0, 0);
  return c.toDataURL();
}

// G2 shapes. Every surface uses one corner family with a consistent 35 px tip radius, clamped to what fits (small
// controls become circles and pills). Curvature eases from 0 on the straight edge up to 1/R and back (smoothstep ramp,
// then arc, then ramp), so there is no curvature jump and no kink in how it changes.
export const RADIUS = 35;
// Unit curve (tip curvature 1) turning `turn` radians; each ramp has length L and turns L/2.
function curve(turn, L, N) {
  const S = turn + L, ds = S / N, pts = [[0, 0]];
  const ease = (u) => u * u * (3 - 2 * u);
  let th = 0, x = 0, y = 0, xmax = 0;
  for (let i = 0; i < N; i++) {
    const s = (i + 0.5) * ds, k = s < L ? ease(s / L) : s > S - L ? ease((S - s) / L) : 1;
    const th2 = th + k * ds, tm = (th + th2) / 2;
    x += Math.cos(tm) * ds; y += Math.sin(tm) * ds; th = th2;
    pts.push([x, y]); if (x > xmax) xmax = x;
  }
  return { pts, X: x, Y: y, xmax };
}
// one corner in its own frame: x runs along the incoming edge, y along the outgoing edge, the vertex is (0,0).
// The ramps shorten when the side is too short for them, so the radius is kept as long as possible.
function cornerPts(R, m) {
  const L = Math.max(0.05, Math.min(1.2, (m / R - 1) * 2)), { pts, X } = curve(Math.PI / 2, L, 40);
  const sc = Math.min(R, m / X);
  return pts.map(([x, y]) => [(x - X) * sc, y * sc]);
}
// Pill: straight sides, and caps whose curvature eases in and out like every other corner (G2). The ramp is the longest
// one that still fits, so a near-square control becomes a circle and a long one a clean stadium.
function stadium(w, h) {
  const long = Math.max(w, h), short = Math.min(w, h);
  let c = null, sc = 1;
  for (let L = 0.6; ; L = L > 0.05 ? L - 0.1 : 0.0005) {
    c = curve(Math.PI, Math.max(L, 0.0005), 60); sc = short / c.Y;
    if (c.xmax * sc <= long / 2 + 0.01 || L <= 0.0005) break;
  }
  const R = c.pts.map(([x, y]) => [long - c.xmax * sc + x * sc, y * sc]);
  const P = [...R, ...R.map(([x, y]) => [long - x, short - y])];
  return w >= h ? P : P.map(([x, y]) => [y, x]);
}
export function g2Pts(w, h, R = RADIUS) {
  const m = Math.min(w, h) / 2;
  if (R >= m * 0.999) return stadium(w, h);          // pill or circle
  const pts = cornerPts(Math.min(R, m), m);
  const T = [[w, 0, 1, 0, 0, 1], [w, h, 0, 1, -1, 0], [0, h, -1, 0, 0, -1], [0, 0, 0, -1, 1, 0]]; // vertex, in-dir, out-dir
  const P = [];
  T.forEach(([vx, vy, ix, iy, ox, oy]) => pts.forEach(([x, y]) => P.push([vx + x * ix + y * ox, vy + x * iy + y * oy])));
  return P;
}
// Clips the element to the G2 outline. With ring, also draws a 1px rim along the same outline (--ring on ::before),
// because box-shadow and border follow border-radius and would not match the clipped shape.
export function setSquircle(el, w, h, ring = false, R = RADIUS) {
  const P = g2Pts(w, h, R);
  el.style.clipPath = 'polygon(' + P.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(',') + ')';
  el.style.borderRadius = '0';
  if (!ring) return;
  const Q = g2Pts(w - 2, h - 2, Math.max(1, R - 1)).map(([x, y]) => [x + 1, y + 1]);
  const d = (p) => 'M' + p.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L') + 'Z';
  el.style.setProperty('--ring', `path(evenodd,'${d(P)} ${d(Q)}')`);
  el.style.setProperty('--ringo', '1');
}
// Magnetic pull applied from outside (while a finger holds something else): the element leans toward the pointer.
export function pull(el, e, m = 6) {
  const r = el.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
  el.style.transition = 'translate 120ms ease-out, scale 120ms ease-out';
  el.style.translate = `${Math.max(-m, Math.min(m, dx * 0.04))}px ${Math.max(-m, Math.min(m, dy * 0.04))}px`;
  el.style.scale = '1.03';
}
export function unpull(el) {
  el.style.transition = 'translate 340ms cubic-bezier(0.25, 1.1, 0.35, 1), scale 340ms cubic-bezier(0.25, 1.1, 0.35, 1)';
  el.style.translate = ''; el.style.scale = '';
}

const M = (r, g, b) => `${r} 0 0 0 0 0 ${g} 0 0 0 0 0 ${b} 0 0 0 0 0 1 0`;

// Filters are shared: every element with the same size and settings uses one filter and one map.
// Maps are drawn at a capped pixel budget (the lens is smooth; feImage scales it up), and filters that
// are no longer used stay in a small idle pool so reopening a sheet does not rebuild them.
// Dual Kawase blur, built from sparse convolution kernels (SVG has no resolution change, so the down/up passes run at
// full resolution with the same 5-tap / 8-tap kernels and growing offsets). Each pass is a handful of taps, so the cost
// stays flat as the blur grows. edgeMode=duplicate keeps the rim of the surface from darkening.
function kernel(order, taps) {
  const m = new Array(order * order).fill(0), c = (order - 1) / 2;
  taps.forEach(([dx, dy, wt]) => { m[(c + dy) * order + (c + dx)] += wt; });
  return m.join(' ');
}
function kawase(lv) {
  if (!lv) return '<feOffset in="SourceGraphic" dx="0" dy="0" result="b"/>';
  const n = lv > 1 ? 2 : 1, s = Math.min(1, lv);
  let src = 'SourceGraphic', out = '';
  const conv = (order, taps, div, name) => `<feConvolveMatrix in="${src}" order="${order}" kernelMatrix="${kernel(order, taps)}" divisor="${div}" edgeMode="duplicate" preserveAlpha="false" result="${name}"/>`;
  for (let l = 0; l < n; l++) { const o = 1 << l; out += conv(2 * o + 1, [[0, 0, 4], [o, o, 1], [-o, o, 1], [o, -o, 1], [-o, -o, 1]], 8, 'd' + l); src = 'd' + l; }
  for (let l = n - 1; l >= 0; l--) { const o = 1 << l; out += conv(4 * o + 1, [[2 * o, 0, 1], [-2 * o, 0, 1], [0, 2 * o, 1], [0, -2 * o, 1], [o, o, 2], [-o, o, 2], [o, -o, 2], [-o, -o, 2]], 12, 'u' + l); src = 'u' + l; }
  out += s < 1
    ? `<feComposite in="SourceGraphic" in2="${src}" operator="arithmetic" k1="0" k2="${(1 - s).toFixed(2)}" k3="${s.toFixed(2)}" k4="0" result="b"/>`
    : `<feOffset in="${src}" dx="0" dy="0" result="b"/>`;
  return out;
}
const cache = new Map(), idle = [];
const BUDGET = 40000;
function acquire(key, make) {
  let c = cache.get(key);
  if (!c) { c = { id: 'lg' + ++n, refs: 0 }; c.el = make(c.id); defs().appendChild(c.el); cache.set(key, c); }
  const i = idle.indexOf(key);
  if (i >= 0) idle.splice(i, 1);
  c.refs++;
  return c;
}
function release(key) {
  const c = cache.get(key);
  if (!c || --c.refs > 0) return;
  idle.push(key);
  while (idle.length > 12) { const k = idle.shift(), o = cache.get(k); if (o && o.refs <= 0) { o.el.remove(); cache.delete(k); } }
}

export function useGlass(ref, { r, h, a, ab, hf, af, sq, noblur, live, pill }) {
  const CR = pill ? Infinity : RADIUS;
  const sn = useFxSnap();
  const lite = sn[0] === 'L', bi = Number(sn[1]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let key = null, lw = 0, lh = 0, plainOn = false, tm = 0, lraf = 0;
    const url = () => { const c = cache.get(key); el.style.backdropFilter = el.style.webkitBackdropFilter = `url(#${c.id})`; };
    const build = () => {
      const w = Math.round(el.offsetWidth), hh = Math.round(el.offsetHeight);
      if (w < 4 || hh < 4 || (w === lw && hh === lh && !plainOn)) return;
      lw = w; lh = hh;
      // blur is only for large surfaces; small controls stay perfectly clear (no unnecessary blur)
      const big = w * hh >= 12000;
      el.dataset.gs = big ? 'b' : 's';
      if (sq) setSquircle(el, w, hh, true, CR);
      if (!SUPPORT || lite) return;
      const rad = Math.min(r === 'pill' ? hh / 2 : r, hh / 2, w / 2, sq ? CR : Infinity); // the lens follows the same radius as the G2 outline
      const mx = Math.min(w, hh) / 2; // max refraction height / amount = half the short side
      const H = 0.45 * mx; // refraction height and amount are 45% of the maximum for every glass element
      const A = Math.max(1, 0.45 * mx);
      const lv = noblur || !big ? 0 : BLV[bi];
      const nk = [w, hh, rad.toFixed(1), H.toFixed(1), A.toFixed(1), ab ? 1 : 0, lv].join('|');
      if (nk === key) { plainOn = false; url(); return; }
      const c = acquire(nk, (id) => {
        const S = 2 * A, k = ab ? 0.07 : 0;
        const sc = Math.min(1, Math.sqrt(BUDGET / (w * hh)));
        const map = dispMap(Math.max(2, Math.round(w * sc)), Math.max(2, Math.round(hh * sc)), rad * sc, H * sc, A);
        const dm = (m, res) => `<feDisplacementMap in="b" in2="m" scale="${m}" xChannelSelector="R" yChannelSelector="G" result="${res}"/>`;
        const f = document.createElementNS(NS, 'filter');
        f.setAttribute('id', id);
        ['filterUnits', 'primitiveUnits'].forEach((k2) => f.setAttribute(k2, 'userSpaceOnUse'));
        f.setAttribute('x', '0'); f.setAttribute('y', '0'); f.setAttribute('width', w); f.setAttribute('height', hh);
        f.setAttribute('color-interpolation-filters', 'sRGB');
        // Without aberration one displacement pass is enough (three would produce identical channels).
        f.innerHTML =
          kawase(lv) +
          `<feImage href="${map}" x="0" y="0" width="${w}" height="${hh}" preserveAspectRatio="none" result="m"/>` +
          (ab
            ? dm(S * (1 + k), 'dr') + `<feColorMatrix in="dr" type="matrix" values="${M(1, 0, 0)}" result="r"/>` +
              dm(S, 'dg') + `<feColorMatrix in="dg" type="matrix" values="${M(0, 1, 0)}" result="g"/>` +
              dm(S * (1 - k), 'db') + `<feColorMatrix in="db" type="matrix" values="${M(0, 0, 1)}" result="bl"/>` +
              `<feBlend in="r" in2="g" mode="screen" result="rg"/><feBlend in="rg" in2="bl" mode="screen" result="o"/>`
            : dm(S, 'o')) +
          `<feColorMatrix in="o" type="saturate" values="1.5"/>`;
        return f;
      });
      if (key) release(key);
      key = nk; plainOn = false;
      url();
    };
    // While an element is being resized (a pill growing, a sheet opening) it shows plain blur; the lens is rebuilt
    // once it settles, instead of building a new map for every frame of the animation.
    const onSize = () => {
      const w = Math.round(el.offsetWidth), hh = Math.round(el.offsetHeight);
      if (!lw) { build(); return; }
      if (w === lw && hh === lh) return;
      if (sq && w >= 4 && hh >= 4) setSquircle(el, w, hh, true, CR);
      if (live) { if (!lraf) lraf = requestAnimationFrame(() => { lraf = 0; build(); }); return; } // stays active while resizing
      if (key && !plainOn) { el.style.backdropFilter = el.style.webkitBackdropFilter = 'saturate(1.5)'; plainOn = true; }
      clearTimeout(tm); tm = setTimeout(build, 110);
    };
    build();
    const ro = new ResizeObserver(onSize);
    ro.observe(el);
    return () => {
      clearTimeout(tm); cancelAnimationFrame(lraf); ro.disconnect();
      if (key) release(key);
      if (!lite) el.style.backdropFilter = el.style.webkitBackdropFilter = '';
    };
  }, [r, h, a, ab, hf, af, sq, lite, bi, noblur, live]);
}

// Synapse material levels (refraction height / amount) from the pack; blur kept near zero for a clear view
export const LEVELS = { thin: { h: 7, a: 12 }, regular: { h: 12, a: 20 }, thick: { h: 16, a: 26 }, interactive: { h: 13, a: 24 } };

// Adaptive luminance: one shared scheduler estimates how bright the content behind each glass piece is.
const rgb = (c) => { const m = c && c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const v = m[1].split(/[ ,\/]+/).map(Number); return [v[0], v[1], v[2], v.length > 3 ? v[3] : 1]; };
const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
function behind(el) {
  const r = el.getBoundingClientRect();
  let sum = 0, cnt = 0;
  for (const fx of [0.2, 0.5, 0.8]) {
    const stack = document.elementsFromPoint(r.left + r.width * fx, r.top + r.height * 0.5);
    for (const e of stack) {
      if (el.contains(e) || e.closest('.glass,.tabs .ind') || e === document.documentElement) continue;
      const cs = getComputedStyle(e);
      const c = rgb(cs.backgroundColor);
      if (c && c[3] > 0.5) { sum += lum(c); cnt++; break; }
      const gr = cs.backgroundImage.match(/rgba?\([^)]+\)/g);
      if (gr) { sum += gr.map((x) => lum(rgb(x))).reduce((a, b) => a + b, 0) / gr.length; cnt++; break; }
    }
  }
  return cnt ? sum / cnt : null;
}
const reg = new Set();
let raf = 0, started = false, soon = 0, lastAct = 0;
const runAll = () => {
  raf = 0;
  if (document.hidden) return;
  reg.forEach(({ el, host }) => {
    if (!el.isConnected || (el.checkVisibility && !el.checkVisibility({ visibilityProperty: true }))) return;
    if (host === el && el.offsetWidth * el.offsetHeight < 6000) return; // small controls just follow the theme
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) return;
    const L = behind(el);
    if (L == null) return;
    const tone = L > 0.4 ? 'light' : 'dark';
    if (host.dataset.tone !== tone) host.dataset.tone = tone;
  });
};
const sched = () => { if (!raf) raf = requestAnimationFrame(runAll); };
// While scrolling, wait until it settles instead of sampling every frame.
const schedLate = () => { clearTimeout(soon); soon = setTimeout(sched, 160); };
function start() {
  if (started) return;
  started = true;
  addEventListener('scroll', schedLate, { capture: true, passive: true });
  addEventListener('resize', sched);
  document.addEventListener('visibilitychange', sched);
  new MutationObserver(sched).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  // content behind glass can change while nothing scrolls: re-sample every 3s, but only while the user is interacting
  ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'].forEach((n) => addEventListener(n, () => { lastAct = Date.now(); }, { passive: true, capture: true }));
  setInterval(() => { if (Date.now() - lastAct < 4000) sched(); }, 3000);
}
export function useLuma(ref) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const e = { el, host: el.closest('[data-tone-host]') || el };
    reg.add(e); start(); sched();
    return () => { reg.delete(e); };
  }, []);
}

// Magnetic button: the surface leans toward the finger, grows slightly, and a highlight follows the touch.
// Magnetism: the surface leans toward the finger and stretches along the pull (a circle becomes an oval, a pill gets
// longer or taller). Density: bigger surfaces are heavier, so they move and stretch less. Springs back with a recoil.
function useMagnet(ref, on) {
  useEffect(() => {
    const el = ref.current;
    if (!on || !el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let down = false;
    const apply = (e) => {
      const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const dx = e.clientX - cx, dy = e.clientY - cy, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
      const k = Math.min(1, Math.pow(2300 / Math.max(1, el.offsetWidth * el.offsetHeight), 0.3));   // 48x48 = 1
      const pull = Math.min(1, d / (Math.max(el.offsetWidth, el.offsetHeight) * 0.8)) * k, m = 8 * k;
      const sx = 1.04 + 0.2 * pull * Math.abs(ux) - 0.09 * pull * Math.abs(uy), sy = 1.04 + 0.2 * pull * Math.abs(uy) - 0.09 * pull * Math.abs(ux);
      el.style.translate = `${Math.max(-m, Math.min(m, dx * 0.16 * k))}px ${Math.max(-m, Math.min(m, dy * 0.16 * k))}px`;
      el.style.scale = `${sx.toFixed(3)} ${sy.toFixed(3)}`;
      el.style.setProperty('--hx', ((e.clientX - r.left) / r.width) * 100 + '%');
      el.style.setProperty('--hy', ((e.clientY - r.top) / r.height) * 100 + '%');
    };
    const mv = (e) => { if (down) apply(e); };
    const end = () => {
      if (!down) return;
      down = false; el.classList.remove('mag-on');
      el.style.transition = 'translate 420ms cubic-bezier(0.25, 1.25, 0.35, 1), scale 420ms cubic-bezier(0.25, 1.25, 0.35, 1)';
      el.style.translate = ''; el.style.scale = '';
      removeEventListener('pointermove', mv); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
    };
    const dn = (e) => {
      down = true; el.classList.add('mag-on');
      el.style.transition = 'translate 140ms ease-out, scale 140ms ease-out'; apply(e);
      addEventListener('pointermove', mv); addEventListener('pointerup', end); addEventListener('pointercancel', end);
    };
    el.addEventListener('pointerdown', dn);
    return () => { el.removeEventListener('pointerdown', dn); removeEventListener('pointermove', mv); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); };
  }, [on]);
}

export function Glass({ as: Tag = 'div', r = 'pill', level = 'regular', h, a, hf, af, sq = true, magnetic = true, ab = false, noblur = false, live = false, pill = false, className = '', innerRef, children, ...p }) {
  const own = useRef();
  const ref = innerRef || own;
  const L = LEVELS[level];
  useGlass(ref, { r, h, a: a ?? L.a, ab, hf, af, sq, noblur, live, pill });
  useLuma(ref);
  useMagnet(ref, magnetic);
  return <Tag ref={ref} className={'glass ' + (sq ? 'sqr ' : '') + (noblur ? 'noblur ' : '') + (magnetic ? 'mag ' : '') + className} {...p}>{children}</Tag>;
}
