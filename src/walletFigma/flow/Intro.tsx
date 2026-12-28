import { useState } from 'react';
import { chain, pocket, lock } from './introArt';

const wallet = [
  ['Arxon Chain.', 'Your privacy.', 'Choose a private transfer to keep payment details off the public explorer.'],
  ['Try Arxon', 'Testnet.', 'Get free tARX from the faucet and practice sending tokens without using real funds.'],
  ['One wallet.', 'Many networks.', 'Manage Arxon, Bitcoin, Ethereum and Solana in one place.'],
];
const miner = [
  ['Start your', 'first session.', 'Tap Start on the mining dashboard and watch your ARX-P balance grow.'],
  ['Collect your', 'ARX-P.', 'When your session ends, tap Claim to add your points to your balance.'],
  ['Pick up where', 'you left off.', 'Sign in to your mining account to see your points and progress.'],
];

const styles = `
.axIntro{position:absolute;inset:0;isolation:isolate;width:100%;height:100%;min-height:530px;overflow:hidden;background:radial-gradient(110% 65% at 25% -15%,#6abaff,#235aba 43%,#0a1b3c 74%,transparent),#050609;color:white;container-type:size}
.axIntro *{box-sizing:border-box}
.axIntro button{cursor:pointer;color:inherit;border:none;background:none;font:inherit;padding:0}
.axIntro button:active{scale:.89}
.axIntro article{position:absolute;inset:0;transition:transform .84s cubic-bezier(.6,0,.18,1);pointer-events:none}
.axIntro figure{position:absolute;inset:6% 0 52%;margin:0;display:grid;place-items:center;transition:transform .94s cubic-bezier(.58,0,.16,1)}
.axIntro figure img,.axScene{width:min(76cqw,34cqh,315px);aspect-ratio:1;object-fit:contain;animation:axHover 5s ease-in-out infinite}
.axIntro section{position:absolute;bottom:max(19%,114px);left:7%;width:86%;transition:transform .7s .09s cubic-bezier(.55,0,.18,1)}
.axIntro small{font-size:10px;letter-spacing:2px;color:#bfd8ff}
.axIntro h1{font-size:min(10.7cqw,5.6cqh,48px);margin:2cqh 0 1.4cqh;line-height:1.06;letter-spacing:-.055em;font-weight:650}
.axIntro p{font-size:clamp(13px,1.95cqh,16px);margin:0;color:#c0cada;line-height:1.5;max-width:370px}
.axIntro footer{position:absolute;bottom:3%;width:100%;height:14%;min-height:84px;display:grid;place-content:center;justify-items:center;gap:5px}
.axIntro .axPrev{position:absolute;left:calc(50% - 113px);top:calc(50% - 22px);width:44px;height:44px;background:#142136;border:1px solid #354866;border-radius:14px}
.axIntro .axNext,.axIntro .axLogin{background:linear-gradient(150deg,#e2f6ff,#86b5ff);color:#081a36;border-radius:50px;font-weight:650;box-shadow:0 5px 24px #317dff42}
.axIntro .axNext{position:relative;width:58px;height:58px;display:grid;place-items:center}
.axNext:after,.axNext:before{content:'';position:absolute;inset:-6px;border:2px solid #75b5ff;border-right-color:#315290;border-radius:47% 53% 49%;animation:axSpin 4s linear infinite}
.axNext:after{inset:-10px;animation-direction:reverse;border-color:#385ca0 #87e0ff #385ca0 #385ca0}
.axIntro .axLogin{height:46px;width:126px}
.axIntro .axSignup{font-size:14px;color:#bcd6ff;min-height:32px}
.axScene{position:relative;display:grid;place-items:center}
.axCoin,.axStack i{background:linear-gradient(125deg,#36d5ff,#00598d 55%,#032c66);border:3px solid #84cdff;box-shadow:inset 0 0 0 5px #033566,6px 3px 0 #1966a6,8px 4px 0 #70eaff,0 12px 32px #07438b99;border-radius:50%}
.axCoin{width:57%;height:64%;display:grid;place-items:center;animation:axTurn 6s ease-in-out infinite}
.axScene svg{width:70%;fill:#edfaff}
.axStack{position:absolute;bottom:20%;width:36%;height:64%}
.axStack i{position:absolute;width:100%;height:23%;display:grid;place-items:center;animation:axDrop 5s both infinite}
.axStack svg{height:100%;width:65%}
.axRing{position:absolute;inset:0;transform-style:preserve-3d;transform:rotate(-18deg) rotateX(68deg)}
.axRing b{position:absolute;inset:0;border-radius:50%;border:2px solid #98d9ff99;animation:axSpin 8s linear infinite}
.axRing b:not(:first-child){border-color:transparent}
.axRing span{position:absolute;left:46%;top:-4%;width:8%;height:8%;border-radius:50%;background:#fff;box-shadow:0 0 18px 6px #60aeff;transform:scale(1.15)}
@keyframes axSpin{to{transform:rotate(360deg)}}
@keyframes axHover{50%{translate:0 -4%}}
@keyframes axTurn{0%,100%{transform:perspective(550px) rotateY(-28deg)}50%{transform:perspective(550px) rotateY(21deg)}}
@keyframes axDrop{0%{translate:0 -350%;opacity:0}12%,84%{translate:0 0;opacity:1}95%,100%{opacity:0}}
`;

