import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join, relative, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { homedir } from 'node:os'

const root = fileURLToPath(new URL('../../',import.meta.url))
const original = 'xyz.arxonchain.app'
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT ||
  join(process.env.LOCALAPPDATA || homedir(),'Android','Sdk')
const library = 'lib/arm64-v8a/libarxon_prover.so'
const read = (path) => readFileSync(path,'utf8')
const digest = path => createHash('sha256').update(readFileSync(path)).digest('hex')
const query = (exe,args) => execFileSync(exe,args,{encoding:'utf8',maxBuffer: 8*1024*1024})
function requireThat(ok, why) { if (!ok) throw Error(why) }
function once(source, old, replacement) {
  requireThat(source.split(old).length === 2, 'Unexpected Android template near ' + old)
  return source.replace(old, () => replacement)
}
const restoreLab = slot => slot === 'I' || slot === 'J'
const isV2 = slot => ['G','H','I','J'].includes(slot)
function identity(slot) {
  requireThat(['A','B','C','D','E','F','G','H','I','J'].includes(slot),'Choose a lab from A through J')
  return { id:original+'.recovery'+slot.toLowerCase(), label:'Arxon Lab '+slot }
}

function stageV2Bridge(app,libDir) {
  const native = join(app,'src/debug/jniLibs/arm64-v8a/libarxon_prover.so')
  const assets = join(app,'src/main/assets')
  const edit = (file, transform) => writeFileSync(file,transform(read(file)))
  const source = join(libDir,'libarxon_prover.so')
  const hash = read(join(libDir,'sha256')).trim()
  requireThat(digest(source)===hash,'V2 library checksum mismatch')
  cpSync(source,native)
  requireThat(digest(native)===hash,'V2 library copy failed')
  edit(join(app,'src/debug/java/xyz/arxonchain/app/ArxonProverPlugin.java'), src =>
    once(once(src,'"ArxonLocalProof"','"ArxonV2Proof"'),'method > 3','method > 4'))
  const web = join(assets,'public')
  const scripts = readdirSync(web,{recursive:true}).filter(x=>x.endsWith('.js'))
  requireThat(scripts.some(x=>read(join(web,x)).includes('ArxonV2Proof')), 'Rebuild wallet assets with V2 support')
  return web
}

