import {readdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {spawn} from 'node:child_process'
import {availableParallelism} from 'node:os'

const root=fileURLToPath(new URL('../../',import.meta.url))
const tests=readdirSync(new URL('.',import.meta.url)).filter(name=>/^check(?:-.*)?\.mjs$/.test(name)).sort()
const fast=process.argv.includes('--fast')
const failed=[]
const start=Date.now()
const queue=tests.slice()
if(fast)queue.sort((a,b)=>Number(b==='check-first-wallet.mjs')-Number(a==='check-first-wallet.mjs'))
async function worker(){
  while(queue.length){
    const name=queue.shift()
    const args=['--no-warnings','tools/recovery-lab/'+name]
    if(fast && name==='check-first-wallet.mjs')args.push('--accounts')
    if(!fast)console.log('Running',name)
    const status=await new Promise(resolve=>{
      const child=spawn(process.execPath,args,{cwd:root,stdio:fast?['ignore','ignore','pipe']:'inherit'})
      let reason=''
      child.stderr?.on('data',chunk=>{
        // Only report known categories. Keep fixture contents out of summaries.
        if(String(chunk).includes('ERR_MODULE_NOT_FOUND')) reason='missing dependency'
      })
      child.on('error',()=>{reason='could not start Node'})
      child.on('close',code=>{
        if(fast)console.log(code===0?'PASS':'FAIL',name,reason)
        resolve(code)
      })
    })
    if(status!==0)failed.push(name)
  }
}
await Promise.all(Array.from({length:fast?Math.min(4,availableParallelism()):1},worker))
console.log(tests.length-failed.length,'of',tests.length,'local checks passed in',((Date.now()-start)/1000).toFixed(1),'seconds. Device tests are separate.')
for(const required of ['check-v2.mjs','check-first-wallet.mjs','check-mode-portal.mjs','check-release-flows.mjs']){
  if(!tests.includes(required))failed.push(required)
}
if(failed.length){
  console.error('Incomplete checks',...failed)
  process.exitCode=1
}else if(fast)console.log('PASS account derivation and clean in-memory restore. No device changes.')
