// Ambient edge light from the phone's tilt. Tilting towards upright brightens the top and bottom edges a little.
// Writes --lt / --lb (strengths, deliberately low) and --lx (position along the edge). Uses the orientation events and
// falls back to the gravity reading if a phone or WebView sends none. No sensor or reduced motion: CSS defaults.
export function startTiltLight() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
  let cur = [0.12, 0.07, 50], goal = [...cur], shown = [...cur], raf = 0, oriented = false;
  const step = () => {
    raf = 0;
    cur = cur.map((v, i) => v + (goal[i] - v) * 0.12);
    if (Math.abs(cur[0] - shown[0]) > 0.008 || Math.abs(cur[1] - shown[1]) > 0.008 || Math.abs(cur[2] - shown[2]) > 2) {
      shown = [...cur];
      const s = document.documentElement.style;
      s.setProperty('--lt', cur[0].toFixed(3));
      s.setProperty('--lb', cur[1].toFixed(3));
      s.setProperty('--lx', cur[2].toFixed(1) + '%');
    }
    if (cur.some((v, i) => Math.abs(goal[i] - v) > (i === 2 ? 1.5 : 0.006))) raf = requestAnimationFrame(step);
  };
  const aim = (beta, gamma) => {
    if (document.hidden) return;
    const up = Math.max(0, Math.min(1, (beta - 5) / 65));
    goal = [0.06 + 0.24 * up, 0.03 + 0.15 * up, 50 + Math.max(-1, Math.min(1, gamma / 40)) * 40];
    if (!raf) raf = requestAnimationFrame(step);
  };
  const orient = (e) => { if (e.beta != null && e.gamma != null) { oriented = true; aim(e.beta, e.gamma); } };
  const motion = (e) => {
    const g = e.accelerationIncludingGravity;
    if (oriented || !g || g.y == null) return;
    aim((Math.atan2(g.y, g.z) * 180) / Math.PI, (-Math.atan2(g.x, g.z) * 180) / Math.PI);
  };
  addEventListener('deviceorientation', orient);
  addEventListener('devicemotion', motion);
  return () => { removeEventListener('deviceorientation', orient); removeEventListener('devicemotion', motion); cancelAnimationFrame(raf); };
}
