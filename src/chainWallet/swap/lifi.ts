import { LIFI_API_KEY, LIFI_FEE, LIFI_INTEGRATOR } from './fees';
import { destAddressFor, sameWalletAddress, toBaseUnits, type SwapToken } from './tokens';

const LIFI = 'https://li.quest/v1';
const QUOTE_TTL_MS = 45_000;
const SLIPPAGE = 0.005;
const MAX_PRICE_IMPACT = 0.2;

export type LifiTxRequest = {
  to?: string;
  from?: string;
  data?: string;
  value?: string;
  gasLimit?: string;
  gasPrice?: string;
  chainId?: number;
};

export type LifiQuote = {
  id?: string;
  tool?: string;
  toolDetails?: { name?: string };
  action: {
    fromChainId: number;
    toChainId: number;
    fromToken: { address: string; symbol: string; decimals: number };
    toToken: { address: string; symbol: string; decimals: number };
    fromAmount: string;
    fromAddress: string;
    toAddress: string;
    slippage?: number;
  };
  estimate: {
    toAmount: string;
    toAmountMin: string;
    toAmountUSD?: string;
    fromAmountUSD?: string;
    executionDuration?: number;
    approvalAddress?: string;
    feeCosts?: { name?: string; amountUSD?: string; percentage?: string; included?: boolean }[];
    gasCosts?: { amountUSD?: string }[];
  };
  transactionRequest?: LifiTxRequest;
  includedSteps?: { tool?: string; type?: string }[];
  fetchedAt: number;
  fromId: string;
  toId: string;
  feeApplied: boolean;
  signable: boolean;
};

type LifiError = { message?: string; code?: string | number };

type QuoteErrors = {
  filteredOut?: { reason?: string }[];
  failed?: { subpaths?: Record<string, { code?: string; message?: string }[]> }[];
};

function quoteFailMessage(json: LifiError & { errors?: QuoteErrors }, status: number) {
  const codes = new Set<string>();
  const notes: string[] = [];
  for (const row of json.errors?.failed ?? []) {
    for (const hops of Object.values(row.subpaths || {})) {
      for (const err of hops) {
        if (err.code) codes.add(err.code);
        if (err.message) notes.push(err.message);
      }
    }
  }
  for (const row of json.errors?.filteredOut ?? []) {
    if (row.reason) notes.push(row.reason);
  }
  const blob = notes.join(' ').toLowerCase();
  if (
    codes.has('AMOUNT_TOO_LOW') ||
    codes.has('FEES_HIGHER_THAN_AMOUNT') ||
    codes.has('PRICE_IMPACT_TOO_HIGH') ||
    /too small|fees are higher|implicit source swaps/i.test(blob)
  ) {
    return 'This amount is too small to bridge. Try a larger amount, or swap to ETH first.';
  }
  if (codes.has('NO_POSSIBLE_ROUTE') || json.code === 1002 || /no available quotes/i.test(json.message || '')) {
    return 'No bridge can quote this pair at this amount right now. Try more, or pick ETH instead of BTC.';
  }
  return json.message || `Quote failed (${status}).`;
}

async function lifiGet<T>(path: string): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 20_000);
  try {
    const headers: Record<string, string> = {
      accept: 'application/json',
      'x-lifi-integrator': LIFI_INTEGRATOR,
    };
    if (LIFI_API_KEY) headers['x-lifi-api-key'] = LIFI_API_KEY;
    const res = await fetch(`${LIFI}${path}`, {
      headers,
      signal: ctrl.signal,
    });
    const json = (await res.json()) as T & LifiError & { errors?: QuoteErrors };
    if (!res.ok) throw new Error(quoteFailMessage(json, res.status));
    if (json.message && (json as LifiError).code) throw new Error(quoteFailMessage(json, res.status));
    return json;
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') throw new Error('Quote timed out. Try again.');
    throw e instanceof Error ? e : new Error('Could not reach the swap network.');
  } finally {
    clearTimeout(t);
  }
}

