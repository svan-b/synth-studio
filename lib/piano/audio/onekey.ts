/**
 * A short piece for one key, and for anyone at all.
 *
 * The learner presses a key again and again. Each time, the app answers with
 * the next chord of the piece, and the one note they are playing belongs to
 * every one of them. It begins with almost nothing, the strings come in, it
 * goes somewhere new, and it comes home.
 *
 * The answer comes a moment after their note and rolls upwards, so that it is
 * heard as an answer, and a loudspeaker that is a little late does no harm. It
 * is as soft or as firm as they are, and goes at their pace. Whichever key they
 * begin on is the note it is built around. A key that is not in the next chord
 * gets a chord that it is in, so there is no wrong one.
 */

import { parsePitch, pitchClass, pitchToMidi } from '../music/theory';
import { clamp } from '../util/emitter';
import { piano } from './engine';
import { instrument } from './instrument';
import { players, stringsFor } from './players';

/** A chord as the app plays it, from the bass up, written in C with the learner's note on G. */
interface Chord {
  notes: string;
  /** How firmly, 0 to 1. */
  strength: number;
  /** How firmly the strings play it, or 0 where they are silent. */
  strings: number;
}

const PIECE: Chord[] = [
  { notes: 'C2 G2 E3', strength: 0.36, strings: 0 },
  { notes: 'A1 E2 C3', strength: 0.36, strings: 0 },
  { notes: 'F2 C3 A3', strength: 0.38, strings: 0 },
  { notes: 'G2 D3 B3', strength: 0.4, strings: 0 },

  { notes: 'E2 C3 G3 E4', strength: 0.42, strings: 0.3 },
  { notes: 'F2 C3 A3 E4', strength: 0.45, strings: 0.36 },
  { notes: 'G2 D3 G3 C4', strength: 0.47, strings: 0.42 },
  { notes: 'E2 B2 G3 D4', strength: 0.48, strings: 0.46 },

  { notes: 'Ab1 Ab2 Eb3 C4 Eb4', strength: 0.54, strings: 0.58 },
  { notes: 'Bb1 Bb2 F3 D4 F4', strength: 0.6, strings: 0.68 },
  { notes: 'C2 C3 G3 C4 E4 C5', strength: 0.66, strings: 0.8 },
  { notes: 'A1 E2 C3 B3 E4', strength: 0.54, strings: 0.58 },

  { notes: 'F2 C3 A3 E4', strength: 0.45, strings: 0.46 },
  { notes: 'F2 C3 Ab3 Eb4', strength: 0.4, strings: 0.38 },
  { notes: 'G2 F3 B3 D4', strength: 0.36, strings: 0.3 },
  { notes: 'C2 G2 E3 C4 E4 C5 E5 C6', strength: 0.34, strings: 0.26 },
];

/** For a key that is not in the chord whose turn it is: one of these always has it. */
const OTHERS = ['C2 G2 E3', 'F2 C3 A3', 'G2 D3 B3', 'A1 E2 C3', 'D2 A2 F3', 'E2 B2 G3', 'Bb1 F2 D3', 'Ab1 Eb2 C3', 'A1 E2 C#3', 'D2 A2 F#3', 'E2 B2 G#3'];

/** G, the note everything is written around. */
const WRITTEN_ON = 7;
/** Seconds after the learner's note at which the answer begins. */
const AFTER = 0.06;
/** A key struck sooner than this after the last chord sings over that chord, and does not bring the next. */
const SOONEST = 0.5;

const pitches = (names: string): number[] => names.split(' ').map((n) => pitchToMidi(parsePitch(n)));

export interface OneKeySound {
  press(midi: number, velocity: number, when: number): (when?: number) => void;
  strings(notes: number[], velocity: number, when: number): void;
  /** Let the strings go, after so many seconds. */
  settle(ring: number): void;
}

const APP: OneKeySound = {
  press: (midi, velocity, when) => instrument.press(midi, velocity, when),
  strings: (notes, velocity, when) => players.hold(notes, velocity, when),
  settle: (ring) => players.release(ring, 1.1),
};

export interface OneKeyOptions {
  /** Told of every note as it sounds: which chord it is in, counted from zero, and whether it is the learner's own. */
  onNote?: (midi: number, chord: number, theirs: boolean) => void;
  /** The last chord has been played. */
  onEnd?: () => void;
  sound?: OneKeySound;
  now?: () => number;
}

