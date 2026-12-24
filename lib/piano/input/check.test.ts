import { describe, expect, it } from 'vitest';
import { agreed, offsetOf, tuningWords } from './check';

describe('the sound check', () => {
  it('reads how far a piano is from concert pitch, to either side and past a whole key', () => {
    expect(offsetOf(60, [{ midi: 60, cents: -14 }])).toBe(-14);
    // Eighty cents flat is heard as the key below, a little sharp.
    expect(offsetOf(60, [{ midi: 59, cents: 20 }])).toBe(-80);
    expect(offsetOf(67, [{ midi: 66, cents: -20 }])).toBe(-120);
    expect(offsetOf(67, [{ midi: 68, cents: -45 }])).toBe(55);
  });

  it('takes an overtone for the string it belongs to', () => {
    expect(offsetOf(60, [{ midi: 72, cents: 7 }])).toBe(7);
    expect(offsetOf(60, [{ midi: 72, cents: 7 }, { midi: 79, cents: 7 }])).toBe(7);
    expect(offsetOf(60, [{ midi: 71, cents: 29 }, { midi: 78, cents: 29 }, { midi: 59, cents: 29 }])).toBe(-71);
  });

  it('says when it was another key', () => {
    expect(offsetOf(60, [{ midi: 67, cents: 0 }])).toBeNull();
    expect(offsetOf(60, [{ midi: 64, cents: -10 }])).toBeNull();
    expect(offsetOf(60, [])).toBeNull();
  });

  it('goes by the two keys only when they agree', () => {
    expect(agreed([-14, -10])).toBe(-12);
    expect(agreed([-80, -95])).toBe(-87);
    // Middle C, and then the key next to the G.
    expect(agreed([0, 100])).toBeNull();
    expect(agreed([])).toBeNull();
  });

  it('puts it in words', () => {
    expect(tuningWords(-3)).toBe('Your piano is at concert pitch.');
    expect(tuningWords(-14)).toContain('a little below concert pitch');
    expect(tuningWords(-104)).toContain('about one key below');
    expect(tuningWords(30)).toContain('above');
  });
});
