// Mood shapes: five distinct forms, one per mood, each with its own colours. They are drawn as layered polar shapes
// (body, inner body, core, highlight) so they have depth, and they morph into each other by interpolating the radii.
// Nothing rotates. Mood index k: 0 very unpleasant ... 4 very pleasant (stored v is 0,1,3,5,6 on the old 0-6 scale).
import { memo, useEffect, useId, useRef } from 'react';
import { makeSpring, reduced } from './fx';

export const VOF = [0, 1, 3, 5, 6];
export const moodK = (v) => Math.max(0, Math.min(4, Math.round((Number(v) || 0) * 4 / 6)));
export const LABEL = ['l0', 'l1', 'l3', 'l5', 'l6'];

const TAU = Math.PI * 2;
const N = 160; // 160 samples: a whole number per spike/petal so tips stay sharp
const P = 0.5 * Math.PI;
const SHAPES = [
  // 0: sharp eight-pointed star
  (a) => { const u = (((8 * a) / TAU) % 1 + 1) % 1, tri = 1 - Math.abs(2 * u - 1); return 0.4 + 0.6 * Math.pow(tri, 1.5); },
  // 1: lumpy five-lobed blob with pinched valleys
  (a) => 0.58 + 0.42 * Math.pow(Math.abs(Math.cos(2.5 * a)), 0.6),
  // 2: steady squircle
  (a) => { const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)); return Math.pow(c ** 4 + s ** 4, -0.25) / 1.1892; },
  // 3: plump four-lobed clover, turned on its corner
  (a) => 0.6 + 0.4 * Math.pow(0.5 + 0.5 * Math.cos(4 * a + Math.PI), 0.85),
  // 4: plump ten-petal blossom
  (a) => 0.66 + 0.34 * Math.pow(0.5 + 0.5 * Math.cos(10 * a), 0.5),
];
const cache = [];
export const radii = (k) => cache[k] || (cache[k] = Float32Array.from({ length: N }, (_, i) => SHAPES[k]((i / N) * TAU + P)));

// hi (light), mid, lo (deep)
export const PAL = [
  ['#b79bff', '#7a56e8', '#3f2a99'],
  ['#8bb6ff', '#3f7bf0', '#1f3f9e'],
  ['#8ff0dd', '#25c2ab', '#0d6f66'],
  ['#d4f78a', '#6fd36b', '#2a8a3e'],
  ['#ffe58a', '#ffa62b', '#d9601a'],
];
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const PALRGB = PAL.map((p) => p.map(rgb));
const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
const css = (c) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;

function pathOf(r, R, cx, cy, flat = 0) {
  let m = 0;
  if (flat) { for (let i = 0; i < N; i++) m += r[i]; m /= N; }
  let d = '';
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU, v = (flat ? r[i] + (m - r[i]) * flat : r[i]) * R;
    d += (i ? 'L' : 'M') + (cx + v * Math.cos(a)).toFixed(1) + ' ' + (cy + v * Math.sin(a)).toFixed(1);
  }
  return d + 'Z';
}

