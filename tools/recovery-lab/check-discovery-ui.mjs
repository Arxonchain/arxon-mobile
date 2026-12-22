import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const source = name => readFileSync(new URL('../../src/walletFigma/flow/'+name+'.tsx', import.meta.url),'utf8').replace(/\r/g,'');
function part(s,a,b) {
  const i = s.indexOf(a), j = s.indexOf(b,i+a.length);
  assert.ok(i>=0 && j>i,a);
  return stripTypeScriptTypes(s.slice(i,j));
}
const find = source('FindScreens');
const contract = Function(part(find,'function validContract','function AddToken')+'return validContract')();
for (const value of ['', '0x1234','0x'+'0'.repeat(40),'0x'+'g'.repeat(40)]) assert.equal(contract(value),false);
assert.ok(contract(' 0x'+'aB'.repeat(20)+' '));
const move = Function('range','spot','chart',part(source('TokenScreens'),'const chartMove =','const amount =')+'return chartMove');
assert.equal(move('1D',{change24h:0},{change:2}),0);
assert.equal(move('1W',{change24h:4},{change:-1}),-1);
const notes = Function('live','go',part(find,'const recent = live?.app','const today =')+'return recent');
const calls = [];
const rows = notes({app:true,activity:[{day:'Yesterday',items:[{hash:'sample',title:'Received',kind:'received'},{}]}],openTx:h=>calls.push(h)},id=>calls.push(id));
assert.equal(rows[0].time,'Yesterday');
rows[0].onOpen();
assert.deepEqual(calls,['sample','tx']);
assert.equal(rows[1].onOpen,undefined);
const pair = Function('uri','busy',part(source('UnlockScreens'),'const canPair =','async function pair')+'return canPair');
assert.equal(pair('',false),false);
assert.equal(pair('wc:sample',true),false);
assert.equal(pair('wc:sample',false),true);
assert.equal(pair('https://example.com',false),false);
console.log('PASS token contract format, price periods, notification dates and navigation, connection button');
