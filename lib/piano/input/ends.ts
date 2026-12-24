/**
 * What the two end keys say about a keyboard. Pianos of every maker end on
 * white keys, and those of a common size all begin on the same one. A piano
 * that says otherwise has its Transpose on, and sends other notes than its
 * keys show.
 */

import { isBlackKey } from '../music/theory';

/** The lowest key of a keyboard, by how far it reaches in half steps: 76 keys begin on an E, 61 and 49 on a C. */
const BEGINS: Record<number, number> = { 75: 4, 60: 0, 48: 0 };

/** No keyboard ends on a black key. */
export function noEnd(key: number): boolean {
  return isBlackKey(key);
}

/** Whether these cannot be the two ends of a piano whose keys send the notes they show. */
export function transposed(low: number, high: number): boolean {
  if (noEnd(low) || noEnd(high)) return true;
  if (high - low === 87) return low !== 21;
  const begins = BEGINS[high - low];
  return begins !== undefined && low % 12 !== begins;
}

/** What to say to the owner of a small keyboard, or nothing where the whole course fits on it. */
export function sizeWords(low: number, high: number): string | null {
  const keys = high - low + 1;
  if (keys >= 61) return null;
  if (keys >= 49) return `Nearly all of the music fits on ${keys} keys. The few notes beyond them are moved to where you have a key.`;
  return `The first lessons fit on ${keys} keys. Notes beyond them are moved to where you have a key. For the whole course, look for a keyboard with 61 keys or more.`;
}
