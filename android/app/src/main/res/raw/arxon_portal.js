// Only installed in regular tabs on the first party Portal. Every signature requires a separate wallet approval.
(() => {
  if (window !== window.top || location.origin !== 'https://app.arxonchain.org' || !window.ArxonAccount) return;
  let account = null, pending = null, sequence = 0;
  const events = new EventTarget();
  let restoring = null, suspended = false;
  const transportKey = 'arxon.portal.connector';
  function prefer(name) {
    try { localStorage.setItem(transportKey, name); } catch {}
  }
  function walletConnectSelected() {
    try { return localStorage.getItem(transportKey) === 'wc'; } catch { return false; }
  }
  const error = (code, message) => Object.assign(new Error(message), {code});
  function clear(forget = true, silent = false) {
    restoring = null;
    if (account?.grant) window.ArxonAccount.postMessage(JSON.stringify({method:forget ? 'disconnect' : 'release',grant:account.grant}));
    pending?.('cancel');
    account = null;
    if (!silent) events.dispatchEvent(new CustomEvent('accountsChanged', {detail: []}));
  }
  function requestAccount(resume = false) {
    if (account) return Promise.resolve([account.address]);
    if (pending || (!resume && !navigator.userActivation?.isActive)) throw error(4001, 'Tap Connect to continue.');
    return new Promise((resolve, reject) => {
      const id = String(++sequence);
      const timer = setTimeout(() => finish('cancel'), resume ? 3000 : 45000);
      function finish(data) {
        if (pending !== finish) return;
        clearTimeout(timer);
        pending = null;
        let result;
        try { result = JSON.parse(data); } catch {}
        if (!/^0x[a-f0-9]{40}$/i.test(result?.address)) {
          reject(error(4001, data === 'cancel' ? 'Connection cancelled' : 'Unlock your wallet and enable Arxon Testnet.'));
          return;
        }
        if (!resume) prefer("direct");
        account = result;
        const addresses = [account.address];
        events.dispatchEvent(new CustomEvent('accountsChanged', {detail: addresses.slice()}));
        resolve(addresses);
      }
      pending = finish;
      window.ArxonAccount.onmessage = e => {
        if (e.data.startsWith(id + ':')) pending?.(e.data.slice(id.length + 1));
      };
      window.ArxonAccount.postMessage((resume ? 'resume:' : 'view:') + id);
    });
  }
  // Only public testnet reads. Never forward arbitrary provider methods or caller URLs.
  async function readTestnet(method, params) {
    const approved = account;
    if (!approved) throw error(4100, 'Connect Arxon Wallet first.');
    if (method === 'eth_getBalance' &&
        (typeof params?.[0] !== 'string' || params[0].toLowerCase() !== approved.address.toLowerCase() ||
         (params[1] !== undefined && params[1] !== 'latest'))) {
      throw error(4200, 'Only the connected account’s latest balance is available.');
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch('https://rpc-test.arxonchain.org', {
        method:'POST', credentials:'omit', redirect:'error', signal:controller.signal,
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({jsonrpc:'2.0',id:1,method,
          params:method === 'eth_getBalance' ? [approved.address,'latest'] : []})
      });
      const data = await response.json();
      if (!response.ok || data.id !== 1 || data.error || typeof data.result !== 'string' ||
          !/^0x[0-9a-f]+$/i.test(data.result)) throw new Error();
      if (account !== approved) throw error(4100, 'Account disconnected.');
      return data.result;
    } catch (e) {
      if (e?.code === 4100) throw e;
      throw error(-32000, 'Arxon Testnet is unavailable. Try again shortly.');
    } finally { clearTimeout(timer); }
  }
  function review(method,params) {
    if (!account?.grant || !Array.isArray(params)) throw error(4200,'Reconnect on this phone or use WalletConnect.');
    if (pending || !navigator.userActivation?.isActive) throw error(4001,'Tap the action again to review it.');
    const id=String(++sequence);
    const request=JSON.stringify({grant:account.grant,id,method,params});
    if (request.length>4096) throw error(4200,'Use WalletConnect for contract requests.');
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>finish('failed'),95000);
      function finish(value) {
        clearTimeout(timer);
        pending=null;
        if ((method==='personal_sign' ? /^0x[0-9a-f]{130}$/i : /^0x[0-9a-f]{64}$/i).test(value)) return resolve(value);
        if (value==='cancel') return reject(error(4001,'Request cancelled.'));
        if (value==='unavailable') return reject(error(4200,'Check the account and testnet balance. Only short text and simple tARX transfers are supported.'));
        reject(error(-32000,method==='eth_sendTransaction' ? 'Transfer status unknown. Check history before retrying.' : 'Signing did not finish.'));
      }
      pending=finish;
      window.ArxonAccount.onmessage=e=>{
        if (e.data.startsWith(id+':')) pending?.(e.data.slice(id.length+1));
      };
      window.ArxonAccount.postMessage(request);
    });
  }
  const listeners = new Map();
  const provider = {
    isArxon: true, chainId: '0x1c03',
    async request({method, params}) {
      switch (method) {
        case 'eth_chainId': return '0x1c03';
        case 'net_version': return '7171';
        case 'eth_getBalance':
        case 'eth_blockNumber':
        case 'eth_gasPrice': return readTestnet(method, params);
        case 'personal_sign':
        case 'eth_sendTransaction': return review(method,params);
        case 'eth_accounts':
          if (!account && !suspended && document.readyState === 'loading') resumeAccount();
          if (restoring) await restoring;
          return account ? [account.address] : [];
        case 'eth_requestAccounts':
          if (restoring) await restoring;
          return requestAccount();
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
  function resumeAccount() {
    if (document.hidden || suspended || pending || account || restoring ||
        walletConnectSelected() || window.ethereum !== provider) return;
    const task = requestAccount(true).catch(() => {
      if (restoring === task) events.dispatchEvent(new CustomEvent('accountsChanged', {detail: []}));
    }).finally(() => { if (restoring === task) restoring = null; });
    restoring = task;
  }
  function pause() {
    suspended = true;
    clear(false, true);
  }
  function resume() {
    suspended = false;
    resumeAccount();
  }
  window.addEventListener('pagehide', pause);
  window.addEventListener('pageshow', resume);
  window.addEventListener('arxon-resume', () => {
    if (account) clear(false, true);
    resume();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
    else resume();
  });

  // Keep the Portal's own handlers so it receives the provider, account and disconnect events.
  // Lab A only. Exercise the real provider and wallet review, never auto-approve.
  let transferCard;
  function renderTransfer() {
    const connected = account;
    const sign = connected?.labTransfer && connected.grant && window.ethereum === provider &&
      Array.from(document.querySelectorAll('button')).find(b => /^sign message$/i.test(b.textContent.trim()));
    if (!sign) {
      transferCard?.remove();
      transferCard = undefined;
      return;
    }
    if (transferCard?.isConnected) return;
    const card = document.createElement('section');
    transferCard = card;
    card.style.cssText = 'display:block;box-sizing:border-box;width:100%;margin:16px 0;padding:16px;border:1px solid #29313e;background:#101318;border-radius:18px;color:#f6f8ff;text-align:left';
    const title = document.createElement('strong');
    title.textContent = 'Test transfer · Lab A';
    const info = document.createElement('p');
    info.style.cssText = 'font-size:13px;line-height:1.55;color:#c0cada;margin:8px 0 14px;overflow-wrap:anywhere';
    info.textContent = 'Review 0.001 tARX to your own account on Arxon Testnet. Sending costs a network fee. Cancelling is free.';
    const button = document.createElement('button');
    button.type = 'button';
    button.style.cssText = 'width:100%;min-height:46px;padding:10px;border:0;border-radius:15px;color:#0b1018;background:linear-gradient(150deg,#dceaff,#99bfff);font-weight:650';
    button.textContent = 'Review test transfer';
    const status = document.createElement('div');
    status.setAttribute('role','status');
    status.style.cssText = 'font-size:13px;line-height:1.5;color:#bdd5ff;overflow-wrap:anywhere';
    const key = 'lab-transfer:' + connected.address.toLowerCase();
    const current = () => card.isConnected && account === connected;
    const lookup = document.createElement('details');
    lookup.style.cssText = 'margin-top:16px;color:#bdd5ff;font-size:14px';
    const summary = document.createElement('summary');
    summary.textContent = 'Check an existing self transfer';
    const input = document.createElement('input');
    input.placeholder = 'Paste transaction hash';
    input.setAttribute('aria-label','Testnet transaction hash');
    input.autocomplete = 'off';
    input.style.cssText = 'box-sizing:border-box;width:100%;margin:12px 0;padding:12px;background:#080a10;color:white;border:1px solid #323848;border-radius:12px';
    const check = document.createElement('button');
    check.type = 'button';
    check.style.cssText = button.style.cssText;
    check.textContent = 'Check receipt';
    lookup.append(summary,input,check);
    check.onclick = e => {
      if (!e.isTrusted || !current() || pending || button.disabled || lookup.hidden) return;
      const hash = input.value.trim();
      if (!/^0x[0-9a-f]{64}$/i.test(hash)) {
        status.textContent = 'Paste the full transaction hash from Explorer.';
        return;
      }
      void track(hash, true);
    };
    async function track(hash, existing = false) {
      lookup.hidden = true;
      button.disabled = true;
      button.textContent = existing ? 'Checking receipt…' : 'Submitted';
      status.style.marginTop = '12px';
      const link = document.createElement('a');
      link.href = 'https://scan.arxonchain.org/#/tx/' + hash;
      link.textContent = 'View on Explorer';
      link.style.color = '#accafe';
      const display = text => {
        status.textContent = text + ' ';
        status.append(link);
      };
      display('Waiting for confirmation.');
      let received = false;
      for (let i=0; i<(existing ? 1 : 12) && current(); i++) {
        if (i) await new Promise(resolve => setTimeout(resolve,5000));
        if (!current()) return;
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(),8000);
        try {
          const response = await fetch('https://rpc-test.arxonchain.org',{
            method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',
            redirect:'error',signal:controller.signal,
            body:JSON.stringify({jsonrpc:'2.0',id:1,method:'eth_getTransactionReceipt',params:[hash]})
          });
          const data = await response.json();
          if (!current()) return;
          if (!response.ok || data.error || data.id !== 1) continue;
          const receipt = data.result;
          if (receipt === null) { received = true; continue; }
          if (receipt.transactionHash?.toLowerCase() !== hash.toLowerCase() ||
              receipt.from?.toLowerCase() !== connected.address.toLowerCase() ||
              receipt.to?.toLowerCase() !== connected.address.toLowerCase() ||
              !/^0x[0-9a-f]+$/i.test(receipt.blockNumber) ||
              !['0x1','0x0'].includes(receipt.status)) continue;
          const success = receipt.status === '0x1';
          button.textContent = success ? 'Confirmed' : 'Failed on chain';
          display('Block ' + BigInt(receipt.blockNumber).toLocaleString('en-US') + '.');
          try { if (sessionStorage.getItem(key) === hash) sessionStorage.removeItem(key); } catch {}
          return;
        } catch { /* Keep the transaction link even if the RPC is offline. */ }
        finally { clearTimeout(timeout); }
      }
      if (!current()) return;
      if (existing) {
        lookup.hidden = false;
        button.textContent = 'Review test transfer';
        button.disabled = false;
        display(received ? 'Receipt pending or unknown. Do not resend.' : 'Could not verify this self transfer. Check the account and hash.');
        return;
      }
      display(received ? 'Still pending. Do not resend.' : 'Status unavailable. Do not resend.');
      button.textContent = 'Check status';
      button.onclick = e => { if (e.isTrusted && current() && !button.disabled) void track(hash); };
      button.disabled = false;
    }
    button.onclick = async e => {
      if (!e.isTrusted || button.disabled || pending || connected !== account || !card.isConnected) return;
      button.disabled = true;
      button.textContent = 'Waiting for wallet…';
      status.style.marginTop = '12px';
      status.textContent = 'Check the address and fee in your wallet.';
      try {
        const hash = await provider.request({method:'eth_sendTransaction',params:[{
          from:connected.address, to:connected.address, value:'0x38d7ea4c68000', chainId:'0x1c03'
        }]});
        try { sessionStorage.setItem(key,hash); } catch {}
        void track(hash);
      } catch (err) {
        if (err.code === -32000) {
          button.textContent = 'Check history';
          status.textContent = 'Status unknown. Check your account activity before retrying.';
          return;
        }
        button.disabled = false;
        button.textContent = 'Review test transfer';
        status.textContent = err.code === 4001 ? 'Review cancelled.' : err.message;
      }
    };
    card.append(title,info,button,status,lookup);
    sign.after(card);
    let previous;
    try { previous = sessionStorage.getItem(key); } catch {}
    if (/^0x[0-9a-f]{64}$/i.test(previous)) void track(previous);
  }
  events.addEventListener('accountsChanged',renderTransfer);
  function decorate() {
    renderTransfer();
    const wc = document.getElementById('wc');
    if (!wc && !document.getElementById('content')) return;
    const scope = wc?.closest('dialog, [role="dialog"], #content') || wc?.parentElement || document.getElementById('content');
    if (!scope) return;
    const browser = Array.from(scope.querySelectorAll('button')).find(b =>
      b.dataset.arxonLocal || /^browser wallet$/i.test(b.textContent.trim()));
    if (browser && !browser.dataset.arxonLocal && window.ethereum === provider) {
      browser.dataset.arxonLocal = 'true';
      browser.textContent = 'Arxon Wallet';
      const hint = document.createElement('p');
      hint.dataset.arxonHint = 'true';
      hint.textContent = 'Use WalletConnect across devices. Arxon Wallet connects directly in this browser.';
      hint.style.cssText = 'color:#bac7db;font-size:13px;line-height:1.5;margin:8px 0 14px;text-align:center';
      browser.after(hint);
      browser.setAttribute('aria-label','Connect directly with Arxon Wallet');
      browser.style.cssText = 'display:block;width:100%;min-height:48px;border:1px solid #303846;border-radius:16px;background:#1b202a;color:#edf4ff;margin:8px 0';
    }
    if (!wc) return;
    if (!wc.dataset.arxonStyled) {
      wc.dataset.arxonStyled = 'true';
      wc.style.cssText = 'display:block;width:100%;min-height:48px;border:0;border-radius:16px;background:linear-gradient(150deg,#dceaff,#99bfff);color:#09111e;font-weight:650;margin:8px 0';
      wc.addEventListener('click', event => {
        if (!event.isTrusted || wc.disabled) return;
        prefer('wc');
        if (account || restoring) clear(false, true);
      }, true);
    }
    if (browser && browser.parentElement && wc.parentElement === browser.parentElement &&
        (browser.compareDocumentPosition(wc) & 4)) browser.before(wc);
    const failed = /loading the wallet library is taking longer|relay is taking longer|relay connection failed|relay timed out/i.test(scope.textContent);
    const retry = scope.querySelector('[data-arxon-retry]');
    if (!failed) {
      retry?.remove();
      if (browser?.dataset.arxonLocal && browser.textContent === 'Arxon Wallet · Direct') browser.textContent = 'Arxon Wallet';
      return;
    }
    if (retry) return;
    if (browser?.dataset.arxonLocal && !browser.disabled) {
      browser.textContent = 'Arxon Wallet · Direct';
    }
    const reset = document.createElement('button');
    reset.dataset.arxonRetry = 'true';
    reset.type = 'button';
    reset.textContent = 'Reload to retry WalletConnect';
    reset.style.cssText = 'width:100%;min-height:46px;padding:10px;margin-top:12px;background:#172338;border:1px solid #334969;border-radius:14px;color:#c6dcff';
    reset.onclick = () => location.reload();
    scope.append(reset);
  }
  document.addEventListener('DOMContentLoaded', () => {
    decorate();
    new MutationObserver(decorate).observe(document.body, {childList:true, subtree:true, characterData:true});
  }, {once:true});
})();
