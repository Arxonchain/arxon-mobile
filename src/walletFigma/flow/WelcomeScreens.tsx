import { ReturnCode } from './LabStage';
import { Intro } from './Intro';
import { useEffect, useState, useRef, type ReactNode } from 'react';
import { markBootOk } from '@/lib/bootState';
import { font } from '@/walletFigma/tokens';
import { useLiveFrame } from './liveFrame';

/** Source file is 1280×500. Do not force the design box 236×78 — that stretches the mark. */
const WORDMARK_W = 236;
const WORDMARK_H = (WORDMARK_W * 500) / 1280;

const asset = (name: string) => `/wallet-figma/welcome/${name}`;

type Go = (id: string, remember?: boolean) => void;

/** Welcome frames from section 01, in the order the prototype plays them. */
let shownThisRun=false;
export function WelcomeScreens({ id, go, direct=false }: { id: string; go: Go; direct?: boolean }) {
  const [seen, setSeen] = useState(() => { if(shownThisRun)return true; try { return sessionStorage.getItem('labA.intro23') === '1'; } catch { return false; } });
  const [mounted,setMounted]=useState(!seen);
  useEffect(()=>{
    if(!seen || !mounted)return;
    const timer=setTimeout(()=>setMounted(false),350);
    return ()=>clearTimeout(timer);
  },[seen,mounted]);
  if (direct && id === 'slide16') {
    const finish=()=>{
      if(shownThisRun)return;
      shownThisRun=true;
      setSeen(true);
      requestAnimationFrame(()=>requestAnimationFrame(()=>{
        try { sessionStorage.setItem('labA.intro23','1'); } catch {}
      }));
    };
    return <>
      <div aria-hidden={!seen} style={{position:'absolute',inset:0,visibility:seen?'visible':'hidden',
        transform:seen?'translateX(0)':'translateX(14%)',transition:'transform 210ms ease-out'}}>
        <Slide16 onCreate={()=>go('caution1')} onRestore={()=>go('import')}/>
      </div>
      {mounted && <div aria-hidden={seen} onTransitionEnd={event=>{
        if(seen && event.target===event.currentTarget)setMounted(false);
      }} style={{position:'absolute',inset:0,willChange:'transform',pointerEvents:seen?'none':'auto',
        transform:seen?'translateX(-101%)':'translateX(0)',transition:'transform 190ms ease-out'}}>
        <Intro done={finish}/>
      </div>}
    </>;
  }
  if (id === 'splash') return <Splash onNext={() => go('gateway', false)} />;
  if (id !== 'slide16') return <Intro start={id === 'slide15' ? 1 : 0} done={() => go('slide16')} />;
  return <Slide16 onCreate={() => go('caution1')} onRestore={() => go('import')} />;
}

function Phone({ children, onClick }: { children: ReactNode; onClick?: () => void }) {
  const live = useLiveFrame();
  return (
    <div
      onClick={onClick}
      style={{
        position: 'relative',
        width: live?.app ? '100%' : 390,
        minHeight: live?.app ? '100%' : 844,
        height: live?.app ? '100%' : 844,
        background: '#050505',
        overflow: 'hidden',
        color: '#e7e7e8',
        fontFamily: font.sans,
        cursor: onClick ? 'pointer' : 'default',
      }}
    >
      <Glow />
      {children}
      {live?.app ? null : <StatusBar />}
      {live?.app ? null : <HomeIndicator />}
    </div>
  );
}

function Splash({ onNext }: { onNext: () => void }) {
  return (
    <Phone onClick={onNext}>
      <img
        src="/wallet-figma/wordmark.png"
        alt="Arxon"
        width={1280}
        height={500}
        style={{
          position: 'absolute',
          left: (390 - WORDMARK_W) / 2,
          top: 383 + (78 - WORDMARK_H) / 2,
          width: WORDMARK_W,
          height: WORDMARK_H,
          maxWidth: 'none',
          objectFit: 'contain',
        }}
      />
    </Phone>
  );
}

/** App splash. Wordmark only — the phone status bar stays in the /flow frames. */
export function OfficialSplash({ ready = true, onFinish }: { ready?: boolean; onFinish: () => void }) {
  const finishRef = useRef(onFinish);
  finishRef.current = onFinish;

  useEffect(() => {
    markBootOk();
  }, []);

  useEffect(() => {
    if (!ready) return;
    const t = window.setTimeout(() => finishRef.current(), 600);
    return () => window.clearTimeout(t);
  }, [ready]);

  return (
    <button
      type="button"
      onClick={() => ready && onFinish()}
      style={{
        minHeight: '100dvh',
        height: '100%',
        width: '100%',
        backgroundColor: '#050505',
        backgroundImage:
          'radial-gradient(ellipse 160% 95% at 50% 0%, #3d6dff 0%, #1a3d9e 20%, #0c1c3c 42%, #08101c 64%, rgba(5,5,5,0) 86%)',
        border: 'none',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 0,
      }}
    >
      <img src="/wallet-figma/wordmark.png" alt="Arxon" width={1280} height={500} style={{ width: 236, height: 'auto' }} />
    </button>
  );
}

