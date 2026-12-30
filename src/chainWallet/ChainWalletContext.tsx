import { chooseVaultKey, sameVaultKey, vaultRows } from './accountVault';
import { refreshQueue } from './refreshQueue';
import { labV2, labAddress } from './labV2';
import { stablePair, cachedPair, savePair, preview, remember, dropPreview, type Pair } from './portfolioSync';
import { pollVault } from './vaultPolling';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { formatEther, parseEther, type Address } from 'viem';

import { nativeBridge } from './nativeProver';
import { vaultSignal, syncDue } from './vaultSync';
import { type ActivityItem, pushActivity, saveClocks } from './activity';
import { SHIELD_GAS_LIMIT, shieldFeeLimit, assertKnownAnchor, DEFAULT_RPC, liveRpcUrl, PendingTxError, PRECOMPILE, publicClient, waitIncluded, walletClient } from './chain';
import {
  includeMs,
  logTxClocks,
  rememberIncludeMs,
  startClocks,
  stampInBlock,
  stampProved,
  stampSent,
  type TxClocks,
  type TxPhaseFn,
} from './clocks';
import {
  fetchEthereumBalances,
  sendEthereumNative,
  sendEthereumToken,
  type EthereumBalances,
} from './ethereum';
import { isWalletNetworkId, type EthereumToken, type WalletNetworkId } from './networks';
import { newExpiry, checkExpiry } from './proofWindow';
import { submitRelayed } from './relay';
import {
  TITLE_PRIVATE,
  TITLE_SHIELD,
  TITLE_UNSHIELD,
  creditedToTheirVaultCopy,
  creditedToWalletCopy,
  creditedToYourVaultCopy,
  notifyTx,
  walletReceivesCopy,
} from './txNotify';
import { debugWalletLog, storageLeakFlags } from './debugWalletIngest';
import { assertWalletSecret, newMnemonic, resolveAccount } from './keys';
import {
  autoLockDue,
  currentPassword,
  dropPlainSecretsIfEncrypted,
  migratePlainSecrets,
  persistShieldedSk,
  assertNewWalletStorage,
  persistWalletSecret,
  readShieldedSk,
  rememberPassword,
  sessionStore,
  unlockWithPassword,
} from './session';
import {
  commitOutputs,
  hydrateLeaves,
  loadLeaves,
  loadLiveNotes,
  loadNotes,
  mergeNotes,
  notesOnChain,
  pickNote,
  saveNotes,
  shieldedTotal,
  type StoredNote,
} from './notes';
import { scanIncomingNotes } from './scanNotes';
import { deriveShieldedSkHex } from './shieldedDerive';
import { parseWalletSecret } from './walletEnvelope';
import { asBits, type PrivacyFlags } from './privacy';
import { proveKeys, proveShield, proveTransfer, proveUnshield, prepareProver, warmProver, type NoteSecrets } from './prove';
import { storage } from './storage';
import { shieldCalldata, transferCalldata, unshieldCalldata } from './submit801';


const UNIT = BigInt(1_000_000_000);

type ChainWalletState = {
  ready: boolean;
  mnemonic: string | null;
  accountIndex: number;
  locked: boolean;
  address: Address | null;
  shieldedPk: string | null;
  receivingKey: string | null;
  rpcUrl: string;
  network: WalletNetworkId;
  setNetwork: (id: WalletNetworkId) => Promise<void>;
  balance: string | null;
  ethBalances: EthereumBalances;
  rpcError: string | null;
  notesError: string | null;
  notesStatus: string | null;
  keysError: string | null;
  notes: StoredNote[];
  portfolio?: { pair?: Pair; status: string };
  vaultHistory?: ActivityItem[];
  shieldedBalance: string;
  createWallet: () => Promise<string>;
  importWallet: (phrase: string) => Promise<void>;
  importPrivateKey: (key: string) => Promise<void>;
  setAccountIndex: (index: number) => Promise<void>;
  unlockSession: (password: string) => Promise<boolean>;
  lockSession: () => Promise<void>;
  logout: () => Promise<void>;
  setRpcUrl: (url: string) => Promise<string>;
  refreshBalance: (rpcOverride?: string) => Promise<void>;
  refreshNotes: () => Promise<void>;
  refreshKeys: () => Promise<void>;
  sendArx: (to: Address, amount: string) => Promise<`0x${string}`>;
  sendEthereum: (token: EthereumToken, to: Address, amount: string) => Promise<`0x${string}`>;
  sendShielded: (amount: string, flags: PrivacyFlags, onPhase?: TxPhaseFn, reviewedPrice?: bigint) => Promise<`0x${string}`>;
  sendPrivate: (
    recipientPk: string,
    amount: string,
    flags: PrivacyFlags,
    onPhase?: TxPhaseFn
  ) => Promise<`0x${string}`>;
  sendUnshield: (
    to: Address,
    amount: string,
    flags: PrivacyFlags,
    onPhase?: TxPhaseFn
  ) => Promise<`0x${string}`>;
};

const Ctx = createContext<ChainWalletState | null>(null);

function requireWei(amount: string): bigint {
  const wei = parseEther(amount);
    if (wei === BigInt(0) || wei % UNIT !== BigInt(0)) {
    throw new Error('Shielded amounts must be a whole number of 0.000000001 tARX');
  }
  return wei;
}

