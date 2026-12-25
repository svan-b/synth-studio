/**
 * How the learner holds each chord now.
 *
 * What stops most people in their first weeks is the hand: a full chord asks
 * three fingers to land together on strings that hurt. So every chord starts
 * small. One finger or two on the thin strings is already the chord, and it
 * is enough to play whole songs with a band. The finger that makes the small
 * chord is one the full chord keeps, in the same place, so nothing has to be
 * unlearned: the rest of the hand comes to join it when its lesson does.
 *
 * The learner's own choice for a chord comes before all of this.
 */

import { getLesson, lessonForChord } from '../content/catalog';
import { EASY, setHeld } from '../music/chords';
import type { LessonProgress } from './store';

export type ShapeChoice = 'small' | 'full';
/** `grow`: small until its lesson, and then whole. The other two hold every chord one way. */
export type ShapeWay = 'grow' | ShapeChoice;

export interface ShapesAt {
  lessons: Record<string, LessonProgress>;
  /** What the learner chose for a chord. */
  shapes: Record<string, ShapeChoice>;
  way: ShapeWay;
  /** The lesson open now, which shows each chord the way it teaches it. */
  teaching?: string | null;
}

/** With this lesson behind them, a chord the course never teaches is no longer shown small unless they ask. */
const GROWN = 'four-chords';

/** The lessons written for the small chords. */
const SMALL_LESSONS = ['one-finger', 'fourth-chord'];

/** The way a learner starts: someone new with small chords, someone who has played before with whole ones. */
export function shapeWay(experience: string, chosen: ShapeWay | undefined): ShapeWay {
  return chosen ?? (experience === 'new' ? 'grow' : 'full');
}

/** Does this lesson hold the chord small, whatever the learner chose? The lessons on small chords hold every one of them so, since their words say one finger. */
export function taughtSmall(lessonId: string, chord: string): boolean {
  if (getLesson(lessonId).small?.includes(chord)) return true;
  return SMALL_LESSONS.includes(lessonId) && SMALL_CHORDS.includes(chord);
}

/** How a chord is held now. */
export function shapeNow(chord: string, at: ShapesAt): ShapeChoice {
  const lesson = at.teaching ? getLesson(at.teaching) : null;
  if (lesson && taughtSmall(lesson.id, chord)) return 'small';
  const chosen = at.shapes[chord];
  if (chosen) return chosen;
  if (lesson?.chords?.includes(chord)) return 'full';
  if (at.way !== 'grow') return at.way;
  const whole = lessonForChord(chord);
  return at.lessons[whole?.id ?? GROWN]?.done === true ? 'full' : 'small';
}

/** The chords that have a small shape, in the order the course meets them. */
export const SMALL_CHORDS: string[] = Array.from(new Set(EASY.map((s) => s.chord)));

let before = '';

/** Tell everything that draws, plays or listens for a chord how it is held now. Nothing is worked out again unless something changed. */
export function holdShapes(at: ShapesAt): void {
  const small = SMALL_CHORDS.filter((c) => shapeNow(c, at) === 'small');
  const now = small.join(' ');
  if (now === before) return;
  before = now;
  const set = new Set(small);
  setHeld(set.size > 0 ? (chord) => (set.has(chord) ? 'easy' : undefined) : null);
}

/**
 * The shapes of a learner who began before there were small ones. A chord
 * they have already played, ahead of its lesson, was played whole, and stays so.
 */
export function shapesBefore(cards: Record<string, unknown>, hands: Record<string, unknown>, lessons: Record<string, LessonProgress>): Record<string, ShapeChoice> {
  const out: Record<string, ShapeChoice> = {};
  const met = new Set<string>();
  for (const id of Object.keys(cards)) if (id.startsWith('chord:')) met.add(id.slice(6));
  for (const key of Object.keys(hands)) for (const c of key.split('|')) met.add(c);
  for (const c of SMALL_CHORDS) if (met.has(c) && lessons[lessonForChord(c)?.id ?? GROWN]?.done !== true) out[c] = 'full';
  return out;
}

/**
 * Lessons as they stand for a learner who began before the ones on small
 * chords were written. Someone who already has G and C whole has no need of them.
 */
export function lessonsBefore(lessons: Record<string, LessonProgress>): Record<string, LessonProgress> {
  if (lessons['c-chord']?.done !== true) return lessons;
  const out = { ...lessons };
  for (const id of SMALL_LESSONS) if (!out[id]) out[id] = { done: true, skipped: true, step: 0 };
  return out;
}