function Slide16({ onCreate, onRestore }: { onCreate: () => void; onRestore: () => void }) {
  return (
    <Phone>
      <section style={{position:'absolute', inset:0, display:'grid', placeContent:'center', justifyItems:'center', gap:18}}>
        <ReturnCode/>
        <h1 style={{fontSize:34, fontWeight:650, letterSpacing:-1.4, margin:0}}>Set up your <Accent>wallet</Accent></h1>
        <p style={{maxWidth:300, textAlign:'center', margin:'0 0 12px', color:'#aab9cf'}}>Create a new wallet or import one you already use.</p>
        <div style={{display:'flex', gap:10}}>
          {['Create wallet', 'Import wallet'].map((label, index) => (
            <div key={label} style={{display:'flex', gap:9, alignItems:'center', borderRadius:32, padding:'6px 6px 6px 15px', background:index ? '#172438' : '#a9ceff', color:index ? '#e2efff' : '#07172f', fontSize:14, fontWeight:600}}>
              {label}
              <button type="button" aria-label={label} onClick={index ? onRestore : onCreate}
                style={{width:44, height:44, padding:0, display:'grid', placeItems:'center', borderRadius:'50%', border:'1px solid #ffffff60', color:'#092043', background:index ? '#aecdf6' : '#eef8ff', boxShadow:'0 3px 9px #08193644'}}>
                <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d={index ? 'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4' : 'M12 4v16M4 12h16'}/>
                </svg>
              </button>
            </div>
          ))}
        </div>
      </section>
    </Phone>
  );
}

function Glow() {
  return (
    <div style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'hidden', pointerEvents: 'none' }}>
      <img src={asset('blob.svg')} alt="" width={1147} height={1094} style={{ position: 'absolute', left: -378, top: -500, width: 1147, height: 1094, maxWidth: 'none' }} />
      <img src={asset('arc-white.svg')} alt="" width={1028} height={598} style={{ position: 'absolute', left: -281, top: -330, width: 1028, height: 598, maxWidth: 'none', mixBlendMode: 'overlay' }} />
      <img src={asset('arc-white.svg')} alt="" width={1028} height={598} style={{ position: 'absolute', left: 189, top: -408, width: 1028, height: 598, maxWidth: 'none', mixBlendMode: 'overlay' }} />
      <img src={asset('arc-white.svg')} alt="" width={1028} height={598} style={{ position: 'absolute', left: -691, top: -408, width: 1028, height: 598, maxWidth: 'none', mixBlendMode: 'overlay' }} />
      <img src={asset('arc-pink.svg')} alt="" width={1028} height={598} style={{ position: 'absolute', left: -251, top: -494, width: 1028, height: 598, maxWidth: 'none', mixBlendMode: 'overlay' }} />
      <img src={asset('arc-pink-2.svg')} alt="" width={1028} height={598} style={{ position: 'absolute', left: -338, top: 68, width: 1028, height: 598, maxWidth: 'none', mixBlendMode: 'overlay' }} />
      <div
        aria-hidden
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: '48%',
          background: 'linear-gradient(180deg, rgba(5,5,5,0) 0%, rgba(5,5,5,0.55) 38%, #050505 78%, #050505 100%)',
        }}
      />
    </div>
  );
}

function StatusBar() {
  return (
    <div style={{ position: 'absolute', left: 0, top: 0, width: 390, height: 44, zIndex: 3, pointerEvents: 'none' }}>
      <span style={{ position: 'absolute', left: 21, top: 14, width: 54, textAlign: 'center', color: '#fff', fontSize: 14, fontWeight: 600, letterSpacing: -0.28 }}>9:41</span>
      <img src={asset('status.svg')} alt="" width={66.6} height={11.33} style={{ position: 'absolute', left: 288.67, top: 17.33, width: 66.6, height: 11.33, maxWidth: 'none' }} />
    </div>
  );
}

function HomeIndicator() {
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, bottom: 8, display: 'flex', justifyContent: 'center', opacity: 0.25, pointerEvents: 'none' }}>
      <div style={{ width: 134, height: 5, borderRadius: 100, background: '#fff' }} />
    </div>
  );
}

function Accent({ children }: { children: ReactNode }) {
  return <span style={{ color: '#accafe' }}>{children}</span>;
}
