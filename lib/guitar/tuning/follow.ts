/**
 * The tuner's judgement: which string is being tuned, how far off it is, and when it is in tune.
 *
 * It goes string by string from the thickest, and follows whichever string is plucked instead
 * when that is clearly another one. It is kept apart from the screen so it can be tried against
 * recordings of real guitars: see follow.test.ts.
 */

import { Smoother } from '../dsp/pitch';
import { OPEN_MIDI, cents, midiToFreq, nearestString, type StringNo } from '../music/theory';

/** Cents either side of the note that count as in tune. */
export const IN_TUNE = 5;
/** How long a string must hold in tune before it counts, in milliseconds. */
export const HOLD_MS = 500;
/** The order the strings are tuned in, thickest first. */
export const ORDER: StringNo[] = [6, 5, 4, 3, 2, 1];

/** A string heard this close to its own open note, in cents, can be told from its neighbours. */
const ITS_OWN = 120;
/** Further than this from the string asked for, in cents, a note may be another string. */
const NOT_THIS = 250;
/** How many readings in a row say it is another string before the tuner follows. */
const FOLLOW_AFTER = 4;
/** An octave out, give or take this many cents, is the string's own harmonic. */
const OCTAVE_SLACK = 150;
/** With no note for this long, in milliseconds, the needle rests. */
const REST_MS = 600;
/** A reading far from the string asked for, and not another string either, is shown once it has lasted this many readings: the first instant of a pluck can read anywhere. */
const FAR_AFTER = 4;

export interface Heard {
  freq: number;
  /** A string was plucked just before this reading. */
  struck?: boolean;
}

export interface TunerReading {
  string: StringNo;
  /** Cents from the string's open note, smoothed. Negative is flat. */
  off: number;
  freq: number;
}

export type TunerEvent =
  /** A string has held in tune and is ticked. */
  | { kind: 'tuned'; string: StringNo }
  /** The tuner has moved to the string being plucked. */
  | { kind: 'followed'; string: StringNo }
  /** All six are in tune. Sent once. */
  | { kind: 'finished' };

export class TuningSession {
  /** The string asked for now, or 'any' to name whichever is plucked. */
  target: StringNo | 'any';
  readonly done = new Set<StringNo>();
  reading: TunerReading | null = null;
  private smoother = new Smoother(5);
  private holdSince: number | null = null;
  private lastSeen = -Infinity;
  private other: { s: StringNo; n: number } = { s: 6, n: 0 };
  private far = 0;
  private finished = false;
  /** The string just ticked, while it rings on. It is not the next string, and is not listened to until it is plucked again. */
  private ringing: StringNo | null = null;

  constructor(target: StringNo | 'any' = 6) {
    this.target = target;
  }

  /** The learner picks a string to tune. */
  choose(s: StringNo | 'any'): void {
    this.target = s;
    this.smoother.reset();
    this.holdSince = null;
    this.ringing = null;
    this.other = { s: 6, n: 0 };
    this.far = 0;
  }

  /** Take one reading from the ear, or null for none, at a time in milliseconds. Says what happened because of it. */
  hear(p: Heard | null, now: number): TunerEvent[] {
    if (!p) {
      if (now - this.lastSeen > REST_MS) {
        this.reading = null;
        this.holdSince = null;
        this.smoother.reset();
        this.ringing = null;
        this.far = 0;
      }
      return [];
    }
    const events: TunerEvent[] = [];
    const heard = nearestString(p.freq);
    const near = Math.abs(cents(p.freq, midiToFreq(OPEN_MIDI[heard])));
    if (this.ringing !== null) {
      // The string just ticked is still sounding. Wait for the next pluck.
      if (!p.struck && heard === this.ringing && near < ITS_OWN) return events;
      this.ringing = null;
    }
    this.lastSeen = now;
    let want = this.target;
    // Whichever string is plucked is the one tuned, as the best tuners do it. A string heard
    // close to its own pitch, and far from the one asked for, is taken a few readings in a row to be meant.
    if (want !== 'any') {
      const fromWanted = Math.abs(cents(p.freq, midiToFreq(OPEN_MIDI[want])));
      const octave = Math.abs(fromWanted - 1200) < OCTAVE_SLACK;
      if (heard !== want && near < ITS_OWN && fromWanted > NOT_THIS && !octave) {
        this.other = this.other.s === heard ? { s: heard, n: this.other.n + 1 } : { s: heard, n: 1 };
        if (this.other.n < FOLLOW_AFTER) return events;
        this.other = { s: heard, n: 0 };
        want = heard;
        this.target = heard;
        this.smoother.reset();
        this.holdSince = null;
        events.push({ kind: 'followed', string: heard });
      } else {
        this.other = { s: want, n: 0 };
      }
    }
    let freq = p.freq;
    let s: StringNo = want === 'any' ? nearestString(freq) : want;
    const open = midiToFreq(OPEN_MIDI[s]);
    // An octave out is the string's own harmonic: fold it back.
    let c = cents(freq, open);
    if (want !== 'any' && Math.abs(c) > 900 && Math.abs(Math.abs(c) - 1200) < OCTAVE_SLACK) {
      freq = c > 0 ? freq / 2 : freq * 2;
      c = cents(freq, open);
    }
    if (want === 'any') s = nearestString(freq);
    if (want !== 'any' && Math.abs(c) > NOT_THIS) {
      if (++this.far < FAR_AFTER) return events;
    } else {
      this.far = 0;
    }
    const smooth = this.smoother.push(c);
    this.reading = { string: s, off: smooth, freq };
    if (Math.abs(smooth) <= IN_TUNE && this.smoother.count >= 3) {
      if (this.holdSince === null) this.holdSince = now;
      else if (now - this.holdSince >= HOLD_MS) {
        this.holdSince = null;
        if (!this.done.has(s)) this.tick(s, events);
      }
    } else {
      this.holdSince = null;
    }
    return events;
  }

  private tick(s: StringNo, events: TunerEvent[]): void {
    this.done.add(s);
    events.push({ kind: 'tuned', string: s });
    if (this.target !== 'any') {
      const next = ORDER.find((x) => !this.done.has(x));
      if (next) {
        this.target = next;
        this.smoother.reset();
        this.reading = null;
        this.ringing = s;
      }
    }
    if (this.done.size === 6 && !this.finished) {
      this.finished = true;
      events.push({ kind: 'finished' });
    }
  }
}
