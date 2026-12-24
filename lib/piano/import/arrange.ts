/**
 * Makes an opened sheet ready to be learned. The hands are chosen, fingering
 * is worked out where the file has none, and it is said how hard the piece is
 * and which lessons it leans on.
 */

import { parseScore, type NoteEvent, type Score, type ScoreSource } from '../music/score';
import type { Hand } from '../music/theory';
import { fingerHand, worthShowing, type FingerNote } from './finger';
import { levelOf, needsOf } from './level';
import { compose, fingerKey, type Choice, type Fingers, type Sheet } from './sheet';

export interface Arranged {
  source: ScoreSource;
  score: Score;
  /** What is simpler here than in the file, in plain sentences. */
  changes: string[];
  /** How hard it is, on the scale of the course's stages. */
  level: number;
  needs: string[];
}

/** A tempo for music that does not say. A walking pace, at which most things can be tried. */
const WALKING = 84;
/** A file with at least this share of its notes fingered was fingered by somebody, and theirs is the fingering to show. */
const FINGERED = 0.04;

export function arrange(sheet: Sheet, choice: Choice): Arranged {
  const plain = compose(sheet, choice);
  const tempo = plain.source.tempo ?? WALKING;
  const bare = parseScore({ ...plain.source, tempo });
  const { source, changes } = compose(sheet, choice, fingersFor(bare));
  const full = { ...source, tempo };
  const score = parseScore(full);
  return { source: full, score, changes, level: levelOf(score), needs: needsOf(score) };
}

/** The fingers to print, hand by hand. */
function fingersFor(score: Score): Fingers {
  const out: Fingers = new Map();
  const put = (n: NoteEvent, finger: number) => out.set(fingerKey(n.hand, n.measure, n.start - score.measureStarts[n.measure], n.midi), finger);
  for (const hand of ['R', 'L'] as Hand[]) {
    const struck = score.notes.filter((n) => n.hand === hand && !n.tied);
    const own = struck.filter((n) => n.finger !== undefined);
    if (own.length > 0 && own.length >= struck.length * FINGERED) {
      own.forEach((n) => put(n, n.finger as number));
      continue;
    }
    const notes: FingerNote[] = struck.map(({ id, midi, start, dur, finger }) => ({ id, midi, start, dur, finger }));
    const fingers = fingerHand(notes, hand, 60 / score.tempo);
    const show = worthShowing(notes, fingers, hand);
    for (const n of struck) if (show.has(n.id) || n.finger !== undefined) put(n, fingers.get(n.id) as number);
  }
  return out;
}
