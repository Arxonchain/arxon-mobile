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
const isV2 = slot => ['G','H','I','J'].includes(slot)
function identity(slot) {
  requireThat(['A','B','C','D','E','F','G','H','I','J'].includes(slot),'Choose a lab from A through J')
  return { id:original+'.recovery'+slot.toLowerCase(), label:'Arxon Lab '+slot }
}

// Called only with a disposable sibling copy so Gradle keeps its ../node_modules paths.
export function stage(dir, slot, libDir = join(root,'android/build/arxon-v2')) {
  const {id,label} = identity(slot)
  const app = join(dir,'app')
  const base = join(app,'src','main')
  const assets = join(base,'assets')
  const edit = (file, transform) => writeFileSync(file,transform(read(file)))
  requireThat(!existsSync(join(app,'google-services.json')), 'Unexpected Firebase configuration')
  const native = join(app,'src/debug/jniLibs/arm64-v8a/libarxon_prover.so')
  if (isV2(slot)) {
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
    once(src,'WebView.setWebContentsDebuggingEnabled(true);','WebView.setWebContentsDebuggingEnabled(false);'))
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
  requireThat(['G','H'].includes(slot), 'Candidate requires existing Lab G or H')
  const app = join(dir,'app')
  const gradle = join(app,'build.gradle')
  requireThat(read(gradle).includes('applicationId "'+identity(slot).id+'"'), 'Stage the isolated lab first')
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
  writeFileSync(gradle,once(withWebKit,'release {',`release {
            debuggable false
            signingConfig signingConfigs.debug`))
  const html = join(app,'src/main/assets/public/index.html')
  writeFileSync(html,once(read(html),'data-arxon-v2-lab="'+slot+'"','data-arxon-v2-lab="'+slot+'" data-arxon-candidate'))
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

function build(slot, apk, candidate=false) {
  const source = join(root,'android')
  const dir = createLabDir(root)
  try {
    cpSync(source,dir,{recursive:true,filter:path=>{
      const parts = relative(source,path).split(sep)
      if (parts.some(part=>['.gradle','.idea','.cxx','.kotlin','google-services.json'].includes(part))) return false
      if (parts.length<=2 && parts.at(-1)==='build') return false
      requireThat(!lstatSync(path).isSymbolicLink(), 'Unexpected link inside Android source')
      return !/\.(jks|keystore|aab|apk)$/i.test(path)
    }})
    stage(dir,slot)
    if (candidate) stageCandidate(dir,slot)
    const task = candidate ? ':app:assembleRelease' : 'assembleDebug'
    execFileSync('cmd.exe',['/d','/c','gradlew.bat '+task+' --console=plain'],{cwd:dir,stdio:'inherit'})
    const variant = candidate ? 'release' : 'debug'
    const built = join(dir,'app/build/outputs/apk',variant,'app-'+variant+'.apk')
    inspect(slot,built,candidate)
    cpSync(built,apk)
    if (isV2(slot)) writeFileSync(apk+".sha256",digest(apk))
    console.log('Verified',identity(slot).id,digest(apk))
  } finally {
    rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:400})
  }
}

function main() {
  const [mode,slot] = process.argv.slice(2)
  const output = join(root,'android/build/recovery-lab')
  const candidate = mode === '--candidate' || mode === '--update-candidate'
  if (candidate) requireThat(['G','H'].includes(slot),'Candidate requires Lab G or H')
  const apk = s => join(output,(candidate?'candidate-':'lab-')+s+'.apk')
  if (mode === '--candidate') {
    mkdirSync(output,{recursive:true})
    build(slot,apk(slot),true)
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
  const update = mode === '--update' || mode === '--update-candidate'
  requireThat(update || mode === '--install','Use --build [slot], --install slot or --update slot (A through J)')
  const {id} = identity(slot)
  const adb = join(sdk,'platform-tools/adb.exe')
  if (isV2(slot)) requireThat(digest(apk(slot))===read(apk(slot)+".sha256"),"Lab APK checksum mismatch")
  inspect(slot,apk(slot),candidate)
  const installed = query(adb,['shell','pm','list','packages','-u','--user','0',id])
  if (update) {
    const current = query(adb,['shell','pm','list','packages','--user','0',id])
    requireThat(current.split(/\r?\n/).includes('package:'+id),'Expected an existing lab in owner profile')
  } else requireThat(!installed.includes('package:'+id),'Lab already exists or retained data. Stop and keep it intact.')
  execFileSync(adb,['install','--user','0',update ? '-r' : '-R',apk(slot)],{stdio:'inherit'})
  requireThat(query(adb,['shell','pm','path','--user','0',id]).includes('package:'),'Install could not be verified')
  console.log('Installed',id)
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try { main() } catch(error) { console.error(error.message); process.exitCode=1 }
}
