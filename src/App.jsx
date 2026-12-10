import { Fragment, createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { clearDrafts, dayKey, empty, getDraft, inPeriod, setDraft, uid, useStore } from './store';
import { STEPS_AVAILABLE } from './steps';
import { haptic, setHapticPrefs } from './haptics';
import { Back, syncReminders } from './native';
import { LANGS, localeOf, makeT, makeTn } from './i18n';
import { exitAnim, makeSpring, reduced, useFlip, useRubber } from './fx';
import POP from './popover.json';
import { STAMP } from './version';
import { Glass, fxDefault, pull, setBlur, setFx, setSquircle, unpull } from './glass';
import { LABEL, MiniShape, MoodShape, VOF, moodK } from './MoodShape';
import { googleAvailable, googleSignIn, googleSignOut, loadAccount, saveAccount } from './account';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import Icon from './Icon';

import { Ctx, useL, when, Page, Row, Check, Empty, Swap, GBtn, GCircle, GPill, Seg } from './ui';
import { SW_MAX, GSwitch, GSlider, PS, usePop, Popover, PopPages, Inert } from './controls';
import { dayLines, DayPanel, useMarks, MonthGrid, WeekStrip } from './calendar';
import { KICON, KEYS, PER, LBL, stat, Summary } from './summary';
import { DOABLE, lerp, fmtTime, dayHead, DoPage, FEATURES, Browse, Zen } from './screens';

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
  useLayoutEffect(() => {
    document.body.classList.add('has-modal');
    const e = root.current;
    if (!reduced() && e.animate) e.animate([{ opacity: 0, transform: 'scale(1.12)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 460, easing: 'cubic-bezier(0.2, 0.9, 0.25, 1)' });
    return () => document.body.classList.remove('has-modal');
  }, []);
  const close = () => {
    if (closing.current) return;
    closing.current = true;
    document.body.classList.remove('has-modal');
    const e = root.current;
    if (!e || reduced() || !e.animate) { onDone(); return; }
    e.style.pointerEvents = 'none';
    e.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(1.1)' }], { duration: 320, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' }).finished.then(onDone, onDone);
  };
  closeRef.current = close;
  const save = () => {
    up((st) => ({ ...st, moods: [{ id: uid(), day: dayKey(), at: Date.now(), mood: lbl, v: VOF[k], k, ...(note.trim() ? { note: note.trim() } : {}), ...(imp.length ? { impact: imp } : {}) }, ...st.moods] }));
    haptic('success'); close();
  };
  const next = () => { if (step < 2) { setStep(step + 1); haptic('select'); } else save(); };
  const cta = step === 0 ? t('cont') : step === 1 ? (note.trim() ? t('cont') : t('skip')) : t('save');
  const col = PALCSS[k];
  return createPortal(
    <div className="mmodal" ref={root} role="dialog" aria-modal="true" aria-label={t('mood')} style={{ '--mc': col }}>
      <div className="mglow" />
      <div className="mhead">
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
          <textarea className="mnote" rows={6} maxLength={1000} placeholder={t('descPh')} value={note} onChange={(e) => setNote(e.target.value)} />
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
    </div>, document.body);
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
      {s.diary.map((e) => <Row key={e.id} flip={e.id} cls="sel" title={e.text} clamp={o !== e.id} sub={when(e.at, loc)} onClick={() => setO(o === e.id ? null : e.id)} onDel={() => del(up, 'diary', e.id)} />)}
    </Page>
  );
}
function Habits({ s, up, back }) {
  const { t, tn, loc, del } = useL();
  const d0 = dayKey();
  const tog = (id) => up((x) => ({ ...x, habits: x.habits.map((h) => (h.id !== id ? h : { ...h, done: h.done.includes(d0) ? h.done.filter((d) => d !== d0) : [...h.done, d0] })) }));
  return (
    <Page title={t('habits')} back={back}>
      {!s.habits.length && <Empty t={t('emptyHabits')} />}
      {s.habits.map((h) => <Row key={h.id} flip={h.id} left={<Check on={h.done.includes(d0)} label={h.name} onClick={() => { tog(h.id); haptic(h.done.includes(d0) ? 'select' : 'success'); }} />} title={h.name} sub={`${h.done.length.toLocaleString(loc)} ${tn('daysDone', h.done.length)}`} onDel={() => del(up, 'habits', h.id)} />)}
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
          <span className="avatar">{acc.photo ? <img src={acc.photo} alt="" referrerPolicy="no-referrer" /> : (Array.from((acc.name || '?').trim())[0] || '?').toUpperCase()}</span>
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
    if (!r) [1, 2, 3, 4].forEach((i) => timers.push(setTimeout(() => setK(i), i * 150)));
    else setK(4);
    timers.push(setTimeout(() => {
      document.body.classList.remove('splash');
      const e = root.current;
      if (!e || r || !e.animate) { onDone(); return; }
      e.style.pointerEvents = 'none';
      e.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(1.35)' }], { duration: 520, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'forwards' }).finished.then(onDone, onDone);
    }, r ? 350 : 900));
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
  const P = { value: v, onChange: (e) => setV(e.target.value), placeholder: ph, 'aria-label': ph, maxLength: multi ? 10000 : 120 };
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
    const s = Math.min(0.06, Math.abs(v) / 14000), gg = Math.max(0, Math.min(1.12, g)), a = Math.min(1, gg / 0.25);
    ind.current.style.transform = `translateX(${x}px) scale(${1 + s + 0.06 * rec}, ${1 - s * 0.5 - 0.05 * rec})`;
    tint.current.style.opacity = 1 - a;
    lens.current.style.opacity = a;
    lens.current.style.transform = `scale(${lerp(1 / 1.3, 1, gg)}, ${lerp(56 / 82, 1, gg)})`;
    const { W, w } = dims.current, ex = 0.15 * w * gg, ey = 13 * gg;
    const L = x - ex, R = x + w + ex, T = 4 - ey, hh = 64 - 2 * T, ry = hh / 2, rx = ry;
    ov.current.style.clipPath = `inset(${T}px ${W - R}px ${T}px ${L}px round ${rx}px / ${ry}px)`;
  };
  const glass = (on) => { trav.current = null; ref.current.classList.toggle('press', on); if (reduced()) gsp.current.snap(on ? 100 : 0); else gsp.current.to(on ? 100 : 0); };
  // How much glass there is while the pill travels: it rises quickly at the start (tap) or is already there (release
  // from a hold), and falls away over the last part of the way, so by the time the pill stops it is the static pill again.
  const gOf = (x) => {
    const T = trav.current, p = Math.max(0, Math.min(1, (x - T.x0) / (T.x1 - T.x0)));
    return Math.max(0, Math.min(T.pop ? Math.min(1, p / 0.14) : 1, (1 - p) / 0.3));
  };
  const land = () => { trav.current = null; ref.current.classList.remove('press'); st.current.g = 0; gsp.current.snap(0); };
  const travel = (x, pop) => {
    tgt.current = x;
    const x0 = st.current.x;
    if (reduced()) { sp.current.snap(x); land(); return; }
    sp.current.snap(x0);
    if (Math.abs(x - x0) < 8) { sp.current.to(x, land); return; }
    trav.current = { x0, x1: x, pop };
    ref.current.classList.add('press');
    if (!pop) gsp.current.snap(100);
    sp.current.to(x, land);
  };
  useEffect(() => {
    sp.current = makeSpring(0, (x, v) => {
      st.current.x = x; st.current.v = v;
      const T = trav.current;
      if (T) {
        st.current.g = gOf(x);
        // the moment it reaches its place it is the static pill again, and the landing recoil starts (once)
        if (!T.landed && (x - T.x0) / (T.x1 - T.x0) >= 0.98) { T.landed = true; rsp.current.snap(45); rsp.current.to(0); }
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
      sp.current.stop(); st.current.v = 0;
      glass(true);
    } else drag.current = { mode: 2, px, x0: e.clientX, moved: false };
  };
  const move = (e) => {
    const d = drag.current;
    if (d.mode === 2) { if (Math.abs(e.clientX - d.x0) > 10) d.moved = true; return; }
    if (d.mode !== 1) return;
    const bs = btns(), w = dims.current.w, px = e.clientX - ref.current.getBoundingClientRect().left;
    const lo = Math.min(bs[0].offsetLeft, bs[2].offsetLeft), hi = Math.max(bs[0].offsetLeft, bs[2].offsetLeft);
    const now = performance.now(), nx = Math.max(lo, Math.min(hi, px - d.grab));
    st.current.v = ((nx - st.current.x) / Math.max(1, now - d.lt)) * 1000;
    st.current.x = nx; d.lt = now; paint();
    const n = nearest(nx + w / 2);
    if (n !== d.idx) { d.idx = n; setHot(n); haptic('select'); }
  };
  const up = (e) => {
    const d = drag.current;
    drag.current = { mode: 0 };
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
      <div className="ind" ref={ind}><div className="pill"><div className="tint" ref={tint} /><Glass innerRef={lens} className="lens" level="interactive" ab af={0.2} noblur magnetic={false} /></div></div>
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
  const tn = useMemo(() => makeTn(p.lang, loc), [p.lang, loc]);

  // Navigation is instant: no transitions between screens.
  const fwd = useRef(false), closing = useRef(false);
  const go = (r, key, pre) => { if (pre) pre(); fwd.current = true; closing.current = false; setStack((a) => [...a, { r, key }]); };
  // the top screen slides off to the side first, then it is removed (a second tap during the slide is ignored)
  const back = () => {
    if (closing.current) return;
    const el = document.querySelector('.pushed');
    const pop = () => { closing.current = false; fwd.current = false; setStack((a) => a.slice(0, -1)); };
    if (!el || reduced() || !el.animate) { pop(); return; }
    closing.current = true;
    el.style.pointerEvents = 'none';
    el.animate([{ transform: 'none' }, { transform: 'translateX(calc(100% * var(--dx)))' }], { duration: 280, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' }).finished.then(pop, pop);
  };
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
    <Ctx.Provider value={{ t, tn, loc, del, openMood: () => setMood(true) }}>
      <div className="shell" onClickCapture={(e) => { const b = e.target.closest('button:not(:disabled)'); if (b && b.dataset.h !== 'none') haptic(b.dataset.h || 'button'); }}>
        <div className="tabpage" key={tab}>{[<Summary {...q} />, <DoPage {...q} />, <Browse {...q} />][tab]}</div>
        <TabBar key={p.lang} tab={tab} setTab={changeTab} />
        {top && <div className={'pushed' + (fwd.current ? ' fwd' : '')} key={stack.length + top.r}>{screens[top.r]()}</div>}
        {saveError && <div className="toast err" role="alert"><span>{t('saveFail')}</span><button onClick={retry}>{t('retry')}</button></div>}
        {splash && <Splash onDone={() => setSplash(false)} />}
        {mood && <MoodModal up={up} go={go} closeRef={moodClose} onDone={() => setMood(false)} />}
        {!saveError && toast && <div className={'toast' + (toast.out ? ' out' : '')} role="status"><span>{t('deleted')}</span><button onClick={toast.undo}>{t('undo')}</button></div>}
      </div>
    </Ctx.Provider>
  );
}
