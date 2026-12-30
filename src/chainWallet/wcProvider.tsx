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
import { useLocation, useNavigate } from 'react-router-dom';

import { useChainWallet } from './ChainWalletContext';
import { storage } from './storage';
import { sessionStore } from './session';
import {
  approveNamespaces,
  disconnectAll,
  disconnectTopic,
  executeWcRequest,
  getSdkError,
  getWalletKit,
  initWalletKit,
  pairWalletLink,
  listSessions,
  rpcFail,
  rpcResult,
  rpcUserReject,
  wcReady,
  type WcProposal,
  type WcRequest,
  type WcSessionRow,
} from './wc';

type WcState = {
  projectId: string;
  ready: boolean;
  error: string | null;
  sessions: WcSessionRow[];
  proposal: WcProposal | null;
  request: WcRequest | null;
  busy: boolean;
  setProjectId: (id: string) => Promise<void>;
  pair: (uri: string) => Promise<void>;
  approveProposal: () => Promise<void>;
  rejectProposal: () => Promise<void>;
  approveRequest: () => Promise<void>;
  rejectRequest: () => Promise<void>;
  disconnect: (topic: string) => Promise<void>;
};

const Ctx = createContext<WcState | null>(null);

function obsoletePortal(url: string, accounts: string[], active: string) {
  try {
    if (new URL(url).origin !== 'https://app.arxonchain.org') return false;
  } catch { return false; }
  return !accounts.some(value => value.toLowerCase() === 'eip155:7171:' + active.toLowerCase());
}

