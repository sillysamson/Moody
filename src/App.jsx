import { Fragment, createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { clearDrafts, dayKey, empty, getDraft, inPeriod, setDraft, uid, useStore } from './store';
import { STEPS_AVAILABLE } from './steps';
import { haptic, setHapticPrefs } from './haptics';
import { Back, syncReminders } from './native';
import { LANGS, localeOf, makeT } from './i18n';
import { exitAnim, makeSpring, reduced, useFlip, useRubber } from './fx';
import POP from './popover.json';
import { STAMP } from './version';
import { Glass, fxDefault, pull, setBlur, setFx, setSquircle, unpull } from './glass';
import { LABEL, MiniShape, MoodShape, VOF, moodK } from './MoodShape';
import { googleAvailable, googleSignIn, googleSignOut, loadAccount, saveAccount } from './account';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import Icon from './Icon';

const Ctx = createContext({ t: (k) => k, loc: 'en' });
const useL = () => useContext(Ctx);
const when = (at, loc) => new Date(at).toLocaleString(loc);

/* ---------- shared bits ---------- */
function Page({ title, back, right, cls = '', foot, children }) {
  const { t } = useL();
  const ref = useRef(), bodyRef = useRef();
  useRubber(ref);
  useFlip(bodyRef);
  return (
    <div className={'screen ' + cls}>
      <div className="page" ref={ref}>
        <div className="inner">
          <header>
            <div className="bar">
              {back ? <GCircle icon="back" label={t('back')} className="flip" onClick={back} /> : <span />}
              {right}
            </div>
            <h1 data-hero={back ? '' : undefined}>{title}</h1>
          </header>
          <div className="body" ref={bodyRef}>{children}</div>
        </div>
      </div>
      {foot && <div className="foot">{foot}</div>}
    </div>
  );
}
const Row = ({ title, sub, icon, left, right, onClick, onDel, clamp, vtKey, cls, pick, parent, plain, flip }) => {
  const { t } = useL();
  const ref = useRef();
  return (
  <div className={'row' + (cls ? ' ' + cls : '')} data-pick={pick} data-parent={parent} data-flip={flip} ref={ref}>
    {icon ? <span className="lead"><Icon n={icon} /></span> : left}
    <button className="main" onClick={onClick} disabled={!onClick} data-vt={vtKey}>
      <span className={clamp ? 'clamp' : ''}>{title}</span>
      {sub && <small>{sub}</small>}
    </button>
    {onDel ? <button className="x" aria-label={t('a_del')} data-h="warning" onClick={() => exitAnim(ref.current, onDel)}><Icon n="x" /></button> : right ? <span className="chev">{right}</span> : onClick && !plain && <span className="chev flip"><Icon n="next" /></span>}
  </div>
  );
};
const Check = ({ on, label, onClick }) => (
  <button role="checkbox" aria-checked={on} aria-label={label} className={'check' + (on ? ' on' : '')} onClick={onClick}>{on && <Icon n="check" size={18} />}</button>
);
const Empty = ({ t }) => <p className="muted">{t}</p>;
// Crossfade with blur: the old label blurs out while the new one blurs in.
function Swap({ id, children }) {
  const prev = useRef({ id, node: children });
  const [out, setOut] = useState(null);
  const timer = useRef(0);
  const changed = prev.current.id !== id;
  useEffect(() => {
    if (prev.current.id !== id) {
      setOut({ id: prev.current.id, node: prev.current.node });
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setOut(null), 320);
    }
    prev.current = { id, node: children };
  });
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <span className="xf">
      {out && <span className="swo" aria-hidden="true" key={'o' + out.id}>{out.node}</span>}
      <span className={'swi' + (changed || out ? ' in' : '')} key={id}>{children}</span>
    </span>
  );
}
const GBtn = ({ children, ...p }) => <Glass as="button" className="btn" a={24} ab magnetic {...p}>{typeof children === 'string' ? <Swap id={children}>{children}</Swap> : children}</Glass>;
const GCircle = ({ icon, label, small, className = '', ...p }) => (
  <Glass as="button" className={'gbtn round' + (small ? ' sm' : '') + ' ' + className} level="thin" magnetic aria-label={label} {...p}><Icon n={icon} /></Glass>
);
// Text pill: when the label changes the text blurs across and the pill grows or shrinks to fit.
function GPill({ children, small, className = '', ...p }) {
  const text = Array.isArray(children) ? children.join('') : String(children);
  const m = useRef();
  const [w, setW] = useState(null);
  useLayoutEffect(() => { setW(m.current.offsetWidth); }, [text]);
  return (
    <Glass as="button" className={'gbtn pillb' + (small ? ' sm' : '') + ' ' + className} level="thin" magnetic {...p}>
      <span className="swm" ref={m} aria-hidden="true">{text}</span>
      <span className="swx" style={w == null ? undefined : { width: w }}><Swap id={text}>{text}</Swap></span>
    </Glass>
  );
}
// Segmented control: one selection pill slides between the options.
function Seg({ opts, value, onChange }) {
  const ref = useRef();
  const [pos, setPos] = useState(null);
  const sig = opts.map((o) => o[1]).join('|');
  const measure = () => { const b = ref.current && ref.current.querySelector('[aria-pressed="true"]'); if (b) setPos({ x: b.offsetLeft, w: b.offsetWidth }); };
  useLayoutEffect(measure, [value, sig]);
  useEffect(() => {
    document.fonts && document.fonts.ready.then(measure);
    const ro = new ResizeObserver(measure); // the options can change width (a card resized, a language switched)
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return (
    <Glass className="seg" level="thin">
      <span className="segin" ref={ref}>
        {pos && <i className="sel" style={{ transform: `translateX(${pos.x}px)`, width: pos.w }} />}
        {opts.map(([v, l]) => <button key={v} aria-pressed={value === v} onClick={() => onChange(v)}>{l}</button>)}
      </span>
    </Glass>
  );
}

// Liquid glass toggle: a white thumb at rest; while held or dragged it becomes a lens that outsizes the track.
const SW_MAX = 18;
function GSwitch({ on, onChange, label }) {
  const ref = useRef(), tw = useRef(), st = useRef(null);
  const [press, setPress] = useState(false);
  const rtl = () => document.documentElement.dir === 'rtl';
  const down = (e) => {
    st.current = { x0: e.clientX, moved: false, base: on ? SW_MAX : 0, tx: on ? SW_MAX : 0, val: on };
    ref.current.setPointerCapture(e.pointerId);
    setPress(true);
  };
  const move = (e) => {
    const d = st.current;
    if (!d) return;
    const dxp = (e.clientX - d.x0) * (rtl() ? -1 : 1);
    if (Math.abs(dxp) > 4) d.moved = true;
    if (!d.moved) return;
    d.tx = Math.max(0, Math.min(SW_MAX, d.base + dxp));
    tw.current.classList.add('drag');
    tw.current.style.setProperty('--tx', d.tx + 'px');
    const v = d.tx > SW_MAX / 2;
    if (v !== d.val) { d.val = v; haptic('select'); }
  };
  const up = (e) => {
    const d = st.current;
    st.current = null;
    setPress(false);
    tw.current.classList.remove('drag');
    tw.current.style.removeProperty('--tx');
    if (!d || e.type === 'pointercancel') return;
    const v = d.moved ? d.tx > SW_MAX / 2 : !on;
    if (v !== on) { onChange(v); haptic('toggle', v); }
  };
  return (
    <button ref={ref} role="switch" aria-checked={on} aria-label={label} className={'sw' + (on ? ' on' : '') + (press ? ' press' : '')} data-h="none"
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      onClick={(e) => { if (e.detail === 0) { onChange(!on); haptic('toggle', !on); } }}>
      <span className="tw" ref={tw} style={{ '--rest': (on ? SW_MAX : 0) + 'px' }}>
        <span className="white"><Icon n="check" size={16} /></span>
        {press && <Glass className="lenst" level="interactive" ab magnetic={false} noblur />}
      </span>
    </button>
  );
}
function GSlider({ value, max, onChange, label, text }) {
  const ref = useRef();
  const set = (e) => {
    const r = ref.current.getBoundingClientRect();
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
function usePop({ ref, bodyRef, anchor, closeRef, onClose, iconRef, rimRef }) {
  useLayoutEffect(() => {
    const el = ref.current, bd = bodyRef.current, P = PS.presentation, D = PS.dismissal;
    const clamp = (x) => Math.max(0, Math.min(1, x));
    // With iconRef the surface IS the button: the menu is laid out at full size once and only its clip grows from the
    // button's circle into the menu's rounded rectangle, anchored at the button's corner. No layout per frame.
    const morph = !!(iconRef && anchor), rtl = document.documentElement.dir === 'rtl';
    let W = 0, H = 0, keep = '';
    const measure = () => { W = el.offsetWidth; H = el.offsetHeight; keep = el.style.clipPath; };
    const rim = (on) => { el.classList.toggle('morphing', on); if (rimRef.current) { rimRef.current.style.transition = on ? 'opacity 60ms' : 'opacity 180ms'; rimRef.current.style.opacity = on ? 1 : 0; } };
    if (!morph) el.style.transformOrigin = anchor ? `${anchor.cx - el.offsetLeft}px ${anchor.cy - el.offsetTop}px` : '50% 100%';
    const apply = (x) => {
      const p = x / 100;
      if (morph) {
        const q = Math.max(0, Math.min(1.02, p)), w = anchor.width + (W - anchor.width) * q, h = anchor.height + (H - anchor.height) * q;
        const r = Math.min(w, h) / 2 * (1 - q * q) + 35 * q * q;      // circle first, rounded rectangle at the end
        if (rimRef.current) Object.assign(rimRef.current.style, { width: w + 'px', height: h + 'px', borderRadius: r + 'px' });
        el.style.clipPath = rtl ? `inset(0 ${W - w}px ${H - h}px 0 round ${r}px)` : `inset(0 0 ${H - h}px ${W - w}px round ${r}px)`;
        el.style.background = `color-mix(in srgb, var(--pop) ${(clamp(p) * 100).toFixed(0)}%, var(--glass-bg))`;
        iconRef.current.style.opacity = clamp(1 - p / 0.3);
      } else {
        el.style.transform = `scale(${Math.max(0.12, PS.scale.from + (PS.scale.to - PS.scale.from) * p).toFixed(4)})`;
        el.style.opacity = clamp(p / (PS.opacity.duration / P.duration));
      }
      bd.style.opacity = clamp((p - PS.content.delay / P.duration) / (PS.content.duration / P.duration));
    };
    const settle = () => { if (morph) { el.style.clipPath = keep; el.style.background = ''; rim(false); } };
    if (reduced()) { apply(100); if (iconRef) iconRef.current.style.opacity = 0; closeRef.current = () => onClose(); return; }
    const sp = makeSpring(0, apply, { T: (morph ? 300 : P.duration) / 1000, z: morph ? 0.84 : P.dampingRatio, eps: 0.3 });
    if (morph) { measure(); rim(true); }
    apply(0); sp.to(100, settle);
    let closing = false;
    closeRef.current = () => {
      if (closing) return;
      closing = true;
      if (morph) { measure(); rim(true); }
      sp.tune({ T: (morph ? 260 : D.duration) / 1000, z: morph ? 0.9 : D.dampingRatio });
      sp.to(0, onClose);
    };
    return () => sp.stop();
  }, []);
}
function Popover({ closeRef, onClose, pageId, children, ...hold }) {
  const ref = useRef(), body = useRef(), icon = useRef(), prim = useRef();
  const rtl = document.documentElement.dir === 'rtl';
  const btn = useMemo(() => {
    const e = document.querySelector('[data-vt="plus"]');
    if (!e) return null;
    const r = e.getBoundingClientRect(), w = e.offsetWidth, h = e.offsetHeight, cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    return { width: w, height: h, top: cy - h / 2, left: cx - w / 2, right: cx + w / 2, cx, cy };
  }, []);
  const pos = btn ? { top: btn.top, insetInlineEnd: rtl ? btn.left : document.documentElement.clientWidth - btn.right } : { top: 60, insetInlineEnd: 20 };
  pos.maxHeight = `calc(100dvh - ${Math.round(pos.top)}px - 14px - env(safe-area-inset-bottom))`;
  usePop({ ref, bodyRef: body, anchor: btn, closeRef, onClose, iconRef: icon, rimRef: prim });
  return createPortal(
    <div className="scrim clear" onClick={() => closeRef.current && closeRef.current()}>
      <Glass innerRef={ref} className="popover" r={35} level="thick" ab live magnetic={false} style={pos} onClick={(e) => e.stopPropagation()} {...hold}>
        <div className="pbody" ref={body}><PopPages id={pageId}>{children}</PopPages></div>
        <span className="pplus" ref={icon} aria-hidden="true"><Icon n="plus" /></span>
      </Glass>
      {btn && <i className="prim" ref={prim} aria-hidden="true" style={{ top: pos.top, insetInlineEnd: pos.insetInlineEnd, width: btn.width, height: btn.height, borderRadius: btn.height / 2 }} />}
    </div>, document.body);
}
// Drill-down pages inside the popover: the old page slides away, the new one slides in, and the popover resizes on a
// spring while keeping its radius (the glass rebuilds live, so it never switches off).
function PopPages({ id, children }) {
  const dir = 1;
  const wrap = useRef(), cur = useRef(), prev = useRef({ id, node: children, h: 0 }), timer = useRef(0), sp = useRef(null);
  const [out, setOut] = useState(null);
  useLayoutEffect(() => {
    const H2 = cur.current.offsetHeight;
    if (prev.current.id !== id && prev.current.h) {
      const H1 = prev.current.h;
      setOut({ id: prev.current.id, node: prev.current.node });
      clearTimeout(timer.current); timer.current = setTimeout(() => setOut(null), 280);
      if (!reduced()) {
        const w = wrap.current;
        w.style.height = H1 + 'px'; w.style.overflow = 'hidden';
        if (sp.current) sp.current.stop();
        sp.current = makeSpring(H1, (x) => { w.style.height = x.toFixed(1) + 'px'; }, { T: 0.38, z: 0.85, eps: 0.3 });
        sp.current.to(H2, () => { w.style.height = ''; w.style.overflow = ''; });
      }
    }
    prev.current = { id, node: children, h: H2 };
  });
  useEffect(() => () => { clearTimeout(timer.current); if (sp.current) sp.current.stop(); }, []);
  return (
    <div className="ppwrap" ref={wrap} style={{ '--pdir': dir }}>
      {out && <div className="pp pp-out" aria-hidden="true" key={'o' + out.id}>{out.node}</div>}
      <div className={'pp' + (out ? ' pp-in' : '')} ref={cur} key={id}>{children}</div>
    </div>
  );
}
// `inert` as a DOM property (a JSX attribute behaves differently in React 18 and 19).
function Inert({ on, children, ...p }) {
  const r = useRef();
  useLayoutEffect(() => { r.current.inert = !!on; }, [on]);
  return <div ref={r} {...p}>{children}</div>;
}

function dayLines(s, day, t, loc) {
  const moods = s.moods.filter((x) => x.day === day).map((x) => x.mood).join(', ');
  const zen = s.zen.filter((x) => x.day === day).reduce((a, x) => a + x.sec, 0);
  const diary = s.diary.filter((x) => x.day === day).length;
  const habits = s.habits.filter((h) => h.done.includes(day)).map((h) => h.name).join(', ');
  const steps = s.steps[day] || 0;
  const n = (v) => v.toLocaleString(loc);
  return [moods && `${t('mood')}: ${moods}`, zen && `${t('zen')}: ${Math.floor(zen / 60)}m ${zen % 60}s`, diary && `${t('diary')}: ${n(diary)}`, habits && `${t('habits')}: ${habits}`, steps && `${t('steps')}: ${n(steps)}`].filter(Boolean);
}

/* ---------- History calendar ---------- */
// A day opens as a floating panel that grows out of the tapped date. The date itself, and the rest of the calendar,
// stay exactly where they are.
function DayPanel({ day, anchor, lines, onClose }) {
  const { t, loc } = useL();
  const ref = useRef(), body = useRef(), closeRef = useRef();
  usePop({ ref, bodyRef: body, anchor, closeRef, onClose });
  return createPortal(
    <div className="scrim" onClick={() => closeRef.current && closeRef.current()}>
      <Glass innerRef={ref} className="sheet" r={35} level="thick" ab live magnetic={false} onClick={(e) => e.stopPropagation()}>
        <div ref={body}>
          <h3 className="sh">{new Date(day + 'T00:00').toLocaleDateString(loc, { dateStyle: 'full' })}</h3>
          {lines.length ? lines.map((l) => <div key={l} className="line">{l}</div>) : <small>{t('nothing')}</small>}
          <GBtn onClick={() => closeRef.current && closeRef.current()}>{t('close')}</GBtn>
        </div>
      </Glass>
    </div>, document.body);
}
const DOT = { m: 'm', h: 'h', z: 'z', d: 'd' };
function useMarks(s) {
  return useMemo(() => {
    const o = {};
    const add = (d, k) => { (o[d] = o[d] || new Set()).add(k); };
    s.moods.forEach((x) => add(x.day, 'm')); s.habits.forEach((h) => h.done.forEach((d) => add(d, 'h')));
    s.zen.forEach((x) => add(x.day, 'z')); s.diary.forEach((x) => add(x.day, 'd'));
    return o;
  }, [s.moods, s.habits, s.zen, s.diary]);
}
// Month calendar. In a Summary card (fill) it adapts to the space it is given: the rows share the height, so nothing
// overflows or gets cut off at any card size.
function MonthGrid({ s, fill }) {
  const { t, loc } = useL();
  const now = new Date();
  const [m, setM] = useState(new Date(now.getFullYear(), now.getMonth(), 1));
  const [dir, setDir] = useState(0);
  const [panel, setPanel] = useState(null);
  const x0 = useRef(null);
  const y = m.getFullYear(), mo = m.getMonth();
  const mk = useMarks(s);
  const KN = { m: t('mood'), h: t('habits'), z: t('zen'), d: t('diary') };
  const first = new Date(y, mo, 1).getDay(), days = new Date(y, mo + 1, 0).getDate();
  const cells = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => dayKey(new Date(y, mo, i + 1)))];
  const go = (d) => { setDir(d); setM(new Date(y, mo + d, 1)); haptic('select'); };
  const wd = (i) => new Intl.DateTimeFormat(loc, { weekday: 'narrow' }).format(new Date(2023, 0, 1 + i));
  const rows = Math.ceil(cells.length / 7);
  const today = dayKey();
  return (
    <div className={'mg' + (fill ? ' fill' : '')}>
      <div className="monthbar">
        <button className="mnav flip" aria-label={t('a_prev')} data-h="select" onClick={() => go(-1)}><Icon n="back" /></button>
        <b>{m.toLocaleString(loc, { month: 'long', year: fill ? undefined : 'numeric' })}</b>
        <button className="mnav flip" aria-label={t('a_next')} data-h="select" onClick={() => go(1)}><Icon n="next" /></button>
      </div>
      <div className="wdrow">{Array.from({ length: 7 }, (_, i) => <span key={i} className="wd">{wd(i)}</span>)}</div>
      <div className="cal" key={y * 12 + mo} data-slide={dir} style={{ '--rows': rows }}
        onPointerDown={(e) => { x0.current = e.clientX; }}
        onPointerUp={(e) => { if (x0.current != null) { const dx = e.clientX - x0.current; if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1); } x0.current = null; }}>
        {cells.map((d, i) => d ? (
          <button key={i} data-h="select" className={'day' + (d === today ? ' today' : '') + (panel && panel.day === d ? ' open' : '')}
            aria-label={new Date(d + 'T00:00').toLocaleDateString(loc, { dateStyle: 'full' }) + ([...(mk[d] || [])].length ? ': ' + [...mk[d]].map((k) => KN[k]).join(', ') : '')}
            onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setPanel({ day: d, cx: r.left + r.width / 2, cy: r.top + r.height / 2 }); }}>
            <span className="dn">{Number(d.slice(8))}</span>
            <span className="dots">{[...(mk[d] || [])].map((k) => <i key={k} className={'dt ' + DOT[k]} />)}</span>
          </button>
        ) : <span key={i} />)}
      </div>
      {panel && <DayPanel day={panel.day} anchor={panel} lines={dayLines(s, panel.day, t, loc)} onClose={() => setPanel(null)} />}
    </div>
  );
}
// one week in a single row, for wide short cards
function WeekStrip({ s }) {
  const { loc } = useL();
  const mk = useMarks(s), now = new Date(), today = dayKey(now);
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay());
  return (
    <div className="wstrip">
      {Array.from({ length: 7 }, (_, i) => { const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i), k = dayKey(d); return (
        <div key={k} className={'wday' + (k === today ? ' today' : '')}>
          <small>{new Intl.DateTimeFormat(loc, { weekday: 'narrow' }).format(d)}</small>
          <b>{d.getDate()}</b>
          <span className="dots">{[...(mk[k] || [])].map((q) => <i key={q} className={'dt ' + DOT[q]} />)}</span>
        </div>
      ); })}
    </div>
  );
}

