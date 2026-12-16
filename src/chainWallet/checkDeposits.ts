import { openRows } from './labV2';
import { indexPaymentTimes } from './paymentTimes';
import { type Hex } from 'viem';
import { currentTree, spentCountKey as count } from './vaultSync';
import { DEFAULT_RPC, publicClient } from './chain';
import { decryptNote, toHex } from './noteCipher';
import { loadNotes, saveNotes, saveLeaves, type StoredNote } from './notes';
import { currentPassword, readShieldedSk, sessionStore } from './session';
import { field, digest } from './vaultHash';
import { publicOutputs, type Output } from './liveOutputs';


// Twox128(NullifierRegistry) followed by Twox128(storage item).
const prefix = '0x54f07c022b388cd2d1fc2a50438d440d';
const spent = prefix + '85339c907952920c9c82b8f62ea3c236';
async function query(method: string, params: unknown[]) {
  const res = await fetch(DEFAULT_RPC + '/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(45000),
  });
  const data = await res.json();
  if (!res.ok || data.error || data.result == null) throw Error();
  return data.result;
}

// Fetch the entire public registry. Never send individual wallet nullifiers to RPC.
export async function registry() {
  const head = await query('chain_getBlockHash', []);
  if (!/^0x[a-f0-9]{64}$/.test(head)) throw Error();
  const n = await query('state_getStorage', [count, head]);
  if (typeof n !== 'string' || !/^0x[a-f0-9]{16}$/.test(n)) throw Error();
  const total = Number(BigInt('0x' + n.slice(2).match(/../g)!.reverse().join('')));
  if (!Number.isSafeInteger(total)) throw Error();
  const set = new Set<bigint>();
  let cursor: string | null = null;
  while (set.size < total) {
    const keys: unknown = await query('state_getKeysPaged', [spent, 500, cursor, head]);
    if (!Array.isArray(keys) || !keys.length || keys.length > 500) throw Error();
    for (const k of keys) {
      if (
        typeof k !== 'string' ||
        !k.startsWith(spent) ||
        !/^0x[a-f0-9]{160}$/.test(k) ||
        (cursor && k <= cursor)
      )
        throw Error();
      const nf = field(k.slice(-64));
      if (set.has(nf)) throw Error();
      set.add(nf);
      cursor = k;
    }
  }
  if (set.size !== total) throw Error();
  return set;
}

export function inspectVault(
  sk: string,
  pk: string,
  leaves: Hex[],
  used: Set<bigint>,
  journal: StoredNote[],
  outputs: Map<Hex, Output>,
  opened = new Map<Hex, import('./noteCipher').NotePlain>(),
) {
  const secret = field(sk),
    owner = field(pk);
  if (!secret || digest(1n, secret) !== owner) throw Error();
  const nk = digest(2n, secret);
  const found: StoredNote[] = [];
  const updates: StoredNote[] = [];
  const owned = new Map<Hex, bigint>();
  const spentValues = new Map<bigint, bigint>();
  function record(cm: Hex, wei: bigint) {
    owned.set(cm, wei);
    const nf = digest(4n, nk, field(cm));
    if (used.has(nf)) spentValues.set(nf, wei);
    return used.has(nf);
  }
  const saved = new Map(journal.map((n) => [n.cm.toLowerCase(), n]));
  for (const [leafIndex, cm] of leaves.entries()) {
    const old = saved.get(cm);
    if (old) {
      if (field(old.pk) !== owner) continue;
      const wei = BigInt(old.amountWei);
      if (wei < 0n || wei % 1000000000n || digest(3n, owner, wei / 1000000000n, field(old.rho)) !== field(cm))
        throw Error();
      const spent = record(cm, wei) || old.spent;
      if (spent !== old.spent || leafIndex !== old.leafIndex) updates.push({ ...old, spent, leafIndex });
      continue;
    }
    const row = outputs.get(cm);
    if (!row || row[0] !== cm) continue;
    const [, cv, cipher] = row;
    const plain = opened.get(cm) ?? decryptNote(cipher, pk);
    if (!plain || !plain.amount) continue;
    const rho = toHex(plain.rho),
      amount = plain.amount;
    if (
      digest(3n, owner, amount, field(rho)) !== field(cm) ||
      digest(9n, amount, field(toHex(plain.blinding))) !== field(cv)
    )
      throw Error();
    if (amount <= 0n || record(cm, amount * 1000000000n)) continue;
    if (amount > 0n)
      found.push({
        cm,
        cv,
        pk: toHex(plain!.pk),
        rho,
        amountWei: (amount * 1000000000n).toString(),
        leafIndex,
        spent: false,
      });
  }
  // A private transfer may also return change to the payer. Compare its public
  // spent identifiers locally. Never query the network with a wallet nullifier.
  const incoming: StoredNote[] = [];
  const ownInputs = new Set<bigint>();
  // A fresh install may no longer store the input that funded the change.
  const candidates = [...found, ...journal].filter(
    (n) => !n.received && outputs.get(n.cm)?.[3] && field(n.pk) === owner,
  );
  if (candidates.length || owned.size) {
    for (const cm of leaves) ownInputs.add(digest(4n, nk, field(cm)));
    for (const note of candidates) {
      const source = outputs.get(note.cm)?.[3];
      if (
        !source ||
        !source.inputs.length ||
        !source.inputs.every((x) => used.has(field(x)) && !ownInputs.has(field(x)))
      )
        continue;
      const received = { hash: source.hash, at: source.at };
      if (!saved.has(note.cm)) {
        incoming.push({ ...note, received });
      } else {
        const index = updates.findIndex((n) => n.cm === note.cm);
        if (index < 0) updates.push({ ...note, received });
        else updates[index] = { ...updates[index], received };
      }
    }
  }
  return { found: found.filter((n) => !incoming.some((i) => i.cm === n.cm)), updates, incoming, owned, spentValues, ownInputs };
}

