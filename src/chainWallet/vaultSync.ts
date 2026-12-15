import { toFunctionSelector, type Hex } from 'viem';
import { DEFAULT_RPC, PRECOMPILE, publicClient, VIEW_ABI, fetchNoteLeaves } from './chain';

const prefix = '0x54f07c022b388cd2d1fc2a50438d440d';

export const spentCountKey = prefix + 'e8f870fe9db213273774c6fc5efc7355';
// A payment can spend a note without producing a new leaf (a full unshield).
// Poll both signals. This is only a trigger, never evidence for crediting a wallet.
export async function vaultSignal(): Promise<string | null> {
  try {
    const req = (id: number, method: string, params: unknown[]) => ({ jsonrpc: '2.0', id, method, params });
    const response = await fetch(DEFAULT_RPC + '/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(12000),
      body: JSON.stringify([
        req(1, 'eth_call', [
          { to: PRECOMPILE.view, data: toFunctionSelector('getNoteTreeRoot()') },
          'latest',
        ]),
        req(2, 'state_getStorage', [spentCountKey]),
      ]),
    });
    if (!response.ok) return null;
    const list: unknown = await response.json();
    if (!Array.isArray(list) || list.length !== 2 || list.some((x) => x?.error)) return null;
    const root = list.find((x) => x?.id === 1)?.result;
    const count = list.find((x) => x?.id === 2)?.result;
    return /^0x[a-f0-9]{64}$/.test(root) && /^0x[a-f0-9]{16}$/.test(count) ? root + count : null;
  } catch {
    return null;
  }
}

export function syncDue(previous: string | null, next: string | null, last: number, now: number) {
  return previous === null || next !== previous || now - last >= 120000 || now < last;
}

// Cache only public leaves. Recheck the registry even when the tree root is unchanged.
let verifiedTree: { root: Hex; leaves: Hex[] } | undefined;
export async function currentTree(rpc: string) {
  const client = publicClient(rpc);
  const root = () =>
    client.readContract({
      address: PRECOMPILE.view,
      abi: VIEW_ABI,
      functionName: 'getNoteTreeRoot',
    });
  const before = await root().catch(() => null);
  if (before && verifiedTree?.root === before) return verifiedTree.leaves.slice();
  const fresh = await fetchNoteLeaves(rpc);
  if (!fresh) throw Error();
  if (before) {
    if (before !== (await root())) throw Error('Note tree changed. Refresh before retrying.');
    verifiedTree = { root: before, leaves: fresh.slice() };
  }
  return fresh;
}
