import { decodeFunctionData, formatEther, type Hex } from 'viem';
import type { ActivityItem } from './activity';
import { DEFAULT_RPC, PRECOMPILE, publicClient } from './chain';
import { page } from './liveOutputs';
import { SUBMIT_ABI } from './submit801';
import { field } from './vaultHash';

export type Evidence = {
  address: string;
  owned: Map<Hex, bigint>;
  spentValues: Map<bigint, bigint>;
  used: Set<bigint>;
  ownInputs: Set<bigint>;
};

function decode(data: Hex, hash: Hex, at: number) {
  const call = decodeFunctionData({ abi: SUBMIT_ABI, data });
  const base = { hash, at };
  if (call.functionName === 'shield')
    return {
      ...base,
      kind: 'shield' as const,
      outputs: call.args[0].map((o) => o.cm),
      maskBits: call.args[1],
    };
  if (call.functionName === 'unshield')
    return {
      ...base,
      kind: 'unshield' as const,
      inputs: call.args[3].map((i) => field(i.nullifier)),
      to: call.args[0],
      wei: call.args[1],
      outputs: call.args[4].map((o) => o.cm),
      maskBits: call.args[5],
    };
  return {
    ...base,
    kind: 'private' as const,
    inputs: call.args[1].map((i) => field(i.nullifier)),
    outputs: call.args[2].map((o) => o.cm),
    maskBits: call.args[3],
  };
}

type Call = ReturnType<typeof decode>;
// Public metadata only. Recheck old blocks periodically, including after reorganizations.
const cache = new Map<Hex, { until: number; call: Call | null }>();
async function confirmed(hash: Hex) {
  const prior = cache.get(hash);
  if (prior && prior.until > Date.now()) return prior.call;
  const client = publicClient(DEFAULT_RPC);
  const tx = await client.getTransaction({ hash });
  if (
    tx.hash !== hash ||
    !tx.blockHash ||
    tx.blockNumber == null ||
    tx.to?.toLowerCase() !== PRECOMPILE.submit
  )
    return null;
  const receipt = await client.getTransactionReceipt({ hash });
  if (
    receipt.transactionHash !== hash ||
    receipt.blockHash !== tx.blockHash ||
    receipt.blockNumber !== tx.blockNumber
  )
    throw Error('Inconsistent vault receipt');
  let call: Call | null = null;
  if (receipt.status === 'success') {
    const block = await client.getBlock({ blockNumber: tx.blockNumber });
    const at = Number(block.timestamp) * 1000;
    if (block.hash !== tx.blockHash || !Number.isSafeInteger(at) || at <= 0)
      throw Error('Invalid vault block');
    try {
      call = decode(tx.input, hash, at);
    } catch {
      return null;
    }
  }
  if (cache.size >= 4096) cache.delete(cache.keys().next().value!);
  cache.set(hash, { until: Date.now() + 600000, call });
  return call;
}

function project(c: Call, e: Evidence): ActivityItem | null {
  if (new Set(c.outputs).size !== c.outputs.length) return null;
  const credit = c.outputs.reduce((v, cm) => v + (e.owned.get(cm) ?? 0n), 0n);
  const base = {
    hash: c.hash,
    at: c.at,
    maskBits: c.maskBits,
    network: 'arxon' as const,
    token: 'tARX',
    to: '',
  };
  if (c.kind === 'shield')
    return credit > 0n ? { ...base, kind: 'shield', amount: formatEther(credit) } : null;
  if (
    !c.inputs.length ||
    new Set(c.inputs).size !== c.inputs.length ||
    !c.inputs.every((n) => e.used.has(n))
  )
    return null;
  const ours = c.inputs.filter((n) => e.spentValues.has(n));
  if (c.kind === 'private' && credit > 0n && !c.inputs.some((n) => e.ownInputs.has(n)))
    return { ...base, kind: 'receive', amount: formatEther(credit) };
  // Unshield pays the decoded public recipient, not the outer transaction target.
  // Self withdrawals stay a single vault entry. Never infer a private sender.
  if (c.kind === 'unshield' && c.wei > 0n && c.to.toLowerCase() === e.address.toLowerCase() &&
      !ours.length && !c.inputs.some(n => e.ownInputs.has(n))) {
    return { ...base, kind: 'receive', amount: formatEther(c.wei), to: c.to, from: PRECOMPILE.submit };
  }
  if (ours.length !== c.inputs.length) return null;
  const debit = ours.reduce((v, n) => v + e.spentValues.get(n)!, 0n) - credit;
  if (debit <= 0n) return null;
  if (c.kind === 'unshield') {
    if (debit !== c.wei) return null;
    return { ...base, kind: 'unshield', amount: formatEther(c.wei), to: c.to };
  }
  // Net shielded outflow. A private recipient cannot be reconstructed from the chain.
  return { ...base, kind: 'private', amount: formatEther(debit) };
}

// Scan the same public feed for every account, including spends with no output.
// No address, note identifier or nullifier is sent in the requests.
export async function recoverHistory(e: Evidence, active: () => boolean, publish?: (rows: ActivityItem[]) => void) {
  const seen = new Set<Hex>();
  const items: ActivityItem[] = [];
  let incomplete = false;
  for (const group of await page('')) {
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
      if (!active()) return;
      const refs = await page('.' + bucket + '.' + p);
      for (let i = 0; i < refs.length; i += 4) {
        if (!active()) return;
        const start = items.length;
        await Promise.all(
          refs.slice(i, i + 4).map(async (ref) => {
            const hash = ref?.hash as Hex;
            if (
              !/^0x[a-f0-9]{64}$/.test(hash) ||
              ref.to?.toLowerCase() !== PRECOMPILE.submit ||
              seen.has(hash)
            )
              return;
            seen.add(hash);
            const call = await confirmed(hash).catch(() => {
              incomplete = true;
              return null;
            });
            if (!call || !active()) return;
            const item = project(call, e);
            if (item) items.push(item);
          }),
        );
        if (active() && items.length > start) publish?.(items.slice(start));
      }
    }
  }
  return { items: items.sort((a, b) => b.at - a.at), incomplete };
}
