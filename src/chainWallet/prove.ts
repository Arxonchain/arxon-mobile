import { labV2, splitAddress, checkOutputs } from './labV2';
import { nativeBridge, proveNative, warmNative } from './nativeProver';
import { debugWalletLog } from './debugWalletIngest';

export const PROVE_URL = 'http://127.0.0.1:17871';

function localProve(name: string) {
  const base = (import.meta.env.BASE_URL || './').replace(/\/?$/, '/');
  return `${base}prove/${name}`;
}

export type ShieldProof = {
  sk_hex: string;
  pk_hex: string;
  amount_wei: string;
  mask_bits: number;
  expiry_block: number;
  outputs: OutputWire[];
  proofs: ProofsWire;
  note: NoteSecrets;
};

export type SpendProof = {
  anchor: `0x${string}`;
  mask_bits: number;
  expiry_block: number;
  amount_wei: string;
  inputs: {
    nullifier: `0x${string}`;
    cv: `0x${string}`;
    revealed_sender: `0x${string}`;
  }[];
  outputs: OutputWire[];
  proofs: ProofsWire;
  notes: NoteSecrets[];
};

export type NoteSecrets = {
  cm: `0x${string}`;
  cv: `0x${string}`;
  rho: `0x${string}`;
  amount_wei: string;
  pk_hex: `0x${string}`;
};

export type OutputWire = {
  cm: `0x${string}`;
  cv: `0x${string}`;
  revealed_receiver: `0x${string}`;
  revealed_amount: `0x${string}`;
  encrypted_note: `0x${string}`;
};

export type ProofsWire = {
  spend: `0x${string}`;
  output: `0x${string}`;
  balance: `0x${string}`;
  receipt: `0x${string}`;
  compliance: `0x${string}`;
};

type WasmFn = (json: string) => string;

type WasmBindgen = ((url: string) => Promise<unknown>) & {
  warm: () => void;
  keys: WasmFn;
  shield: WasmFn;
  transfer: WasmFn;
  unshield: WasmFn;
};

let wasm: WasmBindgen | null = null;
let wasmLoad: Promise<WasmBindgen | null> | null = null;

export type ProofMetrics = { backend?: "native" | "wasm"; queueMs: number; setupMs: number; computeMs: number };
type WorkerJob = { metrics?: ProofMetrics; id: number; ok: boolean; result?: unknown; error?: string; boot?: boolean };

let proveWorker: Worker | null = null;
let workerBroken = false;
let warming: Promise<boolean> | null = null;
let proving = false;
type OnMetrics = (metrics: ProofMetrics) => void;
let workerSeq = 0;
const workerWaiters = new Map<number, { metrics?: OnMetrics; resolve: (value: unknown) => void; reject: (error: Error) => void }>();

function proveAsset(name: string) {
  return new URL(localProve(name), window.location.href).toString();
}

function workerHandle() {
  if (workerBroken || typeof Worker === 'undefined' || !onWeb()) return null;
  if (proveWorker) return proveWorker;
  try {
    const worker = new Worker(proveAsset('prove-worker.js'));
    worker.onmessage = (event: MessageEvent<WorkerJob>) => {
      const job = workerWaiters.get(event.data.id);
      if (!job) return;
      workerWaiters.delete(event.data.id);
      // On native builds only key derivation needs WASM. Release its heap once
      // every queued operation has replied. A later unlock can spawn a new worker.
      if (worker === proveWorker && !workerWaiters.size && nativeBridge()) {
        worker.onmessage = null;
        worker.onerror = null;
        worker.terminate();
        proveWorker = null;
        warming = null;
      }
      if (event.data.boot) workerBroken = true;
      if (event.data.metrics) job.metrics?.(event.data.metrics);
      if (event.data.ok) job.resolve(event.data.result);
      else job.reject(new Error(event.data.error || 'Proof failed'));
    };
    worker.onerror = () => {
      workerBroken = true;
      const error = new Error('Prover worker failed');
      for (const job of workerWaiters.values()) job.reject(error);
      workerWaiters.clear();
      worker.terminate();
      proveWorker = null;
    };
    proveWorker = worker;
    return worker;
  } catch {
    workerBroken = true;
    return null;
  }
}

