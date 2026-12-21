import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { FigmaImg } from '@/walletFigma/icons';
import { font } from '@/walletFigma/tokens';
import { useLiveFrame } from '@/walletFigma/flow/liveFrame';
import { useAppHidesFigmaChrome } from '@/walletFigma/flow/appChrome';
import { frostPanel, FrostLine, HintCard, itemCard, LiveHead, LiveScroll, PullHint, sheetGlass } from '@/walletFigma/flow/LiveScroll';
import { SwipeConfirm } from '@/walletFigma/flow/SwipeConfirm';
import { usePullRefresh } from '@/walletFigma/flow/pullRefresh';
import { useDisplayCurrency } from '@/walletFigma/flow/displayCurrency';
import { useTokenPrices } from '@/hooks/useTokenPrices';
import { quoteFor } from '@/chainWallet/prices';
import {
  amountFromBalance,
  estimateReceive,
  maxSpendable,
  quotedReceive,
  quoteExpired,
  toBaseUnits,
  sameWalletAddress,
  SWAP_TOKENS,
  swapFeeLabel,
  swapToken,
  type LifiQuote,
  type SwapToken,
  type SwapTokenId,
} from './index';

type Go = (id: string, remember?: boolean) => void;
type Side = 'pay' | 'recv';

const PCTS = [10, 25, 50] as const;

