import { useCallback, useEffect, useRef, useState } from 'react';
import { detectLang } from './i18n';

type Rec = Record<string, unknown>;
export interface Reminder { on: boolean; time: string }
export type RemKey = 'task' | 'habit' | 'walk' | 'diary' | 'mood';
export type Reminders = Record<RemKey, Reminder>;
export interface Prefs { lang: string; theme: string; haptics: boolean; level: string; fx: unknown; blur: number; rem: Reminders }
export interface State {
  cards: (Rec & { k: string })[]; moods: Rec[]; zen: Rec[]; steps: Record<string, number>; diary: Rec[];
  habits: (Rec & { done: unknown[] })[]; tasks: Rec[]; bento: unknown[]; prefs: Prefs;
}

const KEY = 'moodys';
const rem = () => <Reminders>Object.fromEntries([['task', '09:00'], ['habit', '08:00'], ['walk', '17:00'], ['diary', '21:00'], ['mood', '12:00']].map(([k, time]) => [k, { on: false, time }]));
const defPrefs = (): Prefs => ({ lang: detectLang(), theme: 'system', haptics: true, level: 'medium', fx: null, blur: 1, rem: rem() });
export const empty: State = { cards: [], moods: [], zen: [], steps: {}, diary: [], habits: [], tasks: [], bento: [], prefs: defPrefs() };
const pad = (n: number) => String(n).padStart(2, '0');
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export type Period = 'day' | 'week' | 'month';
// Period bounds are cached for a minute: inPeriod runs once per record per render.
const bounds: Partial<Record<Period, { stamp: number; lo: string; hi: string }>> = {};
export const inPeriod = (day: string, p: Period) => {
  const stamp = Math.floor(Date.now() / 60000);
  let b = bounds[p];
  if (!b || b.stamp !== stamp) {
    const n = { day: 0, week: 6, month: 29 }[p], t = new Date();
    b = bounds[p] = { stamp, lo: dayKey(new Date(t.getFullYear(), t.getMonth(), t.getDate() - n)), hi: dayKey(t) };
  }
  return day >= b.lo && day <= b.hi;
};

const read = (): Partial<State> => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') || {}; } catch { return {}; } };
// Read before React mounts so the first paint already uses the saved theme.
export const savedTheme = () => read().prefs?.theme || 'system';

// Saved data from older versions (or a hand-edited backup) may have holes: keep only well-formed records.
const objs = <T = Rec>(a: unknown): T[] => (Array.isArray(a) ? a.filter((x) => x && typeof x === 'object') : []);
const load = (): State => {
  const v = read(), d = defPrefs();
  const o: State = { ...empty, ...v, prefs: { ...d, ...(v.prefs || {}), rem: { ...d.rem, ...(v.prefs?.rem || {}) } } };
  (['moods', 'zen', 'diary', 'tasks'] as const).forEach((k) => { o[k] = objs(o[k]); });
  o.habits = objs<State['habits'][number]>(o.habits);
  o.cards = objs<State['cards'][number]>(o.cards).filter((c) => typeof c.k === 'string');
  o.bento = Array.isArray(o.bento) ? o.bento : [];
  o.habits = o.habits.map((h) => ({ ...h, done: Array.isArray(h.done) ? h.done : [] }));
  if (!o.steps || typeof o.steps !== 'object') o.steps = {};
  return o;
};

// Unsent text (new diary entry, habit, task) survives leaving the screen or an app restart.
const DK = 'moodys:draft:';
export const getDraft = (k: string) => { try { return localStorage.getItem(DK + k) || ''; } catch { return ''; } };
export const setDraft = (k: string, v: string) => { try { if (v) localStorage.setItem(DK + k, v); else localStorage.removeItem(DK + k); } catch {} };
export const clearDrafts = () => { try { Object.keys(localStorage).filter((k) => k.startsWith(DK)).forEach((k) => localStorage.removeItem(k)); } catch {} };

// State lives in React; writes are batched (one JSON.stringify per burst, not per keystroke/tap),
// flushed when the app is hidden, and a failure is surfaced instead of swallowed.
export function useStore() {
  const [s, set] = useState(load);
  const [saveError, setErr] = useState(false);
  const latest = useRef(s), dirty = useRef(false), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), first = useRef(true);
  const update = useCallback((fn: (prev: State) => State) => set(fn), []);
  const flush = useCallback(() => {
    clearTimeout(timer.current); timer.current = undefined;
    if (!dirty.current) return;
    try { localStorage.setItem(KEY, JSON.stringify(latest.current)); dirty.current = false; setErr(false); }
    catch { setErr(true); }
  }, []);
  useEffect(() => {
    latest.current = s;
    if (first.current) { first.current = false; return; }
    dirty.current = true;
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 350);
  }, [s, flush]);
  useEffect(() => {
    const hide = () => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', hide);
    addEventListener('pagehide', flush);
    return () => { document.removeEventListener('visibilitychange', hide); removeEventListener('pagehide', flush); flush(); };
  }, [flush]);
  return [s, update, { saveError, retry: flush }] as const;
}
