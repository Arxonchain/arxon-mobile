type Bridge = {
  postMessage: (message: string) => void;
  onmessage: ((event: MessageEvent<string>) => void) | null;
};
type Method = 'warm' | 'shield' | 'transfer' | 'unshield';
const methods = { warm: 0, shield: 1, transfer: 2, unshield: 3 };
let sequence = 0;
let warm: Promise<unknown> | undefined;
let failed = false;

export function nativeBridge(): Bridge | undefined {
  if (typeof window === 'undefined' || window.top !== window ||
      window.location.origin !== 'https://localhost') return;
  return (window as Window & { ArxonLocalProof?: Bridge }).ArxonLocalProof;
}

function request<T>(bridge: Bridge, method: Method, body: unknown, report?: (ms: number) => void) {
  return new Promise<T>((resolve, reject) => {
    if (failed) return reject(Error('Reopen the wallet to restart the local prover.'));
    const id = ++sequence;
    const finish = () => {
      clearTimeout(timer);
      bridge.onmessage = null;
    };
    const stop = () => {
      finish();
      reject(Error('Native proof failed. No payment was submitted.'));
    };
    const timer = setTimeout(() => {
      failed = true;
      stop();
    }, 120000);
    bridge.onmessage = event => {
      try {
        const [replyId, ms, value] = JSON.parse(event.data);
        if (replyId !== id) return;
        if (!Number.isFinite(ms) || ms < 0 ||
            (method === 'warm' ? value !== true : !value?.proofs)) return stop();
        finish();
        report?.(ms);
        resolve(value);
      } catch { stop(); }
    };
    try {
      const payload = JSON.stringify({ id, method: methods[method], body: JSON.stringify(body) });
      if (payload.length > 8388608) return stop();
      bridge.postMessage(payload);
    } catch { stop(); }
  });
}

export function warmNative(bridge: Bridge) {
  return warm ??= request(bridge, 'warm', {}).catch(error => {
    warm = undefined;
    throw error;
  });
}

// prove.ts serializes payments. Only warm-up can overlap a payment request.
export async function proveNative<T>(bridge: Bridge, method: Exclude<Method,'warm'>,
  body: unknown, report: (ms: number) => void) {
  await warmNative(bridge);
  return request<T>(bridge, method, body, report);
}