async function settleAfterSubmit(
  rpcUrl: string,
  hash: `0x${string}`,
  clocks: TxClocks,
  kind: string,
  amount: string,
  afterOk: () => Promise<void>,
  confirmedTitle: string,
  confirmedBody: string,
  onPhase?: TxPhaseFn,
) {
  try {
    const receipt = await waitIncluded(rpcUrl, hash);
    stampInBlock(clocks);
    const included = includeMs(clocks);
    if (included != null) rememberIncludeMs(included);
    logTxClocks(kind, hash, clocks, receipt.status);
    await saveClocks(hash, clocks).catch(() => undefined);
    if (onPhase && receipt.status !== 'success' && receipt.status !== 'reverted') {
      onPhase('Unknown', hash);
      return;
    }
    if (receipt.status !== 'success') {
      onPhase?.('Reverted', hash);
      notifyTx('Send failed', `${amount} tARX did not go through.`, `tx-fail-${hash}`);
      return;
    }
    try {
      onPhase?.('In block', hash);
      await afterOk();
    } catch {
      onPhase?.('Sync delayed', hash);
      notifyTx('Transaction confirmed', 'Vault sync incomplete. Reopen your wallet. Do not resend.', `tx-sync-${hash}`);
      return;
    }
    onPhase?.('Synced', hash);
    notifyTx(confirmedTitle, confirmedBody, `tx-ok-${hash}`);
  } catch (e) {
    if (onPhase || e instanceof PendingTxError) {
      onPhase?.('Unknown', hash);
      notifyTx('Still sending', `${amount} tARX is still going through.`, `tx-wait-${hash}`);
      return;
    }
    notifyTx('Send failed', e instanceof Error ? e.message : `${kind} failed`, `tx-fail-${hash}`);
  }
}

async function secretsToNotes(secrets: NoteSecrets[]) {
  return secrets.map((n) => ({
    cm: n.cm,
    cv: n.cv,
    rho: n.rho,
    amountWei: n.amount_wei,
    pk: n.pk_hex,
  }));
}

async function sendLegacy(
  rpcUrl: string,
  mnemonic: string,
  args: { to: Address; data?: `0x${string}`; value?: bigint; gas?: bigint; reviewedPrice?: bigint },
  addressIndex = 0,
  beforeSend?: () => unknown,
) {
  const client = walletClient(rpcUrl, mnemonic, addressIndex);
  const password = currentPassword();
  let gasPrice: bigint | undefined;
  if (rpcUrl.replace(/\/$/, '') === DEFAULT_RPC && args.value !== undefined) {
    const address = resolveAccount(mnemonic, addressIndex).address;
    const rpc = publicClient(rpcUrl);
    let required = args.value;
    if (args.gas === SHIELD_GAS_LIMIT) {
      gasPrice = await rpc.getGasPrice();
      if (args.reviewedPrice !== undefined && gasPrice > args.reviewedPrice)
        throw Error('Network fee increased. Review the updated fee before shielding.');
      required += shieldFeeLimit(gasPrice);
    }
    if (await rpc.getChainId() !== 7171 || args.value <= 0n ||
        (await rpc.getBalance({address, blockTag:'latest'})) < required)
      throw Error('Check your live Arxon balance and network before sending.');
    if (addressIndex !== sessionStore.accountIndex() || password !== currentPassword() ||
        (!password && sessionStore.hasPassword())) throw Error('Wallet changed. Unlock and retry.');
  }
  beforeSend?.();
  return client.sendTransaction({
    to: args.to,
    data: args.data,
    value: args.value,
    gas: args.gas,
    gasPrice,
    type: 'legacy' as const,
  } as unknown as Parameters<typeof client.sendTransaction>[0]);
}

