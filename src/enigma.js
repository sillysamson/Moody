// Port of enigma.py (obfuscation, not secure). Fixed key, no prompt: python enigma.py reads these with password "moodys".
const te = new TextEncoder(), KEY = te.encode('moodys');
const pbkdf2 = async (salt, n) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 1 }, await crypto.subtle.importKey('raw', KEY, 'PBKDF2', false, ['deriveBits']), n * 8));
const R = [4,0,12,7,8,4,0,9,12,8,4,13,0,12,8,18, 9,5,1,7,13,9,5,9,1,13,9,13,5,1,13,18, 14,10,6,7,2,14,10,9,6,2,14,13,10,6,2,18, 3,15,11,7,7,3,15,9,11,7,3,13,15,11,7,18, 1,0,3,7,2,1,0,9,3,2,1,13,0,3,2,18, 6,5,4,7,7,6,5,9,4,7,6,13,5,4,7,18, 11,10,9,7,8,11,10,9,9,8,11,13,10,9,8,18, 12,15,14,7,13,12,15,9,14,13,12,13,15,14,13,18];
function salsa(B) {
  const x = B.slice();
  for (let i = 0; i < 4; i++) for (let j = 0; j < R.length; j += 4) { const v = x[R[j + 1]] + x[R[j + 2]], s = R[j + 3]; x[R[j]] ^= (v << s) | (v >>> (32 - s)); }
  for (let i = 0; i < 16; i++) B[i] += x[i];
}
function mix(B) {
  const X = B.slice(-16), Y = new Uint32Array(B.length);
  for (let i = 0; i < 16; i++) { for (let k = 0; k < 16; k++) X[k] ^= B[i * 16 + k]; salsa(X); Y.set(X, ((i >> 1) + (i & 1) * 8) * 16); }
  B.set(Y);
}
async function scrypt(salt) { // n=2^14, r=8, p=1 (little-endian words, as on every target device)
  const B = new Uint32Array((await pbkdf2(salt, 1024)).buffer), V = [];
  for (let i = 0; i < 16384; i++) { V.push(B.slice()); mix(B); }
  for (let i = 0; i < 16384; i++) { const v = V[B[240] & 16383]; for (let k = 0; k < 256; k++) B[k] ^= v[k]; mix(B); }
  return pbkdf2(new Uint8Array(B.buffer), 32);
}
export async function enigma(data, salt) {
  const seed = await scrypt(salt);
  const sha = async (...t) => new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array([...seed, ...t])));
  const shuffled = async (n) => {
    const h = await Promise.all(Array.from({ length: 256 }, async (_, i) => String.fromCharCode(...await sha(n, i))));
    return [...h.keys()].sort((a, b) => (h[a] < h[b] ? -1 : 1));
  };
  const rot = [];
  for (let n = 0; n < 5; n++) rot.push(await shuffled(n));
  const inv = rot.map((r) => { const o = []; r.forEach((v, i) => { o[v] = i; }); return o; });
  const pairs = await shuffled(5), ref = [], pos = [...(await sha(...te.encode('start'))).slice(0, 5)];
  for (let i = 0; i < 256; i += 2) { ref[pairs[i]] = pairs[i + 1]; ref[pairs[i + 1]] = pairs[i]; }
  return data.map((c) => {
    for (let n = 0; n < 5; n++) c = (rot[n][(c + pos[n]) & 255] - pos[n]) & 255;
    c = ref[c];
    for (let n = 4; n >= 0; n--) c = (inv[n][(c + pos[n]) & 255] - pos[n]) & 255;
    for (let n = 0; n < 5; n++) { pos[n] = (pos[n] + 1) & 255; if (pos[n]) break; }
    return c;
  });
}
