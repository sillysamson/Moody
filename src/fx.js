import { useEffect, useLayoutEffect, useRef } from 'react';
import { flushSync } from 'react-dom';

export const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Shared-element View Transition. The element marked data-vt="key" morphs into the [data-hero] element
// of the incoming state (and back again). Root animations never fade out: they shrink or slide.
export function vt(dir, fn, key, reverse = false, name = 'hero') {
  const de = document.documentElement;
  if (!document.startViewTransition || reduced() || document.hidden) { fn(); return; }
  const marked = [];
  const mark = (el) => { if (el) { el.style.viewTransitionName = name; marked.push(el); } };
  const find = () => (key ? document.querySelector(`[data-vt="${key}"]`) : null);
  de.dataset.dir = dir;
  // Browse rows grow into the whole page (and shrink back), not only into its title.
  const card = key && key.startsWith('row-');
  const page = () => { if (!card) return; const p = [...document.querySelectorAll('.page')].pop(); if (p) { mark(p); const h = p.querySelector('[data-hero]'); if (h) { h.style.viewTransitionName = 'none'; marked.push(h); } } };
  if (!reverse) mark(find()); else page();
  const t = document.startViewTransition(() => {
    flushSync(fn);
    marked.forEach((e) => { e.style.viewTransitionName = ''; });
    if (reverse) mark(find()); else page();
  });
  t.finished.finally(() => { marked.forEach((e) => { e.style.viewTransitionName = ''; }); delete de.dataset.dir; });
}

// Rubber-band overscroll at the top and bottom of a scroller (first child is the moving layer)
export function useRubber(ref) {
  useEffect(() => {
    const sc = ref.current;
    if (!sc || reduced()) return;
    const inner = sc.firstChild;
    let pulled = false, lastY = 0, on = false, edge = 0, anchor = 0, locked = false, ch = 0, sh = 0, cur = 0, raf = 0, sp = null;
    // Writes are coalesced to one per frame on the compositor (translate3d) and the listeners are passive, so normal
    // scrolling is never held up by this. The pull is measured from the moment the finger crosses the end of the
    // content (not from touch start), which removes the jump you got when scrolling to the top and pulling on.
    const paint = () => { raf = 0; inner.style.transform = cur ? `translate3d(0, ${cur.toFixed(1)}px, 0)` : ''; };
    const set = (v) => { cur = v; if (!raf) raf = requestAnimationFrame(paint); };
    const rb = (v) => { if (v) document.documentElement.dataset.rb = '1'; else delete document.documentElement.dataset.rb; };
    // holding a control (button, input, switch, slider) grips the interface: the page is not pulled along
    const ts = (e) => {
      if (sp) { sp.stop(); sp = null; cur = 0; paint(); }
      lastY = e.touches[0].clientY; on = false; edge = 0;
      locked = !!e.target.closest('[data-lock], input, textarea, [role=slider], [role=switch], .gs, .msheet header');
      pulled = false;
      ch = sc.clientHeight; sh = sc.scrollHeight;
    };
    const tm = (e) => {
      if (locked) return;
      const y = e.touches[0].clientY, st = sc.scrollTop, dy = y - lastY;
      lastY = y;
      if (!on) {
        const atTop = st <= 0, atBot = st + ch >= sh - 1;
        if (atTop && dy > 0) edge = 1; else if (atBot && dy < 0) edge = -1; else return;
        on = true; anchor = y - dy; inner.style.willChange = 'transform'; rb(true);
      }
      const d = edge * (y - anchor);   // how far past the end the finger has pulled
      if (d <= 0) { on = false; set(0); inner.style.willChange = ''; rb(false); return; }
      if (d > 8) pulled = true;
      set(edge * ((d * 0.55 * ch) / (ch + 0.55 * d)));   // firmer the further you pull
    };
    const te = () => {
      if (!on && !cur) { inner.style.willChange = ''; rb(false); return; }
      on = false;
      sp = makeSpring(cur, (x) => { cur = x; paint(); }, { T: 0.38, z: 0.78, eps: 0.3 });
      sp.to(0, () => { cur = 0; paint(); inner.style.willChange = ''; rb(false); sp = null; });
    };
    const eat = (e) => { if (pulled) { e.stopPropagation(); e.preventDefault(); pulled = false; } };
    sc.addEventListener('click', eat, true);
    sc.addEventListener('touchstart', ts, { passive: true });
    sc.addEventListener('touchmove', tm, { passive: true });
    sc.addEventListener('touchend', te, { passive: true });
    sc.addEventListener('touchcancel', te, { passive: true });
    return () => { cancelAnimationFrame(raf); rb(false); if (sp) sp.stop(); sc.removeEventListener('click', eat, true); sc.removeEventListener('touchstart', ts); sc.removeEventListener('touchmove', tm); sc.removeEventListener('touchend', te); sc.removeEventListener('touchcancel', te); };
  }, []);
}

