import { SOL_USDC, SOL_USDT } from '../solanaSend';
import { USDC_ETH, USDT_ETH } from '../networks';

export type SwapChain = 'ethereum' | 'solana' | 'bitcoin';

export type SwapTokenId = 'btc' | 'eth' | 'sol' | 'usdt' | 'usdc' | 'usdt-sol' | 'usdc-sol';

export type SwapToken = {
  id: SwapTokenId;
  name: string;
  symbol: string;
  chain: SwapChain;
  chainLabel: string;
  decimals: number;
  /** LI.FI token address. */
  address: string;
  lifiChain: number;
};

/** LI.FI mainnet chain ids. Testnet is not listed. */
export const LIFI_CHAIN = {
  ethereum: 1,
  solana: 1_151_111_081_099_710,
  bitcoin: 20_000_000_000_001,
} as const;

const ETH_NATIVE = '0x0000000000000000000000000000000000000000';
const SOL_NATIVE = '11111111111111111111111111111111';
const BTC_NATIVE = 'bitcoin';

export const SWAP_TOKENS: SwapToken[] = [
  { id: 'btc', name: 'Bitcoin', symbol: 'BTC', chain: 'bitcoin', chainLabel: 'Bitcoin', decimals: 8, address: BTC_NATIVE, lifiChain: LIFI_CHAIN.bitcoin },
  { id: 'eth', name: 'Ethereum', symbol: 'ETH', chain: 'ethereum', chainLabel: 'Ethereum', decimals: 18, address: ETH_NATIVE, lifiChain: LIFI_CHAIN.ethereum },
  { id: 'sol', name: 'Solana', symbol: 'SOL', chain: 'solana', chainLabel: 'Solana', decimals: 9, address: SOL_NATIVE, lifiChain: LIFI_CHAIN.solana },
  { id: 'usdt', name: 'Tether', symbol: 'USDT', chain: 'ethereum', chainLabel: 'Ethereum', decimals: 6, address: USDT_ETH, lifiChain: LIFI_CHAIN.ethereum },
  { id: 'usdc', name: 'USD Coin', symbol: 'USDC', chain: 'ethereum', chainLabel: 'Ethereum', decimals: 6, address: USDC_ETH, lifiChain: LIFI_CHAIN.ethereum },
  { id: 'usdt-sol', name: 'Tether', symbol: 'USDT', chain: 'solana', chainLabel: 'Solana', decimals: 6, address: SOL_USDT, lifiChain: LIFI_CHAIN.solana },
  { id: 'usdc-sol', name: 'USD Coin', symbol: 'USDC', chain: 'solana', chainLabel: 'Solana', decimals: 6, address: SOL_USDC, lifiChain: LIFI_CHAIN.solana },
];

export function swapToken(id: string): SwapToken | undefined {
  return SWAP_TOKENS.find((row) => row.id === id);
}

export function destAddressFor(
  token: SwapToken,
  addrs: { eth?: string | null; sol?: string | null; btc?: string | null },
) {
  if (token.chain === 'bitcoin') return addrs.btc || '';
  if (token.chain === 'solana') return addrs.sol || '';
  return addrs.eth || '';
}

export function sameWalletAddress(a?: string | null, b?: string | null) {
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.startsWith('0x') && b.startsWith('0x')) return a.toLowerCase() === b.toLowerCase();
  return false;
}

function trimAmount(value: string) {
  if (!value.includes('.')) return value.replace(/^0+(?=\d)/, '') || '0';
  return value.replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '').replace(/^0+(?=\d)/, '') || '0';
}

/** Native-gas reserve used only for MAX, so the swap can still pay the network fee. */
export function nativeFeeReserve(token: SwapToken) {
  if (token.id === 'sol') return 0.01;
  if (token.id === 'eth') return 0.0008;
  if (token.id === 'btc') return 0.00005;
  return 0;
}

export function amountFromBalance(balance: number, fraction: number, token: SwapToken, reserve = 0) {
  const raw = Math.max(0, balance * fraction - reserve);
  if (!Number.isFinite(raw) || raw <= 0) return '0';
  const places = Math.min(token.decimals, raw >= 1 ? 6 : 8);
  return trimAmount(raw.toFixed(places));
}

export function maxSpendable(balance: number, token: SwapToken) {
  return amountFromBalance(balance, 1, token, nativeFeeReserve(token));
}

export function toBaseUnits(amount: string, decimals: number) {
  let cleaned = amount.trim().replace(/,/g, '').replace(/^\./, '0.');
  if (cleaned.endsWith('.')) cleaned = cleaned.slice(0, -1);
  if (!/^\d+(\.\d+)?$/.test(cleaned)) throw new Error('Enter a valid amount.');
  const [whole, frac = ''] = cleaned.split('.');
  if (frac.length > decimals) throw new Error('Too many decimal places for this coin.');
  const scale = 10n ** BigInt(decimals);
  return (BigInt(whole || '0') * scale + BigInt((frac + '0'.repeat(decimals)).slice(0, decimals) || '0')).toString();
}

export function fromBaseUnits(raw: string, decimals: number) {
  const value = BigInt(raw || '0');
  const scale = 10n ** BigInt(decimals);
  const whole = value / scale;
  const frac = (value % scale).toString().padStart(decimals, '0').replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : whole.toString();
}

export function estimateReceive(amount: number, fromUsd: number, toUsd: number) {
  if (!(amount > 0) || !(fromUsd > 0) || !(toUsd > 0)) return 0;
  return (amount * fromUsd) / toUsd;
}

export function quotedReceive(toAmount: string | undefined, decimals: number) {
  if (!toAmount) return 0;
  try {
    const n = Number(fromBaseUnits(toAmount, decimals));
    if (Number.isFinite(n) && n > 0) return n;
  } catch {
    /* LI.FI sometimes returns a decimal string */
  }
  const n = Number(toAmount);
  return Number.isFinite(n) && n > 0 && n < 1e12 ? n : 0;
}
