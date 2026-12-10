import { Fragment, useEffect, useMemo, useRef, useState, type ComponentProps, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { GSlider, Popover } from './controls';
import { Glass, pull, unpull } from './glass';
import { haptic } from './haptics';
import Icon from './Icon';
import { MiniShape, moodK } from './MoodShape';
import { dayKey, uid } from './store';
import { Empty, GBtn, GCircle, Page, Row, Swap, dur as fmtDur, useL, when, type Up } from './ui';

type IconName = ComponentProps<typeof Icon>['n'];
type Go = (id: string, key: string | null) => void;
type Stamp = { id: string; at: number };
type DoData = {
  zen: (Stamp & { day: string; sec: number })[];
  moods: (Stamp & { k?: number; v?: number; mood?: string; note?: string })[];
  diary: (Stamp & { text?: string })[];
};

/* ---------- Do: the workplace (2-column bento, empty by default) ---------- */
const DOABLE: [string, IconName, string][] = [['zen', 'zen', 'zen'], ['habit', 'habit', 'habits'], ['task', 'task', 'tasks'], ['diary', 'diary', 'diary'], ['mood', 'mood', 'mood']];

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const fmtTime = (at: number, loc: string) => new Date(at).toLocaleTimeString(loc, { hour: 'numeric', minute: '2-digit' });
const dayHead = (at: number, t: (k: string) => string, loc: string) => {
  const d = dayKey(new Date(at)), n = new Date();
  if (d === dayKey(n)) return t('today');
  if (d === dayKey(new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1))) return t('yday');
  return new Date(at).toLocaleDateString(loc, { weekday: 'long', month: 'short', day: 'numeric' });
};
// Do is the shortcut screen: + adds an activity, and the cards are a history of what you did
// (Zen 3 min, 4:37 PM / State of Mind Pleasant, 5:21 PM ...). Statistics live in Summary.
function DoPage({ s, go }: { s: DoData; go: Go }) {
  const { t, loc, openMood } = useL();
  const [sheet, setSheet] = useState(false);
  const [view, setView] = useState('root');
  const [hot, setHot] = useState<string | null>(null);
  const closeRef = useRef<() => void>(), drag = useRef<{ y0: number; on: boolean } | null>(null), skip = useRef(false), hotRef = useRef<string | null>(null), pending = useRef<(() => void) | null>(null), holding = useRef(false);
  // two parents and one standalone option; opening a parent shows only its options (no back button, the menu resizes)
  const GROUPS: Record<string, { icon: IconName; title: string; items: [string, IconName, string][] }> = {
    mind: { icon: 'mood', title: t('grpMind'), items: [['mood', 'mood', t('mood')], ['zen', 'zen', t('zen')]] },
    plan: { icon: 'habit', title: t('grpPlan'), items: [['habit', 'habit', t('createHabit')], ['task', 'task', t('createTask')]] },
  };
  const ACT: Record<string, () => void> = { mood: () => openMood(), zen: () => go('zen', null), diary: () => go('newDiary', null), habit: () => go('newHabit', null), task: () => go('newTask', null) };
  // choosing closes the menu first (it returns into the button), then the chosen screen opens
  const pick = (k: string) => { pending.current = ACT[k]; if (closeRef.current) closeRef.current(); };
  const show = (v: string) => { setView(v); haptic('select'); };
  const activate = (k: string) => (GROUPS[k] ? show(k) : pick(k));
  const kb = (k: string) => (e?: MouseEvent) => { if (e?.detail === 0) activate(k); }; // keyboard / switch access; touch and mouse act on release
  const leaf = (k: string, icon: IconName, title: string) => <Row key={k} pick={k} plain cls={hot === k ? 'hot' : ''} title={title} icon={icon} onClick={kb(k) as () => void} />;
  // Hold and release: press the plus and pull down (or press inside the open menu), slide over an option, release to pick it.
  // Release inside the menu but off an option does nothing; drag out of the menu and release to cancel.
  const track = (e: PointerEvent) => {
    const el = document.elementFromPoint(e.clientX, e.clientY), hit = el && el.closest<HTMLElement>('[data-pick], [data-parent]');
    const k = hit ? (hit.dataset.pick || hit.dataset.parent || null) : null;
    if (k !== hotRef.current) { hotRef.current = k; setHot(k); if (k) haptic('select'); }
    const pop = document.querySelector<HTMLElement>('.popover');
    if (pop) pull(pop, e); // magnetic: the menu leans toward the finger while it is held
  };
  const finish = (e: PointerEvent, cancelled: boolean) => {
    const pop = document.querySelector<HTMLElement>('.popover');
    let inside = false;
    if (pop) { const r = pop.getBoundingClientRect(); inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; unpull(pop); }
    const k = hotRef.current;
    hotRef.current = null; setHot(null);
    if (cancelled) return;
    if (k) activate(k);
    else if (!inside && closeRef.current) closeRef.current();
  };
  const down = (e: PointerEvent) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { y0: e.clientY, on: false }; };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (!d.on && !sheet && e.clientY - d.y0 > 14) { d.on = true; setSheet(true); haptic('toggle', true); }
    if (d.on) track(e);
  };
  const up2 = (e: PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d || !d.on) return;
    skip.current = true; setTimeout(() => { skip.current = false; }, 80);
    finish(e, e.type === 'pointercancel');
  };
  const pdown = (e: PointerEvent) => { e.currentTarget.setPointerCapture(e.pointerId); holding.current = true; track(e); };
  const pmove = (e: PointerEvent) => { if (holding.current) track(e); };
  const pup = (e: PointerEvent) => { if (!holding.current) return; holding.current = false; finish(e, e.type === 'pointercancel'); };
  const acts = useMemo(() => ([
    ...s.zen.map((z) => ({ id: 'z' + z.id, at: z.at, kind: 'zen' as const, z })),
    ...s.moods.map((m) => ({ id: 'm' + m.id, at: m.at, kind: 'mood' as const, m })),
    ...s.diary.map((d) => ({ id: 'd' + d.id, at: d.at, kind: 'diary' as const, d })),
  ]).filter((x) => x.at).sort((p, q) => q.at - p.at).slice(0, 60), [s.zen, s.moods, s.diary]);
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
        let icon: IconName = 'diary', title: string, sub: string | undefined, lead: ReactNode, to: () => void;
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

