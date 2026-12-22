import { Home, MoreHorizontal, Plus, X } from 'lucide-react';
import { frostWash } from './LiveScroll';
import { toBrowseUrl } from './browseHistory';
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { font } from '@/walletFigma/tokens';
import { closeInAppBrowse, safeBrowseUrl, subscribeInAppBrowse, usingNativeInAppBrowse } from './inAppBrowse';

/**
 * Fallback in-app browser chrome (USB live / web). Native Android uses
 * InAppBrowserOverlay — the same WebView pattern MetaMask and Phantom use.
 * This overlay is portaled to document.body so cover-scale cannot crop its controls.
 */
export function InAppBrowserHost() {
  const [url, setUrl] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [loading, setLoading] = useState(false);
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const [tabs, setTabs] = useState<string[]>([]);
  const [active, setActive] = useState(0);
  const [panel, setPanel] = useState<'home' | 'tabs' | 'menu' | null>(null);
  const live = typeof document !== 'undefined' && !!document.querySelector('.arxon-app-frame');

  useEffect(() => subscribeInAppBrowse((next) => {
    setTabs(next ? [next] : []);
    setActive(0);
    setPanel(null);
    setUrl(next);
    setTyped(next || '');
    setLoading(!!next);
  }), []);

  if (url === null) return null;
  const select = (list: string[], i: number) => {
    if (!list.length) return closeInAppBrowse();
    setTabs(list);
    setActive(i);
    setUrl(list[i]);
    setTyped(list[i]);
    setLoading(!!list[i]);
    setPanel(list[i] ? null : 'home');
  };
  // Native WebView (MetaMask/Phantom style) draws its own chrome on top of the app.
  // Do not also mount an iframe — that is what stretched Explore cards after a visit.
  if (usingNativeInAppBrowse()) return null;

  const goTyped = (e?: FormEvent) => {
    e?.preventDefault();
    const next = typed.trim();
    if (!next) return;
    const withScheme = toBrowseUrl(next) || '';
    const href = safeBrowseUrl(withScheme);
    if (!href) {
      window.alert('Explore cannot open this address. Use Mining for Arxon sign-in.');
      return;
    }
    setPanel(null);
    setTabs(tabs.map((u, i) => i === active ? href : u));
    setUrl(href);
    setTyped(href);
    setLoading(true);
    const frame = frameRef.current;
    if (frame) frame.src = href;
  };

  const ui = (
    <div style={live ? fixedShell : shell} role="dialog" aria-label="In-app browser">
      <div style={bar}>
        <button type="button" aria-label="Home" onClick={() => {setPanel("home"); setTyped("");}} style={round}><Home size={21} /></button>
        <form onSubmit={goTyped} style={urlForm}>
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            aria-label="Address" placeholder="Search or URL"
            inputMode="url" enterKeyHint="go"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            style={urlField}
          />
        </form>
        <button aria-label="New tab" style={round} disabled={tabs.length >= 12}
          onClick={() => select([...tabs, ''], tabs.length)}><Plus size={23} /></button>
        <button aria-label="Open tabs" style={{...round, borderRadius:9, outline:'2px solid #accafe', outlineOffset:-10, fontSize:12}}
          onClick={() => setPanel('tabs')}>{tabs.length}</button>
        <button aria-label="Browser menu" style={round} onClick={() => setPanel('menu')}><MoreHorizontal size={23} /></button>
      </div>
      {panel && <div style={{padding:16, display:'grid', gap:10, overflowY:'auto', flex:1, alignContent:'start'}}>
        <strong>{panel === 'home' ? 'Explore' : panel === 'tabs' ? 'Open tabs' : 'Browser menu'}</strong>
        {panel === 'home' && ['scan','faucet'].map(site =>
          <button key={site} style={row} onClick={() => select(tabs.map((u,i) =>
            i === active ? 'https://' + site + '.arxonchain.org/' : u),active)}>
            {site === 'scan' ? 'Arxon Explorer' : 'Testnet Faucet'}
          </button>)}
        {panel === 'tabs' && tabs.map((u,i) =>
          <div key={i} style={{...row, padding:0, display:'flex', alignItems:'center', borderColor:i===active?'#accafe':'#263d60'}}>
            <button style={{flex:1,padding:16,textAlign:'left',minWidth:0}} aria-current={i===active}
              onClick={() => select(tabs,i)}>{i + 1} · {u || 'New tab'}</button>
            <button style={round} aria-label={'Close tab ' + (i+1)} onClick={() => {
              const remaining = tabs.filter((_,n) => n!==i);
              if (i === active) select(remaining,Math.max(0,i-1));
              else { setTabs(remaining); if (i < active) setActive(active-1); }
            }}><X size={18} /></button>
          </div>)}
        {panel === 'menu' && <>
          <button style={row} onClick={() => setPanel('tabs')}>All tabs</button>
          {url && <button style={row} onClick={() => {
            if (frameRef.current) frameRef.current.src = url;
            setLoading(true); setPanel(null);
          }}>Reload page</button>}
          <button style={row} onClick={() => select(tabs.filter((_,i) => active !== i), Math.max(0,active-1))}>Close tab</button>
        </>}
        {url && <button style={row} onClick={() => {setPanel(null);setTyped(url);}}>Return to page</button>}
        <button style={row} onClick={closeInAppBrowse}>Close browser</button>
      </div>}
      <div style={progressTrack}>
        <div style={{ ...progressFill, width: loading ? '70%' : '100%', opacity: loading ? 1 : 0 }} />
      </div>
      {url && <iframe
        ref={frameRef}
        id="arxon-in-app-frame"
        title="Arxon browser"
        src={url}
        sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
        referrerPolicy="no-referrer"
        style={{...frame, display: panel ? 'none' : 'block'}}
        onLoad={() => {
          setLoading(false);
          const frame = frameRef.current;
          if (!frame) return;
          try {
            const href = frame.contentWindow?.location.href || '';
            if (href && href !== 'about:blank' && !safeBrowseUrl(href)) {
              frame.src = 'about:blank';
              closeInAppBrowse();
            }
          } catch {
            /* A cross-origin site cannot read wallet storage. */
          }
        }}
      />}
    </div>
  );

  if (live && typeof document !== 'undefined') return createPortal(ui, document.body);
  return ui;
}

