// Deterministic statistics and rules; findings are fixed templates.
import T from './thresholds.json';
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const ranks = (a) => { const s = [...a].sort((x, y) => x - y); return a.map((v) => (s.indexOf(v) + s.lastIndexOf(v)) / 2); };
function pearson(a, b) {
  const ma = mean(a), mb = mean(b);
  let n = 0, x = 0, y = 0;
  a.forEach((v, i) => { n += (v - ma) * (b[i] - mb); x += (v - ma) ** 2; y += (b[i] - mb) ** 2; });
  return x && y ? n / Math.sqrt(x * y) : 0;
}
onmessage = ({ data: { days, steps } }) => { // days: [dayKey, mood 1..5], oldest first
  const out = [], m = days.map((d) => d[1]);
  if (m.length >= T.trendWindow * 2) {
    const diff = mean(m.slice(-T.trendWindow)) - mean(m.slice(-T.trendWindow * 2, -T.trendWindow));
    if (Math.abs(diff) >= T.minEffect) out.push(`Your last ${T.trendWindow} check-in days average ${Math.abs(diff).toFixed(1)} points ${diff > 0 ? 'higher' : 'lower'} than the ${T.trendWindow} before.`);
  }
  const pairs = days.filter(([d]) => steps[d] > 0);
  if (pairs.length >= T.minPairs) {
    const r = pearson(ranks(pairs.map(([d]) => steps[d])), ranks(pairs.map((p) => p[1])));
    if (Math.abs(r) >= T.minCorrelation) out.push(`Across ${pairs.length} days, more steps went with ${r > 0 ? 'higher' : 'lower'} mood. This does not show cause.`);
  }
  let good = 0;
  while (good < m.length && m[m.length - 1 - good] >= T.goodMood) good++;
  if (good >= T.positiveStreak) out.push(`Your last ${good} check-in days were on the pleasant side.`);
  postMessage(out.slice(0, T.maxFindings));
};
