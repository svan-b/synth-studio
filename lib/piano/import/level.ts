/**
 * How hard music is to play, and which lessons it leans on.
 *
 * The level is on the scale of the course, whose stages run from 1 to 6, and
 * goes on past it for music the course does not reach. It is worked out from
 * what the hands have to do: how fast the notes come, how much the hand moves,
 * how full the chords are, how far the two hands go their own ways, and how
 * much there is to read. The weights are fitted to the app's own pieces, whose
 * stages were set by hand.
 *
 * It can be asked of any part of a piece, one hand or a single line, so that
 * the learner can be offered the part that suits them.
 */

import type { NoteEvent, Score } from '../music/score';
import { KEYS, signatureAccidentals, type Hand } from '../music/theory';
import { strikes } from '../audio/transport';

/** What there is to do in a set of notes. Each is about 0 for a first tune and about 1 for the end of the course. */
export interface Demands {
  /** How often the hands act, in a busy stretch, for each second. */
  pace: number;
  /** How far a hand travels between one thing and the next. */
  travel: number;
  /** Keys pressed at once by one hand, past the first. */
  fullness: number;
  /** How often the two hands do different things. */
  apart: number;
  /** Sharps and flats, in the key and beside it. */
  black: number;
  /** Rhythm that is not on the beat or half way between: sixteenths, triplets, ties across the beat. */
  rhythm: number;
  /** How many keys there are to find. */
  keys: number;
}

/** How much each demand adds, in stages. Fitted to the stages of the app's own pieces, which come out within about half a stage. */
const WEIGHTS: Record<keyof Demands, number> = { pace: 2, travel: 1.2, fullness: 1.4, apart: 1.6, black: 1, rhythm: 1.3, keys: 0.6 };
const BASE = 0.75;

const mean = (xs: number[]) => (xs.length === 0 ? 0 : xs.reduce((a, x) => a + x, 0) / xs.length);
/** The value that so great a share of the values do not pass. */
const quantile = (xs: number[], q: number) => (xs.length === 0 ? 0 : xs.slice().sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(q * xs.length))]);
const upTo = (x: number, full: number) => Math.min(1.6, x / full);

export function demandsOf(score: Score, notes: NoteEvent[], bpm = score.tempo): Demands {
  const struck = strikes(notes);
  const second = 60 / bpm;
  const moments = new Map<number, NoteEvent[]>();
  for (const n of struck) {
    const at = Math.round(n.start * 96);
    moments.set(at, [...(moments.get(at) ?? []), n]);
  }
  const times = Array.from(moments.keys()).sort((a, b) => a - b);
  // How many moments fall in each measure and a bit, so that one quick run counts and a single quick note hardly does.
  const span = Math.max(2 / second, 2);
  const rates = times.map((t) => times.filter((u) => u >= t && u < t + span * 96).length / (span * second));

  const travel: number[] = [];
  const sizes: number[] = [];
  for (const hand of ['R', 'L'] as Hand[]) {
    const mine = times.map((t) => ({ t, keys: (moments.get(t) ?? []).filter((n) => n.hand === hand).map((n) => n.midi) })).filter((x) => x.keys.length > 0);
    mine.forEach((x, i) => {
      sizes.push(x.keys.length);
      if (i === 0) return;
      const last = mine[i - 1].keys;
      const move = Math.min(Math.abs(Math.max(...x.keys) - Math.max(...last)), Math.abs(Math.min(...x.keys) - Math.min(...last)));
      // Moves of a third or less stay under the hand. With time to spare a leap is easy.
      const seconds = ((x.t - mine[i - 1].t) / 96) * second;
      travel.push(Math.max(0, move - 4) / Math.max(0.35, Math.min(2, seconds)));
    });
  }

  const both = times.filter((t) => new Set((moments.get(t) ?? []).map((n) => n.hand)).size === 2).length;
  const hands = new Set(struck.map((n) => n.hand)).size;
  const alone = times.length - both;
  // Hands that always strike together are one gesture, and hands that take turns are nearly as easy. In between is the hard part.
  const apart = hands < 2 ? 0 : 0.35 + Math.min(1, (2 * Math.min(both, alone)) / Math.max(1, times.length)) * 0.85;

  const signatures = score.signs.map((s) => Math.abs(KEYS[s.key]?.signature ?? 0));
  const accidentals = struck.filter((n) => n.pitch.acc !== signatureAccidentals(score.signs[n.measure].key)[n.pitch.letter]).length;
  const odd = struck.filter((n) => {
    const into = n.start - score.measureStarts[n.measure];
    const compound = score.signs[n.measure].time[1] === 8;
    const off = Math.abs(into * 2 - Math.round(into * 2)) > 0.02;
    return off && !(compound && Math.abs(into * 2 - Math.round(into * 2)) < 0.02);
  }).length;

  return {
    pace: upTo(quantile(rates, 0.85), 6),
    travel: upTo(mean(travel), 6),
    fullness: upTo(mean(sizes) - 1, 1.2),
    apart,
    black: upTo(mean(signatures) / 7 + (accidentals / Math.max(1, struck.length)) * 1.6, 0.7),
    rhythm: upTo(odd / Math.max(1, struck.length), 0.5),
    keys: upTo(new Set(struck.map((n) => n.midi)).size, 34),
  };
}

