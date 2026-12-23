type Listener = (url: string | null) => void;

const listeners = new Set<Listener>();
let current: string | null = null;
let nativeOpen = false;
let minimized = false;
export function hasMinimizedTabs() { return minimized; }
export function resumeTabs() {
  const bridge = bridgeObject();
  if (!minimized || !bridge?.resumeTabs) return;
  bridge.resumeTabs();
  minimized = false;
  nativeOpen = true;
  emit('about:blank');
}

type NativeBrowser = {
  resumeTabs?: () => void;
  open: (url: string) => void;
  close: () => void;
  back: () => void;
  forward?: () => void;
  reload: () => void;
};

function bridgeObject(): NativeBrowser | null {
  try {
    const bridge = (window as unknown as { ArxonInAppBrowser?: NativeBrowser }).ArxonInAppBrowser;
    return bridge || null;
  } catch {
    return null;
  }
}

/**
 * Android JavascriptInterface methods are not `typeof === 'function'`.
 * If the object exists, call it — that is the MetaMask/Phantom-style WebView.
 */
function nativeBrowser(): NativeBrowser | null {
  const bridge = bridgeObject();
  if (!bridge) return null;
  try {
    return {
      open: (url) => {
        bridge.open(url);
      },
      close: () => {
        bridge.close();
      },
      back: () => {
        bridge.back();
      },
      forward: () => {
        bridge.forward?.();
      },
      reload: () => {
        bridge.reload();
      },
    };
  } catch {
    return null;
  }
}

function emit(url: string | null) {
  current = url;
  listeners.forEach((fn) => fn(url));
}

function attachNativeHooks() {
  try {
    const w = window as unknown as {
      __arxonBrowseMinimized?: () => void;
      __arxonBrowseClosed?: () => void;
      __arxonBrowseUrl?: (url: string) => void;
    };
    w.__arxonBrowseMinimized = () => {
      minimized = true;
      nativeOpen = false;
      emit(null);
    };
    w.__arxonBrowseClosed = () => {
      minimized = false;
      nativeOpen = false;
      emit(null);
    };
    w.__arxonBrowseUrl = (url) => {
      if (url) current = url;
    };
  } catch {
    /* SSR */
  }
}

if (typeof window !== 'undefined') attachNativeHooks();

export function hasNativeInAppBrowse() {
  return nativeBrowser() !== null;
}

export function subscribeInAppBrowse(listener: Listener) {
  listeners.add(listener);
  listener(current);
  return () => {
    listeners.delete(listener);
  };
}

export function closeInAppBrowse() {
  try {
    nativeBrowser()?.close();
  } catch {
    /* overlay only */
  }
  nativeOpen = false;
  emit(null);
}

export function backInAppBrowse() {
  try {
    nativeBrowser()?.back();
  } catch {
    /* overlay only */
  }
}

export function forwardInAppBrowse() {
  try {
    nativeBrowser()?.forward?.();
  } catch {
    /* overlay only */
  }
}

export function reloadInAppBrowse() {
  try {
    nativeBrowser()?.reload();
  } catch {
    /* overlay only */
  }
}

export function usingNativeInAppBrowse() {
  return nativeOpen;
}

export function isBrowseOpen() {
  return nativeOpen || current != null;
}

const WALLET_HOSTS = new Set([
  '127.0.0.1',
  'localhost',
  '0.0.0.0',
  '::1',
  'arxon-mobile.pages.dev',
]);

/** https/http sites only. Never the wallet origin, javascript:, or file:. */
export function safeBrowseUrl(raw: string): string | null {
  const href = raw.trim();
  if (!href) return null;
  if (/^(javascript|file|data|blob|content|intent):/i.test(href)) return null;
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (WALLET_HOSTS.has(host) || host.endsWith('.localhost')) return null;
  if (url.origin === 'https://scan.arxonchain.org' && /^\/tx\/0x[a-f0-9]{64}\/?$/i.test(url.pathname)) {
    return url.origin + '/#' + url.pathname.replace(/\/$/, '');
  }
  return url.toString();
}

export function openInAppBrowse(url: string) {
  const trimmed = url.trim();
  if (!trimmed) return;
  if (trimmed.startsWith('mailto:')) {
    window.location.href = trimmed;
    return;
  }
  const href = safeBrowseUrl(trimmed);
  if (!href) return;
  attachNativeHooks();
  const native = nativeBrowser();
  if (native) {
    minimized = false;
    nativeOpen = true;
    emit(href);
    try {
      native.open(href);
      return;
    } catch {
      nativeOpen = false;
    }
  }
  nativeOpen = false;
  emit(href);
}

export function hostOfBrowse(url: string) {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return url.replace(/^https?:\/\//, '').split('/')[0] || url;
  }
}
