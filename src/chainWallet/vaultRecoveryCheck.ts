import { openRows } from './labV2';
import { formatEther, hexToBytes, toHex, type Hex } from 'viem';
import { DEFAULT_RPC, fetchNoteLeaves, publicClient } from './chain';
import { inspectVault, registry } from './checkDeposits';
import { publicOutputs, type Output } from './liveOutputs';
import type { StoredNote } from './notes';
import { deriveShieldedSkHex } from './shieldedDerive';
import { digest, field } from './vaultHash';
import { vaultSignal } from './vaultSync';

// No saved spending key, backup or journal is an input to the reconstruction.
export function compareRecovery(
  phrase: string,
  index: number,
  leaves: Hex[],
  used: Set<bigint>,
  outputs: Map<Hex, Output>,
  expectedPk: string,
  current: StoredNote[],
  opened = new Map<Hex, import('./noteCipher').NotePlain>(),
) {
  if (
    !leaves.length ||
    new Set(leaves).size !== leaves.length ||
    leaves.some((cm) => outputs.get(cm)?.[0] !== cm)
  )
    throw Error();
  const sk = deriveShieldedSkHex(phrase, index);
  const pk = toHex(hexToBytes(toHex(digest(1n, field(sk)), { size: 32 })).reverse());
  const { found, incoming } = inspectVault(sk, pk, leaves, used, [], outputs, opened);
  const restored = [...found, ...incoming];
  if (field(pk) !== field(expectedPk))
    return 'Key mismatch. This phrase and account do not reproduce the current vault key. Keep this installation and its backups.';
  const saved = current.filter((n) => !n.spent);
  const byCm = new Map(restored.map((n) => [n.cm.toLowerCase(), n]));
  const matches = saved.every((n) => {
    const other = byCm.get(n.cm.toLowerCase());
    return (
      other &&
      other.amountWei === n.amountWei &&
      other.rho.toLowerCase() === n.rho.toLowerCase() &&
      other.cv.toLowerCase() === n.cv.toLowerCase() &&
      field(n.pk) === field(pk)
    );
  });
  const amount = formatEther(restored.reduce((sum, n) => sum + BigInt(n.amountWei), 0n));
  if (
    !matches ||
    saved.length !== restored.length ||
    new Set(saved.map((n) => n.cm.toLowerCase())).size !== saved.length
  )
    return 'Partial match. Rebuilt ' + amount + ' tARX. Keep this installation and all backups.';
  if (!restored.length) return 'Key matches. No unspent notes to test.';
  return (
    'Current vault matches. Rebuilt ' +
    amount +
    ' tARX across ' +
    restored.length +
    (restored.length === 1 ? ' unspent note.' : ' unspent notes.') +
    ' This checks the device phrase only. Your written backup is unverified.'
  );
}

export async function runRecoveryCheck(
  phrase: string,
  index: number,
  expectedPk: string,
  current: StoredNote[],
  active: () => boolean,
) {
  if (![12, 15, 18, 21, 24].includes(phrase.trim().split(/\s+/).length))
    return 'This account needs a phrase-based wallet for this check.';
  if (!active()) throw Error();
  if ((await publicClient(DEFAULT_RPC).getChainId()) !== 7171) throw Error();
  const before = await vaultSignal();
  if (!before || !active()) throw Error();
  const leaves = await fetchNoteLeaves(DEFAULT_RPC);
  if (!leaves?.length || !active()) throw Error();
  // The same public bootstrap ciphertexts ship with every installation.
  const [outputs, used] = await Promise.all([publicOutputs(leaves, false), registry()]);
  if (before !== (await vaultSignal()) || !active()) throw Error();
  const sk = deriveShieldedSkHex(phrase, index);
  const pk = toHex(hexToBytes(toHex(digest(1n, field(sk)), { size: 32 })).reverse());
  const opened = await openRows(sk, pk, outputs, active);
  if (!active() || before !== (await vaultSignal()) || !active()) throw Error();
  return compareRecovery(phrase, index, leaves, used, outputs, expectedPk, current, opened);
}
