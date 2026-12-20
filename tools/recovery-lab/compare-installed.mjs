// Read only installed APKs. No app data, logcat, credentials or settings changes.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

export function summarize(config, plugins) {
  const server = config.server || {}
  const host = server.hostname || 'localhost'
  const origin = server.url ? new URL(server.url).origin : (server.androidScheme || 'https') + '://' + host
  return {
    origin, delivery: server.url ? 'hosted' : 'bundled',
    cloudflareListed: !!server.allowNavigation?.includes('challenges.cloudflare.com'),
    nativeHttp: !!config.plugins?.CapacitorHttp?.enabled,
    customUA: !!(config.overrideUserAgent || config.appendUserAgent || config.android?.overrideUserAgent || config.android?.appendUserAgent),
    updaterAuto: config.plugins?.CapacitorUpdater?.autoUpdate ?? 'default',
    plugins: plugins.map(x => x.pkg).filter(Boolean).sort()
  }
}

// Static markers establish what shipped, not what ran or whether an OTA is active.
export function packagedSignals(files) {
  const keys = new Set()
  const marks = {
    explicitTurnstile: 'challenges.cloudflare.com/turnstile/v0/api.js?render=explicit',
    challengeTimeout: 'timeout-callback',
    challengeError: 'error-callback',
    retryButton: 'Retry verification',
    walletBrowser: 'ArxonInAppBrowser',
    browserPolicy: 'arxon-mobile.pages.dev',
    loginCopy: 'Use your existing mining email and password',
  }
  const flags = Object.fromEntries(Object.keys(marks).map(k => [k,false]))
  const native = {browserBridge:false, cookieSetup:false, v2Bridge:false}
  let bundledV2 = false
  for (const [file,bytes] of files) {
    if (file.endsWith('.dex')) {
      native.browserBridge ||= bytes.includes('ArxonInAppBrowser')
      native.cookieSetup ||= bytes.includes('configureWebViewForTurnstile')
      native.v2Bridge ||= bytes.includes('ArxonV2Proof')
      continue
    }
    const src = bytes.toString('utf8')
    if (file === 'index.html') bundledV2 = src.includes('data-arxon-wallet-v2')
    for (const [flag,marker] of Object.entries(marks)) flags[flag] ||= src.includes(marker)
    for (const match of src.matchAll(/0x4AAAAA[A-Za-z0-9_-]{16,22}/g)) keys.add(match[0])
  }
  return {keys:[...keys].sort(), flags, native, bundledV2}
}

function* entries(dir,dex) {
  const web = join(dir,'assets/public')
  for (const file of readdirSync(web,{recursive:true})) {
    if (file === 'index.html' || file.endsWith('.js')) yield [file,readFileSync(join(web,file))]
  }
  for (const file of dex) yield [file,readFileSync(join(dir,file))]
}

function compare() {
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || join(process.env.LOCALAPPDATA,'Android','Sdk')
  const adb = (...args) => execFileSync(join(sdk,'platform-tools','adb.exe'),['-d',...args],{encoding:'utf8'})
  const jar = process.env.JAVA_HOME ? join(process.env.JAVA_HOME,'bin','jar.exe') : 'jar.exe'
  const results = []
  const keys = []
  for (const id of ['xyz.arxonchain.app','xyz.arxonchain.app.recoverya']) {
    const dir = mkdtempSync(join(tmpdir(),'arxon-compare-'))
    try {
      const base = adb('shell','pm','path','--user','0',id).split(/\r?\n/).find(x=>x.startsWith('package:') && x.endsWith('/base.apk'))
      if (!base) throw Error('Missing base APK for '+id)
      const apk = join(dir,'base.apk')
      adb('pull',base.slice(8),apk)
      const files = ['assets/capacitor.config.json','assets/capacitor.plugins.json']
      const dex = execFileSync(jar,['tf',apk],{encoding:'utf8',maxBuffer:16*1024*1024})
        .split(/\r?\n/).filter(name=>/^classes\d*\.dex$/.test(name))
      execFileSync(jar,['xf',apk,...files,'assets/public/',...dex],{cwd:dir})
      const {keys: found, ...signals} = packagedSignals(entries(dir,dex))
      keys.push(found)
      const [config,plugins] = files.map(file=>JSON.parse(readFileSync(join(dir,file),'utf8')))
      const {plugins: list, ...settings} = summarize(config,plugins)
      const version = adb('shell','dumpsys','package',id).match(/versionName=([^\s]+)/)?.[1]
      console.log(id,version,settings,signals,'Site key candidates:',found.length)
      results.push(list)
    } finally {
      rmSync(dir,{recursive:true,force:true,maxRetries:4})
    }
  }
  console.log('Same single packaged site key:',keys.every(k=>k.length===1) ? keys[0][0]===keys[1][0] : 'inconclusive')
  console.log('Official only',results[0].filter(x=>!results[1].includes(x)))
  console.log('Lab A only',results[1].filter(x=>!results[0].includes(x)))
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) compare()
