import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'

const bundle = await build({
  entryPoints: [fileURLToPath(new URL('../../src/chainWallet/vaultPolling.ts', import.meta.url))],
  bundle: true, write: false, format: 'esm',
})
const {watchVaultScreen,pollVault} = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const timers = new Map()
let serial = 0
globalThis.window = Object.assign(new EventTarget(),{
  setTimeout(fn,ms) { timers.set(++serial,{fn,ms}); return serial },
  clearTimeout(id) { timers.delete(id) },
})
globalThis.document = Object.assign(new EventTarget(),{hidden:false})
const calls = []
let retry = false
const stop = pollVault(async force => { calls.push(force) },()=>retry)
function delay(ms) {
  assert.equal(timers.size,1)
  assert.equal([...timers.values()][0].ms,ms)
}
async function fire() {
  const [id,task] = [...timers][0]
  timers.delete(id)
  task.fn()
  await Promise.resolve()
}
assert.deepEqual(calls,[true])
delay(20000)
const leave = watchVaultScreen()
assert.deepEqual(calls,[true,false])
delay(6000)
await fire()
retry = true
await fire()
await fire()
delay(10000)
await fire()
delay(20000)
document.hidden = true
document.dispatchEvent(new Event('visibilitychange'))
assert.equal(timers.size,0)
retry = false
document.hidden = false
document.dispatchEvent(new Event('visibilitychange'))
assert.equal(calls.at(-1),true)
await Promise.resolve()
await fire()
delay(6000)
leave()
delay(20000)
stop()
window.dispatchEvent(new Event('online'))
assert.equal(timers.size,0)
console.log('Passed foreground, screen focus, retry backoff, resume and teardown checks')
