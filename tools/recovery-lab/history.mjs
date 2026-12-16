import { readFileSync } from 'node:fs';
import { build, transformSync } from 'esbuild';
import assert from 'node:assert/strict';
import { encodeFunctionData, toHex, hexToBytes } from 'viem';
import { fileURLToPath } from 'node:url';
const dir = fileURLToPath(new URL('../../src/chainWallet/', import.meta.url));
// Exercise initial hook arguments before effects run, including the address dependency.
const provider = readFileSync(new URL('../../src/chainWallet/ChainWalletContext.tsx', import.meta.url), 'utf8');
const start = provider.indexOf('export function ChainWalletProvider(');
const end = provider.indexOf('  const shieldedBalance = useMemo', start);
assert.ok(start >= 0 && end > start);
const startup = provider.slice(start, end).replace('export function', 'function') + '\nreturn address; }';
const { code } = transformSync(startup, { loader: 'tsx', target: 'esnext' });
const initialize = new Function('useState', 'useRef', 'useMemo', 'useEffect', 'DEFAULT_RPC',
  code + '\nreturn ChainWalletProvider({});');
assert.equal(initialize(value => [value, () => {}], value => ({ current: value }),
  fn => fn(), () => {}, 'lab'), null);
console.log('PASS wallet provider startup');