/* ---------- Summary ---------- */
const KICON = { zen: 'zen', mood: 'mood', steps: 'steps', diary: 'diary', calendar: 'calendar' };
const KEYS = ['zen', 'mood', 'steps', 'diary', 'calendar'];
const PER = [['day', 'day'], ['week', 'week'], ['month', 'month']];
const LBL = { day: 'today', week: 'last7', month: 'last30' };

function stat(k, s, p, t, loc) {
  if (k === 'zen') {
    const z = s.zen.filter((x) => inPeriod(x.day, p));
    return [`${Math.round(z.reduce((a, x) => a + x.sec, 0) / 60)} ${t('min')}`, `${z.length} ${t('sessions')}`];
  }
  if (k === 'mood') {
    const m = s.moods.filter((x) => inPeriod(x.day, p));
    return [m.length ? m[0].mood : '—', `${m.length} ${t('checkins')}`];
  }
  if (k === 'steps') {
    if (!STEPS_AVAILABLE) return ['—', t('notSet')];
    return [Object.entries(s.steps).filter(([d]) => inPeriod(d, p)).reduce((a, [, v]) => a + v, 0).toLocaleString(loc), t('steps')];
  }
  return [String(s.diary.filter((x) => inPeriod(x.day, p)).length), t('entries')];
}

