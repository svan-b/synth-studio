/**
 * A song in the key the learner sings in.
 *
 * Guitarists who sing move a song with a capo: the same shapes, a few frets
 * up, until the tune sits where the voice is easy. Finding the place is
 * usually trial and error. Here the learner sings one low note and one high
 * one, and every song with a tune can then say where its capo goes.
 */

import type { Song } from '../content/types';
import { parseScore } from '../music/score';

/** The notes a voice reaches with ease, as MIDI numbers. */
export interface Voice {
  low: number;
  high: number;
  /** The day it was measured. */
  on: string;
}

/** A note of a tune, in beats from its start. */
export interface TuneNote {
  at: number;
  beats: number;
  midi: number;
}

/** Where a tune sits for a voice. */
export interface Fit {
  capo: number;
  /** Octaves from the tune as it is written to where it is sung. Most men sing a tune an octave under the way it is written down. */
  octave: number;
  /** Semitones the tune goes past the voice at its worst, above or below. 0 when all of it is in reach. */
  over: number;
}

/** The highest fret worth putting a capo at. Above it the frets crowd and the guitar grows thin. */
export const TOP_CAPO = 7;
/** The least there must be between a low note and a high one for the two to say anything. */
export const LEAST_RANGE = 5;
/** Where in a voice a tune does best: a little above its middle, where it carries over a guitar. */
const HOME = 0.55;

const tunes = new Map<string, TuneNote[]>();

/** The tune of a strummed song as it is written, with no capo. Empty for a song that has none. */
export function tuneOf(song: Song): TuneNote[] {
  if (song.kind !== 'strum' || !song.melody) return [];
  const key = `${song.id}|${song.melody}`;
  const had = tunes.get(key);
  if (had) return had;
  const out: TuneNote[] = [];
  for (const e of parseScore({ line: song.melody, time: song.time, tempo: song.tempo, pickup: song.pickup }).events) {
    if (e.kind !== 'note') continue;
    const last = out[out.length - 1];
    if (e.tied && last && last.midi === e.midi) last.beats += e.dur;
    else out.push({ at: e.start, beats: e.dur, midi: e.midi });
  }
  tunes.set(key, out);
  return out;
}

export function canSing(song: Song): boolean {
  return tuneOf(song).length > 0;
}

/** How badly a tune sits, moved by so many semitones. Smaller is better. */
function strain(tune: TuneNote[], voice: Voice, by: number): { cost: number; over: number } {
  let beats = 0;
  let sum = 0;
  let out = 0;
  let over = 0;
  for (const n of tune) {
    const m = n.midi + by;
    beats += n.beats;
    sum += m * n.beats;
    // A note too high is worse than one too low, which can still be spoken.
    const past = m > voice.high ? (m - voice.high) * 1.5 : m < voice.low ? voice.low - m : 0;
    out += past * n.beats;
    over = Math.max(over, m - voice.high, voice.low - m);
  }
  const home = voice.low + (voice.high - voice.low) * HOME;
  return { cost: out / beats + 0.35 * Math.max(0, over) + 0.08 * Math.abs(sum / beats - home), over: Math.max(0, over) };
}

/** Where a tune sits with the capo at a fret, in whichever octave suits the voice. */
export function fitAt(tune: TuneNote[], voice: Voice, capo: number): Fit & { cost: number } {
  let best: (Fit & { cost: number }) | null = null;
  for (let octave = -2; octave <= 1; octave++) {
    const { cost, over } = strain(tune, voice, capo + 12 * octave);
    if (!best || cost < best.cost) best = { capo, octave, over, cost };
  }
  return best as Fit & { cost: number };
}

/** Where the capo goes for a tune to sit best in a voice. It stays off where that is as good, or near enough. */
export function capoFor(tune: TuneNote[], voice: Voice): Fit {
  const open = fitAt(tune, voice, 0);
  let best = open;
  let least = open.cost;
  for (let capo = 1; capo <= TOP_CAPO; capo++) {
    const at = fitAt(tune, voice, capo);
    // Every fret costs a little, and those past the fourth more, since the frets there are narrow and the bass is gone.
    const cost = at.cost + 0.2 + 0.05 * capo + 0.12 * Math.max(0, capo - 4);
    if (cost < least) {
      best = at;
      least = cost;
    }
  }
  return { capo: best.capo, octave: best.octave, over: best.over };
}

/** What the capo does for a song, in a line. `best` is false where they have moved it away from the place that suits them best. */
export function fitWords(fit: Fit, best = true): string {
  const where = fit.capo === 0 ? (best ? 'No capo needed.' : 'No capo.') : `Capo at fret ${fit.capo}.`;
  if (fit.over === 0) return `${where} The whole tune is in easy reach of your voice.`;
  if (fit.over <= 2) return `${where} One or two notes are a stretch, and the rest sits well.`;
  return best ? `${where} It is the best place for this one, though it goes further than your voice did.` : `${where} Here the tune goes further than your voice did.`;
}

/** Seconds a note has to be held to count. */
export const HOLD_SECONDS = 1.1;
/** Semitones a held note may wander. A voice is not a string. */
const WANDER = 1;
/** Seconds of silence, or of nothing clear, that a held note survives. */
const GAP = 0.4;

/**
 * One note, sung and held. Readings of pitch go in as they come, and what
 * comes out is how long it has been held, and in the end which note it was.
 */
export class HeldNote {
  private readings: number[] = [];
  private from = 0;
  private last = 0;

  /** Take in a reading. `freq` is null when nothing clear was heard. Returns the note being held, if any, and how much of the hold is done. */
  hear(freq: number | null, clarity: number, time: number): { midi: number | null; held: number } {
    const midi = freq !== null && clarity >= 0.6 && freq >= 62 && freq <= 1050 ? 69 + 12 * Math.log2(freq / 440) : null;
    if (this.readings.length > 0 && time - this.last > GAP) this.reset();
    if (midi !== null) {
      const now = this.middle();
      // A reading an octave out is the same note, misheard.
      const same = now === null ? midi : [midi, midi - 12, midi + 12].find((m) => Math.abs(m - now) <= WANDER);
      if (same === undefined) this.reset();
      if (this.readings.length === 0) this.from = time;
      this.readings.push(same ?? midi);
      this.last = time;
    }
    const note = this.middle();
    return { midi: note, held: note === null ? 0 : Math.min(1, (this.last - this.from) / HOLD_SECONDS) };
  }

  reset(): void {
    this.readings = [];
  }

  private middle(): number | null {
    if (this.readings.length === 0) return null;
    const sorted = this.readings.slice().sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  }
}

/** What to do with the capo before a song, when the one before it left the capo at another fret. Null where there is nothing to do. */
export function capoWords(fret: number, before = 0): string | null {
  if (fret === before) return fret > 0 ? `The capo stays at fret ${fret}.` : null;
  if (fret === 0) return 'Take the capo off for this one.';
  return before > 0 ? `Move the capo to fret ${fret}.` : `Put the capo at fret ${fret}.`;
}