export function SwapLive({ id, go, back }: { id: string; go: Go; back?: () => void }) {
  const live = useLiveFrame();
  const { format } = useDisplayCurrency();
  const { prices } = useTokenPrices();
  const [pay, setPay] = useState<SwapTokenId>('sol');
  const [recv, setRecv] = useState<SwapTokenId>('eth');
  const [amount, setAmount] = useState('0');
  const [side, setSide] = useState<Side>('pay');
  const [query, setQuery] = useState('');
  const [quote, setQuote] = useState<LifiQuote | null>(null);
  const [quoteErr, setQuoteErr] = useState<string | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [retry, setRetry] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ amount: string; symbol: string; hash: string } | null>(null);

  const payTok = swapToken(pay)!;
  const recvTok = swapToken(recv)!;
  const payBal = live ? tokenBalance(live, payTok) : 0;
  const numeric = Number(amount);
  const ready = Number.isFinite(numeric) && numeric > 0;
  const over = ready && (!Number.isFinite(payBal) || payBal <= 0 || numeric > payBal);
  const submitting = useRef(false);
  const [, updateTime] = useState(0);
  useEffect(() => {
    if (!quote) return;
    const timer = window.setInterval(() => {
      if (quoteExpired(quote)) { window.clearInterval(timer); updateTime(v => v + 1); }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [quote]);
  const quoteFn = live?.quoteSwap;
  const quoteFnRef = useRef(quoteFn);
  quoteFnRef.current = quoteFn;
  const fromAddr = destOf(live, payTok);
  const toAddr = destOf(live, recvTok);
  const waitingAddr = ready && (!fromAddr || !toAddr);
  const closeToSwap = () => {
    if (back) {
      back();
      return;
    }
    go('swap', false);
  };
  const leave = () => {
    if (back) {
      back();
      return;
    }
    go('home-funded', false);
  };

  useEffect(() => {
    setQuote(null);
    setErr(null);
    if (!ready || over) {
      setQuote(null);
      setQuoteErr(null);
      setQuoting(false);
      return;
    }
    const fn = quoteFnRef.current;
    if (!fn || waitingAddr) {
      setQuoting(true);
      return;
    }
    let cancel = false;
    setQuoting(true);
    setQuoteErr(null);
    const t = window.setTimeout(() => {
      void fn(pay, recv, amount)
        .then((next) => {
          if (cancel) return;
          setQuote(next);
          setQuoteErr(null);
        })
        .catch((e) => {
          if (cancel) return;
          setQuote(null);
          setQuoteErr(e instanceof Error ? e.message : 'Could not quote this pair.');
        })
        .finally(() => {
          if (!cancel) setQuoting(false);
        });
    }, 280);
    return () => {
      cancel = true;
      window.clearTimeout(t);
    };
  }, [amount, over, pay, ready, recv, retry, waitingAddr, fromAddr, toAddr]);

  const lifiOut = quote && quote.fromId === pay && quote.toId === recv
    ? quotedReceive(quote.estimate.toAmount, quote.action?.toToken?.decimals || recvTok.decimals)
    : 0;
  const minOut = quote && quote.fromId === pay && quote.toId === recv
    ? quotedReceive(quote.estimate.toAmountMin, quote.action?.toToken?.decimals || recvTok.decimals)
    : 0;
  const estOut = estimateReceive(numeric, usdPrice(payTok, prices), usdPrice(recvTok, prices));
  const shownOut = lifiOut > 0 ? lifiOut : estOut;
  const estimated = !(lifiOut > 0) && estOut > 0;
  const tool = quote?.toolDetails?.name || quote?.tool || '—';
  const seconds = quote?.estimate.executionDuration;
  const expired = !!quote && quoteExpired(quote);
  const canReview = ready && !over && !!quote && !expired && matchesSwap(quote,payTok,recvTok,amount,fromAddr,toAddr) && lifiOut > 0 && !quoting && (quote.signable || !!(quote.transactionRequest?.data || quote.transactionRequest?.to));
  const payFiat = format(tokenUsd(payTok, numeric, prices));
  const lifiUsd = Number(quote?.estimate.toAmountUSD);
  const recvFiat = format(
    Number.isFinite(lifiUsd) && lifiUsd > 0 ? lifiUsd : tokenUsd(recvTok, shownOut, prices),
  );

  function choose(tokenId: SwapTokenId) {
    if (side === 'pay') {
      if (tokenId === recv) setRecv(pay);
      setPay(tokenId);
    } else {
      if (tokenId === pay) setPay(recv);
      setRecv(tokenId);
    }
    setQuote(null);
    closeToSwap();
  }

  function pickPct(pct: number) {
    if (payBal <= 0) return;
    setAmount(amountFromBalance(payBal, pct / 100, payTok));
  }

  function pickMax() {
    if (payBal <= 0) return;
    const next = maxSpendable(payBal, payTok);
    setAmount(next);
  }

  async function confirm() {
    if (!live?.executeSwap || !quote || busy || submitting.current) return;
    if (!canReview || quoteExpired(quote)) {
      setErr('Check the balance and refresh the quote before reviewing again.');
      return;
    }
    submitting.current = true;
    setErr(null);
    setBusy(true);
    try {
      const result = await live.executeSwap(pay, recv, amount, quote);
      setDone({ amount: showQty(lifiOut || shownOut, recvTok.symbol), symbol: recvTok.symbol, hash: result.hash });
      go('swap-success');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Swap failed. Nothing extra was sent.');
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  if (id === 'swap-success' && done) {
    return (
      <Shell>
        <PhoneStatus />
        <img src="/wallet-figma/send/glow.svg" alt="" width={168} height={168} style={{ position: 'absolute', left: 111, top: 130 }} />
        <img src="/wallet-figma/send/ring.svg" alt="" width={132} height={132} style={{ position: 'absolute', left: 129, top: 148 }} />
        <div style={{ position: 'absolute', left: 147, top: 166, width: 96, height: 96, borderRadius: 48, background: '#accafe', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <FigmaImg src="/wallet-figma/send/check-lg.svg" width={44} height={44} />
        </div>
        <p style={{ position: 'absolute', left: 35, top: 334, width: 320, margin: 0, textAlign: 'center', fontSize: 26, fontWeight: 700 }}>Swap submitted</p>
        <p style={{ position: 'absolute', left: 35, top: 376, width: 320, margin: 0, textAlign: 'center', fontSize: 22, fontWeight: 700, color: '#accafe' }}>{done.amount}</p>
        <p style={{ position: 'absolute', left: 35, top: 412, width: 320, margin: 0, textAlign: 'center', fontSize: 13, color: '#8b9097' }}>Bridges can take a few minutes. Pull to refresh Home.</p>
        <button type="button" onClick={() => go('home-funded')} style={{ ...action, top: 649, background: '#accafe', color: '#0c1018' }}>Done</button>
        <button type="button" onClick={() => { live?.openTx?.(done.hash); go('tx'); }} style={{ ...ghost, top: 714 }}>View status</button>
        <HomeBar />
      </Shell>
    );
  }

  if (id === 'swap-token') {
    const q = query.trim().toLowerCase();
    const rows = SWAP_TOKENS.filter((token) => !q || token.name.toLowerCase().includes(q) || token.symbol.toLowerCase().includes(q) || token.chainLabel.toLowerCase().includes(q));
    return (
      <Shell>
        <style>{`.swap-search::placeholder{color:#8b9097}`}</style>
        <button type="button" aria-label="Close" onClick={closeToSwap} style={{ position: 'absolute', inset: 0, border: 'none', background: 'rgba(0,0,0,0.6)', padding: 0, cursor: 'pointer' }} />
        <div style={{ position: 'absolute', left: 0, top: 180, width: 390, boxSizing: 'border-box', background: '#0b0b0c', border: '1px solid #2a3447', borderBottom: 'none', borderRadius: '24px 24px 0 0', padding: '10px 16px calc(28px + env(safe-area-inset-bottom, 0px))', maxHeight: 664, overflowY: 'auto' }}>
          <div style={{ width: 36, height: 4, borderRadius: 2, background: '#5c5f64', margin: '0 auto' }} />
          <p style={{ margin: '14px 0 0', fontSize: 20, fontWeight: 700 }}>Select token</p>
          <label style={{ marginTop: 14, height: 44, borderRadius: 14, background: '#1c2025', display: 'flex', alignItems: 'center', gap: 10, padding: '0 14px' }}>
            <FigmaImg src="/wallet-figma/swap/search.svg" width={20} height={20} />
            <input className="swap-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search tokens" aria-label="Search tokens" style={{ flex: 1, border: 'none', outline: 'none', background: 'transparent', color: '#fff', fontFamily: font.sans, fontSize: 14 }} />
          </label>
          <div style={{ marginTop: 12, overflow: 'hidden', borderRadius: 22, ...sheetGlass }}>
            {rows.length === 0 ? (
              <p style={{ margin: '16px 14px', fontSize: 14, color: '#8b9097' }}>No tokens match that search.</p>
            ) : rows.map((token, index) => {
              const bal = live ? tokenBalance(live, token) : 0;
              const on = token.id === (side === 'pay' ? pay : recv);
              return (
                <button key={token.id} type="button" onClick={() => choose(token.id)} style={{ ...itemCard, height: 64, minHeight: 64, borderRadius: 0, border: 'none', boxShadow: 'none', borderTop: index ? '1px solid rgba(255,255,255,0.06)' : 'none', background: 'transparent', opacity: on ? 1 : 0.92 }}>
                  <Mark token={token} large />
                  <span style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                    <span style={{ display: 'block', fontSize: 16, fontWeight: 600 }}>{token.symbol}</span>
                    <span style={{ display: 'block', marginTop: 2, fontSize: 12, color: '#8c8f99', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{token.chainLabel} · {showBal(bal)}</span>
                  </span>
                  {on ? <span style={{ fontSize: 12, fontWeight: 600, color: '#accafe' }}>Selected</span> : null}
                </button>
              );
            })}
          </div>
        </div>
      </Shell>
    );
  }

  if (id === 'swap-review' && quote && lifiOut > 0) {
    return (
      <Review
        pay={payTok}
        recv={recvTok}
        amount={numeric}
        out={lifiOut}
        minOut={minOut}
        payFiat={payFiat}
        recvFiat={recvFiat}
        tool={tool}
        seconds={seconds}
        feeLabel={quote.estimate?.feeCosts?.some(row => Number(row.amountUSD) > 0) ? swapFeeLabel(quote, format) : 'Unavailable'}
        quoting={quoting || !canReview}
        quoteErr={expired ? 'Quote expired. Go back and refresh the quote.' : !canReview && !quoting ? 'Review the updated balance and route.' : quoteErr}
        err={err}
        busy={busy}
        onConfirm={() => void confirm()}
        leave={closeToSwap}
        refresh={async () => { await live?.refresh?.(); }}
      />
    );
  }

  const retryable = !over && (expired || !!quoteErr || (!!quote && !canReview && !quoting));
  const cta = over ? 'Not enough ' + payTok.symbol : retryable ? 'Refresh quote' : canReview
    ? 'Review'
    : quoting || waitingAddr
      ? 'Finding route…'
      : quoteErr
        ? 'Try again'
        : over
          ? 'Not enough balance'
          : 'Enter an amount';

  const rate = estOut > 0 && numeric > 0 ? shownOut / numeric : 0;
  const feeName = 'Estimated fees';
  const feeValue = quoting ? '…' : quote ? quote.estimate?.feeCosts?.some(row => Number(row.amountUSD) > 0) ? swapFeeLabel(quote, format) : 'Unavailable' : '—';

  return (
    <Shell>
      <style>{`.swap-amt::placeholder{color:#5c5f64}`}</style>
      <PhoneStatus />
      <LiveScroll>
        <LiveHead title="Swap" onBack={leave} />
        <PayCard
          balance={payBal}
          token={payTok}
          amount={amount}
          fiat={payFiat}
          over={over}
          activePct={activePct(amount, payBal, payTok)}
          onPick={() => { setSide('pay'); setQuery(''); go('swap-token'); }}
          onAmount={setAmount}
          onPct={pickPct}
          onMax={pickMax}
        />
        <div style={{ display: 'flex', justifyContent: 'center', margin: '-14px 0' }}>
          <button type="button" aria-label="Swap direction" onClick={() => { setPay(recv); setRecv(pay); setQuote(null); }} style={flipBtn}>
            <FigmaImg src="/wallet-figma/swap/flip.svg" width={20} height={20} />
          </button>
        </div>
        <RecvCard
          balance={live ? tokenBalance(live, recvTok) : 0}
          token={recvTok}
          amount={shownOut > 0 ? showQty(shownOut, '') : quoting ? '…' : '0'}
          fiat={shownOut > 0 ? `${estimated ? 'Est. ' : '≈ '}${recvFiat}` : quoting ? 'Finding route…' : '≈ $0.00'}
          muted={!(shownOut > 0)}
          onPick={() => { setSide('recv'); setQuery(''); go('swap-token'); }}
        />
        <div style={{ marginTop: 16, padding: '8px 14px', ...sheetGlass, borderRadius: 18 }}>
          <Row label="Rate" value={rate > 0 ? `1 ${payTok.symbol} ≈ ${showQty(rate, recvTok.symbol)}` : '—'} />
          <Row label="Route" value={quoting ? 'Finding route…' : quoteErr ? 'No route' : tool} />
          <Row label={feeName} value={feeValue} />
          <Row label="Min received" value={minOut > 0 ? showQty(minOut, recvTok.symbol) : '—'} />
        </div>
        {quoteErr ? <p style={{ margin: '12px 4px 0', color: '#f25252', fontSize: 12, lineHeight: 1.35 }}>{quoteErr}</p> : null}
        <button
          type="button"
          disabled={over || quoting || waitingAddr || (!canReview && !retryable)}
          onClick={() => {
            if (retryable) {
              setRetry((n) => n + 1);
              return;
            }
            go('swap-review');
          }}
          style={{ ...action, position: 'relative', left: 0, top: 0, width: '100%', marginTop: 20, height: 48, borderRadius: 12, background: canReview || retryable ? '#accafe' : '#1c2025', color: canReview || retryable ? '#0c1018' : '#5c5f64' }}
        >
          {cta}
        </button>
      </LiveScroll>
      <HomeBar />
    </Shell>
  );
}

function Review({
  pay, recv, amount, out, minOut, payFiat, recvFiat, tool, seconds, feeLabel, quoting, quoteErr, err, busy, onConfirm, leave, refresh,
}: {
  pay: SwapToken; recv: SwapToken; amount: number; out: number; minOut: number; payFiat: string; recvFiat: string; tool: string; seconds?: number;
  feeLabel: string; quoting: boolean; quoteErr: string | null; err: string | null; busy: boolean;
  onConfirm: () => void; leave: () => void; refresh: () => Promise<void>;
}) {
  const live = useLiveFrame();
  const hideChrome = useAppHidesFigmaChrome();
  const pull = usePullRefresh(refresh);
  const eta = seconds && seconds > 0 ? (seconds >= 60 ? `${Math.round(seconds / 60)} min` : `${seconds}s`) : '—';
  const cross = pay.chain !== recv.chain;
  return (
    <Shell>
      <PhoneStatus />
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', paddingTop: hideChrome ? 'max(8px, env(safe-area-inset-top, 0px))' : 44 }}>
        <div style={{ height: 48, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
          <Back onClick={leave} docked />
          <p style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>Review swap</p>
        </div>
        <div
          style={{ flex: 1, minHeight: 0, overflowY: 'auto', WebkitOverflowScrolling: 'touch', padding: '8px 18px 28px' }}
          onTouchStart={pull.onTouchStart}
          onTouchMove={pull.onTouchMove}
          onTouchEnd={pull.onTouchEnd}
        >
          <PullHint pull={pull.pull} busy={pull.busy} />
          <div style={{ width: '100%', minHeight: 100, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, paddingTop: 8 }}>
            <p style={{ margin: 0, fontSize: 14, color: '#8b9097' }}>You pay</p>
            <p style={{ margin: 0, fontSize: 32, fontWeight: 700 }}>{showQty(amount, pay.symbol)}</p>
            <p style={{ margin: 0, fontSize: 14, color: '#8b9097' }}>{payFiat}</p>
            <p style={{ margin: 0, fontSize: 15, color: '#8b9097' }}>{pay.chainLabel} → {recv.chainLabel}</p>
          </div>
          <div style={{ marginTop: 12, width: '100%', boxSizing: 'border-box', padding: '8px 14px', ...frostPanel }}>
            <FrostLine label="You receive" value={quoting ? '…' : `${showQty(out, recv.symbol)} · ${recvFiat}`} />
            <FrostLine label="Min received" value={showQty(minOut, recv.symbol)} />
            <FrostLine label="Route" value={tool} />
            <FrostLine label="Time" value={eta} />
            <FrostLine label={'Estimated fees'} value={feeLabel} />
            <FrostLine label="To" value={shortDest(live, recv)} />
          </div>
          <div style={{ marginTop: 12 }}>
            <HintCard body={cross
              ? 'This is a public mainnet swap or bridge. You receive into your own address on the destination chain. Do not close the app until it is submitted.'
              : 'This is a public mainnet swap. The amount can move with slippage down to the minimum shown.'} />
          </div>
          {quoteErr ? <p style={{ margin: '12px 0 0', color: '#f25252', fontSize: 12 }}>{quoteErr}</p> : null}
          {err ? <p style={{ margin: '12px 0 0', color: '#f25252', fontSize: 12 }}>{err}</p> : null}
          <div style={{ marginTop: 16 }}>
            <SwipeConfirm label={busy ? 'Submitting…' : 'Confirm swap'} disabled={busy || quoting || !out} processing={busy} onConfirm={onConfirm} />
          </div>
          <button type="button" onClick={leave} style={{ ...ghost, position: 'relative', left: 0, top: 0, width: '100%', marginTop: 10 }}>Cancel</button>
        </div>
      </div>
      <HomeBar />
    </Shell>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div style={{ position: 'relative', width: 390, height: 844, background: '#050505', overflow: 'hidden', fontFamily: font.sans, color: '#fff', display: 'flex', flexDirection: 'column' }}>
      {children}
    </div>
  );
}

function PayCard({
  balance, token, amount, fiat, over, activePct, onPick, onAmount, onPct, onMax,
}: {
  balance: number; token: SwapToken; amount: string; fiat: string; over: boolean; activePct: number | 'max' | null;
  onPick: () => void; onAmount: (v: string) => void; onPct: (pct: number) => void; onMax: () => void;
}) {
  return (
    <div style={{ width: '100%', minHeight: 136, boxSizing: 'border-box', borderRadius: 18, padding: '14px 16px 12px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', ...sheetGlass }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#8b9097' }}>
        <span>You pay</span>
        <span>Balance {showBal(balance)}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, height: 44 }}>
        <TokenChip token={token} onClick={onPick} />
        <input className="swap-amt" aria-label="You pay" inputMode="decimal" value={amount} placeholder="0" onChange={(e) => onAmount(clean(e.target.value))} style={{ ...amtInput, color: over ? '#f55c5c' : '#fff' }} />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, minHeight: 22 }}>
        <span style={{ minWidth: 0, flex: 1, fontSize: 13, color: '#8b9097', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>≈ {fiat}</span>
        <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
          {PCTS.map((pct) => (
            <button key={pct} type="button" onClick={() => onPct(pct)} style={pctStyle(activePct === pct)}>{pct}%</button>
          ))}
          <button type="button" onClick={onMax} style={pctStyle(activePct === 'max')}>Max</button>
        </div>
      </div>
    </div>
  );
}

function RecvCard({ balance, token, amount, fiat, muted, onPick }: {
  balance: number; token: SwapToken; amount: string; fiat: string; muted: boolean; onPick: () => void;
}) {
  return (
    <div style={{ width: '100%', minHeight: 136, boxSizing: 'border-box', borderRadius: 18, padding: 16, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', ...sheetGlass }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#8b9097' }}>
        <span>You receive</span>
        <span>Balance {showBal(balance)}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, height: 52 }}>
        <TokenChip token={token} onClick={onPick} />
        <span style={{ marginLeft: 'auto', fontSize: 28, fontWeight: 700, color: muted ? '#5c5f64' : '#fff', lineHeight: 1 }}>{amount}</span>
      </div>
      <p style={{ margin: 0, fontSize: 13, color: '#8b9097' }}>{fiat}</p>
    </div>
  );
}

function TokenChip({ token, onClick }: { token: SwapToken; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} style={{ border: 'none', background: '#0c0f13', borderRadius: 24, display: 'flex', alignItems: 'center', gap: 8, padding: '6px 12px 6px 8px', color: '#fff', fontFamily: font.sans, fontSize: 16, fontWeight: 600, cursor: 'pointer', flexShrink: 0 }}>
      <Mark token={token} />
      {token.symbol}
      <FigmaImg src="/wallet-figma/receive/chev-down.svg" width={16} height={16} />
    </button>
  );
}

function Mark({ token, large = false }: { token: SwapToken; large?: boolean }) {
  const size = large ? 40 : 32;
  if (token.id === 'btc') return <img src={`/wallet-figma/swap/${large ? 'btc-lg.svg' : 'btc.svg'}`} alt="" width={size} height={size} />;
  if (token.id === 'eth') {
    return (
      <span style={{ width: size, height: size, borderRadius: size / 2, background: '#627eeb', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <FigmaImg src="/wallet-figma/send/eth.svg" width={17} height={27} />
      </span>
    );
  }
  if (token.id === 'sol') return <img src="/wallet-figma/welcome/sol.png" alt="" width={size} height={size} style={{ borderRadius: size / 2, objectFit: 'cover' }} />;
  if (token.symbol === 'USDT') return <img src="/wallet-figma/send/usdt.png" alt="" width={size} height={size} style={{ borderRadius: size / 2, objectFit: 'cover' }} />;
  return (
    <span style={{ width: size, height: size, borderRadius: size / 2, background: '#2775ca', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      <FigmaImg src="/wallet-figma/send/usdc.svg" width={12} height={22} />
    </span>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ minHeight: 32, display: 'flex', alignItems: 'center', gap: 6, fontSize: 14 }}>
      <span style={{ flex: 1, color: '#8b9097' }}>{label}</span>
      <span style={{ fontWeight: 500, textAlign: 'right' }}>{value}</span>
    </div>
  );
}

function Back({ onClick, docked }: { onClick: () => void; docked?: boolean }) {
  return (
    <button type="button" aria-label="Back" onClick={onClick} style={{ position: 'absolute', left: docked ? 0 : 18, top: docked ? 4 : 56, width: 40, height: 40, borderRadius: 20, border: 'none', background: '#1c2025', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: 0, zIndex: 2 }}>
      <FigmaImg src="/wallet-figma/find/chev.svg" width={20} height={20} />
    </button>
  );
}

function PhoneStatus() {
  const hide = useAppHidesFigmaChrome();
  if (hide) return null;
  return (
    <>
      <span style={{ position: 'absolute', left: 21, top: 14, width: 54, textAlign: 'center', fontSize: 14, fontWeight: 600, letterSpacing: -0.28, zIndex: 2 }}>9:41</span>
      <img src="/wallet-figma/welcome/status.svg" alt="" width={66.6} height={11.33} style={{ position: 'absolute', left: 288.67, top: 17.33, zIndex: 2 }} />
    </>
  );
}

function HomeBar() {
  const hide = useAppHidesFigmaChrome();
  if (hide) return null;
  return (
    <div style={{ position: 'absolute', left: 8, top: 810, width: 375, height: 34, opacity: 0.25, pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', left: '50%', bottom: 8, transform: 'translateX(-50%)', width: 134, height: 5, borderRadius: 100, background: '#fff' }} />
    </div>
  );
}

function matchesSwap(quote: LifiQuote, from: SwapToken, to: SwapToken, amount: string, sender: string, recipient: string) {
  try {
    return quote.fromId === from.id && quote.toId === to.id &&
      quote.action.fromAmount === toBaseUnits(amount, from.decimals) &&
      sameWalletAddress(quote.action.fromAddress, sender) && sameWalletAddress(quote.action.toAddress, recipient);
  } catch { return false; }
}

function tokenBalance(live: NonNullable<ReturnType<typeof useLiveFrame>>, token: SwapToken) {
  if (token.id === 'btc') return live.btcBalance;
  if (token.id === 'eth') return live.ethBalance;
  if (token.id === 'sol') return live.solBalance;
  if (token.id === 'usdt') return live.ethUsdt;
  if (token.id === 'usdc') return live.ethUsdc;
  if (token.id === 'usdt-sol') return live.solUsdt;
  if (token.id === 'usdc-sol') return live.solUsdc;
  return 0;
}

function destOf(live: ReturnType<typeof useLiveFrame>, token: SwapToken) {
  if (token.chain === 'bitcoin') return live?.btcAddress || '';
  if (token.chain === 'solana') return live?.solAddress || '';
  return live?.address || '';
}

function shortDest(live: ReturnType<typeof useLiveFrame>, token: SwapToken) {
  const addr = destOf(live, token);
  if (!addr) return '—';
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

const FALLBACK_USD: Record<string, number> = { ETH: 3200, SOL: 140, BTC: 90000, USDT: 1, USDC: 1 };

function usdPrice(token: SwapToken, prices: ReturnType<typeof useTokenPrices>['prices']) {
  return quoteFor(token.symbol, prices).usd || FALLBACK_USD[token.symbol] || 0;
}

function tokenUsd(token: SwapToken, qty: number, prices: ReturnType<typeof useTokenPrices>['prices']) {
  if (!Number.isFinite(qty) || qty <= 0) return 0;
  return qty * usdPrice(token, prices);
}

function activePct(amount: string, balance: number, token: SwapToken): number | 'max' | null {
  if (balance <= 0 || amount === '0' || !amount) return null;
  if (amount === maxSpendable(balance, token) || amount === amountFromBalance(balance, 1, token)) return 'max';
  for (const pct of PCTS) {
    if (amount === amountFromBalance(balance, pct / 100, token)) return pct;
  }
  return null;
}

function showBal(value: number) {
  if (!value) return '0.00';
  const digits = value > 0 && value < 1 ? 6 : 2;
  return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: digits });
}

function showQty(value: number, symbol: string) {
  if (!Number.isFinite(value) || value === 0) return symbol ? `0 ${symbol}` : '0';
  const digits = value >= 1 ? 4 : 8;
  const n = value.toLocaleString('en-US', { maximumFractionDigits: digits });
  return symbol ? `${n} ${symbol}` : n;
}

function clean(value: string) {
  const next = value.replace(/[^\d.]/g, '');
  if (!next) return '0';
  const dot = next.indexOf('.');
  const hasDot = dot >= 0;
  const rawWhole = (hasDot ? next.slice(0, dot) : next).replace(/^0+(?=\d)/, '');
  const frac = hasDot ? next.slice(dot + 1).replace(/\./g, '').slice(0, 8) : '';
  const whole = rawWhole || '0';
  return hasDot ? `${whole}.${frac}` : whole;
}

function pctStyle(on: boolean): CSSProperties {
  return {
    height: 22,
    padding: '0 7px',
    border: 'none',
    borderRadius: 6,
    background: on ? '#accafe' : '#0c0f13',
    color: on ? '#0c1018' : '#accafe',
    fontFamily: font.sans,
    fontSize: 11,
    fontWeight: 700,
    cursor: 'pointer',
  };
}

const flipBtn: CSSProperties = { position: 'relative', width: 44, height: 44, borderRadius: 22, border: '3px solid #2a3447', background: '#050505', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: 0, zIndex: 2 };
const action: CSSProperties = { position: 'absolute', left: 19, width: 353, height: 55, borderRadius: 8, border: 'none', fontFamily: font.sans, fontSize: 16, fontWeight: 600, cursor: 'pointer' };
const ghost: CSSProperties = { position: 'absolute', left: 19, width: 353, height: 55, borderRadius: 8, border: '1.5px solid #2a3447', background: 'transparent', color: '#accafe', fontFamily: font.sans, fontSize: 16, fontWeight: 600, cursor: 'pointer' };
const amtInput: CSSProperties = { marginLeft: 'auto', width: 140, border: 'none', outline: 'none', background: 'transparent', textAlign: 'right', fontFamily: font.sans, fontSize: 34, fontWeight: 700 };
