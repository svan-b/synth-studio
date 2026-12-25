/**
 * Cuts a piece into phrases, each one short enough to learn at a sitting.
 *
 * Our own pieces were cut by hand. Music a learner opens has to be cut here,
 * and it should fall where the tune takes a breath: after a long note, at a
 * rest, where the key or the meter changes, or where a tune heard before comes
 * round again. A phrase of about four measures is best, or eight where the
 * measures are short, and a breath in the right place counts for more than an
 * even number.
 */

import type { NoteEvent, Score } from '../music/score';
import type { Hand } from '../music/theory';


/** Phrases of a piece as measure ranges, counted from zero, both ends included. */
export function phrasesOf(score: Score, tune: Hand | null = score.hands.length === 2 ? 'R' : score.hands[0]): Array<[number, number]> {
  const count = score.measureCount;
  // A pickup belongs to the phrase it leads into.
  const first = score.pickup > 0 ? 1 : 0;
  const full = count - first;
  if (full <= 1) return [[0, count - 1]];
  const line = tuneOf(score, tune);
  const gaps = line.slice(1).map((n, i) => n.start - line[i].start).sort((a, b) => a - b);
  const usual = gaps[Math.floor(gaps.length / 2)] || 1;
  // Short measures go by eight, unless they are full of notes and four are enough to learn at once.
  const short = score.totalBeats / count <= 2.25 && line.length / count < 4.5;
  const ideal = short ? 8 : 4;

  /** How well the music can be cut before this measure. Higher is better. */
  const breath = (m: number): number => {
    const at = score.measureStarts[m];
    let good = 0;
    let before: NoteEvent | null = null;
    let after: NoteEvent | null = null;
    for (const n of line) {
      if (n.start < at - 1e-6) before = n;
      else {
        after = n;
        break;
      }
    }
    if (!before || !after) good += 1;
    else {
      // The longer the tune waits here against its usual step, the plainer the breath.
      good += Math.max(-0.4, Math.min(1.4, Math.log2((after.start - before.start) / usual) * 0.7));
      // A note held over into the next measure is cut in two.
      if (before.start + before.dur > at + 1e-6) good -= 1.2;
      // A new phrase usually begins with the measure, and not somewhere in it.
      if (after.start > at + 1e-6) good -= 0.2;
    }
    const was = score.signs[m - 1];
    const now = score.signs[m];
    if (was.key !== now.key || was.time.join() !== now.time.join()) good += 1;
    // A tune that comes round again begins a phrase.
    if (twin(score, line, m)) good += 0.6;
    if ((m - first) % ideal === 0) good += 0.5;
    return good;
  };

  const away = (length: number) => {
    const d = Math.log2(length / ideal);
    return d * d * 2.2;
  };
  // The cheapest way through, one phrase at a time.
  const longest = ideal * 2;
  const best: Array<{ cost: number; from: number }> = [{ cost: 0, from: 0 }];
  for (let end = 1; end <= full; end++) {
    let pick = { cost: Infinity, from: 0 };
    for (let from = Math.max(0, end - longest); from < end; from++) {
      const cost = best[from].cost + away(end - from) + 0.6 - (from > 0 ? breath(first + from) : 0);
      if (cost < pick.cost - 1e-9) pick = { cost, from };
    }
    best.push(pick);
  }
  const out: Array<[number, number]> = [];
  for (let end = full; end > 0; end = best[end].from) out.unshift([first + best[end].from, first + end - 1]);
  out[0][0] = 0;
  return out;
}

/** The top line of the hand with the tune, or of both hands where neither has it. */
function tuneOf(score: Score, tune: Hand | null): NoteEvent[] {
  const by = new Map<number, NoteEvent>();
  for (const n of score.notes) {
    if (n.tied || (tune && n.hand !== tune)) continue;
    const key = Math.round(n.start * 960);
    const had = by.get(key);
    if (!had || n.midi > had.midi) by.set(key, n);
  }
  return Array.from(by.values()).sort((a, b) => a.start - b.start);
}

/** Does the tune of this measure and the next begin like an earlier pair of measures? */
function twin(score: Score, line: NoteEvent[], m: number): boolean {
  const say = (from: number) => {
    const start = score.measureStarts[from];
    const end = score.measureStarts[from + 2] ?? score.totalBeats;
    const notes = line.filter((n) => n.start >= start - 1e-6 && n.start < end - 1e-6);
    return notes.length < 3 ? null : notes.map((n) => `${Math.round((n.start - start) * 96)}:${n.midi}`).join();
  };
  const mine = say(m);
  if (!mine) return false;
  for (let i = 0; i + 2 <= m; i++) if (say(i) === mine) return true;
  return false;
}
