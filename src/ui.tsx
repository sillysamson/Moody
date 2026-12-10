import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { exitAnim, useFlip, useRubber } from './fx';
import { Glass } from './glass';
import Icon from './Icon';

type IconName = ComponentProps<typeof Icon>['n'];

export type Up<T> = (fn: (x: T) => T) => void;
type L = { t: (k: string) => string; tn: (k: string, n: number) => string; loc: string; openMood: () => void; del: <T>(up: Up<T>, key: string, id: string) => void };
const Ctx = createContext<L>({ t: (k) => k, tn: (k) => k, loc: 'en', openMood: () => {}, del: () => {} });
const useL = () => useContext(Ctx);
const when = (at: number | string, loc: string) => new Date(at).toLocaleString(loc);
const dur = (sec: number, loc: string) => { const f = (v: number, unit: string) => new Intl.NumberFormat(loc, { style: 'unit', unit, unitDisplay: 'narrow' }).format(v); return `${f(Math.floor(sec / 60), 'minute')} ${f(sec % 60, 'second')}`; };

/* ---------- shared bits ---------- */
type PageProps = { title: ReactNode; back?: () => void; right?: ReactNode; cls?: string; foot?: ReactNode; children?: ReactNode };
function Page({ title, back, right, cls = '', foot, children }: PageProps) {
  const { t } = useL();
  const ref = useRef<HTMLDivElement>(null), bodyRef = useRef<HTMLDivElement>(null);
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
type RowProps = {
  title: ReactNode; sub?: ReactNode; icon?: IconName; left?: ReactNode; right?: ReactNode; onClick?: () => void; onDel?: () => void;
  clamp?: boolean; vtKey?: string; cls?: string; pick?: string; parent?: string; plain?: boolean; flip?: string;
};
const Row = ({ title, sub, icon, left, right, onClick, onDel, clamp, vtKey, cls, pick, parent, plain, flip }: RowProps) => {
  const { t } = useL();
  const ref = useRef<HTMLDivElement>(null);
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
const Check = ({ on, label, onClick }: { on: boolean; label: string; onClick?: () => void }) => (
  <button role="checkbox" aria-checked={on} aria-label={label} className={'check' + (on ? ' on' : '')} onClick={onClick}>{on && <Icon n="check" size={18} />}</button>
);
const Empty = ({ t }: { t: ReactNode }) => <p className="muted">{t}</p>;
// Crossfade with blur: the old label blurs out while the new one blurs in.
function Swap({ id, children }: { id: string; children?: ReactNode }) {
  const prev = useRef({ id, node: children });
  const [out, setOut] = useState<{ id: string; node: ReactNode } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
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
type BtnProps = ComponentProps<typeof Glass> & { small?: boolean };
const GBtn = ({ children, ...p }: BtnProps) => <Glass as="button" className="btn" a={24} ab magnetic {...p}>{typeof children === 'string' ? <Swap id={children}>{children}</Swap> : children}</Glass>;
const GCircle = ({ icon, label, small, className = '', ...p }: BtnProps & { icon: IconName; label: string }) => (
  <Glass as="button" className={'gbtn round' + (small ? ' sm' : '') + ' ' + className} level="thin" magnetic aria-label={label} {...p}><Icon n={icon} /></Glass>
);
// Text pill: when the label changes the text blurs across and the pill grows or shrinks to fit.
function GPill({ children, small, className = '', ...p }: BtnProps) {
  const text = Array.isArray(children) ? children.join('') : String(children);
  const m = useRef<HTMLSpanElement>(null);
  const [w, setW] = useState<number | null>(null);
  const measure = () => { if (m.current) setW(m.current.offsetWidth); };
  useLayoutEffect(measure, [text]);
  useEffect(() => { document.fonts?.ready.then(measure); }, []); // the first measure may use the fallback font
  return (
    <Glass as="button" className={'gbtn pillb' + (small ? ' sm' : '') + ' ' + className} level="thin" magnetic {...p}>
      <span className="swm" ref={m} aria-hidden="true">{text}</span>
      <span className="swx" style={w == null ? undefined : { width: w }}><Swap id={text}>{text}</Swap></span>
    </Glass>
  );
}
// Segmented control: one selection pill slides between the options.
function Seg<V extends string | number>({ opts, value, onChange }: { opts: [V, string][]; value: V; onChange: (v: V) => void }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<{ x: number; w: number } | null>(null);
  const sig = opts.map((o) => o[1]).join('|');
  const measure = () => { const b = ref.current && ref.current.querySelector<HTMLElement>('[aria-pressed="true"]'); if (b) setPos({ x: b.offsetLeft, w: b.offsetWidth }); };
  useLayoutEffect(measure, [value, sig]);
  useEffect(() => {
    document.fonts?.ready.then(measure);
    const ro = new ResizeObserver(measure); // the options can change width (a card resized, a language switched)
    ro.observe(ref.current!);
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

export { Ctx, useL, when, dur, Page, Row, Check, Empty, Swap, GBtn, GCircle, GPill, Seg };
