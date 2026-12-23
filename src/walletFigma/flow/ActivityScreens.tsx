import { readPrivacyUi } from '@/walletFigma/privacyPrefs';
import { useState, type CSSProperties } from 'react';
import { FigmaImg } from '@/walletFigma/icons';
import { font } from '@/walletFigma/tokens';
import { rememberFromActivity, tabTarget, vaultEntry } from './VaultScreens';
import { pickWalletTab, useWalletNetwork, WALLET_TAB_CLEAR, WalletTabs } from './WalletTabs';
import { useLiveFrame, type LiveActivity } from './liveFrame';
import { useAppHidesFigmaChrome } from './appChrome';
import { txExplorerUrl, openExternal } from './openExternal';
import { usePullRefresh } from './pullRefresh';
import { isMainnetActivity, TestnetHistory } from './TestnetHistory';
import { briefAddr } from './briefAddr';
import { BackChip, LiveHead, LiveScroll, liveGhost, livePrimary, sheetGlass } from './LiveScroll';
import { copyAddress } from './copyFlash';

const art = (name: string) => `/wallet-figma/activity/${name}`;
type Go = (id: string, remember?: boolean) => void;
type Kind = 'received' | 'sent' | 'swap' | 'private' | 'vault';

type Row = {
  title: string;
  sub: string;
  amount: string;
  fiat: string;
  kind: Kind;
  token: string;
  tint?: string;
  to?: string;
};

const ROWS: { day: string; age: number; items: Row[] }[] = [
  {
    day: 'Today',
    age: 0,
    items: [
      { title: 'Received ARX', sub: 'From arx9f2…k4m1 · 10:42 AM', amount: '+250.00 ARX', fiat: '$25.00', kind: 'received', token: 'ARX', tint: '#3ddc84', to: 'tx' },
      { title: 'Sent USDT', sub: 'To arx1c4…m9d2 · 09:15 AM', amount: '-40.00 USDT', fiat: '$40.00', kind: 'sent', token: 'USDT', to: 'tx' },
    ],
  },
  {
    day: 'Yesterday',
    age: 1,
    items: [
      { title: 'Swapped ETH to ARX', sub: '6:30 PM', amount: '+120.00 ARX', fiat: '$12.00', kind: 'swap', token: 'ARX', tint: '#3ddc84', to: 'tx' },
      { title: 'Sent ARX', sub: 'Private transfer · 11:05 AM', amount: '500.00 ARX', fiat: 'Private', kind: 'private', token: 'ARX', to: 'receipt' },
    ],
  },
  {
    day: 'Oct 5',
    age: 14,
    items: [
      { title: 'Sent ARX', sub: 'To arx1m3…p8w6 · 4:20 PM', amount: '-75.00 ARX', fiat: '$7.50', kind: 'sent', token: 'ARX', to: 'tx' },
      { title: 'Received BTC', sub: 'From arx5t7…c2n9 · 9:02 AM', amount: '+0.0021 BTC', fiat: '$187.60', kind: 'received', token: 'BTC', tint: '#3ddc84', to: 'tx' },
    ],
  },
];

const VAULT_ROWS: Row[] = [
  { title: 'Moved to Home', sub: 'Vault → Home · 11:35 AM', amount: '500.00 ARX', fiat: '$210.00', kind: 'vault', token: 'ARX', to: 'tx-vault' },
  { title: 'Moved to Vault', sub: 'Home → Vault · 11:02 AM', amount: '1,000.00 ARX', fiat: '$420.00', kind: 'vault', token: 'ARX', to: 'tx-vault' },
];

const TYPES = ['All', 'Sent', 'Received', 'Swaps', 'Private', 'Vault moves', 'Shield', 'Unshield'];
const TOKENS = ['All tokens', 'ARX', 'BTC', 'ETH', 'SOL', 'USDT', 'USDC'];
const DATES = ['Any time', 'Last 7 days', 'Last 30 days'];
const QUICK = ['All', 'Sent', 'Received', 'Swaps'];
const SCREENS = new Set(['activity-empty', 'activity', 'tx', 'activity-filter', 'activity-vault', 'tx-vault', 'activity-filtered', 'activity-none']);

export function isActivityScreen(id: string) {
  return SCREENS.has(id);
}

