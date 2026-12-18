// Mood shapes. Five moods, each a symmetric outline drawn as THREE concentric glass layers:
//   0 very unpleasant  spiky eight-point star
//   1 unpleasant       the same star with slightly rounded tips
//   2 neutral          circle
//   3 pleasant         five-clove flower (a soft star)
//   4 very pleasant    the same flower with even rounder cloves (sakura)
// The cloves are part of one outline (one layer); the three layers give depth. The innermost layer is the most
// radiant colour, the outer one is faded but still coloured, and every layer is glass-like: translucent fill, rim light,
// specular highlight and a faint reflection. The shape follows a continuous value (0..4), so dragging morphs it smoothly.
import { memo, useEffect, useId, useImperativeHandle, useRef } from 'react';

export const VOF = [0, 1, 3, 5, 6];
export const moodK = (v) => Math.max(0, Math.min(4, Math.round((Number(v) || 0) * 4 / 6)));
export const LABEL = ['l0', 'l1', 'l3', 'l5', 'l6'];

const TAU = Math.PI * 2, N = 160, P = Math.PI / 2;
const star = (a) => { const u = (((8 * a) / TAU) % 1 + 1) % 1, tri = 1 - Math.abs(2 * u - 1); return 0.4 + 0.6 * Math.pow(tri, 1.5); };
const cache = [];
function blur(r, w) { // circular moving average: rounds the tips a little
  const o = new Float32Array(N);
  for (let i = 0; i < N; i++) { let s = 0; for (let j = -w; j <= w; j++) s += r[(i + j + N) % N]; o[i] = s / (2 * w + 1); }
  return o;
}
export const radii = (k) => {
  if (cache[k]) return cache[k];
  const f = (fn) => Float32Array.from({ length: N }, (_, i) => fn((i / N) * TAU + P));
  let r;
  if (k === 0) r = f(star);
  else if (k === 1) { r = blur(f(star), 3); const m = Math.max(...r); r = r.map((v) => v / m); }
  else if (k === 2) r = f(() => 0.86);
  else if (k === 3) r = f((a) => 0.56 + 0.44 * Math.pow(0.5 + 0.5 * Math.cos(5 * a), 0.9));
  else r = f((a) => 0.62 + 0.38 * Math.pow(0.5 + 0.5 * Math.cos(5 * a), 0.55));
  return (cache[k] = r);
};

// hi (light), mid, lo (deep)
export const PAL = [
  ['#c4adff', '#7a56e8', '#3f2a99'],
  ['#9dbcff', '#4a82f2', '#2646a8'],
  ['#9ff3e2', '#25c2ab', '#0d6f66'],
  ['#d8f99a', '#6fd36b', '#2a8a3e'],
  ['#ffe9a0', '#ffa62b', '#d9601a'],
];
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const PALRGB = PAL.map((p) => p.map(rgb));
const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
const css = (c) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
const WHITE = [255, 255, 255];

function pathOf(r, R, cx, cy) {
  let d = '';
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU, v = r[i] * R;
    d += (i ? 'L' : 'M') + (cx + v * Math.cos(a)).toFixed(1) + ' ' + (cy + v * Math.sin(a)).toFixed(1);
  }
  return d + 'Z';
}
// radii and colours at a fractional mood value
function at(v) {
  const i = Math.max(0, Math.min(3, Math.floor(v))), f0 = Math.max(0, Math.min(1, v - i)), f = f0 * f0 * f0 * (f0 * (f0 * 6 - 15) + 10), a = radii(i), b = radii(i + 1);
  const r = new Float32Array(N);
  for (let j = 0; j < N; j++) r[j] = a[j] + (b[j] - a[j]) * f;
  return { r, c: PALRGB[i].map((col, j) => mix(col, PALRGB[i + 1][j], f)) };
}

