import { confirmedPaymentTimes } from './paymentTimes';
import { formatEther } from 'viem';
import type { ActivityItem } from './activity';
import type { StoredNote } from './notes';

// Construct private receipts only in memory from the unlocked journal.
// Keep the recipient's shielded address and amounts out of public activity storage.
export function withVaultReceipts(
  items: ActivityItem[],
  notes: StoredNote[],
  pk: string | null,
): ActivityItem[] {
  if (!pk) return items;
  items = confirmedPaymentTimes(items);
  const seen = new Set<string>();
  const groups = new Map<string, { at: number; wei: bigint }>();
  for (const n of notes) {
    if (!n.received || n.pk.toLowerCase() !== pk.toLowerCase() || seen.has(n.cm.toLowerCase())) continue;
    seen.add(n.cm.toLowerCase());
    const hash = n.received.hash.toLowerCase();
    const group = groups.get(hash) ?? { at: n.received.at, wei: 0n };
    group.wei += BigInt(n.amountWei);
    groups.set(hash, group);
  }
  if (!groups.size) return items;
  const result = items.filter((i) => !groups.has(i.hash.toLowerCase()));
  for (const [hash, { at, wei }] of groups)
    result.push({
      hash,
      kind: 'receive',
      amount: formatEther(wei),
      at,
      to: '',
      network: 'arxon',
      token: 'tARX',
      maskBits: 0,
    });
  return result.sort((a, b) => b.at - a.at);
}


export function mergeVaultHistory(local: ActivityItem[], recovered?: ActivityItem[]): ActivityItem[] {
  if (!recovered?.length) return local;
  const rows = new Map(recovered.map(row => [row.hash.toLowerCase(), row]));
  for (const item of local) {
    const key = item.hash.toLowerCase();
    const match = rows.get(key);
    if (!match) rows.set(key, item);
    else rows.set(key, { ...item, ...match, to: item.to || match.to, amount: item.amount || match.amount });
  }
  return Array.from(rows.values()).sort((a, b) => b.at - a.at);
}
