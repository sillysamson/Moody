// Clear liquid glass: backdrop blur + lens refraction (port of the pack's rounded-rect lens shader)
// + chromatic aberration (R, G, B displaced by slightly different amounts), as an SVG filter on backdrop-filter.
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type RefObject, type ElementType, type HTMLAttributes, type ReactNode } from 'react';

type Pt = number[];
type Ref = RefObject<HTMLElement>;
type Opts = { r: number | 'pill'; h?: number; a: number; ab?: boolean; hf?: number; af?: number; sq?: boolean; noblur?: boolean; live?: boolean };

const NS = 'http://www.w3.org/2000/svg';
export const SUPPORT = typeof CSS !== 'undefined' && !!CSS.supports && CSS.supports('backdrop-filter', 'url(#a)');
let n = 0;

// Effects tier. 'full' = lens refraction; 'lite' = plain blur + tint (no SVG filters). 'auto' picks by device.
// Reduced transparency always forces lite. Subscribers rebuild when this changes.
const rtq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-transparency: reduce)') : null;
let fxMode: string | null = null; // null = auto
const subs = new Set<() => void>();
const notify = () => subs.forEach((f) => f());
rtq && rtq.addEventListener && rtq.addEventListener('change', notify);
export const setFx = (m: string | null) => { if (m !== fxMode) { fxMode = m; notify(); } };
export const fxDefault = () => 'full'; // never downgraded silently; Settings > Visual effects > Simple is opt-in
const plain = () => (rtq && rtq.matches) || (fxMode || fxDefault()) === 'lite';
// Glass blur setting: 0 off, 1 low (default), 2 medium, 3 high. It adds to each element's own blur, except elements
// marked noblur (the navbar highlight), and also drives the CSS fallback blur through --gblur.
let blurIdx = 1;
const BLV = [0, 0.6, 1, 2], CSSB = ['0px', '2px', '4px', '8px']; // Kawase strength per setting; CSS fallback blur
if (typeof document !== 'undefined') document.documentElement.style.setProperty('--gblur', CSSB[1]);
export const setBlur = (i: unknown) => {
  const v = Math.max(0, Math.min(3, Number(i) || 0));
  if (v === blurIdx) return;
  blurIdx = v;
  document.documentElement.style.setProperty('--gblur', CSSB[v]);
  notify();
};
const snap = () => (plain() ? 'L' : 'F') + blurIdx;
const useFxSnap = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, snap);
const circle = (x: number) => 1 - Math.sqrt(Math.max(0, 1 - x * x));

function defs() {
  let s = document.getElementById('glass-defs') as Element as SVGSVGElement | null;
  if (!s) {
    s = document.createElementNS(NS, 'svg') as SVGSVGElement;
    s.id = 'glass-defs';
    s.setAttribute('width', '0'); s.setAttribute('height', '0');
    s.style.cssText = 'position:absolute;pointer-events:none';
    document.body.appendChild(s);
  }
  return s;
}

