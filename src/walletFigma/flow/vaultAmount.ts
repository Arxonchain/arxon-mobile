// The prover consumes one note per transfer or withdrawal. Keep all nine tARX decimals.
export function largestSpend(notes: readonly {spent: boolean; amountWei: string}[]) {
  let largest = 0n;
  for (const note of notes) {
    if (note.spent) continue;
    const wei = BigInt(note.amountWei);
    if (wei > largest && wei % 1000000000n === 0n) largest = wei;
  }
  const units = (largest / 1000000000n).toString().padStart(10, '0');
  return (units.slice(0, -9) + '.' + units.slice(-9)).replace(/\.?0+$/, '');
}

export function vaultAmount(text: string) {
  const [whole, fraction = ''] = text.split('.');
  return (whole || '0') + '.' + fraction.replace(/0+$/, '').padEnd(2, '0');
}

export function press(prev: string, key: string) {
  if (key === '⌫') return prev.slice(0, -1);
  if (key === '.' && prev.includes('.')) return prev;
  const next = (prev + key).replace(/^0+(?=\d)/, '').replace(/^\./, '0.');
  return /^\d{1,11}(?:\.\d{0,9})?$/.test(next) ? next : prev;
}

export function exceedsNote(input: string, limit: string) {
  const units = (text: string) => {
    const [whole, fraction = ''] = text.split('.');
    return BigInt((whole || '0') + fraction.padEnd(9, '0'));
  };
  return units(input) > units(limit);
}
