import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const read = file => readFileSync(new URL('../../'+file,import.meta.url),'utf8');
const flow = 'src/walletFigma/flow/';
const android = 'android/app/src/main/java/xyz/arxonchain/app/';
const home=read(flow+'HomeScreens.tsx');
const parse=Function(stripTypeScriptTypes(home.slice(home.indexOf('function splitTotal('),home.indexOf('function LiveAvatar(')))+';return splitTotal')();
for(const [value,whole,fraction] of [['$348,500.00','348,500','.00'],['₦0.01','0','.01'],['€1.203,50','1.203',',50'],['£12,345','12,345','']]){
  const parts=parse(value);
  assert.equal(parts.whole,whole);
  assert.equal(parts.fraction,fraction);
}
const hero=home.slice(home.indexOf('data-tour="wallet-balance"'),home.indexOf('data-tour="wallet-actions"'));
assert.match(hero,/onClick=\{eye\}/);
assert.match(hero,/copyAddr\(\)/);
assert.doesNotMatch(hero,/NotchedPill|HeroSpark|today\.pct/);
const java=read(android+'InAppBrowserOverlay.java');
assert.match(java,/getBoolean\("allowSheetScreenshots", true\)/);
assert.match(java,/if \(!allowScreenshots\(\)\) window.addFlags\(android.view.WindowManager.LayoutParams.FLAG_SECURE\)/);
assert.match(java,/toggle.setOnClickListener[^}]+putBoolean\("allowSheetScreenshots",!allow\)/);
assert.match(read(android+'MainActivity.java'),/@JavascriptInterface\s+public void screenshotSettings\(\)/);
assert.match(read(flow+'AccountScreens.tsx'),/label="Screenshots"/);
console.log('PASS amount formatting and source checks for balance controls, action placement and screenshot preference');

const balances=Function('live','on',stripTypeScriptTypes(
  read(flow+'portfolioTotal.ts').replace('export ', '')+
  home.slice(home.indexOf('function tarxQty('),home.indexOf('function cleanTokAmount('))+
  home.slice(home.indexOf('  const sync = live?.portfolio;'),home.indexOf("  const key = live?.shieldedPk || '';"))
)+';return [publicAmt,shieldedAmt,total]');
const live={app:true,shieldedPk:null,publicArx:'1',shielded:'2'};
assert.deepEqual(balances(live,true),[null,null,null]);
live.shieldedPk='key';
live.portfolio={status:'Syncing balances…'};
assert.deepEqual(balances(live,true),[null,null,null]);
live.portfolio.status='Balance sync delayed';
assert.deepEqual(balances(live,true),['—','—','—']);
live.portfolio.pair={publicAmount:'0',shieldedAmount:'3'};
assert.deepEqual(balances(live,true),['0','3','3']);
live.portfolio.pair={publicAmount:'2.7483',shieldedAmount:'2.1'};
assert.deepEqual(balances(live,true),['2.7483','2.1','4.8483']);
assert.match(home,/total === null \? <BalanceSkeleton/);
assert.match(home,/amount \?\? <BalanceSkeleton small/);
assert.match(home,/pendingBalance \? <BalanceSkeleton/);
console.log('PASS loading, offline, confirmed zero, and cached Testnet balance states');
