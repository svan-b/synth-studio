/**
 * The sound check: two keys the learner is shown, middle C and the G above
 * it, from which the app learns how their piano is tuned. A piano that has
 * slipped by a whole key sounds like its neighbour to a microphone, and only a
 * key that is known beforehand can tell the two apart.
 */

export const CHECK_KEYS = [60, 67];

/** The furthest a piano is taken to be from concert pitch, in cents. Beyond it another key was struck. */
const MOST_OFF = 250;
/** How far the two keys may differ. An old piano is seldom even. */
const EVEN_WITHIN = 40;

/**
 * How far the piano is from concert pitch, in cents, when `asked` was the key
 * to play and these were heard, each a key and the tuning it was heard with.
 * Null when it was another key. The ear can take the first overtone of a
 * string for the string, so an octave counts as the same key.
 */
export function offsetOf(asked: number, heard: ReadonlyArray<{ midi: number; cents: number }>): number | null {
  const offsets = heard.map(({ midi, cents }) => {
    const off = (midi - asked) * 100 + cents;
    return off - 1200 * Math.round(off / 1200);
  });
  const nearest = offsets.reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a), Infinity);
  return Math.abs(nearest) <= MOST_OFF ? nearest : null;
}

/** The tuning the two keys agree on, or null when they do not. */
export function agreed(offsets: readonly number[]): number | null {
  if (offsets.length === 0 || Math.max(...offsets) - Math.min(...offsets) > EVEN_WITHIN) return null;
  return Math.round(offsets.reduce((a, b) => a + b, 0) / offsets.length);
}

/** How a piano is tuned, in words. A hundred cents are one key. */
export function tuningWords(cents: number): string {
  const off = Math.abs(cents);
  if (off < 8) return 'Your piano is at concert pitch.';
  const far = off < 20 ? 'a little' : off < 38 ? 'about a quarter of a key' : off < 65 ? 'about half a key' : off < 85 ? 'most of a key' : off < 150 ? 'about one key' : 'about two keys';
  return `Your piano is ${far} ${cents < 0 ? 'below' : 'above'} concert pitch, and the app plays in tune with it.`;
}