// Displacement map: sample offset = -circleMap(depth) * amount along the SDF normal, packed into R,G around 128
function dispMap(w: number, h: number, r: number, H: number, A: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!, im = g.createImageData(w, h), hx = w / 2, hy = h / 2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const cx = x + 0.5 - hx, cy = y + 0.5 - hy;
      const qx = Math.abs(cx) - (hx - r), qy = Math.abs(cy) - (hy - r);
      const ox = Math.max(qx, 0), oy = Math.max(qy, 0), len = Math.hypot(ox, oy);
      const sd = len - r + Math.min(Math.max(qx, qy), 0);
      let dx = 0, dy = 0;
      if (-sd < H) {
        const d = circle(1 + Math.min(sd, 0) / H) * A;
        let gx: number, gy: number;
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

// G2 shapes. Every surface uses one corner family: a curvature-continuous (G2) corner with a consistent 75 px
// radius, clamped to what fits (so small controls become circles and pills). The curvature ramps up smoothly from the
// straight edge into the arc and back, instead of jumping from 0 to 1/R as a plain rounded corner does. The corner is
// the Bezier/arc/Bezier construction used for continuous corners; pills keep near-circular caps with a G2 shoulder.
export const R75 = 75;
const rad = (d: number) => (d * Math.PI) / 180;
function corner(Rc: number, s: number) {
  const arcM = 90 * (1 - s), arcLen = Math.sin(rad(arcM / 2)) * Rc * Math.SQRT2;
  const p3p4 = Rc * Math.tan(rad((90 - arcM) / 4)), beta = 45 * s;
  const c = p3p4 * Math.cos(rad(beta)), d = c * Math.tan(rad(beta));
  const p = (1 + s) * Rc, b = (p - arcLen - c - d) / 3, a = 2 * b;
  return { a, b, c, d, arcLen, R: Rc, p };
}
// one corner in its own frame: x runs along the incoming edge, y along the outgoing edge, the vertex is (0,0)
function cornerPts(k: ReturnType<typeof corner>) {
  const { a, b, c, d, arcLen, R, p } = k, out: Pt[] = [];
  const bez = (p0: Pt, p1: Pt, p2: Pt, p3: Pt, n: number) => { for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t; out.push([u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]); } };
  const P0 = [-p, 0], P1 = [-p + a + b + c, d], P2 = [P1[0] + arcLen, P1[1] + arcLen], P3 = [0, p];
  out.push(P0);
  bez(P0, [-p + a, 0], [-p + a + b, 0], P1, 9);
  const L = arcLen * Math.SQRT2, hh = Math.sqrt(Math.max(0, R * R - (L / 2) * (L / 2)));
  const C = [(P1[0] + P2[0]) / 2 - hh / Math.SQRT2, (P1[1] + P2[1]) / 2 + hh / Math.SQRT2];
  const a1 = Math.atan2(P1[1] - C[1], P1[0] - C[0]), a2 = Math.atan2(P2[1] - C[1], P2[0] - C[0]);
  for (let i = 1; i < 7; i++) { const t = a1 + ((a2 - a1) * i) / 7; out.push([C[0] + R * Math.cos(t), C[1] + R * Math.sin(t)]); }
  out.push(P2);
  bez(P2, [P2[0] + d, P2[1] + c], [P2[0] + d, P2[1] + b + c], P3, 9);
  return out;
}
// G2 pill cap: the straight edge hands over to a circular tip through a curvature ramp (a clothoid), so curvature never
// jumps. Unit cap (tip curvature 1): ramps turn PSI radians each way, the tip arc turns the rest of pi.
const PSI = 0.9; // total turning spent in the two ramps (radians)
let CAP: { pts: Pt[]; Y: number; xmax: number } | null = null;
function capUnit() {
  if (CAP) return CAP;
  const Lr = PSI, La = Math.PI - PSI, S = La + 2 * Lr, N = 160, ds = S / N, pts = [[0, 0]]; // two ramps of length Lr around the tip arc
  let th = 0, x = 0, y = 0, xmax = 0;
  for (let i = 0; i < N; i++) {
    const s = (i + 0.5) * ds, k = s < Lr ? s / Lr : s > Lr + La ? (S - s) / Lr : 1; // ramp up, tip arc, ramp down
    const th2 = th + k * ds, tm = (th + th2) / 2;
    x += Math.cos(tm) * ds; y += Math.sin(tm) * ds; th = th2;
    pts.push([x, y]); if (x > xmax) xmax = x;
  }
  return (CAP = { pts, Y: y, xmax });
}
function pillPts(w: number, h: number) {
  const { pts, Y, xmax } = capUnit(), sc = h / Y, cw = xmax * sc;
  if (2 * cw > w) return null;                       // too short for a pill: it is a circle
  const xs = w - cw, right = pts.map(([x, y]) => [xs + x * sc, y * sc]);
  return [...right, ...right.map(([x, y]) => [w - x, h - y])];
}
export function g2Pts(w: number, h: number, R = R75): Pt[] {
  const m = Math.min(w, h) / 2;
  if (R >= m * 0.999) {                              // pill or circle
    if (w > h * 1.12) { const p = pillPts(w, h); if (p) return p; }
    if (h > w * 1.12) { const p = pillPts(h, w); if (p) return p.map(([x, y]) => [y, x]); }
    const P: Pt[] = [];
    for (let i = 0; i < 64; i++) { const t = (i / 64) * 2 * Math.PI; P.push([w / 2 + (w / 2) * Math.cos(t), h / 2 + (h / 2) * Math.sin(t)]); }
    return P;
  }
  let Rc = Math.min(R, m), s = 0.6;
  if ((1 + s) * Rc > m) s = m / Rc - 1;
  const pts = cornerPts(corner(Rc, s));
  const T = [[w, 0, 1, 0, 0, 1], [w, h, 0, 1, -1, 0], [0, h, -1, 0, 0, -1], [0, 0, 0, -1, 1, 0]]; // vertex, in-dir, out-dir
  const P: Pt[] = [];
  T.forEach(([vx, vy, ix, iy, ox, oy]) => pts.forEach(([x, y]) => P.push([vx + x * ix + y * ox, vy + x * iy + y * oy])));
  return P;
}
// Clips the element to the G2 outline. With ring, also draws a 1px rim along the same outline (--ring on ::before),
// because box-shadow and border follow border-radius and would not match the clipped shape.
export function setSquircle(el: HTMLElement, w: number, h: number, ring = false, R = R75) {
  const P = g2Pts(w, h, R);
  el.style.clipPath = 'polygon(' + P.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(',') + ')';
  el.style.borderRadius = '0';
  if (!ring) return;
  const Q = g2Pts(w - 2, h - 2, Math.max(1, R - 1)).map(([x, y]) => [x + 1, y + 1]);
  const d = (p: Pt[]) => 'M' + p.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L') + 'Z';
  el.style.setProperty('--ring', `path(evenodd,'${d(P)} ${d(Q)}')`);
  el.style.setProperty('--ringo', '1');
}
// Magnetic pull applied from outside (while a finger holds something else): the element leans toward the pointer.
export function pull(el: HTMLElement, e: { clientX: number; clientY: number }, m = 6) {
  const r = el.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
  el.style.transition = 'translate 120ms ease-out, scale 120ms ease-out';
  el.style.translate = `${Math.max(-m, Math.min(m, dx * 0.04))}px ${Math.max(-m, Math.min(m, dy * 0.04))}px`;
  el.style.scale = '1.03';
}
export function unpull(el: HTMLElement) {
  el.style.transition = 'translate 340ms cubic-bezier(0.25, 1.1, 0.35, 1), scale 340ms cubic-bezier(0.25, 1.1, 0.35, 1)';
  el.style.translate = ''; el.style.scale = '';
}

const M = (r: number, g: number, b: number) => `${r} 0 0 0 0 0 ${g} 0 0 0 0 0 ${b} 0 0 0 0 0 1 0`;

// Filters are shared: every element with the same size and settings uses one filter and one map.
// Maps are drawn at a capped pixel budget (the lens is smooth; feImage scales it up), and filters that
// are no longer used stay in a small idle pool so reopening a sheet does not rebuild them.
// Dual Kawase blur, built from sparse convolution kernels (SVG has no resolution change, so the down/up passes run at
// full resolution with the same 5-tap / 8-tap kernels and growing offsets). Each pass is a handful of taps, so the cost
// stays flat as the blur grows. edgeMode=duplicate keeps the rim of the surface from darkening.
function kernel(order: number, taps: Pt[]) {
  const m = new Array<number>(order * order).fill(0), c = (order - 1) / 2;
  taps.forEach(([dx, dy, wt]) => { m[(c + dy) * order + (c + dx)] += wt; });
  return m.join(' ');
}
function kawase(lv: number) {
  if (!lv) return '<feOffset in="SourceGraphic" dx="0" dy="0" result="b"/>';
  const n = lv > 1 ? 2 : 1, s = Math.min(1, lv);
  let src = 'SourceGraphic', out = '';
  const conv = (order: number, taps: Pt[], div: number, name: string) => `<feConvolveMatrix in="${src}" order="${order}" kernelMatrix="${kernel(order, taps)}" divisor="${div}" edgeMode="duplicate" preserveAlpha="false" result="${name}"/>`;
  for (let l = 0; l < n; l++) { const o = 1 << l; out += conv(2 * o + 1, [[0, 0, 4], [o, o, 1], [-o, o, 1], [o, -o, 1], [-o, -o, 1]], 8, 'd' + l); src = 'd' + l; }
  for (let l = n - 1; l >= 0; l--) { const o = 1 << l; out += conv(4 * o + 1, [[2 * o, 0, 1], [-2 * o, 0, 1], [0, 2 * o, 1], [0, -2 * o, 1], [o, o, 2], [-o, o, 2], [o, -o, 2], [-o, -o, 2]], 12, 'u' + l); src = 'u' + l; }
  out += s < 1
    ? `<feComposite in="SourceGraphic" in2="${src}" operator="arithmetic" k1="0" k2="${(1 - s).toFixed(2)}" k3="${s.toFixed(2)}" k4="0" result="b"/>`
    : `<feOffset in="${src}" dx="0" dy="0" result="b"/>`;
  return out;
}
type Entry = { id: string; refs: number; el?: Element };
const cache = new Map<string, Entry>(), idle: string[] = [];
const BUDGET = 40000;
function acquire(key: string, make: (id: string) => Element) {
  let c = cache.get(key);
  if (!c) { c = { id: 'lg' + ++n, refs: 0 }; const el = make(c.id); c.el = el; defs().appendChild(el); cache.set(key, c); }
  const i = idle.indexOf(key);
  if (i >= 0) idle.splice(i, 1);
  c.refs++;
  return c;
}
function release(key: string) {
  const c = cache.get(key);
  if (!c || --c.refs > 0) return;
  idle.push(key);
  while (idle.length > 12) { const k = idle.shift()!, o = cache.get(k); if (o && o.refs <= 0) { o.el?.remove(); cache.delete(k); } }
}

export function useGlass(ref: Ref, { r, h, a, ab, hf, af, sq, noblur, live }: Opts) {
  const sn = useFxSnap();
  const lite = sn[0] === 'L', bi = Number(sn[1]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let key: string | null = null, lw = 0, lh = 0, plainOn = false, tm: ReturnType<typeof setTimeout> | undefined, lraf = 0;
    // webkitBackdropFilter is not in the DOM typings
    const bf = (v: string) => { el.style.backdropFilter = v; (el.style as CSSStyleDeclaration & { webkitBackdropFilter: string }).webkitBackdropFilter = v; };
    const url = () => { const c = cache.get(key!)!; bf(`url(#${c.id})`); };
    const build = () => {
      const w = Math.round(el.offsetWidth), hh = Math.round(el.offsetHeight);
      if (w < 4 || hh < 4 || (w === lw && hh === lh && !plainOn)) return;
      lw = w; lh = hh;
      // blur is only for large surfaces; small controls stay perfectly clear (no unnecessary blur)
      const big = w * hh >= 12000;
      el.dataset.gs = big ? 'b' : 's';
      if (sq) setSquircle(el, w, hh, true);
      if (!SUPPORT || lite) return;
      const rad = r === 'pill' ? hh / 2 : Math.min(r, hh / 2, w / 2); // the lens follows the same radius as the G2 outline
      const mx = Math.min(w, hh) / 2; // max refraction height / amount = half the short side
      const H = hf != null ? hf * mx : h != null ? Math.min(h, mx) : 0.375 * mx; // default refraction height: 37.5% of the maximum, for every glass element
      const A = Math.max(1, af != null ? af * mx : a);
      const lv = noblur || !big ? 0 : BLV[bi];
      const nk = [w, hh, rad.toFixed(1), H.toFixed(1), A.toFixed(1), ab ? 1 : 0, lv].join('|');
      if (nk === key) { plainOn = false; url(); return; }
      acquire(nk, (id: string) => {
        const S = 2 * A, k = ab ? 0.2 : 0;
        const sc = Math.min(1, Math.sqrt(BUDGET / (w * hh)));
        const map = dispMap(Math.max(2, Math.round(w * sc)), Math.max(2, Math.round(hh * sc)), rad * sc, H * sc, A);
        const dm = (m: number, res: string) => `<feDisplacementMap in="b" in2="m" scale="${m}" xChannelSelector="R" yChannelSelector="G" result="${res}"/>`;
        const f = document.createElementNS(NS, 'filter');
        f.setAttribute('id', id);
        ['filterUnits', 'primitiveUnits'].forEach((k2) => f.setAttribute(k2, 'userSpaceOnUse'));
        f.setAttribute('x', '0'); f.setAttribute('y', '0'); f.setAttribute('width', String(w)); f.setAttribute('height', String(hh));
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
      if (sq && w >= 4 && hh >= 4) setSquircle(el, w, hh, true);
      if (live) { if (!lraf) lraf = requestAnimationFrame(() => { lraf = 0; build(); }); return; } // stays active while resizing
      if (key && !plainOn) { bf('saturate(1.5)'); plainOn = true; }
      clearTimeout(tm); tm = setTimeout(build, 110);
    };
    build();
    const ro = new ResizeObserver(onSize);
    ro.observe(el);
    return () => {
      clearTimeout(tm); cancelAnimationFrame(lraf); ro.disconnect();
      if (key) release(key);
      if (!lite) bf('');
    };
  }, [r, h, a, ab, hf, af, sq, lite, bi, noblur, live]);
}

// Synapse material levels (refraction height / amount) from the pack; blur kept near zero for a clear view
export const LEVELS = { thin: { h: 7, a: 12 }, regular: { h: 12, a: 20 }, thick: { h: 16, a: 26 }, interactive: { h: 13, a: 24 } };

// Adaptive luminance: one shared scheduler estimates how bright the content behind each glass piece is.
const rgb = (c: string) => { const m = c && c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const v = m[1].split(/[ ,\/]+/).map(Number); return [v[0], v[1], v[2], v.length > 3 ? v[3] : 1]; };
const lin = (c: number) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
const lum = ([r, g, b]: Pt) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
function behind(el: Element) {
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
      if (gr) { sum += gr.map((x) => lum(rgb(x)!)).reduce((a, b) => a + b, 0) / gr.length; cnt++; break; }
    }
  }
  return cnt ? sum / cnt : null;
}
const reg = new Set<{ el: HTMLElement; host: HTMLElement }>();
let raf = 0, started = false, soon: ReturnType<typeof setTimeout> | undefined, lastAct = 0;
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
export function useLuma(ref: Ref) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const e = { el, host: el.closest<HTMLElement>('[data-tone-host]') || el };
    reg.add(e); start(); sched();
    return () => { reg.delete(e); };
  }, []);
}

