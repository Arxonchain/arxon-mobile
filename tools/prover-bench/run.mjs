import { compare } from './compare.mjs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { tmpdir, homedir } from 'node:os'
import { createHash, randomUUID } from 'node:crypto'

const revision = '48e9e100b24cee80590882e9a5b6f92a6b2e6e8e'
const target = 'aarch64-linux-android'
const mode = process.argv[2] ?? '--check'
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT ||
  join(process.env.LOCALAPPDATA || homedir(), 'Android', 'Sdk')
const adb = join(sdk, 'platform-tools', 'adb.exe')
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: 'inherit', ...opts })
const read = (cmd, args) => run(cmd, args, { stdio: ['ignore','pipe','pipe'], encoding: 'utf8' }).trim()
const env = { ...process.env, RUSTUP_TOOLCHAIN: 'stable', CARGO_NET_GIT_FETCH_WITH_CLI: 'true' }
function check() {
  const missing = []
  function test(name, probe) {
    try { console.log(name, probe()) }
    catch { missing.push(name) }
  }
  test('Git', () => read('git', ['--version']))
  test('Rust stable', () => read('rustup', ['run','stable','cargo','--version']))
  if (mode !== '--host') {
    test(target, () => {
      if (!read('rustup',['target','list','--installed','--toolchain','stable']).split(/\s+/).includes(target))
        throw Error()
      return 'installed'
    })
    test('Android ARM64 device', () => {
      const abi = read(adb, ['shell','getprop','ro.product.cpu.abilist'])
      if (!abi.split(',').includes('arm64-v8a')) throw Error()
      return abi
    })
    test('Android NDK', () => {
      const root = join(sdk,'ndk')
      const candidates = process.env.ANDROID_NDK_HOME ? [process.env.ANDROID_NDK_HOME] :
        readdirSync(root).sort((a,b) => b.localeCompare(a,'en',{numeric:true})).map(x => join(root,x))
      const bin = candidates.map(x => join(x,'toolchains','llvm','prebuilt','windows-x86_64','bin'))
        .find(x => ['clang.exe','llvm-ar.exe'].every(f => existsSync(join(x,f))))
      if (!bin) throw Error()
      env.CARGO_TARGET_AARCH64_LINUX_ANDROID_LINKER = env.CC_aarch64_linux_android = join(bin,'clang.exe')
      env.AR_aarch64_linux_android = join(bin,'llvm-ar.exe')
      env.CFLAGS_aarch64_linux_android = '--target=aarch64-linux-android24'
      env.CARGO_TARGET_AARCH64_LINUX_ANDROID_RUSTFLAGS = '-C link-arg=--target=aarch64-linux-android24'
      return 'found'
    })
  }
  if (missing.length) throw Error('Missing or unavailable: ' + missing.join(', '))
}

function library(dir, crate, file, v2) {
  // Reuse the benchmark's pinned workspace. Only the temporary manifest changes.
  const manifest = join(crate, 'Cargo.toml')
  const lock = join(dir, 'Cargo.lock')
  const locked = readFileSync(lock, 'utf8').replaceAll('\r\n','\n')
  const hook = 'name = "arxon-prove"\nversion = "0.1.0"\ndependencies = [\n'
  if (!locked.includes(hook) || !locked.includes('name = "rayon"\nversion = "1.10.0"'))
    throw Error('Unexpected prover lockfile')
  writeFileSync(lock, locked.replace(hook, hook + ' "rayon",\n'))
  writeFileSync(manifest, readFileSync(manifest,'utf8') + `
rayon = "=1.10.0"

[[example]]
name = "arxon_android"
path = "examples/android.rs"
crate-type = ["staticlib"]
`)
  mkdirSync(join(crate,'examples'),{recursive:true})
  writeFileSync(join(crate,'examples','android.rs'), v2?.android ?? file('android.rs'))
  writeFileSync(join(dir,'bridge.c'), file('bridge.c'))
  const out = join(dir,'target')
  run('rustup',['run','stable','cargo','build',...(v2?[]:['--locked']),'--release','-p','arxon-prove',
    '--example','arxon_android','--target-dir',out,'--target',target], {cwd:dir,env})
  const name = 'libarxon_prover.so'
  const symbol = 'Java_xyz_arxonchain_app_ArxonProverPlugin_compute'
  writeFileSync(join(dir,'exports.map'), '{ global: ' + symbol + '; local: *; };')
  run(env.CC_aarch64_linux_android, ['--target=aarch64-linux-android24','-shared','-fPIC',
    '-Wl,--no-undefined','-Wl,-z,max-page-size=16384','-Wl,--gc-sections','-Wl,--version-script=exports.map',
    '-Wl,-soname,'+name,'-O2','-o',name,'bridge.c',
    join(out,target,'release','examples','libarxon_android.a'),'-ldl','-lm','-llog','-latomic'],{cwd:dir})
  const nm = join(dirname(env.CC_aarch64_linux_android),'llvm-nm.exe')
  if (!read(nm,['-D','--defined-only',join(dir,name)]).includes(symbol))
    throw Error('JNI entry missing')
  const dest = fileURLToPath(new URL(v2 ? '../../android/build/arxon-v2/' : '../../android/app/src/debug/jniLibs/arm64-v8a/',import.meta.url))
  mkdirSync(dest,{recursive:true})
  copyFileSync(join(dir,name),join(dest,name))
  const digest = createHash('sha256').update(readFileSync(join(dest,name))).digest('hex')
  if (v2) {
    writeFileSync(join(dest,'sha256'),digest)
    console.log('V2 lab only. Staged outside app sources.')
  }
  console.log('Native ARM64 debug library ready, Rayon workers:',env.ARXON_ANDROID_WORKERS)
  console.log('Library SHA256:',digest)
}

