import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const read = file => readFileSync(new URL('../../src/walletFigma/flow/'+file,import.meta.url),'utf8').replace(/\r/g,'');
const home = read('HomeScreens.tsx');
assert.doesNotMatch(home,/go\(on \? 'swap'/);
assert.match(home,/NotchedPill label="History" onClick=\{\(\) => go\('activity'\)/);
assert.match(home,/NotchedPill label="Swap" onClick=\{\(\) => go\('swap'\)/);
assert.match(read('liveNav.ts'),/wallet.network === 'arxon'\) return \{ block: true, note: 'No swap route/);
const vault = read('VaultScreens.tsx');
const i = vault.indexOf('function validPublicTarget'), j = vault.indexOf('function PayAddress',i);
assert.ok(i >= 0 && j > i);
const valid = Function(stripTypeScriptTypes(vault.slice(i,j))+'return validPublicTarget')();
assert.equal(valid('0x'+'0'.repeat(40)),false);
assert.equal(valid('arx2example'),false);
assert.equal(valid('0x'+'a'.repeat(40)),true);
assert.match(vault,/paying \? isShieldedPk\(raw\) : validPublicTarget\(raw\)/);
assert.match(vault,/shielding && \(quoted.busy \|\| quoted.unavailable \|\| !quoted.gasPrice\)/);
for(const name of ['HomeScreens','ActivityScreens','TokenScreens','TestnetHistory']) {
  assert.match(read(name+'.tsx'),/readPrivacyUi\(\).hideActivity/);
}
const receipt = read('ReceiptScreens.tsx');
assert.doesNotMatch(receipt,/live.makeCode/);
assert.match(receipt,/live\?\.app && id.startsWith\('code-'\)/);
console.log('PASS Testnet navigation guards, public address checks, privacy and disclosure wiring');
