import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir, homedir } from 'node:os'
import { randomUUID } from 'node:crypto'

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

function build(dir) {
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
  writeFileSync(lib,src.replace(hook, () => file('verify.rs')))
  mkdirSync(join(crate,'examples'),{recursive:true})
  writeFileSync(join(crate,'examples','phone.rs'), file('phone.rs'))
  const flags = mode === '--host' ? [] : ['--target',target]
  run('rustup',['run','stable','cargo','build','--locked','--release','-p','arxon-prove',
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
    run(adb,['shell','RAYON_NUM_THREADS=2','RUST_MIN_STACK=8388608',remote])
  } finally {
    run(adb,['shell','rm','-f',remote])
  }
}

try {
  if (!['--check','--host','--android'].includes(mode)) throw Error('Expected --check, --host or --android')
  check()
  if (mode !== '--check') {
    const dir = mkdtempSync(join(tmpdir(),'arx-'))
    try { build(dir) } finally { rmSync(dir,{recursive:true,force:true,maxRetries:3}) }
  }
} catch (e) {
  console.error(e.message)
  process.exitCode = 1
}
