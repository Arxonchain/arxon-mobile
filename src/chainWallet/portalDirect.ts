import { useLayoutEffect } from 'react';
import { formatEther, isAddress, type Address } from 'viem';
import { DEFAULT_RPC, publicClient, walletClient } from './chain';
import { resolveAccount } from './keys';
import { autoLockDue, currentPassword, sessionStore } from './session';
import { miningVisible } from '@/lib/notificationMode';

type State = { address: Address | null; mnemonic: string | null; accountIndex: number; locked: boolean; ready: boolean };
type Host = {
  portalReview(id: string, text: string): void;
  portalFinish(id: string, result: string): void;
  portalCurrent(id: string): boolean;
  portalApproved(id: string): boolean;
};

export function parsePortal(method: string, params: unknown, address: string) {
  if (!Array.isArray(params)) throw Error();
  if (method === 'personal_sign') {
    if (params.length !== 2 || typeof params[0] !== 'string' ||
        typeof params[1] !== 'string' || params[1].toLowerCase() !== address.toLowerCase()) throw Error();
    let message = params[0];
    if (/^0x/i.test(message)) {
      if (!/^0x(?:[0-9a-f]{2})+$/i.test(message)) throw Error();
      message = message.slice(2).replace(/../g, pair => String.fromCharCode(parseInt(pair,16)));
    }
    // Only short, legible text. No binary digests, control codes or hidden characters.
    if (!/^[ -~]{1,240}$/.test(message) || message.trim() !== message ||
        /^(?:0x)?[a-f0-9]{64}$/i.test(message)) throw Error();
    return { kind:'message' as const, message };
  }
  const tx = params[0];
  if (method !== 'eth_sendTransaction' || params.length !== 1 || !tx || typeof tx !== 'object' ||
      Object.keys(tx).some(k => !['from','to','value','data','chainId'].includes(k)) ||
      typeof tx.from !== 'string' || tx.from.toLowerCase() !== address.toLowerCase() ||
      typeof tx.to !== 'string' || !isAddress(tx.to) || BigInt(tx.to) <= 65535n ||
      (tx.chainId !== undefined && ![7171,'7171','0x1c03'].includes(tx.chainId)) ||
      (tx.data !== undefined && tx.data !== '0x') || typeof tx.value !== 'string' ||
      !/^0x[0-9a-f]{1,64}$/i.test(tx.value) || BigInt(tx.value) === 0n) throw Error();
  return { kind:'transfer' as const, to:tx.to as Address, value:BigInt(tx.value) };
}

// Runs only in the bundled wallet. The Portal never receives a signing key.
export function usePortalDirect({address, mnemonic, accountIndex, locked, ready}: State, enabled: boolean) {
  useLayoutEffect(() => {
    const host = (window as Window & { ArxonInAppBrowser?: Host }).ArxonInAppBrowser;
    if (!enabled || !ready || locked || !address || !mnemonic || !host?.portalCurrent) return;
    let active = true;
    let job: { id:string; run:()=>Promise<string> } | undefined;
    const valid = (id:string) => active && document.visibilityState === 'visible' && !miningVisible() &&
      !!currentPassword() && !autoLockDue() && sessionStore.testnetAdded() &&
      accountIndex === sessionStore.accountIndex() && host.portalCurrent(id);
    const prepare = async (event: Event) => {
      const {id, method, params, owner} = (event as CustomEvent).detail || {};
      if (typeof id !== 'string' || !valid(id)) return;
      try {
        if (owner !== address || resolveAccount(mnemonic,accountIndex).address !== address) throw Error();
        const input = parsePortal(method,params,address);
        let review = 'Account\n' + address + '\n\n';
        let run: () => Promise<string>;
        if (input.kind === 'message') {
          review += 'Message\n' + JSON.stringify(input.message) + '\n\nA signature can authorize access. Only sign a message you recognize.';
          run = () => resolveAccount(mnemonic,accountIndex).signMessage({message:input.message});
        } else {
          const rpc = publicClient(DEFAULT_RPC);
          const {to,value} = input;
          const [chain,code,gas,gasPrice,nonce,balance] = await Promise.all([
            rpc.getChainId(),rpc.getCode({address:to}),rpc.estimateGas({account:address,to,value}),
            rpc.getGasPrice(),rpc.getTransactionCount({address,blockTag:'pending'}),rpc.getBalance({address})
          ]);
          if (chain !== 7171 || (code && code !== '0x') || gas !== 21000n || gasPrice <= 0n ||
              value + gas * gasPrice > balance) throw Error();
          review += 'Send ' + formatEther(value) + ' tARX\nTo\n' + to +
            '\n\nMaximum fee  ' + formatEther(gas * gasPrice) + ' tARX\nMaximum total  ' + formatEther(value + gas * gasPrice) + ' tARX';
          run = async () => {
            const client = walletClient(DEFAULT_RPC,mnemonic,accountIndex);
            const signed = await client.signTransaction({type:'legacy',to,value,gas,gasPrice,nonce,chainId:7171});
            if (!valid(id)) throw Error();
            return rpc.sendRawTransaction({serializedTransaction:signed});
          };
        }
        if (!valid(id)) throw Error();
        job = {id,run};
        host.portalReview(id,review);
      } catch { host.portalFinish(id,'unavailable'); }
    };
    const approve = async (event:Event) => {
      const id = (event as CustomEvent).detail;
      if (!job || job.id !== id) return;
      const task = job;
      job = undefined;
      if (!valid(id) || !host.portalApproved(id)) { host.portalFinish(id,'cancel'); return; }
      try { host.portalFinish(id,await task.run()); }
      catch { host.portalFinish(id,'failed'); }
    };
    window.addEventListener('arxon:prepare',prepare);
    window.addEventListener('arxon:approve',approve);
    return () => {
      active = false;
      window.removeEventListener('arxon:prepare',prepare);
      window.removeEventListener('arxon:approve',approve);
      if (job) host.portalFinish(job.id,'cancel');
    };
  }, [address,mnemonic,accountIndex,locked,ready,enabled]);
}
