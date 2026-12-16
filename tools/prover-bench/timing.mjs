// Synthetic trial only. Use the same linked binary, worker count and input sizes for both codecs.
import assert from 'node:assert/strict'
import { setTimeout as pause } from 'node:timers/promises'

function once(s,a,b) {
  assert.equal(s.split(a).length,2,'Unexpected benchmark anchor '+a)
  return s.replace(a,()=>b)
}

export function instrument(original, trial, file) {
  const legacy = original.slice(original.indexOf('fn encrypt_output('),original.indexOf('fn output_json('))
  const names = original.match(/^use arxon_zk::wallet::note_cipher::.*;$/m)?.[0]
  assert.ok(names && legacy.includes('encrypt_note('))
  let src = trial.src.replaceAll('view_public(&sk)?','timed_view(&sk)?')
  src=once(src,'encrypt_output(&out,','timed_output(&out,')
  src=once(src,'encrypt_output(o,v)','timed_output(o,v)')
  src=once(src,'vec![parse_hex32(&req.recipient_view)?]','vec![if legacy_bench() { [0u8;32] } else { parse_hex32(&req.recipient_view)? }]')
  // No viewing key is required if the withdrawal consumes the note in full.
  src=once(src,'&vec![timed_view(&sk)?; outputs.len()]','&outputs.iter().map(|_| timed_view(&sk)).collect::<Result<Vec<_>,String>>()?')
  // Time the outer join once. Summing concurrent circuit durations would overstate wall time.
  for(const [start,end] of [
    ['let (output_proof, balance_proof) = prove_join(', 'let mut proofs = empty_proofs();'],
    ['let (spend_proof, rest) = prove_join(', 'let (output_proof, balance_proof) = rest;']
  ]) {
    src=once(src,start,'let proof_start = std::time::Instant::now();\n'+start)
    const idx=src.indexOf(end,src.indexOf(start))
    assert.ok(idx>src.indexOf(start))
    src=src.slice(0,idx)+'PROVE_US.store(proof_start.elapsed().as_micros() as u64, ClockOrder::Relaxed);\n'+src.slice(idx)
  }
  let count=0
  src=src.replace(/prove::<C([123])Circuit>\([^\n()]+, OsRng\)/g,(call,n)=>{
    count++
    return 'timed_circuit('+(Number(n)-1)+', || '+call+')'
  })
  assert.equal(count,5)
  src+='\n'+names+'\n'+legacy.replace('fn encrypt_output(', 'fn legacy_output(')+'\n'+file('timing.rs')
  let phone=once(trial.phone,'let start = Instant::now();\n    warm_keys();',
    'let version = arxon_prove::select_bench_codec()?;\n    println!("codec={version}");\n    let start = Instant::now();\n    warm_keys();')
  phone=once(phone,'let elapsed = start.elapsed().as_millis();',
    'let elapsed = start.elapsed().as_micros();\n    let (key,seal,prove) = arxon_prove::take_stage_times();')
  phone=once(phone,'{label}_ms={elapsed} verification_ms=', '{label}_us={elapsed} key_us={key} seal_us={seal} prove_us={prove} verification_ms=')
  phone=once(phone,'let check = Instant::now();',
    'let [c1,c2,c3] = arxon_prove::take_circuits();\n    println!("{label}_circuits={c1},{c2},{c3}");\n    let check = Instant::now();')
  phone=once(phone,'V2_OUTPUTS=', 'BENCH_OUTPUTS=')
  return {src,phone}
}

export const order=[1,2,2,1,2,1,1,2]
const ms=us=>us/1000
export async function parseRun(output,codec,verify) {
  const lines=output.trim().split(/\r?\n/)
  const one=re=>{
    const matches=lines.map(line=>re.exec(line)).filter(Boolean)
    assert.equal(matches.length,1,'Missing or duplicate metric '+re)
    return matches[0].slice(1)
  }
  assert.equal(Number(one(/^codec=([12])$/)[0]),codec)
  one(/^PASS synthetic proofs verified$/)
  const warm=Number(one(/^warm_ms=(\d+)$/)[0])
  const stages={}
  for(const [name,count] of [['shield',2],['transfer',3],['unshield',2]]) {
    const [total,key,seal,prove,verification,n]=one(new RegExp('^'+name+'_us=([0-9]+) key_us=([0-9]+) seal_us=([0-9]+) prove_us=([0-9]+) verification_ms=([0-9]+) verified=([0-9]+)$')).map(Number)
    assert.equal(n,count)
    assert.ok(Number.isSafeInteger(total) && prove>0 && total>=key+seal+prove)
    if(codec===1) assert.equal(key,0)
    if(name==='unshield') assert.equal(key+seal,0)
    else assert.ok(seal>0)
    const circuits=one(new RegExp('^'+name+'_circuits=([0-9]+),([0-9]+),([0-9]+)$')).map(Number)
    assert.equal(circuits.filter(x=>x>0).length,count)
    assert.ok(Math.max(...circuits)<=prove)
    stages[name]={c1:ms(circuits[0]),c2:ms(circuits[1]),c3:ms(circuits[2]),total:ms(total),key:ms(key),seal:ms(seal),prove:ms(prove),other:ms(total-key-seal-prove),verification}
  }
  await verify(JSON.parse(one(/^BENCH_OUTPUTS=(.+)$/)[0]),codec)
  return {codec,warm,stages}
}

const round=x=>Number(x.toFixed(3))
export function summarize(runs) {
  assert.deepEqual(runs.map(r=>r.codec),order)
  const median=xs=>{const s=[...xs].sort((a,b)=>a-b);return round((s[1]+s[2])/2)}
  return [1,2].map(codec=>{
    const r=runs.filter(x=>x.codec===codec)
    const t=r.map(x=>x.stages.transfer)
    return {codec,warm_ms:median(r.map(x=>x.warm)),shield_ms:median(r.map(x=>x.stages.shield.total)),
      transfer_ms:median(t.map(x=>x.total)),crypto_ms:median(t.map(x=>x.key+x.seal)),
      proof_ms:median(t.map(x=>x.prove)),other_ms:median(t.map(x=>x.other)),
      verify_ms:median(t.map(x=>x.verification)),unshield_ms:median(r.map(x=>x.stages.unshield.total)),
      min_ms:Math.min(...t.map(x=>x.total)),max_ms:Math.max(...t.map(x=>x.total))}
  })
}

export async function comparePrivacy(execute,verify) {
  const runs=[]
  for(const codec of order) {
    console.log('Trial',runs.length+1,'of',order.length,'codec V'+codec)
    const result=await parseRun(execute(codec),codec,verify)
    runs.push(result)
    console.log('Transfer in milliseconds',result.stages.transfer)
    if(runs.length<order.length) await pause(5000)
  }
  console.log('Medians in milliseconds, four independently verified runs per codec')
  console.table(summarize(runs))
  console.log('PASS 56 synthetic proofs and 24 encrypted outputs checked')
}