// Summary: a 4 x 6 grid. Every card can be any size from 1x1 to 4x6; in edit mode drag the corner handle to resize
// (the card snaps to grid cells), drag the card to reorder it, and tap the badge to remove it.
const SIZE0 = { mood: [2, 2], zen: [2, 2], diary: [2, 2], steps: [2, 2], calendar: [4, 2] };
const cardSize = (c) => { const d = SIZE0[c.k] || [2, 2]; return [Math.max(1, Math.min(4, Number(c.w) || d[0])), Math.max(1, Math.min(6, Number(c.h) || d[1]))]; };
const ResizeGlyph = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 14v6h-6M4 10V4h6M20 20l-7-7M4 4l7 7" /></svg>;
function Summary({ s, up }) {
  const { t, loc } = useL();
  const [edit, setEdit] = useState(false);
  const [sz, setSz] = useState(null);        // live size while resizing: { k, w, h }
  const szRef = useRef(null), gridRef = useRef(), rz = useRef(null), dg = useRef(null);
  useFlip(gridRef);
  // Resizing is animated, and slots under a card are hidden so the card alone fills its spot.
  const boxes = useRef(new Map());
  useLayoutEffect(() => {
    const grid = gridRef.current, cards = [...grid.querySelectorAll(':scope > .sc')];
    const rects = cards.map((el) => {
      const k = el.dataset.flip, p = boxes.current.get(k) || {};
      if (p.size !== el.dataset.size) {
        const from = p.anim && p.anim.playState === 'running' ? [el.offsetWidth, el.offsetHeight] : [p.w, p.h];
        if (p.anim) p.anim.cancel();
        p.size = el.dataset.size; p.w = el.offsetWidth; p.h = el.offsetHeight;
        p.x = el.offsetLeft; p.y = el.offsetTop;
        if (from[0] && el.animate && !reduced()) p.anim = el.animate([{ width: from[0] + 'px', height: from[1] + 'px' }, { width: p.w + 'px', height: p.h + 'px' }], { duration: 320, easing: 'cubic-bezier(0.2, 0.9, 0.25, 1.12)' });
      } else { p.x = el.offsetLeft; p.y = el.offsetTop; }
      boxes.current.set(k, p);
      return p;
    });
    grid.parentElement.querySelectorAll('.slot').forEach((s) => {
      const cx = s.offsetLeft + s.offsetWidth / 2, cy = s.offsetTop + s.offsetHeight / 2;
      s.style.visibility = rects.some((r) => cx > r.x && cx < r.x + r.w && cy > r.y && cy < r.y + r.h) ? 'hidden' : '';
    });
  });
  const setCards = (f) => up((x) => ({ ...x, cards: f(x.cards) }));
  const rest = KEYS.filter((k) => !s.cards.some((c) => c.k === k));
  const rtl = document.documentElement.dir === 'rtl';
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  const startResize = (e, c, [w, h]) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const card = e.currentTarget.closest('.sc'), grid = card.parentElement, gr = grid.getBoundingClientRect(), cs = getComputedStyle(grid);
    const gap = parseFloat(cs.columnGap) || 10, rh = parseFloat(cs.gridAutoRows) || 90, cr = card.getBoundingClientRect();
    rz.current = { k: c.k, cr, gap, rh, cw: (gr.width - 3 * gap) / 4 };
    szRef.current = { k: c.k, w, h }; setSz(szRef.current);
  };
  const moveResize = (e) => {
    const r = rz.current;
    if (!r) return;
    const dx = rtl ? r.cr.right - e.clientX : e.clientX - r.cr.left;
    const w = clamp(Math.round((dx + r.gap) / (r.cw + r.gap)), 1, 4), h = clamp(Math.round((e.clientY - r.cr.top + r.gap) / (r.rh + r.gap)), 1, 6);
    if (w !== szRef.current.w || h !== szRef.current.h) { szRef.current = { k: r.k, w, h }; setSz(szRef.current); haptic('select'); }
  };
  const endResize = () => {
    const f = szRef.current; rz.current = null; szRef.current = null; setSz(null);
    if (f) setCards((x) => x.map((y) => (y.k === f.k ? { ...y, w: f.w, h: f.h } : y)));
  };
  const keyResize = (e, c, [w, h]) => {
    const d = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key];
    if (!d) return;
    e.preventDefault();
    const nw = clamp(w + (rtl ? -d[0] : d[0]), 1, 4), nh = clamp(h + d[1], 1, 6);
    setCards((x) => x.map((y) => (y.k === c.k ? { ...y, w: nw, h: nh } : y)));
  };
  // reorder: drag a card in edit mode; it follows the finger and lands in the slot of the card it is dropped on
  const startDrag = (e, c) => {
    if (!edit || e.target.closest('button')) return;
    dg.current = { k: c.k, x0: e.clientX, y0: e.clientY, on: false, el: e.currentTarget };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const moveDrag = (e) => {
    const d = dg.current;
    if (!d) return;
    const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
    if (!d.on && Math.hypot(dx, dy) > 8) { d.on = true; d.el.classList.add('dragging'); d.el.style.transition = 'none'; haptic('toggle', true); }
    if (d.on) d.el.style.translate = `${dx}px ${dy}px`;
  };
  const endDrag = (e) => {
    const d = dg.current;
    dg.current = null;
    if (!d || !d.on) return;
    d.el.style.pointerEvents = 'none';
    const hit = document.elementFromPoint(e.clientX, e.clientY), tgt = hit && hit.closest('.sc');
    d.el.style.pointerEvents = '';
    d.el.classList.remove('dragging');
    d.el.style.transition = 'translate 340ms var(--liquid)';
    d.el.style.translate = '';
    setTimeout(() => { d.el.style.transition = ''; }, 360);
    if (tgt && tgt.dataset.flip && tgt.dataset.flip !== d.k) {
      haptic('success');
      setCards((x) => { const i = x.findIndex((y) => y.k === d.k), j = x.findIndex((y) => y.k === tgt.dataset.flip); if (i < 0 || j < 0) return x; const n = [...x]; const [m] = n.splice(i, 1); n.splice(j, 0, m); return n; });
    }
  };
  const cyc = (c) => setCards((x) => x.map((y) => (y.k === c.k ? { ...y, p: PER[(PER.findIndex((q) => q[0] === y.p) + 1) % 3][0] } : y)));

  return (
    <Page title={t('summary')} cls="sumpage" right={<GPill onClick={() => setEdit(!edit)}>{edit ? t('done') : t('edit')}</GPill>}>
      {!s.cards.length && <Empty t={t('noCards')} />}
      <div className={'sgwrap' + (edit ? ' editing' : '')}>
      {edit && <div className="slots" aria-hidden="true">{Array.from({ length: 24 }, (_, i) => <i key={i} className="slot" />)}</div>}
      <div className="sgrid" ref={gridRef}>
        {s.cards.filter((c) => c && SIZE0[c.k]).map((c, i) => {
          const [w, h] = sz && sz.k === c.k ? [sz.w, sz.h] : cardSize(c);
          const name = c.k === 'calendar' ? t('calendar') : t(c.k);
          const stat1 = c.k === 'calendar' ? null : stat(c.k, s, c.p, t, loc);
          const showSeg = !edit && c.k !== 'calendar' && h >= 2 && w >= 2;
          let body;
          if (c.k === 'calendar') {
            body = w >= 2 && h >= 2 ? <div className="scal"><MonthGrid s={s} fill /></div> : h === 1 && w >= 3 ? <WeekStrip s={s} /> : (
              <div className="sval"><span className="dnum">{new Date().getDate()}</span><small>{new Date().toLocaleDateString(loc, { weekday: 'short' })}</small></div>
            );
          } else {
            body = (
              <>
                {c.k === 'mood' && h >= 2 && s.moods[0] && <span className="sshape"><MiniShape k={s.moods[0].k ?? moodK(s.moods[0].v)} size={Math.min(w * 26, h * 26, 76)} /></span>}
                <div className="sval" aria-label={name + ' ' + t(LBL[c.p])}>
                  <Swap id={c.p + stat1[0]}><span className="big">{stat1[0]}</span>{h >= 2 && <small>{stat1[1]} · {t(LBL[c.p])}</small>}</Swap>
                </div>
                {showSeg && <Seg opts={PER.map(([p, l]) => [p, t(l)])} value={c.p} onChange={(p) => setCards((x) => x.map((y) => (y.k === c.k ? { ...y, p } : y)))} />}
              </>
            );
          }
          return (
            <div key={c.k} data-flip={c.k} className={'card sc rise' + (edit ? ' shake' : '') + (c.k === 'mood' && h >= 2 && s.moods[0] ? ' has-shape' : '')} data-size={`${w}x${h}`}
              style={{ gridColumn: `span ${w}`, gridRow: `span ${h}`, '--n': i, '--d': `${-i * 47}ms`, '--tm': `${130 + (i % 3) * 25}ms` }}
              onPointerDown={(e) => startDrag(e, c)} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag}
              onClick={(e) => { if (!edit && c.k !== 'calendar' && !showSeg && !e.target.closest('button')) cyc(c); }}>
              <div className="top">
                <span className="name"><Icon n={KICON[c.k]} />{w >= 2 && <span className="nm">{name}</span>}</span>
                {edit && <GCircle small icon="minus" label={t('a_rm')} onClick={(e) => { const el = e.currentTarget.closest('.sc'); if (el.animate && !reduced()) el.animate([{ opacity: 1, scale: '1' }, { opacity: 0, scale: '0.8' }], { duration: 220, easing: 'ease-in', fill: 'forwards' }).finished.then(() => setCards((x) => x.filter((y) => y.k !== c.k))); else setCards((x) => x.filter((y) => y.k !== c.k)); }} />}
              </div>
              {body}
              {edit && (
                <Glass as="button" className="rzh" level="interactive" ab magnetic aria-label={`${t('a_resize')} ${w} x ${h}`} onKeyDown={(e) => keyResize(e, c, [w, h])}
                  onPointerDown={(e) => startResize(e, c, [w, h])} onPointerMove={moveResize} onPointerUp={endResize} onPointerCancel={endResize}><ResizeGlyph /></Glass>
              )}
            </div>
          );
        })}
      </div>
      </div>
      {edit && rest.length > 0 && (
        <>
          <p className="add">{t('addCard')}</p>
          {rest.map((k) => <Row key={k} flip={k} title={k === 'calendar' ? t('calendar') : t(k)} icon={KICON[k]} onClick={() => setCards((c) => [...c, { k, p: 'day', w: SIZE0[k][0], h: SIZE0[k][1] }])} />)}
        </>
      )}
    </Page>
  );
}

