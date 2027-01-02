// node tests/roundtrip.mjs
import assert from 'node:assert';
import { vault } from '../src/vault.js';
import { enigma } from '../src/enigma.js';
const data = new TextEncoder().encode('moodys'.repeat(20000)), pw = new TextEncoder().encode('pw'), salt = new Uint8Array(16);
assert.deepStrictEqual(await enigma(await enigma(data, salt), salt), data);
const box = await vault(data, pw, false);
assert.deepStrictEqual(await vault(box, pw, true), data);
await assert.rejects(vault(box, salt, true));
console.log('ok');