const FEATURES: [string, IconName][] = [['zen', 'zen'], ['mood', 'mood'], ['steps', 'steps'], ['diary', 'diary'], ['habits', 'habit'], ['tasks', 'task'], ['calendar', 'calendar'], ['settings', 'settings']];
function Browse({ go }: { go: Go }) {
  const { t, openMood } = useL();
  const [q, setQ] = useState('');
  const list = FEATURES.filter(([id]) => t(id).toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Page title={t('browse')}>
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('search')} aria-label={t('search')} />
      {!list.length && <Empty t={t('noResults')} />}
      {list.map(([id, ic]) => <Row key={id} flip={id} title={t(id)} icon={ic} vtKey={'row-' + id} onClick={() => (id === 'mood' ? openMood() : go(id, 'row-' + id))} />)}
    </Page>
  );
}

/* ---------- Zen ---------- */
function Zen({ s, up, back }: { s: DoData; up: Up<DoData>; back: () => void }) {
  const { t, loc, del } = useL();
  const [dur, setDur] = useState(5); // minutes: any value from 1 to 60
  const [end, setEnd] = useState<number | null>(null);
  const [left, setLeft] = useState(0);
  const run = end !== null;
  const stop = () => {
    const sec = dur * 60 - left;
    if (sec >= 5) { up((x) => ({ ...x, zen: [{ id: uid(), day: dayKey(), at: Date.now(), sec }, ...x.zen] })); haptic('success'); }
    setEnd(null); setLeft(0);
  };
  useEffect(() => { if (!run) return; const id = setInterval(() => setLeft(Math.max(0, Math.ceil((end! - Date.now()) / 1000))), 250); return () => clearInterval(id); }, [run, end]);
  useEffect(() => { if (run && left === 0) stop(); }, [left, run]);
  const phase = run ? Math.floor((dur * 60 - left) / 4) : -1;
  useEffect(() => { if (phase >= 0) haptic('select'); }, [phase]);
  const start = () => { setLeft(dur * 60); setEnd(Date.now() + dur * 60000); };
  const secs = run ? left : dur * 60;
  const set = (n: number) => setDur(Math.max(1, Math.min(60, n)));
  return (
    <Page title={t('zen')} back={back} cls="zenpage" foot={run ? <GBtn onClick={stop}>{t('stop')}</GBtn> : <GBtn onClick={start}>{t('start')}</GBtn>}>
      <div className="zenmain">
        <div className={'zring' + (run ? ' on' : '')}>
          <div className="zdisc" aria-hidden="true" />
          <div className="ztime" aria-live="off">{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</div>
        </div>
        <div className="zphase" aria-live="polite"><Swap id={run ? 'p' + (phase % 2) : 'idle'}>{run ? t(phase % 2 === 0 ? 'breatheIn' : 'breatheOut') : t('zenLen')}</Swap></div>
        {!run && (
          <div className="zset">
            <GCircle icon="minus" label="-1" onClick={() => { set(dur - 1); haptic('select'); }} />
            <GSlider value={dur - 1} max={59} label={t('zenLen')} text={`${dur} ${t('min')}`} onChange={(n) => { set(n + 1); haptic('slider'); }} />
            <GCircle icon="plus" label="+1" onClick={() => { set(dur + 1); haptic('select'); }} />
          </div>
        )}
      </div>
      {!run && (
        <>
          {s.zen.length > 0 && <h3 className="sec">{t('zen')}</h3>}
          {s.zen.map((z) => <Row key={z.id} flip={z.id} title={fmtDur(z.sec, loc)} sub={when(z.at, loc)} onDel={() => del(up, 'zen', z.id)} />)}
        </>
      )}
    </Page>
  );
}

export { DOABLE, lerp, fmtTime, dayHead, DoPage, FEATURES, Browse, Zen };