export function ChainWalletProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [mnemonic, setMnemonic] = useState<string | null>(null);
  const [accountIndex, setAccountIndexState] = useState(0);
  const [locked, setLocked] = useState(false);
  const [rpcUrl, setRpc] = useState(DEFAULT_RPC);
  const [network, setNetworkState] = useState<WalletNetworkId>('ethereum');
  const [balance, setBalance] = useState<string | null>(null);
  const [ethBalances, setEthBalances] = useState<EthereumBalances>({ ETH: null, USDC: null, USDT: null });
  const [rpcError, setRpcError] = useState<string | null>(null);
  const [labKey, setLabKey] = useState<{pk:string; address:string} | null>(null);
  const [shieldedPk, setShieldedPk] = useState<string | null>(null);
  const [journalRows, setNotes] = useState<StoredNote[]>([]);
  const notes = useMemo(() => vaultRows(journalRows, locked ? null : shieldedPk), [journalRows, locked, shieldedPk]);
  const keyRun = useRef(0);
  const boundVault = useRef<{index:number; pk:string; sk:string} | null>(null);
  const binding = boundVault.current;
  const readBoundKey = useCallback(() => {
    if (!binding || binding !== boundVault.current || !currentPassword() || locked || autoLockDue() ||
        binding.pk !== shieldedPk || binding.index !== accountIndex ||
        sessionStore.accountIndex() !== accountIndex) throw Error('Vault changed. Unlock and retry.');
    return binding.sk;
  }, [binding, locked, shieldedPk, accountIndex]);
  const [notesError, setNotesError] = useState<string | null>(null);
  const [notesStatus, setNotesStatus] = useState<string | null>(null);
  const [keysError, setKeysError] = useState<string | null>(null);
  const rpcGen = useRef(0);
  const [history, setHistory] = useState<{ pk: string; address: string; items: ActivityItem[] } | null>(null);
  const historyGen = useRef(0);
  const retrySync = useRef(false);
  const pendingCms = useRef(new Set<string>());

  const address = useMemo(() => {
    if (!mnemonic) return null;
    try {
      return resolveAccount(mnemonic, accountIndex).address;
    } catch {
      return null;
    }
  }, [mnemonic, accountIndex]);

  useEffect(() => {
    setHistory(null);
    return () => { historyGen.current++; };
  }, [locked, address, shieldedPk, rpcUrl]);

  const shieldedBalance = useMemo(() => formatEther(shieldedTotal(notes)), [notes]);

  const [snapshot, setSnapshot] = useState<{ owner: string; pair: Pair } | null>(null);
  const [phase, setPhase] = useState('Syncing balances…');
  const owner = JSON.stringify(['account-vault-1', rpcUrl, address, shieldedPk]);
  const pair = !locked && snapshot?.owner === owner ? snapshot.pair : undefined;
  useEffect(() => {
    setSnapshot(null);
    setPhase('Syncing balances…');
    const pass = currentPassword();
    if (!pass || locked || !address || !shieldedPk || rpcUrl.replace(/\/$/, '') !== DEFAULT_RPC) return;
    let cancelled = false;
    void cachedPair(pass, owner).then(saved => {
      if (saved && !cancelled && currentPassword() === pass)
        setSnapshot(current => current?.owner === owner ? current : {owner, pair: saved});
    });
    void preview(pass, owner).then(items => {
      if (items.length && !cancelled && currentPassword() === pass)
        setHistory(existing => existing ?? { pk: shieldedPk, address, items });
    });
    return () => { cancelled = true; };
  }, [owner, locked, rpcUrl, address, shieldedPk]);

  const syncOwner = useRef<object | null>(null);
  const syncing = useMemo(() => ({current:false}), [owner, locked]);
  const lastVerified = useRef(0);
  const ticket = useMemo(() => ({}), [owner, locked]);
  useEffect(() => {
    syncOwner.current = ticket;
    return () => { syncOwner.current = null; };
  }, [ticket]);
  const refreshNotes = useMemo(() => refreshQueue(async () => {
    if (ticket !== syncOwner.current || locked || !shieldedPk || !address) return;
    try {
      setNotesError(null);
      setNotesStatus('Reading note tree from chain…');
      if (rpcUrl.replace(/\/$/, '') !== DEFAULT_RPC) await hydrateLeaves(rpcUrl, (msg) => setNotesStatus(msg));
      setNotesStatus(null);
    } catch (e) {
      setNotesStatus(null);
      setNotesError(e instanceof Error ? e.message : 'Could not read the note tree');
    }
    const leaves = await loadLeaves();
    const local = vaultRows(await loadNotes(), shieldedPk);
    if (ticket !== syncOwner.current) return;
    setNotes(notesOnChain(local, leaves));
    if (!shieldedPk || !address) return;
    if (rpcUrl.replace(/\/$/, '') === DEFAULT_RPC) {
      if (!currentPassword() || syncing.current) return;
      syncing.current = true;
      retrySync.current = false;
      const pass = currentPassword(), index = sessionStore.accountIndex();
      const generation = ++historyGen.current;
      const active = () => generation === historyGen.current && pass === currentPassword() && index === sessionStore.accountIndex();
      setPhase('Syncing balances…');
      try {
        const { checkDeposits } = await import('./checkDeposits');
        if (!active()) return;
        let publicAmountAtCheck = '';
        const result = await stablePair(async () => {
          const [signal, wei] = await Promise.all([vaultSignal(), publicClient(rpcUrl).getBalance({ address })]);
          if (!signal) throw Error('Vault state unavailable');
          publicAmountAtCheck = formatEther(wei);
          return JSON.stringify([signal, publicAmountAtCheck]);
        }, async () => {
          const evidence = await checkDeposits(address, shieldedPk, rpcUrl, readBoundKey);
          if (!active()) throw Error();
          const verified = notesOnChain(vaultRows(await loadNotes(), shieldedPk), await loadLeaves());
          return { evidence, publicAmount: publicAmountAtCheck, shieldedAmount: formatEther(shieldedTotal(verified)) };
        });
        if (!active()) return;
        const { evidence, publicAmount, shieldedAmount } = result;
        lastVerified.current++;
        setSnapshot({ owner, pair: { publicAmount, shieldedAmount } });
        if (pass) void savePair(pass, owner, {publicAmount, shieldedAmount}, active);
        setPhase('Syncing history…');
        const valid = active;
        // History may need older explorer pages. Release the balance sync immediately.
        if (valid()) {
          void Promise.all([import('./vaultHistory'), import('./publicHistory')]).then(async ([{ recoverHistory }, { publicHistory }]) => {
            if (!valid()) return;
            const publish = (batch: ActivityItem[]) => {
              if (!valid()) return;
              setHistory(previous => {
                const old = previous?.pk === shieldedPk && previous.address === address ? previous.items : [];
                const rows = new Map(old.map(item => [item.hash, item]));
                for (const item of batch) rows.set(item.hash, item);
                return { pk: shieldedPk, address, items: Array.from(rows.values()) };
              });
            };
            const [vault, direct] = await Promise.all([
              evidence ? recoverHistory(evidence, valid, publish).catch(() => ({items: [], incomplete: true}))
                : Promise.resolve({items: [], incomplete: false}),
              publicHistory(address, valid, publish),
            ]);
            if (!vault || !direct || !valid()) return;
            const result = { items: [...vault.items, ...direct.items].sort((a,b) => b.at - a.at),
              incomplete: vault.incomplete || direct.incomplete };
            setPhase(result.incomplete ? 'History incomplete' : '');
            if (!result.incomplete && pass) void remember(pass, owner, result.items, valid);
            if (result.incomplete) setNotesError('History incomplete. Refresh to retry.');
            setHistory(previous => {
              const rows = new Map<string, ActivityItem>();
              if (result.incomplete && previous?.pk === shieldedPk && previous.address === address)
                for (const item of previous.items) rows.set(item.hash, item);
              for (const item of result.items) rows.set(item.hash, item);
              return { pk: shieldedPk, address, items: Array.from(rows.values()) };
            });
          }).catch(() => {
            if (valid()) setPhase('History incomplete');
            if (valid()) setNotesError('History incomplete. Refresh to retry.');
          });
        }
      } catch {
        if (active()) setPhase('Balance sync delayed');
        retrySync.current = true;
        if (active()) setNotesError('Vault sync incomplete. Saved records retained. Refresh to retry.');
      } finally {
        syncing.current = false;
        const journal = vaultRows(await loadNotes(), shieldedPk);
        const tree = await loadLeaves();
        if (active()) setNotes(notesOnChain(journal, tree));
      }
      return;
    }
    void scanIncomingNotes(rpcUrl, shieldedPk, (msg) => setNotesStatus(msg))
      .then(async (added) => {
        setNotesStatus(null);
        if (added > 0) {
          const refreshed = notesOnChain(vaultRows(await loadNotes(), shieldedPk), await loadLeaves());
          if (ticket === syncOwner.current) setNotes(refreshed);
        }
      })
      .catch(() => {
        setNotesStatus(null);
      });
  }), [rpcUrl, shieldedPk, address, owner, ticket, locked, readBoundKey, syncing]);

  const syncConfirmed = useCallback(async () => {
    const pass = currentPassword();
    if (ticket !== syncOwner.current || !pass) throw Error('Session changed');
    const previous = lastVerified.current;
    await refreshNotes();
    if (ticket !== syncOwner.current || pass !== currentPassword() ||
        (rpcUrl.replace(/\/$/, '') === DEFAULT_RPC && (retrySync.current || previous === lastVerified.current)))
      throw Error('Balance sync incomplete');
  }, [refreshNotes, ticket, rpcUrl]);

  useEffect(() => {
    if (network === 'arxon' && pair && balance !== null && balance !== pair.publicAmount && !syncing.current)
      void refreshNotes().catch(() => {});
  }, [balance, network, refreshNotes]);

  const ensureKeys = useCallback(async () => {
    if (!mnemonic || locked || !currentPassword() || accountIndex !== sessionStore.accountIndex()) return;
    const run = ++keyRun.current;
    const pass = currentPassword();
    const active = () => run === keyRun.current && currentPassword() === pass &&
      accountIndex === sessionStore.accountIndex();
    try {
      const saved = await readShieldedSk();
      if (!active()) return;
      const sk = chooseVaultKey(accountIndex, sessionStore.accounts(), saved,
        index => deriveShieldedSkHex(mnemonic, index));
      const keys = await proveKeys(sk);
      if (!active()) return;
      if (!sameVaultKey(keys.sk_hex, sk)) throw Error('Vault verification failed.');
      const receiver = labV2 ? await labAddress(keys.sk_hex, keys.pk_hex) : null;
      if (!active()) return;
      // The indexed secret is reproducible. Never replace the legacy key or
      // rewrite the encrypted recovery envelope during an account change.
      if (!boundVault.current || boundVault.current.pk !== keys.pk_hex || boundVault.current.index !== accountIndex)
        boundVault.current = {index:accountIndex, pk:keys.pk_hex, sk};
      setLabKey(receiver ? {pk:keys.pk_hex,address:receiver} : null);
      setShieldedPk(keys.pk_hex);
      setKeysError(null);
    } catch (e) {
      if (!active()) return;
      boundVault.current = null;
      setLabKey(null);
      setShieldedPk(null);
      setKeysError(e instanceof Error ? e.message : 'Cannot verify the saved Vault.');
    }
  }, [mnemonic, accountIndex, locked]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [saved, storedRpc, storedNetwork] = await Promise.all([
        storage.getMnemonic(),
        storage.getRpc(),
        storage.getNetwork(),
      ]);
      if (cancelled) return;
      await dropPlainSecretsIfEncrypted();
      const plain = sessionStore.getBox() ? null : saved;
      setAccountIndexState(sessionStore.accountIndex());
      const needsLock = sessionStore.hasPassword() && (!!plain || !!sessionStore.getBox());
      setLocked(needsLock);
      if (plain && !needsLock) setMnemonic(plain);
      // #region agent log
      debugWalletLog('B', 'ChainWalletContext.tsx:boot', 'wallet boot storage', {
        needsLock,
        loadedPlainIntoMemory: !!(plain && !needsLock),
        mnemonicInMemoryAfterBoot: !!(plain && !needsLock),
        ...storageLeakFlags(),
      });
      // #endregion
      if (isWalletNetworkId(storedNetwork)) setNetworkState(storedNetwork);
      let rpc = liveRpcUrl(storedRpc);
      if (rpc !== storedRpc) await storage.setRpc(rpc);
      if (rpc) setRpc(rpc);
      const loadedNotes = await loadNotes();
      const pass = currentPassword();
      if (pass && loadedNotes.length) {
        await saveNotes(loadedNotes);
        await dropPlainSecretsIfEncrypted();
      }
      setNotes(loadedNotes);
      // #region agent log
      debugWalletLog('C', 'ChainWalletContext.tsx:boot', 'notes at rest after boot load', {
        ...storageLeakFlags(),
        loadedNoteCount: loadedNotes.length,
        hadSessionPassword: !!pass,
      }, 'post-fix');
      // #endregion
      setReady(true);
      // #region agent log
      debugWalletLog('H', 'ChainWalletContext.tsx:boot', 'fresh apk boot complete', {
        needsLock,
        ready: true,
        ...storageLeakFlags(),
      }, 'fresh-apk');
      // #endregion
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const hasSession = !!currentPassword();
  useEffect(() => {
    if (ready && mnemonic && !locked && hasSession) void ensureKeys();
    return () => { keyRun.current++; };
  }, [ready, mnemonic, locked, ensureKeys, hasSession]);

  useEffect(() => {
    if (!ready || !mnemonic) return;
    // Native setup runs off the UI thread and shares one promise with explicit payments.
    if (nativeBridge()) {
      void warmProver();
      return;
    }
    const warm = () => {
      void warmProver();
    };
    let idle = 0;
    const t = window.setTimeout(() => {
      const ric = window.requestIdleCallback;
      if (typeof ric === 'function') {
        idle = ric(warm, { timeout: 8000 });
      } else {
        warm();
      }
    }, 4000);
    return () => {
      window.clearTimeout(t);
      if (idle && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idle);
      }
    };
  }, [ready, mnemonic]);

  useEffect(() => {
    if (!ready || !mnemonic || !shieldedPk) return;
    let cancelled = false, running = false;
    let previous: string | null = null, last = 0;
    let probeFailed = false;
    const standard = rpcUrl.replace(/\/$/, '') === DEFAULT_RPC;
    const refresh = async (force: boolean) => {
      if (cancelled || running || syncing.current || document.hidden) return;
      running = true;
      try {
        // Start the first scan immediately. Never mark a failed or incomplete scan as current.
        const probe = standard ? vaultSignal().then(value => {
          probeFailed = !value;
          return value;
        }) : Promise.resolve(null);
        if (!force) {
          const next = await probe;
          if (cancelled || document.hidden || syncing.current) return;
          if (next && !retrySync.current && !syncDue(previous, next, last, Date.now())) return;
          if (!next && last && Date.now() - last < 120000 && !retrySync.current) return;
        }
        await refreshNotes();
        previous = retrySync.current ? null : await probe;
        last = Date.now();
      } catch {
        previous = null;
        if (!cancelled) setNotesError('Vault refresh incomplete.');
      } finally {
        running = false;
      }
    };
    if (!standard) {
      void refresh(true);
      return () => { cancelled = true; };
    }
    const stop = pollVault(refresh, () => probeFailed || retrySync.current);
    return () => {
      cancelled = true;
      stop();
    };
  }, [ready, mnemonic, shieldedPk, refreshNotes, rpcUrl]);

  const refreshBalance = useCallback(async (rpcOverride?: string) => {
    if (!address) {
      setBalance(null);
      setEthBalances({ ETH: null, USDC: null, USDT: null });
      return;
    }
    const gen = ++rpcGen.current;
    const url = (rpcOverride ?? rpcUrl).trim() || DEFAULT_RPC;

    const ethTask = fetchEthereumBalances(address)
      .then((r) => ({ ok: true as const, r }))
      .catch((e: unknown) => ({ ok: false as const, e }));
    const arxTask = publicClient(url)
      .getBalance({ address })
      .then((wei) => ({ ok: true as const, wei }))
      .catch((e: unknown) => ({ ok: false as const, e }));

    const [ethRes, arxRes] = await Promise.all([ethTask, arxTask]);
    if (gen !== rpcGen.current) return;

    if (ethRes.ok) {
      setEthBalances(ethRes.r.balances);
      if (network === 'ethereum') {
        setBalance(ethRes.r.balances.ETH);
        setRpcError(ethRes.r.error);
      }
    } else {
      setEthBalances({ ETH: null, USDC: null, USDT: null });
      if (network === 'ethereum') {
        setBalance(null);
        setRpcError(ethRes.e instanceof Error ? ethRes.e.message : 'Ethereum RPC unreachable');
      }
    }

    if (arxRes.ok) {
      if (network === 'arxon') {
        setBalance(formatEther(arxRes.wei));
        setRpcError(null);
      }
    } else if (network === 'arxon') {
      setBalance(null);
      setRpcError(arxRes.e instanceof Error ? arxRes.e.message : 'Arxon Testnet RPC unreachable');
    }
  }, [address, rpcUrl, network]);

  useEffect(() => {
    void refreshBalance();
  }, [refreshBalance]);

  const createWallet = useCallback(async () => {
    const phrase = newMnemonic();
    if (labV2) assertNewWalletStorage(phrase);
    else await persistWalletSecret(phrase);
    setMnemonic(phrase);
    setLocked(false);
    return phrase;
  }, []);

  const importWallet = useCallback(async (phrase: string) => {
    const opened = parseWalletSecret(phrase);
    assertWalletSecret(opened.mnemonic, 'phrase');
    resolveAccount(opened.mnemonic, 0);
    const pending = labV2 && !currentPassword();
    if (pending) {
      assertNewWalletStorage(opened.mnemonic);
      if (opened.sk || opened.notes?.length) throw Error('Use the recovery phrase for initial setup.');
    }
    const existing = await loadNotes();
    if (existing.length && opened.notes?.length &&
        opened.notes.some(n => !existing.some(e => e.pk.toLowerCase() === n.pk.toLowerCase()))) {
      throw Error('Use a separate wallet for a different shielded key.');
    }
    const currentSk = await readShieldedSk();
    const restoredAccounts = opened.accounts ?? sessionStore.accounts();
    const candidate = opened.sk || deriveShieldedSkHex(opened.mnemonic, 0);
    if (opened.sk) chooseVaultKey(0, restoredAccounts, opened.sk,
      index => deriveShieldedSkHex(opened.mnemonic, index));
    if (currentSk && !sameVaultKey(currentSk, candidate)) {
      throw Error('Backup key differs from this vault. Use a separate installation.');
    }
    if (opened.notes?.length) {
      mergeNotes(existing, opened.notes);
      const remaining = new Set(opened.notes.map(note => note.pk.toLowerCase()));
      for (const row of restoredAccounts) {
        const keys = await proveKeys(deriveShieldedSkHex(opened.mnemonic, row.index));
        remaining.delete(keys.pk_hex.toLowerCase());
        if (!remaining.size) break;
      }
      if (remaining.size) throw Error('Backup key mismatch.');
    }
    if (opened.sk && !currentSk) await persistShieldedSk(opened.sk);
    if (opened.notes?.length) {
      await saveNotes(opened.notes);
      setNotes(await loadNotes());
    }
    if (opened.accounts && !existing.length && !currentSk && !sessionStore.hasPassword()) {
      sessionStore.setAccounts(opened.accounts);
      sessionStore.setAccountIndex(0);
      setAccountIndexState(0);
    }
    if (!pending) await persistWalletSecret(opened.mnemonic);
    sessionStore.markImported();
    setMnemonic(opened.mnemonic);
    setLocked(false);
    // #region agent log
    debugWalletLog('H', 'ChainWalletContext.tsx:importWallet', 'seed import vault restore', {
      localNotes: (await loadNotes()).length,
      hadSavedSk: !!(await readShieldedSk()),
      restoredNotes: opened.notes?.length ?? 0,
      restoredSk: !!opened.sk,
      ...storageLeakFlags(),
    }, 'post-fix');
    // #endregion
  }, []);

  const importPrivateKey = useCallback(async (key: string) => {
    assertWalletSecret(key, 'key');
    resolveAccount(key, 0);
    if (labV2 && !currentPassword()) assertNewWalletStorage(key.trim());
    else await persistWalletSecret(key.trim());
    sessionStore.markImported();
    setMnemonic(key.trim());
    setLocked(false);
  }, []);

  const setAccountIndex = useCallback(async (index: number) => {
    if (index === accountIndex) return;
    if (!sessionStore.accounts().some(row => row.index === index)) throw Error('Unknown account.');
    keyRun.current++;
    boundVault.current = null;
    syncOwner.current = null;
    setLabKey(null);
    setShieldedPk(null);
    setHistory(null);
    setSnapshot(null);
    setNotes([]);
    setKeysError(null);
    setNotesStatus(null);
    setNotesError(null);
    rpcGen.current++;
    historyGen.current++;
    setBalance(null);
    setEthBalances({ ETH:null, USDC:null, USDT:null });
    sessionStore.setAccountIndex(index);
    setAccountIndexState(index);
  }, [accountIndex]);

  const sessionEpoch = useRef(0);
  const unlockSession = useCallback(async (password: string) => {
    const epoch = sessionEpoch.current;
    const stale = () => {
      if (epoch === sessionEpoch.current) return false;
      if (currentPassword() === password) rememberPassword(null);
      return true;
    };
    const secret = await unlockWithPassword(password);
    if (stale()) return false;
    if (!secret) return false;
    // Start public proving-key setup during restoration, only after password validation.
    if (nativeBridge()) void warmProver();
    try {
      // Do not rewrite an existing encrypted envelope on every unlock.
      // A migration is needed only when legacy records remain.
      if (!sessionStore.getBox() || (await Promise.all([
        storage.getMnemonic(), storage.getShieldedSk(), storage.getNotes(),
      ])).some(Boolean)) {
        await migratePlainSecrets(password, secret);
      }
      const restored = await loadNotes();
      if (stale()) return false;
      setNotes(restored);
    } catch (error) {
      if (currentPassword() === password) rememberPassword(null);
      throw error;
    }
    setMnemonic(secret);
    setLocked(false);
    return true;
  }, []);

  const lockSession = useCallback(async () => {
    // #region agent log
    debugWalletLog('A', 'ChainWalletContext.tsx:lockSession', 'lockSession invoked', {
      hasPassword: sessionStore.hasPassword(),
    }, 'post-fix');
    // #endregion
    if (sessionStore.hasPassword()) {
      keyRun.current++;
      boundVault.current = null;
      setShieldedPk(null);
      setLabKey(null);
      sessionEpoch.current++;
      historyGen.current++;
      syncOwner.current = null;
      rememberPassword(null);
      setMnemonic(null);
      setNotes([]);
      setLocked(true);
      try {
        await dropPlainSecretsIfEncrypted();
      } catch {
        console.warn('Wallet locked. Local cleanup incomplete.');
      }
    }
  }, []);

  const logout = useCallback(async () => {
    keyRun.current++;
    boundVault.current = null;
    sessionEpoch.current++;
    historyGen.current++;
    dropPreview();
    await storage.clearMnemonic();
    await storage.clearShieldedSk();
    await storage.clearActivity();
    await storage.clearNotes();
    sessionStore.clearNotesBox();
    await storage.clearLeaves();
    await storage.clearLeafScanAt();
    setMnemonic(null);
    setBalance(null);
    setEthBalances({ ETH: null, USDC: null, USDT: null });
    setShieldedPk(null);
    setNotes([]);
    setNotesError(null);
    setNotesStatus(null);
    sessionStore.clearPass();
    sessionStore.clearBox();
    sessionStore.clearSkBox();
    sessionStore.setPhraseVerified(false);
    sessionStore.setSetupPath(null);
    sessionStore.clearImported();
    setLocked(false);
  }, []);

  const setRpcUrl = useCallback(async (url: string) => {
    const next = liveRpcUrl(url);
    await storage.setRpc(next);
    setRpc(next);
    return next;
  }, []);

  const setNetwork = useCallback(async (id: WalletNetworkId) => {
    await storage.setNetwork(id);
    setNetworkState(id);
  }, []);

  const sendShielded = useCallback(
    async (amount: string, flags: PrivacyFlags, onPhase?: TxPhaseFn, reviewedPrice?: bigint) => {
      if (!mnemonic) throw new Error('No wallet');
      if (labV2 && (rpcUrl.replace(/\/$/, '') !== DEFAULT_RPC || await publicClient(rpcUrl).getChainId() !== 7171))
        throw Error('V2 labs require Arxon Testnet.');
      const clocks = startClocks();
      onPhase?.('Processing');
      const wei = requireWei(amount);
      const warmAt = Date.now();
      await prepareProver();
      clocks.warmWaitMs = Date.now() - warmAt;
      const savedKey = readBoundKey();
      if (!savedKey || !shieldedPk) throw Error('Unlock the vault and wait for the key before shielding.');
      const expiry = await newExpiry(rpcUrl);
      onPhase?.('Proving');
      clocks.proofStartAt = Date.now();
      const proof = await proveShield({
        amountWei: wei,
        maskBits: asBits(flags),
        expiryBlock: expiry,
        onMetrics: (m) => { clocks.worker = m; },
        skHex: savedKey,
      });
      stampProved(clocks);
      logTxClocks('vault', '', clocks, 'proved');
      onPhase?.('Proved');
      if (proof.pk_hex.toLowerCase() !== shieldedPk.toLowerCase() || readBoundKey() !== savedKey) {
        throw Error('Vault changed. No deposit submitted.');
      }
      await checkExpiry(rpcUrl, proof.expiry_block);
      readBoundKey();
      const hash = await sendLegacy(rpcUrl, mnemonic, {
        to: PRECOMPILE.submit,
        data: shieldCalldata(proof),
        value: wei,
        gas: SHIELD_GAS_LIMIT, reviewedPrice,
      }, accountIndex, readBoundKey);
      stampSent(clocks);
      onPhase?.('Submitted', hash);
      await pushActivity({
        hash,
        kind: 'shield',
        vaultIndex: accountIndex,
        to: PRECOMPILE.submit,
        amount,
        maskBits: asBits(flags),
        at: clocks.tapAt,
        token: 'tARX',
        network: 'arxon',
        clocks: { ...clocks },
      }).catch(() => setNotesError('Submitted. History update delayed. Do not resend.'));
      notifyTx('Transaction submitted', 'Waiting for confirmation.', `tx-sent-${hash}`);
      void settleAfterSubmit(rpcUrl, hash, clocks, 'shield', amount, async () => {
        await commitOutputs(
          [
            {
              cm: proof.note.cm,
              cv: proof.note.cv,
              rho: proof.note.rho,
              amountWei: proof.note.amount_wei,
              pk: proof.note.pk_hex,
            },
          ],
          proof.pk_hex
        );
        await syncConfirmed();
      }, TITLE_SHIELD, creditedToYourVaultCopy(amount), onPhase);
      return hash;
    },
    [mnemonic, rpcUrl, readBoundKey, syncConfirmed, accountIndex, shieldedPk]
  );

  const sendPrivate = useCallback(
    async (recipientPk: string, amount: string, flags: PrivacyFlags, onPhase?: TxPhaseFn) => {
      if (!mnemonic) throw new Error('No wallet');
      if (labV2 && (rpcUrl.replace(/\/$/, '') !== DEFAULT_RPC || await publicClient(rpcUrl).getChainId() !== 7171))
        throw Error('V2 labs require Arxon Testnet.');
      const clocks = startClocks();
      onPhase?.('Processing');
      const warmAt = Date.now();
      await prepareProver();
      clocks.warmWaitMs = Date.now() - warmAt;
      const live = await loadLiveNotes(rpcUrl);
      const wei = requireWei(amount);
      const sk = readBoundKey();
      if (!sk) throw new Error('No shielded key. Shield once first.');
      const note = pickNote(
        vaultRows(live.notes, shieldedPk).filter((row) => !pendingCms.current.has(row.cm.toLowerCase())),
        wei,
      );
      const expiry = await newExpiry(rpcUrl);
      onPhase?.('Proving');
      clocks.proofStartAt = Date.now();
      const proof = await proveTransfer({
        amountWei: wei,
        maskBits: asBits(flags),
        expiryBlock: expiry,
        onMetrics: (m) => { clocks.worker = m; },
        skHex: sk,
        recipientPk,
        note: { amountWei: note.amountWei, rho: note.rho, leafIndex: note.leafIndex },
        leaves: live.leaves,
      });
      stampProved(clocks);
      logTxClocks('vault', '', clocks, 'proved');
      onPhase?.('Proved');
      await assertKnownAnchor(rpcUrl, proof.anchor);
      const data = transferCalldata(proof);
      const hash = await submitRelayed(rpcUrl, data, async () => {
        if (rpcUrl.replace(/\/$/, '') === DEFAULT_RPC) {
          const { assertUnspent } = await import('./checkDeposits');
          await assertUnspent(sk, note.cm);
        }
        await checkExpiry(rpcUrl, proof.expiry_block);
        if (readBoundKey() !== sk || accountIndex !== sessionStore.accountIndex())
          throw Error('Vault changed. Unlock and retry.');
      });
      stampSent(clocks);
      onPhase?.('Submitted', hash);
      await pushActivity({
        hash,
        kind: 'private',
        vaultIndex: accountIndex,
        to: recipientPk,
        amount,
        maskBits: asBits(flags),
        at: clocks.tapAt,
        token: 'tARX',
        network: 'arxon',
        clocks: { ...clocks },
      }).catch(() => setNotesError('Submitted. History update delayed. Do not resend.'));
      pendingCms.current.add(note.cm.toLowerCase());
      notifyTx('Transaction submitted', 'Waiting for confirmation.', `tx-sent-${hash}`);
      void settleAfterSubmit(rpcUrl, hash, clocks, 'private pay', amount, async () => {
        pendingCms.current.delete(note.cm.toLowerCase());
        await commitOutputs(await secretsToNotes(proof.notes), shieldedPk, note.cm);
        await syncConfirmed();
      }, TITLE_PRIVATE, creditedToTheirVaultCopy(amount, recipientPk), onPhase).finally(() => {
        pendingCms.current.delete(note.cm.toLowerCase());
      });
      return hash;
    },
    [mnemonic, rpcUrl, readBoundKey, syncConfirmed, shieldedPk, accountIndex]
  );

  const sendUnshield = useCallback(
    async (to: Address, amount: string, flags: PrivacyFlags, onPhase?: TxPhaseFn) => {
      if (!mnemonic) throw new Error('No wallet');
      if (labV2 && (rpcUrl.replace(/\/$/, '') !== DEFAULT_RPC || await publicClient(rpcUrl).getChainId() !== 7171))
        throw Error('V2 labs require Arxon Testnet.');
      const clocks = startClocks();
      onPhase?.('Processing');
      const warmAt = Date.now();
      await prepareProver();
      clocks.warmWaitMs = Date.now() - warmAt;
      const live = await loadLiveNotes(rpcUrl);
      const wei = requireWei(amount);
      const sk = readBoundKey();
      if (!sk) throw new Error('No shielded key. Shield once first.');
      const note = pickNote(
        vaultRows(live.notes, shieldedPk).filter((row) => !pendingCms.current.has(row.cm.toLowerCase())),
        wei,
      );
      const expiry = await newExpiry(rpcUrl);
      onPhase?.('Proving');
      clocks.proofStartAt = Date.now();
      const proof = await proveUnshield({
        amountWei: wei,
        maskBits: asBits(flags),
        expiryBlock: expiry,
        onMetrics: (m) => { clocks.worker = m; },
        skHex: sk,
        recipient: to,
        note: { amountWei: note.amountWei, rho: note.rho, leafIndex: note.leafIndex },
        leaves: live.leaves,
      });
      stampProved(clocks);
      logTxClocks('vault', '', clocks, 'proved');
      onPhase?.('Proved');
      await assertKnownAnchor(rpcUrl, proof.anchor);
      const data = unshieldCalldata(proof, to);
      const hash = await submitRelayed(rpcUrl, data, async () => {
        if (rpcUrl.replace(/\/$/, '') === DEFAULT_RPC) {
          const { assertUnspent } = await import('./checkDeposits');
          await assertUnspent(sk, note.cm);
        }
        await checkExpiry(rpcUrl, proof.expiry_block);
        if (readBoundKey() !== sk || accountIndex !== sessionStore.accountIndex())
          throw Error('Vault changed. Unlock and retry.');
      });
      stampSent(clocks);
      onPhase?.('Submitted', hash);
      await pushActivity({
        hash,
        kind: 'unshield',
        vaultIndex: accountIndex,
        to,
        amount,
        maskBits: asBits(flags),
        at: clocks.tapAt,
        token: 'tARX',
        network: 'arxon',
        clocks: { ...clocks },
      }).catch(() => setNotesError('Submitted. History update delayed. Do not resend.'));
      pendingCms.current.add(note.cm.toLowerCase());
      notifyTx('Transaction submitted', 'Waiting for confirmation.', `tx-sent-${hash}`);
      void settleAfterSubmit(rpcUrl, hash, clocks, 'unshield', amount, async () => {
        pendingCms.current.delete(note.cm.toLowerCase());
        await commitOutputs(await secretsToNotes(proof.notes), shieldedPk, note.cm);
        void refreshBalance().catch(() => setNotesError('Unshield confirmed. Refresh your public balance.'));
        await syncConfirmed();
      }, TITLE_UNSHIELD, creditedToWalletCopy(amount, to), onPhase).finally(() => {
        pendingCms.current.delete(note.cm.toLowerCase());
      });
      return hash;
    },
    [mnemonic, rpcUrl, readBoundKey, syncConfirmed, refreshBalance, shieldedPk, accountIndex]
  );

  const sendArx = useCallback(
    async (to: Address, amount: string) => {
      if (!mnemonic) throw new Error('No wallet');
      const clocks = startClocks();
      const hash = await sendLegacy(rpcUrl, mnemonic, { to, value: parseEther(amount) }, accountIndex);
      stampSent(clocks);
      await pushActivity({
        hash,
        kind: 'transfer',
        from: resolveAccount(mnemonic, accountIndex).address,
        to,
        amount,
        maskBits: 0,
        at: clocks.tapAt,
        token: 'tARX',
        network: 'arxon',
        clocks: { ...clocks },
      });
      notifyTx('Sent', walletReceivesCopy(amount, to), `tx-sent-${hash}`);
      void settleAfterSubmit(rpcUrl, hash, clocks, 'send', amount, async () => {
        await refreshBalance();
      }, 'Sent', creditedToWalletCopy(amount, to));
      return hash;
    },
    [mnemonic, rpcUrl, accountIndex, refreshBalance]
  );

  const sendEthereum = useCallback(
    async (token: EthereumToken, to: Address, amount: string) => {
      if (!mnemonic) throw new Error('No wallet');
      const hash =
        token === 'ETH'
          ? await sendEthereumNative(mnemonic, to, amount, undefined, accountIndex)
          : await sendEthereumToken(mnemonic, token, to, amount, undefined, accountIndex);
      await pushActivity({
        hash,
        kind: 'transfer',
        from: resolveAccount(mnemonic, accountIndex).address,
        to,
        amount,
        maskBits: 0,
        at: Date.now(),
        token,
        network: 'ethereum',
      });
      return hash;
    },
    [mnemonic, accountIndex]
  );

  const value: ChainWalletState = {
    ready,
    mnemonic,
    accountIndex,
    locked,
    address,
    shieldedPk,
    receivingKey: labV2 ? (!locked && labKey && labKey.pk === shieldedPk ? labKey.address : null) : shieldedPk,
    rpcUrl,
    network,
    setNetwork,
    balance,
    ethBalances,
    rpcError,
    notesError,
    notesStatus,
    keysError,
    notes,
    portfolio: rpcUrl.replace(/\/$/, '') === DEFAULT_RPC && shieldedPk ? { pair, status: phase } : undefined,
    vaultHistory: !locked && history && history.pk === shieldedPk && history.address === address &&
      rpcUrl.replace(/\/$/, '') === DEFAULT_RPC ? history.items : undefined,
    shieldedBalance,
    createWallet,
    importWallet,
    importPrivateKey,
    setAccountIndex,
    unlockSession,
    lockSession,
    logout,
    setRpcUrl,
    refreshBalance,
    refreshNotes,
    refreshKeys: ensureKeys,
    sendArx,
    sendEthereum,
    sendShielded,
    sendPrivate,
    sendUnshield,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useChainWallet() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useChainWallet outside ChainWalletProvider');
  return ctx;
}
