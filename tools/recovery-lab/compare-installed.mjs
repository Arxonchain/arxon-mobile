// Read only installed APKs. No app data, logcat, credentials or settings changes.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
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

function compare() {
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || join(process.env.LOCALAPPDATA,'Android','Sdk')
  const adb = (...args) => execFileSync(join(sdk,'platform-tools','adb.exe'),['-d',...args],{encoding:'utf8'})
  const jar = process.env.JAVA_HOME ? join(process.env.JAVA_HOME,'bin','jar.exe') : 'jar.exe'
  const results = []
  for (const id of ['xyz.arxonchain.app','xyz.arxonchain.app.recoverya']) {
    const dir = mkdtempSync(join(tmpdir(),'arxon-compare-'))
    try {
      const base = adb('shell','pm','path','--user','0',id).split(/\r?\n/).find(x=>x.startsWith('package:') && x.endsWith('/base.apk'))
      if (!base) throw Error('Missing base APK for '+id)
      const apk = join(dir,'base.apk')
      adb('pull',base.slice(8),apk)
      const files = ['assets/capacitor.config.json','assets/capacitor.plugins.json']
      execFileSync(jar,['xf',apk,...files],{cwd:dir})
      const [config,plugins] = files.map(file=>JSON.parse(readFileSync(join(dir,file),'utf8')))
      const {plugins: list, ...settings} = summarize(config,plugins)
      const version = adb('shell','dumpsys','package',id).match(/versionName=([^\s]+)/)?.[1]
      console.log(id,version,settings)
      results.push(list)
    } finally {
      rmSync(dir,{recursive:true,force:true,maxRetries:4})
    }
  }
  console.log('Official only',results[0].filter(x=>!results[1].includes(x)))
  console.log('Lab A only',results[1].filter(x=>!results[0].includes(x)))
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) compare()