function Mark(){
  return <svg viewBox="0 0 90 70"><rect x="31" y="4" width="28" height="12" rx="6"/><rect x="17" y="22" width="25" height="12" rx="6"/><rect x="48" y="22" width="25" height="12" rx="6"/><rect x="6" y="40" width="78" height="23" rx="11"/><path fill="#056392" d="M45 45a4 4 0 0 0-2 7v6h4v-6a4 4 0 0 0-2-7"/></svg>
}
function Art({ mining, index }: { mining:boolean; index:number }){
  if (mining && index===0) return <div className="axScene">{[4,7,3].map((n,x)=>
    <div className="axStack" key={x} style={{left:x*31+'%',bottom:x===1?'13%':'21%',zIndex:x===1?2:1}}>
      {Array.from({length:n},(_,i)=><i key={i} style={{bottom:i*10+'%',animationDelay:(i*.26+x*.12)+'s'}}><Mark/></i>)}
    </div>)}</div>;
  if (mining && index===1) return <div className="axScene" style={{transformStyle:'preserve-3d'}}>
    <div className="axCoin"><Mark/></div>
    <div className="axRing">{[0,1,2].map(i=><b key={i} style={{animationDelay:-8*i/3+'s'}}><span/></b>)}</div>
  </div>;
  return <img alt="" src={mining ? lock : [lock,chain,pocket][index]}/>;
}

export function Intro({ mining=false, start=0, done }: { mining?:boolean; start?:number; done:(mode:'signin'|'signup')=>void }){
  const [page,setPage]=useState(start);
  const slides=mining?miner:wallet;
  return <div className="axIntro">
    <style>{styles}</style>
    {slides.map(([a,b,c],i)=>{
      const d=i-page;
      return <article key={a} aria-hidden={d!==0} style={{transform:'translateX('+d*105+'%)'}}>
        <figure aria-hidden style={{transform:'translateY('+Math.abs(d)*32+'%) rotate('+d*42+'deg) scale('+(d ? .66:1)+')'}}><Art mining={mining} index={i}/></figure>
        <section style={{transform:'translateX('+d*32+'%)'}}>
          <small>{mining?'MINING':'WALLET'}　0{i+1} / 03</small>
          <h1>{a}<br/><span style={{color:'#9ec5ff'}}>{b}</span></h1><p>{c}</p>
        </section>
      </article>
    })}
    <footer>
      {page>0 && <button type="button" className="axPrev" aria-label="Previous" onClick={()=>setPage(page-1)}>←</button>}
      {mining && page===2 ? <>
        <button type="button" className="axLogin" onClick={()=>done('signin')}>Sign in</button>
        <button type="button" className="axSignup" onClick={()=>done('signup')}>New here? Sign up</button>
      </> : <button type="button" className="axNext" aria-label={page===2?'Set up wallet':'Next'} onClick={()=>page===2?done('signin'):setPage(page+1)}>
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 12h16m-7-7 7 7-7 7"/></svg>
      </button>}
    </footer>
  </div>
}

export function CheckAction({label, disabled, onClick, inline=false}:{label:string;disabled:boolean;onClick:()=>void;inline?:boolean}){
  const size=inline?50:66;
  return <button type="button" aria-label={label} disabled={disabled} onClick={onClick}
    style={{position:'absolute',top:inline?423:709,left:inline?322:162,width:size,height:size,border:0,borderRadius:'30%',background:'linear-gradient(145deg,#d7f2ff,#86b6ff)',color:'#0a2449',outline:'1px solid #84cfff',outlineOffset:3,opacity:disabled ? .4:1,display:'grid',placeItems:'center',cursor:disabled?'default':'pointer',boxShadow:'0 0 24px #4087ef42'}}>
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2"><path d="m4 12 5 5 11-11"/></svg>
  </button>
}
