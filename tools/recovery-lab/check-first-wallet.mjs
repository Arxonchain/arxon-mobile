// Node 24. Real wallet storage, password, encryption and unlock functions.
// Synthetic secrets only. The storage spy never connects to a device.
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
const base = new URL('../../src/chainWallet/',import.meta.url)
const mock = code => 'data:text/javascript,' + encodeURIComponent(code)
const mocks = {
  './debugWalletIngest':mock('export function debugWalletLog(){};export function storageLeakFlags(){return {}}'),
  './notes':mock('export const loadNotes=async()=>[];export const saveNotes=async()=>{}'),
}
registerHooks({
  resolve(specifier,ctx,next) {
    if (ctx.parentURL === new URL('session.ts',base).href) {
      if (Object.hasOwn(mocks,specifier)) return {shortCircuit:true,url:mocks[specifier]}
      if (['./storage','./cryptoBox','./walletEnvelope'].includes(specifier))
        return {shortCircuit:true,url:new URL(specifier+'.ts',base).href}
    }
    return next(specifier,ctx)
  }
})
const data = new Map()
let rejectWrite = ''
globalThis.localStorage = {
  getItem:key=>data.get(key) ?? null,
  setItem(key,value) {
    if (key === rejectWrite) throw Error('fixture quota')
    data.set(key,String(value))
  },
  removeItem:key=>data.delete(key)
}
const {assertNewWalletStorage,finishNewWallet,unlockWithPassword,rememberPassword,currentPassword} =
  await import('../../src/chainWallet/session.ts')
const pass = 'Fixture-1234'
const reset = () => { data.clear(); rememberPassword(null); rejectWrite='' }
for (const count of [12,24,1]) {
  reset()
  const input = count===1 ? '0x'+'1'.repeat(64) : Array.from({length:count},(_,i)=>'fixture'+i).join(' ')
  assertNewWalletStorage(input)
  assert.equal(data.size,0)
  await assert.rejects(finishNewWallet('short',input))
  for (const key of ['arxon.mnemonicBox','arxon.passHash']) {
    rejectWrite=key
    await assert.rejects(finishNewWallet(pass,input),/quota/)
    assert.equal(data.size,0)
    assert.equal(currentPassword(),null)
  }
  rejectWrite=''
  await finishNewWallet(pass,input)
  assert.deepEqual([...data.keys()].sort(),['arxon.mnemonicBox','arxon.passHash'])
  for (const value of data.values()) assert.ok(!value.includes(input) && !value.includes(pass))
  rememberPassword(null)
  assert.equal(await unlockWithPassword('wrong'),null)
  assert.equal(currentPassword(),null)
  assert.ok(await unlockWithPassword(pass)===input)
  rememberPassword(null)
  const previous=JSON.stringify([...data])
  await assert.rejects(finishNewWallet(pass,'replacement'))
  assert.ok(previous===JSON.stringify([...data]))
}
for (const key of ['arxon.mnemonic','arxon.mnemonicBox','arxon.shieldedSkBox','arxon.notesBox','arxon.passHash']) {
  reset()
  data.set(key,'previous')
  await assert.rejects(finishNewWallet(pass,'replacement'))
  assert.equal(data.get(key),'previous')
}
reset()
const saves=await Promise.allSettled([finishNewWallet(pass,'one'),finishNewWallet(pass,'two')])
assert.equal(saves.filter(s=>s.status==='fulfilled').length,1)
rememberPassword(null)
assert.ok(await unlockWithPassword(pass)===(saves[0].status==='fulfilled'?'one':'two'))
console.log('PASS isolated first-save, encrypted reopen, wrong password, interrupted writes, concurrent saves and existing record protection')