function callWorker<T>(method: 'keys' | 'shield' | 'transfer' | 'unshield' | 'warm', body: unknown, metrics?: OnMetrics): Promise<T> | null {
  const worker = workerHandle();
  if (!worker) return null;
  const id = ++workerSeq;
  return new Promise((resolve, reject) => {
    workerWaiters.set(id, { metrics, resolve: (value) => resolve(value as T), reject });
    worker.postMessage({
      id,
      queuedAt: Date.now(),
      method,
      body,
      jsUrl: proveAsset('arxon_prove.js'),
      wasmUrl: proveAsset('arxon_prove_bg.wasm'),
    });
  });
}

function onWeb(): boolean {
  return typeof window !== 'undefined' && typeof document !== 'undefined';
}

function windowBindgen(): WasmBindgen | undefined {
  return (window as unknown as { wasm_bindgen?: WasmBindgen }).wasm_bindgen;
}

async function probeJs(url: string): Promise<boolean> {
  try {
    const probe = await fetch(url, { method: 'GET' });
    return probe.ok;
  } catch {
    return false;
  }
}

async function loadWasm(): Promise<WasmBindgen | null> {
  if (wasm) return wasm;
  if (!onWeb()) {
    return null;
  }
  if (!wasmLoad) {
    wasmLoad = (async () => {
      try {
        const localJs = localProve('arxon_prove.js');
        const localBin = localProve('arxon_prove_bg.wasm');
        const local = await probeJs(localJs);
        if (!local) throw new Error('Bundled prover missing');
        const js = localJs;
        const bin = localBin;
        const existing = document.querySelector(`script[data-arxon-prove="1"]`);
        if (!existing && !windowBindgen()) {
          await new Promise<void>((resolve, reject) => {
            const s = document.createElement('script');
            s.src = js;
            s.dataset.arxonProve = '1';
            s.onload = () => resolve();
            s.onerror = () => reject(new Error('wasm script'));
            document.head.appendChild(s);
          });
        }
        const bind = windowBindgen();
        if (!bind) {
          throw new Error('wasm_bindgen missing after script load');
        }
        await bind(bin);
        wasm = bind;
        return bind;
      } catch (e) {
        wasmLoad = null;
        throw e;
      }
    })();
  }
  return wasmLoad;
}

async function runLocal<T>(
  method: 'keys' | 'shield' | 'transfer' | 'unshield',
  body: unknown,
  metrics?: OnMetrics
): Promise<T> {
  if (onWeb() && !workerBroken) {
    const pending = callWorker<T>(method, body, metrics);
    if (pending) {
      try {
        return await pending;
      } catch (e) {
        if (!workerBroken || method !== 'keys') throw e;
      }
    }
  }
  if (onWeb()) {
    try {
      const api = await loadWasm();
      if (api) {
        const start = performance.now();
        if (method !== 'keys') api.warm();
        const ready = performance.now();
        const result = JSON.parse(api[method](JSON.stringify(body))) as T;
        metrics?.({ queueMs: 0, setupMs: Math.round(ready-start), computeMs: Math.round(performance.now()-ready) });
        return result;
      }
    } catch {
      /* fall through to the in-app error below */
    }
  }
  // #region agent log
  debugWalletLog('E', 'prove.ts:call', 'prover call fallback', {
    method,
    sidecarAttempted: false,
    sidecarUrlUsed: false,
    workerBroken,
  }, 'fresh-apk');
  // #endregion
  throw new Error('In-app prover is not ready yet. Open Send again in a moment.');
}

