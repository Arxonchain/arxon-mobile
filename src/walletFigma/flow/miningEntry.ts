// Only the bundled official wallet exposes mining before wallet setup.
export function miningEntry(screen: string, locked: boolean, bundled: boolean) {
  return bundled && !locked && ['gateway', 'slide15', 'slide16'].includes(screen);
}

export function accountRoute(path: string) {
  return ['/auth', '/reset-password', '/change-password'].some(
    base => path === base || path.startsWith(base + '/'),
  );
}

// Confirmation links may include single-use parameters. Never replay them on mode switches.
export function miningReturnPath(path: string, search: string) {
  return accountRoute(path) ? '/mine' : path + search;
}

// Keep the real navigation ID so liveNav initializes the correct setup path.
export function walletEntryScreen(screen: string, bundled: boolean) {
  return bundled && (screen === 'gateway' || screen === 'slide15') ? 'slide16' : screen;
}