/* ---------- Do: the workplace (2-column bento, empty by default) ---------- */
const DOABLE = [['zen', 'zen', 'zen'], ['habit', 'habit', 'habits'], ['task', 'task', 'tasks'], ['diary', 'diary', 'diary'], ['mood', 'mood', 'mood']];

const lerp = (a, b, t) => a + (b - a) * t;
const fmtTime = (at, loc) => new Date(at).toLocaleTimeString(loc, { hour: 'numeric', minute: '2-digit' });
const dayHead = (at, t, loc) => {
  const d = dayKey(new Date(at)), n = new Date();
  if (d === dayKey(n)) return t('today');
  if (d === dayKey(new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1))) return t('yday');
  return new Date(at).toLocaleDateString(loc, { weekday: 'long', month: 'short', day: 'numeric' });
};
// Do is the shortcut screen: + adds an activity, and the cards are a history of what you did
// (Zen 3 min, 4:37 PM / State of Mind Pleasant, 5:21 PM ...). Statistics live in Summary.
function DoPage({ s, up, go }) {
  const { t, loc, openMood } = useL();
  const [sheet, setSheet] = useState(false);
  const [view, setView] = useState('root');
  const [hot, setHot] = useState(null);
  const closeRef = useRef(), drag = useRef(null), skip = useRef(false), hotRef = useRef(null), pending = useRef(null), holding = useRef(false);
  // two parents and one standalone option; opening a parent shows only its options (no back button, the menu resizes)
  const GROUPS = {
    mind: { icon: 'mood', title: t('grpMind'), items: [['mood', 'mood', t('mood')], ['zen', 'zen', t('zen')]] },
    plan: { icon: 'habit', title: t('grpPlan'), items: [['habit', 'habit', t('createHabit')], ['task', 'task', t('createTask')]] },
  };
  const ACT = { mood: () => openMood(), zen: () => go('zen', null), diary: () => go('newDiary', null), habit: () => go('newHabit', null), task: () => go('newTask', null) };
  // choosing closes the menu first (it returns into the button), then the chosen screen opens
  const pick = (k) => { pending.current = ACT[k]; if (closeRef.current) closeRef.current(); };
  const show = (v) => { setView(v); haptic('select'); };
  const activate = (k) => (GROUPS[k] ? show(k) : pick(k));
  const kb = (k) => (e) => { if (e.detail === 0) activate(k); }; // keyboard / switch access; touch and mouse act on release
  const leaf = (k, icon, title) => <Row key={k} pick={k} plain cls={hot === k ? 'hot' : ''} title={title} icon={icon} onClick={kb(k)} />;
  // Hold and release: press the plus and pull down (or press inside the open menu), slide over an option, release to pick it.
  // Release inside the menu but off an option does nothing; drag out of the menu and release to cancel.
  const track = (e) => {
    const el = document.elementFromPoint(e.clientX, e.clientY), hit = el && el.closest && el.closest('[data-pick], [data-parent]');
    const k = hit ? (hit.dataset.pick || hit.dataset.parent) : null;
    if (k !== hotRef.current) { hotRef.current = k; setHot(k); if (k) haptic('select'); }
    const pop = document.querySelector('.popover');
    if (pop) pull(pop, e); // magnetic: the menu leans toward the finger while it is held
  };
  const finish = (e, cancelled) => {
    const pop = document.querySelector('.popover');
    let inside = false;
    if (pop) { const r = pop.getBoundingClientRect(); inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; unpull(pop); }
    const k = hotRef.current;
    hotRef.current = null; setHot(null);
    if (cancelled) return;
    if (k) activate(k);
    else if (!inside && closeRef.current) closeRef.current();
  };
  const down = (e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { y0: e.clientY, on: false }; };
  const move = (e) => {
    const d = drag.current;
    if (!d) return;
    if (!d.on && !sheet && e.clientY - d.y0 > 14) { d.on = true; setSheet(true); haptic('toggle', true); }
    if (d.on) track(e);
  };
  const up2 = (e) => {
    const d = drag.current;
    drag.current = null;
    if (!d || !d.on) return;
    skip.current = true; setTimeout(() => { skip.current = false; }, 80);
    finish(e, e.type === 'pointercancel');
  };
  const pdown = (e) => { e.currentTarget.setPointerCapture(e.pointerId); holding.current = true; track(e); };
  const pmove = (e) => { if (holding.current) track(e); };
  const pup = (e) => { if (!holding.current) return; holding.current = false; finish(e, e.type === 'pointercancel'); };
  const acts = useMemo(() => [
    ...s.zen.map((z) => ({ id: 'z' + z.id, at: z.at, kind: 'zen', z })),
    ...s.moods.map((m) => ({ id: 'm' + m.id, at: m.at, kind: 'mood', m })),
    ...s.diary.map((d) => ({ id: 'd' + d.id, at: d.at, kind: 'diary', d })),
  ].filter((x) => x.at).sort((p, q) => q.at - p.at).slice(0, 60), [s.zen, s.moods, s.diary]);
  let lastHead = '';
  return (
    <Page title={t('do')} right={
      <Glass as="button" className={'plus' + (sheet ? ' gone' : '')} data-vt="plus" aria-label={t('addAct')} aria-expanded={sheet} level="interactive" ab magnetic
        onPointerDown={down} onPointerMove={move} onPointerUp={up2} onPointerCancel={up2}
        onClick={() => { if (skip.current) { skip.current = false; return; } setSheet(true); }}><Icon n="plus" /></Glass>}>
      {!acts.length && <Empty t={t('doEmpty')} />}
      {acts.map((x) => {
        const head = dayHead(x.at, t, loc), showHead = head !== lastHead;
        lastHead = head;
        let icon, title, sub, lead, to;
        if (x.kind === 'zen') { icon = 'zen'; title = `${t('zenOne')} ${Math.max(1, Math.round(x.z.sec / 60))} ${t('min')}`; to = () => go('zen', null); }
        else if (x.kind === 'mood') { lead = <MiniShape k={x.m.k ?? moodK(x.m.v)} size={30} />; title = `${t('mood')} ${x.m.mood}`; sub = x.m.note; to = () => openMood(); }
        else { icon = 'diary'; title = t('diary'); sub = (x.d.text || '').split('\n')[0]; to = () => go('diary', null); }
        return (
          <Fragment key={x.id}>
            {showHead && <h3 className="sec dayhead" data-flip={'h' + head}>{head}</h3>}
            <button className="card act" data-flip={x.id} onClick={to}>
              <span className="alead">{lead || <Icon n={icon} />}</span>
              <span className="atxt"><b>{title}</b>{sub && <small className="clamp">{sub}</small>}</span>
              <time className="atime">{fmtTime(x.at, loc)}</time>
            </button>
          </Fragment>
        );
      })}
      {sheet && (
        <Popover closeRef={closeRef} pageId={view} onPointerDown={pdown} onPointerMove={pmove} onPointerUp={pup} onPointerCancel={pup}
          onClose={() => { setSheet(false); setView('root'); const f = pending.current; pending.current = null; if (f) f(); }}>
          {view === 'root' ? (
            <>
              {['mind', 'plan'].map((g) => <Row key={g} parent={g} cls={hot === g ? 'hot' : ''} icon={GROUPS[g].icon} title={GROUPS[g].title} onClick={kb(g)} />)}
              {leaf('diary', 'diary', t('writeDiary'))}
            </>
          ) : GROUPS[view].items.map(([k, ic, label]) => leaf(k, ic, label))}
        </Popover>
      )}
    </Page>
  );
}

const FEATURES = [['zen', 'zen'], ['mood', 'mood'], ['steps', 'steps'], ['diary', 'diary'], ['habits', 'habit'], ['tasks', 'task'], ['calendar', 'calendar'], ['settings', 'settings']];
function Browse({ go }) {
  const { t, openMood } = useL();
  const [q, setQ] = useState('');
  return (
    <Page title={t('browse')}>
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('search')} aria-label={t('search')} />
      {FEATURES.filter(([id]) => t(id).toLowerCase().includes(q.trim().toLowerCase())).map(([id, ic]) => <Row key={id} flip={id} title={t(id)} icon={ic} vtKey={'row-' + id} onClick={() => (id === 'mood' ? openMood() : go(id, 'row-' + id))} />)}
    </Page>
  );
}

