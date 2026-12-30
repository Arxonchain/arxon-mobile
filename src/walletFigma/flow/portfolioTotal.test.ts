import { expect, it } from 'vitest';
import { portfolioTotal } from './portfolioTotal';
it('sums the public and vault snapshot once, then rounds', () => {
  expect(portfolioTotal('2.7483', '2.1')).toBe('4.8483');
  expect(portfolioTotal('0.00004', '0.00004')).toBe('0.0001');
  expect(portfolioTotal('0', '0')).toBe('0');
  expect(portfolioTotal('9', undefined)).toBeNull();
  expect(portfolioTotal('0', 'NaN')).toBeNull();
});
