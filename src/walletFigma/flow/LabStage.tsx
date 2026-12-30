import { useLayoutEffect,useState } from 'react';
const key='labA.screen.audit12';
let current='';
export function LabStage({stage}:{stage:'I'|'B'|'A'|'Q'|'P'|'R'}) {
  useLayoutEffect(()=>{
    current=stage;
    try { sessionStorage.setItem(key,stage); } catch {}
  },[stage]);
  return null;
}
export function ReturnCode(){
  const [code]=useState(()=>{
    let prior='';
    try { prior=sessionStorage.getItem(key)||''; } catch {}
    return /^[IBAQP]$/.test(prior) ? (current?'S':'N')+prior : '';
  });
  useLayoutEffect(()=>{current='';try{sessionStorage.removeItem(key)}catch{}},[]);
  return code?<small style={{position:'absolute',bottom:40,color:'#96b1cd',fontSize:11}}>Lab A V12 · {code}</small>:null;
}
