import { useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { FigmaImg } from '@/walletFigma/icons';
import { font } from '@/walletFigma/tokens';
import { useLiveFrame } from './liveFrame';
import { useAppHidesFigmaChrome } from './appChrome';
import { useWalletNetwork } from './WalletTabs';
import { hiddenTokens, setTokenHidden } from './tokenVisibility';
import { onPasteTap } from '@/lib/readClipboard';
import { FROST_PLACEHOLDER_CSS, frostField, frostIcon, frostInput } from './LiveScroll';

const art = (name: string) => `/wallet-figma/find/${name}`;

type Go = (id: string, remember?: boolean) => void;

const SUGGESTED = [
  { name: 'Arxon', amount: '0.00 ARX', value: '$0.00', change: '+0.00%', tone: '#8b9097', icon: 'arx' as const, to: 'token-arx' },
  { name: 'Bitcoin', amount: '0.00 BTC', value: '$0.00', change: '-0.37%', tone: '#ff5c5c', icon: 'btc' as const, to: 'token-btc' },
  { name: 'Ethereum', amount: '0.00 ETH', value: '$0.00', change: '+0.66%', tone: '#3ddc84', icon: 'eth' as const, to: 'token-eth' },
];

type ManagedToken = { id: string; name: string; symbol: string; icon: 'arx' | 'btc' | 'eth' | 'usdc' | 'usdt' | 'sol'; on: boolean };

const MANAGED: ManagedToken[] = [
  { id: 'arx', name: 'Arxon', symbol: 'ARX', icon: 'arx', on: true },
  { id: 'btc', name: 'Bitcoin', symbol: 'BTC', icon: 'btc', on: true },
  { id: 'eth', name: 'Ethereum', symbol: 'ETH', icon: 'eth', on: true },
  { id: 'usdc', name: 'USD Coin', symbol: 'USDC', icon: 'usdc', on: false },
  { id: 'usdt', name: 'Tether', symbol: 'USDT', icon: 'usdt', on: false },
];

type NoteIcon = 'down' | 'up' | 'shield' | 'lock' | 'check';
type NoteTab = 'activity' | 'security';

const TODAY: { title: string; body: string; time: string; icon: NoteIcon; tab: NoteTab; unread?: boolean }[] = [
  { title: 'Received 500.00 ARX', body: 'From arx1q7…m2d9', time: '2h', icon: 'down', tab: 'activity', unread: true },
  { title: 'Private transfer confirmed', body: '25.00 ARX · Amount hidden', time: '5h', icon: 'up', tab: 'activity' },
  { title: 'Balance privacy updated', body: 'Hidden from public view', time: '5h', icon: 'shield', tab: 'security' },
];

const EARLIER: { title: string; body: string; time: string; icon: NoteIcon; tab: NoteTab }[] = [
  { title: 'New device unlocked', body: 'Face ID · iPhone', time: 'Oct 5', icon: 'lock', tab: 'security' },
  { title: 'Backup verified', body: 'Recovery phrase confirmed', time: 'Oct 4', icon: 'check', tab: 'security' },
];

export function FindScreens({ id, go, back }: { id: string; go: Go; back?: () => void }) {
  const hideChrome = useAppHidesFigmaChrome();
  const leave = () => (back ? back() : go(id === 'add-token' ? 'manage' : 'home', false));
  return (
    <div style={{ position: 'relative', width: 390, height: 844, background: '#050505', overflow: 'hidden', fontFamily: font.sans, color: '#fff' }}>
      <style>{`.find-input::placeholder{color:#8b9097}${FROST_PLACEHOLDER_CSS}`}</style>
      <Status clock={id === 'notifications' ? 'note' : 'flow'} />
      {id === 'search' && <Search go={go} leave={leave} />}
      {id === 'manage' && <Manage go={go} leave={leave} />}
      {id === 'add-token' && <AddToken go={go} leave={leave} />}
      {id === 'notifications' && <Notes leave={leave} go={go} />}
      {hideChrome ? null : (
      <div style={{ position: 'absolute', left: 8, top: 810, width: 375, height: 34, opacity: 0.25, pointerEvents: 'none' }}>
        <div style={{ position: 'absolute', left: '50%', bottom: 8, transform: 'translateX(-50%)', width: 134, height: 5, borderRadius: 100, background: '#fff' }} />
      </div>
      )}
    </div>
  );
}

function Search({ go, leave }: { go: Go; leave: () => void }) {
  const live = useLiveFrame();
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const rows = live?.app
    ? live.search(query).filter(row => row.symbol !== 'ADDR').map((row) => ({
        name: row.name,
        amount: live.hidden ? row.symbol : row.amount,
        value: live.hidden ? '••••' : row.value,
        change: row.change,
        tone: row.tone === 'up' ? '#3ddc84' : row.tone === 'down' ? '#ff5c5c' : '#8b9097',
        icon: row.icon,
        to: row.to,
      }))
    : SUGGESTED.filter((row) => !q || row.name.toLowerCase().includes(q) || row.amount.toLowerCase().includes(q));
  return (
    <>
      <button type="button" aria-label="Back" onClick={leave} style={{ ...backBtn, left: 18, top: 56 }}>
        <FigmaImg src={art('chev.svg')} width={20} height={20} />
      </button>
      <label style={{ position: 'absolute', left: 66, top: 56, width: 306, height: 44, padding: '0 14px', ...(live?.app ? frostField : { boxSizing: 'border-box', background: '#0b0b0c', border: '1px solid #accafe', borderRadius: 14, display: 'flex', alignItems: 'center', gap: 10 }) }}>
        <FigmaImg src={art('search.svg')} width={20} height={20} style={live?.app ? frostIcon : undefined} />
        <input className={live?.app ? 'find-input frost-input' : 'find-input'} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by token name or symbol" aria-label="Search by token name or symbol" style={live?.app ? { ...frostInput, fontSize: 14 } : field} />
      </label>
      <div style={{ position: 'absolute', left: 18, top: 124, width: 354, bottom: 40, overflowY: 'auto' }}>
        {rows.length > 0 && <p style={heading}>{q ? 'Results' : 'Suggested'}</p>}
        {rows.length > 0 && <div style={{ height: 8 }} />}
        {rows.map((row, index) => (
          <button key={row.name + index} type="button" onClick={() => go(row.to)} style={tokenBtn}>
            <TokenIcon kind={row.icon} />
            <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2, textAlign: 'left' }}>
              <span style={{ fontSize: 16, fontWeight: 500 }}>{row.name}</span>
              <span style={{ fontSize: 13, color: '#8b9097' }}>{row.amount}</span>
            </span>
            <span style={{ display: 'flex', flexDirection: 'column', gap: 2, textAlign: 'right' }}>
              <span style={{ fontSize: 16, fontWeight: 500 }}>{row.value}</span>
              <span style={{ fontSize: 13, color: row.tone }}>{row.change}</span>
            </span>
          </button>
        ))}
        <div style={{ height: rows.length ? 16 : 0 }} />
        {!rows.length && <p role="status" style={heading}>No matching tokens</p>}
        <button type="button" onClick={() => go('explore')} style={{ ...tokenBtn, width: 'fit-content', height:44, marginTop:10, padding: '10px 15px', background: '#192334', border: '1px solid #324663', borderRadius: 16, color: '#c5dcff' }}>Browse dApps in Explore →</button>
      </div>
    </>
  );
}

