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
  if (!trimmed || trimmed.startsWith('[')) throw Error('Unreadable wallet backup. Original data preserved.');
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as Partial<WalletEnvelope>;
      if (typeof parsed?.mnemonic === 'string' && parsed.mnemonic.trim()) {
        if (parsed.v !== undefined && parsed.v !== 2) throw Error('Unsupported backup');
        if (parsed.sk !== undefined && (typeof parsed.sk !== 'string' || parsed.sk.trim().length <= 8))
          throw Error('Invalid vault key');
        if (parsed.notes !== undefined && (!Array.isArray(parsed.notes) || parsed.notes.some(n =>
          !n || ![n.pk, n.cm, n.cv, n.rho].every(value => typeof value === 'string' && value.trim()) ||
          typeof n.amountWei !== 'string' || !/^\d+$/.test(n.amountWei) || typeof n.spent !== 'boolean')))
          throw Error('Invalid vault notes');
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
      throw Error('Missing phrase');
    } catch {
      throw Error('Unreadable wallet backup. Original data preserved.');
    }
  }
  return { v: 2, mnemonic: trimmed.split(/\s+/).join(' ') };
}
