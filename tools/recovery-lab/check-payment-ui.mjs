import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const read = name => readFileSync(new URL('../../src/' + name, import.meta.url), 'utf8').replace(/\r/g, '');
const flow = name => read('walletFigma/flow/' + name);
function part(source, start, end) {
  const i = source.indexOf(start), j = source.indexOf(end, i + start.length);
  assert.ok(i >= 0 && j > i, start);
  return source.slice(i, j);
}
const total = Function(stripTypeScriptTypes(part(flow('useLiveFee.ts'), 'function feeText', 'export function useLiveFee')) + 'return reviewTotal')();
assert.equal(total('0.10','tARX',0.00000105,'tARX'),'0.10000105 tARX');
assert.equal(total('0.000000000000000001','ETH',1e-18,'ETH'),'0.000000000000000002 ETH');
assert.equal(total('10','USDC',0.001,'ETH'),'10 USDC + 0.001 ETH');
const send = flow('SendScreens.tsx');
const shown = Function('amount','live','readyAmount',part(send,'const shownAmount =','\n')+' return shownAmount');
assert.equal(shown('0.00000001',{app:true},true),'0.00000001');
const max = Function(stripTypeScriptTypes(part(send,'function rawNum','function showAmount'))+'return rawNum')();
assert.equal(max(0.12345699,6),'0.123456');
const swap = read('chainWallet/swap/SwapLive.tsx'), tokens = read('chainWallet/swap/tokens.ts');
const matches = Function(stripTypeScriptTypes(part(tokens,'function sameWalletAddress','function trimAmount') +
  part(tokens,'function toBaseUnits','export function fromBaseUnits') + part(swap,'function matchesSwap','function tokenBalance'))+'return matchesSwap')();
const pay = {id:'sol',decimals:9}, receive = {id:'eth'};
const quote = {fromId:'sol',toId:'eth',action:{fromAmount:'10000000000',fromAddress:'sender',toAddress:'recipient'},signable:true};
const review = Function('payBal','expired','amount','quote','matchesSwap','payTok','recvTok','toAddr',
  "const ready=true,numeric=Number(amount),fromAddr='sender',lifiOut=1,quoting=false;"+
  part(swap,'const over =','\n') + part(swap,'const canReview =','\n')+'return canReview');
for (const [balance,expired,amount,to,expected] of [[0,false,'10','recipient',false],[11,true,'10','recipient',false],[11,false,'9','recipient',false],[11,false,'10','other',false],[11,false,'10','recipient',true]]) {
  assert.equal(review(balance,expired,amount,quote,matches,pay,receive,to),expected);
}
const qr = Function('chainQr','showingKey','shieldQr',"const address='new',shieldedKey='shield',live={app:true};" +
  part(flow('ReceiveScreens.tsx'),'const displayQr =','const pull =')+'return displayQr');
assert.equal(qr({address:'old',url:'stale'},false),'');
assert.equal(qr({address:'new',url:'valid'},false),'valid');
assert.equal(qr({address:'new',url:'public'},true,null),'');
console.log('PASS send precision, fee totals, swap eligibility and QR selection');
