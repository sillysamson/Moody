// Cards, inputs and toasts get the same true squircle outline as the glass surfaces.
// One ResizeObserver; elements are picked up when they enter the DOM.
import { setSquircle } from './glass';

const SEL = '.card, input:not([type=file]), textarea, .toast, .slot, .mchip, .gsign, .mnote, .btn, .chip, .day:not(.today):not(.open), .gf, .wday, .act .alead, .segin .sel, .mdots button, .seg button, .tabs .tint';
const ro = new ResizeObserver((es) => es.forEach((e) => apply(e.target)));
function apply(el) {
  const w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight);
  if (w < 4 || h < 4) return;
  const k = w + 'x' + h;
  if (el.__sq === k) return;
  el.__sq = k;
  setSquircle(el, w, h, false);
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
