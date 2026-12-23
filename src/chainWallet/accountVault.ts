export function sameVaultKey(left: string, right: string) {
  const normalize = (value: string) => value.toLowerCase().replace(/^0x/, '');
  return normalize(left) === normalize(right);
}

// A single encrypted journal can hold several Vaults. Filter before computing
// balances, returning rows to the UI, or choosing an input. Never filter writes
// by dropping rows from the original journal.
export function vaultRows<T extends { pk: string }>(rows: T[], pk: string | null) {
  if (!pk) return [];
  return rows.filter(row => sameVaultKey(row.pk, pk));
}

export function chooseVaultKey<T extends string>(
  index: number, accounts: {index:number}[], saved: string | null, derive: (index:number) => T,
): T {
  const ids = new Set(accounts.map(row => row.index));
  if (!ids.has(index) || !ids.has(0) || ids.size !== accounts.length ||
      accounts.some(row => !Number.isSafeInteger(row.index) || row.index < 0 || row.index >= 0x80000000))
    throw Error('Invalid account list. Original Vault preserved.');
  // The legacy slot may have been initialized while a secondary account was selected.
  // It is evidence of ownership only when a known derivation matches it.
  const selected = derive(index);
  if (saved !== null) {
    if (!sameVaultKey(selected, saved) &&
        !accounts.some(row => row.index !== index && sameVaultKey(derive(row.index), saved)))
      throw Error('Saved Vault does not match this account list. Keep your original backup.');
  }
  return selected;
}
