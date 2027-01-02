// Records, milestones and mood comparison. No ranks; a quiet day removes nothing.
export default function WalkStats({ steps, moods, goal, level, dayKey, loc }) {
  const today = steps[dayKey()] || 0, all = Object.entries(steps), best = all.sort((a, b) => b[1] - a[1])[0];
  let run = 0;
  const d = new Date();
  if (today < 1000) d.setDate(d.getDate() - 1); // today is still in progress
  for (; (steps[dayKey(d)] || 0) >= 1000; d.setDate(d.getDate() - 1)) run++;
  const total = all.reduce((n, x) => n + x[1], 0), km = (n) => (n * 0.000762).toFixed(1) + ' km';
  const next = [10000, 50000, 100000, 250000, 500000, 1000000, 2500000, 5000000].find((m) => m > total);
  const side = (active) => {
    const l = moods.filter((m) => { const n = steps[dayKey(new Date(m.at))]; return n !== undefined && n >= goal === active; });
    return l.length < 5 ? null : (l.reduce((n, m) => n + level(m) + 1, 0) / l.length).toFixed(1);
  };
  const hi = side(true), lo = side(false);
  return (
    <section className="hcard sum">
      <p>Today ≈ {km(today)}. All recorded: {km(total)}.</p>
      <p>Walking days in a row: {run}. Walking days in total: {all.filter((x) => x[1] >= 1000).length}.</p>
      {best && <p>Personal record: {best[1].toLocaleString(loc)} steps.</p>}
      {next && <p>Next milestone: {next.toLocaleString(loc)} steps, {(next - total).toLocaleString(loc)} to go.</p>}
      <p>{hi && lo ? `Average mood out of 5: ${hi} on days at your goal, ${lo} on other days. This does not show cause.` : 'Mood comparison needs five check-ins on each kind of day.'}</p>
    </section>
  );
}
