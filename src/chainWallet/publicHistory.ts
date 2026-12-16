import { formatEther, type Hex } from 'viem';
import { DEFAULT_RPC, publicClient, PRECOMPILE, SCAN_URL } from './chain';
import type { ActivityItem } from './activity';

async function feed(suffix: string) {
  const r = await fetch(SCAN_URL + '/feed/all' + suffix + '.json', {
    cache:'no-store', signal:AbortSignal.timeout(15000), credentials:'omit'
  });
  if (!r.ok) throw Error();
  const rows: unknown = await r.json();
  if (!Array.isArray(rows)) throw Error();
  return rows;
}

// The shared public feed supplies candidates only. Verify direct native transfers
// against the transaction, successful receipt and canonical block on the configured RPC.
export async function publicHistory(address: string, active: () => boolean,
  publish?: (items: ActivityItem[]) => void) {
  const owner = address.toLowerCase();
  const items: ActivityItem[] = [];
  const seen = new Set<Hex>();
  const client = publicClient(DEFAULT_RPC);
  let incomplete = false;
  let pages = 0;
  try {
    if (await client.getChainId() !== 7171) throw Error();
    for (const group of await feed('')) {
      if (!Array.isArray(group)) throw Error();
      const [bucket,count] = group;
      if (!Number.isSafeInteger(bucket) || bucket < 0 || !Number.isSafeInteger(count) || count < 0) throw Error();
      for (let p=0; p*40<count; ++p) {
        if (!active()) return;
        if (++pages > 128) throw Error();
        const rows = await feed('.'+bucket+'.'+p);
        if (rows.length > 40 || !rows.length) throw Error();
        for (const row of rows) {
          if (!active()) return;
          const hash = row?.hash as Hex;
          if (!/^0x[a-f0-9]{64}$/.test(hash) || seen.has(hash) ||
              (String(row.from).toLowerCase() !== owner && String(row.to).toLowerCase() !== owner)) continue;
          seen.add(hash);
          try {
            const tx = await client.getTransaction({hash});
            if (tx.hash !== hash || !tx.blockHash || tx.blockNumber == null) throw Error();
            const to = tx.to?.toLowerCase(), from = tx.from.toLowerCase();
            if (!to || to === PRECOMPILE.submit || tx.value <= 0n || tx.input !== '0x' ||
                (from !== owner && to !== owner)) continue;
            const receipt = await client.getTransactionReceipt({hash});
            if (receipt.transactionHash !== hash || receipt.blockHash !== tx.blockHash ||
                receipt.blockNumber !== tx.blockNumber) throw Error();
            if (receipt.status !== 'success') continue;
            const block = await client.getBlock({blockNumber:tx.blockNumber});
            const at = Number(block.timestamp)*1000;
            if (block.hash !== tx.blockHash || !Number.isSafeInteger(at) || at <= 0) throw Error();
            const item: ActivityItem = { hash, from, to, at, amount:formatEther(tx.value),
              kind:from === owner ? 'transfer' : 'receive', maskBits:0, token:'tARX', network:'arxon' };
            items.push(item);
            if (active()) publish?.([item]);
          } catch { incomplete = true; }
        }
      }
    }
  } catch { incomplete = true; }
  return {items, incomplete};
}
