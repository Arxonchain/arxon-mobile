import type { StoredNote } from './notes';

export type WalletEnvelope = {
  v: 2;
  mnemonic: string;
  sk?: string;
  notes?: StoredNote[];
  accounts?: {index:number; label:string}[];
};

/** Open a raw phrase or a v2 JSON envelope. Never returns key material in logs. */
export function parseWalletSecret(raw: string): WalletEnvelope {
  const trimmed = raw.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as Partial<WalletEnvelope>;
      if (typeof parsed?.mnemonic === 'string' && parsed.mnemonic.trim()) {
        const accounts = parsed.accounts;
        if (accounts !== undefined && (!Array.isArray(accounts) || !accounts.length ||
            accounts.some((row, i) => row?.index !== i ||
              typeof row.label !== 'string' || !row.label.trim()))) throw Error('Invalid account list');
        return {
          accounts,
          v: 2,
          mnemonic: parsed.mnemonic.trim().split(/\s+/).join(' '),
          sk: typeof parsed.sk === 'string' && parsed.sk.length > 8 ? parsed.sk : undefined,
          notes: Array.isArray(parsed.notes) ? parsed.notes : undefined,
        };
      }
    } catch {
      throw Error('Unreadable wallet backup. Original data preserved.');
    }
  }
  return { v: 2, mnemonic: trimmed.split(/\s+/).join(' ') };
}
