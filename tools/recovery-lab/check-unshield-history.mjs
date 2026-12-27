// Exercise the production feed, confirmation checks and accounting with synthetic RPC results.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
const src=readFileSync(new URL('../../src/chainWallet/vaultHistory.ts',import.meta.url),'utf8')
  .replace(/^import .*$/gm,'').replace(/^export /gm,'')
const hash='0x'+'1'.repeat(64), to='0x'+'AB'.repeat(20), submit='0x'+'8'.repeat(40)
const wei=10000000000000000n
async function run({address=to.toLowerCase(),sender=false,used=true,status='success',canonical=true,own=false,active=true}={}){
  const ref={hash,to:submit}
  const rpc={
    getTransaction:async()=>({...ref,blockNumber:7n,blockHash:'block',input:'data'}),
    getTransactionReceipt:async()=>({transactionHash:hash,blockNumber:7n,blockHash:'block',status}),
    getBlock:async()=>({hash:canonical?'block':'other',timestamp:100n})
  }
  const deps={publicClient:()=>rpc,DEFAULT_RPC:'fixture',PRECOMPILE:{submit},SUBMIT_ABI:[],field:n=>n,
    decodeFunctionData:()=>({functionName:'unshield',args:[to,wei,0,[{nullifier:4n}],[],0]}),
    formatEther:n=>{assert.equal(n,wei);return '0.01'},page:async suffix=>suffix?[ref,ref]:[[1,2]]}
  const recover=Function(...Object.keys(deps),stripTypeScriptTypes(src)+'\nreturn recoverHistory')(...Object.values(deps))
  const rows=[]
  const result=await recover({address,owned:new Map(),spentValues:new Map(sender?[[4n,wei]]:[]),
    used:new Set(used?[4n]:[]),ownInputs:new Set(own||sender?[4n]:[])},()=>active,batch=>rows.push(...batch))
  assert.deepEqual(rows,result?.items??[])
  return rows
}
const received=await run()
assert.equal(received.length,1)
assert.equal(received[0].kind,'receive')
assert.equal(received[0].amount,'0.01')
assert.equal(received[0].to,to)
assert.equal(received[0].from,submit)
const other='0x'+'2'.repeat(40)
for(const address of [to,other]){
  const rows=await run({sender:true,address})
  assert.equal(rows.length,1)
  assert.equal(rows[0].kind,'unshield')
}
for(const input of [{address:other},{status:'reverted'},{canonical:false},{used:false},{own:true},{active:false}])
  assert.deepEqual(await run(input),[])
console.log('PASS public unshield receipt, sender and self history, duplicate feed, stale account and invalid confirmations')
