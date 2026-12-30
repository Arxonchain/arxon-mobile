import { useCallback, useEffect, useState } from 'react';
import { formatEther, getAddress } from 'viem';
import { publicClient, shieldFeeLimit, quoteArxonFee } from '@/chainWallet/chain';
import { quoteBitcoinFee } from '@/chainWallet/bitcoinSend';
import { quoteEthereumFee } from '@/chainWallet/ethereum';
import type { EthereumToken } from '@/chainWallet/networks';
import { quoteSolanaFee } from '@/chainWallet/solanaSend';
import { useLiveFrame } from './liveFrame';

function feeText(fee: number) {
  return fee.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 18 });
}

// Add decimal strings without rounding the entered amount to a display precision.
function reviewTotal(raw: string, symbol: string, fee: number, unit: string) {
  const amount = raw.replace(/,/g, '').trim();
  const cost = feeText(fee);
  if (symbol.toUpperCase() !== unit.toUpperCase()) return `${amount} ${symbol} + ${cost} ${unit}`;
  if (!/^\d+(\.\d*)?$/.test(amount) || !/^\d+(\.\d+)?$/.test(cost)) return 'Unavailable';
  const [a, b = ''] = amount.split('.');
  const [c, d = ''] = cost.split('.');
  const scale = Math.max(b.length, d.length, 2);
  const sum = BigInt(a + b.padEnd(scale, '0')) + BigInt(c + d.padEnd(scale, '0'));
  const digits = String(sum).padStart(scale + 1, '0');
  return digits.slice(0, -scale) + '.' + digits.slice(-scale).replace(/0+$/, '').padEnd(2, '0') + ' ' + unit;
}

export function useLiveFee(opts: {
  amount: string;
  to: string;
  symbol: string;
  testnet?: boolean;
  disabled?: boolean;
  shield?: boolean;
  chain?: 'ethereum' | 'solana';
}) {
  const live = useLiveFrame();
  const unitGuess = opts.testnet || /^(ARX|ARXT|TARX)$/i.test(opts.symbol) ? (opts.testnet ? 'tARX' : 'ARX') : opts.symbol;
  const [gasPrice, setGasPrice] = useState<bigint>();
  const [fee, setFee] = useState(0);
  const [unit, setUnit] = useState(unitGuess);
  const [busy, setBusy] = useState(!!live?.app);
  const [tick, setTick] = useState(0);
  const requote = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => {
    if (!live?.app || opts.disabled) {
      setBusy(false);
      return;
    }
    let cancel = false;
    setBusy(true);
    setGasPrice(undefined);
    void quoteFee(live, opts).then((row) => {
      if (cancel) return;
      setGasPrice(row.gasPrice);
      setFee(row.fee);
      setUnit(row.unit);
      setBusy(false);
    }).catch(() => {
      if (cancel) return;
      setFee(0);
      setUnit(unitGuess);
      setBusy(false);
    });
    return () => {
      cancel = true;
    };
  }, [opts.shield, opts.disabled, live?.app, live?.address, live?.rpcUrl, live?.btcAddress, live?.solAddress, opts.amount, opts.to, opts.symbol, opts.testnet, opts.chain, tick, unitGuess]);

  const unavailable = !busy && (!Number.isFinite(fee) || fee <= 0 || feeText(fee) === '0');
  const feeLabel = busy ? 'Checking…' : unavailable ? 'Unavailable' : feeText(fee) + ' ' + unit;
  const totalLabel = busy || unavailable ? feeLabel : reviewTotal(opts.amount, /^(ARX|ARXT|TARX)$/i.test(opts.symbol) ? unitGuess : opts.symbol, fee, unit);
  return { gasPrice, fee, unit, busy, requote, feeLabel, totalLabel, unavailable };
}

async function quoteFee(
  live: NonNullable<ReturnType<typeof useLiveFrame>>,
  opts: { amount: string; to: string; symbol: string; testnet?: boolean; chain?: 'ethereum' | 'solana'; shield?: boolean },
): Promise<{ fee: number; unit: string; gasPrice?: bigint }> {
  if (opts.shield) {
    const gasPrice = await publicClient(live.rpcUrl).getGasPrice();
    return { fee: Number(formatEther(shieldFeeLimit(gasPrice))), unit: 'tARX', gasPrice };
  }
  const sym = opts.symbol.toUpperCase();
  const amount = String(opts.amount).replace(/,/g, '');
  const arxon = opts.testnet || sym === 'ARX' || sym === 'ARXT' || sym === 'TARX';
  if (arxon) {
    const from = live.address && /^0x[0-9a-fA-F]{40}$/.test(live.address) ? getAddress(live.address) : undefined;
    const dest = /^0x[0-9a-fA-F]{40}$/.test(opts.to) ? getAddress(opts.to) : from;
    const fee = from ? await quoteArxonFee(live.rpcUrl, from, dest, amount) : 0;
    return { fee, unit: opts.testnet ? 'tARX' : 'ARX' };
  }
  if (sym === 'BTC' && live.btcAddress) {
    return { fee: await quoteBitcoinFee(live.btcAddress, amount), unit: 'BTC' };
  }
  if (sym === 'SOL' && live.solAddress) {
    return { fee: await quoteSolanaFee(live.solAddress, opts.to, 'SOL'), unit: 'SOL' };
  }
  if ((sym === 'USDT' || sym === 'USDC') && opts.chain === 'solana' && live.solAddress) {
    return { fee: await quoteSolanaFee(live.solAddress, opts.to, sym), unit: 'SOL' };
  }
  if ((sym === 'ETH' || sym === 'USDT' || sym === 'USDC') && live.address && /^0x[0-9a-fA-F]{40}$/.test(opts.to)) {
    const fee = await quoteEthereumFee(sym as EthereumToken, getAddress(live.address), getAddress(opts.to), amount);
    return { fee, unit: 'ETH' };
  }
  return { fee: 0, unit: sym };
}
