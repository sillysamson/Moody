// One heart for all five moods (0 very unpleasant .. 4 very pleasant).
import { memo, useId, useImperativeHandle, useState } from 'react';

export const VOF = [0, 1, 3, 5, 6];
export const moodK = (v) => Math.max(0, Math.min(4, Math.round((Number(v) || 0) * 4 / 6)));
export const LABEL = ['l0', 'l1', 'l3', 'l5', 'l6'];

const H = 'M50 90C20 68 6 52 6 32C6 18 17 8 30 8c9 0 16 5 20 13C54 13 61 8 70 8c13 0 24 10 24 24c0 20-14 36-44 58Z';
const SHARD = 'M50 92L32 74l-9 1-3-18-14-9 6-12-8-13 15-6 3-13 16 3 12-5 4 17 8-15 11 4 11-5 3 15 12 7-6 11 7 12-14 8-2 17-12 1Z';
const COL = ['#8a4fd8', '#3f7bf0', '#f4f4f8', '#35b866', '#e8342f'];
function Heart({ k, size }) {
  const id = useId(), d = k === 0 ? SHARD : H;
  return (
    <svg className={'heart h' + k} width={size} height={size} viewBox="0 -8 100 108" aria-hidden="true">
      <clipPath id={id}><path d={d} /></clipPath>
      {k === 4 && <path className="flame" d={H} fill="#ff8a1f" />}
      <path d={d} fill={COL[k]} stroke="rgba(120,120,140,.45)" />
      <g clipPath={`url(#${id})`}>
        {k === 4 && <circle className="core" cx="50" cy="45" r="28" fill="#ffd23f" />}
        {k === 1 && [22, 38, 55, 68, 80].map((x, i) => <ellipse className="rain" key={x} cx={x} cy="0" rx="2" ry="4" fill="#fff" opacity=".7" style={{ animationDelay: `${-i * 0.7}s` }} />)}
      </g>
    </svg>
  );
}
export const MoodShape = memo(function MoodShape({ value = 2, label, apiRef, className = '' }) {
  const [live, setLive] = useState(null);
  useImperativeHandle(apiRef, () => ({ set: (v) => setLive(Math.round(v)) }));
  return <div className={className} role="img" aria-label={label}><Heart k={Math.max(0, Math.min(4, live ?? Math.round(value)))} size={220} /></div>;
});
export const MiniShape = memo(function MiniShape({ k, size = 40 }) { return <Heart k={k} size={size} />; });