// Large animated shape. Morphs (liquid spring, single recoil) whenever k changes.
export const MoodShape = memo(function MoodShape({ k, label, className = '' }) {
  const id = useId().replace(/:/g, '');
  const root = useRef(), st = useRef(null), sp = useRef(null);
  const paint = (r, c) => {
    const e = root.current;
    if (!e) return;
    const [hi, mid, lo] = c;
    const d1 = pathOf(r, 84, 100, 104);
    e.querySelector('.s1').setAttribute('d', d1);
    e.querySelector('.sc').setAttribute('d', d1);
    e.querySelector('.s2').setAttribute('d', pathOf(r, 62, 98, 98, 0.35));
    e.querySelector('.s3').setAttribute('d', pathOf(r, 34, 96, 92, 0.8));
    e.querySelector('.h0').setAttribute('stop-color', css(hi));
    e.querySelector('.h1').setAttribute('stop-color', css(mid));
    e.querySelector('.h2').setAttribute('stop-color', css(lo));
    e.querySelector('.i0').setAttribute('stop-color', css(mix(hi, [255, 255, 255], 0.55)));
    e.querySelector('.i1').setAttribute('stop-color', css(hi));
    e.querySelector('.sh').setAttribute('flood-color', css(lo));
  };
  useEffect(() => {
    if (!st.current) { st.current = { r: Float32Array.from(radii(k)), c: PALRGB[k].map((x) => x.slice()) }; paint(st.current.r, st.current.c); return; }
    const from = { r: Float32Array.from(st.current.r), c: st.current.c.map((x) => x.slice()) }, to = { r: radii(k), c: PALRGB[k] };
    if (reduced()) { st.current = { r: Float32Array.from(to.r), c: to.c.map((x) => x.slice()) }; paint(st.current.r, st.current.c); return; }
    if (sp.current) sp.current.stop(); // interrupted mid-morph: `from` is whatever is on screen right now
    sp.current = makeSpring(0, (x) => {
      const p = x / 100, cur = st.current;
      for (let i = 0; i < N; i++) cur.r[i] = from.r[i] + (to.r[i] - from.r[i]) * p;
      cur.c = from.c.map((col, j) => mix(col, to.c[j], Math.max(0, Math.min(1, p))));
      paint(cur.r, cur.c);
    }, { T: 0.45, z: 0.7, eps: 0.2 });
    sp.current.to(100);
  }, [k]);
  useEffect(() => () => sp.current && sp.current.stop(), []);
  return (
    <svg ref={root} className={'mshape ' + className} viewBox="0 0 200 208" role="img" aria-label={label}>
      <defs>
        <radialGradient id={'a' + id} cx="34%" cy="26%" r="92%"><stop className="h0" offset="0" /><stop className="h1" offset="0.55" /><stop className="h2" offset="1" /></radialGradient>
        <radialGradient id={'b' + id} cx="38%" cy="30%" r="80%"><stop className="i0" offset="0" /><stop className="i1" offset="1" /></radialGradient>
        <filter id={'f' + id} x="-30%" y="-30%" width="160%" height="170%"><feDropShadow className="sh" dx="0" dy="9" stdDeviation="8" floodOpacity="0.45" /></filter>
        <radialGradient id={'g' + id} cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#fff" stopOpacity="0.55" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></radialGradient>
      </defs>
      <clipPath id={'c' + id}><path className="sc" /></clipPath>
      <path className="s1" fill={`url(#a${id})`} filter={`url(#f${id})`} />
      <path className="s2" fill={`url(#b${id})`} opacity="0.7" />
      <path className="s3" fill="#fff" opacity="0.22" />
      <ellipse cx="78" cy="64" rx="38" ry="22" fill={`url(#g${id})`} clipPath={`url(#c${id})`} />
    </svg>
  );
});

// Small static shape for lists and the selector.
export const MiniShape = memo(function MiniShape({ k, size = 40 }) {
  const id = useId().replace(/:/g, '');
  const [hi, mid, lo] = PAL[k];
  return (
    <svg width={size} height={size} viewBox="0 0 200 200" aria-hidden="true" className="mini">
      <defs><radialGradient id={'m' + id} cx="34%" cy="26%" r="92%"><stop offset="0" stopColor={hi} /><stop offset="0.55" stopColor={mid} /><stop offset="1" stopColor={lo} /></radialGradient></defs>
      <path d={pathOf(radii(k), 92, 100, 100)} fill={`url(#m${id})`} />
      <clipPath id={'k' + id}><path d={pathOf(radii(k), 92, 100, 100)} /></clipPath>
      <ellipse cx="76" cy="62" rx="34" ry="20" fill="#fff" opacity="0.22" clipPath={`url(#k${id})`} />
    </svg>
  );
});
