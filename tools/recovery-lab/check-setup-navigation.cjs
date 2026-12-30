// Run with playwright-core on NODE_PATH and CHROMIUM_PATH set to a local Chromium.
// Pass the extracted assets/public directory. No external requests or real wallets.
const { chromium } = require('playwright-core');
const { randomBytes } = require('node:crypto');
const { existsSync } = require('node:fs');
const assert = require('node:assert/strict');
const root = process.argv[2];
assert.ok(existsSync(root + '/index.html'));
(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH,
    args: ['--disable-gpu','--disable-dev-shm-usage']});
  try {
    for (const mode of ['phrase','key','create']) {
      const page = await browser.newPage({viewport:{width:393,height:873}, isMobile:true, hasTouch:true, serviceWorkers:'block'});
      page.setDefaultTimeout(12000);
      await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== 'https://localhost') return route.abort();
        const file = root + (url.pathname === '/' ? '/index.html' : url.pathname);
        return existsSync(file) ? route.fulfill({path:file}) : route.abort();
      });
      await page.addInitScript(() => {
        window.androidBridge = {postMessage() {}};
        window.routes = [];
        const write = Storage.prototype.setItem;
        Storage.prototype.setItem = function(key, value) {
          if (key === 'arxon.live.screen') window.routes.push(value);
          return write.apply(this, arguments);
        };
      });
      await page.goto('https://localhost/', {waitUntil:'domcontentloaded'});
      for (let i=0;i<3;i++) await page.locator('.axNext').tap();
      const button = name => page.getByRole('button',{name,exact:true});
      await button(mode === 'create' ? 'Create wallet' : 'Import wallet').tap();
      const expected = ['slide16'];
      if (mode === 'create') expected.push('caution1');
      else {
        expected.push('import',mode === 'key' ? 'create' : 'phrase-confirm');
        if (mode === 'key') await button('Private key').tap();
        const value = mode === 'key' ? randomBytes(32).toString('hex') :
          require('viem/accounts').generateMnemonic(require('viem/accounts').english);
        await page.locator('textarea').fill(value);
        await button('Import wallet').tap();
      }
      // Include delayed connection initialization after the first address appears.
      await page.waitForTimeout(2200);
      const routes = await page.evaluate(()=>window.routes);
      console.log(mode,routes.join(' > '));
      try {
        assert.deepEqual(routes,expected);
        await page.getByRole('heading',{name:mode==='create'?'Protect your backup':
          mode==='key'?'Create a password':'Confirm your phrase'}).waitFor();
        if (mode === 'key') {
          for (const id of ['setup-0','setup-1']) {
            const field = page.locator('#' + id);
            await field.tap();
            await field.fill('Fixture!123');
            await page.waitForFunction(id => {
              const input = document.getElementById(id);
              const style = getComputedStyle(input);
              return document.activeElement === input && style.outlineStyle === 'none' &&
                style.boxShadow === 'none' && style.caretColor === 'rgb(169, 206, 255)' &&
                getComputedStyle(input.parentElement).borderColor === style.caretColor;
            }, id);
          }
          await page.getByRole('checkbox').check();
          assert.ok(await button('Create password').isEnabled());
          console.log('PASS both password focus states and form validation');
        }
      } catch (e) { console.error(e.message.slice(0,220));process.exitCode=1; }
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(e=>{ console.error(e.message.slice(0,220));process.exitCode=1; });
