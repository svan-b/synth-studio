/**
 * Lessons per instrument, so progress across all of them shows without loading every
 * instrument's code. `npm run validate` fails when a number is out of date.
 */
export const LESSON_COUNTS: Record<string, number> = {
  dfam: 21, mother32: 19, subharmonicon: 20, sub37: 20, 'analog-four': 22, 'analog-rytm': 22, xone96: 18,
};
