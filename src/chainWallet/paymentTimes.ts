import type { ActivityItem } from './activity';
import type { Hex } from 'viem';

// Public transaction metadata only. Rebuilt after validating the current tree.
let times = new Map<string, number>();
export function indexPaymentTimes(rows: Iterable<[Hex, Hex, Hex, { hash: Hex; at: number }?]>) {
  const next = new Map<string, number>();
  for (const [, , , origin] of rows) {
    if (origin && Number.isSafeInteger(origin.at) && origin.at > 0)
      next.set(origin.hash.toLowerCase(), origin.at);
  }
  times = next;
}

export function confirmedPaymentTimes(items: ActivityItem[]): ActivityItem[] {
  let changed = false;
  const result = items.map((item) => {
    if (item.network !== 'arxon' || item.kind !== 'private') return item;
    const at = times.get(item.hash.toLowerCase());
    if (!at || at === item.at) return item;
    changed = true;
    return { ...item, at };
  });
  return changed ? result.sort((a, b) => b.at - a.at) : items;
}
