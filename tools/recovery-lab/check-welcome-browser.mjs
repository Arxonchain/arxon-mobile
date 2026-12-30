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
  assert.ok(read('src/'+file+'.tsx').includes(variant==='mining'?'<Intro mining done=':'<Intro done='));
console.log('PASS toolbar, trusted paste click, input update and both welcome routes');

const menu=native.slice(native.indexOf('private void tabMenu()'),native.indexOf('private void loadTyped()'));
assert.doesNotMatch(menu,/AlertDialog|\.setItems\(/);
for (const symbol of ['panel("All tabs")','panel("Explore")','panel("Browser settings")','closeCurrent()', 'destroyTab(tab)', 'web.canGoForward()', 'web.canGoBack()'])
  assert.ok(menu.includes(symbol),symbol);
const flow='src/walletFigma/flow/';
const shared=read(flow+'LiveScroll.tsx');
assert.match(shared,/radial-gradient\(ellipse 90% 64% at 53% 116%, #3866ab/);
assert.match(read(flow+'HomeScreens.tsx'),/const walletHero:[^}]+\.\.\.frostWash/);
assert.match(read(flow+'ReceiveScreens.tsx'),/width: 264, height: 264[^\n]+background: '#fff'/);
for(const name of ['components/HomeHeroLayout','design/ProfileChrome','pages/LeaderboardV2','pages/ProfileV2','pages/PredictionMarketV2'])
  assert.ok(read('src/features/arxon-v2/'+name+'.tsx').includes('...frostWash'));
console.log('PASS custom sheets, tab actions, shared midnight cards and light QR surface');
