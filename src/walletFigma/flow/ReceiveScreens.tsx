import arxonMark from '@/assets/arxon-icon.svg';
import { labV2 } from '@/chainWallet/labV2';
import { useEffect, useState, type CSSProperties } from 'react';
import { FigmaImg } from '@/walletFigma/icons';
import { font } from '@/walletFigma/tokens';
import { ARXON, DEFAULT_RPC, SCAN_URL } from '@/chainWallet/chain';
import { sessionStore } from '@/chainWallet/session';
import { useLiveFrame } from './liveFrame';
import { useAppHidesFigmaChrome } from './appChrome';
import { useWalletNetwork } from './WalletTabs';
import { applyNetwork, listNetworks, saveNetwork, selectedNetwork, type HomeNetwork } from './homeNetworks';
import { qrDataUrl } from '@/chainWallet/receiveQr';
import { HintCard, IceToggle, PullHint } from './LiveScroll';
import { copyAddress, shareText } from './copyFlash';
import { usePullRefresh } from './pullRefresh';
import { SkelBone } from './ScreenSkeleton';

const art = (name: string) => `/wallet-figma/receive/${name}`;
type Go = (id: string, remember?: boolean) => void;

const ADDRESS = 'arx1q8x4m2k7f9v3d6h0w5z...t7c2n4p';

type Net = HomeNetwork;

const SCREENS = new Set(['receive', 'network', 'add-network']);

export function isReceiveScreen(id: string) {
  return SCREENS.has(id);
}

export function ReceiveScreens({ id, go, back }: { id: string; go: Go; back?: () => void }) {
  const live = useLiveFrame();
  const net = useWalletNetwork();
  const [nets, setNets] = useState<Net[]>(() => listNetworks(net));
  const [selected, setSelected] = useState(() => selectedNetwork(net).id);
  const [shielded, setShielded] = useState(false);
  const [networkError,setNetworkError] = useState(false);
  const [focus, setFocus] = useState('name');
  const [form, setForm] = useState(() =>
    net === 'testnet' && !(live?.app ? live.testnetAdded : sessionStore.testnetAdded())
      ? { name: 'Arxon Testnet', rpc: DEFAULT_RPC, chain: String(ARXON.id), symbol: 'tARX', explorer: SCAN_URL }
      : { name: '', rpc: '', chain: '', symbol: '', explorer: '' },
  );
  const forAsset = live?.app ? nets.find((row) => row.asset === live.receiveAsset && !row.custom) : undefined;
  const current = forAsset ?? nets.find((row) => row.id === selected) ?? nets[0];
  const leave = () => (back ? back() : go(id === 'receive' ? 'home-funded' : 'receive', false));

  function pick(netId: string) {
    const row = nets.find((item) => item.id === netId);
    if (!row) return;
    setSelected(netId);
    void applyNetwork(live, row);
    if (back) back();
    else go('receive', false);
  }

  function save() {
    if (live?.app && labV2) {
      if (net !== 'testnet') return;
      void live.enableTestnet(DEFAULT_RPC).then(() => go('testnet', false)).catch(() => setNetworkError(true));
      return;
    }
    const row = saveNetwork(form, net);
    setForm({ name: '', rpc: '', chain: '', symbol: '', explorer: '' });
    if (!row) {
      if (back) back();
      else go('network', false);
      return;
    }
    if (row.scope === 'testnet' && !live?.app) sessionStore.setTestnetAdded(true);
    setNets(listNetworks(net));
    setSelected(row.id);
    const done = applyNetwork(live, row);
    if (row.scope === 'testnet' && net !== 'testnet') {
      void done.then(() => go('testnet', false));
      return;
    }
    if (back) back();
    else go('network', false);
  }

  const stable = (live?.receiveAsset || '').toUpperCase();
  const stablecoin = stable === 'USDT' || stable === 'USDC';
  const [stableChain, setStableChain] = useState<'ethereum' | 'solana'>('ethereum');
  const address = !live?.app
    ? ADDRESS
    : stablecoin && stableChain === 'solana'
      ? live.solAddress || ''
      : stable === 'SOL'
        ? live.solAddress || ''
        : stable === 'BTC'
          ? live.btcAddress || ''
          : live.receiveAddress || live.address || '';
  const qrSrc = !live?.app
    ? art('qr.svg')
    : (stablecoin && stableChain === 'solana')
      ? ''
      : (live.receiveQr || '');

  return (
    <div style={{ position: 'relative', width: 390, height: 844, background: '#050505', overflow: 'hidden', fontFamily: font.sans, color: '#fff' }}>
      <style>{`.recv-field::placeholder{color:#8b9097}`}</style>
      {id === 'receive' && (
        <Receive current={current} shielded={shielded} setShielded={setShielded} go={go} leave={leave} address={address} qrSrc={qrSrc} stablecoin={stablecoin ? stable : null} stableChain={stableChain} setStableChain={setStableChain} />
      )}
      {id === 'network' && (
        <Networks nets={nets} selected={selected} onPick={pick} onAdd={() => go('add-network')} onClose={leave} />
      )}
      {id === 'add-network' && (
        live?.app && labV2 ? (
          <div style={{ padding: 'max(56px, env(safe-area-inset-top)) 20px 20px' }}>
            <button type="button" onClick={leave} style={{ background: 'transparent', color: '#accafe', border: 0, minHeight: 44 }}>Back</button>
            <h2>{net === 'testnet' ? 'Arxon Testnet' : 'Supported networks'}</h2>
            {net === 'testnet' ? <>
              <p>Chain {ARXON.id} · tARX</p><p style={{ color: '#b9bec8' }}>{DEFAULT_RPC}</p>
              <button type="button" style={solidFlow} onClick={save}>Enable Arxon Testnet</button>
              {networkError && <p role="alert">Couldn’t enable Testnet. Check your connection and try again.</p>}
            </> : <p>Custom networks are unavailable in this build.</p>}
          </div>
        ) : <AddNetwork form={form} setForm={setForm} focus={focus} setFocus={setFocus} onSave={save} leave={leave} />
      )}
    </div>
  );
}