// Damped spring (Compose spring(0.5, 300)) driven by rAF
// Liquid spring: quick, one small recoil, then still. T (seconds) is the time the motion takes to settle;
// z is the damping (0.6-0.75 = a single gentle recoil; below 0.5 starts to wobble like jelly, so it is not used).
export function makeSpring(x0, apply, { k = 300, z = 0.72, eps = 0.05, T } = {}) {
  let x = x0, v = 0, t = x0, raf = 0, last = 0, done = null;
  if (reduced()) z = 1; // reduced motion: critically damped, no overshoot
  if (T) k = Math.pow(5 / (z * T), 2);
  let c = 2 * z * Math.sqrt(k);
  const step = (ts) => {
    const dt = Math.min(0.032, (ts - last) / 1000 || 0.016);
    last = ts;
    const n = Math.ceil(dt / 0.004), h = dt / n;
    for (let i = 0; i < n; i++) { v += (-k * (x - t) - c * v) * h; x += v * h; }
    apply(x, v);
    if (Math.abs(x - t) < eps && Math.abs(v) < eps * 10) { x = t; v = 0; apply(x, 0); raf = 0; const d = done; done = null; if (d) d(); return; }
    raf = requestAnimationFrame(step);
  };
  return {
    to(n, cb) { t = n; done = cb || null; if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); } },
    snap(n) { x = t = n; v = 0; done = null; apply(x, 0); },
    // re-time a running spring (e.g. a slower open, a quicker dismissal)
    tune({ T: nt, z: nz }) { if (nz) z = reduced() ? 1 : nz; if (nt) k = Math.pow(5 / (z * nt), 2); c = 2 * z * Math.sqrt(k); },
    stop() { cancelAnimationFrame(raf); raf = 0; },
  };
}

// Collapse + blur an element out, then run done (used when an item is deleted or removed).
export function exitAnim(el, done) {
  if (!el || reduced() || !el.animate) { done(); return; }
  const h = el.offsetHeight;
  el.style.overflow = 'hidden';
  el.style.pointerEvents = 'none';
  const a = el.animate(
    [{ height: h + 'px', opacity: 1, transform: 'scale(1)' }, { height: '0px', opacity: 0, transform: 'scale(0.96)', paddingTop: '0px', paddingBottom: '0px', marginTop: '0px', marginBottom: '0px', borderWidth: '0px' }],
    { duration: 300, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'forwards' });
  a.finished.then(done, done);
}

// FLIP: children of ref with data-flip glide to their new position when the list changes (reorder, insert, remove).
export function useFlip(ref) {
  const prev = useRef(new Map());
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const o = root.getBoundingClientRect(), next = new Map();
    root.querySelectorAll(':scope > [data-flip]').forEach((el) => {
      const r = el.getBoundingClientRect(), k = el.dataset.flip, p = prev.current.get(k);
      const pos = { x: r.left - o.left, y: r.top - o.top };
      next.set(k, pos);
      if (p && !reduced() && el.animate) {
        const dx = p.x - pos.x, dy = p.y - pos.y;
        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }], { duration: 440, easing: 'cubic-bezier(0.2, 0.9, 0.25, 1.08)' });
      }
    });
    prev.current = next;
  });
}