function Manage({ go, leave }: { go: Go; leave: () => void }) {
  const live = useLiveFrame();
  const net = useWalletNetwork();
  const list: ManagedToken[] = live?.app
    ? (net === 'testnet' ? live.testnetTokens : live.tokens).map((token) => ({
        id: token.symbol || token.name,
        name: token.name,
        symbol: token.symbol || token.name,
        icon: token.icon,
        on: !hiddenTokens(net).includes(token.symbol || token.name),
      }))
    : MANAGED;
  const [query, setQuery] = useState('');
  const [on, setOn] = useState<Record<string, boolean>>(() => Object.fromEntries(list.map((token) => [token.id, token.on])));
  const q = query.trim().toLowerCase();
  const tokens = list.filter((token) => !q || token.name.toLowerCase().includes(q) || token.symbol.toLowerCase().includes(q));
  const shown = tokens.filter((token) => on[token.id] ?? token.on);
  const more = tokens.filter((token) => !(on[token.id] ?? token.on));
  const toggle = (token: ManagedToken) => {
    const next = !(on[token.id] ?? token.on);
    if (live?.app) setTokenHidden(net, token.symbol, !next);
    setOn((prev) => ({ ...prev, [token.id]: next }));
  };
  return (
    <>
      <Header title="Manage tokens" leave={leave} />
      <label style={{ position: 'absolute', left: 18, top: 118, width: 354, height: 44, padding: '0 14px', ...(live?.app ? frostField : { boxSizing: 'border-box', background: '#0b0b0c', borderRadius: 14, display: 'flex', alignItems: 'center', gap: 10 }) }}>
        <FigmaImg src={art('search.svg')} width={20} height={20} style={live?.app ? frostIcon : undefined} />
        <input className={live?.app ? 'find-input frost-input' : 'find-input'} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search tokens" aria-label="Search tokens" style={live?.app ? { ...frostInput, fontSize: 14 } : field} />
      </label>
      <div style={{ position: 'absolute', left: 18, top: 178, width: 354 }}>
        {shown.length > 0 && <p style={heading}>Shown on Home</p>}
        {shown.length > 0 && <div style={{ height: 6 }} />}
        {shown.map((token) => <ManageRow key={token.id} token={token} on toggle={() => toggle(token)} />)}
        {more.length > 0 && <div style={{ height: 12 }} />}
        {more.length > 0 && <p style={heading}>More tokens</p>}
        {more.length > 0 && <div style={{ height: 6 }} />}
        {more.map((token) => <ManageRow key={token.id} token={token} on={false} toggle={() => toggle(token)} />)}
      </div>
      <button type="button" onClick={() => go('add-token')} style={secondaryBtn}>
        <FigmaImg src={art('plus.svg')} width={24} height={24} />
        Add custom token
      </button>
    </>
  );
}