export function ActivityScreens({ id, go, back }: { id: string; go: Go; back?: () => void }) {
  const net = useWalletNetwork();
  const [type, setType] = useState(id === 'activity-vault' ? 'Vault moves' : net === 'testnet' ? 'Testnet' : 'All');
  const [token, setToken] = useState('All tokens');
  const [date, setDate] = useState('Any time');
  const [draft, setDraft] = useState({ type: 'All', token: 'All tokens', date: 'Any time' });
  const [refreshing, setRefreshing] = useState(false);
  const [refreshed, setRefreshed] = useState(false);
  const live = useLiveFrame();
  const empty = live?.app
    ? live.activity.length === 0 && id !== 'activity-vault' && id !== 'activity-filtered' && id !== 'tx' && id !== 'tx-vault'
    : id === 'activity-empty';
  if (net === 'mainnet') rememberFromActivity(empty);
  const leave = () => (back ? back() : go(empty ? 'home' : 'activity', false));

  function openFilter() {
    setDraft({ type, token, date });
    go('activity-filter');
  }

  function apply() {
    setType(draft.type);
    setToken(draft.token);
    setDate(draft.date);
    if (draft.type === 'Vault moves') {
      const noMatch = draft.token !== 'All tokens' && draft.token !== 'ARX';
      go(noMatch ? 'activity-none' : 'activity-filtered', false);
      return;
    }
    go('activity', false);
  }

  function clear() {
    setType('All');
    setToken('All tokens');
    setDate('Any time');
    go('activity', false);
  }

  async function refreshHistory() {
    setRefreshing(true);
    setRefreshed(false);
    try {
      await live?.refresh?.();
      setRefreshed(true);
    } finally {
      setRefreshing(false);
    }
  }

  const testnetLive = !!live?.app && net === 'testnet' && id !== 'tx' && id !== 'tx-vault';
  const showSheet = id === 'activity-filter';
  const vaultList = id === 'activity-filtered' || id === 'activity-vault';
  const none = id === 'activity-none';
  const groups = vaultList
    ? [{ day: 'Today', age: 0, items: (live?.app ? live.activity.flatMap((g) => g.items).filter((row) => row.kind === 'vault') : VAULT_ROWS) }]
    : live?.app
      ? filterLive(live.activity, type, token, date)
      : filterRows(type, token, date);
  const filteredBlank = !empty && !none && !vaultList && groups.length === 0;
  const frame = { position: 'relative' as const, width: 390, height: 844, background: '#050505', overflow: 'hidden', fontFamily: font.sans, color: '#fff' };

  if (live?.app && id !== 'tx' && id !== 'tx-vault') {
    const history = filterLive(live.activity, type, token, date);
    return (
      <div style={frame}>
        <LiveHistory
          go={go}
          onBack={leave}
          history={history}
          type={type}
          setType={setType}
          refreshing={refreshing}
          refreshed={refreshed}
          onRefresh={() => void refreshHistory()}
          onFilter={openFilter}
          showSheet={showSheet}
          draft={draft}
          setDraft={setDraft}
          onClose={() => go('activity', false)}
          onReset={() => { setDraft({ type: 'All', token: 'All tokens', date: 'Any time' }); clear(); }}
          onApply={apply}
        />
      </div>
    );
  }

  return (
    <div style={{ position: 'relative', width: 390, height: 844, background: '#050505', overflow: 'hidden', fontFamily: font.sans, color: '#fff' }}>
      {id === 'tx' || id === 'tx-vault' ? (
        <Detail id={id} go={go} leave={leave} />
      ) : (
        <>
          <PhoneStatus />
          <Header onFilter={testnetLive ? undefined : openFilter} onRefresh={() => void live?.refresh?.()} title={testnetLive ? 'Testnet history' : 'Activity'} />
          {testnetLive ? (
            <div className="arxon-token-scroll" style={{ position: 'absolute', left: 18, top: 118, width: 354, bottom: 0, overflowY: 'auto', WebkitOverflowScrolling: 'touch', touchAction: 'pan-y', paddingBottom: WALLET_TAB_CLEAR, boxSizing: 'border-box' }}>
              <TestnetHistory go={go} />
            </div>
          ) : vaultList || none ? (
            <button type="button" onClick={clear} style={{ ...chip, position: 'absolute', left: 18, top: 122, background: '#accafe', color: '#0c1018', fontWeight: 600 }}>Vault moves  ✕</button>
          ) : (
            <div style={{ position: 'absolute', left: 18, top: 122, display: 'flex', gap: 10 }}>
              {QUICK.map((label) => (
                <button key={label} type="button" onClick={() => setType(label)} style={{ ...chip, background: type === label ? '#accafe' : '#181818', color: type === label ? '#0c1018' : '#fff', fontWeight: type === label ? 600 : 500 }}>{label}</button>
              ))}
            </div>
          )}
          {!testnetLive && empty && <Empty title="No activity yet" body="Your sent, received and swapped transactions will show up here." action="Fund your wallet" onAction={() => go('receive')} />}
          {!testnetLive && none && <Empty title="No Vault moves" body="Moves between Home and your Vault will show up here." action="Clear filter" onAction={clear} />}
          {!testnetLive && filteredBlank && <Empty title="No activity yet" body="Nothing in this range. Try another date or token." action="Clear filter" onAction={clear} />}
          {!testnetLive && !empty && !none && !filteredBlank && <List groups={groups} go={go} onOpen={(hash) => { if (hash) void live?.openTx(hash, { detail: 'full' }); }} onRefresh={() => live?.refresh?.()} />}
          <Tabs go={go} here={empty ? 'activity-empty' : vaultList ? 'activity-filtered' : none ? 'activity-none' : 'activity'} />
          {showSheet && (
            <Filter draft={draft} setDraft={setDraft} onClose={leave} onReset={() => { setDraft({ type: 'All', token: 'All tokens', date: 'Any time' }); clear(); }} onApply={apply} />
          )}
        </>
      )}
    </div>
  );
}

