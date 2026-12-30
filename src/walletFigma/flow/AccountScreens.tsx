import { WalletDocument } from './WalletDocument';
import {useRef} from 'react';
import {sessionStore as walletSession} from '@/chainWallet/session';
import {LogOut} from 'lucide-react';
import { AccountSheet, type AccountSheetMode } from './AccountSheet';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { FigmaImg } from '@/walletFigma/icons';
import { font } from '@/walletFigma/tokens';
import { tabTarget, vaultEntry } from './VaultScreens';
import { pickWalletTab, useWalletNetwork, WALLET_TAB_CLEAR, WalletTabs } from './WalletTabs';
import { useLiveFrame } from './liveFrame';
import { useAppHidesFigmaChrome } from './appChrome';
import { selectedNetwork } from './homeNetworks';
import { appVersion, openExternal, SUPPORT_EMAIL, WEB_VERSION } from './openExternal';
import { DISPLAY_CURRENCIES, readDisplayCurrency, writeDisplayCurrency, type DisplayCode } from './displayCurrency';
import { ProfileAvatar } from './ProfileAvatar';
import { useProfilePhoto } from './profilePhoto';
import { usePullRefresh } from './pullRefresh';
import { BackChip, PullHint, sheetGlass } from './LiveScroll';
import { copyAddress } from './copyFlash';

const art = (name: string) => `/wallet-figma/account/${name}`;
const ADDRESS = 'arx1q8x4m2k7f9v3d6h0w5z...t7c2n4p';
const SHORT = 'arx1q8x4…t7c2n4p';
type Go = (id: string, remember?: boolean) => void;

const KINDS = ['Bug', 'Transaction', 'Suggestion', 'Other'];
const SCREENS = new Set(['account', 'currency', 'help', 'report', 'wallet-terms', 'wallet-policy', 'wallet-guides']);

export function isAccountScreen(id: string) {
  return SCREENS.has(id);
}

export function AccountScreens({ id, go, back }: { id: string; go: Go; back?: () => void }) {
  const [code, setCode] = useState(readDisplayCurrency);
  const [copied, setCopied] = useState(false);
  const [kind, setKind] = useState('Bug');
  const [note, setNote] = useState('');
  const [diagnostics, setDiagnostics] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState('');
  const live = useLiveFrame();
  const full = live?.app ? live.address ?? '' : ADDRESS;
  const shortAddr = live?.address ? `${live.address.slice(0, 6)}…${live.address.slice(-4)}` : live?.app ? '' : SHORT;
  const leave = (fallback: string) => (back ? back() : go(fallback, false));

  return (
    <div style={{ position: 'relative', width: 390, height: 844, background: '#050505', overflow: 'hidden', fontFamily: font.sans, color: '#fff' }}>
      {id === 'account' && (
        <Account
          code={code}
          copied={copied}
          label={live?.accountLabel ?? 'Account 01'}
          shortAddr={shortAddr}
          editing={live?.app ? editing : false}
          draftName={draftName}
          onDraft={setDraftName}
          onCopy={() => {
            if (!full) return;
            void copyAddress(full).then(() => {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1400);
            }).catch(() => undefined);
          }}
          onRename={live?.app ? () => {
            setDraftName(live.accountLabel);
            setEditing(true);
          } : undefined}
          onSaveName={() => {
            const name = draftName.trim();
            if (!name) return;
            live?.renameAccount(name);
            setEditing(false);
          }}
          go={go}
          onBack={live?.app ? () => leave('home') : undefined}
          onLogout={async () => {
            if (live?.app) {
              await live.logout();
              go('unlock', false);
            } else go('slide16', false);
        }} />
      )}
      {id === 'currency' && (
        <Currency code={code} onPick={(next) => {
          setCode(next);
          writeDisplayCurrency(next);
          leave('account');
        }} onBack={() => leave('account')} />
      )}
      {(id === 'wallet-policy' || id === 'wallet-terms') &&
        <WalletDocument privacy={id === 'wallet-policy'} back={() => leave('help')} />}
      {id === 'wallet-guides' && <Help guides go={go} onBack={() => leave('help')} />}
      {id === 'help' && <Help go={go} onBack={() => leave('account')} />}
      {id === 'report' && (
        <Report
          kind={kind}
          setKind={setKind}
          note={note}
          setNote={setNote}
          diagnostics={diagnostics}
          setDiagnostics={setDiagnostics}
          feedback={feedback}
          onBack={() => leave('help')}
          onSend={async () => {
            setFeedback('Opening email…');
            try {
              const body = reportBody(kind, note, diagnostics ? { version: await appVersion(), device: navigator.userAgent } : undefined);
              await openExternal(`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Arxon wallet report · ' + kind)}&body=${encodeURIComponent(body)}`);
              setFeedback('Review and send in your email app. If it did not open, email ' + SUPPORT_EMAIL + '.');
            } catch {
              setFeedback('Could not open email. Contact ' + SUPPORT_EMAIL + '.');
            }
          }}
        />
      )}
    </div>
  );
}

