import {useEffect,useRef} from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight, X } from 'lucide-react';
import arxonLogo from '@/assets/arxon-icon-dark.svg';
import { neon } from '@/features/arxon-v2/design/neonTokens';
import { frostWash } from '@/walletFigma/flow/LiveScroll';

export default function ConnectWalletModal({
  open,
  onClose,
  onPickArxon,
}: {
  open: boolean;
  onClose: () => void;
  onPickArxon: () => void;
}) {
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const el=dialog.current;
    if(open && el && !el.open)el.showModal();
    return ()=>{if(el?.open)el.close()};
  },[open]);
  if(!open)return null;

  return createPortal(
<dialog className="aPicker" ref={dialog} aria-label="Connect wallet" onCancel={onClose}
 onClick={e=>{if(e.target===dialog.current)onClose()}}>
  <div style={{...frostWash,fontFamily:neon.font,padding:18,background:'#101824'}}>
    <header><strong>Connect wallet</strong><button type="button" aria-label="Close" onClick={onClose}><X size={17}/></button></header>
    <button type="button" onClick={onPickArxon} className="aChoice">
      <span><img alt="" width={26} height={26} src={arxonLogo}/></span>
      <div><strong>Arxon Wallet</strong><small>On this device</small></div><ChevronRight size={18}/>
    </button>
  </div>
</dialog>,document.body);
}
