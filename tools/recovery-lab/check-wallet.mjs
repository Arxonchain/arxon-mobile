import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {cpSync,mkdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {stripTypeScriptTypes} from 'node:module'
import {createLabDir,stageWallet,verifyWallet} from './run.mjs'
import {requiresNativeV2} from '../../src/chainWallet/v2Mode.ts'

const base = fileURLToPath(new URL('../../android/app/',import.meta.url))
const dir = createLabDir(tmpdir())
const app = join(dir,'app')
const read = p=>readFileSync(join(app,p),'utf8')
const write = (p,v)=>{mkdirSync(dirname(join(app,p)),{recursive:true});writeFileSync(join(app,p),v)}
const plugin = 'java/xyz/arxonchain/app/ArxonProverPlugin.java'
const assets = 'src/main/assets/'
const config = assets+'capacitor.config.json'
const lib = join(app,'prover')
try {
  for(const path of ['build.gradle','src/debug/'+plugin,'src/main/AndroidManifest.xml',
    'src/main/java/xyz/arxonchain/app/MainActivity.java']) cpSync(join(base,path),join(app,path))
  const local={hostname:'localhost',androidScheme:'https',cleartext:false}
  const configure=server=>write(config,JSON.stringify({appId:'xyz.arxonchain.app',server,plugins:{CapacitorHttp:{enabled:true,other:'preserved'},LocalNotifications:{enabled:true}}}))
  for(const bad of [{...local,url:'https://example.org'},{...local,cleartext:true},{...local,hostname:'example.org'}]){
    configure(bad)
    assert.throws(()=>stageWallet(dir,lib),/local HTTPS/)
  }
  configure(local)
  write(assets+'public/index.html','<html><head></head></html>')
  write(assets+'public/assets/main.js','ArxonV2Proof data-arxon-wallet-v2')
  assert.throws(()=>stageWallet(dir,lib),/ENOENT/)
  write('prover/libarxon_prover.so','sample')
  write('prover/sha256','bad')
  assert.throws(()=>stageWallet(dir,lib),/checksum/)
  write('prover/sha256',createHash('sha256').update('sample').digest('hex'))
  stageWallet(dir,lib)
  const cfg=JSON.parse(read(config))
  assert.equal(cfg.plugins.CapacitorUpdater.autoUpdate,false)
  assert.equal(cfg.plugins.LocalNotifications.enabled,true)
  assert.deepEqual(cfg.plugins.CapacitorHttp,{enabled:false,other:'preserved'})
  assert.equal(cfg.android.webContentsDebuggingEnabled,false)
  assert.equal(cfg.server.url,undefined)
  assert.match(read('build.gradle'),/signingConfig = null/)
  assert.doesNotMatch(read('build.gradle'),/signingConfig signingConfigs.debug/)
  assert.match(read('build.gradle'),/releaseImplementation "androidx.webkit:webkit:/)
  assert.match(read('src/release/'+plugin),/ArxonV2Proof/)
  assert.match(read('src/release/'+plugin),/method > 4/)
  assert.match(read('src/main/AndroidManifest.xml'),/allowBackup="false"/)
  assert.match(read('src/main/AndroidManifest.xml'),/android.intent.action.VIEW/)
  const html=read(assets+'public/index.html')
  assert.match(html,/data-arxon-wallet-v2 data-arxon-candidate/)
  assert.doesNotMatch(html,/data-arxon-v2-lab|LAB [A-Z]/)
  const badge="package: name='xyz.arxonchain.app'"
  const tree='android:allowBackup=(type 0x12)0x0\nandroid:usesCleartextTraffic=(type 0x12)0x0'
  const list='lib/arm64-v8a/libarxon_prover.so\nassets/public/index.html\nassets/capacitor.config.json\nassets/capacitor.plugins.json'
  verifyWallet(badge,tree,list)
  assert.throws(()=>verifyWallet(badge.replace('.app','.app.recoveryg'),tree,list))
  assert.throws(()=>verifyWallet(badge,tree,list+'\nMETA-INF/CERT.RSA'))
  assert.throws(()=>verifyWallet(badge,tree,list.replace('arm64','x86')))
  assert.throws(()=>verifyWallet(badge+' application-debuggable',tree,list))
  assert.throws(()=>verifyWallet(badge,tree.replace('allowBackup','unexpected'),list))
} finally {rmSync(dir,{recursive:true,force:true})}

// Run the actual bridge selector without a phone or secret material.
const ts=readFileSync(new URL('../../src/chainWallet/nativeProver.ts',import.meta.url),'utf8')
const js=stripTypeScriptTypes(ts.replace(/^import .*v2Mode';/,'').replaceAll('export function','function').replaceAll('export async function','async function'))
const bridge=new Function('requiresNativeV2',js+'\nreturn nativeBridge;')(requiresNativeV2)
globalThis.window={location:{origin:'https://localhost'},ArxonLocalProof:{}}
window.top=window
let marker=''
globalThis.document={documentElement:{hasAttribute:n=>n===marker}}
assert.equal(bridge(),window.ArxonLocalProof)
for(marker of ['data-arxon-wallet-v2','data-arxon-v2-lab']){
  assert.equal(requiresNativeV2(),true)
  assert.equal(bridge(),undefined)
  window.ArxonV2Proof={}
  assert.equal(bridge(),window.ArxonV2Proof)
  window.location.origin='https://arxon-mobile.pages.dev'
  assert.equal(bridge(),undefined)
  window.location.origin='https://localhost'
  window.top={}
  assert.equal(bridge(),undefined)
  window.top=window
  delete window.ArxonV2Proof
}
console.log('PASS unsigned wallet staging, native-only routing, origin, package and manifest checks')
