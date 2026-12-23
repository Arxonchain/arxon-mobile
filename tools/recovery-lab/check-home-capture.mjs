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
assert.match(java,/getBoolean\("allowSheetScreenshots", false\)/);
assert.match(java,/if \(!allowScreenshots\(\)\) window.addFlags\(android.view.WindowManager.LayoutParams.FLAG_SECURE\)/);
assert.match(java,/toggle.setOnClickListener[^}]+putBoolean\("allowSheetScreenshots",!allow\)/);
assert.match(read(android+'MainActivity.java'),/@JavascriptInterface\s+public void screenshotSettings\(\)/);
assert.match(read(flow+'AccountScreens.tsx'),/label="Screenshots"/);
console.log('PASS amount formatting and source checks for balance controls, action placement and screenshot preference');
