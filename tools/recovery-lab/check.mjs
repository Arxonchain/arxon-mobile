import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { createLabDir, stage, verify, stageBrowserHttp, stageCandidate, verifyCandidate } from './run.mjs'

const base = fileURLToPath(new URL('../../android/app/',import.meta.url))
for (const bad of ['main','../A','a','K',undefined]) assert.throws(()=>stage('',bad),/Choose a lab/)
for (const test of ['A','B','C','D','E','F','G','H','I','J','onboarding']) {
  const onboarding = test === 'onboarding'
  const slot = onboarding ? 'A' : test
  const dir = createLabDir(tmpdir())
  const id = 'xyz.arxonchain.app.recovery'+slot.toLowerCase()
  const path = p => join(dir,'app',p)
  const write = (p,text) => {mkdirSync(dirname(path(p)),{recursive:true});writeFileSync(path(p),text)}
  const read = p => readFileSync(path(p),'utf8')
  const assets = 'src/main/assets/'
  try {
    assert.match(basename(dir), /^arl-[a-zA-Z0-9]+$/, "Invalid Gradle root directory name")
    for (const p of ['build.gradle','src/main/AndroidManifest.xml','src/debug/AndroidManifest.xml',
      'src/main/res/values/strings.xml','src/main/java/xyz/arxonchain/app/MainActivity.java'])
      write(p,readFileSync(join(base,p)))
    write('capacitor.build.gradle',"implementation project(':capacitor-push-notifications')\n")
    write('src/debug/jniLibs/arm64-v8a/libarxon_prover.so','fixture')
    write(assets+'capacitor.config.json',JSON.stringify({appId:'xyz.arxonchain.app',plugins:{CapacitorHttp:{enabled:true}},server:{hostname:'localhost',androidScheme:'https'}}))
    write(assets+'capacitor.plugins.json','[{"pkg":"@capacitor/push-notifications"},{"pkg":"@capacitor/app"}]')
    write(assets+'public/index.html','<html><head></head></html>')
    const plugin='src/debug/java/xyz/arxonchain/app/ArxonProverPlugin.java'
    write(plugin,readFileSync(join(base,plugin)))
    write(assets+'public/assets/main.js','ArxonV2Proof')
    write('lib/libarxon_prover.so','v2')
    write('lib/sha256','bad')
    if (onboarding || ['G','H','I','J'].includes(slot)) assert.throws(()=>stage(dir,slot,path('lib'),onboarding),/checksum/)
    write('lib/sha256',createHash('sha256').update('v2').digest('hex'))
    stage(dir,slot,path('lib'),onboarding)
    const v2=onboarding || ['G','H','I','J'].includes(slot)
    assert.equal(read(plugin).includes('ArxonV2Proof'),v2)
    assert.equal(read(plugin).includes('method > 4'),v2)
    assert.equal(read(assets+'public/index.html').includes('data-arxon-v2-lab'),v2)
    assert.equal(read('src/debug/jniLibs/arm64-v8a/libarxon_prover.so'),v2?'v2':'fixture')
    const config = JSON.parse(read(assets+'capacitor.config.json'))
    assert.equal(config.appId,id)
    assert.equal(config.plugins.CapacitorUpdater.autoUpdate,false)
    assert.equal(config.server.url,undefined)
    assert.equal(JSON.parse(read(assets+'capacitor.plugins.json')).length,1)
    assert.ok(read('build.gradle').includes('applicationId "'+id+'"'))
    assert.ok(read('build.gradle').includes('namespace = "xyz.arxonchain.app"'))
    assert.ok(read(assets+'public/index.html').includes('LAB '+slot))
    assert.ok(read('src/main/res/values/strings.xml').includes('Arxon Lab '+slot))
    const manifest = read('src/main/AndroidManifest.xml')
    assert.ok(manifest.includes('android:allowBackup="false"'))
    assert.ok(manifest.includes('android.intent.category.LAUNCHER'))
    assert.ok(!manifest.includes('android.intent.action.VIEW'))
    const badge = "package: name='"+id+"'\napplication-label:'Arxon Lab "+slot+"'"
    const tree = 'A: android:allowBackup(0x01010280)=(type 0x12)0x0\nA: android:authorities="'+id+'.fileprovider"'
    const files = 'lib/arm64-v8a/libarxon_prover.so\r\nassets/public/index.html\r\nassets/capacitor.config.json\r\n'
    verify(slot,badge,tree,files)
    assert.throws(()=>verify(slot,badge.replace(id,'xyz.arxonchain.app'),tree,files),/package/)
    assert.throws(()=>verify(slot,badge,tree.replace('0x0\n','0xffffffff\n'),files),/Backup/)
    assert.throws(()=>verify(slot,badge,tree+'\nE: intent-filter\nA: android:name="android.intent.action.VIEW"',files),/link/)
    assert.throws(()=>verify(slot,badge,tree.replace(id,'xyz.arxonchain.app'),files),/provider/)
    assert.throws(()=>verify(slot,badge,tree,''),/Missing/)
    const webkit = 'releaseImplementation "androidx.webkit:webkit:${rootProject.ext.androidxWebkitVersion}"'
    assert.ok(!read('build.gradle').includes(webkit))
    const bundled = onboarding || slot === 'I' || slot === 'J'
    if (bundled || slot === 'G' || slot === 'H') {
      assert.ok(read(plugin).includes('import androidx.webkit.WebViewCompat;'))
      stageCandidate(dir,slot)
      assert.equal(config.plugins.CapacitorHttp.enabled,true)
      if (bundled) {
        config.plugins.CapacitorHttp.enabled = false
        assert.deepEqual(JSON.parse(read(assets+'capacitor.config.json')),config)
      } else {
        assert.deepEqual(JSON.parse(read(assets+'capacitor.config.json')),config)
        assert.throws(()=>stageBrowserHttp(dir),/isolated Lab A/)
      }
      assert.equal(read(assets+"public/index.html").includes("data-arxon-wallet-v2"),bundled)
      assert.equal(read('build.gradle').split(webkit).length,2)
      assert.ok(read('build.gradle').includes('dependencies {\n    '+webkit))
      assert.ok(read('build.gradle').includes('debuggable false'))
      assert.ok(read('build.gradle').includes('signingConfig signingConfigs.debug'))
      assert.ok(read(plugin.replace('debug','release')).includes('ArxonV2Proof'))
      assert.equal(read('src/release/jniLibs/arm64-v8a/libarxon_prover.so'),'v2')
      assert.ok(read('src/main/java/xyz/arxonchain/app/MainActivity.java').includes('registerPlugin(ArxonProverPlugin.class)'))
      assert.ok(read(assets+'public/index.html').includes('data-arxon-candidate'))
      const safe=tree+'\nA: android:usesCleartextTraffic(0x010104ec)=(type 0x12)0x0'
      verifyCandidate(badge,safe)
      assert.throws(()=>verifyCandidate(badge,tree),/Cleartext/)
      assert.throws(()=>verifyCandidate(badge+' application-debuggable',safe),/debuggable/)
      assert.throws(()=>verifyCandidate(badge,safe+'\nA: android:debuggable=(type 0x12)0xffffffff'),/debuggable/)
    } else assert.throws(()=>stageCandidate(dir,slot),/Candidate requires|Missing staged V2 lab/)
  } finally {rmSync(dir,{recursive:true,force:true})}
}
console.log('Passed all lab and onboarding staging and APK validation fixture tests')
