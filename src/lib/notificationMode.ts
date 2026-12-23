import { useSyncExternalStore } from 'react';

let mode: 'mining' | 'wallet' | undefined;
const observers = new Set<() => void>();

if (typeof window !== 'undefined') {
  window.addEventListener('arxon-app-mode', event => {
    const next = (event as CustomEvent).detail;
    if (next !== 'mining' && next !== 'wallet') return;
    mode = next;
    observers.forEach(update => update());
  });
}

export function miningVisible() {
  if (mode) return mode === 'mining';
  if (typeof document === 'undefined' || !document.documentElement.classList.contains('arxon-shell')) return true;
  try { return sessionStorage.getItem('arxon-app-mode') === 'mining'; }
  catch { return false; }
}

function subscribe(update: () => void) {
  observers.add(update);
  return () => { observers.delete(update); };
}

export function useMiningVisible() {
  return useSyncExternalStore(subscribe, miningVisible, () => false);
}

export function walletNotice(type: string) {
  return /^(wallet|vault|transaction|txn|tx|transfer_received|transfer_sent|swap|shield|unshield|walletconnect)([.:/_-]|$)/i.test(type);
}