function SessionActions({lock}:{lock:()=>void|Promise<void>}) {
  const panel=useRef<HTMLDialogElement>(null);
  const pending=useRef(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  async function finish(exit:boolean){
    if(pending.current)return;
    pending.current=true;setBusy(true);setError('');
    try{
      if(!walletSession.hasPassword()){
        setError('Set a wallet password first.');return;
      }
      if(exit)localStorage.setItem('arxon.wallet.manualSignIn','1');
      await lock();
      panel.current?.close();
    }catch{setError('Could not end the wallet session. Try again.')}
    finally{pending.current=false;setBusy(false)}
  }
  return <div style={{marginTop:20}}>
    <div className="axExitPair">
      <button type="button" disabled={busy} onClick={()=>void finish(false)}>Lock wallet</button>
      <button type="button" disabled={busy} onClick={()=>{setError('');panel.current?.showModal()}}>Sign out</button>
    </div>
    {error&&!panel.current?.open&&<p role="alert">{error}</p>}
    <dialog className="axExit" ref={panel} aria-labelledby="axExitTitle" aria-describedby="axExitBody"
      onCancel={e=>{if(busy)e.preventDefault()}} onClose={()=>setError('')}
      onClick={e=>{if(!busy&&e.target===panel.current)panel.current?.close()}}>
      <section>
        <LogOut size={25} aria-hidden/>
        <h2 id="axExitTitle">Sign out of wallet?</h2>
        <p id="axExitBody">Your wallet stays on this device. Enter your wallet password to sign in again.</p>
        {error&&<p role="alert">{error}</p>}
        <div className="axExitPair">
          <button type="button" disabled={busy} onClick={()=>panel.current?.close()}>Cancel</button>
          <button type="button" disabled={busy} onClick={()=>void finish(true)}>{busy?'Signing out…':'Sign out'}</button>
        </div>
      </section>
    </dialog>
  </div>
}

function Account({ code, copied, onCopy, onRename, editing, draftName, onDraft, onSaveName, go, label, shortAddr, onLogout, onBack }: {
  code: string;
  copied: boolean;
  onCopy?: () => void;
  onRename?: () => void;
  editing?: boolean;
  draftName?: string;
  onDraft?: (value: string) => void;
  onSaveName?: () => void;
  go: Go;
  label: string;
  shortAddr: string;
  onLogout: () => void | Promise<void>;
  onBack?: () => void;
}) {
  const net = useWalletNetwork();
  const browser = (window as Window & { ArxonInAppBrowser?: { screenshotSettings?: () => void } }).ArxonInAppBrowser;
  const live = useLiveFrame();
  const [mode, setMode] = useState<AccountSheetMode>(null);
  const photo = useProfilePhoto(live?.accountIndex ?? 0);
  const pull = usePullRefresh(() => live?.refresh?.());
  return (
    <>
      <PhoneStatus />
      <div
        className="arxon-token-scroll"
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 0,
          bottom: 0,
          overflowY: 'auto',
          overflowX: 'hidden',
          WebkitOverflowScrolling: 'touch',
          touchAction: 'pan-y',
          boxSizing: 'border-box',
          padding: live?.app ? '56px 16px 0' : '64px 18px 88px',
          paddingBottom: live?.app ? WALLET_TAB_CLEAR : 88,
        }}
        onTouchStart={pull.onTouchStart}
        onTouchMove={pull.onTouchMove}
        onTouchEnd={pull.onTouchEnd}
      >
        {live?.app ? <PullHint pull={pull.pull} busy={pull.busy} /> : null}
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {onBack ? <BackChip onBack={onBack} /> : null}
            <p style={{ margin: 0, flex: 1, fontSize: live?.app ? 24 : 26, fontWeight: 700, lineHeight: 1.2 }}>Account</p>
          </div>
          <div style={{ marginTop: live?.app ? 14 : 18, minHeight: 84, boxSizing: 'border-box', background: live?.app ? undefined : '#0b0b0c', borderRadius: live?.app ? 22 : 16, display: 'flex', alignItems: 'center', gap: 14, padding: 16, ...(live?.app ? sheetGlass : {}) }}>
            <ProfileAvatar size={52} photo={photo} accountIndex={live?.accountIndex ?? 0} />
            <span style={{ flex: 1, minWidth: 0 }}>
              {editing ? (
                <input
                  value={draftName}
                  onChange={(event) => onDraft?.(event.target.value)}
                  aria-label="Account name"
                  style={{ width: '100%', boxSizing: 'border-box', height: 36, borderRadius: 8, border: '1px solid #accafe', background: '#11161f', color: '#fff', fontFamily: font.sans, fontSize: 15, fontWeight: 600, padding: '0 10px' }}
                />
              ) : (
                <span style={{ display: 'block', fontSize: 17, fontWeight: 700, lineHeight: 1.3 }}>{label}</span>
              )}
              <span style={{ display: 'block', marginTop: 4, fontSize: 13, color: '#8b9097', lineHeight: 1.35 }}>{copied ? 'Address copied' : shortAddr}</span>
            </span>
            {editing ? (
              <button type="button" onClick={onSaveName} style={{ ...iconBtn, width: 64, borderRadius: 8, background: '#accafe', color: '#0c1018', fontSize: 13, fontWeight: 700 }}>Save</button>
            ) : onRename ? (
              <button type="button" aria-label="Rename account" onClick={onRename} style={iconBtn}>
                <EditMark />
              </button>
            ) : (
              <button data-ax-copied={copied} type="button" aria-label="Copy address" onClick={onCopy} style={iconBtn}>
                <FigmaImg src={art('copy.svg')} width={20} height={20} />
              </button>
            )}
          </div>
          <p style={live?.app ? liveKicker : accountKicker}>SECURITY & PRIVACY</p>
          <div style={live?.app ? liveAccountCard : accountCard}>
            {live?.app && <Row icon={art('key.svg')} label="Manage accounts" onClick={() => setMode('list')} />}
            <Row icon={art('key.svg')} label="Recovery phrase" onClick={() => go('view-verify')} />
            <Row icon={art('face.svg')} label={live?.app ? 'Fingerprint, Face ID & password' : 'Face ID & password'} onClick={() => go('face-settings')} />
            {live?.app && browser?.screenshotSettings && <Row icon={art('shield.svg')} label="Screenshots" onClick={() => browser.screenshotSettings?.()} />}
            <Row icon={art('shield.svg')} label="Privacy settings" onClick={() => go('privacy')} />
          </div>
          {live?.app ? null : (
            <>
              <p style={accountKicker}>EXTENSIONS</p>
              <div style={accountCard}>
                <Row letter label="Arxon Mining" value="Not set up" onClick={() => go('mine-entry')} />
              </div>
            </>
          )}
          <p style={live?.app ? liveKicker : accountKicker}>PREFERENCES</p>
          <div style={live?.app ? liveAccountCard : accountCard}>
            <Row icon={art('dollar.svg')} label="Currency" value={code} onClick={() => go('currency')} />
            <Row icon={art('globe.svg')} label="Network" value={selectedNetwork(net).name} onClick={() => go('network')} />
            <Row icon="/wallet-figma/explore/apps.svg" label="Connected apps" value={live?.app ? String(live.wcSessions.length) : undefined} onClick={() => go('connected')} />
            <Row icon={art('help.svg')} label="Help & support" onClick={() => go('help')} />
          </div>
          <SessionActions lock={onLogout}/>
        </div>
      </div>
      <Tabs go={go} />
      {live?.app && <AccountSheet mode={mode} setMode={setMode} go={go} />}
    </>
  );
}

