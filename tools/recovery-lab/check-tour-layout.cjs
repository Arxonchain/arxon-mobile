// Run from the project root with playwright-core on NODE_PATH and CHROMIUM_PATH set.
// Render the shipped React guide and every step against scrollable phone fixtures.
const { chromium } = require('playwright-core');
const { build } = require('esbuild');
const assert = require('node:assert/strict');
(async () => {
  const bundle = await build({
    stdin: {
      resolveDir: process.cwd(),
      loader: 'tsx',
      contents: `
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import Guide from './src/components/tour/AppTourGuide';
import {TOUR_STEPS} from './src/lib/tour/steps';
import {WALLET_TOUR_STEPS} from './src/lib/tour/walletSteps';
const steps=[...TOUR_STEPS,...WALLET_TOUR_STEPS];
window.count=steps.length;
const root=createRoot(document.querySelector('#root'));
window.show=(i)=>{
 const step=steps[i];
 const mining=i<TOUR_STEPS.length;
 window.guide={step,stepIndex:mining?i:i-TOUR_STEPS.length,totalSteps:mining?TOUR_STEPS.length:WALLET_TOUR_STEPS.length,active:true};
 const verify=step.target==='verify-steps';
 const height=verify?416:step.target==='wallet-tokens'?300:step.target==='mine-testnet'?34:88;
 flushSync(()=>root.render(<><main key={i} style={{height:'100vh',overflowY:'auto'}}>
 <div style={{height:i%3===0?22:i%3===1?850:590}}/>
 <div data-tour={step.target} id="target" style={{height,margin:'0 16px',background:'#213455'}}>
 {verify && [0,1,2,3].map(n=><section key={n} data-tour-priority={n===3} style={{height:104}}/>)}
 </div><div style={{height:i%3===2?24:500}}/></main><Guide/></>));
 return step.target;
};
`,
    },
    jsx: 'automatic',
    bundle: true,
    write: false,
    alias: { '@': './src' },
    plugins: [
      {
        name: 'fixture',
        setup(b) {
          b.onResolve({ filter: /AppTourContext$/ }, () => ({ path: 'context', namespace: 'fixture' }));
          b.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({
            contents: 'export const useAppTour=()=>window.guide',
          }));
        },
      },
    ],
  });
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ['--disable-gpu'],
  });
  try {
    const p = await browser.newPage();
    await p.setContent('<style>body,h2,p{margin:0}*{box-sizing:border-box}</style><div id="root"></div>');
    await p.addScriptTag({ content: bundle.outputFiles[0].text });
    for (const [width, height] of [
      [320, 568],
      [360, 640],
      [393, 873],
      [430, 932],
    ]) {
      await p.setViewportSize({ width, height });
      const failures = await p.evaluate(async () => {
        const errors = [];
        for (let i = 0; i < window.count; i++) {
          const name = window.show(i);
          if (name === 'mine-testnet') {
            document.querySelector('#target').style.transform = 'translateY(97px)';
            await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          }
          const card = document.querySelector('[role=dialog]'),
            c = card.getBoundingClientRect();
          const ring = document.querySelector('[data-spotlight]'),
            r = ring.getBoundingClientRect();
          const el = document.querySelector('#target');
          const t = (
            name === 'verify-steps' && el.offsetHeight + card.offsetHeight + 54 > innerHeight
              ? el.lastElementChild
              : el
          ).getBoundingClientRect();
          if (
            card.scrollHeight > card.clientHeight + 1 ||
            c.top < 0 ||
            c.bottom > innerHeight ||
            card.querySelector('button:last-of-type') === null ||
            [...card.querySelectorAll('button,p,h2')].some(
              (n) => n.getBoundingClientRect().bottom > c.bottom + 1,
            )
          )
            errors.push([name, 'card']);
          if (
            name &&
            (ring.hidden ||
              r.top > t.top ||
              r.bottom < t.bottom ||
              r.left > t.left ||
              r.right < t.right ||
              !(c.top >= r.bottom || c.bottom <= r.top))
          )
            errors.push([name, 'spotlight', r.top, r.bottom, t.top, t.bottom]);
        }
        return errors;
      });
      console.log(width, height, failures);
      assert.deepEqual(failures, []);
    }
  } finally {
    await browser.close();
  }
})();
