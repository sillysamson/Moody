import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type HTMLAttributes, type MouseEvent, type MutableRefObject, type PointerEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { makeSpring, reduced } from './fx';
import { Glass } from './glass';
import { haptic } from './haptics';
import Icon from './Icon';
import POP from './popover.json';

// Liquid glass toggle: a white thumb at rest; while held or dragged it becomes a lens that outsizes the track.
const SW_MAX = 18;
function GSwitch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  const ref = useRef<HTMLButtonElement>(null), tw = useRef<HTMLSpanElement>(null), st = useRef<{ x0: number; moved: boolean; base: number; tx: number; val: boolean } | null>(null);
  const [press, setPress] = useState(false);
  const rtl = () => document.documentElement.dir === 'rtl';
  const down = (e: PointerEvent) => {
    st.current = { x0: e.clientX, moved: false, base: on ? SW_MAX : 0, tx: on ? SW_MAX : 0, val: on };
    ref.current!.setPointerCapture(e.pointerId);
    setPress(true);
  };
  const move = (e: PointerEvent) => {
    const d = st.current;
    if (!d) return;
    const dxp = (e.clientX - d.x0) * (rtl() ? -1 : 1);
    if (Math.abs(dxp) > 4) d.moved = true;
    if (!d.moved) return;
    d.tx = Math.max(0, Math.min(SW_MAX, d.base + dxp));
    tw.current!.classList.add('drag');
    tw.current!.style.setProperty('--tx', d.tx + 'px');
    const v = d.tx > SW_MAX / 2;
    if (v !== d.val) { d.val = v; haptic('select'); }
  };
  const up = (e: PointerEvent) => {
    const d = st.current;
    st.current = null;
    setPress(false);
    tw.current!.classList.remove('drag');
    tw.current!.style.removeProperty('--tx');
    if (!d || e.type === 'pointercancel') return;
    const v = d.moved ? d.tx > SW_MAX / 2 : !on;
    if (v !== on) { onChange(v); haptic('toggle', v); }
  };
  return (
    <button ref={ref} role="switch" aria-checked={on} aria-label={label} className={'sw' + (on ? ' on' : '') + (press ? ' press' : '')} data-h="none"
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      onClick={(e) => { if (e.detail === 0) { onChange(!on); haptic('toggle', !on); } }}>
      <span className="tw" ref={tw} style={{ '--rest': (on ? SW_MAX : 0) + 'px' } as CSSProperties}>
        <span className="white"><Icon n="check" size={16} /></span>
        {press && <Glass className="lenst" level="interactive" ab magnetic={false} noblur />}
      </span>
    </button>
  );
}
function GSlider({ value, max, onChange, label, text }: { value: number; max: number; onChange: (v: number) => void; label: string; text?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const set = (e: PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    let f = (e.clientX - r.left) / r.width;
    if (document.documentElement.dir === 'rtl') f = 1 - f;
    const v = Math.round(Math.max(0, Math.min(1, f)) * max);
    if (v !== value) onChange(v);
  };
  return (
    <div ref={ref} className="gs" data-lock="" role="slider" tabIndex={0} aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} aria-valuetext={text}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); set(e); }}
      onPointerMove={(e) => { if (e.buttons) set(e); }}
      onKeyDown={(e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowUp') onChange(Math.min(max, value + 1)); if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') onChange(Math.max(0, value - 1)); }}>
      <div className="gf" style={{ width: `calc(23px + (100% - 46px) * ${value / max})` }} />
      <Glass className="gth" level="thin" style={{ insetInlineStart: `calc((100% - 46px) * ${value / max})` }} />
    </div>
  );
}
// Pop and return (popover.json): the surface scales out of what opened it (the plus button, a calendar day) on a spring
// with one recoil, fades in, its content follows; dismissal runs back toward the origin with a recoil of its own. Everything
// derives from one spring value, so it is interruptible: close it mid-open and it simply turns around. The glass stays on.
const PS = POP.popover;
type CloseRef = MutableRefObject<(() => void) | null | undefined>;
type PopArgs = { ref: RefObject<HTMLElement>; bodyRef: RefObject<HTMLElement>; anchor?: { cx: number; cy: number } | null; closeRef: CloseRef; onClose: () => void };
function usePop({ ref, bodyRef, anchor, closeRef, onClose }: PopArgs) {
  useLayoutEffect(() => {
    const el = ref.current!, bd = bodyRef.current!, P = PS.presentation, D = PS.dismissal;
    const clamp = (x: number) => Math.max(0, Math.min(1, x));
    el.style.transformOrigin = anchor ? `${anchor.cx - el.offsetLeft}px ${anchor.cy - el.offsetTop}px` : '50% 100%';
    const apply = (x: number) => {
      const p = x / 100;
      el.style.transform = `scale(${Math.max(0.12, PS.scale.from + (PS.scale.to - PS.scale.from) * p).toFixed(4)})`;
      el.style.opacity = String(clamp(p / (PS.opacity.duration / P.duration)));
      bd.style.opacity = String(clamp((p - PS.content.delay / P.duration) / (PS.content.duration / P.duration)));
    };
    if (reduced()) { apply(100); closeRef.current = () => onClose(); return; }
    const sp = makeSpring(0, apply, { T: P.duration / 1000, z: P.dampingRatio, eps: 0.3 });
    apply(0); sp.to(100);
    let closing = false;
    closeRef.current = () => {
      if (closing) return;
      closing = true;
      sp.tune({ T: D.duration / 1000, z: D.dampingRatio });
      sp.to(0, onClose);
    };
    return () => sp.stop();
  }, []);
}
type PopoverProps = HTMLAttributes<HTMLElement> & { closeRef: CloseRef; onClose: () => void; pageId: string; children?: ReactNode };
function Popover({ closeRef, onClose, pageId, children, ...hold }: PopoverProps) {
  const ref = useRef<HTMLElement>(null), body = useRef<HTMLDivElement>(null);
  const rtl = document.documentElement.dir === 'rtl';
  const btn = useMemo(() => {
    const e = document.querySelector<HTMLElement>('[data-vt="plus"]');
    if (!e) return null;
    const r = e.getBoundingClientRect(), w = e.offsetWidth, h = e.offsetHeight, cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    return { width: w, height: h, top: cy - h / 2, left: cx - w / 2, right: cx + w / 2, cx, cy };
  }, []);
  const pos: CSSProperties = btn ? { top: btn.top, insetInlineEnd: rtl ? btn.left : document.documentElement.clientWidth - btn.right } : { top: 60, insetInlineEnd: 20 };
  pos.maxHeight = `calc(100dvh - ${Math.round(Number(pos.top))}px - 14px - env(safe-area-inset-bottom))`;
  usePop({ ref, bodyRef: body, anchor: btn, closeRef, onClose });
  return createPortal(
    <div className="scrim clear" onClick={() => closeRef.current && closeRef.current()}>
      <Glass innerRef={ref} className="popover" r={75} level="thick" ab live magnetic={false} style={pos} onClick={(e: MouseEvent) => e.stopPropagation()} {...hold}>
        <div className="pbody" ref={body}><PopPages id={pageId}>{children}</PopPages></div>
      </Glass>
    </div>, document.body);
}
// Drill-down pages inside the popover: the old page slides away, the new one slides in, and the popover resizes on a
// spring while keeping its radius (the glass rebuilds live, so it never switches off).
function PopPages({ id, children }: { id: string; children?: ReactNode }) {
  const dir = 1;
  const wrap = useRef<HTMLDivElement>(null), cur = useRef<HTMLDivElement>(null), prev = useRef({ id, node: children, h: 0 }), timer = useRef<ReturnType<typeof setTimeout>>(), sp = useRef<ReturnType<typeof makeSpring> | null>(null);
  const [out, setOut] = useState<{ id: string; node: ReactNode } | null>(null);
  useLayoutEffect(() => {
    const H2 = cur.current!.offsetHeight;
    if (prev.current.id !== id && prev.current.h) {
      const H1 = prev.current.h;
      setOut({ id: prev.current.id, node: prev.current.node });
      clearTimeout(timer.current); timer.current = setTimeout(() => setOut(null), 280);
      if (!reduced()) {
        const w = wrap.current!;
        w.style.height = H1 + 'px'; w.style.overflow = 'hidden';
        if (sp.current) sp.current.stop();
        sp.current = makeSpring(H1, (x: number) => { w.style.height = x.toFixed(1) + 'px'; }, { T: 0.38, z: 0.85, eps: 0.3 });
        sp.current.to(H2, () => { w.style.height = ''; w.style.overflow = ''; });
      }
    }
    prev.current = { id, node: children, h: H2 };
  });
  useEffect(() => () => { clearTimeout(timer.current); if (sp.current) sp.current.stop(); }, []);
  return (
    <div className="ppwrap" ref={wrap} style={{ '--pdir': dir } as CSSProperties}>
      {out && <div className="pp pp-out" aria-hidden="true" key={'o' + out.id}>{out.node}</div>}
      <div className={'pp' + (out ? ' pp-in' : '')} ref={cur} key={id}>{children}</div>
    </div>
  );
}
// `inert` as a DOM property (a JSX attribute behaves differently in React 18 and 19).
function Inert({ on, children, ...p }: HTMLAttributes<HTMLDivElement> & { on: boolean }) {
  const r = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { r.current!.inert = !!on; }, [on]);
  return <div ref={r} {...p}>{children}</div>;
}

export { SW_MAX, GSwitch, GSlider, PS, usePop, Popover, PopPages, Inert };
