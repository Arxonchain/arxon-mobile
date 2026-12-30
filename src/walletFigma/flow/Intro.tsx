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
.axIntro{position:absolute;inset:0;isolation:isolate;width:100%;height:100%;min-height:0;overflow:hidden;background:radial-gradient(110% 65% at 25% -15%,#6abaff,#235aba 43%,#0a1b3c 74%,transparent),#050609;color:white;container-type:size}
.axIntro *{box-sizing:border-box}
.axIntro button{touch-action:manipulation;cursor:pointer;color:inherit;border:none;background:none;font:inherit;padding:0}
.axIntro button:active{scale:.89}
.axIntro article{position:absolute;inset:0;transition:transform .52s cubic-bezier(.32,0,.18,1);pointer-events:none}
.axIntro figure{position:absolute;inset:12% 0 46%;margin:0;display:grid;place-items:center;transition:transform .61s cubic-bezier(.32,0,.16,1)}
.axFloat,.axScene{width:min(76cqw,34cqh,315px);aspect-ratio:1;object-fit:contain;animation:axHover 5s ease-in-out infinite}
.axFloat{position:relative;animation:axLevel 5s ease-in-out infinite}
.axFloat img{width:100%;height:100%;object-fit:contain;display:block}
@keyframes axLevel{0%,100%{top:0}50%{top:-3%}}
.axIntro section{position:absolute;bottom:max(19%,114px);left:7%;width:86%;transition:transform .48s .04s cubic-bezier(.32,0,.18,1)}
.axIntro small{font-size:10px;letter-spacing:2px;color:#bfd8ff}
.axIntro h1{font-size:min(10.7cqw,5.6cqh,48px);margin:2cqh 0 1.4cqh;line-height:1.06;letter-spacing:-.055em;font-weight:650}
.axIntro p{font-size:clamp(13px,1.95cqh,16px);margin:0;color:#c0cada;line-height:1.5;max-width:370px}
.axIntro footer{position:absolute;bottom:max(3%,env(safe-area-inset-bottom,0px));width:100%;height:14%;min-height:84px;display:grid;place-content:center;justify-items:center;gap:5px}
.axIntro .axPrev{position:absolute;left:calc(50% - 113px);top:calc(50% - 22px);width:44px;height:44px;background:#142136;border:1px solid #354866;border-radius:14px}
.axIntro .axNext,.axIntro .axLogin{background:linear-gradient(150deg,#e2f6ff,#86b5ff);color:#081a36;border-radius:50px;font-weight:650;box-shadow:0 5px 24px #317dff42}
.axIntro .axNext{position:relative;width:58px;height:58px;display:grid;place-items:center}
.axNext:after,.axNext:before{content:'';position:absolute;inset:-6px;border:2px solid #75b5ff;border-right-color:#315290;border-radius:47% 53% 49%;animation:axSpin 4s linear infinite}
.axNext:after{inset:-10px;animation-direction:reverse;border-color:#385ca0 #87e0ff #385ca0 #385ca0}
.axIntro .axLogin{height:46px;width:126px}
.axIntro .axSignup{font-size:14px;color:#bcd6ff;min-height:32px}
.axScene{position:relative;display:grid;place-items:center}
.axCoin{position:absolute;inset:14%;background:url('/lab-art/turn.png') no-repeat;background-size:800% 800%;animation:axCols .4s steps(8,end) infinite,axRows 3.2s steps(8,end) infinite}
@keyframes axCols{from{background-position-x:0%}to{background-position-x:114.285714%}}
@keyframes axRows{from{background-position-y:0%}to{background-position-y:114.285714%}}
.axPile{width:min(85cqw,40cqh,355px);aspect-ratio:1;position:relative;isolation:isolate}
.axPile:before{content:'';position:absolute;inset:56% 0 2%;background:radial-gradient(ellipse,#378cff52,transparent 69%)}
@keyframes axFall{from{transform:translateY(-93%);opacity:0}32%{opacity:1}to{transform:translateY(0);opacity:1}}
.axStack{position:absolute;width:46%;aspect-ratio:1}
.axStack:before{content:'';position:absolute;inset:40% -4% 13%;background:radial-gradient(ellipse,#000d,transparent 70%)}
.axStack img{width:100%;height:100%;position:absolute;left:0;display:block}
.axStack img:not(:first-child){animation:axFall .31s cubic-bezier(.42,0,.88,.68) both}
.axHero{position:absolute;width:41%;left:46%;top:51%;transform:rotate(18deg);filter:drop-shadow(-6px 10px 9px #0009)}
.axArc{position:absolute;inset:0;width:100%;height:100%;overflow:visible;transform:rotate(-18deg);pointer-events:none}
.axArc.front{clip-path:inset(50% -15% -15%)}
.axArc.rear{clip-path:inset(-15% -15% 50%);opacity:.78}
@keyframes axSpin{to{transform:rotate(360deg)}}
@keyframes axHover{50%{translate:0 -4%}}

`;

function Orbit({side}:{side:'front'|'rear'}){
  return <svg className={'axArc '+side} viewBox="0 0 320 320">
    <ellipse cx="160" cy="160" rx="142" ry="62" fill="none" stroke={side==='front'?'#99d9ff':'#5887c4'} strokeWidth={side==='front'?1.6:1}/>
    {[0,1,2].map(i=><g key={i}>
      <animateMotion path="M302 160A142 62 0 1 1 18 160A142 62 0 1 1 302 160" dur="9.6s" begin={(-3.2*i)+'s'} repeatCount="indefinite"/>
      <image href="/lab-art/point.png" x="-19" y="-19" width="38" height="38">
        <animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="9.6s" repeatCount="indefinite"/>
      </image>
    </g>)}
  </svg>
}
function Art({ mining, index }: { mining:boolean; index:number }){
  if (mining && index===0) return <div className="axPile">
    {[[27,39,10],[1,55,5],[53,50,4]].map(([left,top,n],x)=>
      <div className="axStack" key={x} style={{left:left+'%',top:top+'%'}}>
        {Array.from({length:n},(_,i)=><img alt="" key={i}
          src={i===n-1 ? '/lab-art/crown.png':'/lab-art/edge.png'}
          style={{bottom:i*10.25+'%',animationDelay:(i*.21+x*.075)+'s'}}/>)}
      </div>)}
    <img alt="" className="axHero" src="/lab-art/medal.png"/>
  </div>;
  if (mining && index===1) return <div className="axScene">
    <Orbit side="rear"/>
    <div className="axCoin"/>
    <Orbit side="front"/>
  </div>;
  return <div className="axFloat"><img alt="" src={mining ? lock : [lock,chain,pocket][index]}/></div>;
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
      {page>0 && !(mining && page===2) && <button type="button" className="axPrev" aria-label="Previous" onClick={()=>setPage(page-1)}>←</button>}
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
