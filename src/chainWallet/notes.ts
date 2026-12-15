import { formatEther, type Hex } from 'viem';

import { currentTree } from './vaultSync';
import { DEFAULT_RPC, fetchNoteLeafCount, fetchNoteLeaves, fetchNoteLeavesRange } from './chain';
import { storage } from './storage';

export type StoredNote = {
  cm: Hex;
  cv: Hex;
  rho: Hex;
  amountWei: string;
  pk: Hex;
  leafIndex: number;
  spent: boolean;
  received?: { hash: Hex; at: number };
};

async function loadJson<T>(read: () => Promise<string | null>, fallback: T): Promise<T> {
  const raw = await read();
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function loadNotes(): Promise<StoredNote[]> {
  const { currentPassword, sessionStore } = await import('./session');
  const { openSecret } = await import('./cryptoBox');
  const pass = currentPassword();
  const box = sessionStore.getNotesBox();
  if (!pass && (box || sessionStore.hasPassword())) return [];
  if (!box && localStorage.getItem('arxon.notesBox') !== null) throw Error('Unreadable vault. Local notes preserved.');
  const encrypted = box && pass ? parseNotes(await openSecret(pass, box)) : [];
  const plain = await storage.getNotes();
  return mergeNotes(encrypted, plain ? parseNotes(plain) : []);
}

function parseNotes(raw: string): StoredNote[] {
  const rows = JSON.parse(raw);
  if (!Array.isArray(rows)) throw Error('Invalid vault records. Original data preserved.');
  return rows;
}

export function mergeNotes(current: StoredNote[], incoming: StoredNote[]) {
  const byCommitment = new Map<string, StoredNote>();
  for (const row of [...current, ...incoming]) {
    const id = row.cm.toLowerCase();
    const old = byCommitment.get(id);
    if (old && (old.pk.toLowerCase() !== row.pk.toLowerCase() ||
      old.rho.toLowerCase() !== row.rho.toLowerCase() || old.amountWei !== row.amountWei ||
      old.cv.toLowerCase() !== row.cv.toLowerCase())) {
      throw Error('Conflicting vault records. Original data preserved.');
    }
    byCommitment.set(id, { ...row, received: old?.received ?? row.received, spent: Boolean(old?.spent || row.spent) });
  }
  return Array.from(byCommitment.values());
}

export async function loadLeaves(): Promise<Hex[]> {
  return loadJson(storage.getLeaves, []);
}

let writes = Promise.resolve();

// Serialize read/merge/seal so a delayed refresh cannot erase a new note or undo a spend.
export async function saveNotes(notes: StoredNote[]): Promise<void> {
  const { currentPassword, sessionStore } = await import('./session');
  const { sealSecret, openSecret } = await import('./cryptoBox');
  const pass = currentPassword();
  const run = writes.then(async () => {
    const check = () => {
      if (pass !== currentPassword() || (!pass && (sessionStore.hasPassword() || sessionStore.getNotesBox()))) {
        throw Error('Unlock the wallet before saving vault records.');
      }
    };
    check();
    const merged = mergeNotes(await loadNotes(), notes);
    const positions = new Map((await loadLeaves()).map((cm, i) => [cm.toLowerCase(), i]));
    for (const row of merged) row.leafIndex = positions.get(row.cm.toLowerCase()) ?? row.leafIndex;
    const payload = JSON.stringify(merged);
    if (pass) {
      const box = await sealSecret(pass, payload);
      if (await openSecret(pass, box) !== payload) throw Error('Vault encryption check failed.');
      check();
      sessionStore.setNotesBox(box);
      await storage.clearNotes();
    } else {
      check();
      await storage.setNotes(payload);
    }
  });
  writes = run.catch(() => {});
  await run;
}

export async function saveLeaves(leaves: Hex[]): Promise<void> {
  await storage.setLeaves(JSON.stringify(leaves));
}

async function applyLeaves(leaves: Hex[]): Promise<void> {
  if (!leaves.length) return;
  await saveLeaves(leaves);
  const notes = await loadNotes();
  await saveNotes(
    notes.map((n) => {
      const idx = leaves.findIndex((l) => l.toLowerCase() === n.cm.toLowerCase());
      return idx >= 0 ? { ...n, leafIndex: idx } : n;
    })
  );
}

/** Rebuild the note tree from 0x800 (insertion order), then fix leafIndex. */
export async function hydrateLeaves(
  rpcUrl: string,
  onProgress?: (msg: string) => void
): Promise<void> {
  onProgress?.('Reading note tree…');
  const count = await fetchNoteLeafCount(rpcUrl);
  if (count == null) {
    const chain = await fetchNoteLeaves(rpcUrl);
    if (chain && chain.length > 0) await applyLeaves(chain);
    return;
  }
  const cached = await loadLeaves();
  if (count < cached.length) {
    const chain = await fetchNoteLeaves(rpcUrl);
    if (chain) await applyLeaves(chain);
    return;
  }
  if (count === cached.length) return;
  onProgress?.(`Reading ${count - cached.length} new notes…`);
  const extra = await fetchNoteLeavesRange(rpcUrl, cached.length, count);
  if (!extra) {
    const chain = await fetchNoteLeaves(rpcUrl);
    if (chain) await applyLeaves(chain);
    return;
  }
  await applyLeaves([...cached, ...extra]);
}

/**
 * Store decrypted notes that already sit in the on-chain tree.
 * Does not append leaves — hydrateLeaves owns canonical order.
 */
export async function adoptIncomingNotes(
  outputs: { cm: Hex; cv: Hex; rho: Hex; amountWei: string; pk: Hex }[],
  ourPk: string
): Promise<StoredNote[]> {
  const leaves = await loadLeaves();
  const notes = await loadNotes();
  const added: StoredNote[] = [];
  const want = ourPk.toLowerCase();
  for (const o of outputs) {
    if (o.pk.toLowerCase() !== want) continue;
    const leafIndex = leaves.findIndex((l) => l.toLowerCase() === o.cm.toLowerCase());
    if (leafIndex < 0) continue;
    if (notes.some((n) => n.cm.toLowerCase() === o.cm.toLowerCase())) continue;
    const row = { ...o, leafIndex, spent: false };
    notes.push(row);
    added.push(row);
  }
  if (added.length) await saveNotes(notes);
  return added;
}

/**
 * Append every output cm (tree order). Keep secrets only for notes we own.
 * Recipient secrets belong on-chain in `encrypted_note`; the other wallet
 * recovers them with `scanIncomingNotes`.
 */
export async function commitOutputs(
  outputs: { cm: Hex; cv: Hex; rho: Hex; amountWei: string; pk: Hex }[],
  ourPk: string | null,
  spentCm?: Hex
): Promise<void> {
  const leaves = await loadLeaves();
  const notes = await loadNotes();
  if (spentCm) {
    const input = notes.find(n => n.cm.toLowerCase() === spentCm.toLowerCase());
    if (!input || !ourPk || input.pk.toLowerCase() !== ourPk.toLowerCase()) throw Error('Vault changed. Refresh this wallet.');
    input.spent = true;
  }
  for (const o of outputs) {
    const existing = leaves.findIndex((l) => l.toLowerCase() === o.cm.toLowerCase());
    const leafIndex = existing >= 0 ? existing : leaves.length;
    if (existing < 0) leaves.push(o.cm);
    if (ourPk && o.pk.toLowerCase() === ourPk.toLowerCase()) {
      if (!notes.some((n) => n.cm.toLowerCase() === o.cm.toLowerCase())) {
        notes.push({ ...o, leafIndex, spent: false });
      }
    }
  }
  // One encrypted journal write for the input and change.
  await saveNotes(notes);
  await saveLeaves(leaves);
}

export async function markSpent(cm: Hex): Promise<void> {
  const notes = await loadNotes();
  await saveNotes(
    notes.map((n) => (n.cm.toLowerCase() === cm.toLowerCase() ? { ...n, spent: true } : n))
  );
}

/** Notes whose commitment is actually in this chain's tree (drops Alice-chain leftovers). */
export function notesOnChain(notes: StoredNote[], leaves: Hex[]): StoredNote[] {
  const set = new Set(leaves.map((l) => l.toLowerCase()));
  return notes.filter((n) => set.has(n.cm.toLowerCase()));
}

export async function loadLiveNotes(rpcUrl: string): Promise<{ leaves: Hex[]; notes: StoredNote[] }> {
  const chain = rpcUrl.replace(/\/$/, '') === DEFAULT_RPC ? await currentTree(DEFAULT_RPC) : await fetchNoteLeaves(rpcUrl);
  if (!chain) {
    throw new Error('Could not read note-tree leaves from 0x800. Check RPC.');
  }
  if (!chain.length) {
    throw new Error(
      'No notes on this chain yet. Shield in first. Notes from the old Alice node cannot be spent here.'
    );
  }
  // The proof must use positions from the same tree as the returned leaves.
  const positions = new Map(chain.map((cm, i) => [cm.toLowerCase(), i]));
  const notes = notesOnChain(await loadNotes(), chain).map(n => ({...n, leafIndex: positions.get(n.cm.toLowerCase())!}));
  return { leaves: chain, notes };
}

export function pickNote(notes: StoredNote[], amountWei: bigint): StoredNote {
  const fit = notes
    .filter((n) => !n.spent && BigInt(n.amountWei) >= amountWei)
    .sort((a, b) => (BigInt(a.amountWei) < BigInt(b.amountWei) ? -1 : 1));
  if (!fit[0]) {
    const shielded = notes.filter((n) => !n.spent);
    const total = shielded.reduce((s, n) => s + BigInt(n.amountWei), BigInt(0));
    throw new Error(
      shielded.length
        ? `No one note covers ${formatEther(amountWei)} tARX (shielded ${formatEther(total)} tARX).`
        : 'No spendable notes on this device. Shield in a new amount (the 0.1 already in the pool cannot be spent without saved secrets).'
    );
  }
  return fit[0];
}

export function shieldedTotal(notes: StoredNote[]): bigint {
  return notes.filter((n) => !n.spent).reduce((s, n) => s + BigInt(n.amountWei), BigInt(0));
}