// Called only with a disposable sibling copy so Gradle keeps its ../node_modules paths.
export function stage(dir, slot, libDir = join(root,'android/build/arxon-v2'), onboarding = false) {
  const {id,label} = identity(slot)
  const app = join(dir,'app')
  const base = join(app,'src','main')
  const assets = join(base,'assets')
  const edit = (file, transform) => writeFileSync(file,transform(read(file)))
  requireThat(!existsSync(join(app,'google-services.json')), 'Unexpected Firebase configuration')
  const native = join(app,'src/debug/jniLibs/arm64-v8a/libarxon_prover.so')
  requireThat(!onboarding || slot === 'A','Onboarding requires Lab A')
  if (isV2(slot) || onboarding) {
    const web = stageV2Bridge(app,libDir)
    edit(join(web,'index.html'), src=>once(src,'<html','<html data-arxon-v2-lab="'+slot+'"'))
  }
  requireThat(existsSync(native), 'Missing local prover')
  edit(join(app,'build.gradle'), src => once(src,'applicationId "xyz.arxonchain.app"','applicationId "' +id+ '"'))
  edit(join(base,'res/values/strings.xml'), src => {
    for (const name of ['app_name','title_activity_main'])
      src = once(src,'name="'+name+'">Arxon<','name="'+name+'">'+label+'<')
    return src.replaceAll('>'+original+'<','>'+id+'<')
  })
  edit(join(base,'AndroidManifest.xml'), src => {
    src = once(src,'android:allowBackup="true"','android:allowBackup="false"')
    src = once(src,'android:name=".MainActivity"','android:name="xyz.arxonchain.app.MainActivity"')
    return src.replace(/<intent-filter\b[^>]*>[\s\S]*?<\/intent-filter>/g, part =>
      part.includes('android.intent.action.MAIN') ? part : '')
  })
  edit(join(base,'java/xyz/arxonchain/app/MainActivity.java'), src =>
    once(src,'WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0);','WebView.setWebContentsDebuggingEnabled(false);'))
  writeFileSync(join(app,'src/debug/AndroidManifest.xml'),
    '<manifest xmlns:android="http://schemas.android.com/apk/res/android"><application android:usesCleartextTraffic="false"/></manifest>\n')
  edit(join(assets,'capacitor.config.json'), src => {
    const config = JSON.parse(src)
    const server = config.server
    requireThat(config.appId === original && !server?.url && server?.hostname === 'localhost' &&
      server.androidScheme === 'https' && !server.cleartext, 'Expected bundled wallet assets')
    config.appId = id
    config.appName = label
    config.android = {...config.android, webContentsDebuggingEnabled:false, loggingBehavior:'none'}
    config.loggingBehavior = 'none'
    config.plugins = {...config.plugins, CapacitorUpdater:{autoUpdate:false}}
    return JSON.stringify(config)
  })
  // No production Firebase registration in either sandbox.
  edit(join(assets,'capacitor.plugins.json'), src => JSON.stringify(JSON.parse(src)
    .filter(plugin => plugin.pkg !== '@capacitor/push-notifications' && !/PushNotificationsPlugin$/.test(plugin.classpath))))
  edit(join(app,'capacitor.build.gradle'), src => src.replace(/^.*implementation project\(['"]:capacitor-push-notifications['"]\).*$/gm,''))
  edit(join(assets,'public/index.html'), src => once(src,'</head>',
    '<style>html::after{content:"LAB '+slot+' · TEST ONLY";position:fixed;top:0;left:50%;transform:translateX(-50%);z-index:2147483647;pointer-events:none;padding:2px 9px;border-radius:0 0 8px 8px;font:700 10px system-ui;letter-spacing:1px;background:'+
    ({A:'#ffc660',B:'#70e5cc',C:'#9cc6ff',D:'#e6b2ff',E:'#b9e695',F:'#ffae96',G:'#86d4ff',H:'#ffabd6',I:'#90efb8',J:'#ffd080'}[slot])+';color:#12171e}</style></head>'))
}

// Only modify the disposable lab tree. Keep the existing lab signing identity for in-place updates.
export function stageCandidate(dir, slot) {
  requireThat(['A','G','H','I','J'].includes(slot), 'Candidate requires Lab A, G, H, I or J')
  const app = join(dir,'app')
  const gradle = join(app,'build.gradle')
  requireThat(read(gradle).includes('applicationId "'+identity(slot).id+'"'), 'Stage the isolated lab first')
  const entry = join(app,'src/main/assets/public/index.html')
  requireThat(read(entry).includes('data-arxon-v2-lab="'+slot+'"'),'Missing staged V2 lab')
  if (slot === 'A' || restoreLab(slot)) stageBrowserHttp(dir,slot)
  if (slot === 'A') {
    const relay = join(root,'tools/recovery-lab/relay')
    const pkg = join(app,'src/main/java/xyz/arxonchain/app')
    const activity = join(pkg,'MainActivity.java')
    cpSync(join(relay,'LabRelayPlugin.java'),join(pkg,'LabRelayPlugin.java'))
    cpSync(join(relay,'relay.js'),join(app,'src/main/assets/public/lab-relay.js'))
    writeFileSync(entry,once(read(entry),'<head>','<head><script src="/lab-relay.js"></script>'))
    writeFileSync(activity,once(read(activity),'registerPlugin(ArxonBiometricPlugin.class);',
      'registerPlugin(ArxonBiometricPlugin.class);\n    registerPlugin(LabRelayPlugin.class);'))
    writeFileSync(gradle,once(read(gradle),'dependencies {',
      'dependencies {\n    releaseImplementation "com.squareup.okhttp3:okhttp-dnsoverhttps:4.12.0"'))
  }
  stageReleaseBridge(app,true)
  const flags = slot === 'A' || restoreLab(slot) ? 'data-arxon-wallet-v2 data-arxon-candidate' : 'data-arxon-candidate'
  writeFileSync(entry,once(read(entry),'<html ', '<html '+flags+' '))
}

function stageReleaseBridge(app,lab) {
  const gradle = join(app,'build.gradle')
  const plugin = 'java/xyz/arxonchain/app/ArxonProverPlugin.java'
  const lib = 'jniLibs/arm64-v8a/libarxon_prover.so'
  const debug = join(app,'src/debug')
  const release = join(app,'src/release')
  requireThat(read(join(debug,plugin)).includes('"ArxonV2Proof"'), 'Missing V2 bridge')
  for (const name of [plugin,lib,'AndroidManifest.xml']) {
    requireThat(!existsSync(join(release,name)), 'Unexpected release source '+name)
    cpSync(join(debug,name), join(release,name))
  }
  const main = join(app,'src/main/java/xyz/arxonchain/app/MainActivity.java')
  const java = read(main)
  const from = java.indexOf('// Debug source set only.')
  const end = java.indexOf('registerPlugin(ArxonBiometricPlugin.class);',from)
  requireThat(from>=0 && end>from && java.slice(from,end).includes('ArxonProverPlugin') &&
    java.includes('WebView.setWebContentsDebuggingEnabled(false);'), 'Unexpected native registration')
  writeFileSync(main,java.slice(0,from)+'registerPlugin(ArxonProverPlugin.class);\n    '+java.slice(end))
  // The root build supplies WebKit only to debugImplementation. The staged
  // release plugin imports it directly and needs the same pinned artifact.
  const withWebKit = once(read(gradle),'dependencies {',
    'dependencies {\n    releaseImplementation "androidx.webkit:webkit:${rootProject.ext.androidxWebkitVersion}"')
  const signing = lab ? 'signingConfig signingConfigs.debug' : 'signingConfig = null'
  writeFileSync(gradle,once(withWebKit,'release {',`release {
            debuggable false
            ${signing}`))
}

export function verifyCandidate(badging,tree) {
  requireThat(!badging.includes('application-debuggable') &&
    !/android:debuggable[^\n]*=\(type 0x12\)0x(?!0\b)/.test(tree),'Candidate is debuggable')
  requireThat(/android:usesCleartextTraffic[^\n]*=\(type 0x12\)0x0\b/.test(tree),'Cleartext not disabled')
}

export function verify(slot,badging,tree,files) {
  const {id,label} = identity(slot)
  requireThat(badging.includes("package: name='"+id+"'") &&
    badging.includes("application-label:'"+label+"'"), 'Wrong package or label')
  requireThat(/android:allowBackup[^\n]*=\(type 0x12\)0x0\b/.test(tree),'Backup not disabled')
  // Package visibility queries can mention VIEW without registering a handler.
  requireThat(!tree.split(/E: intent-filter\b/).slice(1).some(section =>
      /android.intent.(category.BROWSABLE|action.VIEW)/.test(section.split(/E: (activity|service|receiver|provider|queries)\b/)[0])),
    'Unexpected link handler')
  requireThat(tree.includes('"'+id+'.fileprovider"') &&
    !tree.includes('"'+original+'.fileprovider"'), 'Unexpected file provider')
  const contents = files.split(/\r?\n/)
  for (const path of [library,'assets/public/index.html','assets/capacitor.config.json'])
    requireThat(contents.includes(path),'Missing '+path)
}

function buildTools() {
  const base = join(sdk,'build-tools')
  const bin = readdirSync(base).sort((a,b)=>b.localeCompare(a,'en',{numeric:true}))
    .map(x=>join(base,x,'aapt.exe')).find(x=>existsSync(x))
  requireThat(bin,'Android build tools missing')
  return bin
}
function inspect(slot,apk,candidate=false) {
  const aapt = buildTools()
  const badge = query(aapt,['dump','badging',apk])
  const tree = query(aapt,['dump','xmltree',apk,'AndroidManifest.xml'])
  verify(slot,badge,tree,query(aapt,['list',apk]))
  if (candidate) verifyCandidate(badge,tree)
}
// Gradle uses the directory basename as its default root project name.
export function createLabDir(parent) {
  return mkdtempSync(join(parent,'arl-'))
}

function withAndroidCopy(work,includeFirebase=false) {
  const source = join(root,'android')
  const dir = createLabDir(root)
  try {
    cpSync(source,dir,{recursive:true,filter:path=>{
      const parts = relative(source,path).split(sep)
      if (parts.some(part=>['.gradle','.idea','.cxx','.kotlin'].includes(part))) return false
      if (parts.includes('google-services.json') && !includeFirebase) return false
      if (parts.length<=2 && parts.at(-1)==='build') return false
      requireThat(!lstatSync(path).isSymbolicLink(), 'Unexpected link inside Android source')
      return !/\.(jks|keystore|aab|apk)$/i.test(path)
    }})
    work(dir)
  } finally {
    rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:400})
  }
}

function rebuildWeb(dir,web) {
  // Rebuild web code only inside the copy. Keep Capacitor generated Cordova support files.
  const bundle = join(dir,'wallet-web')
  execFileSync(process.execPath,[join(root,'node_modules/vite/bin/vite.js'),'build','--mode','production','--outDir',bundle],
    {cwd:root,stdio:'inherit',env:{...process.env,CAPACITOR_BUNDLE_LOCAL:'true',CAPACITOR_LIVE_USB:'false',
      VITE_ARXON_PHRASE_CHECK:'1',SENTRY_AUTH_TOKEN:'',SENTRY_ORG:'',SENTRY_PROJECT:''}})
  for (const file of readdirSync(web)) {
    if (!['cordova.js','cordova_plugins.js','plugins'].includes(file)) rmSync(join(web,file),{recursive:true,force:true})
  }
  cpSync(bundle,web,{recursive:true})
}

// Preserve ordinary WebView fetch/XHR for bundled mining verification.
function useBrowserHttp(config) {
  config.plugins.CapacitorHttp = {...config.plugins.CapacitorHttp, enabled:false}
}

export function stageBrowserHttp(dir,slot='A') {
  const path = join(dir,'app/src/main/assets/capacitor.config.json')
  const config = JSON.parse(read(path))
  requireThat((slot === 'A' || restoreLab(slot)) && config.appId === identity(slot).id && config.plugins?.CapacitorUpdater?.autoUpdate === false &&
    config.server?.hostname === 'localhost' && !config.server.url && config.server.androidScheme === 'https', 'Expected isolated Lab A')
  useBrowserHttp(config)
  writeFileSync(path,JSON.stringify(config))
}

function build(slot, apk, candidate=false, browserHttp=false) {
  withAndroidCopy(dir=>{
    const onboarding = candidate && slot === 'A'
    const bundled = onboarding || (candidate && restoreLab(slot))
    if (bundled) rebuildWeb(dir,join(dir,'app/src/main/assets/public'))
    stage(dir,slot,undefined,onboarding)
    if (candidate) stageCandidate(dir,slot)
    if (browserHttp) requireThat(onboarding, 'Browser HTTP test requires Lab A')
    const task = candidate ? ':app:assembleRelease' : 'assembleDebug'
    execFileSync('cmd.exe',['/d','/c','gradlew.bat '+task+' --console=plain'],{cwd:dir,stdio:'inherit'})
    const variant = candidate ? 'release' : 'debug'
    const built = join(dir,'app/build/outputs/apk',variant,'app-'+variant+'.apk')
    inspect(slot,built,candidate)
    if (bundled) {
      const entry = 'assets/capacitor.config.json'
      const jar = process.env.JAVA_HOME ? join(process.env.JAVA_HOME,'bin/jar.exe') : 'jar.exe'
      execFileSync(jar,['xf',built,entry],{cwd:dir})
      requireThat(digest(join(dir,entry)) === digest(join(dir,'app/src/main',entry)), 'Packaged HTTP config differs')
      console.log('PASS Lab '+slot+' packaged with WebView HTTP, native patching off')
    }
    cpSync(built,apk)
    if (candidate || isV2(slot)) writeFileSync(apk+".sha256",digest(apk))
    console.log('Verified',identity(slot).id,digest(apk))
  })
}

// Unsigned integration check only. Preserve official identifiers, links and plugin list.
// This command has no install, signing, publishing or OTA operation.
export function stageWallet(dir,libDir) {
  requireThat(dir !== join(root,'android') && /^arl-[a-zA-Z0-9]+$/.test(dir.split(sep).pop()),'Expected disposable Android copy')
  const app = join(dir,'app')
  const main = join(app,'src/main')
  const configPath = join(main,'assets/capacitor.config.json')
  const config = JSON.parse(read(configPath))
  const server = config.server
  requireThat(config.appId===original && server?.hostname==='localhost' && server.androidScheme==='https' &&
    !server.url && !server.cleartext,'Expected local HTTPS wallet assets, never a remote or USB server')
  const gradle = join(app,'build.gradle')
  requireThat(read(gradle).includes('applicationId "'+original+'"'), 'Unexpected app identity')
  const web = stageV2Bridge(app,libDir)
  const scripts = readdirSync(web,{recursive:true}).filter(x=>x.endsWith('.js'))
  requireThat(scripts.some(x=>read(join(web,x)).includes('data-arxon-wallet-v2')), 'Wallet bundle lacks native V2 mode')
  const html = join(web,'index.html')
  requireThat(!read(html).includes('data-arxon-'), 'Unexpected staged wallet HTML')
  writeFileSync(html,once(read(html),'<html','<html data-arxon-wallet-v2 data-arxon-candidate'))
  config.android = {...config.android,webContentsDebuggingEnabled:false,loggingBehavior:'none'}
  config.loggingBehavior = 'none'
  config.plugins = {...config.plugins,CapacitorUpdater:{autoUpdate:false}}
  useBrowserHttp(config)
  writeFileSync(configPath,JSON.stringify(config))
  const manifest = join(main,'AndroidManifest.xml')
  writeFileSync(manifest,once(read(manifest),'android:allowBackup="true"','android:allowBackup="false"'))
  writeFileSync(join(app,'src/debug/AndroidManifest.xml'),
    '<manifest xmlns:android="http://schemas.android.com/apk/res/android"><application android:usesCleartextTraffic="false"/></manifest>')
  const activity = join(main,'java/xyz/arxonchain/app/MainActivity.java')
  writeFileSync(activity,once(read(activity),'WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0);','WebView.setWebContentsDebuggingEnabled(false);'))
  stageReleaseBridge(app,false)
  // Preserve the staged binary byte for byte so that the APK can be checked against the build hash.
  writeFileSync(gradle,once(read(gradle),'jniLibs {','jniLibs {\n            keepDebugSymbols += ["**/libarxon_prover.so"]'))
}

export function verifyWallet(badge,tree,listing) {
  verifyCandidate(badge,tree)
  requireThat(badge.includes("package: name='"+original+"'") && !badge.includes('Arxon Lab '),'Wrong wallet package')
  requireThat(/android:allowBackup[^\n]*=\(type 0x12\)0x0\b/.test(tree),'Backup not disabled')
  const files = listing.split(/\r?\n/)
  for (const path of [library,'assets/public/index.html','assets/capacitor.config.json','assets/capacitor.plugins.json'])
    requireThat(files.filter(x=>x===path).length===1,'Missing or repeated '+path)
  requireThat(!files.some(x=>/^META-INF\/.*\.(RSA|DSA|EC|SF)$/i.test(x)),'Unexpected APK signature')
}

function walletCheck() {
  withAndroidCopy(dir=>{
    const app = join(dir,'app')
    const assets = join(app,'src/main/assets')
    const web = join(assets,'public')
    const libDir = join(root,'android/build/arxon-v2')
    requireThat(existsSync(join(assets,'capacitor.config.json')) && existsSync(join(libDir,'sha256')),
      'Missing local Capacitor sync or staged V2 prover')
    rebuildWeb(dir,web)
    stageWallet(dir,libDir)
    const retired = /arxonchain[.]xyz/i
    const config = read(join(assets,'capacitor.config.json'))
    requireThat(!retired.test(config),'Retired navigation host. Sync Capacitor again with CAPACITOR_BUNDLE_LOCAL=true')
    for (const name of readdirSync(web,{recursive:true}).filter(n=>/\.(html|js|xml|txt|json)$/i.test(n))) {
      requireThat(!retired.test(read(join(web,name))),'Retired domain in '+name)
    }
    execFileSync('cmd.exe',['/d','/c','gradlew.bat :app:assembleRelease :app:bundleRelease --console=plain'],{cwd:dir,stdio:'inherit'})
    const apk = join(app,'build/outputs/apk/release/app-release-unsigned.apk')
    const aapt = buildTools()
    const listing = query(aapt,['list',apk])
    verifyWallet(query(aapt,['dump','badging',apk]),query(aapt,['dump','xmltree',apk,'AndroidManifest.xml']),listing)
    const extract = join(dir,'inspect-wallet')
    mkdirSync(extract)
    const entries = ['assets/public/index.html','assets/capacitor.config.json','assets/capacitor.plugins.json']
    const jar = process.env.JAVA_HOME ? join(process.env.JAVA_HOME,'bin/jar.exe') : 'jar.exe'
    execFileSync(jar,['xf',apk,library,...entries,'assets/public/assets/'],{cwd:extract})
    const chunks = readdirSync(join(web,'assets'),{recursive:true}).filter(x=>x.endsWith('.js'))
    requireThat(chunks.length>0,'Missing wallet scripts')
    for (const chunk of chunks) {
      requireThat(digest(join(extract,'assets/public/assets',chunk))===digest(join(web,'assets',chunk)),
        'Packaged web code differs from local wallet bundle')
    }
    for (const path of entries) requireThat(digest(join(extract,path))===digest(join(app,'src/main',path)),'Packaged asset mismatch: '+path)
    requireThat(digest(join(extract,library))===read(join(libDir,'sha256')).trim(),'Packaged prover mismatch')
    const out = join(root,'android/build/wallet-v2')
    mkdirSync(out,{recursive:true})
    const dest = join(out,'arxon-wallet-unsigned.apk')
    const aab=join(app,'build/outputs/bundle/release/app-release.aab')
    const check=join(dir,'checkBundle')
    mkdirSync(check)
    execFileSync(jar,['xf',aab,'base/lib/','base/assets/'],{cwd:check})
    for(const path of [library,...entries,...chunks.map(x=>join('assets/public/assets',x))]){
      requireThat(digest(join(check,'base',path))===digest(join(extract,path)),'Bundle differs: '+path)
    }
    requireThat(!read(join(check,'base/assets/public/index.html')).includes('TEST ONLY'),'Lab overlay')
    cpSync(apk,dest)
    cpSync(aab,join(out,'unsigned.aab'))
    requireThat(digest(apk)===digest(dest),'APK copy mismatch')
    console.log('PASS unsigned wallet integration',original,digest(dest))
    console.log('Local verification only. No signing, installation or publishing.')
  },true)
}

function main() {
  const [mode,slot] = process.argv.slice(2)
  if (mode === '--wallet-check') {
    requireThat(process.argv.length===3,'No lab or install argument allowed')
    return walletCheck()
  }
  const output = join(root,'android/build/recovery-lab')
  const browserHttp = mode === '--browser-http' || mode === '--update-browser-http'
  if (browserHttp) requireThat(slot === 'A', 'Browser HTTP test requires Lab A')
  const fresh = mode === '--install-candidate'
  if (fresh) requireThat(restoreLab(slot),'Fresh candidate install requires Lab I or J')
  if (mode === '--update-candidate' && restoreLab(slot)) throw Error('Recovery test requires an unused lab')
  const candidate = fresh || browserHttp || mode === '--candidate' || mode === '--update-candidate'
  if (candidate) requireThat(['A','G','H','I','J'].includes(slot),'Candidate requires Lab A, G, H, I or J')
  const apk = s => join(output,(browserHttp?'browser-http-':candidate?'candidate-':'lab-')+s+'.apk')
  if (mode === '--candidate' || mode === '--browser-http') {
    mkdirSync(output,{recursive:true})
    build(slot,apk(slot),true,browserHttp)
    console.log('Non-debug test build verified. No apps installed.')
    return
  }
  if (mode === '--build' && slot !== undefined) {
    identity(slot)
    mkdirSync(output,{recursive:true})
    build(slot,apk(slot))
    console.log('Lab',slot,'verified. No apps installed.')
    return
  }
  if (mode === '--build') {
    mkdirSync(output,{recursive:true})
    for (const name of ['A','B']) build(name,apk(name))
    console.log('Both lab APKs verified. No apps installed.')
    return
  }
  const update = mode === '--update-browser-http' || mode === '--update' || mode === '--update-candidate'
  requireThat(fresh || update || mode === '--install','Use --build [slot], --install slot or --update slot (A through J)')
  const {id} = identity(slot)
  const adb = join(sdk,'platform-tools/adb.exe')
  if (candidate || isV2(slot)) requireThat(digest(apk(slot))===read(apk(slot)+".sha256"),"Lab APK checksum mismatch")
  inspect(slot,apk(slot),candidate)
  const target = candidate && (slot === 'A' || fresh) ? ['-d'] : []
  const installed = query(adb,[...target,'shell','pm','list','packages','-u','--user','0',id])
  if (update) {
    const current = query(adb,[...target,'shell','pm','list','packages','--user','0',id])
    requireThat(current.split(/\r?\n/).includes('package:'+id),'Expected an existing lab in owner profile')
  } else requireThat(!installed.includes('package:'+id),'Lab already exists or retained data. Stop and keep it intact.')
  execFileSync(adb,[...target,'install','--user','0',update ? '-r' : '-R',apk(slot)],{stdio:'inherit'})
  requireThat(query(adb,[...target,'shell','pm','path','--user','0',id]).includes('package:'),'Install could not be verified')
  console.log('Installed',id)
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try { main() } catch(error) { console.error(error.message); process.exitCode=1 }
}
