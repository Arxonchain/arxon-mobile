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
const balanceKey = 'arxon.balancePreview.7171';
const key = 'arxon.historyPreview.7171';
export function dropPreview() {
  try { localStorage.removeItem(key); localStorage.removeItem(balanceKey); } catch { /* Optional */ }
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

export async function cachedPair(pass: string, owner: string): Promise<Pair | undefined> {
  try {
    const raw = localStorage.getItem(balanceKey);
    if (!raw) return;
    const data = JSON.parse(await openSecret(pass, JSON.parse(raw)));
    const valid = (n: unknown) => typeof n === 'string' && /^\d{1,78}(\.\d{1,18})?$/.test(n);
    if (data.owner === owner && valid(data.publicAmount) && valid(data.shieldedAmount))
      return { publicAmount: data.publicAmount, shieldedAmount: data.shieldedAmount };
  } catch { /* A missing or corrupt preview must never interrupt live sync. */ }
}

export async function savePair(pass: string, owner: string, pair: Pair, active: () => boolean) {
  try {
    const box = await sealSecret(pass, JSON.stringify({owner, ...pair}));
    if (active()) localStorage.setItem(balanceKey, JSON.stringify(box));
  } catch { /* Optional display cache */ }
}
