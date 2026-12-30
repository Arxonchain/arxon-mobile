import {afterEach, expect, it, vi} from 'vitest';
vi.mock('./debugWalletIngest',()=>({debugWalletLog:vi.fn()}));
afterEach(()=>{vi.unstubAllGlobals();vi.resetModules()});

it('joins one worker setup, prevents queued duplicate payments and separates compute time',async()=>{
  const jobs:any[]=[];
  let worker:any;
  vi.stubGlobal('window',{location:{href:'https://localhost/'}});
  vi.stubGlobal('document',{documentElement:{hasAttribute: () => false}});
  vi.stubGlobal('Worker',class {
    constructor(){worker=this}
    postMessage(data:unknown){jobs.push(data)}
  });
  const {warmProver, prepareProver, proveTransfer}=await import('./prove');
  const startup=warmProver();
  const waiting=prepareProver();
  expect(jobs.map(j=>j.method)).toEqual(['warm']);
  worker.onmessage({data:{id:jobs[0].id,ok:true,result:true}});
  await Promise.all([startup,waiting]);
  const onMetrics=vi.fn();
  const fixture={amountWei:1n,maskBits:7,expiryBlock:128,skHex:'fixture',recipientPk:'fixture',note:{amountWei:'2',rho:'fixture',leafIndex:0},leaves:[],onMetrics};
  const first=proveTransfer(fixture);
  await expect(proveTransfer(fixture)).rejects.toThrow('already running');
  expect(jobs.map(j=>j.method)).toEqual(['warm','transfer']);
  const metrics={queueMs:3,setupMs:1,computeMs:50};
  worker.onmessage({data:{id:jobs[1].id,ok:true,result:{},metrics}});
  await first;
  expect(onMetrics).toHaveBeenCalledWith({...metrics,backend:'wasm'});
  expect(jobs[1].body).not.toHaveProperty('onMetrics');
  await prepareProver();
  expect(jobs).toHaveLength(2);
});
