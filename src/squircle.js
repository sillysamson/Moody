// Cards, inputs and toasts get the same true squircle outline as the glass surfaces.
// One ResizeObserver; elements are picked up when they enter the DOM.
import { setSquircle } from './glass';

const SEL = '.hcard, .compose, .card.act, .dopill, .unlock, .dock .dockbar, .card:not(.act), .toast, .slot, .mchip, .gsign, .btn, .chip, .day:not(.today):not(.open), .gf, .wday, .act .alead, .segin .sel, .mdots button, .seg button, .tabs .tint, .meter, .bars span, .msheet, .mmodal, .gs, .sw, .sw .white, .dialband, .mpick button';
const ro = new ResizeObserver((es) => es.forEach((e) => apply(e.target)));
function apply(el) {
  const w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight);
  if (w < 4 || h < 4) return;
  const k = w + 'x' + h;
  if (el.__sq === k) return;
  el.__sq = k;
  const R = el.matches('.hcard, .compose') ? 26 : el.matches('.dopill') ? 22 : el.matches('.unlock, .dock .dockbar') ? Infinity : undefined;
    setSquircle(el, w, h, el.matches('.card, .toast, .hcard, .compose, .dopill, .dock .dockbar'), R);   // cards and toasts also get the glass rim
}
function watch(el) { if (!el.__w) { el.__w = 1; ro.observe(el); } }
function scan(n) {
  if (n.nodeType !== 1) return;
  if (n.matches(SEL)) watch(n);
  n.querySelectorAll(SEL).forEach(watch);
}
export function initSquircle() {
  new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach(scan))).observe(document.body, { childList: true, subtree: true });
  scan(document.body);
}