/** How hard these notes are, on the scale of the course's stages, which end at 6. Harder music goes on past that. */
export function levelOf(score: Score, notes: NoteEvent[] = score.notes, bpm = score.tempo): number {
  const d = demandsOf(score, notes, bpm);
  const sum = (Object.keys(WEIGHTS) as Array<keyof Demands>).reduce((a, k) => a + WEIGHTS[k] * d[k], BASE);
  return Math.max(1, Math.round(sum * 10) / 10);
}

/** The stage of the course that music belongs to. The course has six, and music that is read from the staff starts in the second. */
export function stageOf(level: number): number {
  return Math.max(2, Math.min(6, Math.round(level)));
}

/** The lessons music leans on, told from what is in it, in the order of the course. */
export function needsOf(score: Score): string[] {
  const struck = strikes(score.notes);
  const events = (['R', 'L'] as Hand[]).flatMap((h) => score.staff[h]).filter((e) => e.kind === 'note');
  const plain = events.filter((e) => score.signs[e.measure].time[1] !== 8);
  const some = (n: number, of: number) => n >= 3 || (n > 0 && n / Math.max(1, of) > 0.08);
  const at = (h: Hand) => new Set(struck.filter((n) => n.hand === h).map((n) => Math.round(n.start * 96)));
  const [right, left] = [at('R'), at('L')];
  const needs: string[] = [];
  if (right.size > 0 && left.size > 0) needs.push('hands-together');
  if (some(plain.filter((e) => e.sym === 'e').length, plain.length)) needs.push('eighth-notes');
  if (some(plain.filter((e) => e.sym === 'q' && e.dots === 1).length, plain.length)) needs.push('dotted-rhythm');
  if (longestRun(score) >= 7) needs.push('major-scale');
  if (some(events.filter((e) => e.pitches.length >= 3).length, events.length)) needs.push('triads');
  const odd = struck.filter((n) => n.pitch.acc !== signatureAccidentals(score.signs[n.measure].key)[n.pitch.letter]).length;
  if (some(odd, struck.length)) needs.push('accidentals');
  if (score.signs.some((s) => Math.abs(KEYS[s.key]?.signature ?? 0) >= 2)) needs.push('keys');
  if (KEYS[score.key]?.mode === 'minor') needs.push('minor-keys');
  if (some(events.filter((e) => e.sym === 's' || e.sym === 'z' || e.tuplet > 0).length, events.length)) needs.push('sixteenths');
  if (events.filter((e) => e.voice === 2).length >= 4) needs.push('two-lines');
  if (brokenShare(score) > 0.45) needs.push('broken-chords');
  return needs;
}

/** The longest run of neighbouring notes in one direction in either hand, which is more than one position of the hand can hold. */
function longestRun(score: Score): number {
  let best = 0;
  for (const hand of score.hands) {
    const keys = strikes(score.notes.filter((n) => n.hand === hand && n.voice === 1)).map((n) => n.midi);
    let run = 1;
    let way = 0;
    for (let i = 1; i < keys.length; i++) {
      const d = keys[i] - keys[i - 1];
      const step = Math.abs(d) === 1 || Math.abs(d) === 2;
      run = step && (run === 1 || Math.sign(d) === way) ? run + 1 : step ? 2 : 1;
      way = Math.sign(d);
      best = Math.max(best, run);
    }
  }
  return best;
}

/** How much of the left hand is chords taken one note at a time. */
function brokenShare(score: Score): number {
  const keys = strikes(score.notes.filter((n) => n.hand === 'L'));
  let broken = 0;
  for (let i = 1; i < keys.length; i++) {
    const apart = Math.abs(keys[i].midi - keys[i - 1].midi);
    if (keys[i].start > keys[i - 1].start && keys[i].start - keys[i - 1].start <= 0.51 && apart >= 3 && apart <= 12) broken++;
  }
  return broken / Math.max(1, keys.length);
}
