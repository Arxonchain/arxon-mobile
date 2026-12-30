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
import {MemoryRouter} from 'react-router-dom';
import {MiningHistoryCard, HomeRoundActions} from './src/features/arxon-v2/components/HomeHeroLayout';
import Guide from './src/components/tour/AppTourGuide';
import {TOUR_STEPS} from './src/lib/tour/steps';
import {WALLET_TOUR_STEPS} from './src/lib/tour/walletSteps';
const steps=[...TOUR_STEPS,...WALLET_TOUR_STEPS];
window.count=steps.length;
const root=createRoot(document.querySelector('#root'));
window.dashboard=(i)=>{
 window.guide={step:TOUR_STEPS[i],stepIndex:i,totalSteps:16,active:true,kind:'mining'};
 flushSync(()=>root.render(<MemoryRouter><main style={{height:'100vh',overflowY:'auto'}}>
 <div data-mining-header="" style={{position:'sticky',top:0,zIndex:6,background:'#050505'}}>
 <div style={{height:'30vh'}}/><HomeRoundActions onOpen={()=>{}} taskBadge={8}/></div>
 <div style={{margin:'0 16px'}}><MiningHistoryCard isMining={false} earnedPoints={0} remainingSeconds={28800}
 pointsPerHour={16.6} onMine={()=>{}} onClaim={()=>{}} preview/></div>
 <div style={{height:600}}/></main><Guide/></MemoryRouter>));
};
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
          const mocks = {
            DashboardWidgets: 'export const MIN_CLAIM_ARX=10',
            LiveScroll: 'export const frostWash={background:"#112036"}',
            useFourTxClaim: 'export const useFourTxClaim=()=>({history:[]})',
            ConnectWalletModal: 'export default function Modal(){return null}',
            'use-toast': 'export const toast=()=>{}',
            publicError: 'export const publicErrorToast=()=>{}',
            testnetConnectSession: 'export const startTestnetConnect=()=>{}',
          };
          b.onResolve({ filter: /.*/ }, (args) => {
            const name = args.path.split('/').pop();
            if (Object.hasOwn(mocks, name)) return { path: name, namespace: 'stub' };
          });
          b.onLoad({ filter: /.*/, namespace: 'stub' }, (args) => ({ contents: mocks[args.path] }));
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
        // Use the real tab switch, ring, stats and unlinked claim component.
        // Checking geometry alone misses a sticky sibling painted over the target.
        for (const [i, target] of [
          [2, 'mining-start'],
          [7, 'mine-testnet'],
          [8, 'wallet-connect'],
        ]) {
          window.dashboard(i);
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          const section = document.querySelector('[data-tour="' + target + '"]');
          if (!section) {
            errors.push([target, 'missing']);
            continue;
          }
          const rect = section.getBoundingClientRect();
          const ring = document.querySelector('[data-spotlight]').getBoundingClientRect();
          const card = document.querySelector('[role=dialog]').getBoundingClientRect();
          if (
            ring.top > rect.top ||
            ring.bottom < rect.bottom ||
            ring.left > rect.left ||
            ring.right < rect.right ||
            card.bottom > ring.top
          )
            errors.push([target, 'placement', card.bottom, ring.top, rect.top, rect.bottom]);
          if (i === 2 && (!section.innerText.includes('Time remaining') || !section.querySelector('button')))
            errors.push('incomplete mining panel');
          if (i === 7 && section.querySelectorAll('[role=tab]').length !== 2)
            errors.push('incomplete switch');
          if (
            i === 8 &&
            (!section.innerText.includes('Testnet Tasks') || !section.innerText.includes('Connect wallet'))
          )
            errors.push('incomplete connect panel');
          for (const node of section.querySelectorAll('button,p,svg')) {
            const box = node.getBoundingClientRect();
            if (!box.height || !box.width) continue;
            const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
            if (
              !section.contains(hit) ||
              box.bottom > ring.bottom + 1 ||
              box.top < ring.top - 1 ||
              box.left < ring.left - 1 ||
              box.right > ring.right + 1
            )
              errors.push([target, 'covered', node.tagName]);
          }
        }
        window.dashboard(3);
        if (getComputedStyle(document.querySelector('[data-mining-header]')).position !== 'sticky')
          errors.push('header did not reset');
        return errors;
      });
      console.log(width, height, failures);
      assert.deepEqual(failures, []);
    }
  } finally {
    await browser.close();
  }
})();
