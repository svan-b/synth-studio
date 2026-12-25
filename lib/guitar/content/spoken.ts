/**
 * The words of a lesson that are said aloud, each as one recording: see
 * scripts/guitar-voice. The screens say them as they stand here, so a text
 * that is changed needs its recording made again. Until then the voice built
 * into the device says it.
 */

import { getSong } from './catalog';
import type { Lesson, Step } from './types';

/** Every line of a step that may be said. */
export function stepLines(step: Step): string[] {
  const s = step as Step & { title?: string; text?: string; after?: string; items?: string[]; question?: string; explain?: string; why?: string };
  return [s.title, s.text, ...(s.items ?? []), s.after, s.question, s.explain, s.why].filter((x): x is string => Boolean(x));
}

export function lessonLines(lesson: Lesson): string[] {
  return Array.from(new Set(lesson.steps.flatMap(stepLines)));
}

/** A song's title as it is said aloud. That of a song of the learner's own has no recording. */
export function titleSaid(songId: string): string {
  const song = getSong(songId);
  return song.rights === 'own' ? 'a song of your own' : song.title;
}

/** What the voice says for itself when it is turned on. */
export const SAMPLE = 'This is how the app sounds when it reads to you.';
