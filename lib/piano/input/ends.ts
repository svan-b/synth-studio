/**
 * What the two end keys say about a keyboard. Pianos of every maker end on
 * white keys, and those of a common size all begin on the same one. A piano
 * that says otherwise has its Transpose on, and sends other notes than its
 * keys show.
 */

import type { Settings } from '../learn/store';
import { isBlackKey } from '../music/theory';
import { FULL_PIANO } from './hub';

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

/** The sizes to choose from where the app can only hear the piano, each with its two ends. */
const ENDS: Record<number, { low: number; high: number }> = { 88: FULL_PIANO, 76: { low: 28, high: 103 }, 61: { low: 36, high: 96 }, 49: { low: 36, high: 84 } };
export const SIZES = [88, 76, 61, 49];

export function endsOfSize(keys = 88): { low: number; high: number } {
  return ENDS[keys] ?? FULL_PIANO;
}

/**
 * The two ends of the piano the learner plays. On a connected one they were
 * pressed. One that is heard through the microphone is another piano, and a
 * full one unless the learner has said how many keys it has.
 */
export function endsOf(settings: Pick<Settings, 'byEar' | 'heardKeys' | 'lowKey' | 'highKey'>): { low: number; high: number } {
  if (settings.byEar) return endsOfSize(settings.heardKeys);
  return { low: settings.lowKey ?? FULL_PIANO.low, high: settings.highKey ?? FULL_PIANO.high };
}

/** What to say to the owner of a small keyboard, or nothing where the whole course fits on it. */
export function sizeWords(low: number, high: number): string | null {
  const keys = high - low + 1;
  if (keys >= 61) return null;
  if (keys >= 49) return `Nearly all of the music fits on ${keys} keys. The few notes beyond them are moved to where you have a key.`;
  return `The first lessons fit on ${keys} keys. Notes beyond them are moved to where you have a key. For the whole course, look for a keyboard with 61 keys or more.`;
}
