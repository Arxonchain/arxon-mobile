import { build } from 'esbuild';
import assert from 'node:assert/strict';
import { encodeFunctionData, toHex, hexToBytes } from 'viem';
import { fileURLToPath } from 'node:url';
const dir = fileURLToPath(new URL('../../src/chainWallet/', import.meta.url));
const modules = {
  chain:
    "export const PRECOMPILE={submit:'0x801'}, DEFAULT_RPC='lab', SCAN_URL='feed', publicClient=()=>globalThis.client",
  notes:
    'export const loadNotes=async()=>globalThis.notes,saveNotes=async rows=>globalThis.notes.push(...rows),saveLeaves=async()=>{}',
  session:
    'export const sessionStore={accountIndex:()=>0,getNotesBox:()=>null}, currentPassword=()=>globalThis.pass,readShieldedSk=()=>globalThis.secret',
  vaultOutputs: 'export const outputs=[]',
  vaultSync: "export const currentTree=async()=>globalThis.tree,spentCountKey='count'",
  noteCipher: 'export const decryptNote=x=>globalThis.plain.get(x),toHex=x=>x',
};
const bundle = await build({
  stdin: {
    resolveDir: dir,
    contents: ['checkDeposits', 'vaultHistory', 'vaultReceipts', 'submit801', 'vaultHash']
      .map((x) => 'export * from "./' + x + '"')
      .join('\n'),
  },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  write: false,
  plugins: [
    {
      name: 'fixtures',
      setup(b) {
        b.onResolve({ filter: /^\.\// }, (a) =>
          Object.hasOwn(modules, a.path.slice(2))
            ? { path: a.path.slice(2), namespace: 'mock' }
            : undefined,
        );
        b.onLoad({ filter: /.*/, namespace: 'mock' }, (a) => ({ contents: modules[a.path] }));
      },
    },
  ],
});
const out = { exports: {} };
new Function('module', 'exports', bundle.outputFiles[0].text)(out, out.exports);
const api = out.exports;
const { digest, field, SUBMIT_ABI, checkDeposits, recoverHistory, mergeVaultHistory } = api;
const word = (n) => toHex(hexToBytes(toHex(BigInt(n), { size: 32 })).reverse());
const pk = word(digest(1n, 7n)),
  nk = digest(2n, 7n);
Object.assign(globalThis, {
  notes: [],
  tree: [],
  plain: new Map(),
  pass: 'lab',
  secret: word(7),
  localStorage: { getItem: () => null, setItem: () => {} },
});
function note(i, tenths) {
  const amount = BigInt(tenths) * 100000000n,
    encryptedNote = toHex(i, { size: 1 });
  const cm = word(digest(3n, field(pk), amount, BigInt(i)));
  plain.set(encryptedNote, { amount, rho: word(i), blinding: word(i), pk });
  tree.push(cm);
  return {
    cm,
    cv: word(digest(9n, amount, BigInt(i))),
    encryptedNote,
    revealedReceiver: word(0),
    revealedAmount: word(0),
  };
}
const a = note(1, 3),
  b = note(2, 2),
  change = note(3, 1);
const input = (o) => ({ nullifier: word(digest(4n, nk, field(o.cm))), cv: o.cv, revealedSender: word(0) });
const spent = [input(b), input(change)].map((x) => x.nullifier.slice(2)).sort();
const proofs = { spend: '0x', output: '0x', balance: '0x', receipt: '0x', compliance: '0x' };
const recipient = '0x' + '12'.repeat(20);
const txs = new Map();
function add(id, functionName, args) {
  const hash = word(id);
  txs.set(hash, {
    hash,
    blockNumber: BigInt(id),
    blockHash: word(id + 200),
    to: '0x801',
    input: encodeFunctionData({ abi: SUBMIT_ABI, functionName, args }),
  });
}
add(1, 'shield', [[a], 7, 99n, proofs]);
add(2, 'shield', [[b], 7, 99n, proofs]);
const unshield = (o, out) => [recipient, 10n ** 17n, word(0), [input(o)], out, 7, 99n, proofs];
add(3, 'unshield', unshield(b, [change]));
add(4, 'unshield', unshield(change, []));
add(5, 'unshield', unshield(change, []));
add(6, 'unshield', unshield(a, []));
const refs = [...txs.values()].reverse();
globalThis.client = {
  getChainId: async () => 7171,
  getTransaction: async ({ hash }) => txs.get(hash),
  getTransactionReceipt: async ({ hash }) => ({
    ...txs.get(hash),
    transactionHash: hash,
    status: hash === word(5) ? 'reverted' : 'success',
  }),
  getBlock: async ({ blockNumber }) => ({
    hash: word(Number(blockNumber) + 200),
    timestamp: 1000n + blockNumber,
  }),
};
globalThis.fetch = async (url, opts) => {
  if (url === 'lab/') {
    const { method, params } = JSON.parse(opts.body);
    const result =
      method === 'chain_getBlockHash'
        ? word(33)
        : method === 'state_getStorage'
          ? '0x0200000000000000'
          : spent.map((s) => params[0] + '00'.repeat(16) + s);
    return { ok: true, json: async () => ({ result }) };
  }
  assert.ok(['feed/feed/0x801.json', 'feed/feed/0x801.1.0.json'].includes(url));
  return { ok: true, json: async () => (url.endsWith('.0.json') ? [...refs, refs[2]] : [[1, 7]]) };
};
for (let run = 0; run < 2; run++) {
  const evidence = await checkDeposits(recipient, pk, 'lab');
  assert.deepEqual(
    notes.map((n) => n.cm),
    [a.cm],
  );
  const { items: rows, incomplete } = await recoverHistory(evidence, () => true);
  assert.equal(incomplete, false);
  assert.deepEqual(
    rows.map((r) => [r.hash, r.kind, r.amount]),
    [
      [word(4), 'unshield', '0.1'],
      [word(3), 'unshield', '0.1'],
      [word(2), 'shield', '0.2'],
      [word(1), 'shield', '0.3'],
    ],
  );
  const merged = mergeVaultHistory(
    [{ ...rows[0], hash: rows[0].hash.toUpperCase(), at: 1, clocks: { tapAt: 42 } }],
    rows,
  );
  assert.equal(merged.length, 4);
  assert.equal(merged[0].clocks.tapAt, 42);
  assert.equal(merged[0].at, 1004000);
  assert.equal(await recoverHistory(evidence, () => false), undefined);
}
console.log(
  'PASS automatic recovery, spent notes, zero change, repeated scans, failed and unrelated spends, session cancellation, local history merge',
);