function Section({ label, top, cardTop, children }: { label: string; top: number; cardTop: number; children: ReactNode }) {
  return (
    <>
      <p style={{ position: 'absolute', left: 22, top, margin: 0, fontSize: 12, fontWeight: 600, color: '#5c5f64' }}>{label}</p>
      <div style={{ position: 'absolute', left: 18, top: cardTop, width: 354, background: '#0b0b0c', borderRadius: 16, overflow: 'hidden' }}>{children}</div>
    </>
  );
}

function Row({ icon, letter, label, value, onClick }: { icon?: string; letter?: boolean; label: string; value?: string; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick} style={rowBtn}>
      <span style={iconBg}>
        {letter ? <span style={{ color: '#abc9ff', fontSize: 16, fontWeight: 700 }}>M</span> : icon ? <FigmaImg src={icon} width={18} height={18} /> : null}
      </span>
      <span style={{ flex: 1, minWidth: 0, textAlign: 'left', fontSize: 15, fontWeight: 500, lineHeight: 1.3 }}>{label}</span>
      {value && <span style={{ fontSize: 14, color: '#8b9097', flexShrink: 0 }}>{value}</span>}
      <FigmaImg src={art('chev.svg')} width={18} height={18} />
    </button>
  );
}

function Currency({ code, onPick, onBack }: { code: string; onPick: (code: DisplayCode) => void; onBack: () => void }) {
  return (
    <>
      <NoteStatus />
      <Back onClick={onBack} />
      <p style={{ position: 'absolute', left: 24, top: 106, margin: 0, fontSize: 30, fontWeight: 700 }}>Currency</p>
      <p style={{ position: 'absolute', left: 24, top: 152, width: 336, margin: 0, fontSize: 15, color: '#8b9097' }}>Converted prices use estimated rates.</p>
      <div style={listCard}>
        {DISPLAY_CURRENCIES.map(([id, name], index) => (
          <button key={id} type="button" aria-pressed={code === id} onClick={() => onPick(id)} style={{ ...listRow, borderTop: index ? '1px solid #25272b' : 'none' }}>
            <span>
              <span style={{ display: 'block', fontSize: 15, fontWeight: 600 }}>{id}</span>
              <span style={{ display: 'block', marginTop: 2, fontSize: 13, color: '#8b9097' }}>{name}</span>
            </span>
            {code === id && <FigmaImg src={art('check.svg')} width={20} height={20} />}
          </button>
        ))}
      </div>
      <HomeBar />
    </>
  );
}