async function call<T>(method: 'keys' | 'shield' | 'transfer' | 'unshield', body: unknown, metrics?: OnMetrics): Promise<T> {
  if (method === 'keys') return runLocal<T>(method, body);
  if (proving) throw new Error('A proof is already running. Wait for it to finish.');
  proving = true;
  try {
    const bridge = nativeBridge();
    if (labV2 && (!bridge || (body as {token?:string}).token != null))
      throw Error('V2 requires the native testnet prover and native asset.');
    if (bridge) {
      const begin = performance.now();
      const result = await proveNative<T>(bridge, method, body, computeMs => metrics?.({
        backend: 'native', computeMs, setupMs: 0,
        queueMs: Math.max(0, Math.round(performance.now() - begin) - computeMs),
      }));
      if (labV2) checkOutputs(method,result,body);
      return result;
    }
    return await runLocal<T>(method, body, m => metrics?.({ ...m, backend: 'wasm' }));
  }
  finally { proving = false; }
}

// Join the same local warm-up before reserving a proof window.
export async function prepareProver() {
  if (!onWeb()) throw Error('Wallet unavailable');
  if (proving) throw Error('A proof is already running. Wait for it to finish.');
  const bridge = nativeBridge();
  if (bridge) {
    await warmNative(bridge);
    return;
  }
  if (labV2) throw Error('V2 native prover unavailable.');
  if (!warming || workerBroken) {
    const pending = callWorker<boolean>('warm', {});
    if (!pending) {
      // Preserve bundled WebView fallback for explicit calls, without warming it in the background.
      if (!await loadWasm()) throw Error('Local prover unavailable. Reopen the wallet.');
      return;
    }
    warming = pending.catch(() => {
      warming = null;
      throw Error('Local prover setup failed. Reopen the wallet.');
    });
  }
  await warming;
}

export async function warmProver() {
  if (!onWeb() || (!nativeBridge() && !workerHandle())) return;
  try { await prepareProver(); } catch { /* Report setup failure on explicit payment. */ }
}

export function proveKeys(skHex?: string | null) {
  return call<{ sk_hex: string; pk_hex: string }>('keys', { sk_hex: skHex ?? null });
}

export function proveShield(input: {
  amountWei: bigint;
  maskBits: number;
  expiryBlock: number;
  onMetrics?: OnMetrics;
  skHex?: string | null;
  token?: string | null;
}): Promise<ShieldProof> {
  return call('shield', {
    amount_wei: input.amountWei.toString(),
    mask_bits: input.maskBits,
    expiry_block: input.expiryBlock,
    sk_hex: input.skHex ?? null,
    token: input.token ?? null,
  }, input.onMetrics);
}

export function proveTransfer(input: {
  amountWei: bigint;
  maskBits: number;
  expiryBlock: number;
  onMetrics?: OnMetrics;
  skHex: string;
  recipientPk: string;
  note: { amountWei: string; rho: string; leafIndex: number };
  leaves: string[];
  token?: string | null;
}): Promise<SpendProof> {
  return call('transfer', {
    amount_wei: input.amountWei.toString(),
    mask_bits: input.maskBits,
    expiry_block: input.expiryBlock,
    sk_hex: input.skHex,
    ...(labV2 ? splitAddress(input.recipientPk) : {recipient_pk:input.recipientPk}),
    note: {
      amount_wei: input.note.amountWei,
      rho: input.note.rho,
      leaf_index: input.note.leafIndex,
    },
    leaves: input.leaves,
    token: input.token ?? null,
  }, input.onMetrics);
}

export function proveUnshield(input: {
  amountWei: bigint;
  maskBits: number;
  expiryBlock: number;
  onMetrics?: OnMetrics;
  skHex: string;
  recipient: string;
  note: { amountWei: string; rho: string; leafIndex: number };
  leaves: string[];
  token?: string | null;
}): Promise<SpendProof> {
  return call('unshield', {
    amount_wei: input.amountWei.toString(),
    mask_bits: input.maskBits,
    expiry_block: input.expiryBlock,
    sk_hex: input.skHex,
    recipient: input.recipient,
    note: {
      amount_wei: input.note.amountWei,
      rho: input.note.rho,
      leaf_index: input.note.leafIndex,
    },
    leaves: input.leaves,
    token: input.token ?? null,
  }, input.onMetrics);
}
