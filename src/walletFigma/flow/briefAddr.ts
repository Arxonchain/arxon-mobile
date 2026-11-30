/** Truncated address used on lists. Full value belongs on the receipt / hash row. */
export function briefAddr(value: string) {
  const text = value.trim();
  if (!text) return text;
  if (/^0x[0-9a-fA-F]{16,}$/.test(text)) return `${text.slice(0, 6)}.......${text.slice(-5)}`;
  if (/^(bc1|[13])[a-zA-HJ-NP-Z0-9]{20,}$/i.test(text)) return `${text.slice(0, 6)}…${text.slice(-4)}`;
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(text)) return `${text.slice(0, 4)}…${text.slice(-4)}`;
  if (text.length > 18) return `${text.slice(0, 6)}…${text.slice(-4)}`;
  return text;
}