/* ---------- Zen ---------- */
const DIALS = [1, 2, 3, 4, 5, 10, 15, 20, 30, 40, 50, 60];
// Rolling dial: native scroll-snap (momentum, snapping), with a 3D roll applied from the scroll position.
function Dial({ value, onChange, label, unit }) {
  const ref = useRef(), cur = useRef(DIALS.indexOf(value)), IH = 48;
  const roll = () => {
    const e = ref.current, c = e.scrollTop / IH;
    [...e.children].forEach((ch, i) => {
      const d = i - c, a = Math.max(-1, Math.min(1, d / 2.4));
      ch.style.transform = `rotateX(${(-a * 58).toFixed(1)}deg) scale(${(1 - Math.abs(a) * 0.22).toFixed(3)})`;
      ch.style.opacity = (1 - Math.abs(a) * 0.72).toFixed(2);
    });
  };
  useLayoutEffect(() => { ref.current.scrollTop = cur.current * IH; roll(); }, []);
  const onScroll = () => {
    roll();
    const n = Math.max(0, Math.min(DIALS.length - 1, Math.round(ref.current.scrollTop / IH)));
    if (n !== cur.current) { cur.current = n; onChange(DIALS[n]); haptic('select'); }
  };
  const key = (e) => { const n = cur.current + (e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0); if (n !== cur.current && n >= 0 && n < DIALS.length) ref.current.scrollTo({ top: n * IH, behavior: 'smooth' }); };
  return (
    <div className="dialw">
      <div className="dialband" aria-hidden="true" />
      <div className="dial" ref={ref} data-lock="" role="listbox" tabIndex={0} aria-label={label} aria-activedescendant={'d' + value} onScroll={onScroll} onKeyDown={key}>
        {DIALS.map((v, i) => <div key={v} id={'d' + v} role="option" aria-selected={v === value} className="di" onClick={() => ref.current.scrollTo({ top: i * IH, behavior: 'smooth' })}>{v}<small>{unit}</small></div>)}
      </div>
    </div>
  );
}
function Zen({ s, up, back }) {
  const { t, loc, del } = useL();
  const [dur, setDur] = useState(5); // minutes, from the dial: 1 2 3 4 5 10 15 20 30 40 50 60
  const [end, setEnd] = useState(null);
  const [left, setLeft] = useState(0);
  const run = end !== null;
  const stop = () => {
    const sec = dur * 60 - left;
    if (sec >= 5) { up((x) => ({ ...x, zen: [{ id: uid(), day: dayKey(), at: Date.now(), sec }, ...x.zen] })); haptic('success'); }
    setEnd(null); setLeft(0);
  };
  useEffect(() => { if (!run) return; const id = setInterval(() => setLeft(Math.max(0, Math.ceil((end - Date.now()) / 1000))), 250); return () => clearInterval(id); }, [run, end]);
  useEffect(() => { if (run && left === 0) stop(); }, [left, run]);
  const phase = run ? Math.floor((dur * 60 - left) / 4) : -1;
  useEffect(() => { if (phase >= 0) haptic('select'); }, [phase]);
  const start = () => { setLeft(dur * 60); setEnd(Date.now() + dur * 60000); };
  const secs = run ? left : dur * 60;
    return (
    <Page title={t('zen')} back={back} cls="zenpage" foot={run ? <GBtn onClick={stop}>{t('stop')}</GBtn> : <GBtn onClick={start}>{t('start')}</GBtn>}>
      <div className="zenmain">
        <div className={'zring' + (run ? ' on' : '')}>
          <div className="zdisc" aria-hidden="true" />
          {run ? <div className="ztime" aria-live="off">{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</div> : <Dial value={dur} onChange={setDur} label={t('zenLen')} unit={t('min')} />}
        </div>
        <div className="zphase" aria-live="polite"><Swap id={run ? 'p' + (phase % 2) : 'idle'}>{run ? t(phase % 2 === 0 ? 'breatheIn' : 'breatheOut') : t('zenLen')}</Swap></div>
      </div>
      {!run && (
        <>
          {s.zen.length > 0 && <h3 className="sec">{t('zen')}</h3>}
          {s.zen.map((z) => <Row key={z.id} flip={z.id} title={`${Math.floor(z.sec / 60)}m ${z.sec % 60}s`} sub={when(z.at, loc)} onDel={() => del(up, 'zen', z.id)} />)}
        </>
      )}
    </Page>
  );
}

function ring(R, m, w, n, ph) {
  let d = '';
  for (let i = 0; i <= 160; i++) {
    const th = (i / 160) * 2 * Math.PI, u = (((n * th) / (2 * Math.PI) + ph) % 1 + 1) % 1;
    const tri = 1 - Math.abs(2 * u - 1), rnd = Math.pow(0.5 - 0.5 * Math.cos(2 * Math.PI * u), 0.55);
    const r = R * (m + (1 - m) * ((1 - w) * tri + w * rnd));
    d += (i ? 'L' : 'M') + (100 + r * Math.cos(th)).toFixed(1) + ' ' + (100 + r * Math.sin(th)).toFixed(1);
  }
  return d + 'Z';
}
const IMPACT = ['work', 'family', 'friends', 'health', 'sleep', 'move', 'weather', 'money'];
const impLabel = (m, t) => (m.impact || []).map((i) => t('i_' + i)).join(', ');
// State-of-mind history. Logging a mood happens in the full-screen MoodModal.
function Mood({ s, up, back }) {
  const { t, loc, del, openMood } = useL();
  const latest = s.moods[0];
  return (
    <Page title={t('mood')} back={back} right={<GCircle icon="plus" label={t('add')} onClick={openMood} />}>
      {latest ? (
        <div className="mhero"><MoodShape value={latest.k ?? moodK(latest.v)} label={latest.mood} /><h2>{latest.mood}</h2></div>
      ) : <Empty t={t('nothing')} />}
      {s.moods.map((m) => (
        <Row key={m.id} flip={m.id} clamp left={<span className="lead mlead"><MiniShape k={m.k ?? moodK(m.v)} size={36} /></span>} title={m.mood}
          sub={[when(m.at, loc), impLabel(m, t), m.note].filter(Boolean).join(' · ')} onDel={() => del(up, 'moods', m.id)} />
      ))}
    </Page>
  );
}
// The mood control: a shape that follows the finger smoothly (it morphs continuously between moods while you drag) and,
// on release, clicks into the nearest mood with a haptic.
function MoodDial({ k, onK, lbl }) {
  const { t } = useL();
  const shape = useRef(), box = useRef(), fill = useRef(), thumb = useRef(), st = useRef({ x: k, sp: null, k });
  const place = (x) => {
    const f = Math.max(0, Math.min(1, x / 4));
    shape.current && shape.current.set(x);
    fill.current.style.width = `calc(23px + (100% - 46px) * ${f})`;
    thumb.current.style.insetInlineStart = `calc((100% - 46px) * ${f})`;
  };
  useLayoutEffect(() => { place(k); }, []);
  const from = (e) => {
    const r = box.current.getBoundingClientRect();
    let f = (e.clientX - r.left - 23) / (r.width - 46);
    if (document.documentElement.dir === 'rtl') f = 1 - (e.clientX - r.left - 23) / (r.width - 46);
    return Math.max(0, Math.min(1, f)) * 4;
  };
  const drag = (e) => {
    const x = from(e);
    st.current.x = x; place(x);
    const n = Math.round(x);
    if (n !== st.current.k) { st.current.k = n; onK(n); }
  };
  const release = () => {
    const n = Math.round(st.current.x);
    if (st.current.sp) st.current.sp.stop();
    box.current.classList.remove('drag');
    haptic('select');
    st.current.k = n; onK(n);
    if (reduced()) { st.current.x = n; place(n); return; }
    st.current.sp = makeSpring(st.current.x * 25, (v) => { st.current.x = v / 25; place(v / 25); }, { T: 0.3, z: 0.72, eps: 0.2 });
    st.current.sp.to(n * 25);
  };
  const step = (d) => { const n = Math.max(0, Math.min(4, Math.round(st.current.x) + d)); st.current.x = n; st.current.k = n; onK(n); haptic('select'); place(n); };
  return (
    <>
      <MoodShape value={k} label={lbl} apiRef={shape} />
      <h2 className="mlabel" aria-live="polite"><Swap id={k}>{lbl}</Swap></h2>
      <div ref={box} className="gs mdial" data-lock="" role="slider" tabIndex={0} aria-label={t('mood')} aria-valuemin={0} aria-valuemax={4} aria-valuenow={k} aria-valuetext={lbl}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); if (st.current.sp) st.current.sp.stop(); box.current.classList.add('drag'); drag(e); }}
        onPointerMove={(e) => { if (e.buttons) drag(e); }} onPointerUp={release} onPointerCancel={release}
        onKeyDown={(e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowUp') step(1); if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') step(-1); }}>
        <div className="gf" ref={fill} />
        <Glass className="gth" innerRef={thumb} level="thin" />
      </div>
    </>
  );
}
// Full-screen modal. The app behind it zooms out; the modal zooms down onto the screen. Three slides: mood
// (required), description and impact (both optional, you can continue without filling them).
function MoodModal({ up, onDone, closeRef, go }) {
  const { t } = useL();
  const [step, setStep] = useState(0);
  const [k, setK] = useState(2);
  const [note, setNote] = useState('');
  const [imp, setImp] = useState([]);
  const root = useRef(), closing = useRef(false);
  const lbl = t(LABEL[k]);
  const scrim = useRef(), pull = useRef(null);
  useLayoutEffect(() => {
    document.body.classList.add('has-modal');
    const e = root.current;
    if (!reduced() && e.animate) {
      e.animate([{ transform: 'translateY(100%)' }, { transform: 'translateY(0)' }], { duration: 520, easing: 'cubic-bezier(0.2, 0.9, 0.25, 1)' });
      scrim.current.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 360 });
    }
    return () => document.body.classList.remove('has-modal');
  }, []);
  const close = () => {
    if (closing.current) return;
    closing.current = true;
    document.body.classList.remove('has-modal');
    const e = root.current;
    if (!e || reduced() || !e.animate) { onDone(); return; }
    e.style.pointerEvents = 'none';
    const from = getComputedStyle(e).transform;
    scrim.current.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: 'forwards' });
    e.animate([{ transform: from === 'none' ? 'translateY(0)' : from }, { transform: 'translateY(100%)' }], { duration: 340, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' }).finished.then(onDone, onDone);
  };
  closeRef.current = close;
  const save = () => {
    up((st) => ({ ...st, moods: [{ id: uid(), day: dayKey(), at: Date.now(), mood: lbl, v: VOF[k], k, ...(note.trim() ? { note: note.trim() } : {}), ...(imp.length ? { impact: imp } : {}) }, ...st.moods] }));
    haptic('success'); close();
  };
  // drag the header down to dismiss
  const pdown = (e) => { if (e.target.closest('button')) return; pull.current = { y: e.clientY, t: performance.now(), dy: 0 }; e.currentTarget.setPointerCapture(e.pointerId); };
  const pmove = (e) => { const p = pull.current; if (!p) return; p.dy = Math.max(0, e.clientY - p.y); root.current.style.transform = `translateY(${p.dy}px)`; scrim.current.style.opacity = Math.max(0, 1 - p.dy / 500); };
  const pup = () => {
    const p = pull.current; pull.current = null; if (!p) return;
    const v = p.dy / Math.max(80, performance.now() - p.t);
    if (p.dy > 120 || v > 0.9) { close(); return; }
    const e = root.current; e.style.transition = 'transform 360ms cubic-bezier(0.25, 1.2, 0.35, 1)'; e.style.transform = ''; scrim.current.style.opacity = '';
    setTimeout(() => { e.style.transition = ''; }, 380);
  };
  const next = () => { if (step < 2) { setStep(step + 1); haptic('select'); } else save(); };
  const cta = step === 0 ? t('cont') : step === 1 ? (note.trim() ? t('cont') : t('skip')) : t('save');
  const col = PALCSS[k];
  return createPortal(
    <>
    <div className="mscrim" ref={scrim} onClick={close} />
    <div className="mmodal" ref={root} role="dialog" aria-modal="true" aria-label={t('mood')} style={{ '--mc': col }}>
      <div className="mglow" />
      <div className="mhead" onPointerDown={pdown} onPointerMove={pmove} onPointerUp={pup} onPointerCancel={pup}>
        <i className="mgrab" aria-hidden="true" />
        <GCircle icon="x" label={t('close')} onClick={close} />
        <div className="mdots" role="tablist">{[0, 1, 2].map((i) => <button key={i} role="tab" aria-selected={step === i} aria-label={String(i + 1)} className={step === i ? 'on' : ''} onClick={() => setStep(i)} />)}</div>
        <GPill small onClick={() => { const g = go; closeRef.current && closeRef.current(); setTimeout(() => g('mood', null), 340); }}>{t('hist')}</GPill>
      </div>
      <div className="mtrack" style={{ transform: `translateX(calc(${-step * 100}% * var(--dx)))` }}>
        <Inert className="mslide" on={step !== 0}>
          <p className="prompt">{t('prompt')}</p>
          <MoodDial k={k} onK={setK} lbl={lbl} />
        </Inert>
        <Inert className="mslide" on={step !== 1}>
          <h2 className="mq">{t('descQ')}</h2>
          <textarea className="mnote" rows={6} placeholder={t('descPh')} value={note} onChange={(e) => setNote(e.target.value)} />
        </Inert>
        <Inert className="mslide" on={step !== 2}>
          <h2 className="mq">{t('impQ')}</h2>
          <small>{t('impSub')}</small>
          <div className="mchips">{IMPACT.map((i) => <button key={i} className={'mchip' + (imp.includes(i) ? ' on' : '')} aria-pressed={imp.includes(i)} onClick={() => { setImp((x) => (x.includes(i) ? x.filter((y) => y !== i) : [...x, i])); haptic('select'); }}>{t('i_' + i)}</button>)}</div>
        </Inert>
      </div>
      <div className="mfoot">
        {step > 0 && <GPill onClick={() => setStep(step - 1)}>{t('back')}</GPill>}
        <GBtn onClick={next}>{cta}</GBtn>
      </div>
    </div>
    </>, document.body);
}
const PALCSS = ['#7a56e8', '#3f7bf0', '#25c2ab', '#6fd36b', '#ffa62b'];

