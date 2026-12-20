// A bundled V2 wallet still requires the native codec if the Android bridge fails to load.
export function requiresNativeV2() {
  return typeof document !== 'undefined' && (
    document.documentElement.hasAttribute('data-arxon-wallet-v2') ||
    document.documentElement.hasAttribute('data-arxon-v2-lab') ||
    (typeof window !== 'undefined' && 'ArxonV2Proof' in window)
  );
}
