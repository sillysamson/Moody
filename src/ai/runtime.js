// Local AI runtime. It contains NO model and NO inference library: it decides whether this phone can run one, and gives
// the app a single safe way to call an engine once one is plugged in with registerEngine().
//
// An engine is: { load(modelPath), generate(prompt, { maxTokens, signal, onToken }) -> Promise<string>, unload() }
import { Capacitor, registerPlugin } from '@capacitor/core';

const Native = registerPlugin('Ai');
let engine = null, loaded = false, queue = Promise.resolve(), idle = 0;
const IDLE_MS = 60000;                 // low-end phones: give the memory back after a minute without use

// Conservative floor for a ~0.5 GB model: a heuristic to tune after measuring on real phones.
export const LIMITS = { ramMB: 3500, freeMB: 1500, sdk: 24 };
export function assess(d) {
  if (!d) return { ok: false, reason: 'not-android' };
  if (d.sdk < LIMITS.sdk) return { ok: false, reason: 'android-too-old' };
  if (!d.abi64) return { ok: false, reason: '32-bit-phone' };
  if (d.lowRam || d.ramMB < LIMITS.ramMB) return { ok: false, reason: 'not-enough-memory' };
  if (!d.hasModel && d.freeMB < LIMITS.freeMB) return { ok: false, reason: 'not-enough-storage' };
  return { ok: true, reason: '' };
}
export function registerEngine(e) { engine = e; loaded = false; }

async function device() {
  if (!(Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android')) return null;
  try { return await Native.deviceInfo(); } catch { return null; }
}
export async function aiStatus() {
  const d = await device(), a = assess(d);
  return { supported: a.ok, reason: a.reason, engine: !!engine, model: !!(d && d.hasModel), ready: a.ok && !!engine && !!(d && d.hasModel), device: d };
}
export async function unload() {
  clearTimeout(idle);
  if (engine && loaded) { loaded = false; await engine.unload(); }
}
// One request at a time. Rejects with 'no-engine', 'no-model' or the phone's reason; never downloads anything.
export function generate(prompt, { maxTokens = 128, signal, onToken } = {}) {
  const run = async () => {
    if (signal && signal.aborted) throw new Error('aborted');
    const s = await aiStatus();
    if (!s.supported) throw new Error(s.reason);
    if (!s.engine) throw new Error('no-engine');
    if (!s.model) throw new Error('no-model');
    clearTimeout(idle);
    if (!loaded) { await engine.load(s.device.modelPath); loaded = true; }
    try { return await engine.generate(String(prompt).slice(0, 4000), { maxTokens, signal, onToken }); }
    finally { idle = setTimeout(unload, IDLE_MS); }
  };
  const result = queue.then(run, run);
  queue = result.catch(() => {});
  return result;
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.hidden) queue.then(unload); });
