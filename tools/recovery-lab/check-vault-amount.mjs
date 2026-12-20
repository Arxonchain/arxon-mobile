import assert from 'node:assert/strict';
import { largestSpend, vaultAmount, press, exceedsNote } from '../../src/walletFigma/flow/vaultAmount.ts';

const note = (units, spent = false) => ({amountWei: String(BigInt(units) * 1000000000n), spent});
for (const [units, expected, receipt] of [
  [200000000,'0.2','0.20'], [100000000,'0.1','0.10'], [400000,'0.0004','0.0004'],
  [199600000,'0.1996','0.1996'], [99600000,'0.0996','0.0996'], [1,'0.000000001','0.000000001'],
  [10000000000,'10','10.00'], [18446744073709551615n,'18446744073.709551615','18446744073.709551615']
]) {
  const max = largestSpend([note(units)]);
  assert.equal(max, expected);
  const typed = Array.from(max).reduce(press,'');
  assert.equal(typed,expected);
  assert.equal(vaultAmount(typed),receipt);
  assert.equal(exceedsNote(typed,max),false);
}
assert.equal(largestSpend([note(300000000,true),note(200000000),note(100000000)]),'0.2');
assert.equal(largestSpend([]),'0');
assert.equal(exceedsNote('0.000400001','0.0004'),true);
assert.equal(press('0.123456789','1'),'0.123456789');
console.log('PASS exact vault Max, partial withdrawals, residuals, precision, spent and split notes');
