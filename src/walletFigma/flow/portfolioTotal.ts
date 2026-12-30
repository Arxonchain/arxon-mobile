// Add the pair from one snapshot before rounding for display.
export function portfolioTotal(publicAmount?: string | number | null, vault?: string | number | null) {
  const units = (value: typeof publicAmount) => {
    const raw = String(value ?? '').replaceAll(',', '');
    if (!/^\d+(\.\d{0,18})?$/.test(raw)) return null;
    const [whole, fraction = ''] = raw.split('.');
    return BigInt(whole + fraction.padEnd(18, '0'));
  };
  const a = units(publicAmount),
    b = units(vault);
  if (a === null || b === null) return null;
  const rounded = (a + b + 50000000000000n) / 100000000000000n;
  const fraction = String(rounded % 10000n)
    .padStart(4, '0')
    .replace(/0+$/, '');
  return (rounded / 10000n).toLocaleString('en-US') + (fraction ? '.' + fraction : '');
}
