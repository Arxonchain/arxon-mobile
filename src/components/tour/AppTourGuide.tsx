import { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, X } from 'lucide-react';
import { useAppTour } from '@/contexts/AppTourContext';
import { neon } from '@/features/arxon-v2/design/neonTokens';
import { tourTargetSelector } from '@/lib/tour/steps';

const gap = 12;
const pad = 5;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi));

function visible(node: Element) {
  const r = node.getBoundingClientRect();
  return (
    r.width > 0 &&
    r.height > 0 &&
    !node.closest('[aria-hidden="true"]') &&
    getComputedStyle(node).visibility !== 'hidden'
  );
}

// Long lists can exceed the phone height. Focus a complete row or control
// instead of cropping the list at an arbitrary pixel boundary.
function fitSection(section: Element, room: number): Element | null {
  if (section.getBoundingClientRect().height <= room) return section;
  const children = [
    ...section.querySelectorAll('[data-tour-priority="true"]'),
    ...section.children,
    ...section.querySelectorAll('button, [role="tablist"], section, h2'),
  ];
  return children.find((el) => visible(el) && el.getBoundingClientRect().height <= room) ?? null;
}

export default function AppTourGuide() {
  const { active, step, stepIndex, totalSteps, continueTour, skipTour } = useAppTour();
  const dashboardPanel = ['mining-start', 'mine-testnet', 'wallet-connect'].includes(step?.target ?? '');
  const selector = tourTargetSelector(step?.target);
  const root = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const layer = root.current,
      panel = card.current;
    if (!active || !layer || !panel) return;
    const panes = Array.from(layer.querySelectorAll<HTMLElement>('[data-shade]'));
    const ring = layer.querySelector<HTMLElement>('[data-spotlight]')!;
    let previous = '',
      frame = 0,
      focus: Element | null = null,
      section: Element | null = null;
    let followUntil = 0;
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(place);
    };
    const settle = () => {
      followUntil = performance.now() + 750;
      schedule();
    };
    const resize = new ResizeObserver(settle);
    resize.observe(panel);
    resize.observe(layer);
    function place() {
      if (!layer || !panel) return;
      frame = 0;
      const width = layer.clientWidth,
        height = layer.clientHeight;
      const styles = getComputedStyle(layer);
      const minY = parseFloat(styles.paddingTop),
        maxY = height - parseFloat(styles.paddingBottom);
      const cardHeight = panel.offsetHeight;
      const room = maxY - minY - cardHeight - gap - pad * 2;
      const current = selector
        ? (Array.from(document.querySelectorAll(selector)).find(visible) ?? null)
        : null;
      if (current !== section) {
        if (section) resize.unobserve(section);
        section = current;
        if (section) resize.observe(section);
      }
      const el = section ? fitSection(section, room) : null;
      if (el !== focus) {
        focus = el;
        el?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
        followUntil = performance.now() + 800;
      }
      let y = (minY + maxY - cardHeight) / 2;
      let x1 = 0,
        x2 = 0,
        y1 = 0,
        y2 = 0;
      if (el) {
        let r = el.getBoundingClientRect();
        const need = cardHeight + gap + pad;
        const above = r.top - minY,
          below = maxY - r.bottom;
        const preferAbove = dashboardPanel || above >= below;
        // Move the actual scroll container only when neither side fits.
        if (
          (dashboardPanel && above < need) ||
          Math.max(above, below) < need ||
          r.top < minY ||
          r.bottom > maxY
        ) {
          for (const useTop of [preferAbove, !preferAbove]) {
            const desired = useTop
              ? clamp(r.top, minY + need, maxY - r.height - pad)
              : clamp(r.top, minY + pad, maxY - need - r.height);
            for (let p = el.parentElement; p && Math.abs(r.top - desired) > 0.5; p = p.parentElement) {
              if (!/auto|scroll/.test(getComputedStyle(p).overflowY) || p.scrollHeight <= p.clientHeight)
                continue;
              const scale = p.getBoundingClientRect().height / p.offsetHeight || 1;
              p.scrollBy({ top: (r.top - desired) / scale, behavior: 'instant' });
              r = el.getBoundingClientRect();
            }
            if (r.top >= minY && r.bottom <= maxY && Math.max(r.top - minY, maxY - r.bottom) >= need - 1)
              break;
          }
        }
        const top = r.top - pad,
          bottom = r.bottom + pad;
        const up = top - minY >= cardHeight + gap - 1,
          down = maxY - bottom >= cardHeight + gap - 1;
        if ((up || down) && r.top >= 0 && r.bottom <= height && r.right > 0 && r.left < width) {
          x1 = Math.max(0, r.left - pad);
          x2 = Math.min(width, r.right + pad);
          y1 = Math.max(0, top);
          y2 = Math.min(height, bottom);
          y =
            up && (dashboardPanel || !down || top - minY > maxY - bottom) ? y1 - gap - cardHeight : y2 + gap;
        }
      }
      const key = [width, height, x1, x2, y1, y2, y].join(',');
      if (previous !== key) {
        previous = key;
        const rect = (node: HTMLElement, x: number, y: number, w: number, h: number) => {
          Object.assign(node.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
        };
        rect(panes[0], 0, 0, width, y1);
        rect(panes[1], 0, y1, x1, y2 - y1);
        rect(panes[2], x2, y1, width - x2, y2 - y1);
        rect(panes[3], 0, y2, width, height - y2);
        rect(ring, x1, y1, x2 - x1, y2 - y1);
        ring.hidden = x2 <= x1;
        panel.style.top = clamp(y, minY, maxY - cardHeight) + 'px';
      }
      if (performance.now() < followUntil) schedule();
    }
    // Route transitions can translate a target without resizing it.
    // A transform does not fire ResizeObserver. Follow late position changes
    // after asynchronous rendering, without forcing React to render every frame.
    let previousBounds = '';
    const checkPosition = () => {
      if (!focus || frame) return;
      const r = focus.getBoundingClientRect();
      const bounds = [r.left, r.top, r.width, r.height].join(',');
      if (bounds !== previousBounds) {
        previousBounds = bounds;
        schedule();
      }
    };
    const timer = window.setInterval(checkPosition, 180);
    const mutations = new MutationObserver((records) => {
      if (records.some((r) => !layer.contains(r.target))) settle();
    });
    mutations.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['class', 'hidden', 'aria-hidden', 'data-tour'],
    });
    window.addEventListener('resize', settle);
    window.addEventListener('scroll', schedule, true);
    document.addEventListener('transitionend', settle, true);
    document.addEventListener('animationend', settle, true);
    place();
    return () => {
      window.clearInterval(timer);
      cancelAnimationFrame(frame);
      resize.disconnect();
      mutations.disconnect();
      window.removeEventListener('resize', settle);
      window.removeEventListener('scroll', schedule, true);
      document.removeEventListener('transitionend', settle, true);
      document.removeEventListener('animationend', settle, true);
    };
  }, [active, selector, step?.id, dashboardPanel]);
  if (!active || !step) return null;
  const last = stepIndex === totalSteps - 1;
  return createPortal(
    <div
      ref={root}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10060,
        pointerEvents: 'none',
        fontFamily: neon.font,
        boxSizing: 'border-box',
        paddingTop: 'max(14px,env(safe-area-inset-top))',
        paddingBottom: 'max(18px,env(safe-area-inset-bottom))',
      }}
    >
      {/* Keep shortcuts in normal flow so centering the target cannot slide it under the header. */}
      {dashboardPanel && (
        <style>{'[data-mining-header]{position:relative!important;top:auto!important}'}</style>
      )}
      {[0, 1, 2, 3].map((i) => (
        <div
          data-shade=""
          key={i}
          aria-hidden
          style={{
            position: 'absolute',
            background: '#030711ac',
            backdropFilter: 'blur(5px)',
            WebkitBackdropFilter: 'blur(5px)',
            pointerEvents: 'auto',
            touchAction: 'none',
          }}
        />
      ))}
      <div
        data-spotlight=""
        aria-hidden
        style={{ position: 'absolute', borderRadius: 14, boxShadow: '0 0 0 2px #adceff,0 0 18px #539afa40' }}
      />
      <section
        ref={card}
        role="dialog"
        aria-labelledby="tour-heading"
        aria-describedby="tour-detail"
        style={{
          position: 'absolute',
          left: 14,
          right: 14,
          maxWidth: 358,
          margin: 'auto',
          boxSizing: 'border-box',
          padding: '12px 16px',
          pointerEvents: 'auto',
          border: '1px solid #3b5275',
          borderRadius: 21,
          background: 'linear-gradient(135deg,#1b2d49,#0d1523 72%)',
          color: '#fff',
          boxShadow: '0 12px 32px #0007',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <h2
            id="tour-heading"
            style={{ flex: 1, margin: 0, fontSize: 17, lineHeight: 1.25, color: '#fff', fontWeight: 700 }}
          >
            {step.title}
          </h2>
          <button
            type="button"
            aria-label="Skip guide"
            onClick={skipTour}
            style={{
              width: 44,
              height: 44,
              margin: '-9px -10px',
              display: 'grid',
              placeItems: 'center',
              border: 0,
              background: 'transparent',
              color: '#dfebff',
            }}
          >
            <X size={17} />
          </button>
        </div>
        <p id="tour-detail" style={{ color: '#d8e4f6', fontSize: 14, lineHeight: 1.4, margin: '6px 0 10px' }}>
          {step.message}
        </p>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ fontSize: 12, fontWeight: 650, color: '#b4d4ff' }}>
            {stepIndex + 1} / {totalSteps}
          </span>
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
              padding: '0 16px',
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
    </div>,
    document.body,
  );
}
