// Synthetic phrase, local bridge and public feed. No device, network or wallet storage.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
const dir = fileURLToPath(new URL('../../src/chainWallet/', import.meta.url));
const mocks = {
  chain:
    "export const DEFAULT_RPC='lab',publicClient=()=>({getChainId:async()=>7171}),fetchNoteLeaves=async()=>globalThis.leaves",
  vaultSync: "export const spentCountKey='count',currentTree=()=>{},vaultSignal=async()=>globalThis.signal()",
  liveOutputs:
    'export const publicOutputs=async(_,cache)=>{if(cache!==false)throw Error();return globalThis.rows}',
  session: 'export const sessionStore={},currentPassword=()=>null,readShieldedSk=()=>{throw Error()}',
  notes: 'export const loadNotes=()=>{throw Error()}, saveNotes=loadNotes,saveLeaves=loadNotes',
  nativeProver: 'export const scanNative=async req=>globalThis.scan(req)',
};
const bundle = await build({
  stdin: {
    resolveDir: dir,
    contents: ['vaultRecoveryCheck', 'shieldedDerive', 'vaultHash']
      .map((m) => 'export * from "./' + m + '"')
      .join('\n'),
  },
  bundle: true,
  write: false,
  platform: 'node',
  format: 'cjs',
  plugins: [
    {
      name: 'mock',
      setup(b) {
        b.onResolve({ filter: /^\.\// }, (a) =>
          Object.hasOwn(mocks, a.path.slice(2)) ? { path: a.path.slice(2), namespace: 'mock' } : undefined,
        );
        b.onLoad({ filter: /.*/, namespace: 'mock' }, (a) => ({ contents: mocks[a.path] }));
      },
    },
  ],
});
globalThis.document = { documentElement: { hasAttribute: () => true } };
const mod = { exports: {} };
new Function('module', 'exports', bundle.outputFiles[0].text)(mod, mod.exports);
const { field, digest, deriveShieldedSkHex, runRecoveryCheck } = mod.exports;
const word = (n) => '0x' + Buffer.from(n.toString(16).padStart(64, '0'), 'hex').reverse().toString('hex');
const phrase = 'synthetic '.repeat(12).trim();
const sk = deriveShieldedSkHex(phrase, 0);
const pk = word(digest(1n, field(sk)));
globalThis.fetch = async (_, req) => {
  const { method } = JSON.parse(req.body);
  assert.ok(['chain_getBlockHash', 'state_getStorage'].includes(method));
  return {
    ok: true,
    json: async () => ({ result: method === 'chain_getBlockHash' ? word(1n) : '0x0000000000000000' }),
  };
};
for (const units of [100000000n, 200000000n]) {
  const cm = word(digest(3n, field(pk), units, 19n)),
    cv = word(digest(9n, units, 23n));
  globalThis.leaves = [cm];
  globalThis.rows = new Map([[cm, [cm, cv, '0x6172786f6e2d6e6f74652d763202' + '00'.repeat(152)]]]);
  globalThis.signal = () => 'stable';
  globalThis.scan = (req) => {
    assert.equal(req.sk_hex, sk);
    assert.equal(req.rows.length, 1);
    return { pk, matches: [{ index: 0, amount: String(units), rho: word(19n), blinding: word(23n) }] };
  };
  const note = Object.freeze({
    cm,
    cv,
    pk,
    rho: word(19n),
    amountWei: String(units * 1000000000n),
    spent: false,
    leafIndex: 0,
  });
  const run = (notes = [note], active = () => true) => runRecoveryCheck(phrase, 0, pk, notes, active);
  assert.ok(
    (await run()).startsWith(
      'Current vault matches. Rebuilt ' + (units === 100000000n ? '0.1' : '0.2') + ' tARX',
    ),
  );
  assert.match(await run([]), /^Partial match/);
  assert.match(await run([note, note]), /^Partial match/);
  assert.match(await run([{ ...note, rho: word(5n) }]), /^Partial match/);
  await assert.rejects(run([], () => false));
  let calls = 0;
  globalThis.signal = () => (++calls === 3 ? 'changed' : 'stable');
  await assert.rejects(run());
  globalThis.rows.clear();
  await assert.rejects(run());
}
console.log(
  'PASS read-only reconstruction, 0.1 and 0.2 tARX, mismatch, cancellation, changing tree and missing outputs',
);
