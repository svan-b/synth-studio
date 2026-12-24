import { describe, expect, it } from 'vitest';
import { SIZES, endsOf, endsOfSize, noEnd, sizeWords, transposed } from './ends';

describe('the two ends of a keyboard', () => {
  it('knows the sizes that pianos and keyboards come in', () => {
    // 88, 76, 73 from E and from C, 61, 49, 44, 37 and 25 keys, and 61 moved by an octave.
    for (const [low, high] of [[21, 108], [28, 103], [28, 100], [24, 96], [36, 96], [36, 84], [41, 84], [48, 84], [48, 72], [24, 84]]) {
      expect(transposed(low, high), `${low} to ${high}`).toBe(false);
    }
  });

  it('notices a piano that is transposed, by any amount', () => {
    for (const by of [-12, -7, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 7]) {
      expect(transposed(21 + by, 108 + by), `88 keys, ${by}`).toBe(true);
      if (Math.abs(by) < 12) {
        expect(transposed(28 + by, 103 + by), `76 keys, ${by}`).toBe(true);
        expect(transposed(36 + by, 96 + by), `61 keys, ${by}`).toBe(true);
        expect(transposed(36 + by, 84 + by), `49 keys, ${by}`).toBe(true);
      }
    }
    // Often the first key says so already.
    expect(noEnd(108 - 2)).toBe(true);
    expect(noEnd(96 + 1)).toBe(true);
    expect(noEnd(96)).toBe(false);
  });

  it('keeps the piano that is heard apart from the one that is connected', () => {
    const small = { lowKey: 36, highKey: 84 };
    expect(endsOf(small)).toEqual({ low: 36, high: 84 });
    expect(endsOf({ ...small, byEar: true })).toEqual({ low: 21, high: 108 });
    expect(endsOf({ ...small, byEar: true, heardKeys: 61 })).toEqual({ low: 36, high: 96 });
    expect(endsOf({ heardKeys: 61 })).toEqual({ low: 21, high: 108 });
    // A number from an old or a damaged file leaves nobody without keys.
    expect(endsOf({ byEar: true, heardKeys: 7 })).toEqual({ low: 21, high: 108 });
    for (const keys of SIZES) expect(endsOfSize(keys).high - endsOfSize(keys).low + 1).toBe(keys);
  });

  it('says what a small keyboard can carry', () => {
    expect(sizeWords(21, 108)).toBeNull();
    expect(sizeWords(36, 96)).toBeNull();
    expect(sizeWords(36, 84)).toContain('Nearly all of the music fits on 49 keys');
    expect(sizeWords(48, 84)).toContain('61 keys or more');
  });
});
