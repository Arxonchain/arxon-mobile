import { waitEth } from '@/chainWallet/ethereum';
import { usePortalDirect } from '@/chainWallet/portalDirect';
import { largestSpend } from './vaultAmount';
import { labV2 } from '@/chainWallet/labV2';
import type { TxPhase, TxPhaseFn } from '@/chainWallet/clocks';
import { vaultLabels, vaultProgress } from '@/chainWallet/vaultProgress';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Capacitor } from '@capacitor/core';
import { getAddress, type Address } from 'viem';
import { mergeVaultHistory, withVaultReceipts } from '@/chainWallet/vaultReceipts';
import { resolveAccount } from '@/chainWallet/keys';
import { loadActivity, mergeChainActivity, mergeIncoming, pushActivity, type ActivityItem } from '@/chainWallet/activity';
import { fetchMainnetActivity } from '@/chainWallet/mainnetHistory';
import { bitcoinBalance, sendBitcoin } from '@/chainWallet/bitcoinSend';
import { plainTxError } from '@/chainWallet/txError';
import { SOL_USDC, SOL_USDT, sendSolana, sendSolanaStable, solanaBalance, solanaTokenBalance } from '@/chainWallet/solanaSend';
import { START_URL, DEFAULT_RPC, PendingTxError } from '@/chainWallet/chain';
import { useChainWallet } from '@/chainWallet/ChainWalletContext';
import { useHideBalance } from '@/chainWallet/hideBalance';
import type { EthereumToken, WalletNetworkId } from '@/chainWallet/networks';
import { quoteFor } from '@/chainWallet/prices';
import { DEFAULT_FLAGS, VAULT_FLAGS, UNSHIELD_FLAGS, type PrivacyFlags } from '@/chainWallet/privacy';
import { parseDest, routeSend } from '@/chainWallet/routeSend';
import { inspectTx, scanRecentFrom, type InspectedTx } from '@/chainWallet/inspect';
import { isRelayerPayer, RELAYER_PAYER, RELAYER_PAYER_B } from '@/chainWallet/relay';
import { addListedToken, loadListedTokens, type ListedToken } from '@/chainWallet/tokens';
import { loadCachedVaultHoldings, loadVaultHoldings, type VaultHolding } from '@/chainWallet/tokenNotes';
import { briefAddr } from './briefAddr';
import { useTokenPrices } from '@/hooks/useTokenPrices';
import { hiddenCount, privacyPill as pillText, readDefaultPrivacy, writeDefaultPrivacy } from '@/walletFigma/privacyPrefs';
import { verifyBiometrics } from '@/chainWallet/biometrics';
import { debugWalletLog } from '@/chainWallet/debugWalletIngest';
import {
  addHdAccount,
  autoLockDue,
  checkUnlockPassword,
  currentPassword,
  sessionStore,
  changeWalletPassword,
  touchSession,
} from '@/chainWallet/session';
import { createDisclosureCode, listDisclosureCodes } from '@/chainWallet/disclosure';
import { dappLabel, requestLabel } from '@/chainWallet/wc';
import { useWc } from '@/chainWallet/wcProvider';
import { activePhrase } from './phraseWords';
import { beforeGo, type NavDecision } from './liveNav';
import { useWalletModeActions } from './ModeShell';
import { toBaseUnits, destAddressFor, executeQuote, quoteExpired, quoteSwap as requestSwapQuote, swapStatus, swapToken, type LifiQuote } from '@/chainWallet/swap';
import {
  addressesFromMnemonic,
  mainnetReceiveAddress,
  readCachedAltAddresses,
  readCachedAltBalances,
  writeCachedAltAddresses,
  writeCachedAltBalances,
  type AltAddresses,
  type AltBalances,
} from '@/chainWallet/altChains';
import { isBtcAddress, isSolAddress } from './sendDest';
import { qrDataUrl, scanAddressQr } from '@/chainWallet/receiveQr';
import { useDisplayCurrency } from './displayCurrency';

export type LiveTone = 'up' | 'down' | 'flat';
export type LiveIcon = 'arx' | 'btc' | 'eth' | 'usdt' | 'usdc' | 'sol';

export type LiveTok = {
  name: string;
  amount: string;
  value: string;
  change: string;
  tone: LiveTone;
  icon: LiveIcon;
  to: string;
  symbol?: string;
};

export type LiveActivity = {
  day: string;
  age: number;
  items: {
    title: string;
    at?: number;
    sub: string;
    amount: string;
    fiat: string;
    kind: 'received' | 'sent' | 'swap' | 'private' | 'vault';
    token: string;
    tint?: string;
    to?: string;
    hash?: string;
    model?: 'public' | 'private' | 'shield' | 'unshield' | 'onchain';
    place?: 'home' | 'vault';
    party?: string;
    fromAddr?: string;
    network?: 'arxon' | 'ethereum' | 'bitcoin' | 'solana';
  }[];
};

export type LiveSendMode = 'home' | 'vault' | 'private' | 'unshield';

export type TxFlight = {
  confirmed?: boolean;
  submitted?: Readonly<{amount:string; symbol:string; destination:string}>;
  stage?: TxPhase;
  screen: string;
  done: string;
  title: string;
  phase: 'processing' | 'done' | 'error';
  detail?: string;
  hash?: string;
  nid: string;
};

export type WalletNotice = {
  id: string;
  title: string;
  body: string;
  status: 'processing' | 'done' | 'error';
  resume: string;
  at: number;
};

function flightFor(mode: LiveSendMode, symbol: string): Pick<TxFlight, 'screen' | 'done' | 'title'> {
  if (mode === 'vault') return { screen: 'vault-review', done: 'vault-done', title: 'Shield in' };
  if (mode === 'private') return { screen: 'priv-review', done: 'priv-done', title: 'Private pay' };
  if (mode === 'unshield') return { screen: 'unshield-review', done: 'unshield-done', title: 'Unshield' };
  return { screen: 'send-review', done: 'send-success', title: `Send ${symbol}` };
}

export type LiveInspect = {
  hash: string;
  title: string;
  amount: string;
  fiat: string;
  status: string;
  vault: boolean;
  rows: [string, string][];
  /** Every field in full for History and the shareable receipt image. */
  fullRows?: [string, string][];
  /** History opens full; the post-txn completed page opens truncated. */
  detail?: 'short' | 'full';
  /** Full counterparty address. Shown only on the private receipt. */
  fullTo?: string;
  /** This wallet's address. The receipt shows it in full. Other screens use the short form. */
  fullFrom?: string;
  accountLabel?: string;
  /** True only when a privacy flag / vault / private pay was used. */
  privateReceipt?: boolean;
};

type LiveFrame = {
  app: true;
  ready: boolean;
  locked: boolean;
  address: string | null;
  rpcUrl: string;
  accountLabel: string;
  accounts: { index: number; label: string; address?: string }[];
  accountIndex: number;
  setAccountIndex: (index: number) => Promise<void>;
  addAccount: (label?: string) => Promise<{ index: number; label: string }>;
  total: string;
  balanceLoading?: boolean;
  day: string;
  dayTone: LiveTone;
  privacyPill: string;
  hidden: boolean;
  toggleHide: () => void;
  tokens: LiveTok[];
  testnetTotal: string;
  testnetTokens: LiveTok[];
  activity: LiveActivity[];
  inspect: LiveInspect | null;
  openTx: (hash: string, opts?: { detail?: 'short' | 'full' }) => Promise<void>;
  words: string[] | null;
  shielded: string;
  maxShielded?: string;
  portfolio?: { pair?: { publicAmount: string; shieldedAmount: string }; status: string };
  shieldedPk: string | null;
  retryShieldedKey?: () => Promise<void>;
  shieldedKeyIssue?: string;
  vaultTokens: VaultHolding[];
  refreshVault: () => Promise<void>;
  publicArx: string;
  sessionPassword: string | null;
  startId: string;
  ensureWords: () => Promise<string[]>;
  importPhrase: (phrase: string) => Promise<void>;
  importKey: (key: string) => Promise<void>;
  setNetwork: (id: WalletNetworkId) => Promise<void>;
  setRpcUrl: (url: string) => Promise<string>;
  testnetAdded: boolean;
  enableTestnet: (rpc?: string) => Promise<void>;
  openFaucet: () => void;
  btcBalance: number;
  solBalance: number;
  solUsdt: number;
  solUsdc: number;
  ethBalance: number;
  ethUsdt: number;
  ethUsdc: number;
  quoteSwap: (fromId: string, toId: string, amount: string) => Promise<LifiQuote>;
  executeSwap: (fromId: string, toId: string, amount: string, quote: LifiQuote) => Promise<{ hash: string }>;
  send: (symbol: string, to: string, amount: string, testnet: boolean, mode?: LiveSendMode, flags?: PrivacyFlags, chain?: 'ethereum' | 'solana', reviewedPrice?: bigint) => Promise<void>;
  chainNetwork: WalletNetworkId;
  unlock: (password: string) => Promise<boolean>;
  unlockBiometric: () => Promise<boolean>;
  persistPassword: (password: string) => Promise<void>;
  addToken: (raw: string) => Promise<string>;
  search: (query: string) => LiveTok[];
  saveDefaults: (flags: PrivacyFlags) => void;
  defaults: PrivacyFlags;
  makeCode: (who: string, note: string) => string;
  codes: { code: string; who: string; note: string; at: number; used: boolean }[];
  logout: () => Promise<void>;
  beforeGo: (from: string, to: string, password: string) => Promise<NavDecision>;
  vaultMoveIn: (amount: string) => Promise<void>;
  vaultMoveOut: (amount: string) => Promise<void>;
  wcSessions: { name: string; url: string; topic: string }[];
  wcReview?: { key: string; busy: boolean; method?: string; params?: string };
  wcPeer: { name: string; url: string; detail: string } | null;
  wcKind: 'proposal' | 'request' | null;
  approveWc: () => Promise<void>;
  rejectWc: () => Promise<void>;
  disconnectWc: (topic: string) => Promise<void>;
  pairWc: (uri: string) => Promise<void>;
  receiveAsset: string;
  receiveAddress: string;
  solAddress: string;
  btcAddress: string;
  money: (usd: number) => string;
  usdOf: (symbol: string) => number;
  receiveQr: string | null;
  setReceiveAsset: (symbol: string) => void;
  scanQr: () => Promise<string>;
  refresh: () => Promise<void>;
  refreshHome: () => Promise<void>;
  refreshing: boolean;
  flight: TxFlight | null;
  notices: WalletNotice[];
  clearFlight: () => void;
  renameAccount: (label: string) => void;
};

