import { Capacitor, registerPlugin } from '@capacitor/core';

// The phone's own step counter (a native "Steps" plugin reading Android's TYPE_STEP_COUNTER sensor). The sensor gives a
// running total since the phone last restarted; foldSteps turns that into per-day totals: { steps: { 'YYYY-MM-DD': n } }.
const Native = registerPlugin('Steps');
export const STEPS_AVAILABLE = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

export const stepsStatus = async () => {
  if (!STEPS_AVAILABLE) return { supported: false, granted: false };
  try { return await Native.status(); } catch { return { supported: false, granted: false }; }
};
export const stepsAsk = async () => { try { await Native.requestPermissions(); } catch {} return stepsStatus(); };
export const stepsRead = async () => (await Native.read()).steps;

// Steps since the previous reading go to today. A reading lower than the last one means the phone restarted (the counter
// starts again at 0), so that reading is itself the number of new steps. The very first reading only sets the baseline.
export function foldSteps(st, counter, day) {
  const last = st.stepBase && typeof st.stepBase.last === 'number' ? st.stepBase.last : null;
  const delta = last == null ? 0 : counter >= last ? counter - last : counter;
  if (delta === 0 && last === counter) return st;
  return { ...st, steps: delta ? { ...st.steps, [day]: (st.steps[day] || 0) + delta } : st.steps, stepBase: { last: counter } };
}
