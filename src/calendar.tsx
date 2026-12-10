import { useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { usePop } from './controls';
import { Glass } from './glass';
import { haptic } from './haptics';
import Icon from './Icon';
import { dayKey } from './store';
import { GBtn, dur, useL } from './ui';

type Mark = 'm' | 'h' | 'z' | 'd';
export interface Data {
  moods: { day: string; mood?: string }[]; zen: { day: string; sec: number }[]; diary: { day: string }[];
  habits: { name: string; done: string[] }[]; steps: Record<string, number>;
}

// First day of the week for the language: 0 = Sunday ... 6 = Saturday.
const firstDay = (loc: string) => {
  try {
    const l = new Intl.Locale(loc) as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } };
    return ((l.getWeekInfo?.() ?? l.weekInfo)?.firstDay ?? 7) % 7;
  } catch { return 0; }
};

function dayLines(s: Data, day: string, t: (k: string) => string, loc: string) {
  const moods = s.moods.filter((x) => x.day === day).map((x) => x.mood).join(', ');
  const zen = s.zen.filter((x) => x.day === day).reduce((a, x) => a + x.sec, 0);
  const diary = s.diary.filter((x) => x.day === day).length;
  const habits = s.habits.filter((h) => h.done.includes(day)).map((h) => h.name).join(', ');
  const steps = s.steps[day] || 0;
  const n = (v: number) => v.toLocaleString(loc);
  return [moods && `${t('mood')}: ${moods}`, zen && `${t('zen')}: ${dur(zen, loc)}`, diary && `${t('diary')}: ${n(diary)}`, habits && `${t('habits')}: ${habits}`, steps && `${t('steps')}: ${n(steps)}`].filter((x): x is string => !!x);
}

/* ---------- History calendar ---------- */
// A day opens as a floating panel that grows out of the tapped date. The date itself, and the rest of the calendar,
// stay exactly where they are.
function DayPanel({ day, anchor, lines, onClose }: { day: string; anchor: { cx: number; cy: number }; lines: string[]; onClose: () => void }) {
  const { t, loc } = useL();
  const ref = useRef<HTMLElement>(null), body = useRef<HTMLDivElement>(null), closeRef = useRef<() => void>();
  usePop({ ref, bodyRef: body, anchor, closeRef, onClose });
  return createPortal(
    <div className="scrim" onClick={() => closeRef.current && closeRef.current()}>
      <Glass innerRef={ref} className="sheet" r={75} level="thick" ab live magnetic={false} onClick={(e: MouseEvent) => e.stopPropagation()}>
        <div ref={body}>
          <h3 className="sh">{new Date(day + 'T00:00').toLocaleDateString(loc, { dateStyle: 'full' })}</h3>
          {lines.length ? lines.map((l) => <div key={l} className="line">{l}</div>) : <small>{t('nothing')}</small>}
          <GBtn onClick={() => closeRef.current && closeRef.current()}>{t('close')}</GBtn>
        </div>
      </Glass>
    </div>, document.body);
}
const DOT: Record<Mark, Mark> = { m: 'm', h: 'h', z: 'z', d: 'd' };
function useMarks(s: Data) {
  return useMemo(() => {
    const o: Record<string, Set<Mark>> = {};
    const add = (d: string, k: Mark) => { (o[d] = o[d] || new Set()).add(k); };
    s.moods.forEach((x) => add(x.day, 'm')); s.habits.forEach((h) => h.done.forEach((d) => add(d, 'h')));
    s.zen.forEach((x) => add(x.day, 'z')); s.diary.forEach((x) => add(x.day, 'd'));
    return o;
  }, [s.moods, s.habits, s.zen, s.diary]);
}
// Month calendar. In a Summary card (fill) it adapts to the space it is given: the rows share the height, so nothing
// overflows or gets cut off at any card size.
function MonthGrid({ s, fill }: { s: Data; fill?: boolean }) {
  const { t, loc } = useL();
  const now = new Date();
  const [m, setM] = useState(new Date(now.getFullYear(), now.getMonth(), 1));
  const [dir, setDir] = useState(0);
  const [panel, setPanel] = useState<{ day: string; cx: number; cy: number } | null>(null);
  const x0 = useRef<number | null>(null);
  const y = m.getFullYear(), mo = m.getMonth();
  const mk = useMarks(s), fd = firstDay(loc);
  const KN: Record<Mark, string> = { m: t('mood'), h: t('habits'), z: t('zen'), d: t('diary') };
  const first = (new Date(y, mo, 1).getDay() - fd + 7) % 7, days = new Date(y, mo + 1, 0).getDate();
  const cells = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => dayKey(new Date(y, mo, i + 1)))];
  const go = (d: number) => { setDir(d); setM(new Date(y, mo + d, 1)); haptic('select'); };
  const wd = (i: number) => new Intl.DateTimeFormat(loc, { weekday: 'narrow' }).format(new Date(2023, 0, 1 + ((i + fd) % 7)));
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
      <div className="cal" key={y * 12 + mo} data-slide={dir} style={{ '--rows': rows } as CSSProperties}
        onPointerDown={(e) => { x0.current = e.clientX; }}
        onPointerUp={(e) => { if (x0.current != null) { const dx = e.clientX - x0.current; if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1); } x0.current = null; }}>
        {cells.map((d, i) => d ? (
          <button key={i} data-h="select" className={'day' + (d === today ? ' today' : '') + (panel && panel.day === d ? ' open' : '')}
            aria-label={new Date(d + 'T00:00').toLocaleDateString(loc, { dateStyle: 'full' }) + ([...(mk[d] || [])].length ? ': ' + [...mk[d]!].map((k) => KN[k]).join(', ') : '')}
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
function WeekStrip({ s }: { s: Data }) {
  const { loc } = useL();
  const mk = useMarks(s), now = new Date(), today = dayKey(now);
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() - firstDay(loc) + 7) % 7));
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

export { dayLines, DayPanel, useMarks, MonthGrid, WeekStrip };