const LiveFrameContext = createContext<LiveFrame | null>(null);

export function useLiveFrame() {
  return useContext(LiveFrameContext);
}

function num(v: string | null) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function coinQty(value: number, digits: number) {
  if (!Number.isFinite(value) || value === 0) return '0.00';
  return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: digits });
}

function qty(v: string | null, digits: number) {
  if (v == null) return '—';
  return num(v).toLocaleString(undefined, { maximumFractionDigits: digits });
}

function usd(n: number | null) {
  if (n == null) return '—';
  return n.toLocaleString('en-US', { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol' });
}

/** Mainnet ETH/USDC/USDT: a zero or unknown amount is $0.00, never a dash. */
function mainnetQty(amount: string | null | undefined, digits: number) {
  const n = Number(amount);
  const qtyN = amount == null || amount === '' || !Number.isFinite(n) ? 0 : n;
  return qtyN.toLocaleString(undefined, { maximumFractionDigits: digits, minimumFractionDigits: Math.min(2, digits) });
}

function mainnetFiat(
  amount: string | null | undefined,
  quoteUsd: number | null | undefined,
  format: (usdAmount: number) => string,
) {
  const n = Number(amount);
  const qtyN = amount == null || amount === '' || !Number.isFinite(n) ? 0 : n;
  if (qtyN === 0) return format(0);
  if (quoteUsd != null && Number.isFinite(quoteUsd)) return format(qtyN * quoteUsd);
  return format(0);
}

function mainnetUsdN(amount: string | null | undefined, quoteUsd: number | null | undefined) {
  const n = Number(amount);
  const qtyN = amount == null || amount === '' || !Number.isFinite(n) ? 0 : n;
  if (qtyN === 0) return 0;
  if (quoteUsd != null && Number.isFinite(quoteUsd)) return qtyN * quoteUsd;
  return 0;
}

function toneOf(change: number | null): LiveTone {
  if (change == null || change === 0) return 'flat';
  return change > 0 ? 'up' : 'down';
}

function pct(change: number | null) {
  if (change == null) return '—';
  const sign = change > 0 ? '+' : '';
  return `${sign}${change.toFixed(2)}%`;
}

function short(addr: string) {
  return briefAddr(addr);
}

function ownLabel(account: string, addr: string) {
  return account ? `${account} · ${addr}` : addr;
}

function isRelayerText(value: string) {
  const text = value.trim().toLowerCase();
  return (
    isRelayerPayer(text) ||
    text.startsWith(briefAddr(RELAYER_PAYER).toLowerCase()) ||
    text.startsWith(briefAddr(RELAYER_PAYER_B).toLowerCase())
  );
}

function fieldText(value: string) {
  const text = value.trim();
  const hex = text.match(/0x[0-9a-fA-F]{16,}/);
  if (!hex || hex.index == null) return text.length > 48 ? `${text.slice(0, 24)}…` : text;
  const rest = text.slice(hex.index + hex[0].length).replace(/^[\s·.-]+/, '');
  const head = briefAddr(hex[0]);
  if (!rest) return head;
  if (/relayer/i.test(rest)) return `${head} · relayer`;
  return `${head} · ${rest}`;
}

function isEthSymbol(value: string): value is EthereumToken {
  return value === 'ETH' || value === 'USDC' || value === 'USDT';
}

function isArxonSymbol(value: string) {
  const s = value.toUpperCase();
  return s === 'ARX' || s === 'ARXT' || s === 'TARX' || s === 'USDTARX' || s === 'USDCARX';
}

function listedStable(listed: ListedToken[], kind: 'USDT' | 'USDC') {
  const row = listed.find((token) => {
    const s = token.symbol.toUpperCase().replace(/[^A-Z]/g, '');
    return s === kind || s === `${kind}ARX` || s === `ARX${kind}`;
  });
  return row ? `0.00 ${kind === 'USDT' ? 'USDTarx' : 'USDCarx'}` : `0.00 ${kind === 'USDT' ? 'USDTarx' : 'USDCarx'}`;
}

async function openArxonFaucet() {
  const { openExternal } = await import('./openExternal');
  await openExternal(START_URL);
}

function isArxonStable(value: string) {
  const s = value.toUpperCase();
  return s === 'USDTARX' || s === 'USDCARX';
}

export function LiveFrameProvider({ children }: { children: ReactNode }) {
  const wallet = useChainWallet();
  const { prices, refresh: refreshPrices } = useTokenPrices();
  const { format } = useDisplayCurrency();
  const hide = useHideBalance();
  const wc = useWc();
  const mode = useWalletModeActions();

  const [rawActivity, setActivity] = useState<ActivityItem[]>([]);
  const [lastArx, setLastArx] = useState<{owner:string | null; value:string | null} | null>(null);
  const arx = lastArx && lastArx.owner === wallet.address ? lastArx.value : null;
  const [defaults, setDefaults] = useState(readDefaultPrivacy);
  const [codes, setCodes] = useState(() => listDisclosureCodes());
  const [tick, setTick] = useState(0);
  const inspectionId = useRef(0);
  const [inspect, setInspect] = useState<LiveInspect | null>(null);
  const [listed, setListed] = useState<ListedToken[]>([]);
  const [receiveAsset, setReceiveAsset] = useState('ETH');
  const [receiveQr, setReceiveQr] = useState<string | null>(null);
  const ownerKey = JSON.stringify([wallet.address,wallet.accountIndex]);
  const [other, setOther] = useState<{owner:string; addresses:AltAddresses | null; balances:AltBalances}>(() => ({
    owner:ownerKey, addresses:readCachedAltAddresses(wallet.address,wallet.accountIndex),
    balances:readCachedAltBalances(wallet.address,wallet.accountIndex) ?? {btc:0,sol:0,usdt:0,usdc:0},
  }));
  const alt = other.owner === ownerKey ? other.addresses : null;
  const altBal = other.owner === ownerKey ? other.balances : {btc:0,sol:0,usdt:0,usdc:0};
  const activity = useMemo(() => {
    if (!wallet.address || wallet.locked) return [];
    const owner = wallet.address;
    const rows = rawActivity.filter(row => belongsToWallet(row, owner, alt, wallet.accountIndex));
    return groupActivity(mergeVaultHistory(withVaultReceipts(rows, wallet.notes, wallet.shieldedPk), wallet.vaultHistory));
  }, [rawActivity, wallet.address, wallet.accountIndex, alt, wallet.locked, wallet.notes, wallet.shieldedPk, wallet.vaultHistory]);
  const [balTick, setBalTick] = useState(0);
  const [testnetAdded, setTestnetAdded] = useState(() => sessionStore.testnetAdded());
  usePortalDirect(wallet, document.documentElement.hasAttribute('data-arxon-candidate') && testnetAdded && !wc?.proposal && !wc?.request);
  const [holdingSnapshot, saveHoldings] = useState<{pk:string; rows:VaultHolding[]} | null>(null);
  const vaultTokens = useMemo(() => wallet.shieldedPk && holdingSnapshot?.pk === wallet.shieldedPk
    ? holdingSnapshot.rows : [], [holdingSnapshot, wallet.shieldedPk]);
  const setVaultTokens = useCallback((rows: VaultHolding[]) => {
    if (wallet.shieldedPk && currentPassword() && wallet.accountIndex === sessionStore.accountIndex())
      saveHoldings({pk:wallet.shieldedPk, rows});
  }, [wallet.shieldedPk, wallet.accountIndex]);
  const [flight, setFlight] = useState<TxFlight | null>(null);
  const [notices, setNotices] = useState<WalletNotice[]>([]);
  const nidSeq = useRef(0);
  const trackFlight = useCallback((next: TxFlight, updateOnly = false) => {
    setFlight(current => updateOnly && current?.nid !== next.nid ? current : next);
    const body = next.phase === 'processing'
      ? (next.stage ? vaultLabels[next.stage] : 'Going through')
      : next.phase === 'done'
        ? (!next.confirmed && (next.done==='send-success'||next.done==='swap-success') ? 'Submitted' : 'Completed')
        : (next.detail || 'Failed');
    const resume = next.phase === 'done' || next.hash ? 'activity' :
      next.stage && next.phase === 'processing' ? next.done : next.screen;
    setNotices((prev) => [
      { id: next.nid, title: next.title, body, status: next.phase, resume, at: Date.now() },
      ...prev.filter((row) => row.id !== next.nid),
    ].slice(0, 12));
  }, []);
  const followVault = useCallback((flight: TxFlight): TxPhaseFn => (stage, hash) => {
    trackFlight({ ...flight, ...vaultProgress(stage, hash) }, true);
  }, [trackFlight]);
  const startFlight = useCallback((meta: Pick<TxFlight, 'screen' | 'done' | 'title' | 'submitted'>): TxFlight => {
    nidSeq.current += 1;
    const next: TxFlight = { ...meta, nid: `tx-${nidSeq.current}`, phase: 'processing' };
    trackFlight(next);
    return next;
  }, [trackFlight]);
  const [labelRev, setLabelRev] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const refreshDepth = useRef(0);
  const beginRefresh = useCallback(() => {
    refreshDepth.current += 1;
    setRefreshing(true);
  }, []);
  const endRefresh = useCallback(() => {
    refreshDepth.current = Math.max(0, refreshDepth.current - 1);
    if (refreshDepth.current === 0) setRefreshing(false);
  }, []);

  const refreshVault = useCallback(async () => {
    beginRefresh();
    try {
      const listedNow = await loadListedTokens();
      setListed(listedNow);
      const cached = await loadCachedVaultHoldings(listedNow, wallet.shieldedPk);
      setVaultTokens(cached);
      try {
        if (wallet.network === 'arxon') await wallet.refreshNotes();
        setVaultTokens(await loadVaultHoldings(wallet.rpcUrl, listedNow, wallet.shieldedPk));
      } catch {
        setVaultTokens(await loadCachedVaultHoldings(listedNow, wallet.shieldedPk));
      }
    } finally {
      endRefresh();
    }
  }, [wallet.network, wallet.rpcUrl, wallet.refreshNotes, wallet.shieldedPk, setVaultTokens, beginRefresh, endRefresh]);

  useEffect(() => {
    let cancel = false;
    void (async () => {
      const listedNow = await loadListedTokens();
      if (cancel) return;
      setListed(listedNow);
      const cached = await loadCachedVaultHoldings(listedNow, wallet.shieldedPk);
      if (!cancel) setVaultTokens(cached);
    })();
    return () => {
      cancel = true;
    };
  }, [wallet.address, wallet.shieldedPk, wallet.notes.length, setVaultTokens]);

  useEffect(() => {
    if (wallet.network === 'arxon') setLastArx({owner:wallet.address ?? null, value:wallet.balance});
  }, [wallet.network, wallet.balance, wallet.address]);

  useEffect(() => {
    let cancel = false;
    void loadActivity().then((items) => {
      if (!cancel) setActivity(items);
    });
    void loadListedTokens().then((rows) => {
      if (!cancel) setListed(rows);
    });
    return () => {
      cancel = true;
    };
  }, [wallet.address, wallet.balance, wallet.shieldedBalance, wallet.notes.length, wallet.network, wallet.rpcUrl]);

  useEffect(() => {
    let disposed = false;
    const expire = (inactive = false) => {
      if (wallet.locked || !currentPassword() || !sessionStore.hasPassword()) return false;
      if (!autoLockDue() && !(inactive && sessionStore.autoLock() === 'Immediately')) return false;
      void wallet.lockSession();
      return true;
    };
    const onVis = () => {
      if (disposed || expire(document.hidden) || wallet.locked || document.hidden) return;
      void wallet.refreshBalance();
      void refreshPrices();
      setBalTick((n) => n + 1);
      void loadActivity().then((items) => { if (!disposed) setActivity(items); });
      setTick((n) => n + 1);
    };
    const onMove = (event: Event) => {
      if (!event.isTrusted || wallet.locked || document.hidden) return;
      if (expire()) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (currentPassword()) touchSession();
    };
    const onBrowserInput = () => {
      if (disposed || wallet.locked || document.hidden || expire()) return;
      if (currentPassword()) touchSession();
    };
    document.addEventListener('visibilitychange', onVis);
    if (Capacitor.isNativePlatform()) window.addEventListener('arxon:browser-input', onBrowserInput);
    const inputs = ['pointerdown', 'keydown', 'click'];
    inputs.forEach(type => window.addEventListener(type, onMove, true));
    const t = window.setInterval(() => {
      expire();
      if (!document.hidden) setTick((n) => n + 1);
    }, 15_000);
    const mainnetT = window.setInterval(() => {
      if (!document.hidden && wallet.mnemonic && !wallet.locked) setBalTick((n) => n + 1);
    }, 30_000);
    let appHandle: { remove: () => Promise<void> } | undefined;
    if (Capacitor.isNativePlatform()) {
      void import('@capacitor/app').then(({ App }) =>
        App.addListener('appStateChange', ({ isActive }) => {
          if (disposed) return;
          if (isActive) onVis();
          else expire(true);
        }).then((handle) => {
          if (disposed) return void handle.remove();
          appHandle = handle;
        }),
      );
    }
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('arxon:browser-input', onBrowserInput);
      disposed = true;
      inputs.forEach(type => window.removeEventListener(type, onMove, true));
      window.clearInterval(t);
      window.clearInterval(mainnetT);
      void appHandle?.remove();
    };
  }, [wallet.refreshBalance, refreshPrices, wallet.mnemonic, wallet.locked, wallet.lockSession]);

  useEffect(() => {
    let cancel = false;
    setOther({
      owner:ownerKey,
      addresses:wallet.address ? readCachedAltAddresses(wallet.address,wallet.accountIndex) : null,
      balances:(wallet.address && readCachedAltBalances(wallet.address,wallet.accountIndex)) || {btc:0,sol:0,usdt:0,usdc:0},
    });
    if (!wallet.mnemonic) {
      return () => {
        cancel = true;
      };
    }
    void addressesFromMnemonic(wallet.mnemonic, wallet.accountIndex).then((next) => {
      if (cancel) return;
      setOther(prev => prev.owner === ownerKey ? {...prev, addresses:next} : prev);
      writeCachedAltAddresses(next.eth, wallet.accountIndex, next);
    });
    return () => {
      cancel = true;
    };
  }, [wallet.mnemonic, wallet.accountIndex, wallet.address]);

  useEffect(() => {
    let cancel = false;
    let retry: number | undefined;
    let attempts = 0;
    const patchBal = (part: Partial<AltBalances>) => {
      setOther((prev) => {
        if (cancel || prev.owner !== ownerKey) return prev;
        const next = { ...prev.balances, ...part };
        if (wallet.address) writeCachedAltBalances(wallet.address, wallet.accountIndex, next);
        return {...prev, balances:next};
      });
    };
    const load = () => {
      if (alt?.btc) {
        void bitcoinBalance(alt.btc)
          .then((btc) => {
            if (!cancel) patchBal({ btc });
          })
          .catch(scheduleRetry);
      }
      if (alt?.sol) {
        void solanaBalance(alt.sol)
          .then((sol) => {
            if (cancel) return;
            debugWalletLog('SOL', 'liveFrame.tsx:altBal', 'sol balance', {
              solSuffix: alt.sol ? alt.sol.slice(-6) : '',
              sol,
            });
            patchBal({ sol });
          })
          .catch(scheduleRetry);
        void solanaTokenBalance(alt.sol, SOL_USDT)
          .then((usdt) => {
            if (!cancel) patchBal({ usdt });
          })
          .catch(() => {});
        void solanaTokenBalance(alt.sol, SOL_USDC)
          .then((usdc) => {
            if (!cancel) patchBal({ usdc });
          })
          .catch(() => {});
      }
    };
    const scheduleRetry = () => {
      if (cancel || attempts >= 2) return;
      attempts += 1;
      window.clearTimeout(retry);
      retry = window.setTimeout(load, 1500);
    };
    if (alt?.btc || alt?.sol) load();
    return () => {
      cancel = true;
      window.clearTimeout(retry);
    };
  }, [alt?.btc, alt?.sol, balTick, wallet.address, wallet.accountIndex]);

  const receiveAddress = mainnetReceiveAddress(receiveAsset, {
    eth: wallet.address || alt?.eth,
    btc: alt?.btc,
    sol: alt?.sol,
  });

  useEffect(() => {
    if (!receiveAddress) {
      setReceiveQr(null);
      return;
    }
    let cancel = false;
    void qrDataUrl(receiveAddress).then((url) => {
      if (!cancel) setReceiveQr(url);
    });
    return () => {
      cancel = true;
    };
  }, [receiveAddress]);

  const needsUnlock = wallet.locked || (sessionStore.hasPassword() && !currentPassword() && autoLockDue());
  const words = useMemo(() => activePhrase(wallet.mnemonic, needsUnlock), [wallet.mnemonic, needsUnlock]);
  const ensureWords = useCallback(async () => {
    if (!words) throw new Error('Recovery phrase is not available on this device.');
    return words;
  }, [words]);

  const eth = wallet.ethBalances;
  const ethQ = quoteFor('ETH', prices);
  const usdcQ = quoteFor('USDC', prices);
  const usdtQ = quoteFor('USDT', prices);
  const btcQ = quoteFor('BTC', prices);
  const solQ = quoteFor('SOL', prices);
  const usdtAmt = num(eth.USDT) + altBal.usdt;
  const usdcAmt = num(eth.USDC) + altBal.usdc;
  const ethUsd = mainnetUsdN(eth.ETH, ethQ.usd);
  const usdcUsd = usdcAmt * (usdcQ.usd || 0);
  const usdtUsd = usdtAmt * (usdtQ.usd || 0);
  const totalN = ethUsd + usdcUsd + usdtUsd + altBal.btc * (btcQ.usd || 0) + altBal.sol * (solQ.usd || 0);

  const weighted = (() => {
    const rows: [number, number][] = [];
    if (ethUsd != null && ethQ.change24h != null) rows.push([ethUsd, ethQ.change24h]);
    if (usdcUsd != null && usdcQ.change24h != null) rows.push([usdcUsd, usdcQ.change24h]);
    if (usdtUsd != null && usdtQ.change24h != null) rows.push([usdtUsd, usdtQ.change24h]);
    const w = rows.reduce((s, [usdN]) => s + usdN, 0);
    if (!w) return null;
    return rows.reduce((s, [usdN, ch]) => s + usdN * ch, 0) / w;
  })();

  const tokens: LiveTok[] = [
    {
      name: 'Ethereum',
      amount: `${mainnetQty(eth.ETH, 6)} ETH`,
      value: mainnetFiat(eth.ETH, ethQ.usd, format),
      change: pct(ethQ.change24h),
      tone: toneOf(ethQ.change24h),
      icon: 'eth',
      to: 'token-eth',
      symbol: 'ETH',
    },
    {
      name: 'Solana',
      amount: `${coinQty(altBal.sol, 6)} SOL`,
      value: format(altBal.sol * (solQ.usd || 0)),
      change: pct(solQ.change24h),
      tone: toneOf(solQ.change24h),
      icon: 'sol',
      to: 'token-sol',
      symbol: 'SOL',
    },
    {
      name: 'Bitcoin',
      amount: `${coinQty(altBal.btc, 8)} BTC`,
      value: format(altBal.btc * (btcQ.usd || 0)),
      change: pct(btcQ.change24h),
      tone: toneOf(btcQ.change24h),
      icon: 'btc',
      to: 'token-btc',
      symbol: 'BTC',
    },
    {
      name: 'Tether',
      amount: `${coinQty(usdtAmt, 2)} USDT`,
      value: format(usdtUsd),
      change: pct(usdtQ.change24h),
      tone: toneOf(usdtQ.change24h),
      icon: 'usdt',
      to: 'token-usdt',
      symbol: 'USDT',
    },
    {
      name: 'USD Coin',
      amount: `${coinQty(usdcAmt, 2)} USDC`,
      value: format(usdcUsd),
      change: pct(usdcQ.change24h),
      tone: toneOf(usdcQ.change24h),
      icon: 'usdc',
      to: 'token-usdc',
      symbol: 'USDC',
    },
  ];

  const arxtAmount = `${qty(wallet.network === 'arxon' ? wallet.balance : arx, 4)} tARX`;
  const usdtAmount = listedStable(listed, 'USDT');
  const usdcAmount = listedStable(listed, 'USDC');
  const testnetTokens: LiveTok[] = testnetAdded
    ? [
        {
          name: 'Arxon',
          amount: arxtAmount,
          value: arxtAmount,
          change: 'Arxon Testnet',
          tone: 'flat',
          icon: 'arx',
          to: 'token-arx',
          symbol: 'tARX',
        },
        {
          name: 'Tether',
          amount: usdtAmount,
          value: usdtAmount,
          change: 'Arxon Testnet',
          tone: 'flat',
          icon: 'usdt',
          to: 'token-usdt',
          symbol: 'USDTarx',
        },
        {
          name: 'USD Coin',
          amount: usdcAmount,
          value: usdcAmount,
          change: 'Arxon Testnet',
          tone: 'flat',
          icon: 'usdc',
          to: 'token-usdc',
          symbol: 'USDCarx',
        },
      ]
    : [];

  const accounts = useMemo(() => sessionStore.accounts().map(row => {
    let address: string | undefined;
    if (wallet.mnemonic && !wallet.locked) {
      try { address = resolveAccount(wallet.mnemonic, row.index).address; }
      catch { /* Never substitute the selected address for a failed derivation. */ }
    }
    return { ...row, address };
  }), [wallet.mnemonic, wallet.locked, wallet.accountIndex, labelRev]);
  const current = accounts.find((row) => row.index === wallet.accountIndex) ?? accounts[0];
  const startId = !wallet.ready
    ? 'splash'
    : needsUnlock
      ? 'unlock'
      : wallet.address && sessionStore.hasPassword()
        ? 'home'
        : 'splash';

  const send = useCallback(
    async (symbol: string, to: string, amount: string, testnet: boolean, mode: LiveSendMode = 'home', paymentFlags?: PrivacyFlags, chain?: 'ethereum' | 'solana', reviewedPrice?: bigint) => {
      const flags = (testnet ? paymentFlags : undefined) ?? readDefaultPrivacy();
      // #region agent log
      debugWalletLog('D', 'liveFrame.tsx:send', 'send invoked', {
        symbol,
        testnet,
        mode,
        chain: chain || null,
        destLen: to.trim().length,
        destLooksEvm: /^0x[0-9a-fA-F]{40}$/.test(to.trim()),
        walletNetwork: wallet.network,
        mnemonicInMemory: !!wallet.mnemonic,
        hasSessionPassword: !!currentPassword(),
      });
      // #endregion
      if (!testnet && (mode !== 'home' || isArxonSymbol(symbol))) {
        throw new Error('Arxon, Vault and private sends are on Arxon Testnet only.');
      }
      if (mode === 'vault' || mode === 'private' || mode === 'unshield') {
        if (!isArxonSymbol(symbol) || !testnet) {
          throw new Error('Vault and private send are on Arxon Testnet only.');
        }
        if (isArxonStable(symbol) || (testnet && (symbol === 'USDT' || symbol === 'USDC'))) {
          throw new Error('USDT/USDC ARX-20 vault notes are not wired yet.');
        }
      }
      const meta = flightFor(mode, symbol);
      const flying = startFlight({...meta, submitted:{amount,symbol,destination:to.trim()}});
      try {
        if (mode === 'vault' || mode === 'private' || mode === 'unshield') {
          if (wallet.network !== 'arxon') await wallet.setNetwork('arxon');
        }
        if (mode === 'vault') {
          await wallet.sendShielded(amount, paymentFlags ?? VAULT_FLAGS, followVault(flying), reviewedPrice);
          return;
        }
        if (mode === 'unshield') {
          const dest = to.trim();
          if (!/^0x[0-9a-fA-F]{40}$/.test(dest)) throw new Error('Unshield needs a 0x address.');
          await wallet.sendUnshield(getAddress(dest) as Address, amount, paymentFlags ?? UNSHIELD_FLAGS, followVault(flying));
          return;
        }
        if (mode === 'private') {
          const dest = to.trim() || wallet.receivingKey || '';
          if (!dest) throw new Error('Private send needs a shielded destination on Arxon Testnet.');
          const privateFlags = paymentFlags
            ? flags
            : flags.hideSender || flags.hideReceiver || flags.hideAmount
              ? flags
              : VAULT_FLAGS;
          await wallet.sendPrivate(dest, amount, privateFlags, followVault(flying));
          return;
        }
        const dest = to.trim();
        if (isArxonStable(symbol) || (testnet && !isArxonSymbol(symbol))) {
          throw new Error('USDT/USDC ARX-20 transfers are not wired yet.');
        }
        if (testnet || isArxonSymbol(symbol)) {
          if (wallet.network !== 'arxon') await wallet.setNetwork('arxon');
          if (mode === 'home') {
            const homeDest = parseDest(dest);
            if (homeDest.kind === 'public') {
              const hash = await wallet.sendArx(getAddress(homeDest.address) as Address, amount);
              trackFlight({ ...flying, phase: 'done', hash });
              return;
            }
            if (homeDest.kind === 'shielded') {
              const hash = await wallet.sendPrivate(homeDest.pk, amount, VAULT_FLAGS);
              trackFlight({ ...flying, phase: 'done', hash });
              return;
            }
            throw new Error('Enter a 0x address or shielded destination.');
          }
          const routed = routeSend({
            to: dest,
            amount,
            flags: paymentFlags ?? flags ?? DEFAULT_FLAGS,
            notes: wallet.notes,
            publicArx: wallet.balance,
            shieldedPk: wallet.receivingKey,
          });
          if (routed.kind === 'need-amount' || routed.kind === 'bad-to' || routed.kind === 'need-funds') {
            throw new Error(routed.label);
          }
          if (routed.kind === 'shield') {
            const hash = await wallet.sendShielded(amount, flags);
            trackFlight({ ...flying, phase: 'done', hash });
            return;
          }
          if (routed.kind === 'private') {
            if (routed.shieldFirst) await wallet.sendShielded(amount, flags);
            const hash = await wallet.sendPrivate(routed.pk, amount, flags);
            trackFlight({ ...flying, phase: 'done', hash });
            return;
          }
          if (routed.kind === 'unshield') {
            if (routed.shieldFirst) await wallet.sendShielded(amount, flags);
            const hash = await wallet.sendUnshield(routed.to, amount, flags);
            trackFlight({ ...flying, phase: 'done', hash });
            return;
          }
          const hash = await wallet.sendArx(routed.to, amount);
          trackFlight({ ...flying, phase: 'done', hash });
          return;
        }
        if (symbol === 'BTC' || symbol === 'SOL' || ((symbol === 'USDT' || symbol === 'USDC') && chain === 'solana')) {
          if (!wallet.mnemonic) throw new Error('Unlock the wallet to send.');
          if (symbol === 'BTC') {
            if (!isBtcAddress(dest)) throw new Error('Enter a Bitcoin address. It usually starts with bc1.');
            const hash = await sendBitcoin(wallet.mnemonic, wallet.accountIndex, dest, amount);
            await pushActivity({ hash, kind: 'transfer', from: alt?.btc || '', to: dest, amount, maskBits: 0, at: Date.now(), token: 'BTC', network: 'bitcoin' });
            setActivity(await loadActivity());
            setBalTick((n) => n + 1);
            trackFlight({ ...flying, phase: 'done', hash });
            return;
          }
          if (!isSolAddress(dest)) throw new Error('Enter a Solana address.');
          const hash = symbol === 'SOL'
            ? await sendSolana(wallet.mnemonic, wallet.accountIndex, dest, amount)
            : await sendSolanaStable(wallet.mnemonic, wallet.accountIndex, symbol === 'USDC' ? 'USDC' : 'USDT', dest, amount);
          await pushActivity({ hash, kind: 'transfer', from: alt?.sol || '', to: dest, amount, maskBits: 0, at: Date.now(), token: symbol, network: 'solana' });
          setActivity(await loadActivity());
          setBalTick((n) => n + 1);
          trackFlight({ ...flying, phase: 'done', hash });
          return;
        }
        if (!/^0x[0-9a-fA-F]{40}$/.test(dest)) {
          throw new Error('Enter a 0x address. This wallet sends ETH, USDT, and USDC on Ethereum.');
        }
        if (!isEthSymbol(symbol)) {
          throw new Error(`${symbol} sends are not available on this wallet.`);
        }
        const addr = getAddress(dest) as Address;
        if (wallet.network !== 'ethereum') await wallet.setNetwork('ethereum');
        const hash = await wallet.sendEthereum(symbol, addr, amount);
        // The wallet context has already recorded this hash. A broadcast is not a receipt.
        trackFlight({ ...flying, phase: 'done', hash });
        void loadActivity().then(setActivity).catch(()=>undefined);
        void waitEth(hash).then(()=>{
          trackFlight({...flying,phase:'done',hash,confirmed:true},true);
        }).catch((cause)=>{
          if(cause instanceof Error && /reverted on Ethereum/.test(cause.message)){
            trackFlight({...flying,phase:'error',hash,detail:'Transaction reverted on Ethereum.'},true);
          }
        });
      } catch (e) {
        if (e instanceof PendingTxError && flying.screen !== 'send-review') {
          followVault(flying)('Unknown', e.hash);
          return;
        }
        const pending = e instanceof PendingTxError;
        const detail = pending ? (e instanceof Error ? e.message : 'Transaction submitted') : plainTxError(e);
        trackFlight({ ...flying, phase: pending ? 'done' : 'error', detail, hash: e instanceof PendingTxError ? e.hash : flying.hash });
        if (pending) throw e;
        throw new Error(detail);
      }
    },
    [wallet, startFlight, trackFlight, followVault],
  );

  const addrsNow = () => ({
    eth: wallet.address || alt?.eth || null,
    sol: alt?.sol || null,
    btc: alt?.btc || null,
  });

  const ingestMainnet = useCallback(async () => {
    const addrs = addrsNow();
    if (!addrs.eth && !addrs.sol && !addrs.btc) {
      setActivity(await loadActivity());
      return;
    }
    try {
      const rows = await fetchMainnetActivity(addrs);
      const next = await mergeChainActivity(rows);
      setActivity(next);
      debugWalletLog('HIST', 'liveFrame.tsx:ingest', 'mainnet history', {
        sol: addrs.sol ? addrs.sol.slice(-6) : '',
        eth: addrs.eth ? addrs.eth.slice(-6) : '',
        btc: addrs.btc ? addrs.btc.slice(-6) : '',
        fetched: rows.length,
        kept: next.filter((row) => row.network && row.network !== 'arxon').length,
      });
    } catch {
      setActivity(await loadActivity());
    }
  }, [alt?.btc, alt?.eth, alt?.sol, wallet.address]);

  useEffect(() => {
    const t = window.setTimeout(() => void ingestMainnet(), 1500);
    return () => window.clearTimeout(t);
  }, [ingestMainnet, balTick]);

  const quoteSwapFn = useCallback(
    async (fromId: string, toId: string, amount: string) => {
      const from = swapToken(fromId);
      const to = swapToken(toId);
      if (!from || !to) throw new Error('Unknown swap asset.');
      return requestSwapQuote({ from, to, amount, addrs: addrsNow() });
    },
    [alt?.btc, alt?.eth, alt?.sol, wallet.address],
  );

  const executeSwapFn = useCallback(
    async (fromId: string, toId: string, amount: string, quote: LifiQuote) => {
      if (!wallet.mnemonic) throw new Error('Unlock the wallet to swap.');
      const from = swapToken(fromId);
      const to = swapToken(toId);
      if (!from || !to) throw new Error('Unknown swap asset.');
      const balances: Record<string, number> = {
        btc: altBal.btc, sol: altBal.sol, eth: num(eth.ETH), usdt: num(eth.USDT),
        usdc: num(eth.USDC), 'usdt-sol': altBal.usdt, 'usdc-sol': altBal.usdc,
      };
      const available = balances[from.id];
      if (!Number.isFinite(available) || !(Number(amount) > 0) || Number(amount) > available)
        throw new Error('Insufficient balance. Review your amount.');
      if (quoteExpired(quote) || quote.fromId !== from.id || quote.toId !== to.id ||
          quote.action.fromAmount !== toBaseUnits(amount, from.decimals))
        throw new Error('Quote changed or expired. Review a fresh quote.');
      const flying = startFlight({ screen: 'swap-review', done: 'swap-success', title: `Swap ${from.symbol}` });
      try {
        const result = await executeQuote({
          amount,
          quote,
          from,
          to,
          mnemonic: wallet.mnemonic,
          accountIndex: wallet.accountIndex,
          addrs: addrsNow(),
        });
        await pushActivity({
          hash: result.hash,
          kind: 'swap',
          from: destAddressFor(from, addrsNow()),
          to: destAddressFor(to, addrsNow()),
          amount,
          maskBits: 0,
          at: Date.now(),
          token: `${from.symbol}→${to.symbol}`,
          network: from.chain === 'bitcoin' ? 'bitcoin' : from.chain === 'solana' ? 'solana' : 'ethereum',
        });
        setActivity(await loadActivity());
        trackFlight({ ...flying, phase: 'done', hash: result.hash });
        void swapStatus({
          txHash: result.hash,
          fromChain: from.lifiChain,
          toChain: to.lifiChain,
          bridge: result.tool,
        }).catch(() => null);
        setBalTick((n) => n + 1);
        return { hash: result.hash };
      } catch (e) {
        const detail = plainTxError(e);
        trackFlight({ ...flying, phase: 'error', detail });
        throw new Error(detail);
      }
    },
    [alt?.btc, alt?.eth, alt?.sol, altBal, eth, startFlight, trackFlight, wallet.accountIndex, wallet.address, wallet.mnemonic],
  );

  const scanQr = useCallback(() => scanAddressQr(), []);

  const value: LiveFrame = useMemo(() => ({
    app: true,
    ready: wallet.ready,
    locked: wallet.locked || (!!currentPassword() === false && sessionStore.hasPassword() && tick >= 0 && autoLockDue()),
    address: wallet.address,
    rpcUrl: wallet.rpcUrl || DEFAULT_RPC,
    accountLabel: current?.label || (wallet.address ? short(wallet.address) : 'Account 01'),
    accounts,
    accountIndex: wallet.accountIndex,
    setAccountIndex: wallet.setAccountIndex,
    addAccount: async (label?: string) => {
      if (!wallet.mnemonic || wallet.locked || /^(0x)?[0-9a-f]{64}$/i.test(wallet.mnemonic.trim()))
        throw Error('Adding an account requires a recovery phrase.');
      const row = addHdAccount(label);
      try {
        await wallet.setAccountIndex(row.index);
      } catch {
        throw new Error('ACCOUNT_SWITCH_AFTER_CREATE');
      } finally {
        setLabelRev((n) => n + 1);
      }
      return row;
    },
    total: format(totalN),
    balanceLoading: !!wallet.address && eth.ETH == null && !wallet.rpcError,
    day: weighted == null ? 'Ethereum' : `${weighted > 0 ? '+' : ''}${weighted.toFixed(2)}% Today`,
    dayTone: toneOf(weighted),
    privacyPill: pillText(defaults),
    hidden: hide.hidden,
    toggleHide: hide.toggle,
    btcBalance: altBal.btc,
    solBalance: altBal.sol,
    solUsdt: altBal.usdt,
    solUsdc: altBal.usdc,
    ethBalance: num(eth.ETH),
    ethUsdt: num(eth.USDT),
    ethUsdc: num(eth.USDC),
    quoteSwap: quoteSwapFn,
    executeSwap: executeSwapFn,
    tokens,
    testnetTotal: testnetAdded ? qty(wallet.network === 'arxon' ? wallet.balance : arx, 4) : '0.00',
    testnetTokens,
    activity,
    inspect,
    openTx: async (hash: string, opts?: { detail?: 'short' | 'full' }) => {
      const request = ++inspectionId.current;
      setInspect(null);
      const publish = (value: LiveInspect) => {
        if (request === inspectionId.current) setInspect(receiptDetails(value, saved));
      };
      const detail = opts?.detail ?? 'short';
      const saved = activity.flatMap((group) => group.items).find((item) => item.hash?.toLowerCase() === hash.toLowerCase());
      const own = {
        eth: wallet.address || alt?.eth || '',
        sol: alt?.sol || '',
        btc: alt?.btc || '',
      };
      const chainFrom = saved?.network === 'bitcoin' ? own.btc : saved?.network === 'solana' ? own.sol : own.eth;
      const fullFrom = saved?.fromAddr || (saved?.kind === 'received' ? undefined : chainFrom) || undefined;
      const fullTo = saved?.party || undefined;
      const accountLabel = current?.label || (wallet.address ? short(wallet.address) : 'Account 01');
      const privateReceipt = saved?.kind === 'private' || saved?.kind === 'vault' || saved?.model === 'private' || saved?.model === 'shield';
      const netName = saved?.network === 'bitcoin' ? 'Bitcoin' : saved?.network === 'solana' ? 'Solana' : saved?.network === 'ethereum' ? 'Ethereum' : saved?.fiat || 'Arxon Testnet';
      const stamp = (base: LiveInspect): LiveInspect => {
        const rows = base.rows.flatMap(([label, value]): [string, string][] => {
          if (label !== 'From' || !isRelayerText(value)) return [[label, value]];
          return fullFrom ? [['From', briefAddr(fullFrom)]] : [];
        });
        if (fullFrom && !rows.some(([label]) => label === 'From')) rows.splice(Math.min(1, rows.length), 0, ['From', briefAddr(fullFrom)]);
        if (fullTo && !rows.some(([label]) => label === 'To')) rows.splice(Math.min(2, rows.length), 0, ['To', briefAddr(fullTo)]);
        const fullRows = (base.fullRows ?? base.rows).map(([label, value]): [string, string] => {
          if (label === 'From' && fullFrom) return [label, (saved?.kind === 'received' ? fullFrom : ownLabel(accountLabel, fullFrom))];
          if (label === 'To' && fullTo) return [label, fullTo];
          return [label, value];
        });
        if (fullFrom && !fullRows.some(([label]) => label === 'From')) fullRows.splice(Math.min(1, fullRows.length), 0, ['From', (saved?.kind === 'received' ? fullFrom : ownLabel(accountLabel, fullFrom))]);
        if (fullTo && !fullRows.some(([label]) => label === 'To')) fullRows.splice(Math.min(2, fullRows.length), 0, ['To', fullTo]);
        return { ...base, fullTo: fullTo || base.fullTo, fullFrom: fullFrom || base.fullFrom, accountLabel: saved?.kind === 'received' ? undefined : accountLabel, rows, fullRows, detail, privateReceipt: privateReceipt || base.privateReceipt };
      };
      if ((saved?.network && saved.network !== 'arxon') || !/^0x[0-9a-fA-F]{64}$/.test(hash)) {
        const fromAddr = fullFrom || (saved?.kind === 'received' ? '' : chainFrom);
        const sender = (addr: string) => saved?.kind === 'received' ? addr || 'Unknown' : addr ? ownLabel(accountLabel, addr) : accountLabel;
        const toAddr = fullTo || '';
        const rows: [string, string][] = [
          ['From', sender(fromAddr ? briefAddr(fromAddr) : '')],
          ...(toAddr ? [['To', briefAddr(toAddr)] as [string, string]] : []),
          ['Network', netName],
          ['Status', 'Unverified'],
          ['Hash', briefAddr(hash)],
        ];
        const fullRows: [string, string][] = [
          ['From', sender(fromAddr)],
          ...(toAddr ? [['To', toAddr] as [string, string]] : []),
          ['Network', netName],
          ['Status', 'Unverified'],
          ['Hash', hash],
        ];
        publish({
          hash,
          title: saved?.title || 'Sent',
          amount: saved?.amount || 'Unavailable',
          fiat: netName,
          status: 'Unverified',
          vault: false,
          fullTo: toAddr || undefined,
          fullFrom: fromAddr || undefined,
          accountLabel: saved?.kind === 'received' ? undefined : accountLabel,
          rows,
          fullRows,
          detail,
          privateReceipt,
        });
        return;
      }
      try {
        const row = await inspectTx(wallet.rpcUrl, hash as `0x${string}`);
        const inspected = toLiveInspect(row);
        publish(stamp({
          ...inspected,
          title: saved?.title || inspected.title,
          amount: saved?.amount || inspected.amount,
          fiat: saved?.fiat || inspected.fiat,
        }));
      } catch (e) {
        publish(stamp({
          hash,
          title: saved?.title || 'Transaction',
          amount: saved?.amount || 'Unavailable',
          fiat: saved?.fiat || (e instanceof Error ? e.message : 'Could not load this transaction'),
          status: 'Unknown',
          vault: false,
          rows: [
            ['Hash', briefAddr(hash)],
            ['Network', netName],
          ],
          fullRows: [
            ['Hash', hash],
            ['Network', netName],
          ],
          detail,
          privateReceipt,
        }));
      }
    },
    words,
    shielded: wallet.shieldedBalance,
    maxShielded: largestSpend(wallet.notes),
    portfolio: wallet.portfolio,
    shieldedPk: wallet.receivingKey,
    retryShieldedKey: !wallet.locked ? wallet.refreshKeys : undefined,
    shieldedKeyIssue: wallet.keysError
      ? (wallet.keysError === 'V2 native receiver unavailable' ? 'Native receiver unavailable. Reopen this lab.' :
          'Vault ownership could not be verified. Keep this wallet and your backup.')
      : undefined,
    vaultTokens,
    refreshVault,
    publicArx: qty(wallet.network === 'arxon' ? wallet.balance : arx, 4),
    sessionPassword: currentPassword(),
    startId,
    ensureWords,
    importPhrase: wallet.importWallet,
    importKey: wallet.importPrivateKey,
    chainNetwork: wallet.network,
    setNetwork: wallet.setNetwork,
    setRpcUrl: wallet.setRpcUrl,
    testnetAdded,
    enableTestnet: async (rpc?: string) => {
      await wallet.setRpcUrl(rpc?.trim() || DEFAULT_RPC);
      await wallet.setNetwork('arxon');
      sessionStore.setTestnetAdded(true);
      setTestnetAdded(true);
    },
    openFaucet: () => {
      void openArxonFaucet();
    },
    send,
    unlock: wallet.unlockSession,
    unlockBiometric: async () => {
      try {
        const result = await verifyBiometrics();
        if (!result.ok) return false;
        const pass = result.password || currentPassword();
        if (pass) {
          return await wallet.unlockSession(pass);
        }
        return sessionStore.hasPassword() ? false : true;
      } catch {
        return false;
      }
    },
    persistPassword: changeWalletPassword,
    addToken: async (raw: string) => {
      const token = await addListedToken(wallet.rpcUrl, raw);
      setListed(await loadListedTokens());
      return `${token.symbol} · ${token.decimals} decimals`;
    },
    search: (query: string) => {
      const q = query.trim().toLowerCase();
      const extra: LiveTok[] = listed
        .filter((row) => (wallet.network === 'arxon' ? row.standard === 'arx20' : row.standard !== 'arx20'))
        .map((row) => ({
        name: row.name,
        amount: row.symbol,
        value: short(row.address),
        change: row.standard === 'arx20' ? 'ARX-20' : 'ERC-20',
        tone: 'flat' as const,
        icon: 'eth' as const,
        to: 'manage',
        symbol: row.symbol,
      }));
      const rows = [...(wallet.network === 'arxon' ? testnetTokens : tokens), ...extra].filter(
        (row) => !q || row.name.toLowerCase().includes(q) || (row.symbol && row.symbol.toLowerCase().includes(q)) || row.value.toLowerCase().includes(q),
      );
      if (/^0x[0-9a-fA-F]{40}$/.test(query.trim())) {
        rows.unshift({
          name: 'Address',
          amount: short(query.trim()),
          value: query.trim(),
          change: 'Look up',
          tone: 'flat',
          icon: 'eth',
          to: 'receive',
          symbol: 'ADDR',
        });
      }
      return rows;
    },
    saveDefaults: (flags: PrivacyFlags) => {
      writeDefaultPrivacy(flags);
      setDefaults(flags);
      if (flags.hideBalance !== hide.hidden && flags.hideBalance) hide.toggle();
    },
    defaults,
    makeCode: (who, note) => {
      const row = createDisclosureCode(who, note);
      setCodes(listDisclosureCodes());
      return row.code;
    },
    codes,
    logout: wallet.lockSession,
    beforeGo: (from, to, password) =>
      beforeGo({
        from,
        to,
        password,
        wallet: {
          mnemonic: wallet.mnemonic,
          address: wallet.address,
          shieldedPk: wallet.shieldedPk,
          rpcUrl: wallet.rpcUrl,
          network: wallet.network,
          createWallet: wallet.createWallet,
          finishBundledSetup: labV2 ? wallet.refreshKeys : undefined,
          sendShielded: wallet.sendShielded,
          sendUnshield: wallet.sendUnshield,
          sendPrivate: wallet.sendPrivate,
          setNetwork: wallet.setNetwork,
          setRpcUrl: wallet.setRpcUrl,
          setAccountIndex: wallet.setAccountIndex,
          logout: wallet.logout,
          importWallet: wallet.importWallet,
        },
        openMining: mode?.openMining,
        wc: wc
          ? {
              proposal: wc.proposal,
              request: wc.request,
              sessions: wc.sessions.map((row) => ({ topic: row.topic, name: row.name })),
              approveProposal: wc.approveProposal,
              rejectProposal: wc.rejectProposal,
              approveRequest: wc.approveRequest,
              rejectRequest: wc.rejectRequest,
              pair: wc.pair,
              disconnect: wc.disconnect,
            }
          : null,
      }),
    vaultMoveIn: async (amount: string) => {
      const flying = startFlight({ screen: 'vault-review', done: 'vault-done', title: 'Shield in', submitted:{amount,symbol:'tARX',destination:''} });
      try {
        if (wallet.network !== 'arxon') await wallet.setNetwork('arxon');
        await wallet.sendShielded(amount, VAULT_FLAGS, followVault(flying));
      } catch (e) {
        if (e instanceof PendingTxError && flying.screen !== 'send-review') {
          followVault(flying)('Unknown', e.hash);
          return;
        }
        const pending = e instanceof PendingTxError;
        const detail = pending ? (e instanceof Error ? e.message : 'Transaction submitted') : plainTxError(e);
        trackFlight({ ...flying, phase: pending ? 'done' : 'error', detail, hash: e instanceof PendingTxError ? e.hash : flying.hash });
        throw e;
      }
    },
    vaultMoveOut: async (amount: string) => {
      if (!wallet.address) throw new Error('No account');
      const flying = startFlight({ screen: 'move-home', done: 'move-home-done', title: 'Move to Home', submitted:{amount,symbol:'tARX',destination:''} });
      try {
        if (wallet.network !== 'arxon') await wallet.setNetwork('arxon');
        await wallet.sendUnshield(wallet.address, amount, UNSHIELD_FLAGS, followVault(flying));
      } catch (e) {
        if (e instanceof PendingTxError && flying.screen !== 'send-review') {
          followVault(flying)('Unknown', e.hash);
          return;
        }
        const pending = e instanceof PendingTxError;
        const detail = pending ? (e instanceof Error ? e.message : 'Transaction submitted') : plainTxError(e);
        trackFlight({ ...flying, phase: pending ? 'done' : 'error', detail, hash: e instanceof PendingTxError ? e.hash : flying.hash });
        throw e;
      }
    },
    wcSessions: (wc?.sessions ?? []).map((row) => ({ name: row.name, url: row.url, topic: row.topic })),
    wcReview: wc?.request ? {
      key: JSON.stringify([wc.request.topic, wc.request.id, wallet.address, wc.request.params]),
      method: wc.request.params.request.method,
      params: JSON.stringify(wc.request.params, null, 2),
      busy: wc.busy,
    } : wc?.proposal ? {
      key: JSON.stringify([wc.proposal.id, wallet.address]), busy: wc.busy,
    } : undefined,
    wcPeer: wc?.request
      ? { ...requestLabel(wc.request), detail: requestLabel(wc.request).detail }
      : wc?.proposal
        ? { ...dappLabel(wc.proposal), detail: 'See your public address' }
        : null,
    wcKind: wc?.request ? 'request' : wc?.proposal ? 'proposal' : null,
    approveWc: async () => {
      if (wc?.request) {
        await wc.approveRequest();
        return;
      }
      if (wc?.proposal) {
        await wc.approveProposal();
        return;
      }
      throw new Error('No WalletConnect request is waiting. Paste a wc: URI from the dApp to pair.');
    },
    rejectWc: async () => {
      if (wc?.request) {
        await wc.rejectRequest();
        return;
      }
      if (wc?.proposal) {
        await wc.rejectProposal();
      }
    },
    disconnectWc: async (topic: string) => {
      await wc?.disconnect(topic);
    },
    pairWc: async (uri: string) => {
      if (!wc) throw new Error('WalletConnect is not ready.');
      await wc.pair(uri);
    },
    receiveAsset,
    receiveAddress,
    solAddress: alt?.sol || '',
    btcAddress: alt?.btc || '',
    money: format,
    usdOf: (symbol: string) => {
      const usd = quoteFor(symbol, prices).usd;
      return usd != null && Number.isFinite(usd) ? usd : 0;
    },
    receiveQr,
    setReceiveAsset,
    scanQr,
    refreshing,
    refresh: async () => {
      beginRefresh();
      try {
        setBalTick((n) => n + 1);
        await Promise.allSettled([
          wallet.refreshBalance(),
          wallet.network === 'arxon' ? wallet.refreshNotes() : Promise.resolve(),
          refreshPrices(),
          ingestMainnet(),
        ]);
        if (!wallet.address || wallet.network !== 'arxon' || wallet.portfolio) return;
        const address = wallet.address as Address;
        void scanRecentFrom(wallet.rpcUrl || DEFAULT_RPC, address, 256)
          .then(async (hashes) => {
            if (!hashes.length) return;
            await mergeIncoming(wallet.rpcUrl || DEFAULT_RPC, hashes, address);
            setActivity(await loadActivity());
          })
          .catch(() => {
            /* The saved list is already on screen. */
          });
      } finally {
        endRefresh();
      }
    },
    refreshHome: async () => {
      beginRefresh();
      try {
        setBalTick((n) => n + 1);
        const jobs: Promise<unknown>[] = [
          wallet.refreshBalance(),
          wallet.network === 'arxon' ? wallet.refreshNotes() : Promise.resolve(),
          refreshPrices(),
        ];
        if (wallet.network === 'arxon') {
          jobs.push((async () => {
            const listedNow = await loadListedTokens();
            setListed(listedNow);
            setVaultTokens(await loadCachedVaultHoldings(listedNow, wallet.shieldedPk));
          })());
        }
        await Promise.allSettled(jobs);
      } finally {
        endRefresh();
      }
      void ingestMainnet();
      if (wallet.address && wallet.network === 'arxon' && !wallet.portfolio) {
        const address = wallet.address as Address;
        void scanRecentFrom(wallet.rpcUrl || DEFAULT_RPC, address, 256)
          .then(async (hashes) => {
            if (!hashes.length) return;
            await mergeIncoming(wallet.rpcUrl || DEFAULT_RPC, hashes, address);
            setActivity(await loadActivity());
          })
          .catch(() => {
            /* The saved list is already on screen. */
          });
      }
      if (wallet.network === 'arxon') {
        void loadListedTokens().then(async (listedNow) => {
          try {
            setVaultTokens(await loadVaultHoldings(wallet.rpcUrl, listedNow, wallet.shieldedPk));
          } catch {
            setVaultTokens(await loadCachedVaultHoldings(listedNow, wallet.shieldedPk));
          }
        });
      }
    },
    flight,
    notices,
    clearFlight: () => setFlight(null),
    renameAccount: (label: string) => {
      const name = label.trim().replace(/\s+/g, ' ').slice(0, 32);
      if (!name) return;
      const index = wallet.accountIndex;
      const rows = sessionStore.accounts();
      const next = rows.some((row) => row.index === index)
        ? rows.map((row) => (row.index === index ? { ...row, label: name } : row))
        : [...rows, { index, label: name }];
      sessionStore.setAccounts(next);
      setLabelRev((n) => n + 1);
    },
  }), [
    wallet,
    hide,
    wc,
    mode,
    words,
    activity,
    inspect,
    listed,
    arx,
    defaults,
    codes,
    tokens,
    testnetTokens,
    testnetAdded,
    vaultTokens,
    refreshVault,
    totalN,
    weighted,
    current,
    startId,
    ensureWords,
    send,
    tick,
    receiveAsset,
    receiveAddress,
    receiveQr,
    alt,
    altBal,
    prices,
    format,
    scanQr,
    quoteSwapFn,
    executeSwapFn,
    eth,
    refreshPrices,
    flight,
    notices,
    startFlight,
    followVault,
    trackFlight,
    labelRev,
    refreshing,
    ingestMainnet,
  ]);

  return <LiveFrameContext.Provider value={value}>{children}</LiveFrameContext.Provider>;
}

/** Keypad amounts can be stored as ".01". History rounds long decimals for display. */
function shownAmount(amount: string) {
  const text = amount.trim();
  const lead = text.startsWith('.') ? `0${text}` : text.startsWith('-.') ? `-0${text.slice(1)}` : text;
  const match = lead.match(/^([+-]?)(\d+(?:\.\d+)?)(.*)$/);
  if (!match) return lead;
  const n = Number(match[2]);
  if (!Number.isFinite(n)) return lead;
  const digits = n >= 1 ? 4 : n >= 0.0001 ? 6 : 8;
  const qty = n.toLocaleString('en-US', { maximumFractionDigits: digits });
  return `${match[1]}${qty}${match[3]}`;
}

// Vault notes belong to the wallet. Public rows need evidence of the selected address.
function belongsToWallet(row: ActivityItem, owner: string, alt: AltAddresses | null, index: number) {
  if (row.kind === 'shield' || row.kind === 'private' || row.kind === 'unshield' ||
      (row.kind === 'receive' && row.network === 'arxon' && row.to === '')) return Number.isSafeInteger(index) && row.vaultIndex === index;
  const address = row.network === 'bitcoin' ? alt?.btc : row.network === 'solana' ? alt?.sol : owner;
  if (!address) return false;
  const match = (v?: string) => row.network === 'bitcoin' || row.network === 'solana'
    ? v === address : v?.toLowerCase() === address.toLowerCase();
  if (row.kind === 'receive') return match(row.to);
  if (row.kind === 'onchain') return match(row.from) || match(row.to);
  return match(row.from);
}

function groupActivity(items: ActivityItem[]): LiveActivity[] {
  if (!items.length) return [];
  const now = Date.now();
  const groups = new Map<string, LiveActivity>();
  for (const item of [...items].sort((a,b) => b.at - a.at).slice(0, 80)) {
    const dayNumber = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;
    const ageDays = dayNumber(new Date(now)) - dayNumber(new Date(item.at));
    const age = Math.max(0, ageDays);
    const day = age === 0 ? 'Today' : age === 1 ? 'Yesterday' : new Date(item.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    const current = groups.get(day) ?? { day, age, items: [] };
    const model =
      item.kind === 'receive' && item.network === 'arxon' && item.to === '' ? 'private' :
      item.kind === 'shield' || item.kind === 'unshield' || item.kind === 'private'
        ? item.kind
        : item.kind === 'transfer'
          ? 'public'
          : 'onchain';
    const place = item.kind === 'receive' ? (model === 'private' ? 'vault' : 'home') : model === 'public' || model === 'onchain' ? 'home' : 'vault';
    const kind =
      item.kind === 'receive'
        ? 'received'
        : item.kind === 'swap'
          ? 'swap'
          : place === 'vault' && model !== 'private'
            ? 'vault'
            : model === 'private'
              ? 'private'
              : 'sent';
    const counterparty = item.kind === 'receive' ? (item.from || item.to) : item.to;
    const who = item.kind === 'shield' ? '' : briefAddr(counterparty || '');
    const when = new Date(item.at || Date.now()).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const where = place === 'home' ? 'Home' : 'Vault';
    const hash = item.hash || '';
    current.items.push({
      at: item.at,
      title: item.kind === 'receive' ? `Received ${item.token || ''}`.trim() : item.kind === 'swap' ? `Swap ${item.token || ''}`.trim() : item.kind === 'transfer' ? `Sent ${item.token || ''}`.trim() : model === 'shield' ? 'Shield in' : model === 'unshield' ? 'Unshield' : model === 'private' ? 'Private pay' : model === 'public' ? 'Sent' : 'On-chain',
      sub: `${where}${who ? ` · ${who}` : ''} · ${when}`,
      amount: item.amount
        ? `${item.kind === 'receive' ? '+' : item.kind === 'transfer' ? '-' : ''}${shownAmount(`${item.amount} ${item.token ?? ''}`)}`
        : 'Unavailable',
      fiat: item.network === 'ethereum' ? 'Ethereum' : item.network === 'bitcoin' ? 'Bitcoin' : item.network === 'solana' ? 'Solana' : 'Arxon Testnet',
      kind,
      tint: item.kind === 'receive' ? '#3ddc84' : undefined,
      token: item.token ?? 'ARX',
      to: item.kind === 'private' ? 'receipt' : 'tx',
      hash,
      model,
      place,
      party: item.to,
      fromAddr: item.from,
      network: item.network === 'ethereum' || item.network === 'bitcoin' || item.network === 'solana' ? item.network : 'arxon',
    });
    groups.set(day, current);
  }
  return [...groups.values()];
}

function receiptDetails(value: LiveInspect, saved?: LiveActivity['items'][number]): LiveInspect {
  const vault = value.vault || saved?.model === 'shield' || saved?.model === 'unshield';
  const privateReceipt = !!value.privateReceipt || vault || saved?.model === 'private';
  const hidden = privateReceipt && !vault;
  const amount = hidden ? 'Amount hidden' : value.amount;
  const title = saved?.model === 'unshield' ? 'Unshield' : saved?.model === 'shield' ? 'Shield' : value.title;
  const normalize = (rows: [string,string][]) => {
    const out: [string,string][] = [];
    if (saved?.at) out.push(['Date', new Date(saved.at).toLocaleString()]);
    if (vault && (saved?.model === 'shield' || saved?.model === 'unshield')) {
      const into = saved.model === 'shield';
      out.push(['From', into ? 'Public wallet' : 'Shielded wallet'], ['To', into ? 'Shielded wallet' : 'Public wallet']);
    }
    for (const [label, text] of rows) {
      if (privateReceipt && (label === 'From' || label === 'To')) continue;
      if (label === 'Amount') out.push([label, amount]);
      else if (label === 'Gas' && /relayer/i.test(text)) out.push(['Gas payer', 'Relayer']);
      else if (label === 'Privacy' && text !== 'Public') out.push(['Hidden fields', text]);
      else out.push([label,text]);
    }
    return out;
  };
  return { ...value, title, amount, vault, privateReceipt, rows: normalize(value.rows),
    fullRows: normalize(value.fullRows ?? value.rows),
    fullFrom: privateReceipt ? undefined : value.fullFrom,
    fullTo: privateReceipt ? undefined : value.fullTo };
}

function toLiveInspect(row: InspectedTx): LiveInspect {
  const vault = row.kind === 'shield' || row.kind === 'unshield';
  const title =
    row.kind === 'shield' ? 'Moved to Vault' : row.kind === 'unshield' ? 'Moved to Home' : row.kind === 'private' ? 'Sent privately' : 'Sent';
  const amount = row.valueArx && Number(row.valueArx) > 0 ? `${row.valueArx} tARX` : row.kind === 'private' ? 'Amount hidden' : 'Unavailable';
  const hidden = row.rows.filter((item) => item.state === 'hidden').map((item) => item.label);
  const status = row.status === 'success' ? 'Successful' : row.status === 'reverted' ? 'Failed' : 'Pending';
  const pick = (label: string) => row.rows.find((item) => item.label === label)?.value;
  const gas = pick('Gas');
  const anchor = pick('Anchor');
  const payout = pick('Payout');
  const toFull = payout && /^0x/i.test(payout) ? payout : row.to ?? undefined;
  const privacy = hidden.length ? hidden.join(', ') : row.kind === 'private' ? 'Amount, Receiver, Sender' : 'Public';
  const fromShort = isRelayerPayer(row.from) ? null : short(row.from);
  const rows: [string, string][] = [
    ['Block', row.blockNumber ? String(row.blockNumber) : 'Pending'],
    ['Network', 'Arxon Testnet'],
    ...(fromShort ? [['From', fromShort] as [string, string]] : []),
    ['To', toFull ? short(toFull) : '—'],
    ['Amount', amount],
    ['Privacy', privacy],
    ['Status', status],
    ...(gas ? [['Gas', fieldText(gas)] as [string, string]] : []),
    ...(anchor ? [['Anchor', fieldText(anchor)] as [string, string]] : []),
  ];
  const fullRows: [string, string][] = [
    ['Block', row.blockNumber ? String(row.blockNumber) : 'Pending'],
    ['Network', 'Arxon Testnet'],
    ['From', row.from],
    ['To', toFull ?? '—'],
    ['Amount', amount],
    ['Privacy', privacy],
    ['Status', status],
    ...(gas ? [['Gas', gas] as [string, string]] : []),
    ...(anchor ? [['Anchor', anchor] as [string, string]] : []),
    ['Hash', row.hash],
  ];
  return {
    hash: row.hash,
    title,
    amount,
    fiat: row.kind === 'private' ? 'Private' : 'Arxon Testnet',
    status,
    vault,
    rows,
    fullRows,
    fullTo: toFull,
    fullFrom: isRelayerPayer(row.from) ? undefined : row.from,
    privateReceipt: row.kind === 'private' || vault || hidden.length > 0,
  };
}

void hiddenCount;
void checkUnlockPassword;