// Magnetic button: the surface leans toward the finger, grows slightly, and a highlight follows the touch.
function useMagnet(ref: Ref, on: boolean) {
  useEffect(() => {
    const el = ref.current;
    if (!on || !el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let down = false;
    const apply = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2), m = 6;
      el.style.translate = `${Math.max(-m, Math.min(m, dx * 0.16))}px ${Math.max(-m, Math.min(m, dy * 0.16))}px`;
      el.style.scale = '1.05';
      el.style.setProperty('--hx', ((e.clientX - r.left) / r.width) * 100 + '%');
      el.style.setProperty('--hy', ((e.clientY - r.top) / r.height) * 100 + '%');
    };
    const dn = (e: PointerEvent) => { down = true; el.classList.add('mag-on'); el.style.transition = 'translate 140ms ease-out, scale 140ms ease-out'; apply(e); };
    const mv = (e: PointerEvent) => { if (down) apply(e); };
    const end = () => { if (!down) return; down = false; el.classList.remove('mag-on'); el.style.transition = 'translate 340ms cubic-bezier(0.25, 1.1, 0.35, 1), scale 340ms cubic-bezier(0.25, 1.1, 0.35, 1)'; el.style.translate = ''; el.style.scale = ''; };
    el.addEventListener('pointerdown', dn); el.addEventListener('pointermove', mv);
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('pointerleave', end);
    return () => { el.removeEventListener('pointerdown', dn); el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', end); el.removeEventListener('pointercancel', end); el.removeEventListener('pointerleave', end); };
  }, [on]);
}

type GlassProps = Omit<HTMLAttributes<HTMLElement>, 'children'> & Partial<Opts> & { as?: ElementType; level?: keyof typeof LEVELS; magnetic?: boolean; innerRef?: Ref; children?: ReactNode; [key: string]: unknown };

export function Glass({ as: Tag = 'div', r = 'pill', level = 'regular', h, a, hf, af, sq = true, magnetic = true, ab = false, noblur = false, live = false, className = '', innerRef, children, ...p }: GlassProps) {
  const own = useRef<HTMLElement>(null);
  const ref = innerRef || own;
  const L = LEVELS[level];
  useGlass(ref, { r, h, a: a ?? L.a, ab, hf, af, sq, noblur, live });
  useLuma(ref);
  useMagnet(ref, magnetic);
  return <Tag ref={ref} className={'glass ' + (sq ? 'sqr ' : '') + (noblur ? 'noblur ' : '') + (magnetic ? 'mag ' : '') + className} {...p}>{children}</Tag>;
}
