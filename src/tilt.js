// Ambient edge light driven by the phone's orientation (Android fuses the gyroscope into these events).
// Tilting the phone up (towards upright) brightens the top and bottom edges of surfaces; flat, they stay faint.
// Writes --lt / --lb (top and bottom strength) and --lx (where along the edge the light sits). No sensor: CSS defaults.
export function startTiltLight() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
  let cur = [0.22, 0.1, 50], goal = [...cur], shown = [...cur], raf = 0;
  const step = () => {
    raf = 0;
    cur = cur.map((v, i) => v + (goal[i] - v) * 0.14);   // smoothing: hand tremor never reaches the screen
    if (Math.abs(cur[0] - shown[0]) > 0.02 || Math.abs(cur[1] - shown[1]) > 0.02 || Math.abs(cur[2] - shown[2]) > 3) {
      shown = [...cur];
      const s = document.documentElement.style;
      s.setProperty('--lt', cur[0].toFixed(3));
      s.setProperty('--lb', cur[1].toFixed(3));
      s.setProperty('--lx', cur[2].toFixed(1) + '%');
    }
    if (cur.some((v, i) => Math.abs(goal[i] - v) > (i === 2 ? 2 : 0.015))) raf = requestAnimationFrame(step);
  };
  const tilt = (e) => {
    if (e.beta == null || e.gamma == null || document.hidden) return;
    const up = Math.max(0, Math.min(1, (e.beta - 10) / 60));
    goal = [0.08 + 0.47 * up, 0.04 + 0.34 * up, 50 + Math.max(-1, Math.min(1, e.gamma / 45)) * 40];
    if (!raf) raf = requestAnimationFrame(step);
  };
  addEventListener('deviceorientation', tilt);
  return () => { removeEventListener('deviceorientation', tilt); cancelAnimationFrame(raf); };
}
