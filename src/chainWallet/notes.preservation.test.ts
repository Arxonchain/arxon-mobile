import { describe, expect, it } from 'vitest';
import { mergeNotes, type StoredNote } from './notes';

const note = (cm: StoredNote['cm'], spent = false): StoredNote => ({
  cm, spent, pk: '0xab', cv: '0xcd', rho: '0x01', leafIndex: 1, amountWei: '1000000000000000000',
});

describe('vault journal preservation', () => {
  it('keeps two deposits across a stale refresh', () => {
    const old = [note('0x01')];
    const live = mergeNotes(old, [note('0x02'), note('0x03')]);
    expect(mergeNotes(live, old)).toEqual(live);
  });
  it('never revives a spent commitment', () => {
    expect(mergeNotes([note('0xab', true)], [note('0xAB')])[0].spent).toBe(true);
  });
  it('does not overwrite conflicting amounts', () => {
    expect(() => mergeNotes([note('0x01')], [{ ...note('0x01'), amountWei: '2' }])).toThrow();
  });
});
