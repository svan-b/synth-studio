/**
 * Where in the course somebody who has played before begins.
 *
 * They say which chords they can play. A lesson that only teaches those is
 * kept as known, and the rest of the course stands as it is, so what is
 * offered first is the first thing that is new to them. For someone with all
 * the chords that is how to keep the strumming hand moving, which is what
 * most people who learned chords from a book were never shown.
 */

import { getLesson, lessonOrder } from '../content/catalog';

/** The chords that are asked about: the first of each lesson that teaches any, in the order the course meets them. */
export const ASKED: string[] = ['Em', 'E', 'A', 'D', 'Am', 'G', 'C', 'G7', 'F'];

/** The lessons that hold nothing new for someone who can play these chords. */
export function lessonsKnown(chords: string[]): string[] {
  if (chords.length === 0) return [];
  const known = new Set(chords);
  return lessonOrder().filter((id) => {
    const l = getLesson(id);
    // Holding the guitar, tuning it and a first chord are behind anyone who can play one.
    if (id === 'meet-guitar') return true;
    if (l.small) return l.small.every((c) => known.has(c));
    // A lesson is named for its first chord. What comes with it, such as E7 with E, is one finger away.
    return l.chords !== undefined && l.chords.length > 0 && known.has(l.chords[0]);
  });
}
