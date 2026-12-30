import { accountRoute, miningReturnPath } from './miningEntry';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import ErrorBoundary from '@/components/system/ErrorBoundary';
import FlowStudio from './FlowStudio';
import { LiveFrameProvider } from './liveFrame';
import { IceToggle } from './LiveScroll';
import { ModeChromeContext } from './modeChrome';

type Mode = 'wallet' | 'mining';

const AppModeContext = createContext<Mode>('mining');

export function useAppMode() {
  return useContext(AppModeContext);
}

type WalletModeActions = { openMining: () => void; openWallet: () => void };

const WalletModeActionsContext = createContext<WalletModeActions | null>(null);

export function useWalletModeActions() {
  return useContext(WalletModeActionsContext);
}

const MINE_PREFIXES = [
  '/mine',
  '/mining',
  '/arena',
  '/games',
  '/profile',
  '/tasks',
  '/referrals',
  '/nexus',
  '/leaderboard',
  '/settings',
  '/notifications',
  '/points-history',
  '/word-forge',
  '/terms',
  '/privacy',
  '/litepaper',
  '/whitepaper',
  '/admin',
];

function isMiningPath(path: string) {
  return accountRoute(path) || MINE_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`));
}

function isMiningHomePath(path: string) {
  return path === '/mine' || path === '/ui-preview/mine';
}

/** One app, two modes. Wallet is the real chain wallet. Mining is the existing V2 miner. */
export default function ModeShell({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [showToggle, setShowToggle] = useState(false);
  const [mode, setMode] = useState<Mode>(() => {
    if (isMiningPath(location.pathname)) return 'mining';
    try {
      return sessionStorage.getItem('arxon-app-mode') === 'mining' ? 'mining' : 'wallet';
    } catch {
      return 'wallet';
    }
  });
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const locRef = useRef(location);
  locRef.current = location;
  const lastMiningPath = useRef(isMiningPath(location.pathname) ? miningReturnPath(location.pathname, location.search) : '/mine');
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('arxon-app-mode', { detail: modeRef.current }));
  }, []);

  const chrome = useMemo(() => ({ showToggle, setShowToggle }), [showToggle]);
  const showBar = mode === 'mining' ? isMiningHomePath(location.pathname) : showToggle;

  const choose = useCallback((next: Mode) => {
    const prev = modeRef.current;
    const loc = locRef.current;
    if (prev === 'mining') {
      lastMiningPath.current = isMiningPath(loc.pathname) ? miningReturnPath(loc.pathname, loc.search) : '/mine';
    }
    setMode(next);
    try {
      sessionStorage.setItem('arxon-app-mode', next);
    } catch {
      /* ignore */
    }
    window.dispatchEvent(new CustomEvent('arxon-app-mode', { detail: next }));
    if (next === 'mining') {
      const dest = isMiningPath(lastMiningPath.current.split('?')[0]) ? lastMiningPath.current : '/mine';
      if (`${loc.pathname}${loc.search}` !== dest) navigate(dest);
    } else if (isMiningPath(loc.pathname)) {
      navigate('/');
    }
  }, [navigate]);

  useEffect(() => {
    document.title = mode === 'mining' ? 'Arxon Mining' : 'Arxon';
  }, [mode]);

  useEffect(() => {
    if (isMiningPath(location.pathname) && modeRef.current !== 'mining') {
      setMode('mining');
      try {
        sessionStorage.setItem('arxon-app-mode', 'mining');
      } catch {
        /* ignore */
      }
      window.dispatchEvent(new CustomEvent('arxon-app-mode', { detail: 'mining' }));
    }
  }, [location.pathname]);

  useEffect(() => {
    if (mode === 'mining' && isMiningPath(location.pathname)) {
      lastMiningPath.current = miningReturnPath(location.pathname, location.search);
    }
  }, [mode, location.pathname, location.search]);

  useEffect(() => {
    if (mode !== 'mining') return;
    if (isMiningPath(location.pathname)) return;
    const dest = isMiningPath(lastMiningPath.current.split('?')[0]) ? lastMiningPath.current : '/mine';
    if (`${location.pathname}${location.search}` !== dest) navigate(dest, { replace: true });
  }, [mode, location.pathname, location.search, navigate]);

  const actions = useMemo<WalletModeActions>(
    () => ({ openMining: () => choose('mining'), openWallet: () => choose('wallet') }),
    [choose],
  );

  return (
    <AppModeContext.Provider value={mode}>
      <WalletModeActionsContext.Provider value={actions}>
      <ModeChromeContext.Provider value={chrome}>
      <div className="axShell" onClickCapture={e=>{
        const b=(e.target as Element).closest('button:not(:disabled),[role="button"]');
        if(!b||!b.animate||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
        b.animate([{scale:'.95',filter:'brightness(1.26)'},{scale:'1.025',offset:.58},{scale:'1'}],{duration:255,easing:'ease-out'});
      }} style={{ height: '100%', width: '100%', background: '#050505', position: 'relative', overflow: 'hidden' }}>
      <style>{`
        .axShell button{touch-action:manipulation}
        .axShell button:active:not(:disabled){scale:.96}
        .axShell [data-ax-copied=true]{animation:axDone .58s ease-out; border-radius:22px;filter:brightness(1.12)}
        @keyframes axDone{0%{box-shadow:0 0 0 0 #71ffcfaa}55%{box-shadow:0 0 0 8px #71ffcf44}100%{box-shadow:0 0 0 14px transparent}}
        .axShell:has(.axMiningFull) [data-tour=mode-toggle]{display:none}
        .axShell:has(.axMiningFull) div:has(> [data-tour=mode-toggle]){display:none!important}
      `}</style>
        <div
          aria-hidden={mode !== 'wallet'}
          style={{ position: 'absolute', inset: 0, overflow: 'hidden', display: mode === 'wallet' ? 'flex' : 'none', flexDirection: 'column' }}
        >
          <ErrorBoundary soft>
            <LiveFrameProvider>
              <FlowStudio app />
            </LiveFrameProvider>
          </ErrorBoundary>
        </div>
        <div
          aria-hidden={mode !== 'mining'}
          className="arxon-mode-scroll"
          style={{ position: 'absolute', inset: 0, overflow: 'auto', display: mode === 'mining' ? 'block' : 'none', background: '#050505' }}
        >
          {mode === 'mining' ? <ErrorBoundary soft>{children}</ErrorBoundary> : null}
        </div>
        {showBar ? (
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            zIndex: 80,
            paddingTop: 'max(28px, env(safe-area-inset-top, 0px))',
            paddingBottom: 6,
            display: 'flex',
            justifyContent: 'center',
            pointerEvents: 'none',
            background: 'linear-gradient(180deg, rgba(5,5,5,0.92) 0%, rgba(5,5,5,0.55) 48%, rgba(5,5,5,0) 100%)',
          }}
        >
          <div data-tour="mode-toggle" style={{ pointerEvents: 'auto' }}>
            <ModeToggle mode={mode} onChoose={choose} />
          </div>
        </div>
        ) : null}
      </div>
      </ModeChromeContext.Provider>
      </WalletModeActionsContext.Provider>
    </AppModeContext.Provider>
  );
}

function ModeToggle({ mode, onChoose }: { mode: Mode; onChoose: (next: Mode) => void }) {
  return (
    <IceToggle
      label="Wallet or Mining"
      left="Wallet"
      right="Mining"
      onRight={mode === 'mining'}
      onLeft={() => onChoose('wallet')}
      onRightPick={() => onChoose('mining')}
    />
  );
}
