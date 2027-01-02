export const config = { bezel: 18, depth: 28, blur: 2, saturate: 1.5 };
export const refracts = !!navigator.userAgentData?.brands?.some(b => b.brand === 'Chromium');
let uid = 0, defs;
const maps = new Map();

function map(w, h, r, bezel) {
  const key = [w, h, r, bezel].join();
  if (maps.has(key)) return maps.get(key);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x2 = c.getContext('2d'), img = x2.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const px = x + .5 - w / 2, py = y + .5 - h / 2;
    const qx = Math.abs(px) - w / 2 + r, qy = Math.abs(py) - h / 2 + r;
    const out = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
    const d = r - out - Math.min(Math.max(qx, qy), 0);
    let nx = 0, ny = 0;
    if (out > 0) { nx = Math.max(qx, 0) / out; ny = Math.max(qy, 0) / out; }
    else if (qx > qy) nx = 1; else ny = 1;
    const m = Math.max(0, 1 - Math.max(d, 0) / bezel) ** 2, i = (y * w + x) * 4;
    img.data[i] = 128 - 127 * m * nx * Math.sign(px);
    img.data[i + 1] = 128 - 127 * m * ny * Math.sign(py);
    img.data[i + 2] = 128; img.data[i + 3] = 255;
  }
  x2.putImageData(img, 0, 0);
  const url = c.toDataURL();
  if (maps.size > 40) maps.delete(maps.keys().next().value);
  maps.set(key, url);
  return url;
}

/** Give any element the glass material. Returns a cleanup function. */
export function glass(el) {
  el.classList.add('og');
  if (!refracts) return () => {};
  if (!defs) {
    defs = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    defs.style.cssText = 'position:absolute;width:0;height:0';
    document.body.append(defs);
  }
  const id = 'og' + ++uid;
  const f = document.createElementNS(defs.namespaceURI, 'filter');
  f.id = id;
  f.setAttribute('color-interpolation-filters', 'sRGB');
  defs.append(f);
  const ro = new ResizeObserver(() => {
    const w = el.offsetWidth, h = el.offsetHeight;
    if (!w || !h) return;
    const num = (name, d) => +(el.getAttribute(name) ?? d);
    const r = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, w / 2, h / 2);
    const bezel = Math.min(num('bezel', config.bezel), h / 2, w / 2);
    f.innerHTML = `<feImage href="${map(w, h, r, bezel)}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="m"/>
<feGaussianBlur in="SourceGraphic" stdDeviation="${num('blur', config.blur)}" result="b"/>
<feDisplacementMap in="b" in2="m" scale="${num('depth', config.depth) * 2}" xChannelSelector="R" yChannelSelector="G"/>
<feColorMatrix type="saturate" values="${config.saturate}"/>`;
    el.style.setProperty('--og-f', `url(#${id})`);
  });
  ro.observe(el, { box: 'border-box' });
  return () => { ro.disconnect(); f.remove(); };
}

class Surface extends HTMLElement {
  connectedCallback() {
    this._off = glass(this);
    if (!this._ready) { this._ready = true; this.setup?.(); }
  }
  disconnectedCallback() { this._off?.(); }
}
class Button extends Surface {
  setup() {
    this.setAttribute('role', 'button'); this.tabIndex = 0;
    this.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.click(); } });
  }
}
class Switch extends Button {
  setup() {
    super.setup();
    this.setAttribute('role', 'switch');
    if (!this.hasAttribute('aria-checked')) this.setAttribute('aria-checked', 'false');
    this.addEventListener('click', () => {
      this.setAttribute('aria-checked', String(!this.checked));
      this.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }
  get checked() { return this.getAttribute('aria-checked') === 'true'; }
}
class Toolbar extends Surface { setup() { this.setAttribute('role', 'toolbar'); } }
class Nav extends Surface {
  setup() {
    this.setAttribute('role', 'navigation');
    const init = () => {
      const items = [...this.querySelectorAll(':scope>button')];
      const lens = document.createElement('span');
      lens.className = 'og-lens'; lens.setAttribute('aria-hidden', 'true');
      this.append(lens); glass(lens);
      let current = items.find(b => b.hasAttribute('aria-current')) ?? items[0];
      const move = () => { if (current) { lens.style.width = current.offsetWidth + 'px'; lens.style.translate = current.offsetLeft + 'px'; } };
      items.forEach(b => b.addEventListener('click', () => {
        current.removeAttribute('aria-current'); current = b; b.setAttribute('aria-current', 'page'); move();
        this.dispatchEvent(new CustomEvent('select', { detail: items.indexOf(b) }));
      }));
      current?.setAttribute('aria-current', 'page');
      new ResizeObserver(move).observe(this);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
    else queueMicrotask(init);
  }
}
class Popover extends Surface {
  setup() {
    this.popover = 'auto';
    this.addEventListener('toggle', e => {
      const a = e.newState === 'open' && document.querySelector(`[popovertarget="${this.id}"]`);
      if (!a) return;
      const r = a.getBoundingClientRect();
      this.style.left = Math.max(8, Math.min(r.left, innerWidth - this.offsetWidth - 8)) + 'px';
      this.style.top = (r.bottom + this.offsetHeight + 8 > innerHeight ? Math.max(8, r.top - this.offsetHeight - 8) : r.bottom + 8) + 'px';
    });
  }
}
class Sheet extends Surface {
  setup() {
    this.popover = 'auto';
    const grab = document.createElement('button');
    grab.className = 'og-grab'; grab.type = 'button'; grab.setAttribute('aria-label', 'Resize sheet');
    this.prepend(grab);
    let start = null, dragged = false;
    grab.addEventListener('pointerdown', e => { start = e.clientY; dragged = false; grab.setPointerCapture(e.pointerId); });
    grab.addEventListener('pointerup', e => {
      const dy = e.clientY - start;
      dragged = Math.abs(dy) > 40;
      if (!dragged) return;
      if (dy < 0) this.setAttribute('expanded', '');
      else if (this.hasAttribute('expanded')) this.removeAttribute('expanded');
      else this.hidePopover();
    });
    grab.addEventListener('click', () => { if (!dragged) this.toggleAttribute('expanded'); dragged = false; });
  }
}
export function register() {
  const css = document.createElement('style'); css.textContent = __CSS__; document.head.prepend(css);
  for (const [n, C] of Object.entries({ surface: Surface, button: Button, switch: Switch, toolbar: Toolbar, nav: Nav, popover: Popover, sheet: Sheet }))
    if (!customElements.get('glass-' + n)) customElements.define('glass-' + n, C);
}