// Large shape. apiRef.current.set(v) repaints for any value 0..4 (used while dragging); `value` paints on change.
export const MoodShape = memo(function MoodShape({ value = 2, label, apiRef, className = '' }) {
  const id = useId().replace(/:/g, '');
  const root = useRef();
  const paint = (v) => {
    const e = root.current;
    if (!e) return;
    const { r, c: [hi, mid, lo] } = at(v);
    const L = [pathOf(r, 86, 100, 104), pathOf(r, 60, 100, 103), pathOf(r, 35, 100, 102)];
    e.querySelector('.L0').setAttribute('d', L[0]); e.querySelector('.L1').setAttribute('d', L[1]); e.querySelector('.L2').setAttribute('d', L[2]);
    e.querySelector('.c0').setAttribute('d', L[0]); e.querySelector('.c1').setAttribute('d', L[1]); e.querySelector('.c2').setAttribute('d', L[2]);
    const set = (cls, col) => e.querySelectorAll('.' + cls).forEach((s) => s.setAttribute('stop-color', css(col)));
    set('o_h', mix(hi, WHITE, 0.2)); set('o_m', mid); set('o_l', lo);                        // outer: faded
    set('m_h', mix(hi, WHITE, 0.35)); set('m_m', hi); set('m_l', mid);                       // middle
    set('i_h', mix(hi, WHITE, 0.8)); set('i_m', mix(hi, WHITE, 0.25)); set('i_l', hi);       // inner: most radiant
    e.querySelector('.sh').setAttribute('flood-color', css(lo));
  };
  // a changed value glides from wherever the shape is now (dragging drives it directly via apiRef.set)
  const cur = useRef(value), raf = useRef(0), lastSet = useRef(0);
  const draw = (v) => { cur.current = v; paint(v); };
  useImperativeHandle(apiRef, () => ({ set: (v) => { cancelAnimationFrame(raf.current); lastSet.current = performance.now(); draw(v); } }));
  useEffect(() => {
    cancelAnimationFrame(raf.current);
    const from = cur.current, reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || Math.abs(from - value) < 0.001 || performance.now() - lastSet.current < 150) { draw(value); return; }
    const t0 = performance.now(), D = 460 + Math.abs(value - from) * 60;
    const step = (now) => { const u = Math.min(1, (now - t0) / D); draw(from + (value - from) * (1 - Math.pow(1 - u, 3))); if (u < 1) raf.current = requestAnimationFrame(step); };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [value]);
  const u = (s) => `url(#${s}${id})`;
  return (
    <svg ref={root} className={'mshape ' + className} viewBox="0 0 200 208" role="img" aria-label={label}>
      <defs>
        <radialGradient id={'o' + id} cx="34%" cy="26%" r="95%"><stop className="o_h" offset="0" stopOpacity="0.50" /><stop className="o_m" offset="0.55" stopOpacity="0.30" /><stop className="o_l" offset="1" stopOpacity="0.34" /></radialGradient>
        <radialGradient id={'m' + id} cx="36%" cy="28%" r="90%"><stop className="m_h" offset="0" stopOpacity="0.82" /><stop className="m_m" offset="0.55" stopOpacity="0.60" /><stop className="m_l" offset="1" stopOpacity="0.52" /></radialGradient>
        <radialGradient id={'i' + id} cx="40%" cy="30%" r="85%"><stop className="i_h" offset="0" stopOpacity="1" /><stop className="i_m" offset="0.5" stopOpacity="0.98" /><stop className="i_l" offset="1" stopOpacity="0.92" /></radialGradient>
        <linearGradient id={'r' + id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff" stopOpacity="0.95" /><stop offset="0.45" stopColor="#fff" stopOpacity="0.12" /><stop offset="0.7" stopColor="#fff" stopOpacity="0.06" /><stop offset="1" stopColor="#fff" stopOpacity="0.5" /></linearGradient>
        <radialGradient id={'g' + id} cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#fff" stopOpacity="0.7" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></radialGradient>
        <filter id={'f' + id} x="-30%" y="-30%" width="160%" height="170%"><feDropShadow className="sh" dx="0" dy="10" stdDeviation="9" floodOpacity="0.4" /></filter>
        <clipPath id={'c0' + id}><path className="c0" /></clipPath>
        <clipPath id={'c1' + id}><path className="c1" /></clipPath>
        <clipPath id={'c2' + id}><path className="c2" /></clipPath>
      </defs>
      <path className="L0" fill={u('o')} stroke={u('r')} strokeWidth="1.6" strokeLinejoin="round" filter={u('f')} />
      <ellipse cx="74" cy="56" rx="40" ry="20" fill={u('g')} opacity="0.55" clipPath={u('c0')} />
      <ellipse cx="100" cy="160" rx="38" ry="8" fill="#fff" opacity="0.14" clipPath={u('c0')} />
      <path className="L1" fill={u('m')} stroke={u('r')} strokeWidth="1.3" strokeLinejoin="round" />
      <ellipse cx="82" cy="72" rx="26" ry="13" fill={u('g')} opacity="0.6" clipPath={u('c1')} />
      <path className="L2" fill={u('i')} stroke={u('r')} strokeWidth="1.1" strokeLinejoin="round" />
      <ellipse cx="90" cy="88" rx="13" ry="7" fill={u('g')} opacity="0.85" clipPath={u('c2')} />
    </svg>
  );
});

// Small static shape for lists.
export const MiniShape = memo(function MiniShape({ k, size = 40 }) {
  const id = useId().replace(/:/g, '');
  const [hi, mid, lo] = PAL[k];
  return (
    <svg width={size} height={size} viewBox="0 0 200 200" aria-hidden="true" className="mini">
      <defs>
        <radialGradient id={'m' + id} cx="34%" cy="26%" r="92%"><stop offset="0" stopColor={hi} /><stop offset="0.55" stopColor={mid} /><stop offset="1" stopColor={lo} /></radialGradient>
        <clipPath id={'k' + id}><path d={pathOf(radii(k), 92, 100, 100)} /></clipPath>
      </defs>
      <path d={pathOf(radii(k), 92, 100, 100)} fill={`url(#m${id})`} stroke="#fff" strokeOpacity="0.5" strokeWidth="3" />
      <ellipse cx="76" cy="62" rx="34" ry="20" fill="#fff" opacity="0.25" clipPath={`url(#k${id})`} />
    </svg>
  );
});
