import type { ActivityItem } from './activity';
import { openSecret, sealSecret } from './cryptoBox';

export type Pair = { publicAmount: string; shieldedAmount: string };
export async function stablePair<T extends Pair>(signal: () => Promise<string | null>, read: () => Promise<T>) {
  const before = await signal();
  if (!before) throw Error('Vault state unavailable');
  const pair = await read();
  if (before !== await signal()) throw Error('Vault changed during balance sync');
  return pair;
}

// One disposable encrypted preview. Never used to determine balance, spendability or receipt status.
const key = 'arxon.historyPreview.7171';
export function dropPreview() {
  try { localStorage.removeItem(key); } catch { /* Optional */ }
}
export async function preview(pass: string, owner: string): Promise<ActivityItem[]> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const data = JSON.parse(await openSecret(pass, JSON.parse(raw)));
    return data.owner === owner && Array.isArray(data.rows) ? data.rows : [];
  } catch { return []; }
}
export async function remember(pass: string, owner: string, items: ActivityItem[], active: () => boolean) {
  try {
    const box = await sealSecret(pass, JSON.stringify({owner, rows: items.slice(0, 80)}));
    if (active()) localStorage.setItem(key, JSON.stringify(box));
  } catch { /* Missing or full storage cannot block sync */ }
}