async function build(dir) {
  const git = (...args) => run('git', ['-C', dir, ...args])
  git('init','-q')
  git('fetch','--no-tags','--depth=1','https://github.com/Arxonchain/arxon-node.git',revision)
  git('checkout','--detach','-q',revision)
  if (read('git',['-C',dir,'rev-parse','HEAD']) !== revision) throw Error('Unexpected source revision')
  const crate = join(dir,'crates','zk-prover')
  const lib = join(crate,'src','lib.rs')
  const src = readFileSync(lib,'utf8')
  const hook = 'use arxon_zk::prove;'
  if (src.split(hook).length !== 2) throw Error('Unexpected prover imports')
  const file = name => readFileSync(new URL(name,import.meta.url),'utf8')
  if (mode === '--library-v2') {
    const v2=(await import('./stage-v2.mjs')).stageLibrary(crate,src.replaceAll('\r\n','\n'),file)
    writeFileSync(lib,v2.src)
    return library(dir,crate,file,v2)
  }
  if (mode === '--library') return library(dir, crate, file)
  const compareCodecs = mode === '--compare-privacy'
  let trial = mode === '--privacy-v2' || compareCodecs
    ? await (await import('./stage-v2.mjs')).stageTrial(crate,src.replaceAll('\r\n','\n'),file)
    : null
  if (mode === "--privacy-v2") trial = (await import("./stage-v2.mjs")).stageReceiver(trial,file)
  if (compareCodecs) {
    const {instrument}=await import('./timing.mjs')
    trial=instrument(src.replaceAll('\r\n','\n'),{...trial,phone:trial.phone.replaceAll('\r\n','\n')},name=>file(name).replaceAll('\r\n','\n'))
  }
  writeFileSync(lib,(trial?.src ?? src).replace(hook, () => file('verify.rs')))
  mkdirSync(join(crate,'examples'),{recursive:true})
  writeFileSync(join(crate,'examples','phone.rs'), trial?.phone ?? file('phone.rs'))
  const flags = mode === '--host' ? [] : ['--target',target]
  run('rustup',['run','stable','cargo','build',...(trial?[]:['--locked']),'--release','-p','arxon-prove',
    '--example','phone','--target-dir',join(dir,'target'),...flags], {cwd:dir,env})
  const exe = join(dir,'target', flags[1] || '', 'release','examples','phone')
  if (mode === '--host') {
    run(exe + (process.platform === 'win32' ? '.exe' : ''), [], {env:{...env,RAYON_NUM_THREADS:'2'}})
    return
  }
  const remote = '/data/local/tmp/arxon-bench-' + randomUUID()
  try {
    run(adb,['push',exe,remote])
    run(adb,['shell','chmod','700',remote])
    if (compareCodecs) {
      const {comparePrivacy}=await import('./timing.mjs')
      const {verifyAndroid}=await import('./check-v2.mjs')
      await comparePrivacy(codec=>read(adb,['shell','RAYON_NUM_THREADS=3','RUST_MIN_STACK=8388608',
        'ARXON_TRIAL_CODEC='+codec,remote]),verifyAndroid)
    } else if (trial) {
      const output = read(adb,['shell','RAYON_NUM_THREADS=3','RUST_MIN_STACK=8388608',remote])
      const line = output.split(/\r?\n/).find(s=>s.startsWith('V2_OUTPUTS='))
      if (!output.includes('PASS native V2 fixture,') || !output.includes('PASS native V2 deposit,')) throw Error('Missing native recovery checks')
      if (!line || !output.includes('PASS synthetic proofs verified')) throw Error('Missing verified Android outputs')
      const {verifyAndroid} = await import('./check-v2.mjs')
      await verifyAndroid(JSON.parse(line.slice('V2_OUTPUTS='.length)))
      console.log(output.split(/\r?\n/).filter(s=>!s.startsWith('V2_OUTPUTS=')).join('\n'))
    } else if (mode === '--compare') {
      compare(threads => run(adb,['shell','RAYON_NUM_THREADS='+threads,'RUST_MIN_STACK=8388608',remote],
        {stdio:['ignore','pipe','inherit'],encoding:'utf8'}))
    } else {
      run(adb,['shell','RAYON_NUM_THREADS=2','RUST_MIN_STACK=8388608',remote])
    }
  } finally {
    run(adb,['shell','rm','-f',remote])
  }
}

try {
  if (!['--check','--host','--android','--compare','--library','--library-v2','--privacy-v2','--compare-privacy'].includes(mode)) throw Error('Expected --check, --host, --android, --compare --library --library-v2 --privacy-v2 or --compare-privacy')
  if (mode === '--library' || mode === '--library-v2') {
    const workers = process.argv[3] ?? '2'
    if (process.argv.length > 4 || !['2','3'].includes(workers)) throw Error('Expected --library 2 or --library 3')
    env.ARXON_ANDROID_WORKERS = workers
  }
  check()
  if (mode !== '--check') {
    const dir = mkdtempSync(join(tmpdir(),'arx-'))
    try { await build(dir) } finally { rmSync(dir,{recursive:true,force:true,maxRetries:3}) }
  }
} catch (e) {
  console.error(e.message)
  process.exitCode = 1
}
