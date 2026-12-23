import type { Address, Hex } from 'viem';

import type { TxClocks } from './clocks';
import { inspectTx } from './inspect';
import { storage } from './storage';
import { TITLE_RECEIVED, creditedToYourPublicCopy, notifyTx } from './txNotify';

export type ActivityKind = 'shield' | 'transfer' | 'private' | 'unshield' | 'onchain' | 'receive' | 'swap';

export type ActivityItem = {
  hash: string;
  kind: ActivityKind;
  vaultIndex?: number;
  to: string;
  /** Sender / source-chain wallet. Distinct from `to` on receives, sends, and bridges. */
  from?: string;
  amount: string;
  maskBits: number;
  at: number;
  token?: string;
  network?: 'arxon' | 'ethereum' | 'bitcoin' | 'solana';
  clocks?: TxClocks;
};

const MAX = 120;

export function activityLabel(kind: ActivityKind) {
  if (kind === 'shield') return 'Shield';
  if (kind === 'private') return 'Private';
  if (kind === 'unshield') return 'Unshield';
  if (kind === 'transfer') return 'Sent';
  if (kind === 'receive') return 'Received';
  if (kind === 'swap') return 'Swap';
  return 'On-chain';
}

export async function loadActivity(): Promise<ActivityItem[]> {
  const raw = await storage.getActivity();
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as ActivityItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function pushActivity(item: ActivityItem): Promise<void> {
  const prev = await loadActivity();
  const next = [item, ...prev.filter((row) => row.hash.toLowerCase() !== item.hash.toLowerCase())].slice(
    0,
    MAX
  );
  await storage.setActivity(JSON.stringify(next));
}

export async function saveClocks(hash: Hex, clocks: TxClocks): Promise<void> {
  const prev = await loadActivity();
  const next = prev.map((row) =>
    row.hash.toLowerCase() === hash.toLowerCase() ? { ...row, clocks } : row
  );
  await storage.setActivity(JSON.stringify(next));
}

export async function mergeChainActivity(rows: ActivityItem[]): Promise<ActivityItem[]> {
  if (!rows.length) return loadActivity();
  const prev = await loadActivity();
  const byHash = new Map(prev.map((row) => [row.hash.toLowerCase(), row]));
  for (const row of rows) {
    const key = row.hash.toLowerCase();
    const old = byHash.get(key);
    if (!old) {
      byHash.set(key, row);
      continue;
    }
    byHash.set(key, {
      ...old,
      amount: old.amount || row.amount,
      token: old.token && old.token !== 'ARX' && old.token !== 'tARX' ? old.token : row.token || old.token,
      network: old.network && old.network !== 'arxon' ? old.network : row.network || old.network,
      kind: old.kind === 'onchain' ? row.kind : old.kind,
      to: old.to || row.to,
      from: old.from || row.from,
      at: old.at && row.at ? Math.min(old.at, row.at) : row.at || old.at,
    });
  }
  const next = [...byHash.values()].sort((a, b) => b.at - a.at).slice(0, MAX);
  await storage.setActivity(JSON.stringify(next));
  return next;
}

export async function mergeHashes(hashes: Hex[], from: Address): Promise<ActivityItem[]> {
  const prev = await loadActivity();
  const have = new Set(prev.map((row) => row.hash.toLowerCase()));
  const extra: ActivityItem[] = hashes
    .filter((h) => !have.has(h.toLowerCase()))
    .map((hash) => ({
      hash,
      kind: 'onchain',
      to: from,
      amount: '',
      maskBits: 0,
      at: Date.now(),
      network: 'arxon',
    }));
  const next = [...extra, ...prev].slice(0, MAX);
  await storage.setActivity(JSON.stringify(next));
  return next;
}

/** Scan result with amount and Received vs Sent when the tx can be decoded. */
export async function mergeIncoming(rpcUrl: string, hashes: Hex[], address: Address): Promise<ActivityItem[]> {
  const prev = await loadActivity();
  const have = new Set(prev.map((row) => row.hash.toLowerCase()));
  const extra: ActivityItem[] = [];
  const want = address.toLowerCase();
  for (const hash of hashes) {
    if (have.has(hash.toLowerCase())) continue;
    try {
      const tx = await inspectTx(rpcUrl, hash);
      const toUs = (tx.to ?? '').toLowerCase() === want;
      const fromUs = tx.from.toLowerCase() === want;
      const kind: ActivityKind =
        toUs && !fromUs && (tx.kind === 'transfer' || tx.kind === 'unshield')
          ? 'receive'
          : tx.kind === 'other'
            ? 'onchain'
            : tx.kind;
      extra.push({
        hash,
        kind,
        from: tx.from,
        to: tx.to ?? address,
        amount: tx.valueArx && tx.valueArx !== '0' ? tx.valueArx : '',
        maskBits: 0,
        at: Date.now(),
        token: 'tARX',
        network: 'arxon',
      });
      if (kind === 'receive' && extra[extra.length - 1].amount) {
        notifyTx(TITLE_RECEIVED, creditedToYourPublicCopy(extra[extra.length - 1].amount), `tx-recv-${hash}`);
      }
    } catch {
      extra.push({
        hash,
        kind: 'onchain',
        to: address,
        amount: '',
        maskBits: 0,
        at: Date.now(),
        network: 'arxon',
      });
    }
  }
  const next = [...extra, ...prev].slice(0, MAX);
  await storage.setActivity(JSON.stringify(next));
  return next;
}
