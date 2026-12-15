import {compareRecovery} from './vaultRecoveryCheck';
import { withVaultReceipts } from './vaultReceipts';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { hexToBytes, toHex, type Hex } from 'viem';
import { deriveShieldedSkHex } from './shieldedDerive';
import { digest, field } from './vaultHash';
import { encryptNote } from './noteCipher';
import { inspectVault } from './checkDeposits';
import { commitOutputs, loadNotes, saveNotes, shieldedTotal } from './notes';
import { rememberPassword, readShieldedSk, sessionStore, unlockWithPassword } from './session';
import { sealSecret, hashPassword } from './cryptoBox';
import type { Output } from './liveOutputs';
vi.mock('./chain', () => ({ DEFAULT_RPC: 'https://rpc-test.arxonchain.org', PRECOMPILE: {}, SCAN_URL: '' }));
vi.mock('./storage', () => ({
  storage: {
    getNotes: async () => null,
    clearNotes: async () => {},
    getShieldedSk: async () => null,
    getLeaves: async () => JSON.stringify(leaves),
    setLeaves: async () => {},
    clearShieldedSk: async () => {},
  },
}));
vi.mock('./debugWalletIngest', () => ({ debugWalletLog: () => {}, storageLeakFlags: () => ({}) }));
function le(n: bigint) {
  return toHex(hexToBytes(toHex(n, { size: 32 })).reverse());
}
const phrase = 'isolated vault fixture only',
  sk = deriveShieldedSkHex(phrase),
  pk = le(digest(1n, field(sk)));
const peer = deriveShieldedSkHex('other fixture'),
  peerPk = le(digest(1n, field(peer)));
function note(owner: Hex, amount: bigint, r: bigint) {
  const cm = le(digest(3n, field(owner), amount, r)),
    cv = le(digest(9n, amount, 4n));
  const cipher = toHex(
    encryptNote(
      { pk: hexToBytes(owner), amount, rho: hexToBytes(le(r)), blinding: hexToBytes(le(4n)) },
      new Uint8Array(16),
    ),
  );
  return {
    cm,
    cv,
    pk: owner,
    amountWei: String(amount * 1000000000n),
    rho: le(r),
    leafIndex: 0,
    spent: false,
    cipher,
  };
}
const input = note(pk, 1000000000n, 1n),
  payment = note(peerPk, 400000000n, 2n),
  change = note(pk, 600000000n, 3n);
const rows = [input, payment, change];
const leaves = [...Array.from({ length: 63 }, (_, i) => le(BigInt(i + 100))), ...rows.map((n) => n.cm)];
const outputs = new Map<Hex, Output>(rows.map((n) => [n.cm, [n.cm, n.cv, n.cipher]]));
const used = new Set([digest(4n, digest(2n, field(sk)), field(input.cm))]);
beforeEach(() => {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => data.set(k, v),
    removeItem: (k: string) => data.delete(k),
  });
  rememberPassword('fixture');
});
describe('vault continuity', () => {
  it('restores sender change past the old cutoff with a fresh key derivation', () => {
    const result = inspectVault(deriveShieldedSkHex(phrase), pk, leaves, used, [], outputs);
    expect(result.found.map((n) => n.cm)).toEqual([change.cm]);
    expect(result.found[0].leafIndex).toBe(65);
  });
  it('only restores the payment for the recipient', () => {
    expect(inspectVault(peer, peerPk, leaves, used, [], outputs).found.map((n) => n.cm)).toEqual([
      payment.cm,
    ]);
  });
  it('reconciles a pre-payment backup without reviving its input', () => {
    const { found, updates } = inspectVault(sk, pk, leaves, used, [input], outputs);
    expect(updates[0].spent).toBe(true);
    expect(shieldedTotal([...updates, ...found])).toBe(600000000000000000n);
    expect(inspectVault(sk, pk, leaves, used, [...updates, ...found], outputs).found).toEqual([]);
  });
  it('persists spent and change together through stale envelope unlock', async () => {
    sessionStore.setPass(await hashPassword('fixture'));
    sessionStore.setBox(
      await sealSecret('fixture', JSON.stringify({ v: 2, mnemonic: phrase, sk, notes: [input] })),
    );
    await saveNotes([input]);
    await commitOutputs([payment, change], pk, input.cm);
    rememberPassword(null);
    expect(await unlockWithPassword('fixture')).toBe(phrase);
    await saveNotes([input]);
    const saved = await loadNotes();
    expect(saved).toHaveLength(2);
    expect(saved.find((n) => n.cm === input.cm)?.spent).toBe(true);
    expect(shieldedTotal(saved)).toBe(600000000000000000n);
  });
  it('rejects mismatched keys, corrupt commitments and unreadable key boxes', async () => {
    expect(() => inspectVault(peer, pk, leaves, used, [], outputs)).toThrow();
    expect(() => inspectVault(sk, pk, leaves, used, [{ ...input, rho: change.rho }], outputs)).toThrow();
    localStorage.setItem('arxon.shieldedSkBox', 'broken');
    await expect(readShieldedSk()).rejects.toThrow();
  });
});

it('credits a private receipt automatically and repairs history without double counting', async () => {
  const map = new Map(outputs);
  const hash = le(99n),
    at = 1760000000000;
  const origin = { hash, at, inputs: [le(digest(4n, digest(2n, field(sk)), field(input.cm)))] };
  for (const o of [payment, change]) map.set(o.cm, [o.cm, o.cv, o.cipher, origin]);
  const scan = inspectVault(peer, peerPk, leaves, used, [], map);
  expect(scan.found).toHaveLength(0);
  expect(scan.incoming.map((n) => n.cm)).toEqual([payment.cm]);
  const sender = inspectVault(sk, pk, leaves, used, [], map);
  expect(sender.incoming).toHaveLength(0);
  expect(sender.found.map((n) => n.cm)).toEqual([change.cm]);
  await saveNotes([payment]);
  const backfill = inspectVault(peer, peerPk, leaves, used, await loadNotes(), map);
  expect(backfill.incoming).toHaveLength(0);
  await saveNotes(backfill.updates);
  await saveNotes([payment]);
  const saved = await loadNotes();
  expect(shieldedTotal(saved)).toBe(400000000000000000n);
  const history = withVaultReceipts([], saved, peerPk);
  expect(history).toMatchObject([{ hash, at, amount: '0.4', kind: 'receive' }]);
  expect(withVaultReceipts(history, [...saved, ...saved], peerPk)).toEqual(history);
  expect(withVaultReceipts([], saved, pk)).toEqual([]);
  expect(inspectVault(peer, peerPk, leaves, used, saved, map).updates).toEqual([]);
});

it('reconstructs from a phrase with no saved journal and compares individual commitments',()=>{
  expect(compareRecovery(phrase,0,leaves.slice(63),used,outputs,pk,[change])).toContain('Rebuilt 0.6 tARX');
  expect(compareRecovery(phrase,0,leaves.slice(63),used,outputs,pk,[{...change,cm:payment.cm}])).toContain('Partial match');
  expect(compareRecovery(phrase,1,leaves.slice(63),used,outputs,pk,[change])).toContain('Key mismatch');
  expect(()=>compareRecovery(phrase,0,leaves,used,outputs,pk,[change])).toThrow();
});
it('cannot silently use a saved note when the chain ciphertext is unavailable',()=>{
  const partial=new Map(outputs);
  partial.set(change.cm,[change.cm,change.cv,'0x']);
  expect(compareRecovery(phrase,0,leaves.slice(63),used,partial,pk,[change])).toContain('Partial match');
});

