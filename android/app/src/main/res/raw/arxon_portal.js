// Only installed in regular tabs on the first party Portal. No signing interface.
(() => {
  if (window !== window.top || location.origin !== 'https://app.arxonchain.org' || !window.ArxonAccount) return;
  let account = null, pending = null, panel, sequence = 0;
  const events = new EventTarget();
  const error = (code, message) => Object.assign(new Error(message), {code});
  function clear() {
    pending?.('cancel');
    account = null;
    panel?.remove();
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
  // The hosted Portal currently starts WalletConnect immediately. Offer a choice first.
  document.addEventListener('click', e => {
    const target = e.target.closest?.('#connect, #link');
    if (!target || !e.isTrusted || !/^connect wallet$/i.test(target.textContent.trim())) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    panel?.remove();
    panel = document.createElement('dialog');
    panel.style.cssText = 'width:min(90vw,380px);padding:20px;border:1px solid #303843;background:#101216;color:white;border-radius:22px;margin:auto';
    const info = document.createElement('p');
    info.style.cssText = 'line-height:1.55;overflow-wrap:anywhere;margin:0 0 14px';
    panel.append(info);
    const button = (label, action) => {
      const b = document.createElement('button');
      b.textContent = label;
      b.style.cssText = 'width:100%;margin-top:8px;border:0;border-radius:14px;padding:14px;color:#f6f8ff;background:#222832';
      b.onclick = action;
      panel.append(b);
      return b;
    };
    const direct = button('', async () => {
      if (account) return clear();
      direct.disabled = true;
      try { await requestAccount(); update(); }
      catch (err) { info.textContent = err.message; }
      finally { direct.disabled = false; }
    });
    direct.style.background = '#a5c6ff';
    direct.style.color = '#09111e';
    function update() {
      info.textContent = account ? 'Arxon Testnet · View only · Wallet snapshot ' + account.balance + ' tARX · ' + account.address :
        'View your public testnet account on this phone. Use WalletConnect for signing.';
      direct.textContent = account ? 'Disconnect account' : 'Connect on this phone';
    }
    update();
    button('WalletConnect', () => { clear(); target.click(); });
    button('Close', () => panel.close());
    document.body.append(panel);
    panel.showModal();
  }, true);
})();
