import { useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { MonthGrid, WeekStrip, type Data } from './calendar';
import { reduced, useFlip } from './fx';
import { Glass } from './glass';
import { haptic } from './haptics';
import Icon from './Icon';
import { MiniShape, moodK } from './MoodShape';
import { STEPS_AVAILABLE } from './steps';
import { inPeriod, type Period } from './store';
import { Empty, GCircle, GPill, Page, Row, Seg, Swap, useL, type Up } from './ui';

type Key = 'zen' | 'mood' | 'steps' | 'diary' | 'calendar';
type Card = { k: Key; p: Period; w?: number; h?: number };
type Size = { k: Key; w: number; h: number };
type SumData = Data & { cards: Card[]; moods: { k?: number; v?: number }[] };

/* ---------- Summary ---------- */
const KICON = { zen: 'zen', mood: 'mood', steps: 'steps', diary: 'diary', calendar: 'calendar' } as const;
const KEYS: Key[] = ['zen', 'mood', 'steps', 'diary', 'calendar'];
const PER: [Period, string][] = [['day', 'day'], ['week', 'week'], ['month', 'month']];
const LBL: Record<Period, string> = { day: 'today', week: 'last7', month: 'last30' };

function stat(k: Key, s: SumData, p: Period, t: (k: string) => string, loc: string, tn: (k: string, n: number) => string) {
  const n = (v: number) => v.toLocaleString(loc);
  if (k === 'zen') {
    const z = s.zen.filter((x) => inPeriod(x.day, p));
    return [`${n(Math.round(z.reduce((a, x) => a + x.sec, 0) / 60))} ${t('min')}`, `${n(z.length)} ${tn('sessions', z.length)}`];
  }
  if (k === 'mood') {
    const m = s.moods.filter((x) => inPeriod(x.day, p));
    return [m.length ? m[0].mood : '—', `${n(m.length)} ${tn('checkins', m.length)}`];
  }
  if (k === 'steps') {
    if (!STEPS_AVAILABLE) return ['—', t('notSet')];
    return [Object.entries(s.steps).filter(([d]) => inPeriod(d, p)).reduce((a, [, v]) => a + v, 0).toLocaleString(loc), t('steps')];
  }
  const e = s.diary.filter((x) => inPeriod(x.day, p)).length;
  return [n(e), tn('entries', e)];
}

// Summary: a 4 x 6 grid. Every card can be any size from 1x1 to 4x6; in edit mode drag the corner handle to resize
// (the card snaps to grid cells), drag the card to reorder it, and tap the badge to remove it.
const SIZE0: Record<Key, [number, number]> = { mood: [2, 2], zen: [2, 2], diary: [2, 2], steps: [2, 2], calendar: [4, 2] };
const cardSize = (c: Card): [number, number] => { const d = SIZE0[c.k] || [2, 2]; return [Math.max(1, Math.min(4, Number(c.w) || d[0])), Math.max(1, Math.min(6, Number(c.h) || d[1]))]; };
const ResizeGlyph = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 14v6h-6M4 10V4h6M20 20l-7-7M4 4l7 7" /></svg>;
function Summary({ s, up }: { s: SumData; up: Up<SumData> }) {
  const { t, tn, loc } = useL();
  const [edit, setEdit] = useState(false);
  const [sz, setSz] = useState<Size | null>(null);        // live size while resizing: { k, w, h }
  const szRef = useRef<Size | null>(null), gridRef = useRef<HTMLDivElement>(null);
  const rz = useRef<{ k: Key; cr: DOMRect; gap: number; rh: number; cw: number } | null>(null);
  const dg = useRef<{ k: Key; x0: number; y0: number; on: boolean; el: HTMLElement } | null>(null);
  useFlip(gridRef);
  const setCards = (f: (c: Card[]) => Card[]) => up((x) => ({ ...x, cards: f(x.cards) }));
  const rest = KEYS.filter((k) => !s.cards.some((c) => c.k === k));
  const rtl = document.documentElement.dir === 'rtl';
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

  const startResize = (e: PointerEvent<HTMLElement>, c: Card, [w, h]: [number, number]) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const card = e.currentTarget.closest('.sc')!, grid = card.parentElement!, gr = grid.getBoundingClientRect(), cs = getComputedStyle(grid);
    const gap = parseFloat(cs.columnGap) || 10, rh = parseFloat(cs.gridAutoRows) || 90, cr = card.getBoundingClientRect();
    rz.current = { k: c.k, cr, gap, rh, cw: (gr.width - 3 * gap) / 4 };
    szRef.current = { k: c.k, w, h }; setSz(szRef.current);
  };
  const moveResize = (e: PointerEvent) => {
    const r = rz.current;
    if (!r) return;
    const dx = rtl ? r.cr.right - e.clientX : e.clientX - r.cr.left;
    const w = clamp(Math.round((dx + r.gap) / (r.cw + r.gap)), 1, 4), h = clamp(Math.round((e.clientY - r.cr.top + r.gap) / (r.rh + r.gap)), 1, 6);
    if (w !== szRef.current?.w || h !== szRef.current?.h) { szRef.current = { k: r.k, w, h }; setSz(szRef.current); haptic('select'); }
  };
  const endResize = () => {
    const f = szRef.current; rz.current = null; szRef.current = null; setSz(null);
    if (f) setCards((x) => x.map((y) => (y.k === f.k ? { ...y, w: f.w, h: f.h } : y)));
  };
  const keyResize = (e: KeyboardEvent, c: Card, [w, h]: [number, number]) => {
    const d = ({ ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] } as Record<string, [number, number]>)[e.key];
    if (!d) return;
    e.preventDefault();
    const nw = clamp(w + (rtl ? -d[0] : d[0]), 1, 4), nh = clamp(h + d[1], 1, 6);
    setCards((x) => x.map((y) => (y.k === c.k ? { ...y, w: nw, h: nh } : y)));
  };
  // reorder: drag a card in edit mode; it follows the finger and lands in the slot of the card it is dropped on
  const startDrag = (e: PointerEvent<HTMLElement>, c: Card) => {
    if (!edit || (e.target as Element).closest('button')) return;
    dg.current = { k: c.k, x0: e.clientX, y0: e.clientY, on: false, el: e.currentTarget };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const moveDrag = (e: PointerEvent) => {
    const d = dg.current;
    if (!d) return;
    const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
    if (!d.on && Math.hypot(dx, dy) > 8) { d.on = true; d.el.classList.add('dragging'); d.el.style.transition = 'none'; haptic('toggle', true); }
    if (d.on) d.el.style.translate = `${dx}px ${dy}px`;
  };
  const endDrag = (e: PointerEvent) => {
    const d = dg.current;
    dg.current = null;
    if (!d || !d.on) return;
    d.el.style.pointerEvents = 'none';
    const hit = document.elementFromPoint(e.clientX, e.clientY), tgt = hit && hit.closest<HTMLElement>('.sc');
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
  const cyc = (c: Card) => setCards((x) => x.map((y) => (y.k === c.k ? { ...y, p: PER[(PER.findIndex((q) => q[0] === y.p) + 1) % 3][0] } : y)));

  return (
    <Page title={t('summary')} cls="sumpage" right={<GPill onClick={() => setEdit(!edit)}>{edit ? t('done') : t('edit')}</GPill>}>
      {!s.cards.length && <Empty t={t('noCards')} />}
      <div className="sgwrap">
      {edit && <div className="slots" aria-hidden="true">{Array.from({ length: 24 }, (_, i) => <i key={i} className="slot" />)}</div>}
      <div className="sgrid" ref={gridRef}>
        {s.cards.filter((c) => c && SIZE0[c.k]).map((c, i) => {
          const [w, h] = sz && sz.k === c.k ? [sz.w, sz.h] : cardSize(c);
          const name = c.k === 'calendar' ? t('calendar') : t(c.k);
          const stat1 = c.k === 'calendar' ? null : stat(c.k, s, c.p, t, loc, tn);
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
                  <Swap id={c.p + stat1?.[0]}><span className="big">{stat1?.[0]}</span>{h >= 2 && <small>{stat1?.[1]} · {t(LBL[c.p])}</small>}</Swap>
                </div>
                {showSeg && <Seg opts={PER.map(([p, l]) => [p, t(l)])} value={c.p} onChange={(p) => setCards((x) => x.map((y) => (y.k === c.k ? { ...y, p } : y)))} />}
              </>
            );
          }
          return (
            <div key={c.k} data-flip={c.k} className={'card sc rise' + (edit ? ' shake' : '') + (c.k === 'mood' && h >= 2 && s.moods[0] ? ' has-shape' : '')} data-size={`${w}x${h}`}
              style={{ gridColumn: `span ${w}`, gridRow: `span ${h}`, '--n': i, '--d': `${-i * 47}ms`, '--tm': `${130 + (i % 3) * 25}ms` } as CSSProperties}
              onPointerDown={(e) => startDrag(e, c)} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag}
              onClick={(e) => { if (!edit && c.k !== 'calendar' && !showSeg && !(e.target as Element).closest('button')) cyc(c); }}>
              <div className="top">
                <span className="name"><Icon n={KICON[c.k]} />{w >= 2 && <span className="nm">{name}</span>}</span>
                {edit && <GCircle small icon="minus" label={t('a_rm')} onClick={(e: MouseEvent<HTMLElement>) => { const el = e.currentTarget.closest('.sc')!; if (el.animate && !reduced()) el.animate([{ opacity: 1, scale: '1' }, { opacity: 0, scale: '0.8' }], { duration: 220, easing: 'ease-in', fill: 'forwards' }).finished.then(() => setCards((x) => x.filter((y) => y.k !== c.k))); else setCards((x) => x.filter((y) => y.k !== c.k)); }} />}
              </div>
              {body}
              {edit && (
                <Glass as="button" className="rzh" level="interactive" ab magnetic aria-label={`${t('a_resize')} ${w} x ${h}`} onKeyDown={(e: KeyboardEvent) => keyResize(e, c, [w, h])}
                  onPointerDown={(e: PointerEvent<HTMLElement>) => startResize(e, c, [w, h])} onPointerMove={moveResize} onPointerUp={endResize} onPointerCancel={endResize}><ResizeGlyph /></Glass>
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

export { KICON, KEYS, PER, LBL, stat, Summary };