function Steps({ s, back }) {
  const { t, loc } = useL();
  if (!STEPS_AVAILABLE) return <Soon back={back} />;
  const rows = Object.entries(s.steps).sort().reverse().slice(0, 7);
  return (
    <Page title={t('steps')} back={back}>
      {STEPS_AVAILABLE ? (<>
        <div className="big" style={{ fontSize: 48, fontWeight: 700 }}>{(s.steps[dayKey()] || 0).toLocaleString(loc)}</div>
        {rows.map(([d, n]) => <Row key={d} flip={d} title={d} sub={`${n.toLocaleString(loc)}`} />)}
      </>) : <Empty t={t('stepsOff')} />}
    </Page>
  );
}
function Diary({ s, up, back }) {
  const { t, loc, del } = useL();
  const [o, setO] = useState(null);
  return (
    <Page title={t('diary')} back={back}>
      {!s.diary.length && <Empty t={t('emptyDiary')} />}
      {s.diary.map((e) => <Row key={e.id} flip={e.id} title={e.text} clamp={o !== e.id} sub={when(e.at, loc)} onClick={() => setO(o === e.id ? null : e.id)} onDel={() => del(up, 'diary', e.id)} />)}
    </Page>
  );
}
function Habits({ s, up, back }) {
  const { t, loc, del } = useL();
  const d0 = dayKey();
  const tog = (id) => up((x) => ({ ...x, habits: x.habits.map((h) => (h.id !== id ? h : { ...h, done: h.done.includes(d0) ? h.done.filter((d) => d !== d0) : [...h.done, d0] })) }));
  return (
    <Page title={t('habits')} back={back}>
      {!s.habits.length && <Empty t={t('emptyHabits')} />}
      {s.habits.map((h) => <Row key={h.id} flip={h.id} left={<Check on={h.done.includes(d0)} label={h.name} onClick={() => { tog(h.id); haptic(h.done.includes(d0) ? 'select' : 'success'); }} />} title={h.name} sub={`${h.done.length.toLocaleString(loc)} ${t('daysDone')}`} onDel={() => del(up, 'habits', h.id)} />)}
    </Page>
  );
}
function Tasks({ s, up, back }) {
  const { t, del } = useL();
  const tog = (id) => up((x) => ({ ...x, tasks: x.tasks.map((k) => (k.id === id ? { ...k, done: !k.done } : k)) }));
  return (
    <Page title={t('tasks')} back={back}>
      {!s.tasks.length && <Empty t={t('emptyTasks')} />}
      {s.tasks.map((k) => <Row key={k.id} flip={k.id} left={<Check on={k.done} label={k.title} onClick={() => { tog(k.id); haptic(k.done ? 'select' : 'success'); }} />} title={k.title} onDel={() => del(up, 'tasks', k.id)} />)}
    </Page>
  );
}
const Cal = ({ s, back }) => { const { t } = useL(); return <Page title={t('calendar')} back={back}><MonthGrid s={s} /></Page>; };

/* ---------- Coming soon ---------- */
const LEAVES = [[40, 280, 20, 0], [78, 286, -35, 1], [112, 279, 50, 0], [152, 288, 10, 2], [190, 281, -60, 1], [226, 287, 30, 0], [262, 280, -15, 2], [96, 270, 80, 2], [208, 272, -80, 0], [60, 292, 140, 1]];
function Soon({ back }) {
  const { t } = useL();
  const col = ['var(--sub)', 'var(--line)', 'var(--blue)'];
  return (
    <Page title={t('soon')} back={back}>
      <svg className="tree" viewBox="0 0 300 300" role="img" aria-label={t('soon')}>
        <defs><path id="leaf" d="M0 0C6-9 16-9 22 0C16 9 6 9 0 0Z" /></defs>
        <g fill="none" stroke="var(--sub)" strokeLinecap="round">
          <path d="M150 276C148 230 152 200 148 160" strokeWidth="11" />
          <path d="M148 165C142 130 120 106 94 88" strokeWidth="6" />
          <path d="M148 165C162 132 188 112 216 96" strokeWidth="6" />
          <path d="M150 205C170 190 192 182 214 160" strokeWidth="5" />
          <path d="M147 190C130 176 112 168 90 150" strokeWidth="5" />
          <path d="M120 106C112 92 106 80 104 66M188 112C196 98 204 90 214 80" strokeWidth="3" />
        </g>
        <g className="sway" style={{ color: 'var(--blue)' }}><use href="#leaf" fill="currentColor" transform="translate(216 96) rotate(-35)" /></g>
        {LEAVES.map(([x, y, r, c], i) => <use key={i} href="#leaf" fill={col[c]} opacity={c === 1 ? 0.9 : 0.7} transform={`translate(${x} ${y}) rotate(${r})`} />)}
        <path d="M20 292H280" stroke="var(--line)" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <p className="center muted">{t('soonText')}</p>
    </Page>
  );
}

