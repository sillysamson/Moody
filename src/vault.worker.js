import { vault } from './vault';
onmessage = async ({ data: [bytes, pw, open] }) => {
  try { postMessage({ out: await vault(bytes, pw, open) }); } catch (e) { postMessage({ error: e.message }); }
};