function Help({ go, onBack, guides = false }: { go: Go; onBack: () => void; guides?: boolean }) {
  const support: [string, string, string?][] = [
    ['Help center', 'Guides and FAQs'],
    ['Contact support', `Email ${SUPPORT_EMAIL}`],
    ['Report a problem', 'Tell us what went wrong', 'report'],
  ];
  const about: [string, string][] = [
    ['Terms of Service', 'wallet-terms'],
    ['Privacy Policy', 'wallet-policy'],
  ];
  const [version, setVersion] = useState(WEB_VERSION);
  useEffect(() => {
    void appVersion().then(setVersion);
  }, []);
  if (guides) return (
    <div style={{ padding: '58px 20px', height:'100%', overflowY:'auto', lineHeight: 1.5 }}>
      <button type="button" style={{ ...rowBtn, borderRadius:16, padding:'9px 14px', background:'#192334', color: '#accafe' }} onClick={onBack}>‹ Help &amp; support</button>
      <h2>Wallet guides</h2>
      <h3>How do I add an account?</h3>
      <p>Open Manage accounts and choose Add account. New addresses share your existing recovery phrase.</p>
      <h3>Where is my transfer?</h3>
      <p>Check the selected network and account. Open History, refresh and select the transaction to see its status.</p>
      <h3>How do I disconnect an app?</h3>
      <p>Go to Account → Connected apps and choose the session to disconnect.</p>
      <p style={{color:'#accafe'}}>Never give support your recovery phrase, password or private key.</p>
    </div>
  );
  return (
    <>
      <NoteStatus />
      <Back onClick={onBack} />
      <p style={{ position: 'absolute', left: 24, top: 106, margin: 0, fontSize: 30, fontWeight: 700 }}>Help & support</p>
      <p style={{ position: 'absolute', left: 24, top: 152, width: 336, margin: 0, fontSize: 15, color: '#8b9097' }}>Get answers or reach the Arxon team.</p>
      <p style={kicker(196)}>SUPPORT</p>
      <div style={{ ...listCard, top: 222 }}>
        {support.map(([title, sub, target], index) => (
          <button key={title} type="button" onClick={() => {
            if (target) go(target);
            else if (title === 'Help center') go('wallet-guides');
            else if (title === 'Contact support') void openExternal(`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Arxon wallet ${version}`)}`);
          }} style={{ ...listRow, borderTop: index ? '1px solid #25272b' : 'none', cursor: 'pointer' }}>
            <span>
              <span style={{ display: 'block', fontSize: 15, fontWeight: 600 }}>{title}</span>
              <span style={{ display: 'block', marginTop: 2, fontSize: 13, color: '#8b9097' }}>{sub}</span>
            </span>
            <FigmaImg src={art('chev-sm.svg')} width={16} height={16} />
          </button>
        ))}
      </div>
      <p style={kicker(436)}>ABOUT</p>
      <div style={{ ...listCard, top: 462 }}>
        {about.map(([title, url], index) => (
          <button key={title} type="button" onClick={() => go(url)} style={{ ...listRow, borderTop: index ? '1px solid #25272b' : 'none', cursor: 'pointer', width: '100%', background: 'none', color: '#fff', fontFamily: font.sans }}>
            <span style={{ fontSize: 15, fontWeight: 600 }}>{title}</span>
            <FigmaImg src={art('chev-sm.svg')} width={16} height={16} />
          </button>
        ))}
        <div style={{ ...listRow, borderTop: '1px solid #25272b' }}>
          <span style={{ fontSize: 15, fontWeight: 600 }}>Version</span>
          <span style={{ fontSize: 14, fontWeight: 500, color: '#8b9097' }}>{version}</span>
        </div>
      </div>
      <HomeBar />
    </>
  );
}

function reportBody(kind: string, note: string, diagnostics?: { version: string; device: string }) {
  const lines = ['Category: ' + kind, '', note.trim()];
  if (diagnostics) lines.push('', 'App version: ' + diagnostics.version, 'Device: ' + diagnostics.device);
  return lines.join('\n');
}

function Report({ feedback, kind, setKind, note, setNote, diagnostics, setDiagnostics, onBack, onSend }: {
  feedback: string;
  kind: string;
  setKind: (v: string) => void;
  note: string;
  setNote: (v: string) => void;
  diagnostics: boolean;
  setDiagnostics: (v: boolean) => void;
  onBack: () => void;
  onSend: () => void;
}) {
  const ready = note.trim().length > 0 && feedback !== 'Opening email…';
  return (
    <>
      <PhoneStatus />
      <button type="button" aria-label="Back" onClick={onBack} style={{ ...backBtn, top: 56 }}>
        <FigmaImg src={art('back.svg')} width={20} height={20} />
      </button>
      <p style={{ position: 'absolute', left: 70, top: 65.5, width: 250, margin: 0, textAlign: 'center', fontSize: 17, fontWeight: 700 }}>Report a problem</p>
      <div style={{ position: 'absolute', left: 18, top: 124, width: 354 }}>
        <p style={label}>What happened?</p>
        <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
          {KINDS.map((item) => {
            const on = item === kind;
            return (
              <button key={item} type="button" onClick={() => setKind(item)} style={{ height: 32, padding: '0 14px', border: 'none', borderRadius: 16, background: on ? '#25272b' : '#0b0b0c', color: on ? '#accafe' : '#8b9097', fontFamily: font.sans, fontSize: 13, fontWeight: 500, cursor: 'pointer' }}>{item}</button>
            );
          })}
        </div>
        <p style={{ ...label, marginTop: 16 }}>Describe the problem</p>
        <textarea aria-label="Describe the problem" maxLength={1500} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Tell us what went wrong…" style={area} />
        <div style={{ marginTop: 16, height: 72, boxSizing: 'border-box', background: '#0b0b0c', borderRadius: 16, display: 'flex', alignItems: 'center', gap: 12, padding: '0 12px 0 16px' }}>
          <span style={{ flex: 1 }}>
            <span style={{ display: 'block', fontSize: 15, fontWeight: 600 }}>Include diagnostics</span>
            <span style={{ display: 'block', marginTop: 2, width: 230, fontSize: 12, color: '#8b9097' }}>App version and device browser details.</span>
          </span>
          <button type="button" role="switch" aria-checked={diagnostics} aria-label="Include diagnostics" onClick={() => setDiagnostics(!diagnostics)} style={iconBtn}>
            {diagnostics
              ? <FigmaImg src={art('toggle-on.svg')} width={46} height={28} />
              : <FigmaImg src="/wallet-figma/send/toggle-off.svg" width={48} height={28} />}
          </button>
        </div>
      </div>
      <p style={{ ...label, position: 'absolute', left: 20, width: 350, top: 496 }}>Never include a password, recovery phrase or private key. Review your draft before sending.</p>
      <p role="status" style={{ ...label, position: 'absolute', left: 20, width: 350, top: 560, color: '#accafe' }}>{feedback}</p>
      <button type="button" disabled={!ready} onClick={onSend} style={{ ...sendBtn, background: ready ? '#accafe' : '#0b0b0c', color: ready ? '#0c1018' : '#5c5f64', cursor: ready ? 'pointer' : 'default' }}>Open email draft</button>
      <HomeBar />
    </>
  );
}

function Tabs({ go }: { go: Go }) {
  const net = useWalletNetwork();
  return (
    <WalletTabs
      active="Account"
      onSelect={(tab) => {
        if (tab === 'Account') return;
        pickWalletTab(net, tab, go, {
          home: tabTarget('home'),
          vault: net === 'testnet' ? vaultEntry('vault') : tabTarget('vault'),
          history: tabTarget('history'),
        });
      }}
    />
  );
}

function Back({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" aria-label="Back" onClick={onClick} style={backBtn}>
      <FigmaImg src={art('back.svg')} width={20} height={20} />
    </button>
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

function HomeBar() {
  const hide = useAppHidesFigmaChrome();
  if (hide) return null;
  return <div style={{ position: 'absolute', left: 128, top: 831, width: 134, height: 5, borderRadius: 100, background: '#fff', opacity: 0.25 }} />;
}

const iconBtn: CSSProperties = { width: 40, height: 40, border: 'none', background: 'none', padding: 0, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 };
const liveKicker: CSSProperties = { margin: '14px 4px 6px', fontSize: 12, fontWeight: 600, color: '#5c5f64' };

function EditMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M4 13.5V16h2.5L15.2 7.3 12.7 4.8 4 13.5Z" fill="none" stroke="#accafe" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M11.6 6 14 8.4" fill="none" stroke="#accafe" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
const iconBg: CSSProperties = { width: 36, height: 36, borderRadius: 18, background: '#25272b', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 };
const accountKicker: CSSProperties = { margin: '22px 4px 8px', fontSize: 12, fontWeight: 600, color: '#5c5f64' };
const accountCard: CSSProperties = { background: '#0b0b0c', borderRadius: 16, overflow: 'hidden' };
const liveAccountCard: CSSProperties = { ...sheetGlass, borderRadius: 22, overflow: 'hidden' };
const rowBtn: CSSProperties = { width: '100%', minHeight: 64, border: 'none', background: 'none', color: '#fff', fontFamily: font.sans, display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', cursor: 'pointer', boxSizing: 'border-box' };
const backBtn: CSSProperties = { position: 'absolute', left: 18, top: 56, width: 40, height: 40, borderRadius: 20, border: 'none', background: '#0b0b0c', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: 0 };
const listCard: CSSProperties = { position: 'absolute', left: 18, top: 192, width: 354, boxSizing: 'border-box', background: '#0b0b0c', border: '1px solid #25272b', borderRadius: 14, overflow: 'hidden' };
const listRow: CSSProperties = { width: '100%', height: 64, boxSizing: 'border-box', borderLeft: 'none', borderRight: 'none', borderBottom: 'none', background: 'none', color: '#fff', fontFamily: font.sans, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 16px', textAlign: 'left' };
const label: CSSProperties = { margin: 0, fontSize: 13, fontWeight: 500, color: '#8b9097' };
const area: CSSProperties = { marginTop: 8, width: '100%', height: 150, boxSizing: 'border-box', background: '#0b0b0c', border: '1px solid #accafe', borderRadius: 14, padding: '14px 16px', color: '#fff', fontFamily: font.sans, fontSize: 15, resize: 'none', outline: 'none' };
const sendBtn: CSSProperties = { position: 'absolute', left: 16, top: 744, width: 358, height: 52, border: 'none', borderRadius: 14, fontFamily: font.sans, fontSize: 16, fontWeight: 600 };
const kicker = (top: number): CSSProperties => ({ position: 'absolute', left: 24, top, margin: 0, fontSize: 12, fontWeight: 600, color: '#8b9097', letterSpacing: 0.96 });
