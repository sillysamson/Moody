import { Capacitor, registerPlugin } from '@capacitor/core';

const Native = registerPlugin('Bio');
export const BIO_AVAILABLE = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
let busy = false;                       // the PIN screen hides the app: that must not count as leaving it
export const bioBusy = () => busy;
export const bioReady = async () => { try { return (await Native.status()).available; } catch { return false; } };
export const bioAuth = async (title) => { busy = true; try { await Native.auth({ title }); return true; } catch { return false; } finally { setTimeout(() => { busy = false; }, 600); } };
export const bioSecure = (on) => { if (BIO_AVAILABLE) Native.secure({ on }).catch(() => {}); };
