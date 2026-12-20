import assert from 'node:assert/strict';
import { refreshQueue } from '../../src/chainWallet/refreshQueue.ts';
for (const fail of [false, true]) {
  let calls = 0, concurrent = 0, finished = false;
  const first = Promise.withResolvers(), last = Promise.withResolvers();
  const refresh = refreshQueue(async () => {
    assert.equal(++concurrent, 1);
    const n = ++calls;
    await (n === 1 ? first.promise : last.promise);
    concurrent--;
    if (fail && n === 1) throw Error('stale scan');
  });
  const initial = refresh();
  await Promise.resolve();
  const after = refresh().then(() => { finished = true; });
  assert.equal(refresh(), initial);
  first.resolve();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls,2);
  assert.equal(finished,false);
  last.resolve();
  await after;
  assert.equal(calls,2);
  await refresh();
  assert.equal(calls,3);
}
let attempts=0;
const retry=refreshQueue(async()=>{if(++attempts===1) throw Error('offline')});
await assert.rejects(retry(),/offline/);
await retry();
console.log('PASS serialized refresh, post-payment follow-up, error recovery and burst handling');