function receiveCopy(current: Net, liveApp: boolean) {
  const arxon = !liveApp || current.scope === 'testnet' || current.asset === 'ARX' || current.asset === 'ARXt' || current.asset === 'tARX';
  const caption = arxon ? 'Your Arxon Testnet address' : `Your ${current.name} address`;
  const warn = arxon
    ? 'Receive only Arxon Testnet assets here. Do not send mainnet funds.'
    : `Only send ${current.asset} on ${current.name} to this address. Other assets may be lost.`;
  return { caption, warn, privacy: arxon };
}

function QrTokenMark({
  asset,
  arxon,
  stablecoin,
}: {
  asset: string;
  arxon: boolean;
  stablecoin: 'USDT' | 'USDC' | null;
}) {
  const symbol = (stablecoin || asset).toUpperCase();
  const kind = !stablecoin && arxon ? 'ARX' : symbol;
  if (kind === 'BTC') {
    return <img src="/wallet-figma/home/btc.svg" alt="" width={36} height={36} style={{ width: 36, height: 36, objectFit: 'contain', display: 'block' }} />;
  }
  if (kind === 'SOL') {
    return <img src="/wallet-figma/welcome/sol.png" alt="" width={36} height={36} style={{ width: 36, height: 36, borderRadius: 18, objectFit: 'cover', display: 'block' }} />;
  }
  if (kind === 'USDT') {
    return <img src="/wallet-figma/home/usdt.png" alt="" width={36} height={36} style={{ width: 36, height: 36, borderRadius: 18, objectFit: 'cover', display: 'block' }} />;
  }
  if (kind === 'ETH') {
    return (
      <span style={{ width: 36, height: 36, borderRadius: 18, background: '#627eeb', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <img src="/wallet-figma/home/eth.svg" alt="" width={14} height={22} style={{ display: 'block' }} />
      </span>
    );
  }
  if (kind === 'USDC') {
    return (
      <span style={{ width: 36, height: 36, borderRadius: 18, background: '#2775ca', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <img src="/wallet-figma/home/usdc.svg" alt="" width={11} height={20} style={{ display: 'block' }} />
      </span>
    );
  }
  return <img src={arxonMark} alt="" width={36} height={36} style={{ width: 36, height: 36, borderRadius: 18, objectFit: 'cover', display: 'block' }} />;
}

function Receive({ current, shielded, setShielded, go, leave, address, qrSrc, stablecoin, stableChain, setStableChain }: {
  current: Net; shielded: boolean; setShielded: (v: boolean) => void; go: Go; leave: () => void; address: string; qrSrc: string;
  stablecoin: 'USDT' | 'USDC' | null; stableChain: 'ethereum' | 'solana'; setStableChain: (chain: 'ethereum' | 'solana') => void;
}) {
  const live = useLiveFrame();
  const copy = receiveCopy(current, !!live?.app);
  const asset = (live?.receiveAsset || current.asset || '').toUpperCase();
  const chainName = stableChain === 'solana' ? 'Solana' : 'Ethereum';
  const testnet = stablecoin ? false : copy.privacy;
  const shieldedKey = live?.app ? live.shieldedPk || '' : `0x${'11'.repeat(32)}`;
  const showingKey = testnet && shielded;
  const shown = showingKey ? shieldedKey : address;
  const [copied, setCopied] = useState(false);
  const [shieldQr, setShieldQr] = useState<{ key: string; url: string } | null>(null);
  const [retrying, setRetrying] = useState(false);
  async function retryKey() {
    if (retrying || !live?.retryShieldedKey) return;
    setRetrying(true);
    try { await live.retryShieldedKey(); } finally { setRetrying(false); }
  }
  const about = !testnet
    ? null
    : showingKey
      ? 'Shielded key. Private pay into this vault uses it, and the amount stays hidden.'
      : 'Public address. Anyone can send tARX here, and that payment is visible.';
  const warn = showingKey
    ? 'Use this address for Private pay on Arxon Testnet. For a public transfer, select Public.'
    : stablecoin
      ? `Only send ${stablecoin} on ${chainName} to this address. ${stablecoin} on another chain will not arrive.`
      : copy.warn;
  const [chainQr, setChainQr] = useState<{ address: string; url: string } | null>(null);

  useEffect(() => {
    if (!showingKey || !shieldedKey) {
      setShieldQr(null);
      return;
    }
    let cancel = false;
    void qrDataUrl(shieldedKey).then((url) => {
      if (!cancel) setShieldQr({ key: shieldedKey, url });
    }).catch(() => {
      if (!cancel) setShieldQr(null);
    });
    return () => {
      cancel = true;
    };
  }, [showingKey, shieldedKey]);

  useEffect(() => {
    if (!live?.app || showingKey || !address) {
      setChainQr(null);
      return;
    }
    let cancel = false;
    void qrDataUrl(address).then((url) => {
      if (!cancel) setChainQr({ address, url });
    }).catch(() => {
      if (!cancel) setChainQr(null);
    });
    return () => {
      cancel = true;
    };
  }, [live?.app, showingKey, address]);

  // Never substitute a public QR or a previous account's QR for a pending shielded key.
  const displayQr = showingKey
    ? (shieldedKey && shieldQr?.key === shieldedKey ? shieldQr.url : '')
    : !live?.app ? qrSrc : chainQr?.address === address ? chainQr.url : '';
  const pull = usePullRefresh(() => live?.refresh?.());
  async function copyShown() {
    if (!shown) return;
    try {
      await copyAddress(shown);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch { /* preview still confirms */ }
  }

  function share() {
    if (!shown) return;
    const title = showingKey ? 'Shielded receiving address' : `${current.name} address`;
    void shareText(title, shown);
  }

  return (
    <>
      <PhoneStatus />
      <Back top={56} onClick={leave} />
      <p style={{ position: 'absolute', left: 70, top: 65.5, width: 250, margin: 0, textAlign: 'center', fontSize: 17, fontWeight: 700 }}>Receive</p>
      <div
        className="arxon-token-scroll"
        style={{ position: 'absolute', left: 0, top: 112, bottom: 0, width: 390, overflowY: 'auto', WebkitOverflowScrolling: 'touch', touchAction: 'pan-y', boxSizing: 'border-box', padding: '0 18px 28px' }}
        onTouchStart={live?.app ? pull.onTouchStart : undefined}
        onTouchMove={live?.app ? pull.onTouchMove : undefined}
        onTouchEnd={live?.app ? pull.onTouchEnd : undefined}
      >
        {live?.app ? <PullHint pull={pull.pull} busy={pull.busy} /> : null}
        {stablecoin ? (
          <div style={{ display: 'flex', justifyContent: 'center', gap: 8 }}>
            <button type="button" onClick={() => setStableChain('ethereum')} style={chainChip(stableChain === 'ethereum')}>Ethereum</button>
            <button type="button" onClick={() => setStableChain('solana')} style={chainChip(stableChain === 'solana')}>Solana</button>
          </div>
        ) : (
          <button type="button" onClick={() => go('network')} style={pillFlow}>
            <span style={{width:22,height:22,display:'grid',placeContent:'center'}}><span style={{display:'block',width:36,height:36,transform:'scale(.6)'}}><QrTokenMark asset={current.asset} arxon={copy.privacy} stablecoin={stablecoin}/></span></span>
            <span>{current.pill}</span>
            <FigmaImg src={art('chev-down.svg')} width={16} height={16} />
          </button>
        )}
        {testnet ? (
          <div style={{ marginTop: 16, display: 'flex', justifyContent: 'center' }}>
            <IceToggle
              label="Public or shielded"
              left="Public"
              right="Shielded"
              onRight={shielded}
              onLeft={() => setShielded(false)}
              onRightPick={() => setShielded(true)}
              width={280}
            />
          </div>
        ) : null}
        {displayQr ? (
        <div style={{ position: 'relative', width: 264, height: 264, margin: '22px auto 0', borderRadius: 24, background: '#fff', overflow: 'hidden' }}>
          <img src={displayQr} alt="" width={200} height={200} style={{ position: 'absolute', left: 32, top: 32, width: 200, height: 200, objectFit: 'contain' }} />
          <div style={{ position: 'absolute', left: 110, top: 110, width: 44, height: 44, boxSizing: 'border-box', borderRadius: 22, background: '#fff', border: '4px solid #fff', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
            <QrTokenMark asset={current.asset} arxon={copy.privacy} stablecoin={stablecoin} />
          </div>
        </div>
        ) : (
          <div style={{ width: 264, height: 264, margin: '22px auto 0' }}><SkelBone h={264} r={24} frost /></div>
        )}
        <p style={{ margin: '18px 0 0', textAlign: 'center', fontSize: 13, color: '#8b9097' }}>{showingKey ? 'Shielded receiving address' : stablecoin ? `Your ${chainName} address` : copy.caption}</p>
        <p style={{ margin: '8px auto 0', maxWidth: '28ch', fontFamily: 'monospace', textAlign: 'center', fontSize: 14, lineHeight: 1.5, wordBreak: 'break-all' }}>{shown || (showingKey ? (live?.shieldedKeyIssue || 'Your shielded key is not ready yet.') : stablecoin && stableChain === 'solana' ? 'Your Solana address is not ready yet.' : '')}</p>
        {live?.app ? (
          <div style={{ marginTop: 12 }}>
            <HintCard
              title={showingKey ? 'Private payment' : about ? 'Public address' : undefined}
              body={warn}
            />
          </div>
        ) : (
          <>
            {about ? <p style={{ margin: '8px 8px 0', textAlign: 'left', fontSize: 13, color: '#8b9097', lineHeight: 1.4 }}>{about}</p> : null}
            <div style={{ marginTop: 16, display: 'flex', alignItems: 'flex-start', gap: 8 }}>
              <img src={art('info.svg')} alt="" width={16} height={16} style={{ width: 16, height: 16, flex: '0 0 16px', objectFit: 'contain', display: 'block' }} />
              <p style={{ margin: 0, flex: 1, fontSize: 12, color: '#5c5f64', lineHeight: 1.35, textAlign: 'left' }}>{warn}</p>
            </div>
          </>
        )}
        {showingKey && !shown && live?.retryShieldedKey ? (
          <button type="button" disabled={retrying} onClick={() => void retryKey()} style={solidFlow}>
            {retrying ? 'Preparing key…' : 'Retry shielded setup'}
          </button>
        ) : (
        <button data-ax-copied={copied} type="button" disabled={!shown} onClick={() => void copyShown()} style={solidFlow}>
          {copied ? <span aria-hidden>✓</span> : <FigmaImg src={art('copy.svg')} width={18} height={18} />}
          {copied ? 'Address copied' : showingKey ? 'Copy shielded address' : 'Copy address'}
        </button>
        )}
        <button type="button" disabled={!shown} onClick={share} style={{ ...outlineFlow, opacity: shown ? 1 : 0.45 }}>
          <FigmaImg src={art('share.svg')} width={18} height={18} />
          Share
        </button>
      </div>
    </>
  );
}

function Networks({ nets, selected, onPick, onAdd, onClose }: { nets: Net[]; selected: string; onPick: (id: string) => void; onAdd: () => void; onClose: () => void }) {
  return (
    <>
      <NoteStatus />
      <div style={{ position: 'absolute', left: 16, top: 64, width: 358, height: 48, borderRadius: 24, background: '#0b0b0c' }} />
      <div style={{ position: 'absolute', left: 16, top: 140, width: 358, height: 220, borderRadius: 20, background: '#0b0f16' }} />
      <NetworkSheet nets={nets} selected={selected} onPick={onPick} onAdd={onAdd} onClose={onClose} />
    </>
  );
}

/** 12.02 Select network as a bottom sheet. `fixed` pins it to the app frame so it covers the tab bar. */
export function NetworkSheet({ nets, selected, onPick, onAdd, onClose, fixed = false }: { nets: Net[]; selected: string; onPick: (id: string) => void; onAdd: () => void; onClose: () => void; fixed?: boolean }) {
  const live = useLiveFrame();
  const managed = !!live?.app && labV2;
  const choices = managed ? nets.filter(n => !n.custom) : nets;
  const height = 83 + choices.length * 84 + (managed ? 70 : 110);
  return (
    <div style={{ position: fixed ? 'fixed' : 'absolute', inset: 0, zIndex: fixed ? 9 : 'auto' }}>
      <button type="button" aria-label="Close" onClick={onClose} style={{ position: 'absolute', inset: 0, border: 'none', background: 'rgba(0,0,0,0.55)', padding: 0, cursor: 'pointer' }} />
      <NoteStatus />
      <div style={{ position: 'absolute', left: 0, ...(fixed ? { bottom: 0, height: Math.min(height, 640), overflowY: 'auto' as const, WebkitOverflowScrolling: 'touch', touchAction: 'pan-y' } : { top: 844 - height, height }), width: 390, boxSizing: 'border-box', background: '#0b0b0c', border: '1px solid #2a3447', borderBottom: 'none', borderRadius: '28px 28px 0 0' }}>
        <div style={{ position: 'absolute', left: 170, top: 9, width: 48, height: 4, borderRadius: 2, background: '#2a3447' }} />
        <p style={{ position: 'absolute', left: 23, top: 31, margin: 0, fontSize: 20, fontWeight: 700 }}>Select network</p>
        {choices.map((net, index) => (
          <button key={net.id} type="button" onClick={() => onPick(net.id)} style={{ ...netBtn, top: 83 + index * 84, borderColor: net.id === selected ? '#accafe' : '#2a3447', background: net.id === selected ? '#0b0b0c' : '#1c2025' }}>
            <span style={{ width: 44, height: 44, borderRadius: 22, background: net.scope === 'mainnet' && !net.custom ? '#1c2a44' : '#0b0b0c', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
               {net.custom ? <FigmaImg src={art(net.icon)} width={20} height={20} /> :
                <QrTokenMark asset={net.asset} arxon={net.id === 'arxon-testnet'} stablecoin={null} />}
            </span>
            <span style={{ flex: 1, textAlign: 'left' }}>
              <span style={{ display: 'block', fontSize: 16, fontWeight: 600 }}>{net.name}</span>
              <span style={{ display: 'block', marginTop: 3, fontSize: 13, color: '#8b9097' }}>{net.sub}</span>
            </span>
            {net.id === selected && (
              <span style={{ width: 24, height: 24, borderRadius: 12, background: '#accafe', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <FigmaImg src="/wallet-figma/send/check.svg" width={16} height={16} />
              </span>
            )}
          </button>
        ))}
        {managed ? <p style={{ position: 'absolute', left: 20, right: 20, top: 83 + choices.length * 84, margin: 0, fontSize: 13, lineHeight: 1.4, color: '#b9bec8' }}>This wallet supports the listed networks. Custom nodes are unavailable in this build.</p> :
        <button type="button" onClick={onAdd} style={{ ...netBtn, top: 83 + choices.length * 84, background: '#1c2025' }}>
          <span style={{ width: 44, height: 44, borderRadius: 22, background: '#0b0b0c', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <FigmaImg src={art('plus.svg')} width={20} height={20} />
          </span>
          <span style={{ flex: 1, textAlign: 'left' }}>
            <span style={{ display: 'block', fontSize: 16, fontWeight: 600 }}>Custom RPC</span>
            <span style={{ display: 'block', marginTop: 3, fontSize: 13, color: '#8b9097' }}>Add your own node</span>
          </span>
        </button>}
        <div aria-hidden style={{ height }} />
      </div>
    </div>
  );
}

function AddNetwork({ form, setForm, focus, setFocus, onSave, leave }: {
  form: { name: string; rpc: string; chain: string; symbol: string; explorer: string };
  setForm: (v: { name: string; rpc: string; chain: string; symbol: string; explorer: string }) => void;
  focus: string;
  setFocus: (v: string) => void;
  onSave: () => void;
  leave: () => void;
}) {
  const hideChrome = useAppHidesFigmaChrome();
  const fields: { key: keyof typeof form; label: string; placeholder: string }[] = [
    { key: 'name', label: 'Network name', placeholder: 'e.g. My Arxon node' },
    { key: 'rpc', label: 'RPC URL', placeholder: 'https://' },
    { key: 'chain', label: 'Chain ID', placeholder: 'e.g. 1337' },
    { key: 'symbol', label: 'Currency symbol', placeholder: 'ARX' },
    { key: 'explorer', label: 'Block explorer URL (optional)', placeholder: 'https://' },
  ];
  return (
    <>
      <PhoneStatus />
      <Back top={56} onClick={leave} />
      <p style={{ position: 'absolute', left: 70, top: 65.5, width: 250, margin: 0, textAlign: 'center', fontSize: 17, fontWeight: 700 }}>Add network</p>
      <div style={{ position: 'absolute', left: 18, top: 124, width: 354, display: 'flex', flexDirection: 'column', gap: 14 }}>
        {fields.map((field) => (
          <label key={field.key} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 500, color: '#8b9097' }}>{field.label}</span>
            <input
              className="recv-field"
              value={form[field.key]}
              placeholder={field.placeholder}
              aria-label={field.label}
              onFocus={() => setFocus(field.key)}
              onChange={(e) => setForm({ ...form, [field.key]: e.target.value })}
              style={{ ...fieldBox, border: focus === field.key ? '1px solid #accafe' : '1px solid transparent' }}
            />
          </label>
        ))}
        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', background: '#0b0b0c', border: '1px solid #2a3447', borderRadius: 16, padding: '12px 16px' }}>
          <img src={art('info-card.svg')} alt="" width={16} height={16} style={{ width: 16, height: 16, flex: '0 0 16px', objectFit: 'contain', display: 'block' }} />
          <p style={{ margin: 0, flex: 1, fontSize: 13, color: '#8b9097', lineHeight: 1.35, textAlign: 'left' }}>Only add networks you trust. A malicious network can see your activity.</p>
        </div>
      </div>
      <button type="button" onClick={onSave} style={{ position: hideChrome ? 'fixed' : 'absolute', left: 16, ...(hideChrome ? { bottom: 16, zIndex: 9 } : { top: 744 }), width: 358, height: 52, borderRadius: 14, border: 'none', background: '#accafe', color: '#0c1018', fontFamily: font.sans, fontSize: 16, fontWeight: 600, cursor: 'pointer' }}>Save network</button>
      <HomeBar />
    </>
  );
}

function Back({ top, onClick }: { top: number; onClick: () => void }) {
  return (
    <button type="button" aria-label="Back" onClick={onClick} style={{ position: 'absolute', left: 18, top, width: 40, height: 40, borderRadius: 20, border: 'none', background: '#1c2025', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: 0 }}>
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

function NoteStatus() {
  const hide = useAppHidesFigmaChrome();
  if (hide) return null;
  return (
    <>
      <span style={{ position: 'absolute', left: 28, top: 13, fontSize: 15, fontWeight: 600, zIndex: 3 }}>9:41</span>
      <img src="/wallet-figma/welcome/status.svg" alt="" width={66.6} height={11.33} style={{ position: 'absolute', left: 296, top: 17, zIndex: 3 }} />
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

const pillFlow: CSSProperties = { height: 40, margin: '8px auto 0', border: 'none', borderRadius: 22, background: '#1c2025', color: '#fff', display: 'flex', alignItems: 'center', gap: 8, padding: '9px 12px 9px 14px', fontFamily: font.sans, fontSize: 14, fontWeight: 500, cursor: 'pointer' };
function chainChip(on: boolean): CSSProperties {
  return { height: 40, minWidth: 108, border: 'none', borderRadius: 20, background: on ? '#accafe' : '#1c2025', color: on ? '#0c1018' : '#fff', fontFamily: font.sans, fontSize: 14, fontWeight: 600, cursor: 'pointer' };
}
const solidFlow: CSSProperties = { width: '100%', height: 55, marginTop: 16, borderRadius: 8, border: 'none', background: '#accafe', color: '#0c1018', fontFamily: font.sans, fontSize: 16, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 };
const outlineFlow: CSSProperties = { width: '100%', height: 55, marginTop: 10, borderRadius: 8, border: '1.5px solid #2a3447', background: 'transparent', color: '#accafe', fontFamily: font.sans, fontSize: 16, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 };
const iconBtn: CSSProperties = { border: 'none', background: 'none', padding: 0, cursor: 'pointer', display: 'flex', flexShrink: 0 };
const netBtn: CSSProperties = { position: 'absolute', left: 15, width: 358, height: 72, boxSizing: 'border-box', borderRadius: 14, border: '1px solid #2a3447', color: '#fff', fontFamily: font.sans, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 12, padding: '0 13px' };
const fieldBox: CSSProperties = { width: '100%', height: 52, boxSizing: 'border-box', background: '#1c2025', borderRadius: 14, padding: '0 16px', color: '#fff', fontFamily: font.sans, fontSize: 15, outline: 'none' };