export class OneKey {
  private at = 0;
  private home: number | null = null;
  private last = -Infinity;
  /** Seconds between their presses, as they have been going. */
  private pace = 1.4;
  private down: Array<(when?: number) => void> = [];
  private timers: Array<ReturnType<typeof setTimeout>> = [];
  private bowed: number[] | null = null;
  private other = -1;
  private usual = 0;
  private readonly sound: OneKeySound;
  private readonly now: () => number;

  constructor(private readonly options: OneKeyOptions = {}) {
    this.sound = options.sound ?? APP;
    this.now = options.now ?? (() => piano.now());
  }

  /** How many chords there are to bring. */
  static readonly chords = PIECE.length;

  get done(): boolean {
    return this.at >= PIECE.length;
  }

  /** How many chords have been heard. */
  get heard(): number {
    return this.at;
  }

  /** The learner has struck a key. */
  key(midi: number, velocity: number): void {
    const t = this.now();
    if (this.done) return;
    const gap = t - this.last;
    if (gap < SOONEST) {
      this.options.onNote?.(midi, Math.max(0, this.at - 1), true);
      return;
    }
    this.home ??= pitchClass(midi - WRITTEN_ON);
    if (Number.isFinite(gap)) this.pace = this.pace * 0.55 + clamp(gap, SOONEST, 3) * 0.45;
    this.last = t;
    this.usual = this.usual === 0 ? velocity : this.usual * 0.8 + velocity * 0.2;

    const { notes, tones, chord } = this.next(midi);
    const index = this.at;
    this.at += 1;
    const last = this.done;
    this.options.onNote?.(midi, index, true);

    this.quiet();
    // The old harmony is let go as the new one speaks, as with a pedal.
    this.down.forEach((up) => up(t + AFTER + 0.08));
    this.down = [];
    // As soft or as firm as they are, against how they usually are.
    const firm = chord.strength * clamp(velocity / Math.max(0.2, this.usual), 0.75, 1.25);
    const step = last ? 0.2 : clamp((this.pace * 0.75) / notes.length, 0.07, 0.19);
    notes.forEach((n, i) => {
      const when = t + AFTER + i * step;
      this.later(when - 0.04, () => {
        this.down.push(this.sound.press(n, clamp(firm * (i === 0 ? 1.06 : 0.92 + 0.03 * i), 0.1, 0.9), when));
        this.options.onNote?.(n, index, false);
      });
    });
    if (chord.strings > 0) {
      this.bowed = stringsFor(tones, this.bowed);
      this.sound.strings(this.bowed, chord.strings, t + AFTER);
    }
    if (last) {
      const rolled = AFTER + notes.length * step;
      this.sound.settle(rolled + 1.6);
      this.later(t + rolled + 6, () => this.stop());
      this.later(t + rolled + 1.4, () => this.options.onEnd?.());
    }
  }

  /** Quiet, with nothing left to come. */
  stop(): void {
    this.quiet();
    const t = this.now();
    this.down.forEach((up) => up(t));
    this.down = [];
    this.sound.settle(0);
  }

  /** The chord for this key, set for the piano in the key the learner began in, without the very key they are holding. */
  private next(midi: number): { notes: number[]; tones: number[]; chord: Chord } {
    const chord = PIECE[this.at];
    const up = this.home as number;
    // The nearest way there, so that it stays in the middle of the piano.
    const shift = up > 6 ? up - 12 : up;
    const set = (names: string) => pitches(names).map((n) => n + shift);
    const has = (notes: number[]) => notes.some((n) => pitchClass(n) === pitchClass(midi));
    let notes = set(chord.notes);
    // The note it is written around belongs to every chord, also to those that leave it to the learner.
    if (pitchClass(midi - shift) !== WRITTEN_ON && !has(notes)) {
      const fits = OTHERS.map((names, i) => ({ i, notes: set(names) })).filter((x) => has(x.notes));
      const pick = fits.find((x) => x.i !== this.other) ?? fits[0];
      this.other = pick.i;
      notes = pick.notes;
    }
    // A piano has one of each key, and two next to each other blur.
    return { notes: notes.filter((n) => Math.abs(n - midi) > 1), tones: Array.from(new Set(notes.map((n) => pitchClass(n)))), chord };
  }

  private later(when: number, fn: () => void): void {
    this.timers.push(setTimeout(fn, Math.max(0, (when - this.now()) * 1000)));
  }

  private quiet(): void {
    this.timers.forEach((t) => clearTimeout(t));
    this.timers = [];
  }
}