export function WcProvider({ children, enabled }: { children: ReactNode; enabled: boolean }) {
  const { address, mnemonic, rpcUrl, accountIndex, locked, ready: walletReady } = useChainWallet();
  const defaultProject = import.meta.env.VITE_WC_PROJECT_ID || 'ad97f37c7b1d18d86464a0f3d65c5db2';
  const [projectId, setProjectIdState] = useState<string>(defaultProject);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessions, setSessions] = useState<WcSessionRow[]>([]);
  const [proposal, setProposal] = useState<WcProposal | null>(null);
  const [request, setRequest] = useState<WcRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const deps = useRef({ address, mnemonic, rpcUrl, accountIndex });
  deps.current = { address: locked ? null : address, mnemonic: locked ? null : mnemonic, rpcUrl, accountIndex };

  const refreshSessions = useCallback(() => {
    setSessions(listSessions());
  }, []);

  const previousIndex = useRef(sessionStore.accountIndex());
  const dropping = useRef(new Set<string>());
  useEffect(() => {
    if (!walletReady || locked || !address || accountIndex !== sessionStore.accountIndex()) return;
    if (previousIndex.current !== accountIndex) {
      previousIndex.current = accountIndex;
      const native = window as Window & { ArxonInAppBrowser?: { accountChanged?: () => void } };
      native.ArxonInAppBrowser?.accountChanged?.();
      if (proposal && wcReady()) {
        void getWalletKit().rejectSession({
          id: proposal.id, reason: getSdkError('USER_REJECTED'),
        }).catch(() => {});
      }
      if (request && wcReady()) {
        void getWalletKit().respondSessionRequest({
          topic: request.topic, response: rpcUserReject(request.id),
        }).catch(() => {});
      }
      setProposal(null);
      setRequest(null);
    }
    if (!ready || !wcReady()) return;
    const retire = () => {
      for (const item of Object.values(getWalletKit().getActiveSessions())) {
        const accounts = Object.values(item.namespaces).flatMap(ns => ns.accounts);
        if (!obsoletePortal(item.peer.metadata.url, accounts, address) || dropping.current.has(item.topic)) continue;
        dropping.current.add(item.topic);
        void disconnectTopic(item.topic).then(refreshSessions).catch(() => {
          setError('Portal disconnect pending. Check your connection.');
        }).finally(() => dropping.current.delete(item.topic));
      }
    };
    retire();
    window.addEventListener('online', retire);
    return () => window.removeEventListener('online', retire);
  }, [walletReady, locked, address, accountIndex, ready, sessions, refreshSessions, proposal, request]);

  const boundId = useRef('');
  const onProposal = useCallback((next: WcProposal) => {
    setProposal(next);
  }, []);
  const onRequest = useCallback((next: WcRequest) => {
    setRequest(next);
  }, []);
  const onDelete = useCallback(() => {
    refreshSessions();
  }, [refreshSessions]);

  const starting = useRef<{ id: string; promise: ReturnType<typeof initWalletKit> } | null>(null);
  const bindKit = useCallback(
    async (id: string) => {
      if (typeof window === 'undefined') return;
      const trimmed = id.trim();
      if (!trimmed) {
        setReady(false);
        return;
      }
      const task = starting.current?.id === trimmed ? starting.current :
        { id: trimmed, promise: initWalletKit(trimmed) };
      starting.current = task;
      const kit = await task.promise.finally(() => {
        if (starting.current === task) starting.current = null;
      });
      if (boundId.current !== trimmed) {
        kit.on('session_proposal', onProposal);
        kit.on('session_request', onRequest);
        kit.on('session_delete', onDelete);
        boundId.current = trimmed;
      }
      setReady(true);
      setError(null);
      refreshSessions();
    },
    [onProposal, onRequest, onDelete, refreshSessions]
  );

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    (async () => {
      const saved =
        (await storage.getWcProjectId())?.trim() ||
        defaultProject;
      if (cancelled) return;
      setProjectIdState(saved);
      if (!saved) return;
      try {
        await bindKit(saved);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [bindKit, enabled]);

  useEffect(() => {
    // An empty in-memory address also occurs during startup and auto-lock.
    // Only purge pairings after the underlying wallet has actually been removed.
    if (walletReady && ready && !locked && !address && !mnemonic &&
        !sessionStore.hasPassword() && !sessionStore.getBox() && wcReady()) {
      void disconnectAll().then(refreshSessions);
    }
  }, [walletReady, ready, locked, address, mnemonic, refreshSessions]);

  const setProjectId = useCallback(
    async (id: string) => {
      const next = id.trim();
      await storage.setWcProjectId(next);
      setProjectIdState(next);
      try {
        await bindKit(next);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        throw e;
      }
    },
    [bindKit]
  );

  const pair = useCallback(async (uri: string) => {
    const trimmed = uri.trim();
    if (!trimmed.startsWith('wc:')) {
      throw new Error('Paste a wc: URI from the dapp.');
    }
    setBusy(true);
    setError(null);
    try {
      let timer: number | undefined;
      let timedOut = false;
      const connect = async () => {
        if (!ready || !wcReady()) await bindKit(projectId);
        if (!timedOut) await pairWalletLink(trimmed);
      };
      try {
        await Promise.race([
          connect(),
          new Promise<never>((_, reject) => {
            timer = window.setTimeout(() => {
              timedOut = true;
              reject(new Error('WC_PAIR_TIMEOUT'));
            }, 45000);
          }),
        ]);
      } finally {
        window.clearTimeout(timer);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      throw e;
    } finally {
      setBusy(false);
    }
  }, [bindKit, projectId, ready]);

  // The native overlay forwards only explicit Portal link taps. WalletKit
  // still requires separate approval for the session and every request.
  const pairing = useRef(false);
  const availableForPair = useRef(false);
  availableForPair.current = !!(enabled && walletReady && !locked && address && !busy && !proposal && !request);
  useEffect(() => {
    const receive = async (event: Event) => {
      const uri = (event as CustomEvent<unknown>).detail;
      if (pairing.current || !availableForPair.current || typeof uri !== 'string' ||
          uri.length > 2048 || !/^wc:[a-f0-9]{64}@2\?/i.test(uri)) return;
      pairing.current = true;
      try {
        // A first pairing tap can arrive before WalletKit has finished starting.
        if (!ready) await bindKit(projectId);
        if (availableForPair.current && wcReady()) await pair(uri);
      } catch {
        setError('WalletConnect could not pair. Reopen the Portal and try a new link.');
      } finally {
        pairing.current = false;
      }
    };
    window.addEventListener('arxon:pair', receive);
    return () => window.removeEventListener('arxon:pair', receive);
  }, [ready, projectId, bindKit, pair]);

  const promptOpen = Boolean(proposal || request);
  useEffect(() => {
    const bridge = (window as Window & { ArxonInAppBrowser?: { walletPrompt?: (active: boolean) => void } }).ArxonInAppBrowser;
    bridge?.walletPrompt?.(promptOpen);
    return () => { if (promptOpen) bridge?.walletPrompt?.(false); };
  }, [promptOpen]);

  const approveProposal = useCallback(async () => {
    if (!proposal) return;
    const addr = deps.current.address;
    if (!addr || deps.current.accountIndex !== sessionStore.accountIndex() || addr !== address) throw new Error('Account changed. Connect again.');
    setBusy(true);
    setError(null);
    try {
      const namespaces = approveNamespaces(proposal, addr);
      if (!namespaces || Object.keys(namespaces).length === 0) {
        throw new Error('Dapp required another chain. This wallet is 7171 only.');
      }
      await getWalletKit().approveSession({
        id: proposal.id,
        namespaces,
      });
      setProposal(null);
      refreshSessions();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(
        msg.includes('Non conforming') || msg.includes("don't satisfy")
          ? 'Dapp required another chain. This wallet is 7171 only.'
          : msg
      );
      try {
        await getWalletKit().rejectSession({
          id: proposal.id,
          reason: getSdkError('USER_REJECTED'),
        });
      } catch {
        /* proposal may already be gone */
      }
      setProposal(null);
    } finally {
      setBusy(false);
    }
  }, [proposal, refreshSessions, address]);

  const rejectProposal = useCallback(async () => {
    if (!proposal) return;
    setBusy(true);
    try {
      await getWalletKit().rejectSession({
        id: proposal.id,
        reason: getSdkError('USER_REJECTED'),
      });
    } finally {
      setProposal(null);
      setBusy(false);
    }
  }, [proposal]);

  const approveRequest = useCallback(async () => {
    if (!request) return;
    const { mnemonic: phrase, address: addr, rpcUrl: rpc, accountIndex: index } = deps.current;
    if (!phrase || !addr || index !== sessionStore.accountIndex() || addr !== address) throw new Error('Account changed. Connect again.');
    setBusy(true);
    setError(null);
    try {
      const result = await executeWcRequest(request, {
        mnemonic: phrase,
        address: addr,
        rpcUrl: rpc,
        accountIndex: index,
      });
      await getWalletKit().respondSessionRequest({
        topic: request.topic,
        response: rpcResult(request.id, result),
      });
      setRequest(null);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      try {
        await getWalletKit().respondSessionRequest({
          topic: request.topic,
          response: rpcFail(request.id, msg),
        });
      } catch {
        /* session dropped */
      }
      setRequest(null);
    } finally {
      setBusy(false);
    }
  }, [request, address]);

  const rejectRequest = useCallback(async () => {
    if (!request) return;
    setBusy(true);
    try {
      await getWalletKit().respondSessionRequest({
        topic: request.topic,
        response: rpcUserReject(request.id),
      });
    } finally {
      setRequest(null);
      setBusy(false);
    }
  }, [request]);

  const disconnect = useCallback(
    async (topic: string) => {
      await disconnectTopic(topic);
      refreshSessions();
    },
    [refreshSessions]
  );

  const value = useMemo(
    () => ({
      projectId,
      ready,
      error,
      sessions,
      proposal,
      request,
      busy,
      setProjectId,
      pair,
      approveProposal,
      rejectProposal,
      approveRequest,
      rejectRequest,
      disconnect,
    }),
    [
      projectId,
      ready,
      error,
      sessions,
      proposal,
      request,
      busy,
      setProjectId,
      pair,
      approveProposal,
      rejectProposal,
      approveRequest,
      rejectRequest,
      disconnect,
    ]
  );

  return <Ctx.Provider value={enabled ? value : null}>{children}</Ctx.Provider>;
}

export function useWc() {
  return useContext(Ctx);
}

export function WcGate() {
  const ctx = useWc();
  const navigate = useNavigate();
  const location = useLocation();
  const last = useRef('');
  useEffect(() => {
    if (!ctx) return;
    const { proposal, request } = ctx;
    const key = proposal ? `p:${proposal.id}` : request ? `r:${request.id}` : '';
    if (!key || key === last.current) return;
    last.current = key;
    if (document.documentElement.hasAttribute('data-arxon-wallet-v2')) return;
    if (location.pathname.startsWith('/connect')) return;
    navigate('/connect');
  }, [ctx, navigate, location.pathname]);
  return null;
}
