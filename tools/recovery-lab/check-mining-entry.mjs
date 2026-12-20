import assert from 'node:assert/strict';
import { walletEntryScreen, miningEntry, accountRoute, miningReturnPath } from '../../src/walletFigma/flow/miningEntry.ts';

for (const screen of ['gateway','slide15','slide16']) {
  const entry = walletEntryScreen(screen,true);
  assert.equal(entry,'slide16');
  assert.equal(miningEntry(entry,false,true),true);
  assert.equal(walletEntryScreen(screen,false),screen);
}
for (const screen of ['splash','unlock','unlock-wrong','home','caution1','import','phrase-confirm','create'])
  assert.equal(walletEntryScreen(screen,true),screen);
for (const id of ['gateway','slide15','slide16']) {
  assert.equal(miningEntry(id,false,true),true);
  assert.equal(miningEntry(id,true,true),false);
  assert.equal(miningEntry(id,false,false),false);
}
for (const id of ['splash','caution1','import','backup','unlock','set-password'])
  assert.equal(miningEntry(id,false,true),false);
for (const path of ['/auth','/auth/confirm','/reset-password','/change-password']) {
  assert.equal(accountRoute(path),true);
  assert.equal(miningReturnPath(path,'?code=fixture'),'/mine');
}
for (const path of ['/authentication','/reset-password-extra','/','/wallet'])
  assert.equal(accountRoute(path),false);
assert.equal(miningReturnPath('/mine','?tab=history'),'/mine?tab=history');
console.log('PASS welcome access, locked screens, account routes and callback isolation');
