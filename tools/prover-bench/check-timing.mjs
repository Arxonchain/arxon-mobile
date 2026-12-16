import assert from 'node:assert/strict'
import {order,parseRun,summarize} from './timing.mjs'
const sample=(codec,i)=>`codec=${codec}
warm_ms=9123
shield_circuits=700,500,0
shield_us=1000 key_us=0 seal_us=50 prove_us=850 verification_ms=1 verified=2
transfer_circuits=2200,1500,3500
transfer_us=${5000+i*100} key_us=${codec===2?12:0} seal_us=75 prove_us=4200 verification_ms=4 verified=3
unshield_circuits=0,700,800
unshield_us=1200 key_us=0 seal_us=0 prove_us=1000 verification_ms=1 verified=2
BENCH_OUTPUTS=[1,2,3]
PASS synthetic proofs verified`
const verify=rows=>assert.deepEqual(rows,[1,2,3])
const runs=await Promise.all(order.map((codec,i)=>parseRun(sample(codec,i).replaceAll('\n','\r\n'),codec,verify)))
const summary=summarize(runs)
assert.deepEqual(summary.map(x=>x.crypto_ms),[0.075,0.087])
assert.deepEqual(summary.map(x=>x.transfer_ms),[5.4,5.3])
assert.equal(runs[0].stages.transfer.other,0.725)
const ok=sample(1,0)
for(const bad of [ok+ '\n'+ok,ok.replace('verified=3','verified=2'),ok.replace('codec=1','codec=2'),
  ok.replace('4200','6000'),ok.replace('3500','0'),ok.replace('PASS','FAIL'),ok.replace('[1,2,3]','[]')])
  await assert.rejects(parseRun(bad,1,verify))
assert.throws(()=>summarize(runs.slice(1)))
console.log('PASS timing parser, medians, overlapping proofs, version and verification guards')
