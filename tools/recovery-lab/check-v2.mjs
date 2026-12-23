import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { viewKeys, openV2 } from '../prover-bench/note-v2.mjs';
import { readFileSync } from 'node:fs';
const dir = fileURLToPath(new URL('../../src/chainWallet/', import.meta.url));
const bundle = await build({
  stdin: {
    resolveDir: dir,
    contents: 'export * from "./labV2"; export * from "./prove"; export * from "./vaultHash"; export * from "./shieldedDerive"; export * from "./accountVault"',
  },
  bundle: true,
  write: false,
  platform: 'node',
  format: 'cjs',
  define: { 'import.meta.env.BASE_URL': '"/"' },
  plugins: [
    {
      name: 'fixture',
      setup(b) {
        b.onResolve({ filter: /debugWalletIngest$/ }, () => ({ path: 'log', namespace: 'stub' }));
        b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
          contents: 'export function debugWalletLog(){}',
        }));
      },
    },
  ],
});
globalThis.document = { documentElement: { hasAttribute: (name) => name === 'data-arxon-v2-lab' } };
globalThis.window = { location: { origin: 'https://localhost' } };
window.top = window;
const mod = { exports: {} };
new Function('module', 'exports', bundle.outputFiles[0].text)(mod, mod.exports);
const api = mod.exports;
// Public fixture. Never access a device, user phrase, or live chain.
const fixturePhrase = 'abandon '.repeat(11) + 'about';
const indices = [0,1,2].map(index => ({index}));
const derive = i => api.deriveShieldedSkHex(fixturePhrase, i);
const original = indices.map(({index}) => derive(index));
assert.equal(new Set(original).size, 3);
for (const old of original) {
  for (const {index} of indices) {
    assert.ok(api.chooseVaultKey(index, indices, old, derive) === original[index]);
  }
}
console.log('PASS deterministic account Vault derivation and legacy key matching');
const word = (n) => Buffer.from(n.toString(16).padStart(64, '0'), 'hex').reverse();
const hex = (b) => '0x' + b.toString('hex');
const sk = hex(word(7n)),
  pk = hex(word(api.digest(1n, 7n)));
const keys = await viewKeys(word(7n));
const cm = hex(word(api.digest(3n, api.field(pk), 100000000n, 19n)));
const cv = hex(word(api.digest(9n, 100000000n, 23n)));
const wire =
  '0x' +
  readFileSync(new URL('../prover-bench/check-v2.mjs', import.meta.url), 'utf8').match(
    /const fixed = Buffer\.from\('([0-9a-f]{332})'/,
  )[1];
const input = { amountWei: 1n, skHex: sk, maskBits: 7, expiryBlock: 10 };
window.ArxonLocalProof = {
  postMessage() {
    assert.fail('legacy bridge');
  },
};
await assert.rejects(api.proveShield(input), /native testnet/);
let busy = false,
  legacy = false;
window.ArxonV2Proof = {
  postMessage(payload) {
    assert.equal(busy, false);
    busy = true;
    const { id, method, body } = JSON.parse(payload);
    const req = JSON.parse(body);
    setImmediate(async () => {
      let value = true;
      if (method === 4) {
        assert.equal(req.sk_hex, sk);
        assert(req.rows.length <= 32);
        const matches = [];
        for (const [index, [a, b, c]] of req.rows.entries()) {
          const bytes = (s) => Buffer.from(s.slice(2), 'hex');
          const note = await openV2(keys, bytes(pk), bytes(a), bytes(b), bytes(c));
          if (note)
            matches.push({
              index,
              rho: hex(Buffer.from(note.rho)),
              amount: String(note.amount),
              blinding: hex(Buffer.from(note.blinding)),
            });
        }
        value = { codec: 2, pk, view: hex(keys.pub), matches };
      } else if (method === 1 || method === 2) {
        if (method === 2) assert.equal(req.recipient_view, hex(keys.pub));
        value = { proofs: {}, outputs: [{ encrypted_note: legacy ? '0x01' : wire }] };
      } else assert.equal(method, 0);
      busy = false;
      this.onmessage({ data: JSON.stringify([id, 1, value]) });
    });
  },
};
const rows = new Map([
  [cm, [cm, cv, wire]],
  [cv, [cv, cm, wire]],
]);
const [address, opened] = await Promise.all([
  api.labAddress(sk, pk),
  api.openRows(sk, pk, rows, () => true),
  api.proveShield(input),
]);
assert.equal(opened.size, 1);
assert.equal(opened.get(cm).amount, 100000000n);
assert.deepEqual(api.splitAddress(address), { recipient_pk: pk, recipient_view: hex(keys.pub) });
for (const bad of [pk, address.slice(1), address.slice(0, -1) + (address.endsWith('0') ? '1' : '0')])
  assert.throws(() => api.splitAddress(bad));
await api.proveTransfer({
  ...input,
  recipientPk: address,
  note: { amountWei: '1', rho: sk, leafIndex: 0 },
  leaves: [cm],
});
await assert.rejects(api.openRows(sk, pk, rows, () => false));
await assert.rejects(api.proveShield({ ...input, token: pk }));
legacy = true;
await assert.rejects(api.proveShield(input), /Unexpected V2/);
assert.throws(() =>
  api.checkOutputs('transfer', { outputs: [] }, { note: { amount_wei: '1' }, amount_wei: '1' }),
);
console.log(
  'PASS V2 address, independent fixture scan, queue, transfer, cancellation, token and downgrade guards',
);