const modules = {
  chain:
    "export const PRECOMPILE={submit:'0x801'}, DEFAULT_RPC='lab', SCAN_URL='feed', publicClient=()=>globalThis.client",
  notes:
    'export const loadNotes=async()=>globalThis.notes,saveNotes=async rows=>globalThis.notes.push(...rows),saveLeaves=async()=>{}',
  session:
    'export const sessionStore={accountIndex:()=>0,getNotesBox:()=>null}, currentPassword=()=>globalThis.pass,readShieldedSk=()=>globalThis.secret',
  vaultOutputs: 'export const outputs=[]',
  vaultSync: "export const currentTree=async()=>globalThis.tree,spentCountKey='count'",
};
const bundle = await build({
  stdin: {
    resolveDir: dir,
    contents: ['noteCipher', 'checkDeposits', 'vaultHistory', 'vaultReceipts', 'submit801', 'vaultHash', 'portfolioSync', 'publicHistory']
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

  pass: 'lab',
  secret: word(7),
  localStorage: { getItem: () => null, setItem: () => {} },
});
function note(i, tenths, pk = word(digest(1n, 7n))) {
  const amount = BigInt(tenths) * 100000000n;
  const cm = word(digest(3n, field(pk), amount, BigInt(i)));
  // Deterministic synthetic test inputs only.
  const encryptedNote = toHex(api.encryptNote({
    pk:hexToBytes(pk), amount, rho:hexToBytes(word(i)), blinding:hexToBytes(word(i))
  }, new Uint8Array(16).fill(i)));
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
  const batches = [];
  const { items: rows, incomplete } = await recoverHistory(evidence, () => true, batch => batches.push(batch));
  assert.ok(batches.length >= 2);
  assert.equal(batches.flat().length, 4);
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


const pair = {publicAmount:'0.7998',shieldedAmount:'0.2'};
assert.deepEqual(await api.stablePair(async ()=>'same', async ()=>pair), pair);
const signals = ['before','after'];
await assert.rejects(api.stablePair(async ()=>signals.shift(), async ()=>pair));
let box;
globalThis.localStorage = {setItem:(_, value)=>box=value,getItem:()=>box,removeItem:()=>box=null};
const sample = [{hash:word(1),kind:'shield',amount:'0.23456789'}];
await api.remember('test','ownerA',sample,()=>true);
assert.ok(box && !box.includes('0.23456789') && !box.includes('ownerA'));
assert.deepEqual(await api.preview('test','ownerA'),sample);
assert.deepEqual(await api.preview('test','ownerB'),[]);
assert.deepEqual(await api.preview('bad','ownerA'),[]);
api.dropPreview();
await api.remember('test','ownerA',sample,()=>false);
assert.equal(box,null);
console.log('PASS progressive history, balance consistency, encrypted preview, owner isolation, logout');

// One received note followed by a private spend returning change.
const incoming = note(7, 3), returned = note(8, 2);
const none = { present: false, outputIndex: 0, id: word(0) };
const foreign = { ...input(a), nullifier: word(91) };
add(7, 'submitPrivateTransfer', [word(0), [foreign], [incoming], 7, 99n, none, none, proofs]);
add(8, 'submitPrivateTransfer', [word(0), [input(incoming)], [{...a,cm:word(92)},returned], 7, 99n, none, none, proofs]);
refs.splice(0, refs.length, txs.get(word(8)), txs.get(word(7)));
const nf = field(input(incoming).nullifier);
const recovered = await recoverHistory({
  owned: new Map([[incoming.cm,3n*10n**17n],[returned.cm,2n*10n**17n]]),
  spentValues: new Map([[nf,3n*10n**17n]]), used:new Set([nf,91n]), ownInputs:new Set([nf])
},()=>true);
assert.deepEqual(recovered.items.map(r=>[r.kind,r.amount]),[['private','0.1'],['receive','0.3']]);
console.log('PASS private receipt and outgoing amount after change');

const storage = new Map();
globalThis.localStorage = { getItem:key=>storage.get(key), setItem:(key,value)=>storage.set(key,value),
  removeItem:key=>storage.delete(key) };
await api.savePair('pw','lab',pair,()=>true);
assert.deepEqual(await api.cachedPair('pw','lab'),pair);
assert.ok(!JSON.stringify([...storage]).includes('0.7998'));
assert.equal(await api.cachedPair('pw','other'),undefined);
assert.equal(await api.cachedPair('wrong','lab'),undefined);
await api.savePair('pw','lab',{...pair,publicAmount:'500'},()=>false);
assert.deepEqual(await api.cachedPair('pw','lab'),pair);
api.dropPreview();
assert.equal(await api.cachedPair('pw','lab'),undefined);
await assert.rejects(api.assertUnspent(secret,b.cm), /spent/);
await api.assertUnspent(secret,a.cm);
console.log('PASS encrypted balance preview, owner isolation, cancellation, live spent-note check');

const peer='0x'+'ab'.repeat(20);
const native=(id,from,to)=>({hash:word(id),from,to,blockNumber:BigInt(id),blockHash:word(id+200),input:'0x',value:10n**18n});
const direct=[native(10,peer,recipient),native(11,recipient,peer),native(5,peer,recipient),
  native(12,peer,peer),native(13,recipient,'0x801'),{...native(14,peer,recipient),input:'0x1234'}];
for (const tx of direct) txs.set(tx.hash,tx);
const urls=[];
globalThis.fetch=async url=>{
  urls.push(url);
  return {ok:true,json:async()=>url.endsWith('all.json')?[[123,7]]:[...direct.map(tx=>({...tx,to:recipient})),direct[0]]};
};
const payments=await api.publicHistory(recipient,()=>true);
assert.equal(payments.incomplete,false);
assert.deepEqual(payments.items.map(x=>[x.kind,x.amount,x.at]),[['receive','1',1010000],['transfer','1',1011000]]);
assert.deepEqual(urls,['feed/feed/all.json','feed/feed/all.123.0.json']);
console.log('PASS public receipts and sends, shared feed, duplicate, reverted, forged and contract exclusions');

// Exercise the actual public send boundary with no signer or network.
const sendStart = provider.indexOf('async function sendLegacy(');
assert.ok(sendStart >= 0 && sendStart < start);
const sendCode = transformSync(provider.slice(sendStart,start), {loader:'tsx',target:'esnext'}).code;
let submitted = 0, liveWei = 1n;
const send = new Function('walletClient','currentPassword','DEFAULT_RPC','resolveAccount','publicClient','sessionStore',
  sendCode+'\nreturn sendLegacy;')(
  ()=>({sendTransaction:()=>++submitted}),()=> 'pw','lab',()=>({address:recipient}),
  ()=>({getChainId:async()=>7171,getBalance:async()=>liveWei}),{accountIndex:()=>0,hasPassword:()=>true});
await assert.rejects(send('lab','mock',{to:peer,value:2n}));
assert.equal(submitted,0);
liveWei = 3n;
await send('lab','mock',{to:peer,value:2n});
assert.equal(submitted,1);
console.log('PASS public submission checks live funds before signing');

// Independent sender and receiver, each restored without a local journal.
tree.length = 0;
const receiverPk = word(digest(1n, 11n));
const funded = note(21, 2, pk);
const paid = note(22, 1, receiverPk);
const refund = note(23, 1, pk);
const origin = {hash:word(25),at:1025000,inputs:[input(funded).nullifier]};
const outputs = new Map([funded,paid,refund].map(o=>[o.cm,
  [o.cm,o.cv,o.encryptedNote,o===funded ? undefined : origin]]));
const used = new Set([field(input(funded).nullifier)]);
const inspect = (n, journal=[])=>api.inspectVault(word(n),word(digest(1n,n)),tree,used,journal,outputs);
const sender = inspect(7n);
const receiver = inspect(11n);
assert.deepEqual(sender.found.map(n=>n.cm),[refund.cm]);
assert.equal(sender.incoming.length,0);
assert.deepEqual(receiver.incoming.map(n=>n.cm),[paid.cm]);
assert.equal(receiver.found.length,0);
assert.equal(receiver.incoming[0].received.hash,origin.hash);
assert.equal(inspect(11n,receiver.incoming).incoming.length,0);
assert.equal(inspect(7n,sender.found).found.length,0);
assert.equal(inspect(12n).owned.size,0);
add(25,'submitPrivateTransfer',[word(0),[input(funded)],[paid,refund],7,99n,none,none,proofs]);
globalThis.fetch=async url=>({ok:true,json:async()=>url.endsWith('.0.json')
  ? [txs.get(word(25)),txs.get(word(25))] : [[1,2]]});
for (const [e,kind] of [[sender,'private'],[receiver,'receive']]) {
  const result=await recoverHistory({...e,used},()=>true);
  assert.deepEqual(result.items.map(i=>[i.kind,i.amount]),[[kind,'0.1']]);
}
used.add(digest(4n,digest(2n,11n),field(paid.cm)));
assert.equal(inspect(11n).incoming.length,0);
assert.equal(inspect(11n,receiver.incoming).updates[0].spent,true);
assert.deepEqual(inspect(7n).found.map(n=>n.cm),[refund.cm]);
console.log('PASS independent restores, change ownership, rescan, unrelated key, duplicate hash and spent receipt');
