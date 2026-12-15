import { decodeFunctionData, type Hex } from 'viem';
import { PRECOMPILE, DEFAULT_RPC, SCAN_URL, publicClient } from './chain';
import { SUBMIT_ABI } from './submit801';
import { outputs as bootstrap } from './vaultOutputs';
type OutputWire = {
  cm: Hex;
  cv: Hex;
  encryptedNote: Hex;
};

function asOutput(row: unknown): OutputWire | null {
  if (!row || typeof row !== 'object') return null;
  const named = row as { cm?: Hex; cv?: Hex; encryptedNote?: Hex };
  const arr = Array.isArray(row) ? row : null;
  const cm = named.cm ?? (arr?.[0] as Hex | undefined);
  const cv = named.cv ?? (arr?.[1] as Hex | undefined);
  const encryptedNote = named.encryptedNote ?? (arr?.[4] as Hex | undefined);
  if (!cm || !cv || !encryptedNote) return null;
  return { cm, cv, encryptedNote };
}

function outputsFromInput(input: Hex | undefined): OutputWire[] {
  if (!input || input === '0x') return [];
  try {
    const decoded = decodeFunctionData({ abi: SUBMIT_ABI, data: input }) as {
      functionName: string;
      args: readonly unknown[];
    };
    let rows: unknown[] = [];
    if (decoded.functionName === 'shield') rows = (decoded.args[0] as unknown[]) ?? [];
    else if (decoded.functionName === 'submitPrivateTransfer') rows = (decoded.args[2] as unknown[]) ?? [];
    else if (decoded.functionName === 'unshield') rows = (decoded.args[4] as unknown[]) ?? [];
    return rows.map(asOutput).filter((row): row is OutputWire => row != null);
  } catch {
    /* not 0x801 */
  }
  return [];
}

export type Origin = { hash: Hex; at: number; inputs: Hex[] };
export type Output = [Hex, Hex, Hex, Origin?];
const key = 'arxon.publicVault.v2.7171';
const word = /^0x[a-f0-9]{64}$/;
export async function page(suffix: string) {
  const res = await fetch(SCAN_URL + '/feed/' + PRECOMPILE.submit + suffix + '.json', {
    cache: 'no-store',
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw Error();
  const rows: unknown = await res.json();
  if (!Array.isArray(rows)) throw Error();
  return rows;
}
// Public ciphertexts only. The initial cache is optional and never sets the scan limit.
export async function publicOutputs(leaves: Hex[], useDeviceCache = true) {
  const tree = new Set(leaves),
    result = new Map<Hex, Output>();
  for (const row of bootstrap) if (tree.has(row[0])) result.set(row[0], row);
  try {
    for (const row of JSON.parse((useDeviceCache && localStorage.getItem(key)) || '[]')) {
      if (
        Array.isArray(row) &&
        (row.length === 3 ||
          (row.length === 4 &&
            word.test(row[3]?.hash) &&
            Number.isSafeInteger(row[3].at) &&
            Array.isArray(row[3].inputs) &&
            row[3].inputs.every((x: string) => word.test(x)))) &&
        tree.has(row[0]) &&
        word.test(row[1]) &&
        /^0x(?:[a-f0-9]{2}){1,166}$/.test(row[2])
      )
        result.set(row[0], row as Output);
    }
  } catch {
    /* Optional cache */
  }
  if (result.size === tree.size) return result;
  const client = publicClient(DEFAULT_RPC);
  const groups = await page('');
  for (const group of groups) {
    if (!Array.isArray(group)) throw Error();
    const [bucket, count] = group;
    if (
      !Number.isSafeInteger(bucket) ||
      bucket < 0 ||
      !Number.isSafeInteger(count) ||
      count < 0 ||
      count > 100000
    )
      throw Error();
    for (let p = 0; p * 40 < count; p++) {
      const refs = await page('.' + bucket + '.' + p);
      for (let i = 0; i < refs.length; i += 4) {
        await Promise.all(
          refs.slice(i, i + 4).map(async (r) => {
            if (!word.test(r?.hash) || r.to?.toLowerCase() !== PRECOMPILE.submit) return;
            const hash = r.hash as Hex;
            const tx = await client.getTransaction({ hash });
            if (tx.hash !== hash || !tx.blockHash || tx.to?.toLowerCase() !== PRECOMPILE.submit) return;
            const rows = outputsFromInput(tx.input).filter((o) => tree.has(o.cm) && !result.has(o.cm));
            if (!rows.length) return;
            const decoded = decodeFunctionData({ abi: SUBMIT_ABI, data: tx.input });
            // Both requests are for public transaction data. Bind the timestamp to the
            // exact mined block and still require the successful receipt before credit.
            const [receipt, mined] = await Promise.all([
              client.getTransactionReceipt({ hash }),
              decoded.functionName === 'submitPrivateTransfer' && tx.blockNumber != null
                ? client.getBlock({ blockNumber: tx.blockNumber })
                : Promise.resolve(null),
            ]);
            if (
              receipt.status !== 'success' ||
              receipt.transactionHash !== hash ||
              receipt.blockHash !== tx.blockHash
            )
              return;
            let origin: Origin | undefined;
            if (decoded.functionName === 'submitPrivateTransfer') {
              const block = mined ?? await client.getBlock({ blockNumber: receipt.blockNumber });
              if (block.hash !== receipt.blockHash) throw Error('Unconfirmed payment block');
              const at = Number(block.timestamp) * 1000;
              if (!Number.isSafeInteger(at) || at <= 0) throw Error();
              origin = { hash, at, inputs: decoded.args[1].map((i) => i.nullifier) };
            }
            for (const o of rows)
              result.set(
                o.cm,
                origin ? [o.cm, o.cv, o.encryptedNote, origin] : [o.cm, o.cv, o.encryptedNote],
              );
          }),
        );
        if (result.size === tree.size) break;
      }
      try {
        if (useDeviceCache) localStorage.setItem(key, JSON.stringify([...result.values()]));
      } catch {
        /* Optional cache */
      }
      if (result.size === tree.size) return result;
    }
  }
  return result;
}

