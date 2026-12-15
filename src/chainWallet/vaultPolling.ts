// Only cadence is shared between the screen and scanner. No addresses or note data.
let watchers = 0;
const listeners = new Set<() => void>();

export function watchVaultScreen() {
  if (++watchers === 1) listeners.forEach(fn => fn());
  return () => {
    if (--watchers === 0) listeners.forEach(fn => fn());
  };
}

export function pollVault(refresh: (force: boolean) => Promise<void>, retry: () => boolean) {
  let timer: number | undefined;
  let stopped = false;
  let failures = 0;
  function schedule() {
    window.clearTimeout(timer);
    if (stopped || document.hidden) return;
    // One signal probe per nominal block on the balance screen. Back off on repeated errors.
    const delay = !watchers || failures >= 2 ? 20000 : failures ? 10000 : 6000;
    timer = window.setTimeout(() => tick(false), delay);
  }
  function tick(force: boolean) {
    if (stopped || document.hidden) return;
    // refresh already excludes concurrent scans. Keep the cadence independent of RPC latency.
    void refresh(force).then(() => { failures = retry() ? failures + 1 : 0; }, () => { failures++; });
    schedule();
  }
  function screen() {
    if (watchers) tick(false);
    else schedule();
  }
  function resume() {
    window.clearTimeout(timer);
    if (!document.hidden) tick(true);
  }
  listeners.add(screen);
  document.addEventListener('visibilitychange', resume);
  window.addEventListener('online', resume);
  resume();
  return () => {
    stopped = true;
    window.clearTimeout(timer);
    listeners.delete(screen);
    document.removeEventListener('visibilitychange', resume);
    window.removeEventListener('online', resume);
  };
}
