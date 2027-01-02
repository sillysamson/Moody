import { useEffect, useState } from 'react';

export default function Insights({ moods, steps, level, dayKey }) {
  const [list, setList] = useState([]);
  useEffect(() => {
    const by = {};
    for (const m of moods) (by[dayKey(new Date(m.at))] ||= []).push(level(m) + 1);
    const days = Object.entries(by).sort(([a], [b]) => new Date(a) - new Date(b)).map(([d, v]) => [d, v.reduce((x, y) => x + y) / v.length]);
    const w = new Worker(new URL('./engine.worker.js', import.meta.url), { type: 'module' });
    w.onmessage = (e) => setList(e.data);
    w.postMessage({ days, steps });
    return () => w.terminate();
  }, [moods, steps]);
  return <section className="hcard sum"><h3 className="sec">Patterns</h3>{list.length ? list.map((t) => <p key={t}>{t}</p>) : <p className="muted">Not enough records for a pattern yet.</p>}</section>;
}