const shell: CSSProperties = {
  position: 'absolute',
  inset: 0,
  zIndex: 80,
  width: '100%',
  height: '100%',
  maxWidth: '100%',
  maxHeight: '100%',
  overflow: 'hidden',
  background: '#050505',
  display: 'flex',
  flexDirection: 'column',
  fontFamily: font.sans,
  color: '#fff',
};

const fixedShell: CSSProperties = {
  ...shell,
  position: 'fixed',
  zIndex: 2147483000,
  paddingTop: 'env(safe-area-inset-top, 0px)',
  paddingBottom: 'env(safe-area-inset-bottom, 0px)',
};

const bar: CSSProperties = {
  flexShrink: 0,
  minHeight: 52,
  display: 'flex',
  alignItems: 'center',
  gap: 2,
  padding: '6px 8px',
  background: 'linear-gradient(#07090d,#101c32)',
};

const urlForm: CSSProperties = { display: 'flex', alignItems: 'center', gap: 6, flex: 1, minWidth: 0, margin: 0 };

const urlField: CSSProperties = {
  flex: 1, minWidth: 0,
  height: 36,
  boxSizing: 'border-box',
  border: 'none',
  borderRadius: 10,
  background: '#161618',
  color: '#fff',
  fontFamily: font.sans,
  fontSize: 13,
  padding: '0 12px',
  outline: 'none',
};

const progressTrack: CSSProperties = { height: 3, background: '#0b0b0c', flexShrink: 0 };
const progressFill: CSSProperties = { height: 3, background: '#accafe', transition: 'width 0.3s ease, opacity 0.3s ease' };

const round: CSSProperties = {
  width: 44, height: 44, display:'grid', placeItems:'center',
  border: 'none',
  borderRadius: 20,
  background: 'transparent',
  color: '#accafe',
  fontSize: 16,
  cursor: 'pointer',
  flexShrink: 0,
};

const frame: CSSProperties = {
  flex: 1,
  minHeight: 0,
  width: '100%',
  height: 0,
  border: 'none',
  background: '#fff',
};

const row: CSSProperties = { ...frostWash, border:'1px solid #263d60', padding:16, textAlign:'left', borderRadius:14, overflowWrap:'anywhere' };
