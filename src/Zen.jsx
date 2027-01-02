import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { vt } from './vt';

const STRETCHES = ['Neck roll', 'Shoulder circles', 'Chest opener', 'Side reach', 'Forward fold', 'Wrist stretch'];
const clock = (n) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
const IDS = Array.from({ length: 33 }, (_, i) => ({ id: 500 + i }));

// daily notifications from 09:00 to 17:00, one every `every` minutes (0 = off)
async function remind(every) {
  if (!Capacitor.isNativePlatform()) throw Error('Reminders need the installed app');
  await LocalNotifications.cancel({ notifications: IDS });
  if (!every) return;
  if ((await LocalNotifications.requestPermissions()).display !== 'granted') throw Error('Allow notifications in system settings');
  const notifications = [];
  for (let m = 540, i = 0; m <= 1020; m += every, i++) notifications.push({ id: 500 + i, title: 'Moodys', body: 'A moment to stretch or breathe, if you want one.', schedule: { on: { hour: Math.floor(m / 60), minute: m % 60 }, allowWhileIdle: true } });
  await LocalNotifications.schedule({ notifications });
}

export default function Zen({ s, up, back, kit }) {
  const { Page, GBtn, Dial, Row, Heart, useL, haptic, uid, dayKey, when, LABEL, VOF } = kit;
  const { t, loc, del } = useL();
  const [mode, setMode] = useState('breathe');
  const [dur, setDur] = useState(5);
  const [left, setLeft] = useState(null); // seconds left; null = idle
  const [paused, setPaused] = useState(false);
  const [ask, setAsk] = useState(false);
  const run = left !== null, gone = run ? dur * 60 - left : 0;
  const inhale = Math.floor(gone / 4) % 2 === 0, stretch = STRETCHES[Math.floor(gone / 30) % STRETCHES.length];
  const stop = () => {
    if (gone >= 5) { up((x) => ({ ...x, zen: [{ id: uid(), day: dayKey(), at: Date.now(), sec: gone, mode }, ...x.zen] })); haptic('success'); setAsk(true); }
    vt(() => { setLeft(null); setPaused(false); });
  };
  useEffect(() => {
    if (!run || paused) return;
    const end = Date.now() + left * 1000;
    const id = setInterval(() => setLeft(Math.max(0, Math.ceil((end - Date.now()) / 1000))), 250);
    return () => clearInterval(id);
  }, [run, paused]);
  useEffect(() => { if (left === 0) stop(); }, [left]);
  useEffect(() => { // never runs unseen
    const hide = () => { if (document.hidden) setPaused(true); };
    document.addEventListener('visibilitychange', hide);
    return () => document.removeEventListener('visibilitychange', hide);
  }, []);
  // haptic guidance: a tick each second while inhaling, one at each change of phase or stretch
  useEffect(() => { if (run && !paused && (mode === 'breathe' ? inhale || gone % 4 === 0 : gone % 30 === 0)) haptic('select'); }, [gone]);
  const rate = (k) => { up((x) => ({ ...x, moods: [{ id: uid(), day: dayKey(), at: Date.now(), mood: t(LABEL[k]), v: VOF[k], k }, ...x.moods] })); haptic('success'); setAsk(false); };
  const setRem = (v) => remind(v).then(() => up((x) => ({ ...x, prefs: { ...x.prefs, zrem: v } }))).catch((e) => window.alert(e.message));
  const time = <div className="ztimer" style={{ viewTransitionName: 'ztimer' }}>{clock(run ? left : dur * 60)}</div>;
  return (
    <Page title={t('zen')} back={back} cls="zenpage" foot={run ? <div className="zfoot"><GBtn onClick={() => { setPaused(!paused); haptic('select'); }}>{paused ? 'Resume' : 'Pause'}</GBtn><GBtn onClick={stop}>{t('stop')}</GBtn></div> : <GBtn onClick={() => vt(() => { setAsk(false); setLeft(dur * 60); })}>{t('start')}</GBtn>}>
      {run ? (
        <div className="zrun">
          {time}
          <i className={'zball' + (mode === 'breathe' && inhale ? ' in' : '')} aria-hidden="true" />
          <div className="zfocus"><i /></div>
          <p aria-live="polite">{paused ? 'Paused' : mode === 'breathe' ? t(inhale ? 'breatheIn' : 'breatheOut') : stretch}</p>
          {mode === 'stretch' && <small>Move gently, and stop if anything hurts.</small>}
        </div>
      ) : (
        <>
          <label className="hcard sum zrem">Exercises<select value={mode} onChange={(e) => setMode(e.target.value)}><option value="breathe">Breathing</option><option value="stretch">Body stretching</option></select></label>
          <div className="ztime"><Dial value={dur} onChange={setDur} label={t('zenLen')} unit={t('min')} /></div>
          {time}
          {ask && <div className="hcard sum"><b>How do you feel now?</b><div className="zmoods">{[0, 1, 2, 3, 4].map((k) => <button key={k} aria-label={t(LABEL[k])} onClick={() => rate(k)}><Heart k={k} size={44} /></button>)}</div><button className="btn" onClick={() => vt(() => setAsk(false))}>Skip</button></div>}
          <label className="hcard sum zrem">Stretch reminder, 9am to 5pm
            <select value={s.prefs.zrem || 0} onChange={(e) => setRem(+e.target.value)}>{[0, 30, 50, 60, 90, 120].map((v) => <option key={v} value={v}>{v ? `Every ${v} min` : 'Off'}</option>)}</select>
          </label>
          {s.zen.map((z) => <Row key={z.id} flip={z.id} title={`${Math.floor(z.sec / 60)}m ${z.sec % 60}s`} sub={when(z.at, loc)} onDel={() => vt(() => del(up, 'zen', z.id))} />)}
        </>
      )}
    </Page>
  );
}