export function assertSwapIntent(
  quote: Pick<LifiQuote, 'action' | 'estimate' | 'transactionRequest'>,
  { from, to, amount, addrs }: { from: SwapToken; to: SwapToken; amount: string; addrs: Parameters<typeof destAddressFor>[1] },
) {
  const { action: a, estimate: e, transactionRequest: tx } = quote;
  const positive = (s: string) => typeof s === 'string' && /^[1-9]\d*$/.test(s);
  if (from.id === to.id || !a || !e ||
      a.fromChainId !== from.lifiChain || a.toChainId !== to.lifiChain ||
      !sameWalletAddress(a.fromToken?.address, from.address) || a.fromToken.decimals !== from.decimals ||
      !sameWalletAddress(a.toToken?.address, to.address) || a.toToken.decimals !== to.decimals ||
      !sameWalletAddress(a.fromAddress, destAddressFor(from, addrs)) ||
      !sameWalletAddress(a.toAddress, destAddressFor(to, addrs)) ||
      !positive(a.fromAmount) || a.fromAmount !== toBaseUnits(amount, from.decimals) ||
      !positive(e.toAmount) || !positive(e.toAmountMin) || BigInt(e.toAmountMin) > BigInt(e.toAmount) ||
      (a.slippage !== undefined && (!Number.isFinite(a.slippage) || a.slippage < 0 || a.slippage > SLIPPAGE)) ||
      (from.chain === 'ethereum' && ((tx?.chainId !== undefined && tx.chainId !== from.lifiChain) ||
        (tx?.from !== undefined && !sameWalletAddress(tx.from, a.fromAddress))))) {
    throw new Error('Quote does not match the selected swap. Request a fresh quote.');
  }
}

export async function quoteSwap(input: {
  from: SwapToken;
  to: SwapToken;
  amount: string;
  addrs: { eth?: string | null; sol?: string | null; btc?: string | null };
}): Promise<LifiQuote> {
  if (input.from.id === input.to.id) throw new Error('Pick two different assets.');
  const fromAddress = destAddressFor(input.from, input.addrs);
  const toAddress = destAddressFor(input.to, input.addrs);
  if (!fromAddress) throw new Error(`This wallet has no ${input.from.chainLabel} address yet.`);
  if (!toAddress) throw new Error(`This wallet has no ${input.to.chainLabel} address yet.`);
  const fromAmount = toBaseUnits(input.amount, input.from.decimals);
  if (fromAmount === '0') throw new Error('Enter an amount greater than zero.');

  const base = {
    fromChain: String(input.from.lifiChain),
    toChain: String(input.to.lifiChain),
    fromToken: input.from.address,
    toToken: input.to.address,
    fromAmount,
    fromAddress,
    toAddress,
    slippage: String(SLIPPAGE),
    order: 'CHEAPEST',
    maxPriceImpact: String(MAX_PRICE_IMPACT),
    integrator: LIFI_INTEGRATOR,
  };
  const withFee = await requestQuote({ ...base, fee: String(LIFI_FEE) }).then(
    (row) => ({ row, feeApplied: true as const }),
    (err) => {
      const text = err instanceof Error ? err.message : '';
      if (/not configured for collecting fees/i.test(text)) return null;
      throw err;
    },
  );
  const raw = withFee?.row ?? (await requestQuote(base));
  const signable = !!(raw.transactionRequest?.data || raw.transactionRequest?.to);
  if (!raw.estimate?.toAmount && !signable) {
    throw new Error('No route for this pair. Try a different amount or pair.');
  }
  assertSwapIntent(raw, input);
  return {
    ...raw,
    fetchedAt: Date.now(),
    fromId: input.from.id,
    toId: input.to.id,
    feeApplied: !!withFee,
    signable,
  };
}

async function requestQuote(params: Record<string, string>) {
  const q = new URLSearchParams(params);
  return lifiGet<Omit<LifiQuote, 'fetchedAt' | 'fromId' | 'toId' | 'feeApplied'>>(`/quote?${q.toString()}`);
}

export function quoteExpired(quote: LifiQuote, now = Date.now()) {
  return !Number.isFinite(quote.fetchedAt) || quote.fetchedAt > now || now - quote.fetchedAt >= QUOTE_TTL_MS;
}

export type LifiStatus = {
  status: 'NOT_FOUND' | 'INVALID' | 'PENDING' | 'DONE' | 'FAILED' | 'REFUND_IN_PROGRESS' | 'REFUNDED' | string;
  sending?: { txHash?: string };
  receiving?: { txHash?: string; token?: { symbol?: string }; amount?: string };
  lifiExplorerLink?: string;
  substatus?: string;
  substatusMessage?: string;
};

export async function swapStatus(input: {
  txHash: string;
  fromChain: number;
  toChain: number;
  bridge?: string;
}): Promise<LifiStatus> {
  const q = new URLSearchParams({
    txHash: input.txHash,
    fromChain: String(input.fromChain),
    toChain: String(input.toChain),
  });
  if (input.bridge) q.set('bridge', input.bridge);
  return lifiGet<LifiStatus>(`/status?${q.toString()}`);
}