function ManageRow({ token, on, toggle }: { token: ManagedToken; on: boolean; toggle: () => void }) {
  return (
    <div style={{ height: 64, display: 'flex', alignItems: 'center', gap: 12 }}>
      <TokenIcon kind={token.icon} />
      <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontSize: 16, fontWeight: 500 }}>{token.name}</span>
        <span style={{ fontSize: 13, color: '#8b9097' }}>{token.symbol}</span>
      </span>
      <span style={{ flex: 1 }} />
      <button type="button" aria-label={on ? `Hide ${token.name}` : `Show ${token.name}`} onClick={toggle} style={iconBtn}>
        <FigmaImg src={art(on ? 'toggle-on.svg' : 'toggle-off.svg')} width={on ? 46 : 48} height={28} />
      </button>
    </div>
  );
}

function validContract(raw: string) {
  const address = raw.trim();
  return /^0x[0-9a-fA-F]{40}$/.test(address) && !/^0x0{40}$/.test(address);
}

function AddToken({ go, leave }: { go: Go; leave: () => void }) {
  const live = useLiveFrame();
  const net = useWalletNetwork();
  const fieldRef = useRef<HTMLInputElement>(null);
  const [address, updateAddress] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const pending = useRef(false);
  const [saving, setSaving] = useState(false);
  function setAddress(value: string) {
    if (pending.current) return;
    updateAddress(value);
    setErr(null);
  }
  const valid = validContract(address);
  const ready = !saving && valid;
  return (
    <>
      <Header title="Add custom token" leave={leave} />
      <div style={{ position: 'absolute', left: 18, top: 124, width: 354, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Field label="Network">
          <div style={{ ...box, height: 56, display: 'flex', alignItems: 'center', gap: 10, padding: '0 16px' }}>
            <FigmaImg src={art('globe.svg')} width={18} height={18} />
            <span style={{ fontSize: 15, fontWeight: 500 }}>{live?.app ? (net === 'testnet' ? 'Arxon Testnet' : 'Ethereum') : 'Arxon Mainnet'}</span>
          </div>
        </Field>
        <Field label="Token contract address">
          <div style={{ ...box, height: 56, display: 'flex', alignItems: 'center', gap: 10, padding: '0 16px', border: '1px solid #accafe' }}>
            <input ref={fieldRef} className="find-input" value={address} onChange={(e) => setAddress(e.target.value)} aria-label="Token contract address" style={{ ...field, fontSize: 15 }} />
            <button type="button" aria-label="Paste" onPointerDown={onPasteTap((text) => setAddress(text.trim()), fieldRef)} style={iconBtn}>
              <FigmaImg src={art('paste.svg')} width={20} height={20} />
            </button>
            <button type="button" aria-label="Scan" onClick={() => {
              if (!live?.app) { go('send-qr'); return; }
              void live.scanQr().then((text) => { if (text) setAddress(text.trim()); }).catch((e: unknown) => setErr(e instanceof Error ? e.message : 'Could not scan that code'));
            }} style={iconBtn}>
              <FigmaImg src={art('scan.svg')} width={20} height={20} />
            </button>
          </div>
        </Field>
        {address.trim() && !valid && <p role="alert" style={{color:'#ff8585', margin:0}}>Enter a nonzero contract address starting with 0x followed by 40 hexadecimal characters.</p>}
        {ready && !live?.app && (
          <div style={{ display: 'flex', gap: 12 }}>
            <div style={{ ...box, width: 171, padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ fontSize: 12, color: '#8b9097' }}>Symbol</span>
              <span style={{ fontSize: 16, fontWeight: 600 }}>USDX</span>
            </div>
            <div style={{ ...box, width: 171, padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ fontSize: 12, color: '#8b9097' }}>Decimals</span>
              <span style={{ fontSize: 16, fontWeight: 600 }}>6</span>
            </div>
          </div>
        )}
        <div style={{ ...tip, background: '#0b0b0c', border: '1px solid #26272a' }}>
          <span style={infoBubble}><FigmaImg src={art('info.svg')} width={16} height={16} /></span>
          <span style={{ width: 262, fontSize: 13, color: '#8b9097', lineHeight: 1.35 }}>Anyone can create a token with any name. Only add tokens from sources you trust.</span>
        </div>
      </div>
      {err ? <p style={{ position: 'absolute', left: 22, top: 670, width: 346, margin: 0, color: '#f25252', fontSize: 12 }}>{err}</p> : null}
      <button type="button" disabled={!ready} onClick={() => {
        if (!live?.app) { go('manage'); return; }
        if (!ready || pending.current) return;
        pending.current = true;
        setSaving(true);
        setErr(null);
        void live.addToken(address.trim()).then(() => go('manage')).catch((e: unknown) => setErr(e instanceof Error ? e.message : 'Could not add that token')).finally(() => { pending.current = false; setSaving(false); });
      }} style={{ ...primaryBtn, opacity: ready ? 1 : 0.45 }}>{saving ? 'Adding…' : 'Add token'}</button>
    </>
  );
}

function noticeTime(at: number) {
  const mins = Math.max(0, Math.round((Date.now() - at) / 60000));
  if (mins < 1) return 'Now';
  if (mins < 60) return `${mins}m`;
  return `${Math.round(mins / 60)}h`;
}

function Notes({ leave, go }: { leave: () => void; go: Go }) {
  const live = useLiveFrame();
  const [tab, setTab] = useState<'all' | 'activity' | 'security'>('all');
  const txNotes = (live?.app ? live.notices : []).map((row) => ({
    title: row.title,
    body: row.status === 'processing' ? 'Going through · tap to open' : row.status === 'done' ? 'Completed' : row.body,
    time: noticeTime(row.at),
    icon: (row.status === 'done' ? 'check' : row.status === 'error' ? 'up' : 'up') as NoteIcon,
    tab: 'activity' as NoteTab,
    unread: row.status === 'processing',
    onOpen: () => go(row.resume, false),
  }));
  const recent = live?.app
    ? live.activity.flatMap(group => group.items.map(row => ({ row, day: group.day }))).slice(0, 20).map(({row, day}) => ({
        title: row.title,
        body: row.sub,
        time: day,
        onOpen: row.hash ? () => {
          if (!row.hash) return;
          void live.openTx(row.hash, { detail: 'full' });
          go(row.to || 'tx');
        } : undefined,
        icon: (row.kind === 'received' ? 'down' : row.kind === 'private' ? 'shield' : 'up') as NoteIcon,
        tab: 'activity' as NoteTab,
      }))
    : TODAY;
  const today = [...txNotes, ...recent].filter((item) => tab === 'all' || item.tab === tab);
  const earlier = live?.app ? [] : EARLIER.filter((item) => tab === 'all' || item.tab === tab);
  return (
    <>
      <button type="button" aria-label="Back" onClick={leave} style={{ ...backBtn, left: 16, top: 52 }}>
        <FigmaImg src={art('back.svg')} width={20} height={20} />
      </button>
      <p style={{ position: 'absolute', left: 70, top: 61.5, width: 250, margin: 0, textAlign: 'center', fontSize: 17, fontWeight: 600 }}>Notifications</p>
      <div style={{ position: 'absolute', left: 16, top: 108, display: 'flex', gap: 8 }}>
        {live?.app ? <button type="button" onClick={() => go('activity')} style={{ ...iconBtn, width: 'auto', color: '#accafe' }}>View full history →</button> : <>
        <Tab label="All" width={56} active={tab === 'all'} onClick={() => setTab('all')} />
        <Tab label="Activity" width={84} active={tab === 'activity'} onClick={() => setTab('activity')} />
        <Tab label="Security" width={88} active={tab === 'security'} onClick={() => setTab('security')} />
        </>}
      </div>
      {live?.app && !today.length && <p role="status" style={groupLabel(168)}>No recent activity</p>}
      {today.length > 0 && <p style={groupLabel(168)}>{live?.app ? 'RECENT' : 'TODAY'}</p>}
      {today.length > 0 && (
        <div style={{ ...noteCard, top: 192, maxHeight: 610, overflowY: 'auto' }}>
          {today.map((item, index) => <NoteRow key={`${item.title}-${index}`} item={item} last={index === today.length - 1} />)}
        </div>
      )}
      {earlier.length > 0 && <p style={groupLabel(today.length ? 440 : 168)}>EARLIER</p>}
      {earlier.length > 0 && (
        <div style={{ ...noteCard, top: today.length ? 464 : 192 }}>
          {earlier.map((item, index) => <NoteRow key={item.title} item={item} last={index === earlier.length - 1} />)}
        </div>
      )}
    </>
  );
}

function NoteRow({ item, last }: { item: { title: string; body: string; time: string; icon: NoteIcon; unread?: boolean; onOpen?: () => void }; last: boolean }) {
  return (
    <>
      <button type="button" onClick={item.onOpen} disabled={!item.onOpen} style={{ display: 'block', width: '100%', border: 'none', background: 'none', color: 'inherit', fontFamily: font.sans, textAlign: 'left', padding: 0, cursor: item.onOpen ? 'pointer' : 'default' }}>
      <div style={{ minHeight: 74, display: 'flex', alignItems: 'flex-start', gap: 12, padding: '15px 15px 12px' }}>
        <span style={{ width: 44, height: 44, borderRadius: 22, background: '#0b0b0c', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <FigmaImg src={art(noteIcon(item.icon))} width={20} height={20} />
        </span>
        <span style={{ flex: 1, minWidth: 0, paddingTop: 0 }}>
          <span style={{ display: 'block', fontSize: 15, fontWeight: 600 }}>{item.title}</span>
          <span style={{ display: 'block', marginTop: 4, fontSize: 13, color: '#8b9097' }}>{item.body}</span>
        </span>
        <span style={{ width: 52, textAlign: 'right', fontSize: 12, color: '#8b9097' }}>
          {item.time}
          {item.unread && <span style={{ display: 'block', width: 8, height: 8, borderRadius: 4, background: '#accafe', marginLeft: 'auto', marginTop: 8 }} />}
        </span>
      </div>
      </button>
      {!last && <div style={{ height: 1, background: '#26272a', margin: '0 15px' }} />}
    </>
  );
}

function noteIcon(icon: NoteIcon) {
  if (icon === 'down') return 'note-down.svg';
  if (icon === 'up') return 'note-up.svg';
  if (icon === 'shield') return 'note-shield.svg';
  if (icon === 'lock') return 'note-lock.svg';
  return 'note-check.svg';
}

function Header({ title, leave }: { title: string; leave: () => void }) {
  return (
    <>
      <button type="button" aria-label="Back" onClick={leave} style={{ ...backBtn, left: 18, top: 56 }}>
        <FigmaImg src={art('chev.svg')} width={20} height={20} />
      </button>
      <p style={{ position: 'absolute', left: 0, top: 65.5, width: 390, margin: 0, textAlign: 'center', fontSize: 17, fontWeight: 700, pointerEvents: 'none' }}>{title}</p>
    </>
  );
}

function Tab({ label, width, active, onClick }: { label: string; width: number; active: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} style={{ width, height: 34, border: 'none', borderRadius: 17, background: active ? '#accafe' : '#0b0b0c', color: active ? '#0c1018' : '#8b9097', fontFamily: font.sans, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
      {label}
    </button>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 8, width: 354 }}>
      <span style={{ fontSize: 13, fontWeight: 500, color: '#8b9097' }}>{label}</span>
      {children}
    </label>
  );
}

function Status({ clock }: { clock: 'flow' | 'note' }) {
  const hide = useAppHidesFigmaChrome();
  if (hide) return null;
  return (
    <div style={{ position: 'absolute', left: 0, top: 0, width: 390, height: 44 }}>
      <span style={{ position: 'absolute', left: clock === 'note' ? 28 : 21, top: clock === 'note' ? 13 : 14, width: clock === 'note' ? undefined : 54, textAlign: 'center', fontSize: clock === 'note' ? 15 : 14, fontWeight: 600, letterSpacing: clock === 'note' ? 0 : -0.28 }}>9:41</span>
      <img src="/wallet-figma/welcome/status.svg" alt="" width={66.6} height={11.33} style={{ position: 'absolute', left: clock === 'note' ? 296 : 288.67, top: clock === 'note' ? 17 : 17.33 }} />
    </div>
  );
}

function TokenIcon({ kind }: { kind: 'arx' | 'btc' | 'eth' | 'usdc' | 'usdt' | 'sol' }) {
  if (kind === 'arx') {
    return (
      <span style={{ width: 40, height: 40, borderRadius: 20, background: '#90b9ff', position: 'relative', overflow: 'hidden', flexShrink: 0 }}>
        <span style={{ position: 'absolute', left: 10, top: 11.5, width: 20.923, height: 16, background: '#050505', WebkitMaskImage: `url(${art('arx-mask.png')})`, maskImage: `url(${art('arx-mask.png')})`, WebkitMaskSize: '20.923px 16px', maskSize: '20.923px 16px', WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat' }} />
      </span>
    );
  }
  if (kind === 'sol') {
    return (
      <img src="/wallet-figma/welcome/sol.png" alt="" width={40} height={40} style={{ borderRadius: '50%', flexShrink: 0 }} />
    );
  }
  if (kind === 'btc') return <FigmaImg src={art('btc.svg')} width={40} height={40} />;
  if (kind === 'eth') {
    return (
      <span style={{ width: 40, height: 40, borderRadius: 20, background: '#627eeb', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <FigmaImg src={art('eth.svg')} width={15.6465} height={25} />
      </span>
    );
  }
  if (kind === 'usdt') return <img src={art('usdt.png')} alt="" width={40} height={40} style={{ borderRadius: 20, objectFit: 'cover' }} />;
  return (
    <span style={{ width: 40, height: 40, borderRadius: 20, background: '#2775ca', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      <FigmaImg src={art('usdc.svg')} width={11.7857} height={22} />
    </span>
  );
}

const backBtn: CSSProperties = { position: 'absolute', width: 40, height: 40, borderRadius: 20, border: 'none', background: '#0b0b0c', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: 0 };
const field: CSSProperties = { flex: 1, minWidth: 0, border: 'none', outline: 'none', background: 'transparent', color: '#fff', fontFamily: font.sans, fontSize: 14, fontWeight: 400 };
const heading: CSSProperties = { margin: 0, fontSize: 18, fontWeight: 700 };
const tokenBtn: CSSProperties = { width: 354, height: 64, border: 'none', background: 'none', color: '#fff', display: 'flex', alignItems: 'center', gap: 12, padding: 0, cursor: 'pointer', fontFamily: font.sans };
const tip: CSSProperties = { background: '#0b0b0c', borderRadius: 16, display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', boxSizing: 'border-box' };
const infoBubble: CSSProperties = { width: 36, height: 36, borderRadius: 18, background: '#26272a', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 };
const iconBtn: CSSProperties = { width: 40, height: 40, minWidth: 40, minHeight: 40, border: 'none', background: 'none', padding: 0, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 };
const box: CSSProperties = { background: '#0b0b0c', borderRadius: 14, boxSizing: 'border-box' };
const secondaryBtn: CSSProperties = { position: 'absolute', left: 16, top: 744, width: 358, height: 52, borderRadius: 14, border: '1px solid #26272a', background: '#0b0b0c', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontFamily: font.sans, fontSize: 16, fontWeight: 600, cursor: 'pointer' };
const primaryBtn: CSSProperties = { position: 'absolute', left: 16, top: 744, width: 358, height: 52, borderRadius: 14, border: 'none', background: '#accafe', color: '#0c1018', fontFamily: font.sans, fontSize: 16, fontWeight: 600, cursor: 'pointer' };
const noteCard: CSSProperties = { position: 'absolute', left: 16, width: 358, background: '#0b0b0c', border: '1px solid #26272a', borderRadius: 14, boxSizing: 'border-box', overflow: 'hidden' };
const groupLabel = (top: number): CSSProperties => ({ position: 'absolute', left: 24, top, margin: 0, fontSize: 12, fontWeight: 600, color: '#8b9097' });
