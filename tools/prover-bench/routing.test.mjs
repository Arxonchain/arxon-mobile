import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'

const bundle = await build({
  entryPoints:[fileURLToPath(new URL('../../src/chainWallet/prove.ts', import.meta.url))],
  bundle:true,write:false,format:'esm',define:{'import.meta.env.BASE_URL':'"/"'},
  plugins:[{name:'no-ingest',setup(b) {
    b.onResolve({filter:/debugWalletIngest$/},()=>({path:'noop',namespace:'stub'}))
    b.onLoad({filter:/.*/,namespace:'stub'},()=>({contents:'export function debugWalletLog(){}'}))
  }}],
})
const api = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const calls = []
let fail = false
const bridge = {postMessage(text) {
  const {id,method} = JSON.parse(text)
  calls.push(method)
  queueMicrotask(()=>bridge.onmessage({data:JSON.stringify([id,9,fail?null:method?{proofs:{}}:true])}))
}}
globalThis.window = {location:new URL('https://localhost/'),ArxonLocalProof:bridge}
window.top = window
globalThis.document = {}
let workerCalls = 0, terminated = 0
globalThis.Worker = class {
  terminate() { terminated++ }
  postMessage({id}) {
    workerCalls++
    queueMicrotask(()=>this.onmessage({data:{id,ok:true,result:true,metrics:{computeMs:1}}}))
  }
}
const input = {amountWei:1n,note:{},onMetrics:m=>assert.equal(m.backend,'native')}
await Promise.all([api.warmProver(),api.prepareProver()])
const first = api.proveShield(input)
await assert.rejects(api.proveShield(input),/already running/)
await first
await api.proveTransfer(input)
await api.proveUnshield(input)
fail = true
await assert.rejects(api.proveTransfer(input),/Native proof failed/)
assert.deepEqual(calls,[0,1,2,3,2])
assert.equal(workerCalls,0)
await Promise.all([api.proveKeys('dummy'),api.proveKeys('dummy')])
assert.equal(terminated,1)
await api.proveKeys('dummy')
assert.equal(terminated,2)
workerCalls = 0
for (const state of ['iframe','remote','missing']) {
  window.top = state === 'iframe' ? {} : window
  window.location = new URL(state === 'remote' ? 'https://example.com/' : 'https://localhost/')
  if (state === 'missing') delete window.ArxonLocalProof
  await api.proveShield({...input,onMetrics:m=>assert.equal(m.backend,'wasm')})
}
assert.equal(workerCalls,3)
assert.equal(terminated,2)
console.log('Passed native dispatch, warm-up, concurrency, failure and fallback checks')
