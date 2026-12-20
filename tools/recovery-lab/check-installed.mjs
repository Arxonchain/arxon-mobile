import assert from 'node:assert/strict'
import { packagedSignals, summarize } from './compare-installed.mjs'
const key='0x4AAAAA'+'x'.repeat(16)
const result=packagedSignals([
  ['index.html', Buffer.from('<html data-arxon-wallet-v2>')],
  ['assets/a.js',Buffer.from(key+' '+key+' Retry verification')],
  ['classes2.dex',Buffer.from('ArxonInAppBrowser configureWebViewForTurnstile')],
])
assert.deepEqual(result.keys,[key])
assert.equal(result.bundledV2,true)
assert.equal(result.flags.retryButton,true)
assert.equal(result.flags.walletBrowser,false)
assert.equal(result.native.browserBridge,true)
assert.equal(result.native.cookieSetup,true)
assert.equal(result.native.v2Bridge,false)
assert.equal(summarize({server:{url:'https://example.com/auth?code=test'}},[]).origin,'https://example.com')
assert.equal(summarize({server:{hostname:'localhost',androidScheme:'https'}},[]).origin,'https://localhost')
console.log('PASS config, web and multidex marker fixtures')
