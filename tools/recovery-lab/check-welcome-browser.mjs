import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const read = path => readFileSync(new URL('../../'+path,import.meta.url),'utf8');
const native = read('android/app/src/main/java/xyz/arxonchain/app/InAppBrowserOverlay.java');
const script = JSON.parse(native.match(/view\.evaluateJavascript\((".*"), null\);/)[1]);
for (const control of ['⌂','+','⋯','All tabs','Close browser','New incognito tab'])
  assert.ok(native.includes(control));
assert.ok(!native.includes('roundBtn("↻"'));
let listener, events=0, confirms=0;
const input={value:'',isConnected:true,focus(){},dispatchEvent(e){assert.equal(e.type,'input');events++}};
const value='0x'+'1'.repeat(40);
const document={
  querySelector:q=>q.includes('input')?input:null,
  addEventListener:(name,fn)=>{listener=fn}
};
vm.runInNewContext(script,{window:{prompt(){confirms++;return value}},document,Event,
  MutationObserver:class { observe(){} }});
for(const isTrusted of [false,true])
  listener({target:{closest:()=>true},isTrusted,preventDefault(){},stopImmediatePropagation(){}});
assert.equal(input.value,value);
assert.equal(events,1);
assert.equal(confirms,1);
for(const [file,variant] of [['walletFigma/flow/WelcomeScreens','wallet'],['features/arxon-v2/pages/AuthLandingV2','mining']])
  assert.ok(read('src/'+file+'.tsx').includes('<CoinWelcome variant="'+variant+'"'));
console.log('PASS toolbar, trusted paste click, input update and both welcome routes');