/* ---------- Settings ---------- */
const RKEYS = [['task', 'tasks'], ['habit', 'habits'], ['walk', 'walk'], ['diary', 'diary'], ['mood', 'mood']];
async function exportData(s) {
  const { prefs, ...rest } = s;
  const data = JSON.stringify({ moodys: 1, exported: new Date().toISOString(), data: rest }, null, 2);
  const name = `moodys-backup-${dayKey()}.json`;
  let f;
  try { f = await Filesystem.writeFile({ path: name, data, directory: Directory.Cache, encoding: Encoding.UTF8 }); }
  catch { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' })); a.download = name; a.click(); return; }
  try { await Share.share({ title: name, files: [f.uri] }); } catch {}
}
const ARR = ['moods', 'zen', 'diary', 'habits', 'tasks', 'cards', 'bento'];
const GLogo = () => (
  <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.5 17.7 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 7l7.3 5.7c4.3-4 6.8-9.9 6.8-17.2z" />
    <path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1z" />
    <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.3-5.7c-2 1.4-4.7 2.3-8.6 2.3-6.3 0-11.6-4-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
  </svg>
);
// Optional Google account: profile only, stored on this device.
function AccountRow() {
  const { t } = useL();
  const [acc, setAcc] = useState(loadAccount);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);
  const ok = googleAvailable();
  const sign = async () => {
    setBusy(true); setErr(false);
    try { const p = await googleSignIn(); saveAccount(p); setAcc(p); haptic('success'); } catch { setErr(true); haptic('error'); }
    setBusy(false);
  };
  const out = async () => { await googleSignOut(); saveAccount(null); setAcc(null); haptic('select'); };
  if (acc) {
    return (
      <>
        <div className="row acct">
          <span className="avatar">{acc.photo ? <img src={acc.photo} alt="" referrerPolicy="no-referrer" /> : (acc.name || '?').slice(0, 1).toUpperCase()}</span>
          <span className="grow"><b>{acc.name}</b><small>{acc.email}</small></span>
          <GPill small onClick={out}>{t('gOut')}</GPill>
        </div>
        <small>{t('gNote')}</small>
      </>
    );
  }
  return (
    <>
      <button className="gsign" disabled={!ok || busy} onClick={sign}><GLogo /><Swap id={busy ? 'b' : 'g'}>{busy ? '…' : t('gSign')}</Swap></button>
      {!ok && <small>{t('gSetup')}</small>}
      {err && <small className="bad" role="alert">{t('gFail')}</small>}
    </>
  );
}
// Animated splash: the mood shape runs through all five moods, the wordmark blurs in, then the splash zooms away
// while the app behind it settles into place.
function Splash({ onDone }) {
  const [k, setK] = useState(0);
  const root = useRef();
  useEffect(() => {
    const r = reduced();
    const timers = [];
    if (!r) [1, 2, 3, 4].forEach((i) => timers.push(setTimeout(() => setK(i), i * 230)));
    else setK(4);
    timers.push(setTimeout(() => {
      document.body.classList.remove('splash');
      const e = root.current;
      if (!e || r || !e.animate) { onDone(); return; }
      e.style.pointerEvents = 'none';
      e.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(1.35)' }], { duration: 520, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'forwards' }).finished.then(onDone, onDone);
    }, r ? 350 : 1650));
    return () => timers.forEach(clearTimeout);
  }, []);
  return (
    <div className="splash" ref={root} aria-hidden="true">
      <MoodShape k={k} label="" />
      <h1>Moodys</h1>
      <small className="stamp">{STAMP}</small>
    </div>
  );
}
// Language has its own screen (a long list inside Settings re-laid the whole page when it changed).
function Language({ s, up, back }) {
  const { t } = useL();
  const p = s.prefs;
  return (
    <Page title={t('language')} back={back}>
      {LANGS.map(([c, name]) => <Row key={c} title={name} left={<span className="lead">{p.lang === c && <Icon n="check" />}</span>} onClick={() => { up((x) => ({ ...x, prefs: { ...x.prefs, lang: c } })); haptic('select'); }} />)}
    </Page>
  );
}
function Settings({ s, up, back, go }) {
  const { t } = useL();
  const fileRef = useRef();
  const importFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const o = JSON.parse(await file.text());
      const d = o && o.moodys === 1 && o.data;
      if (!d || ARR.some((k) => k in d && !Array.isArray(d[k])) || ('steps' in d && (typeof d.steps !== 'object' || Array.isArray(d.steps)))) throw new Error('shape');
      if (!window.confirm(t('importQ'))) return;
      up((x) => ({ ...empty, ...d, prefs: x.prefs }));
      haptic('success'); window.alert(t('importOk'));
    } catch { haptic('error'); window.alert(t('importBad')); }
  };
  const p = s.prefs;
  const set = (k, v) => up((x) => ({ ...x, prefs: { ...x.prefs, [k]: v } }));
  const setRem = (k, patch) => up((x) => ({ ...x, prefs: { ...x.prefs, rem: { ...x.prefs.rem, [k]: { ...x.prefs.rem[k], ...patch } } } }));
  return (
    <Page title={t('settings')} back={back}>
      <h3 className="sec">{t('account')}</h3>
      <AccountRow />
      <h3 className="sec">{t('language')}</h3>
      <Row title={(LANGS.find((l) => l[0] === p.lang) || LANGS[0])[1]} onClick={() => go('lang', null)} />
      <h3 className="sec">{t('display')}</h3>
      <Seg opts={[['system', t('system')], ['light', t('light')], ['dark', t('dark')]]} value={p.theme} onChange={(v) => { set('theme', v); haptic('select'); }} />
      <h3 className="sec">{t('fx')}</h3>
      <Seg opts={[['full', t('fxFull')], ['lite', t('fxLite')]]} value={p.fx || fxDefault()} onChange={(v) => { set('fx', v); haptic('select'); }} />
      <h3 className="sec">{t('blur')}</h3>
      <Seg opts={[[0, t('blurOff')], [1, t('blurLow')], [2, t('blurMed')], [3, t('blurHigh')]]} value={p.blur ?? 1} onChange={(v) => { set('blur', v); haptic('select'); }} />
      <h3 className="sec">{t('notifications')}</h3>
      {RKEYS.map(([k, label]) => (
        <div className="row" key={k}>
          <span className="grow">{t(label)}</span>
          <input type="time" className="time" aria-label={t(label)} value={p.rem[k].time} disabled={!p.rem[k].on} onChange={(e) => setRem(k, { time: e.target.value || p.rem[k].time })} />
          <GSwitch on={p.rem[k].on} label={t(label)} onChange={(on) => setRem(k, { on })} />
        </div>
      ))}
      <h3 className="sec">{t('haptics')}</h3>
      <div className="row"><span className="grow">{t('haptics')}</span><GSwitch on={p.haptics} label={t('haptics')} onChange={(v) => set('haptics', v)} /></div>
      {p.haptics && <div className="row"><Seg opts={[['light', t('light')], ['medium', t('medium')], ['strong', t('strong')]]} value={p.level} onChange={(v) => { set('level', v); setTimeout(() => haptic('button'), 30); }} /></div>}
      <h3 className="sec">{t('backup')}</h3>
      <Row title={t('exportData')} icon="up" onClick={() => exportData(s)} />
      <Row title={t('importData')} icon="down" onClick={() => fileRef.current.click()} />
      <input ref={fileRef} type="file" accept="application/json,.json" style={{ display: 'none' }} onChange={importFile} />
      <Row title={t('encryptBackup')} icon="lock" onClick={() => go('soon', null)} />
      <div style={{ height: 12 }} />
      <Row title={t('biometric')} icon="lock" onClick={() => go('soon', null)} />
      <Row title={t('deleteAll')} onClick={() => { haptic('warning'); if (window.confirm(t('deleteQ'))) { clearDrafts(); up((x) => ({ ...empty, prefs: x.prefs })); } }} />
          <small className="stamp">Moodys {STAMP}</small>
    </Page>
  );
}

/* ---------- Create form ---------- */
function Form({ title, ph, multi, onSave, back, draft }) {
  const { t } = useL();
  const [v, setV] = useState(() => (draft ? getDraft(draft) : ''));
  const cur = useRef(v), done = useRef(false);
  cur.current = v;
  // Unsent text is kept while typing and when the screen closes, and restored next time.
  useEffect(() => { if (!draft) return; const id = setTimeout(() => setDraft(draft, v), 400); return () => clearTimeout(id); }, [v]);
  useEffect(() => () => { if (draft && !done.current) setDraft(draft, cur.current); }, []);
  const P = { value: v, onChange: (e) => setV(e.target.value), placeholder: ph, 'aria-label': ph };
  return (
    <Page title={title} back={back} foot={<GBtn disabled={!v.trim()} onClick={() => { done.current = true; if (draft) setDraft(draft, ''); onSave(v.trim()); haptic('success'); back(); }}>{t('save')}</GBtn>}>
      {multi ? <textarea rows={9} {...P} /> : <input {...P} />}
    </Page>
  );
}

