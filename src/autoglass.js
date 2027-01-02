// refraction for surfaces as they appear; released when they leave
import { glass } from './liquid/opus';
const SEL = '.hcard, .compose, .glass.btn, .glass.gbtn, .dopill, .sw .white, .dock .dockbar', live = new Map();
export function autoGlass() {
  if (document.documentElement.hasAttribute('data-lite')) return () => {};
  let queued = 0;
  const scan = () => {
    queued = 0;
    for (const [el, off] of live) if (!el.isConnected) { off(); live.delete(el); }
    for (const el of document.querySelectorAll(SEL)) if (!live.has(el)) live.set(el, glass(el));
  };
  const mo = new MutationObserver(() => { queued ||= requestAnimationFrame(scan); });
  mo.observe(document.body, { childList: true, subtree: true });
  scan();
  return () => { mo.disconnect(); cancelAnimationFrame(queued); for (const off of live.values()) off(); live.clear(); };
}
