import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'

const bundle = await build({
  entryPoints: [fileURLToPath(new URL('../../src/chainWallet/vaultProgress.ts', import.meta.url))],
  bundle: true, write: false, format: 'esm',
})
const {vaultProgress, vaultLabels} = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
for (const step of ['Processing','Proving','Proved','Submitted','In block','Unknown']) {
  assert.equal(vaultProgress(step).phase, 'processing')
  assert.ok(vaultLabels[step])
}
assert.equal(vaultProgress('Reverted').phase, 'error')
assert.equal(vaultProgress('Synced').phase, 'done')
assert.equal(vaultProgress('Sync delayed').phase, 'done')
for (const step of ['Unknown','Sync delayed']) {
  assert.match(vaultProgress(step).detail, /do not resend/i)
  assert.equal(vaultProgress(step,'0x123').hash,'0x123')
}
console.log('Passed vault progress checks')
