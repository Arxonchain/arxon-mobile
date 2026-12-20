import assert from 'node:assert/strict'
import { safeBrowseUrl, openInAppBrowse, isBrowseOpen } from '../../src/walletFigma/flow/inAppBrowse.ts'
import { toBrowseUrl, recordBrowseVisit } from '../../src/walletFigma/flow/browseHistory.ts'
const opened = []
globalThis.window = { ArxonInAppBrowser: {open: url => opened.push(url)} }
for (const url of ['https://arxon-mobile.pages.dev/auth','https://localhost','https://127.0.0.1','javascript:void(0)','file:///tmp/data']) {
  assert.equal(safeBrowseUrl(url),null)
  openInAppBrowse(url)
}
assert.equal(isBrowseOpen(),false)
assert.deepEqual(opened,[])
const site = toBrowseUrl(' example.com ')
openInAppBrowse(site)
assert.deepEqual(opened,['https://example.com/'])
assert.doesNotThrow(()=>recordBrowseVisit('Example',site))
console.log('PASS Explore address policy, native open dispatch and unavailable history storage')