export async function checkDeposits(address: string, pk: string, rpc: string) {
  const pass = currentPassword(),
    index = sessionStore.accountIndex();
  if (!pass) return;
  const active = () => pass === currentPassword() && index === sessionStore.accountIndex();
  try {
    if (rpc.replace(/\/$/, '') !== DEFAULT_RPC || (await publicClient(rpc).getChainId()) !== 7171)
      throw Error();
    const sk = await readShieldedSk();
    if (!sk || !active()) throw Error();
    const leaves = await currentTree(rpc);
    if (!active()) return;
    await saveLeaves(leaves);
    if (!leaves.length) { indexPaymentTimes([]); return; }
    const rows = await publicOutputs(leaves).catch(() => new Map<Hex, Output>());
    indexPaymentTimes(rows.values());
    const used = await registry();
    const opened = await openRows(sk, pk, rows, active);
    const { found, updates, incoming, owned, spentValues, ownInputs } = inspectVault(sk, pk, leaves, used, await loadNotes(), rows, opened);
    if ((await readShieldedSk()) !== sk || !active()) return;
    if (updates.length || incoming.length) await saveNotes([...updates, ...incoming]);
    if (rows.size !== leaves.length) throw Error('Vault history incomplete');
    const history = { owned, spentValues, used, ownInputs };
    if (!active()) return;
    if (!found.length) return history;
    const missing = found;
    const latest = await registry();
    if (
      latest.size !== used.size ||
      [...used].some((v) => !latest.has(v)) ||
      (await readShieldedSk()) !== sk ||
      !active()
    )
      throw Error();
    const backup = sessionStore.getNotesBox();
    const backupName = 'arxon.vaultBeforeRecovery.7171.' + address.toLowerCase();
    if (backup && !localStorage.getItem(backupName)) localStorage.setItem(backupName, JSON.stringify(backup));
    const tree = await currentTree(rpc);
    if (tree.length !== leaves.length || tree.some((cm, i) => cm !== leaves[i]) || !active()) throw Error();
    await saveLeaves(leaves);
    if (!active()) return;
    await saveNotes(missing);
    const saved = await loadNotes();
    if (
      !active() ||
      !missing.every((n) => saved.some((m) => m.cm === n.cm && !m.spent && m.amountWei === n.amountWei))
    )
      throw Error();
    return history;
  } catch {
    throw Error('Vault sync incomplete');
  }
}



// Read the complete public registry immediately before relaying a proof.
// Never send the selected note or its nullifier to a lookup service.
export async function assertUnspent(sk: string, cm: Hex) {
  const nf = digest(4n, digest(2n, field(sk)), field(cm));
  if ((await registry()).has(nf)) throw Error('This note was spent. Refresh the vault and try again.');
}
