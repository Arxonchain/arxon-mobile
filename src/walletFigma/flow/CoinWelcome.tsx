import { useEffect, useRef, useState } from 'react';
import './CoinWelcome.css';

const slides = {
  wallet: [
    ['Arxon Wallet', 'Send, receive and swap assets from one place.'],
    ['Across networks', 'Check the network and recipient before you send.'],
    ['Your wallet, your keys', 'Keep your recovery phrase offline. Never share it with anyone.'],
  ],
  mining: [
    ['Arxon Mining', 'Start a session and track your ARX-P points.'],
    ['Daily rewards', 'Check in and complete tasks to boost your mining rate.'],
    ['Mine together', 'Invite friends and follow your progress in the ranks.'],
  ],
};

export function CoinWelcome({ variant }: { variant: keyof typeof slides }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const start = useRef<number | null>(null);
  const items = slides[variant];
  const [title, body] = items[index];
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (paused) return;
    const timer = window.setInterval(() => {
      if (!media.matches && !document.hidden && !document.activeElement?.matches('input, textarea'))
        setIndex(i => (i + 1) % items.length);
    }, 6200);
    return () => window.clearInterval(timer);
  }, [items, paused]);

  function choose(i: number) {
    setPaused(true);
    setIndex((i + items.length) % items.length);
  }

  return (
    <section className={'arx-coins ' + variant} data-paused={paused} aria-label={variant + ' introduction'}
      onTouchStart={e => { start.current = e.touches[0].clientX; }}
      onTouchCancel={() => { start.current = null; }}
      onTouchEnd={e => {
        const dx = e.changedTouches[0].clientX - (start.current ?? e.changedTouches[0].clientX);
        start.current = null;
        if (Math.abs(dx) > 44) choose(index + (dx < 0 ? 1 : -1));
      }}>
      <div className="arx-orbit" aria-hidden="true">
        {['ice','gold','silver'].map((metal, i) =>
          <div key={metal} className={'arx-medal ' + metal} data-position={(i + 3 - index) % 3}>
            <div className="arx-spin">
              {Array.from({length: 10}, (_, z) =>
                <i key={z} style={{transform: 'translateZ(' + (z - 5) + 'px)'}} />)}
              <div className="arx-face">
                {variant === 'wallet' && i > 0
                  ? <img alt="" src={'/wallet-figma/welcome/coin-' + (i === 1 ? 'btc' : 'eth') + '.svg'} />
                  : <b />}
              </div>
            </div>
          </div>
        )}
      </div>
      <div key={index} className="arx-caption"><strong>{title}</strong><p>{body}</p></div>
      <div className="arx-pages">
        {items.map(([label], i) => <button type="button" key={label} aria-label={label}
          aria-current={i === index} onClick={() => choose(i)} />)}
        <button className="arx-motion" type="button" aria-label={paused ? 'Play slides' : 'Pause slides'}
          onClick={() => setPaused(p => !p)}>{paused ? '▶' : 'Ⅱ'}</button>
      </div>
    </section>
  );
}
