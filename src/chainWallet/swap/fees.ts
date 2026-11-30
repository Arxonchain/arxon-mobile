/** Partner id registered at https://portal.li.fi/ — must match this string. */
export const LIFI_INTEGRATOR = (import.meta.env.VITE_LIFI_INTEGRATOR as string | undefined)?.trim() || 'arxon';

/** Portal API key (`x-lifi-api-key`). Empty until set in `.env.local`. */
export const LIFI_API_KEY = (import.meta.env.VITE_LIFI_API_KEY as string | undefined)?.trim() || '';

/**
 * Fraction of fromAmount taken as the Arxon partner fee (0.005 = 0.5%).
 * LI.FI also takes its own service fee on the route. Payouts go to the
 * fee wallets configured on the LI.FI partner portal for `LIFI_INTEGRATOR`.
 */
export const LIFI_FEE = (() => {
  const raw = (import.meta.env.VITE_LIFI_FEE as string | undefined)?.trim();
  const n = raw ? Number(raw) : 0.005;
  if (!Number.isFinite(n) || n <= 0 || n >= 0.05) return 0.005;
  return n;
})();

export function lifiFeeLabel() {
  const pct = LIFI_FEE * 100;
  const shown = Number.isInteger(pct) ? String(pct) : pct.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
  return `${shown}%`;
}

/** Single swap/bridge fee line. Prefers the quoted USD total, else partner + LI.FI share. */
export function swapFeeLabel(quote?: { estimate?: { feeCosts?: { amountUSD?: string }[] } } | null, money?: (usd: number) => string) {
  const usd = (quote?.estimate?.feeCosts ?? []).reduce((sum, row) => sum + (Number(row.amountUSD) || 0), 0);
  if (Number.isFinite(usd) && usd > 0) return money ? money(usd) : `$${usd.toFixed(2)}`;
  const pct = (LIFI_FEE + 0.0025) * 100;
  const shown = Number.isInteger(pct) ? String(pct) : pct.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
  return `${shown}%`;
}
