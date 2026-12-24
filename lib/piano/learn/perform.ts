/**
 * How the app plays a piece when it is there to be listened to.
 *
 * A piece played at one strength from end to end teaches the ear nothing about
 * how it goes. Here the tune stands above the rest, even where both are in one
 * hand, and each phrase rises and settles again. What the learner hears is
 * then something worth copying.
 */

import type { NoteEvent, Score } from '../music/score';
import { clamp } from '../util/emitter';
import type { PieceInfo } from './coach';
import { tuneLine } from './parts';

/** How strongly to play each note of the piece, 0 to 1. Notes are known by their id, so it holds for any stretch of it as well. */
export function performing(score: Score, info: PieceInfo): (n: NoteEvent) => number {
  const tune = new Set(info.tune ? tuneLine(score, info.tune).map((n) => n.id) : []);
  // What is played with the pedal is quiet music.
  const level = info.pedal ? 0.84 : 1;
  const strength = new Map<string, number>();
  for (const n of score.notes) {
    const phrase = info.sections.find(([from, to]) => n.measure >= from && n.measure <= to) ?? [0, info.measures - 1];
    const start = score.measureStarts[phrase[0]] ?? 0;
    const end = score.measureStarts[phrase[1] + 1] ?? score.totalBeats;
    const t = clamp((n.start - start) / Math.max(1, end - start), 0, 1);
    // Up to a point past the middle of the phrase, and down from there.
    const rise = t < 0.6 ? t / 0.6 : (1 - t) / 0.4;
    // With no one tune, as where both hands play the same, every note is as strong as the next.
    const v = tune.size === 0 ? 0.6 + 0.12 * rise : tune.has(n.id) ? 0.62 + 0.18 * rise : 0.4 + 0.08 * rise;
    strength.set(n.id, v * level);
  }
  return (n) => strength.get(n.id) ?? 0.55 * level;
}