const HIST_CHIPS = [...TYPES.map(t => t === 'Vault moves' ? 'Shared Vault' : t), 'Mainnet', 'Testnet'];

function LiveHistory({ go, onBack, history, type, setType, refreshing, refreshed, onRefresh, onFilter, showSheet, draft, setDraft, onClose, onReset, onApply }: {
  go: Go;
  onBack?: () => void;
  history: LiveActivity[];
  type: string;
  setType: (v: string) => void;
  refreshing: boolean;
  refreshed: boolean;
  onRefresh: () => void;
  onFilter: () => void;
  showSheet: boolean;
  draft: { type: string; token: string; date: string };
  setDraft: (v: { type: string; token: string; date: string }) => void;
  onClose: () => void;
  onReset: () => void;
  onApply: () => void;
}) {
  const live = useLiveFrame();
  const chip = type === 'Vault moves' ? 'Shared Vault' : type;
  const rows = history.flatMap(group => group.items.map(item => ({
    ...item, day: group.day, net: isMainnetActivity(item) ? 'mainnet' : 'testnet',
  })));
  function pickChip(label: string) {
    setType(label === 'Shared Vault' ? 'Vault moves' : label);
  }
  return (
    <>
      <PhoneStatus />
      <Header onFilter={onFilter} onRefresh={onRefresh} title="History" spinning={refreshing} onBack={onBack} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: 'max(108px, calc(56px + env(safe-area-inset-top, 0px)))', height: 48, padding: '0 16px', boxSizing: 'border-box' }}>
        <div className="arxon-token-scroll" style={{ display: 'flex', gap: 8, overflowX: 'auto', WebkitOverflowScrolling: 'touch', paddingBottom: 6 }}>
          {HIST_CHIPS.map((label) => {
            const on = chip === label;
            return (
              <button
                key={label}
                aria-pressed={on}
                type="button"
                onClick={() => pickChip(label)}
                style={{
                  flexShrink: 0,
                  height: 36,
                  padding: '0 16px',
                  border: on ? 'none' : '1px solid rgba(255,255,255,0.10)',
                  borderRadius: 18,
                  background: on ? '#accafe' : 'rgba(10,12,16,0.88)',
                  color: on ? '#0c1018' : '#fff',
                  fontFamily: font.sans,
                  fontSize: 13,
                  fontWeight: on ? 600 : 500,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>
      <div className="arxon-token-scroll" style={{ position: 'absolute', left: 16, top: 'max(164px, calc(112px + env(safe-area-inset-top, 0px)))', width: 358, bottom: 0, overflowY: 'auto', WebkitOverflowScrolling: 'touch', touchAction: 'pan-y', display: 'flex', flexDirection: 'column', gap: 8, paddingBottom: WALLET_TAB_CLEAR, boxSizing: 'border-box' }}>
        {refreshing ? <p style={{ margin: 0, fontSize: 12, color: '#accafe' }}>Refreshing…</p> : null}
        {!refreshing && refreshed ? <p style={{ margin: 0, fontSize: 12, color: '#8b9097' }}>Activity updated</p> : null}
        {rows.length === 0 ? (
          <p style={emptyCopy}>Nothing in this filter yet.</p>
        ) : rows.map((row) => {
          const inbound = row.kind === 'received';
          const tone = inbound ? '#3ddc84' : row.amount.trim().startsWith('-') ? '#f25252' : '#fff';
          return (
            <button
              disabled={!row.hash}
              key={`${row.hash ?? row.title}-${row.sub}-${row.net}`}
              type="button"
              onClick={() => {
                if (row.hash) void live?.openTx(row.hash, { detail: 'full' });
                go(row.to || 'tx');
              }}
              style={histCard}
            >
              <span style={{ ...kindMark, background: inbound ? 'rgba(61,220,132,0.16)' : row.kind === 'private' || row.kind === 'vault' || row.kind === 'swap' ? 'rgba(172,202,254,0.14)' : 'rgba(255,92,92,0.12)' }}>
                <Icon kind={row.kind} />
              </span>
              <span style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                <span style={{ display: 'block', fontSize: 15, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{row.title}</span>
                <span style={{ display: 'block', marginTop: 3, fontSize: 12, color: '#8b9097', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{row.day} · {row.sub}</span>
              </span>
              <span style={{ textAlign: 'right', flexShrink: 0, maxWidth: 120 }}>
                <span style={{ display: 'block', fontSize: 15, fontWeight: 700, color: tone, overflowWrap: 'anywhere', fontVariantNumeric: 'tabular-nums' }}>{readPrivacyUi().hideActivity ? '••••' : row.amount}</span>
                <span style={{ display: 'block', marginTop: 3, fontSize: 11, color: '#8b9097' }}>{row.net === 'testnet' ? 'Arxon Testnet' : readPrivacyUi().hideActivity ? 'Mainnet' : row.fiat || 'Mainnet'}</span>
              </span>
            </button>
          );
        })}
        <div aria-hidden style={{ height: 24, flexShrink: 0 }} />
      </div>
      <Tabs go={go} here="activity" />
      {showSheet ? <Filter draft={draft} setDraft={setDraft} onClose={onClose} onReset={onReset} onApply={onApply} /> : null}
    </>
  );
}

function RefreshGlyph({ spinning }: { spinning?: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" style={{ transform: spinning ? 'rotate(180deg)' : undefined, transition: 'transform 0.3s linear' }}>
      <path d="M14.5 9A5.5 5.5 0 1 1 9 3.5" fill="none" stroke={spinning ? '#accafe' : '#8c8f99'} strokeWidth="1.8" strokeLinecap="round" />
      <path d="M9 1.5v4h3.4" fill="none" stroke={spinning ? '#accafe' : '#8c8f99'} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function filterLive(groups: LiveActivity[], type: string, token: string, date = 'Any time') {
  const kind = type === 'Sent' ? 'sent' : type === 'Received' ? 'received' : type === 'Swaps' ? 'swap' : type === 'Private' ? 'private' : type === 'Vault moves' ? 'vault' : '';
  const maxAge = date === 'Last 7 days' ? 7 : date === 'Last 30 days' ? 30 : 10000;
  return groups
    .filter((group) => group.age < maxAge)
    .map((group) => ({
      ...group,
      items: group.items.filter((row) => {
        if (row.place === 'vault' && !['Vault moves','Private','Shield','Unshield'].includes(type)) return false;
        const typeOk = type === 'Vault moves' ? row.place === 'vault' : type === 'Mainnet' ? isMainnetActivity(row)
          : type === 'Testnet' ? !isMainnetActivity(row)
          : type === 'Shield' ? row.model === 'shield'
          : type === 'Unshield' ? row.model === 'unshield'
          : type === 'Private' ? row.model === 'private' || row.kind === 'private'
          : !kind || row.kind === kind || (kind === 'sent' && row.kind === 'private');
        const tokenOk = token === 'All tokens' || row.token === token || row.token === `t${token}`;
        return typeOk && tokenOk;
      }),
    }))
    .filter((group) => group.items.length);
}

function filterRows(type: string, token: string, date = 'Any time') {
  const kind = type === 'Sent' ? 'sent' : type === 'Received' ? 'received' : type === 'Swaps' ? 'swap' : type === 'Private' ? 'private' : '';
  const maxAge = date === 'Last 7 days' ? 7 : date === 'Last 30 days' ? 30 : 10000;
  return ROWS.filter((group) => group.age < maxAge).map((group) => ({
    ...group,
    items: group.items.filter((row) => {
      const typeOk = !kind || row.kind === kind || (kind === 'sent' && row.kind === 'private');
      const tokenOk = token === 'All tokens' || row.token === token;
      return typeOk && tokenOk;
    }),
  })).filter((group) => group.items.length);
}

function Header({ onFilter, onRefresh, title = 'Activity', spinning = false, onBack }: { onFilter?: () => void; onRefresh?: () => void; title?: string; spinning?: boolean; onBack?: () => void }) {
  const hide = useAppHidesFigmaChrome();
  return (
    <div style={{ position: 'absolute', left: 18, top: hide ? 'max(12px, env(safe-area-inset-top, 0px))' : 58, width: 354, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
      {onBack ? <BackChip onBack={onBack} /> : null}
      <p style={{ margin: 0, flex: 1, fontSize: onBack ? 22 : 26, fontWeight: 700, minWidth: 0 }}>{title}</p>
      <div style={{ display: 'flex', gap: 8 }}>
        {onRefresh ? (
          <button type="button" aria-label="Refresh" onClick={onRefresh} style={round}>
            <RefreshGlyph spinning={spinning} />
          </button>
        ) : null}
        {onFilter ? <button type="button" aria-label="Filter" onClick={onFilter} style={round}><FigmaImg src={art('filter.svg')} width={20} height={20} /></button> : null}
      </div>
    </div>
  );
}

function List({ groups, go, onOpen, onRefresh }: { groups: { day: string; items: (Row & { hash?: string })[] }[]; go: Go; onOpen?: (hash?: string) => void; onRefresh?: () => Promise<void> | void }) {
  const pull = usePullRefresh(() => onRefresh?.());
  return (
    <div style={{ position: 'absolute', left: 18, top: 176, width: 354, bottom: 0, overflow: 'auto', paddingBottom: WALLET_TAB_CLEAR, boxSizing: 'border-box' }} onTouchStart={pull.onTouchStart} onTouchMove={pull.onTouchMove} onTouchEnd={pull.onTouchEnd}>
      {groups.map((group) => (
        <div key={group.day}>
          <p style={{ margin: '6px 0 4px', fontSize: 13, fontWeight: 500, color: '#8b9097' }}>{group.day}</p>
          {group.items.map((row) => (
            <button key={row.title + row.sub} type="button" onClick={() => {
              onOpen?.(row.hash);
              go(row.to || 'tx');
            }} style={rowBtn}>
              <span style={iconWrap}><Icon kind={row.kind} /></span>
              <span style={{ flex: 1, textAlign: 'left', minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 16, fontWeight: 500 }}>{row.title}</span>
                <span style={{ display: 'block', marginTop: 2, fontSize: 13, color: '#8b9097' }}>{row.sub}</span>
              </span>
              <span style={{ textAlign: 'right' }}>
                <span style={{ display: 'block', fontSize: 16, fontWeight: 500, color: row.tint || '#fff' }}>{readPrivacyUi().hideActivity ? '••••' : row.amount}</span>
                <span style={{ display: 'block', marginTop: 2, fontSize: 13, color: '#8b9097' }}>{row.fiat}</span>
              </span>
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

function Icon({ kind }: { kind: Kind }) {
  if (kind === 'received') return <FigmaImg src={art('down.svg')} width={24} height={24} />;
  if (kind === 'swap') return <FigmaImg src={art('swap.svg')} width={24} height={24} />;
  if (kind === 'private') return <FigmaImg src="/wallet-figma/send/shield-sm.svg" width={16} height={16} />;
  if (kind === 'vault') return <FigmaImg src={art('vault.svg')} width={24} height={24} />;
  return <FigmaImg src={art('up.svg')} width={24} height={24} />;
}

function Empty({ title, body, action, onAction }: { title: string; body: string; action: string; onAction: () => void }) {
  return (
    <div style={{ position: 'absolute', left: 60, top: 270, width: 270, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
      <span style={{ width: 88, height: 88, borderRadius: 44, background: '#1c2025', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <FigmaImg src={art('clock.svg')} width={38} height={38} />
      </span>
      <p style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>{title}</p>
      <p style={{ margin: 0, fontSize: 14, color: '#8b9097', textAlign: 'center', lineHeight: 1.35 }}>{body}</p>
      <button type="button" onClick={onAction} style={{ border: 'none', background: '#accafe', color: '#0c1018', borderRadius: 8, padding: '13px 24px', fontFamily: font.sans, fontSize: 15, fontWeight: 600, cursor: 'pointer' }}>{action}</button>
    </div>
  );
}

function Detail({ id, go, leave }: { id: string; go: Go; leave: () => void }) {
  const live = useLiveFrame();
  const net = useWalletNetwork();
  const inspect = live?.app ? live.inspect : null;
  const loading = !!live?.app && !inspect;
  const vault = inspect ? inspect.vault : id === 'tx-vault';
  const rows = inspect
    ? inspect.rows
      .filter(([label]) => !['Hash', 'Status', 'Amount'].includes(label))
      .map(([label, value]): [string, string] => [label, label === 'To' && inspect.fullTo ? briefAddr(inspect.fullTo) : label === 'From' && inspect.fullFrom ? briefAddr(inspect.fullFrom) : value])
    : loading
    ? [['Status', 'Loading…']]
    : vault
    ? [['Date', 'Oct 7, 2026 · 11:02 AM'], ['From', 'Home'], ['To', 'Vault'], ['Amount', '1,000.00 ARX'], ['Network fee', '0.0004 ARX'], ['Privacy', 'Private']]
    : [['Date', 'Oct 7, 2026 · 4:12 PM'], ['To', 'arx1q8x4…t7c2'], ['From', 'Account 01'], ['Network', 'Arxon Mainnet'], ['Network fee', '0.0004 ARX'], ['Privacy', 'Private']];
  const title = inspect?.title ?? (loading ? 'Transaction' : vault ? 'Moved to Vault' : 'Sent privately');
  const amount = inspect?.amount ?? (loading ? '—' : vault ? '1,000.00 ARX' : '25.00 ARX');
  const fiat = inspect?.fiat ?? (loading ? '' : vault ? '$420.00' : '≈ $10.50');
  const status = inspect?.status ?? (loading ? 'Pending' : 'Successful');
  const hash = inspect?.hash ?? (loading ? '' : '0x7f3a…c91e');
  const hashLabel = inspect ? inspect.hash : loading ? '—' : '0x7f3a…c91e';
  const receiptCta = vault ? 'View vault receipt' : inspect?.privateReceipt ? 'View private receipt' : 'View receipt';

  function explorer() {
    if (!live?.app) {
      go('activity');
      return;
    }
    if (!hash) return;
    const row = live.activity.flatMap((group) => group.items).find((item) => item.hash === hash);
    void openExternal(txExplorerUrl(hash, row?.network));
  }
  if (live?.app) {
    return (
      <LiveScroll>
        <LiveHead title="Transaction" onBack={leave} />
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <div style={{ width: 72, height: 72, borderRadius: 36, background: '#1c2025', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Icon kind={vault ? 'vault' : inspect?.privateReceipt ? 'private' : title.startsWith('Received') ? 'received' : title.startsWith('Swap') ? 'swap' : 'sent'} />
          </div>
          <p style={{ margin: '16px 0 0', textAlign: 'center', fontSize: 20, fontWeight: 700, padding: '0 12px' }}>{title}</p>
          <p style={{ margin: '6px 0 0', textAlign: 'center', fontSize: 28, fontWeight: 700, padding: '0 12px', wordBreak: 'break-word', lineHeight: 1.2 }}>{amount}</p>
          {fiat ? <p style={{ margin: '6px 0 0', textAlign: 'center', fontSize: 14, color: '#8b9097' }}>{fiat}</p> : null}
          <span style={{ marginTop: 12, minHeight: 28, borderRadius: 14, background: status === 'Successful' ? '#12301f' : status === 'Failed' ? '#321719' : '#1c2025', color: status === 'Successful' ? '#3ddc97' : status === 'Failed' ? '#ff999b' : '#d3dbea', fontSize: 12, fontWeight: 600, display: 'inline-flex', alignItems: 'center', padding: '0 14px' }}>{status}</span>
        </div>
        <div style={{ marginTop: 16, padding: '4px 16px', ...sheetGlass, borderRadius: 22 }}>
          {rows.map(([label, value], index) => (
            <div key={label} style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '10px 0', fontSize: 14, borderTop: index ? '1px solid #2a3447' : 'none' }}>
              <span style={{ flex: '0 0 108px', color: '#8b9097' }}>{label}</span>
              <span style={{ flex: 1, textAlign: 'right', fontWeight: 500, wordBreak: 'break-word', color: label === 'Privacy' ? '#accafe' : '#fff' }}>{value}</span>
            </div>
          ))}
        </div>
        <button type="button" onClick={() => void copyAddress(hash, 'Copied')} style={{ marginTop: 12, width: '100%', boxSizing: 'border-box', background: '#0b0b0c', border: '1px solid #2a3447', borderRadius: 14, color: '#fff', fontFamily: font.sans, textAlign: 'left', padding: '12px 15px', cursor: 'pointer', minHeight: 56, position: 'relative' }}>
          <span style={{ display: 'block', fontSize: 12, color: '#8b9097' }}>Transaction hash</span>
          <span style={{ display: 'block', marginTop: 2, paddingRight: 28, fontSize: 13, fontWeight: 500, wordBreak: 'break-all', lineHeight: 1.35 }}>{hashLabel}</span>
          <span style={{ position: 'absolute', right: 15, top: 18 }}><FigmaImg src={art('copy.svg')} width={20} height={20} /></span>
        </button>
        <button type="button" disabled={loading || !hash} onClick={() => go('receipt')} style={{ ...livePrimary, marginTop: 16 }}>{receiptCta}</button>
        <button type="button" disabled={!hash} onClick={explorer} style={{ ...liveGhost, marginTop: 10 }}>View on explorer</button>
      </LiveScroll>
    );
  }
  return (
    <>
      <NoteStatus />
      <button type="button" aria-label="Back" onClick={leave} style={{ ...round, position: 'absolute', left: 16, top: 52 }}>
        <FigmaImg src="/wallet-figma/find/back.svg" width={20} height={20} />
      </button>
      <p style={{ position: 'absolute', left: 70, top: 61.5, width: 250, margin: 0, textAlign: 'center', fontSize: 17, fontWeight: 600 }}>Transaction</p>
      <div style={{ position: 'absolute', left: 145, top: 112, width: 100, height: 100, borderRadius: 50, boxSizing: 'border-box', background: '#0b0b0c', border: '1px solid #2a3447', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span style={{ width: 60, height: 60, borderRadius: 30, background: '#1c2025', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <FigmaImg src={art('out.svg')} width={20} height={20} />
        </span>
      </div>
      <p style={{ position: 'absolute', left: 16, top: 228, width: 358, margin: 0, textAlign: 'center', fontSize: 20, fontWeight: 700 }}>{title}</p>
      <p style={{ position: 'absolute', left: 16, top: 258, width: 358, margin: 0, textAlign: 'center', fontSize: 32, fontWeight: 700 }}>{amount}</p>
      <p style={{ position: 'absolute', left: 16, top: 300, width: 358, margin: 0, textAlign: 'center', fontSize: 14, color: '#8b9097' }}>{fiat}</p>
      <span style={{ position: 'absolute', left: 150, top: 332, width: 90, height: 28, borderRadius: 14, background: '#12301f', color: '#3ddc97', fontSize: 12, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{status}</span>
      <div style={{ position: 'absolute', left: 16, top: 380, width: 358, boxSizing: 'border-box', background: '#1c2025', border: '1px solid #2a3447', borderRadius: 14, padding: '8px 15px' }}>
        {rows.map(([label, value], index) => (
          <div key={label}>
            {index > 0 && <div style={{ height: 1, background: '#2a3447' }} />}
            <div style={{ height: 36, display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 14 }}>
              <span style={{ color: '#8b9097' }}>{label}</span>
              <span style={{ fontWeight: 500, color: label === 'Privacy' ? '#accafe' : '#fff' }}>{value}</span>
            </div>
          </div>
        ))}
      </div>
      <button type="button" onClick={() => void copyAddress(hash, 'Copied')} style={{ position: 'absolute', left: 16, top: 636, width: 358, height: 56, boxSizing: 'border-box', background: '#0b0b0c', border: '1px solid #2a3447', borderRadius: 14, color: '#fff', fontFamily: font.sans, textAlign: 'left', padding: '9px 15px', cursor: 'pointer' }}>
        <span style={{ display: 'block', fontSize: 12, color: '#8b9097' }}>Transaction hash</span>
        <span style={{ display: 'block', marginTop: 2, fontSize: 14, fontWeight: 500 }}>{hashLabel}</span>
        <span style={{ position: 'absolute', right: 15, top: 17 }}><FigmaImg src={art('copy.svg')} width={20} height={20} /></span>
      </button>
      <button type="button" onClick={() => go(vault ? 'activity-vault' : 'receipt')} style={{ ...barBtn, top: 708, background: '#accafe', color: '#0c1018', border: 'none' }}>{vault ? 'Back to Activity' : 'View private receipt'}</button>
      {!vault && <button type="button" onClick={explorer} style={{ ...barBtn, top: 770, background: 'transparent', color: '#fff', border: '1px solid #2a3447' }}>View on explorer</button>}
    </>
  );
}

function Filter({ draft, setDraft, onClose, onReset, onApply }: {
  draft: { type: string; token: string; date: string };
  setDraft: (v: { type: string; token: string; date: string }) => void;
  onClose: () => void;
  onReset: () => void;
  onApply: () => void;
}) {
  const live = useLiveFrame();
  const groups: [string, string, string[]][] = [['Type', 'type', TYPES], ['Token', 'token', TOKENS], ['Date', 'date', DATES]];
  const sheet: CSSProperties = live?.app
    ? { position: 'absolute', left: 0, right: 0, bottom: 0, height: 'auto', maxHeight: '78%', display: 'flex', flexDirection: 'column', boxSizing: 'border-box', background: '#0b0b0c', border: '1px solid #2a3447', borderBottom: 'none', borderRadius: '24px 24px 0 0', padding: '10px 16px 0', zIndex: 12, overflow: 'hidden' }
    : { position: 'absolute', left: 0, top: 383, width: 390, bottom: 0, display: 'flex', flexDirection: 'column', boxSizing: 'border-box', background: '#0b0b0c', border: '1px solid #2a3447', borderBottom: 'none', borderRadius: '24px 24px 0 0', padding: '10px 16px 0', zIndex: 12, overflow: 'hidden' };
  return (
    <>
      <button type="button" aria-label="Close" onClick={onClose} style={{ position: 'absolute', inset: 0, border: 'none', background: 'rgba(0,0,0,0.6)', padding: 0, cursor: 'pointer', zIndex: 11 }} />
      <div style={sheet}>
        <div style={{ width: 36, height: 4, borderRadius: 2, background: '#5c5f64', margin: '0 auto', flexShrink: 0 }} />
        <p style={{ margin: '14px 0 0', fontSize: 20, fontWeight: 700, flexShrink: 0 }}>Filter activity</p>
        <div className="arxon-token-scroll" style={{ flex: 1, minHeight: 0, overflowY: 'auto', WebkitOverflowScrolling: 'touch', touchAction: 'pan-y', marginTop: 4, paddingBottom: 8 }}>
        {groups.map(([label, key, options]) => (
          <div key={label} style={{ marginTop: 14 }}>
            <p style={{ margin: '0 0 10px', fontSize: 13, fontWeight: 500, color: '#8b9097' }}>{label}</p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {options.map((option) => {
                const on = draft[key as 'type'] === option;
                return (
                  <button key={option} type="button" onClick={() => setDraft({ ...draft, [key]: option })} style={{ minHeight: 40, padding: '0 14px', borderRadius: 16, border: on ? '1px solid #accafe' : '1px solid transparent', background: on ? '#accafe' : '#19191b', color: on ? '#050505' : '#d0d1d5', fontFamily: font.sans, fontSize: 13, fontWeight: 500, cursor: 'pointer' }}>{option}</button>
                );
              })}
            </div>
          </div>
        ))}
        </div>
        <div style={{ display: 'flex', gap: 12, flexShrink: 0, padding: '12px 0 calc(16px + env(safe-area-inset-bottom, 0px))' }}>
          <button type="button" onClick={onReset} style={{ ...barBtn, position: 'relative', left: 0, top: 0, width: 173, background: '#0b0b0c', color: '#fff', border: '1px solid #2a3447' }}>Reset</button>
          <button type="button" onClick={onApply} style={{ ...barBtn, position: 'relative', left: 0, top: 0, width: 173, background: '#accafe', color: '#0c1018', border: 'none' }}>Apply</button>
        </div>
      </div>
    </>
  );
}

function Tabs({ go, here }: { go: Go; here: string }) {
  const net = useWalletNetwork();
  return (
    <WalletTabs
      active={null}
      onSelect={(tab) => {
        pickWalletTab(net, tab, go, {
          home: tabTarget('home'),
          vault: net === 'testnet' ? vaultEntry('vault') : tabTarget('vault'),
          history: here,
        });
      }}
    />
  );
}

function PhoneStatus() {
  const hide = useAppHidesFigmaChrome();
  if (hide) return null;
  return (
    <>
      <span style={{ position: 'absolute', left: 21, top: 14, width: 54, textAlign: 'center', fontSize: 14, fontWeight: 600, letterSpacing: -0.28 }}>9:41</span>
      <img src="/wallet-figma/welcome/status.svg" alt="" width={66.6} height={11.33} style={{ position: 'absolute', left: 288.67, top: 17.33 }} />
    </>
  );
}

function NoteStatus() {
  const hide = useAppHidesFigmaChrome();
  if (hide) return null;
  return (
    <>
      <span style={{ position: 'absolute', left: 28, top: 13, fontSize: 15, fontWeight: 600 }}>9:41</span>
      <img src="/wallet-figma/welcome/status.svg" alt="" width={66.6} height={11.33} style={{ position: 'absolute', left: 296, top: 17 }} />
    </>
  );
}

const round: CSSProperties = { width: 40, height: 40, borderRadius: 20, border: 'none', background: '#1c2025', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: 0 };
const chip: CSSProperties = { border: 'none', borderRadius: 30, minHeight: 40, padding: '10px 18px', fontFamily: font.sans, fontSize: 14, cursor: 'pointer' };
const rowBtn: CSSProperties = { width: '100%', height: 64, border: 'none', background: 'none', color: '#fff', fontFamily: font.sans, display: 'flex', alignItems: 'center', gap: 12, padding: 0, cursor: 'pointer' };
const iconWrap: CSSProperties = { width: 40, height: 40, borderRadius: 20, background: '#1c2025', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 };
const barBtn: CSSProperties = { position: 'absolute', left: 16, width: 358, height: 52, borderRadius: 14, fontFamily: font.sans, fontSize: 16, fontWeight: 600, cursor: 'pointer' };
const sectionTitle: CSSProperties = { margin: '0 0 8px', fontSize: 13, fontWeight: 700, letterSpacing: 0.4, color: '#accafe' };
const emptyCopy: CSSProperties = { margin: 0, fontSize: 13, color: '#8b9097', lineHeight: 1.4 };
const histRow: CSSProperties = { width: '100%', border: 'none', background: '#1c2025', color: '#fff', borderRadius: 12, padding: '10px 12px', marginTop: 8, display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left', fontFamily: font.sans, cursor: 'pointer' };
const histCard: CSSProperties = {
  width: '100%',
  border: '1px solid rgba(255,255,255,0.08)',
  background: '#0b0b0c',
  color: '#fff',
  borderRadius: 18,
  padding: '12px 14px',
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  textAlign: 'left',
  fontFamily: font.sans,
  cursor: 'pointer',
  boxSizing: 'border-box',
  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.08)',
};
const kindMark: CSSProperties = { width: 40, height: 40, borderRadius: 20, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 };
