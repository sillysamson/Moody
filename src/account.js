// Optional Google account. Only the profile (name, email, photo) is kept, on this device; nothing is uploaded.
// Uses the @capgo/capacitor-social-login native plugin through registerPlugin, so the web bundle never imports it
// and the app still builds and runs when the plugin or the client ID is missing.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { GOOGLE_WEB_CLIENT_ID } from './config';

const SocialLogin = registerPlugin('SocialLogin');
const KEY = 'moodys:account';
let ready = false;

export const googleAvailable = () => Capacitor.isNativePlatform() && !!GOOGLE_WEB_CLIENT_ID && Capacitor.isPluginAvailable('SocialLogin');
export const loadAccount = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } };
export const saveAccount = (a) => { try { if (a) localStorage.setItem(KEY, JSON.stringify(a)); else localStorage.removeItem(KEY); } catch {} };

export async function googleSignIn() {
  if (!ready) { await SocialLogin.initialize({ google: { webClientId: GOOGLE_WEB_CLIENT_ID } }); ready = true; }
  const r = await SocialLogin.login({ provider: 'google', options: { scopes: ['email', 'profile'] } });
  const p = (r && r.result && r.result.profile) || {};
  const name = p.name || [p.givenName, p.familyName].filter(Boolean).join(' ');
  if (!name && !p.email) throw new Error('no profile');
  return { id: p.id || '', name: name || p.email, email: p.email || '', photo: p.imageUrl || '' };
}
export async function googleSignOut() { try { await SocialLogin.logout({ provider: 'google' }); } catch {} }
