// Run after npm run build:wallet. Never changes the built directory.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const stamp = JSON.parse(readFileSync('dist/web-bundle-version.json'));
const verifier = resolve('scripts/verify-ota-v2-build.mjs');
test('wallet bundle excludes retired game code', () => {
  assert.equal(stamp.mode, 'v2-wallet');
  assert.equal(stamp.uiV2, true);
  assert.ok(!('wordForge' in stamp));
  for (const file of readdirSync('dist/assets').filter(f => f.endsWith('.js'))) {
    assert.doesNotMatch(readFileSync(join('dist/assets', file), 'utf8'),
      /WordForgePage|wordForgeDaily|sync-word-forge-progress|validate-word-forge/, file);
  }
});
test('reject a classic bundle, an incomplete wallet and a wrong database', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'arxon-test-'));
  try {
    mkdirSync(join(cwd, 'dist/assets'), {recursive:true});
    const run = (version, code) => {
      writeFileSync(join(cwd, 'dist/web-bundle-version.json'), JSON.stringify(version));
      writeFileSync(join(cwd, 'dist/assets/main.js'), code);
      return spawnSync(process.execPath, [verifier], {cwd}).status;
    };
    const ok = '/mine /arena /connect /balances Scan WalletConnect QR oztccmrhiawleucdluwb';
    assert.equal(run(stamp, ok), 0);
    assert.equal(run({...stamp,uiV2:false}, ok), 1);
    assert.equal(run(stamp, ok.replace('/balances','')), 1);
    assert.equal(run(stamp, ok + ' knfpmzjghbjnlnarsivs'), 1);
  } finally { rmSync(cwd,{recursive:true,force:true}); }
});
