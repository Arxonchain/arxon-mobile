// Only installed in regular tabs on the first party Portal. No signing interface.
(() => {
  if (window !== window.top || location.origin !== 'https://app.arxonchain.org' || !window.ArxonAccount) return;
  let account = null, pending = null, sequence = 0;
  const events = new EventTarget();
  const error = (code, message) => Object.assign(new Error(message), {code});
  function clear() {
    pending?.('cancel');
    account = null;
    events.dispatchEvent(new CustomEvent('accountsChanged', {detail: []}));
  }
  function requestAccount() {
    if (account) return Promise.resolve([account.address]);
    if (pending || !navigator.userActivation?.isActive) throw error(4001, 'Tap Connect to continue.');
    return new Promise((resolve, reject) => {
      const id = String(++sequence);
      const timer = setTimeout(() => finish('cancel'), 45000);
      function finish(data) {
        clearTimeout(timer);
        pending = null;
        let result;
        try { result = JSON.parse(data); } catch {}
        if (!/^0x[a-f0-9]{40}$/i.test(result?.address)) {
          reject(error(4001, data === 'cancel' ? 'Connection cancelled' : 'Unlock your wallet and enable Arxon Testnet.'));
          return;
        }
        account = result;
        const addresses = [account.address];
        events.dispatchEvent(new CustomEvent('accountsChanged', {detail: addresses.slice()}));
        resolve(addresses);
      }
      pending = finish;
      window.ArxonAccount.onmessage = e => {
        if (e.data.startsWith(id + ':')) pending?.(e.data.slice(id.length + 1));
      };
      window.ArxonAccount.postMessage('view:' + id);
    });
  }
  const listeners = new Map();
  const provider = {
    isArxon: true, chainId: '0x1c03',
    async request({method}) {
      switch (method) {
        case 'eth_chainId': return '0x1c03';
        case 'net_version': return '7171';
        case 'eth_accounts': return account ? [account.address] : [];
        case 'eth_requestAccounts': return requestAccount();
        case 'wallet_revokePermissions': clear(); return null;
        default: throw error(4200, 'Use WalletConnect for signing and other requests.');
      }
    },
    on(name, fn) {
      if (!listeners.has(fn)) listeners.set(fn, e => fn(e.detail));
      events.addEventListener(name, listeners.get(fn));
      return this;
    },
    removeListener(name, fn) {
      if (listeners.has(fn)) events.removeEventListener(name, listeners.get(fn));
      return this;
    },
    disconnect: clear
  };
  window.arxon = provider;
  if (!window.ethereum) window.ethereum = provider;
  window.addEventListener('pagehide', clear);
  document.addEventListener('visibilitychange', () => { if (document.hidden) clear(); });

  // Keep the Portal's own handlers so it receives the provider, account and disconnect events.
  function decorate() {
    const wc = document.getElementById('wc');
    if (!wc) return;
    const scope = wc.closest('dialog, [role="dialog"], #content') || wc.parentElement;
    if (!scope) return;
    const browser = Array.from(scope.querySelectorAll('button')).find(b =>
      b.dataset.arxonLocal || /^browser wallet$/i.test(b.textContent.trim()));
    if (browser && !browser.dataset.arxonLocal && window.ethereum === provider) {
      browser.dataset.arxonLocal = 'true';
      browser.textContent = 'Arxon Wallet · View only';
      browser.style.cssText = 'display:block;width:100%;min-height:48px;border:0;border-radius:16px;background:linear-gradient(150deg,#dceaff,#99bfff);color:#09111e;font-weight:650;margin:8px 0';
      wc.style.cssText = 'display:block;width:100%;min-height:48px;border:1px solid #303846;border-radius:16px;background:#1b202a;color:#edf4ff;margin:8px 0';
    }
    const failed = /relay is taking longer|relay connection failed|relay timed out/i.test(scope.textContent);
    const retry = scope.querySelector('[data-arxon-retry]');
    if (!failed) { retry?.remove(); return; }
    if (retry) return;
    const reset = document.createElement('button');
    reset.dataset.arxonRetry = 'true';
    reset.textContent = 'Reload Portal to retry WalletConnect';
    reset.style.cssText = 'width:100%;min-height:46px;padding:10px;margin-top:12px;background:#172338;border:1px solid #334969;border-radius:14px;color:#c6dcff';
    reset.onclick = () => location.reload();
    scope.append(reset);
  }
  document.addEventListener('DOMContentLoaded', () => {
    decorate();
    new MutationObserver(decorate).observe(document.body, {childList:true, subtree:true, characterData:true});
  }, {once:true});
})();