/* ---------- Glass tab bar with draggable lens ---------- */
const TABS = [['summary', 'summary'], ['do', 'plus'], ['browse', 'browse']];
function TabBar({ tab, setTab }) {
  const { t } = useL();
  const ref = useRef(), ind = useRef(), ov = useRef(), tint = useRef(), lens = useRef();
  const sp = useRef(), gsp = useRef(), rsp = useRef(), tgt = useRef(null), tabNow = useRef(tab), trav = useRef(null);
  const st = useRef({ x: 0, v: 0, g: 0, rec: 0 }), dims = useRef({ W: 0, w: 0, h: 56 });
  const drag = useRef({ mode: 0 });
  tabNow.current = tab;
  const [hot, setHot] = useState(tab);
  useEffect(() => { setHot(tab); }, [tab]);
  const btns = () => [...ref.current.querySelectorAll('button')];
  const slot = (i) => btns()[i].offsetLeft;
  const nearest = (cx) => { const bs = btns(), w = bs[0].offsetWidth; let n = 0, best = 1e9; bs.forEach((b, i) => { const dd = Math.abs(b.offsetLeft + w / 2 - cx); if (dd < best) { best = dd; n = i; } }); return n; };
  // One painter for the whole highlight. g = 0 is the static pill, g = 1 the glass lens: the same shape grows out of the
  // pill (no fade) and the blue labels are clipped to whichever shape is showing. rec is the landing recoil.
  const paint = () => {
    const { x, v, g, rec } = st.current;
    const s = Math.min(0.04, Math.abs(v) / 20000), gg = Math.max(0, Math.min(1.1, g)), a = Math.min(1, gg / 0.25);
    const sc = lerp(1, 82 / 62, gg) * (1 + 0.04 * rec), sx = sc * (1 + s), sy = sc * (1 - s * 0.3);   // the pill keeps its 103:56 ratio; speed only stretches it a few percent   // press: the pill grows 56 -> 78 px, still a pill
    ind.current.style.transform = `translateX(${x}px) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
    tint.current.style.opacity = 1 - a;
    lens.current.style.opacity = a;
    const { W, w } = dims.current, cx = x + w / 2, hw = (w * sx) / 2, hh = 31 * sy, T = 34 - hh;
    ov.current.style.clipPath = `inset(${T}px ${W - (cx + hw)}px ${T}px ${cx - hw}px round ${hh}px)`;
  };
  // The glass runs on its own spring (time based), so it always morphs back into the static pill over the same ~0.3 s,
  // however short the travel is: it never blinks off.
  const glass = (on, rise = 0.35) => {
    ref.current.classList.toggle('press', on);
    if (reduced()) { gsp.current.snap(on ? 100 : 0); return; }
    gsp.current.tune(on ? { T: rise, z: 0.66 } : { T: 0.32, z: 1 });
    gsp.current.to(on ? 100 : 0);
  };
  const recoil = () => { rsp.current.snap(45); rsp.current.to(0); };
  const travel = (x, pop) => {
    tgt.current = x;
    const x0 = st.current.x;
    trav.current = null;
    if (reduced()) { sp.current.snap(x); glass(false); return; }
    sp.current.snap(x0);
    if (Math.abs(x - x0) < 8) { glass(false); sp.current.to(x); recoil(); return; }
    trav.current = { x0, x1: x };
    glass(true, pop ? 0.18 : 0.35);
    sp.current.to(x, () => { trav.current = null; });
  };
  useEffect(() => {
    sp.current = makeSpring(0, (x, v) => {
      st.current.x = x; st.current.v = v;
      const T = trav.current;
      if (T) {
        const p = (x - T.x0) / (T.x1 - T.x0);
        if (!T.out && p >= 0.7) { T.out = true; glass(false); }      // start turning back while still moving
        if (!T.landed && p >= 0.98) { T.landed = true; recoil(); }   // one landing recoil
      }
      paint();
    }, { T: 0.35, z: 0.7, eps: 0.2 });
    gsp.current = makeSpring(0, (g) => { st.current.g = g / 100; paint(); }, { T: 0.35, z: 0.66, eps: 0.3 });
    rsp.current = makeSpring(0, (r) => { st.current.rec = r / 100; paint(); }, { T: 0.4, z: 0.55, eps: 0.3 });
    const measure = () => {
      const w = ind.current.offsetWidth, h = ind.current.offsetHeight;
      dims.current = { W: ref.current.clientWidth, w, h };
      setSquircle(tint.current, w, h, false); // G2 pill
    };
    measure();
    st.current.x = slot(tab); tgt.current = st.current.x;
    sp.current.snap(st.current.x); gsp.current.snap(0);
    const ro = new ResizeObserver(() => { measure(); if (drag.current.mode !== 1) { tgt.current = slot(tabNow.current); sp.current.snap(tgt.current); } });
    ro.observe(ref.current);
    return () => { ro.disconnect(); sp.current.stop(); gsp.current.stop(); rsp.current.stop(); };
  }, []);
  // a tab changed from elsewhere: plain move, no glass
  useEffect(() => { const x = slot(tab); if (tgt.current !== x && drag.current.mode === 0) { tgt.current = x; sp.current.snap(st.current.x); sp.current.to(x); } }, [tab]);
  const down = (e) => {
    const px = e.clientX - ref.current.getBoundingClientRect().left, { x } = st.current, w = dims.current.w;
    ref.current.setPointerCapture(e.pointerId);
    if (px >= x && px <= x + w) {
      // grab the pill where it was touched: it keeps that offset to the finger (no re-centering)
      drag.current = { mode: 1, grab: px - x, idx: nearest(x + w / 2), lx: px, lt: performance.now() };
      sp.current.stop(); st.current.v = 0; trav.current = null;
      glass(true);
    } else drag.current = { mode: 2, px, x0: e.clientX, moved: false };
  };
  const move = (e) => {
    const d = drag.current;
    if (d.mode === 2) {
      if (Math.abs(e.clientX - d.x0) <= 4) return;
      // moving anywhere on the bar picks the highlight up, centred under the finger
      const w0 = dims.current.w;
      Object.assign(d, { mode: 1, grab: w0 / 2, catch: true, idx: nearest(st.current.x + w0 / 2), lt: performance.now() });
      sp.current.stop(); trav.current = null; glass(true);
    }
    if (d.mode !== 1) return;
    const bs = btns(), w = dims.current.w, px = e.clientX - ref.current.getBoundingClientRect().left;
    const lo = Math.min(bs[0].offsetLeft, bs[2].offsetLeft), hi = Math.max(bs[0].offsetLeft, bs[2].offsetLeft);
    const now = performance.now(), raw = px - d.grab;
    // the pill stays inside the bar; past the ends the whole bar leans a few px instead (rubber band)
    const over = raw < lo ? raw - lo : raw > hi ? raw - hi : 0, goal = Math.max(lo, Math.min(hi, raw));
    ref.current.style.transition = 'none'; ref.current.style.translate = over ? `${Math.sign(over) * Math.min(6, Math.pow(Math.abs(over), 0.6))}px 0` : '';
    let nx = goal;
    if (d.catch) { nx = st.current.x + (goal - st.current.x) * 0.38; if (Math.abs(nx - goal) < 2) d.catch = false; }   // the pill glides to the finger instead of jumping
    st.current.v = ((nx - st.current.x) / Math.max(1, now - d.lt)) * 1000;
    st.current.x = nx; d.lt = now; paint();
    clearTimeout(d.still); d.still = setTimeout(() => { st.current.v = 0; paint(); }, 80);   // finger resting: no stretch
    const n = nearest(nx + w / 2);
    if (n !== d.idx) { d.idx = n; setHot(n); haptic('select'); }
  };
  const up = (e) => {
    const d = drag.current;
    drag.current = { mode: 0 };
    clearTimeout(d.still);
    ref.current.style.transition = 'translate 380ms cubic-bezier(0.25, 1.4, 0.35, 1)'; ref.current.style.translate = '';
    if (d.mode === 2) {
      if (d.moved || e.type === 'pointercancel') return;
      const n = nearest(d.px);
      if (n === tabNow.current) return;
      haptic('select'); setHot(n); setTab(n);
      travel(slot(n), true); // the glass pops in during the move and is gone again as the pill lands
      return;
    }
    if (d.mode !== 1) return;
    const n = nearest(st.current.x + dims.current.w / 2);
    setHot(n); if (n !== tabNow.current) setTab(n);
    travel(slot(n), false); // released from a hold: the glass is already there and settles as it arrives
  };
  return (
    <nav className="tabs" role="tablist" ref={ref} data-lock="" data-tone-host="" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <Glass className="bar" level="regular" ab af={0.2} magnetic={false} />
      {TABS.map(([k, ic], i) => (
        <button key={k} role="tab" data-h="none" aria-selected={hot === i} onClick={(e) => { if (e.detail === 0) setTab(i); }}><Icon n={ic} />{t(k)}</button>
      ))}
      <div className="ov" ref={ov} aria-hidden="true">{TABS.map(([k, ic]) => <span key={k} className="tb"><Icon n={ic} />{t(k)}</span>)}</div>
      <div className="ind" ref={ind}><div className="pill"><div className="tint" ref={tint} /><Glass innerRef={lens} className="lens" level="interactive" ab af={0.2} noblur pill magnetic={false} /></div></div>
    </nav>
  );
}

export default function App() {
  const [s, up, { saveError, retry }] = useStore();
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(0);
  const [mood, setMood] = useState(false);
  const moodRef = useRef(false), moodClose = useRef(null);
  moodRef.current = mood;
  const [splash, setSplash] = useState(true);
  const [tab, setTab] = useState(0);
  const [stack, setStack] = useState([]);
  const p = s.prefs;
  const t = useMemo(() => makeT(p.lang), [p.lang]), loc = localeOf(p.lang);

  // Navigation is instant: no transitions between screens.
  const go = (r, key, pre) => { if (pre) pre(); setStack((a) => [...a, { r, key }]); };
  const back = () => setStack((a) => a.slice(0, -1));
  const changeTab = (i) => { if (i === tab) return; haptic('nav'); setTab(i); };

  useEffect(() => {
    const m = matchMedia('(prefers-color-scheme: dark)');
    const ap = () => { document.documentElement.dataset.theme = p.theme === 'system' ? (m.matches ? 'dark' : 'light') : p.theme; };
    ap(); m.addEventListener('change', ap);
    return () => m.removeEventListener('change', ap);
  }, [p.theme]);
  useEffect(() => { document.documentElement.lang = p.lang; document.documentElement.dir = p.lang === 'ar' ? 'rtl' : 'ltr'; }, [p.lang]);
  useEffect(() => { setHapticPrefs({ on: p.haptics, level: p.level }); }, [p.haptics, p.level]);
  useEffect(() => { setFx(p.fx); }, [p.fx]);
  useEffect(() => { setBlur(p.blur ?? 1); }, [p.blur]);
  const del = (upd, k, id) => {
    const i = s[k].findIndex((y) => y.id === id);
    if (i < 0) return;
    const item = s[k][i];
    upd((x) => ({ ...x, [k]: x[k].filter((y) => y.id !== id) }));
    clearTimeout(toastTimer.current);
    const hide = () => { setToast((x) => (x ? { ...x, out: true } : x)); toastTimer.current = setTimeout(() => setToast(null), 240); };
    setToast({ undo: () => { upd((x) => (x[k].some((y) => y.id === id) ? x : { ...x, [k]: [...x[k].slice(0, i), item, ...x[k].slice(i)] })); clearTimeout(toastTimer.current); hide(); haptic('select'); } });
    toastTimer.current = setTimeout(hide, 5000);
  };
  useEffect(() => { syncReminders(p.rem, t); }, [JSON.stringify(p.rem), p.lang]);

  // Back gesture / button: close the mood modal if it is open, otherwise leave the current screen. No animation.
  useEffect(() => { Back.setActive({ active: stack.length > 0 || mood }).catch(() => {}); }, [stack.length, mood]);
  useEffect(() => {
    const subs = [];
    try {
      Back.addListener('backCommit', () => {
        if (moodRef.current) { if (moodClose.current) moodClose.current(); return; }
        haptic('nav'); setStack((a2) => a2.slice(0, -1));
      }).then((h) => subs.push(h)).catch(() => {});
    } catch {}
    return () => subs.forEach((h) => h.remove());
  }, []);

  const q = { s, up, back, go };
  const add = (k, v) => up((x) => ({ ...x, [k]: [{ id: uid(), day: dayKey(), at: Date.now(), ...v }, ...x[k]] }));
  const screens = {
    zen: () => <Zen {...q} />, mood: () => <Mood {...q} />, steps: () => <Steps {...q} />, diary: () => <Diary {...q} />, habits: () => <Habits {...q} />,
    tasks: () => <Tasks {...q} />, calendar: () => <Cal {...q} />, settings: () => <Settings {...q} />, lang: () => <Language {...q} />, soon: () => <Soon {...q} />,
    newHabit: () => <Form title={t('createHabit')} ph={t('habitName')} back={back} draft="habit" onSave={(name) => add('habits', { name, done: [] })} />,
    newTask: () => <Form title={t('createTask')} ph={t('newTask')} back={back} draft="task" onSave={(title) => add('tasks', { title, done: false })} />,
    newDiary: () => <Form title={t('writeDiary')} ph={t('writeHere')} multi back={back} draft="diary" onSave={(text) => add('diary', { text })} />,
  };
  const top = stack[stack.length - 1];

  return (
    <Ctx.Provider value={{ t, loc, del, openMood: () => setMood(true) }}>
      <div className="shell" onClickCapture={(e) => { const b = e.target.closest('button:not(:disabled)'); if (b && b.dataset.h !== 'none') haptic(b.dataset.h || 'button'); }}>
        <div className="tabpage" key={tab}>{[<Summary {...q} />, <DoPage {...q} />, <Browse {...q} />][tab]}</div>
        <TabBar key={p.lang} tab={tab} setTab={changeTab} />
        {top && <div className="pushed" key={stack.length + top.r}>{screens[top.r]()}</div>}
        {saveError && <div className="toast err" role="alert"><span>{t('saveFail')}</span><button onClick={retry}>{t('retry')}</button></div>}
        {splash && <Splash onDone={() => setSplash(false)} />}
        {mood && <MoodModal up={up} go={go} closeRef={moodClose} onDone={() => setMood(false)} />}
        {!saveError && toast && <div className={'toast' + (toast.out ? ' out' : '')} role="status"><span>{t('deleted')}</span><button onClick={toast.undo}>{t('undo')}</button></div>}
      </div>
    </Ctx.Provider>
  );
}
