import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { markBootOk } from '@/lib/bootState';
import { font } from '@/walletFigma/tokens';
import { useLiveFrame } from './liveFrame';

/** Source file is 1280×500. Do not force the design box 236×78 — that stretches the mark. */
const WORDMARK_W = 236;
const WORDMARK_H = (WORDMARK_W * 500) / 1280;

const asset = (name: string) => `/wallet-figma/welcome/${name}`;

type Go = (id: string, remember?: boolean) => void;

/** Welcome frames from section 01, in the order the prototype plays them. */
export function WelcomeScreens({ id, go }: { id: string; go: Go }) {
  if (id === 'splash') return <Splash onNext={() => go('gateway', false)} />;
  if (id === 'gateway') return <Gateway onNext={() => go('slide15')} />;
  if (id === 'slide15') return <Slide15 onNext={() => go('slide16')} />;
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

function Gateway({ onNext }: { onNext: () => void }) {
  return (
    <Phone>
      <style>{driftCss}</style>
      <img src={asset('poly-8.png')} alt="" width={250} height={230} style={{ position: 'absolute', left: -80, top: 40, width: 250, height: 230, maxWidth: 'none', opacity: 0.4, transform: 'rotate(-71deg)', pointerEvents: 'none' }} />
      <img src={asset('poly-7.png')} alt="" width={250} height={230} style={{ position: 'absolute', left: 210, top: 150, width: 250, height: 230, maxWidth: 'none', opacity: 0.4, transform: 'rotate(104deg) scaleY(-1)', pointerEvents: 'none' }} />
      <Drift left={82} top={198} duration={9} delay={-1} dx={7} dy={-8}>
        <Img name="orb-b.svg" w={96} h={96} left={0} top={6} />
        <div style={{ position: 'absolute', left: 4, top: 0, width: 96, height: 96, borderRadius: 48, background: '#627eeb' }}>
          <Img name="eth.svg" w={39.429} h={63} left={28} top={17} />
        </div>
      </Drift>
      <Drift left={190} top={153} duration={11} delay={-3} dx={-8} dy={6}>
        <Img name="orb-a.svg" w={96} h={96} left={5} top={0} />
        <Img name="orb-b.svg" w={96} h={96} left={0} top={1} />
        <div style={arxMark(21, 29, 'arx-mask.png', 56, 40)} />
      </Drift>
      <Drift left={86} top={320} duration={10} delay={-5} dx={6} dy={8}>
        <Img name="orb-c.svg" w={96} h={96} left={0} top={3} />
        <Img name="orb-b.svg" w={96} h={96} left={4} top={0} />
        <Img name="dollar.svg" w={53} h={53} left={23} top={22} />
      </Drift>
      <Drift left={207} top={276} duration={8.5} delay={-2} dx={-6} dy={-7}>
        <Img name="orb-b.svg" w={96} h={96} left={0} top={0} flip />
        <Img name="orb-d.svg" w={96} h={96} left={5} top={7} flip />
        <Img name="bitcoin.svg" w={52} h={52} left={27} top={29} />
      </Drift>
      <Copy
        top={517}
        dots="dots-1.svg"
        title={
          <>
            Your Gateway to <Accent>Layer-1</Accent>
            <br />
            <Accent>blockchain</Accent> with <Accent>toggle</Accent>
            <br />
            <Accent>privacy</Accent>
          </>
        }
        action="Next"
        onAction={onNext}
      />
    </Phone>
  );
}

function Slide15({ onNext }: { onNext: () => void }) {
  return (
    <Phone>
      <img src={asset('glow-b.png')} alt="" width={326} height={326} style={{ position: 'absolute', left: -285, top: 45, width: 326, height: 326, maxWidth: 'none', pointerEvents: 'none' }} />
      <img src={asset('glow-a.png')} alt="" width={326} height={326} style={{ position: 'absolute', left: 349, top: 200, width: 326, height: 326, maxWidth: 'none', pointerEvents: 'none' }} />
      <div style={{ position: 'absolute', inset: 0, zIndex: 1 }}>
        <Coin left={77} top={147} size={89.114} color="#f7931a">
          <Img name="btc-15.svg" w={42.532} h={42.532} left={23} top={23} />
        </Coin>
        <Coin left={209} top={147} size={89.114} color="#90b9ff">
          <Img name="dollar-15.svg" w={39.494} h={39.494} left={25} top={25} />
        </Coin>
        <Coin left={143} top={147} size={89.114} color="#050505">
          <div style={{ position: 'absolute', left: 13, top: 19, width: 56, height: 47, overflow: 'hidden' }}>
            <img
              src={asset('mark.png')}
              alt=""
              style={{ position: 'absolute', width: '355.56%', height: '165.6%', left: '-49.46%', top: '-31.68%', maxWidth: 'none' }}
            />
          </div>
        </Coin>
      </div>
      <Img name="pocket.svg" w={240.001} h={229.415} left={75} top={221} z={2} />
      <Copy
        top={520}
        dots="dots-2.svg"
        title={
          <>
            Your wallet, your
            <br />
            <Accent>transaction</Accent>
            <br />
            <Accent>100% Privacy you control</Accent>
          </>
        }
        action="Next"
        onAction={onNext}
      />
    </Phone>
  );
}

function Slide16({ onCreate, onRestore }: { onCreate: () => void; onRestore: () => void }) {
  return (
    <Phone>
      <section style={{position:'absolute', inset:0, display:'grid', placeContent:'center', justifyItems:'center', gap:18}}>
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

function Img({ name, w, h, left, top, flip, z }: { name: string; w: number; h: number; left: number; top: number; flip?: boolean; z?: number }) {
  return (
    <img
      src={asset(name)}
      alt=""
      width={w}
      height={h}
      style={{ position: 'absolute', left, top, width: w, height: h, maxWidth: 'none', zIndex: z, transform: flip ? 'scaleY(-1)' : undefined, pointerEvents: 'none' }}
    />
  );
}

function Drift({
  left,
  top,
  duration,
  delay,
  dx,
  dy,
  children,
}: {
  left: number;
  top: number;
  duration: number;
  delay: number;
  dx: number;
  dy: number;
  children: ReactNode;
}) {
  return (
    <div
      className="arxon-drift"
      style={{
        position: 'absolute',
        left,
        top,
        ['--dx' as string]: `${dx}px`,
        ['--dy' as string]: `${dy}px`,
        animation: `arxon-drift ${duration}s ease-in-out ${delay}s infinite`,
      }}
    >
      {children}
    </div>
  );
}

function arxMark(left: number, top: number, mask: string, width: number, height: number): CSSProperties {
  return {
    position: 'absolute',
    left,
    top,
    width,
    height,
    background: '#90b9ff',
    WebkitMaskImage: `url("${asset(mask)}")`,
    maskImage: `url("${asset(mask)}")`,
    WebkitMaskSize: '100% 100%',
    maskSize: '100% 100%',
    WebkitMaskRepeat: 'no-repeat',
    maskRepeat: 'no-repeat',
  };
}

const driftCss = `
@keyframes arxon-drift {
  0%, 100% { transform: translate(0, 0); }
  50% { transform: translate(var(--dx), var(--dy)); }
}
@media (prefers-reduced-motion: reduce) {
  .arxon-drift { animation: none !important; }
}
`;

function Accent({ children }: { children: ReactNode }) {
  return <span style={{ color: '#accafe' }}>{children}</span>;
}

function Coin({ left, top, size, color, pad = 0, children }: { left: number; top: number; size: number; color: string; pad?: number; children: ReactNode }) {
  return (
    <div style={{ position: 'absolute', left, top, width: size, height: size, borderRadius: size / 2, background: color, boxSizing: 'border-box', padding: pad }}>
      {children}
    </div>
  );
}

function Copy({
  top,
  dots,
  title,
  action,
  onAction,
  secondary,
  onSecondary,
}: {
  top: number;
  dots: string;
  title: ReactNode;
  action: string;
  onAction: () => void;
  secondary?: string;
  onSecondary?: () => void;
}) {
  const live = useLiveFrame();
  return (
    <div style={{ position: 'absolute', left: 19, ...(live?.app ? { bottom: 32, top: 'auto' as const } : { top }), width: 353, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 55, zIndex: 2 }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 17 }}>
        <img src={asset(dots)} alt="" width={164.61} height={3.26856} style={{ width: 164.61, height: 3.26856, maxWidth: 'none' }} />
        <h1 style={headline}>{title}</h1>
      </div>
      <div style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
        <button type="button" onClick={onAction} style={primaryBtn}>{action}</button>
        {secondary && (
          <button type="button" onClick={onSecondary} style={restoreBtn}>{secondary}</button>
        )}
      </div>
    </div>
  );
}

const headline: CSSProperties = {
  margin: 0,
  width: 315,
  textAlign: 'center',
  fontFamily: font.sans,
  fontWeight: 500,
  fontSize: 26,
  lineHeight: 1.4,
  color: '#e7e7e8',
};

const primaryBtn: CSSProperties = {
  width: '100%',
  height: 55,
  border: 'none',
  borderRadius: 8,
  background: '#90b9ff',
  color: '#0b0f16',
  fontFamily: font.sans,
  fontSize: 16,
  fontWeight: 400,
  lineHeight: '22px',
  cursor: 'pointer',
};

const restoreBtn: CSSProperties = {
  width: '100%',
  height: 60,
  border: 'none',
  background: 'transparent',
  color: '#accafe',
  fontFamily: font.sans,
  fontSize: 16,
  fontWeight: 400,
  cursor: 'pointer',
};
