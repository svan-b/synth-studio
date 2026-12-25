/**
 * How much of a piece the learner takes, while the app plays the rest.
 *
 * Any piece can be entered at a size that fits: one low key a measure, the
 * tune by itself, one hand, and in the end everything. The parts are
 * found in the music itself, so opened music has them as the app's own does.
 */

import { strikes } from '../audio/transport';
import { levelOf } from '../import/level';
import type { NoteEvent, Score } from '../music/score';
import type { Hand } from '../music/theory';

export type PartId = 'bass' | 'tune' | 'R' | 'L' | 'all';
export const PART_IDS: PartId[] = ['bass', 'tune', 'R', 'L', 'all'];

export interface Part {
  id: PartId;
  hands: Hand[];
  /** The notes to play, by id. */
  notes: Set<string>;
  /** How hard it is, on the scale of the course's stages. */
  level: number;
  /** The widest that one hand has to open to strike keys together, in half steps. 0 where it is one key at a time. */
  span: number;
  /** How many whole measures go by before its first note. */
  rests: number;
}

const EPS = 1e-3;

/** The keys struck at one moment by one hand, moment by moment. */
function moments(notes: NoteEvent[], hand: Hand): NoteEvent[][] {
  const out: NoteEvent[][] = [];
  for (const n of strikes(notes.filter((x) => x.hand === hand))) {
    const last = out[out.length - 1];
    if (last && Math.abs(last[0].start - n.start) < EPS) last.push(n);
    else out.push([n]);
  }
  return out;
}

const highest = (notes: NoteEvent[]) => notes.reduce((a, n) => (n.midi > a.midi ? n : a), notes[0]);
const lowest = (notes: NoteEvent[]) => notes.reduce((a, n) => (n.midi < a.midi ? n : a), notes[0]);

/**
 * The tune by itself: the top line of the hand that has it, every note in its
 * own time and with its own finger, so that nothing has to be learned again
 * once the rest of the hand is added under it. Where the hand is written in
 * two lines, the tune is the upper one.
 */
export function tuneLine(score: Score, hand: Hand): NoteEvent[] {
  const own = score.notes.filter((n) => n.hand === hand);
  const notes = own.some((n) => n.voice === 2) ? own.filter((n) => n.voice === 1) : own;
  const top = moments(notes, hand).map(highest);
  // Under a longer note that is still sounding above it, a note is accompaniment.
  return top.filter((n, i) => !top.slice(Math.max(0, i - 24), i).some((x) => x.midi > n.midi && x.start + x.dur > n.start + EPS));
}

/** One low key for each measure, or for each half of a long one. */
function bassOf(score: Score): NoteEvent[] {
  const all = moments(score.notes, 'L');
  const out: NoteEvent[] = [];
  score.measureStarts.forEach((from, m) => {
    const length = (score.measureStarts[m + 1] ?? score.totalBeats) - from;
    const halves = length >= 4 - EPS ? 2 : 1;
    for (let h = 0; h < halves; h++) {
      const a = from + (length / halves) * h;
      const here = all.filter((x) => x[0].start >= a - EPS && x[0].start < a + length / halves - EPS);
      if (here.length === 0) continue;
      // The second half has a bass of its own only where one is struck as it begins.
      if (h > 0 && here[0][0].start > a + EPS) continue;
      out.push(lowest(here[0]));
    }
  });
  return out;
}

const cache = new WeakMap<Score, Map<string, Part[]>>();

/** The parts a piece can be entered by, the smallest first. `tune` is the hand that has the tune, where one has. */
export function partsOf(score: Score, tune: Hand | null): Part[] {
  const known = cache.get(score)?.get(tune ?? '');
  if (known) return known;
  const all = strikes(score.notes);
  const part = (id: PartId, notes: NoteEvent[]): Part => ({
    id,
    hands: (['R', 'L'] as Hand[]).filter((h) => notes.some((n) => n.hand === h)),
    notes: new Set(notes.map((n) => n.id)),
    level: levelOf(score, notes),
    span: Math.max(0, ...(['R', 'L'] as Hand[]).flatMap((h) => moments(notes, h).map((at) => highest(at).midi - lowest(at).midi))),
    rests: notes.length === 0 ? 0 : Math.min(...notes.map((n) => n.measure)),
  });
  const out: Part[] = [];
  const two = score.hands.length === 2;
  if (two) out.push(part('bass', bassOf(score)));
  const hand = tune ?? score.hands[0];
  const line = tuneLine(score, hand);
  // A hand that has only the tune in it, note for note, is that hand and not a smaller part.
  const whole = all.filter((n) => n.hand === hand).length;
  if (line.length >= 4 && line.length < whole * 0.92) out.push(part('tune', line));
  if (two) for (const h of ['R', 'L'] as Hand[]) out.push(part(h, all.filter((n) => n.hand === h)));
  out.push(part('all', all));
  const parts = out.filter((p) => p.notes.size > 0);
  const byTune = cache.get(score) ?? new Map<string, Part[]>();
  byTune.set(tune ?? '', parts);
  cache.set(score, byTune);
  return parts;
}

/** How far the course has opened one hand by then, in half steps: to two keys at the end of stage three, to chords in stage four, and after that to the octave. */
const opened = (stage: number) => (stage >= 5 ? Infinity : stage >= 4 ? 9 : 0);

/**
 * The most of the piece that a learner in this stage can take in their stride,
 * or the least there is. One that would leave them sitting through the opening
 * is theirs to choose, and is not given to them.
 */
export function partFor(parts: Part[], stage: number): Part {
  const fits = parts.filter((p) => p.level <= stage + 0.6 && p.span <= opened(stage) && p.rests < 2);
  const from = fits.length > 0 ? fits : [parts.reduce((a, p) => (p.level < a.level ? p : a), parts[0])];
  return from.reduce((a, p) => (p.level > a.level ? p : a), from[0]);
}
