import { BarcodeFormat, BarcodeScanner } from '@capacitor-mlkit/barcode-scanning';

export async function scanConnection(signal: AbortSignal): Promise<string> {
  const dialog = document.createElement('dialog');
  dialog.id = 'arxonCamera';
  dialog.setAttribute('aria-label', 'Scan WalletConnect QR');
  dialog.innerHTML = `
    <style>
      html:has(#arxonCamera),body:has(#arxonCamera){background:transparent!important}
      body:has(#arxonCamera)>:not(#arxonCamera){visibility:hidden!important}
      #arxonCamera::backdrop{background:transparent}
      #arxonCamera{margin:0;padding:0;border:0;background:transparent;color:white;width:100vw;height:100dvh;max-width:none;max-height:none;overflow:hidden;text-align:center}
      #arxonCamera[open]{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px}
      #arxonCamera section{width:min(73vw,44vh);aspect-ratio:1;position:relative;border:2px solid #accafe;border-radius:30px;box-shadow:0 0 0 150vmax #050911be}
      #arxonCamera strong,#arxonCamera p,#arxonCamera button{position:relative;z-index:1}
      #arxonCamera section:after{content:"";position:absolute;left:7%;right:7%;height:2px;background:#accafe;box-shadow:0 0 12px #accafe;top:50%}
      @media(prefers-reduced-motion:no-preference){#arxonCamera section:after{animation:arxonRead 2s ease-in-out infinite alternate}}
      @keyframes arxonRead{from{top:9%}to{top:91%}}
      #arxonCamera footer{position:relative;width:calc(100% - 36px);max-width:380px;box-sizing:border-box;padding:18px;background:#11161f;border:1px solid #2a3447;border-radius:24px}
      #arxonCamera p{font-size:14px;color:#c2c8d1;margin:0 0 16px}
      #arxonCamera button{width:100%;height:48px;background:#accafe;color:#0c1018;font-size:16px;font-weight:600;border-radius:12px}
    </style>
    <strong style="font-size:23px">Scan WalletConnect QR</strong>
    <section></section>
    <footer><p>Fit the dapp’s QR code inside the frame.</p>
    <button type="button">Cancel</button></footer>`;
  const handles: Array<{ remove(): Promise<void> }> = [];
  let started = false;
  let done = false;
  let finish!: (value: string) => void;
  const result = new Promise<string>(resolve => {
    finish = value => { done = true; resolve(value); };
  });
  const cancel = () => finish('');
  const hide = () => { if (document.hidden && started) cancel(); };
  try {
    if (signal.aborted) return '';
    signal.addEventListener('abort', cancel);
    if ((await BarcodeScanner.requestPermissions()).camera !== 'granted') throw Error('permission');
    if (done) return '';
    document.body.append(dialog);
    dialog.showModal();
    dialog.oncancel = cancel;
    dialog.querySelector('button')!.onclick = cancel;
    document.addEventListener('visibilitychange', hide);
    handles.push(await BarcodeScanner.addListener('barcodesScanned', ({ barcodes }) => {
      const raw = barcodes[0]?.rawValue?.trim();
      if (raw && !done) finish(raw);
    }));
    handles.push(await BarcodeScanner.addListener('scanError', () => finish('error')));
    if (done || document.hidden) return '';
    started = true;
    await BarcodeScanner.startScan({ formats: [BarcodeFormat.QrCode] });
    const code = await result;
    if (code === 'error') throw Error('camera');
    return code;
  } finally {
    signal.removeEventListener('abort', cancel);
    document.removeEventListener('visibilitychange', hide);
    dialog.remove();
    if (started) await BarcodeScanner.stopScan().catch(() => {});
    await Promise.allSettled(handles.map(h => h.remove()));
  }
}
