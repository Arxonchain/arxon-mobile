import { useLayoutEffect, useState } from 'react';
import { ArrowRight, X } from 'lucide-react';
import { useAppTour } from '@/contexts/AppTourContext';
import { neon } from '@/features/arxon-v2/design/neonTokens';
import { tourTargetSelector } from '@/lib/tour/steps';

type Rect = { top: number; left: number; width: number; height: number };

export default function AppTourGuide() {
  const { active, step, stepIndex, totalSteps, continueTour, skipTour } = useAppTour();
  const selector = tourTargetSelector(step?.target);
  const [hole, setHole] = useState<Rect | null>(null);
  useLayoutEffect(() => {
    setHole(null);
    if (!active || !selector) return;
    let target: Element | null = null;
    let frame = 0;
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    const resize = new ResizeObserver(schedule);
    function measure() {
      frame = 0;
      const el = Array.from(document.querySelectorAll(selector!)).find(
        (node) => node.getClientRects().length,
      );
      if (!el) {
        target = null;
        resize.disconnect();
        setHole(null);
        return;
      }
      if (el !== target) {
        target = el;
        resize.disconnect();
        resize.observe(el);
        el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      }
      const r = el.getBoundingClientRect();
      const top = Math.max(0, Math.min(r.top - 6, innerHeight - 1)),
        left = Math.max(0, r.left - 6);
      const width = Math.min(innerWidth, r.right + 6) - left,
        height = Math.min(innerHeight, r.bottom + 6, top + Math.max(80, innerHeight - 285)) - top;
      setHole((old) =>
        width <= 0 || height <= 0
          ? null
          : old && old.top === top && old.left === left && old.width === width && old.height === height
            ? old
            : { top, left, width, height },
      );
    }
    const observer = new MutationObserver(() => {
      if (!target?.isConnected) schedule();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    measure();
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, true);
    document.addEventListener('transitionend', schedule, true);
    document.addEventListener('animationend', schedule, true);
    return () => {
      observer.disconnect();
      resize.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
      document.removeEventListener('transitionend', schedule, true);
      document.removeEventListener('animationend', schedule, true);
    };
  }, [active, selector, step?.id]);
  if (!active || !step) return null;
  const last = stepIndex === totalSteps - 1;
  const above = hole && hole.top + hole.height / 2 > innerHeight / 2;
  const space = hole ? (above ? hole.top : innerHeight - hole.top - hole.height) : innerHeight;
  const anchor = hole
    ? above
      ? { bottom: innerHeight - hole.top + 12 }
      : { top: hole.top + hole.height + 12 }
    : { top: '50%', transform: 'translateY(-50%)' };
  const panes = hole
    ? [
        { top: 0, left: 0, right: 0, height: hole.top },
        { top: hole.top, left: 0, width: hole.left, height: hole.height },
        { top: hole.top, left: hole.left + hole.width, right: 0, height: hole.height },
        { top: hole.top + hole.height, bottom: 0, left: 0, right: 0 },
      ]
    : [{ inset: 0 }];
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 10060, pointerEvents: 'none', fontFamily: neon.font }}>
      {panes.map((bounds, i) => (
        <div
          key={i}
          aria-hidden
          style={{
            position: 'absolute',
            ...bounds,
            background: '#030711a8',
            backdropFilter: 'blur(5px)',
            WebkitBackdropFilter: 'blur(5px)',
            pointerEvents: 'auto',
            touchAction: 'none',
          }}
        />
      ))}
      {hole && (
        <div
          aria-hidden
          style={{
            position: 'absolute',
            ...hole,
            borderRadius: 17,
            boxShadow: '0 0 0 2px #a6cbff,0 0 20px #539afa40',
          }}
        />
      )}
      <section
        role="dialog"
        aria-labelledby="tour-heading"
        aria-describedby="tour-detail"
        style={{
          position: 'absolute',
          ...anchor,
          left: 14,
          right: 14,
          maxWidth: 350,
          margin: 'auto',
          maxHeight: Math.max(118, space - 58),
          overflowY: 'auto',
          boxSizing: 'border-box',
          padding: '12px 18px 16px',
          pointerEvents: 'auto',
          border: '1px solid #3b5275',
          borderRadius: 22,
          background: 'linear-gradient(135deg,#1b2d49,#0d1523 72%)',
          color: '#fff',
          boxShadow: '0 16px 48px #0009',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: 12, fontWeight: 650, color: '#b4d4ff' }}>
            Step {stepIndex + 1} of {totalSteps}
          </span>
          <button
            type="button"
            aria-label="Skip guide"
            onClick={skipTour}
            style={{
              width: 44,
              height: 44,
              margin: '-5px -10px -5px 0',
              display: 'grid',
              placeItems: 'center',
              border: 0,
              background: 'transparent',
              color: '#dfebff',
            }}
          >
            <X size={18} />
          </button>
        </div>
        <h2
          id="tour-heading"
          style={{ margin: '2px 0 5px', fontSize: 19, lineHeight: 1.2, color: '#fff', fontWeight: 700 }}
        >
          {step.title}
        </h2>
        <p id="tour-detail" style={{ color: '#d8e4f6', fontSize: 14, lineHeight: 1.45, margin: 0 }}>
          {step.message}
        </p>
        <div style={{ display: 'flex', alignItems: 'center', gap: 22, marginTop: 15 }}>
          <div style={{ flex: 1, height: 4, background: '#354662', borderRadius: 4 }}>
            <div
              style={{
                height: 4,
                width: (100 * (stepIndex + 1)) / totalSteps + '%',
                background: '#a7ccff',
                borderRadius: 4,
              }}
            />
          </div>
          <button
            type="button"
            onClick={continueTour}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              minHeight: 44,
              padding: '0 18px',
              borderRadius: 22,
              background: '#b1d2ff',
              color: '#091931',
              fontSize: 14,
              fontWeight: 700,
              border: 0,
              touchAction: 'manipulation',
            }}
          >
            {last ? 'Finish' : stepIndex ? 'Next' : 'Start'}
            <ArrowRight size={16} />
          </button>
        </div>
      </section>
    </div>
  );
}