import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { resolvePhraseWords } from '../../src/walletFigma/flow/phraseWords.ts'
import { parseWalletSecret } from '../../src/chainWallet/walletEnvelope.ts'
// Exercise the actual callbacks without mounting the phone UI or contacting an RPC.
// Only account derivation, native services and React state are simulated here.
const session = await import('../../src/chainWallet/session.ts')
const read = path => readFileSync(new URL('../../src/'+path,import.meta.url),'utf8')
const source = read('chainWallet/ChainWalletContext.tsx')
const handlers = source.slice(source.indexOf('  const createWallet = useCallback'),source.indexOf('  const setAccountIndex = useCallback'))
const nav = read('walletFigma/flow/liveNav.ts').replace(/^import .*$/gm,'').replace(/^export \{.*$/gm,'').replaceAll('export ','')
const full = process.argv.includes('--accounts')
const keys = full ? await import('../../src/chainWallet/keys.ts') : null
const accounts = full ? await import('viem/accounts') : null
const phrase = keys ? keys.newMnemonic() : Array.from({length:12},(_,i)=>'synthetic'+i).join(' ')
const longPhrase = accounts ? accounts.generateMnemonic(accounts.english,256) : phrase+' '+phrase
globalThis.sessionStorage = {getItem:()=>null,setItem(){},removeItem(){}}
let originalAddresses
for (const mode of ['create','restore12','restore','key']) {
  reset()
  let mnemonic=null, refresh=0
  const scope = {...session,resolvePhraseWords,parseWalletSecret,labV2:true,
    newMnemonic:()=>phrase,useCallback:fn=>fn,setMnemonic:s=>{mnemonic=s},setLocked(){},
    assertWalletSecret:keys?.assertWalletSecret ?? (()=>{}),resolveAccount:keys?.resolveAccount ?? (()=>{}),loadNotes:async()=>[],deriveShieldedSkHex:()=>null,
    debugWalletLog(){},storageLeakFlags:()=>({})}
  const {createWallet,importWallet,importPrivateKey,beforeGo}=Function(...Object.keys(scope),
    stripTypeScriptTypes(handlers+'\n'+nav)+'\nreturn {createWallet,importWallet,importPrivateKey,beforeGo}')(...Object.values(scope))
  const go=(from,to)=>beforeGo({from,to,password:pass,wallet:{
    mnemonic,createWallet,finishBundledSetup:async()=>{refresh++}
  }})
  const secret=mode==='key'?'0x'+'2'.repeat(64):mode==='restore'?longPhrase:phrase
  await go('slide16',mode==='create'?'caution1':'import')
  if(mode.startsWith('restore')) await importWallet(secret)
  if(mode==='key') await importPrivateKey(secret)
  assert.ok(mnemonic===secret)
  assert.equal(data.has('arxon.mnemonic'),false)
  assert.equal(data.has('arxon.passHash'),false)
  if(mode!=='key') assert.ok(!(await go('phrase-confirm','create')).block)
  assert.ok(!(await go('create',mode==='create'?'backup':'ready-skip')).block)
  assert.equal(refresh,1)
  rememberPassword(null)
  const reopened=await unlockWithPassword(pass)
  assert.ok(reopened===secret)
  if(keys) {
    const addresses=[0,1].map(i=>keys.resolveAccount(reopened,i).address)
    if(mode==='create') originalAddresses=addresses
    if(mode==='restore12') assert.ok(addresses.every((a,i)=>a===originalAddresses[i]))
    if(mode!=='key') {
      assert.equal(reopened.split(' ').length,mode==='restore'?24:12)
      assert.ok(addresses[0]!==addresses[1])
    }
    assert.ok(addresses[0]===keys.resolveAccount(secret,0).address)
  }
}
if(full) console.log('PASS real account derivation, independent 12-word restore, 24-word import and private key reopen')
else console.log('PASS bundled create, phrase restore and key import callbacks with simulated account derivation')


const {sealSecret,hashPassword} = await import('../../src/chainWallet/cryptoBox.ts')
const legacyPhrase = 'synthetic legacy wallet fixture'
const verifier = JSON.stringify(await hashPassword(pass))
const encrypted = JSON.stringify(await sealSecret(pass,legacyPhrase))
for (const legacy of [true,false]) {
  reset()
  data.set('arxon.passHash',verifier)
  data.set(legacy?'arxon.mnemonic':'arxon.mnemonicBox',legacy?legacyPhrase:encrypted)
  data.set('arxon.accountIndex','3')
  const restored = await unlockWithPassword(pass)
  assert.equal(restored,legacyPhrase)
  await session.migratePlainSecrets(pass,restored)
  assert.ok(!data.has('arxon.mnemonic'))
  rememberPassword(null)
  assert.equal(await unlockWithPassword(pass),legacyPhrase)
  assert.equal(data.get('arxon.accountIndex'),'3')
}
for (const [hash,box] of [[verifier,'{'],[verifier,'{}'],[verifier,JSON.stringify(await sealSecret('different',legacyPhrase))],
    [verifier,JSON.stringify(await sealSecret(pass,'{"v":2}'))],['',encrypted],['{',encrypted],[null,encrypted]]) {
  reset()
  if (hash!==null) data.set('arxon.passHash',hash)
  data.set('arxon.mnemonicBox',box)
  data.set('arxon.mnemonic','stale fixture')
  const before = [...data]
  assert.equal(await unlockWithPassword(pass),null)
  assert.equal(currentPassword(),null)
  assert.deepEqual([...data],before)
}
reset()
data.set('arxon.passHash',verifier)
assert.equal(await unlockWithPassword(pass),null)
assert.equal(currentPassword(),null)
console.log('PASS legacy migration, encrypted reopen and failed unlock isolation')

reset()
const {openSecret}=await import('../../src/chainWallet/cryptoBox.ts')
session.sessionStore.setAccounts([{index:0,label:'One'},{index:1,label:'Two'}])
const replacement='New-Fixture-987'
await finishNewWallet(pass,legacyPhrase)
const vault='vault-fixture-only'
const notes='[{"fixture":1}]'
session.sessionStore.setSkBox(await sealSecret(pass,vault))
session.sessionStore.setNotesBox(await sealSecret(pass,notes))
data.set('arxon.deviceBackup','unchanged')
const before=new Map(data)
await assert.rejects(session.setUnlockPassword(replacement))
await assert.rejects(session.changeWalletPassword('weak'))
for(const key of ['arxon.pendingPasswordChange','arxon.shieldedSkBox','arxon.notesBox','arxon.passHash']){
  rejectWrite=key
  await assert.rejects(session.changeWalletPassword(replacement),/fixture quota/)
  assert.deepEqual(data,before)
  assert.equal(currentPassword(),pass)
}
rejectWrite=''
const work=session.changeWalletPassword(replacement)
await assert.rejects(session.changeWalletPassword(replacement))
await work
rememberPassword(null)
assert.equal(await unlockWithPassword(pass),null)
assert.equal(await unlockWithPassword(replacement),legacyPhrase)
assert.equal(await openSecret(replacement,session.sessionStore.getSkBox()),vault)
assert.equal(await openSecret(replacement,session.sessionStore.getNotesBox()),notes)
assert.equal(data.get('arxon.deviceBackup'),'unchanged')
assert.equal(data.has('arxon.pendingPasswordChange'),false)
console.log('PASS password change, duplicate tap, write rollback, cold unlock, private records and backup preservation')
const fields=['arxon.mnemonicBox','arxon.shieldedSkBox','arxon.notesBox','arxon.passHash']
data.set('arxon.pendingPasswordChange',JSON.stringify(fields.map(key=>before.get(key))))
rememberPassword(null)
const {readFileSync:readRotation}=await import('node:fs')
const {stripTypeScriptTypes:stripRotation}=await import('node:module')
const srcRotation=readRotation(new URL('session.ts',base),'utf8')
Function(stripRotation(srcRotation.slice(srcRotation.indexOf('const rotationKey'),srcRotation.indexOf('export async function changeWalletPassword'))))()
assert.deepEqual(data,before)
assert.equal(await unlockWithPassword(pass),legacyPhrase)
const interrupted=session.changeWalletPassword(replacement)
rememberPassword(null)
await assert.rejects(interrupted)
assert.deepEqual(data,before)
console.log('PASS interrupted rotation restores original records and session lock cancels pending change')

// Reproduce the earlier setter updating only the verifier on an encrypted wallet.
session.sessionStore.setPass(await hashPassword(replacement))
const mismatch=new Map(data)
assert.equal(await unlockWithPassword(pass),null)
assert.equal(await unlockWithPassword(replacement),null)
for(const pair of [['wrong',replacement],[pass,'wrong'],[replacement,replacement]]){
  await assert.rejects(session.repairPasswordChange(...pair))
  assert.deepEqual(data,mismatch)
}
rejectWrite='arxon.notesBox'
await assert.rejects(session.repairPasswordChange(pass,replacement),/fixture quota/)
assert.deepEqual(data,mismatch)
rejectWrite=''
await session.repairPasswordChange(pass,replacement)
assert.equal(currentPassword(),null)
assert.equal(data.get('arxon.passHash'),mismatch.get('arxon.passHash'))
assert.equal(data.get('arxon.deviceBackup'),mismatch.get('arxon.deviceBackup'))
assert.equal(data.get('arxon.hdAccounts'),mismatch.get('arxon.hdAccounts'))
assert.equal(await unlockWithPassword(pass),null)
assert.equal(await unlockWithPassword(replacement),legacyPhrase)
assert.equal(await openSecret(replacement,session.sessionStore.getSkBox()),vault)
assert.equal(await openSecret(replacement,session.sessionStore.getNotesBox()),notes)
rememberPassword(null)
const fixed=new Map(data)
await assert.rejects(session.repairPasswordChange(pass,replacement))
assert.deepEqual(data,fixed)
console.log('PASS reproduced dual rejection, required both passwords, rollback, retained lock and normal new password unlock')

// Independent in-memory destination. No device storage, downloaded files or network.
reset()
await finishNewWallet(pass,phrase)
session.addHdAccount('Second')
session.addHdAccount('Third')
const rowsBefore=session.sessionStore.accounts()
const backupBox=await session.saveDeviceBackup(pass,phrase)
assert.equal(data.has('arxon.mnemonic'),false)
reset()
await assert.rejects(openSecret('wrong',backupBox))
assert.equal(data.size,0)
const restoredEnvelope=parseWalletSecret(await openSecret(pass,backupBox))
assert.ok(restoredEnvelope.mnemonic===phrase)
assert.deepEqual(restoredEnvelope.accounts,rowsBefore)
session.sessionStore.setAccounts(restoredEnvelope.accounts)
await finishNewWallet(replacement,restoredEnvelope.mnemonic)
rememberPassword(null)
assert.equal(await unlockWithPassword(pass),null)
const reopenedBackup=await unlockWithPassword(replacement)
assert.ok(reopenedBackup===phrase)
assert.deepEqual(session.sessionStore.accounts(),rowsBefore)
if(keys) {
  const owners=rowsBefore.map(row=>keys.resolveAccount(phrase,row.index).address)
  assert.equal(new Set(owners).size,3)
  assert.ok(session.sessionStore.accounts().every(row=>keys.resolveAccount(reopenedBackup,row.index).address===owners[row.index]))
  console.log('PASS three distinct addresses match after fresh encrypted backup round trip')
}
console.log('PASS isolated backup contents, wrong backup password, account labels and new local password')
