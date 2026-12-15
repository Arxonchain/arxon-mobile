import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'
const bundle = await build({
  entryPoints:[fileURLToPath(new URL('../../src/chainWallet/liveOutputs.ts', import.meta.url))],
  bundle:true,write:false,format:'esm',plugins:[{name:'fixture',setup(b){
    b.onResolve({filter:/^(viem|\.\/(chain|vaultOutputs|submit801))$/},args=>({path:args.path,namespace:'mock'}))
    b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:`
      export const outputs=[], SUBMIT_ABI=[], PRECOMPILE={submit:'0x801'}, DEFAULT_RPC='', SCAN_URL=''
      export const publicClient=()=>globalThis.client
      export const decodeFunctionData=()=>({functionName:'submitPrivateTransfer',args:[null,[],[{cm:'0xcd',cv:'0xab',encryptedNote:'0xef'}]]})
    `}))
  }}],
})
const { publicOutputs } = await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const hash='0x'+'1'.repeat(64)
globalThis.fetch=async url=>({ok:true,json:async()=>url.endsWith('.1.0.json')?[{hash,to:'0x801'}]:[[1,1]]})
for(const status of ['success','reverted','mismatch']){
  let blockRequested=false
  globalThis.client={
    getTransaction:async()=>({hash,to:'0x801',input:'0xff',blockHash:'0xaa',blockNumber:5n}),
    getTransactionReceipt:async()=>{
      await Promise.resolve()
      assert.ok(blockRequested)
      return {status:status==='reverted'?status:'success',transactionHash:hash,blockHash:'0xaa',blockNumber:5n}
    },
    getBlock:async()=>{blockRequested=true;return {hash:status==='mismatch'?'0xbb':'0xaa',timestamp:11n}},
  }
  const result=publicOutputs(['0xcd'],false)
  if(status==='mismatch') await assert.rejects(result,/Unconfirmed payment block/)
  else if(status==='success') assert.equal((await result).get('0xcd')[3].at,11000)
  else assert.equal((await result).size,0)
}
console.log('Passed concurrent lookup, receipt status and block matching checks')
