// VLT1 password mode, byte-compatible with vault.py: scrypt(2^17) > HKDF > AES-256-GCM inside ChaCha20-Poly1305.
const te = new TextEncoder(), CHUNK = 65536;
const join = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const rotl = (v, n) => (v << n) | (v >>> (32 - n));
const x = new Uint32Array(16);
function salsa(B) {
  x.set(B);
  for (let i = 0; i < 4; i++) for (const [a, b, c, d] of [[0, 4, 8, 12], [5, 9, 13, 1], [10, 14, 2, 6], [15, 3, 7, 11], [0, 1, 2, 3], [5, 6, 7, 4], [10, 11, 8, 9], [15, 12, 13, 14]]) {
    x[b] ^= rotl(x[a] + x[d], 7); x[c] ^= rotl(x[b] + x[a], 9); x[d] ^= rotl(x[c] + x[b], 13); x[a] ^= rotl(x[d] + x[c], 18);
  }
  for (let i = 0; i < 16; i++) B[i] += x[i];
}
function mix(B, Y) {
  const X = B.slice(240);
  for (let i = 0; i < 16; i++) { for (let k = 0; k < 16; k++) X[k] ^= B[i * 16 + k]; salsa(X); Y.set(X, ((i >> 1) + (i & 1) * 8) * 16); }
  B.set(Y);
}
const pbkdf2 = async (pw, salt, n) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 1 }, await crypto.subtle.importKey('raw', pw, 'PBKDF2', false, ['deriveBits']), n * 8));
async function scrypt(pw, salt) {
  const N = 131072, B = new Uint32Array((await pbkdf2(pw, salt, 1024)).buffer), V = new Uint32Array(N * 256), Y = new Uint32Array(256);
  for (let i = 0; i < N; i++) { V.set(B, i * 256); mix(B, Y); }
  for (let i = 0; i < N; i++) { const j = (B[240] & (N - 1)) * 256; for (let k = 0; k < 256; k++) B[k] ^= V[j + k]; mix(B, Y); }
  return pbkdf2(pw, new Uint8Array(B.buffer), 32);
}
function block(key, nonce, n) {
  const s = new Uint32Array(16);
  s.set([0x61707865, 0x3320646e, 0x79622d32, 0x6b206574]); s.set(new Uint32Array(key.slice().buffer), 4); s[12] = n; s.set(new Uint32Array(nonce.slice().buffer), 13);
  const w = s.slice(), q = (a, b, c, d) => { w[a] += w[b]; w[d] = rotl(w[d] ^ w[a], 16); w[c] += w[d]; w[b] = rotl(w[b] ^ w[c], 12); w[a] += w[b]; w[d] = rotl(w[d] ^ w[a], 8); w[c] += w[d]; w[b] = rotl(w[b] ^ w[c], 7); };
  for (let i = 0; i < 10; i++) { q(0, 4, 8, 12); q(1, 5, 9, 13); q(2, 6, 10, 14); q(3, 7, 11, 15); q(0, 5, 10, 15); q(1, 6, 11, 12); q(2, 7, 8, 13); q(3, 4, 9, 14); }
  for (let i = 0; i < 16; i++) w[i] += s[i];
  return new Uint8Array(w.buffer);
}
const stream = (key, nonce, data) => { const o = new Uint8Array(data.length); let b; for (let i = 0; i < data.length; i++) { if (!(i & 63)) b = block(key, nonce, 1 + i / 64); o[i] = data[i] ^ b[i & 63]; } return o; };
const le = (b) => b.reduceRight((n, v) => (n << 8n) | BigInt(v), 0n);
function tag(key, nonce, aad, ct) {
  const k = block(key, nonce, 0), r = le(k.slice(0, 16)) & 0x0ffffffc0ffffffc0ffffffc0fffffffn, P = (1n << 130n) - 5n;
  const pad = (a) => new Uint8Array((16 - (a.length % 16)) % 16), len = (n) => Uint8Array.from({ length: 8 }, (_, i) => Math.floor(n / 256 ** i) & 255);
  const m = join(aad, pad(aad), ct, pad(ct), len(aad.length), len(ct.length));
  let h = 0n;
  for (let i = 0; i < m.length; i += 16) h = ((h + le(m.subarray(i, i + 16)) + (1n << 128n)) * r) % P;
  h += le(k.slice(16, 32));
  return Uint8Array.from({ length: 16 }, (_, i) => Number((h >> BigInt(8 * i)) & 255n));
}
export async function vault(data, password, open) {
  if (open && (data.length < 85 || String.fromCharCode(...data.slice(0, 5)) !== 'VLT1P')) throw Error('Not a password-mode vault file');
  const header = open ? data.slice(0, 53) : join(te.encode('VLT1P'), crypto.getRandomValues(new Uint8Array(48)));
  const ikm = await crypto.subtle.importKey('raw', await scrypt(password, header.slice(21)), 'HKDF', false, ['deriveBits']);
  const k = new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: header.slice(5, 21), info: header }, ikm, 512));
  const aes = await crypto.subtle.importKey('raw', k.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']), ck = k.slice(32);
  const body = open ? data.subarray(53) : data, size = open ? CHUNK + 32 : CHUNK, out = open ? [] : [header];
  for (let i = 0, at = 0; ; i++, at += size) {
    let d = body.subarray(at, at + size);
    const last = at + size >= body.length, nonce = new Uint8Array(12), gcm = { name: 'AES-GCM', iv: nonce, additionalData: header };
    new DataView(nonce.buffer).setUint32(7, i); nonce[11] = last ? 1 : 0;
    if (open) {
      const ct = d.subarray(0, -16), t = tag(ck, nonce, header, ct);
      if (d.length < 32 || t.some((v, j) => v !== d[ct.length + j])) throw Error('Wrong password or key file, or the file was altered');
      out.push(new Uint8Array(await crypto.subtle.decrypt(gcm, aes, stream(ck, nonce, ct))));
    } else {
      const ct = stream(ck, nonce, new Uint8Array(await crypto.subtle.encrypt(gcm, aes, d)));
      out.push(ct, tag(ck, nonce, header, ct));
    }
    if (last) return join(...out);
  }
}
