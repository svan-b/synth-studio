/**
 * Schedules musical events against the audio clock.
 *
 * Events are placed on a timeline measured in beats. A short timer looks a
 * little way ahead and hands each event the exact audio time it should
 * sound, which keeps playback steady even when the screen is busy.
 */

import type { Hand, TimeSig } from '../music/theory';
import { measureBeats, pulseBeats } from '../music/theory';
import type { NoteEvent, Score } from '../music/score';
import { piano } from './engine';
import { instrument } from './instrument';

export interface TimedEvent {
  beat: number;
  run: (when: number) => void;
}

export interface TransportOptions {
  bpm: number;
  /** Beat position that plays first. Negative values give a lead in. */
  fromBeat: number;
  /** Seconds to wait before the first beat, so nothing is cut off. */
  lead?: number;
  onDone?: () => void;
}

const LOOKAHEAD = 0.14;
const INTERVAL_MS = 25;

export class Transport {
  private timer: ReturnType<typeof setInterval> | null = null;
  private events: TimedEvent[] = [];
  private index = 0;
  private t0 = 0;
  private fromBeat = 0;
  private secondsPerBeat = 0.75;
  private endBeat = 0;
  private onDone?: () => void;
  running = false;

  start(events: TimedEvent[], endBeat: number, opts: TransportOptions): void {
    this.stop();
    this.events = events.slice().sort((a, b) => a.beat - b.beat);
    this.index = 0;
    this.fromBeat = opts.fromBeat;
    this.secondsPerBeat = 60 / opts.bpm;
    this.endBeat = endBeat;
    this.onDone = opts.onDone;
    this.t0 = piano.now() + (opts.lead ?? 0.12);
    this.running = true;
    this.tick();
    this.timer = setInterval(() => this.tick(), INTERVAL_MS);
  }

  stop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.running = false;
    this.events = [];
  }

  /** Audio time at which a beat position sounds. */
  timeOfBeat(beat: number): number {
    return this.t0 + (beat - this.fromBeat) * this.secondsPerBeat;
  }

  /** Beat position for an audio time, defaults to now. */
  beatAt(time: number = piano.now()): number {
    return this.fromBeat + (time - this.t0) / this.secondsPerBeat;
  }

  get beatSeconds(): number {
    return this.secondsPerBeat;
  }

  private tick(): void {
    if (!this.running) return;
    const horizon = piano.now() + LOOKAHEAD;
    while (this.index < this.events.length) {
      const ev = this.events[this.index];
      const when = this.timeOfBeat(ev.beat);
      if (when > horizon) break;
      this.index++;
      try {
        ev.run(when);
      } catch {
        /* one bad event must not stop the clock */
      }
    }
    if (this.index >= this.events.length && piano.now() >= this.timeOfBeat(this.endBeat)) {
      const done = this.onDone;
      this.stop();
      done?.();
    }
  }
}

/** One click of the beat. */
export interface Pulse {
  /** Beats from the start of the music, below zero in the count in. */
  beat: number;
  /** Its number in the measure, counted aloud from one. */
  number: number;
  accent: boolean;
}

/**
 * The beats of a score from `fromBeat` on, measure by measure, each in its own
 * meter. A measure cut short is counted as the part of a whole one that it is:
 * a pickup is the end of a measure, and where one short measure follows
 * another, as at a repeat that begins with a pickup, the second goes on
 * counting where the first left off. Before the music, whole measures of its
 * first meter are counted, back from the pickup.
 */
export function pulsesOf(score: Score, fromBeat: number, toBeat: number = score.totalBeats): Pulse[] {
  const out: Pulse[] = [];
  /** The pulses of one measure that starts at `start`, is `length` long and begins `into` beats into a whole one. */
  const measure = (time: TimeSig, start: number, length: number, into: number) => {
    const pulse = pulseBeats(time);
    for (let k = Math.ceil(into / pulse - 1e-6); k * pulse < into + length - 1e-6; k++) {
      const beat = start + k * pulse - into;
      if (beat >= fromBeat - 1e-6 && beat < toBeat - 1e-6) out.push({ beat, number: k + 1, accent: k === 0 });
    }
  };
  const first = measureBeats(score.time);
  const lead = score.pickup > 0 ? first - score.pickup : 0;
  if (fromBeat < 0) {
    if (lead > 0) measure(score.time, -lead, lead, 0);
    for (let end = -lead; end > fromBeat + 1e-6; end -= first) measure(score.time, end - first, first, 0);
  }
  let into = 0;
  let before = { short: false, end: 0 };
  score.measureStarts.forEach((start, i) => {
    const { time } = score.signs[i];
    const full = measureBeats(time);
    const length = score.measureLengths[i];
    if (i === 0) into = lead;
    else into = before.short && length < full - 1e-6 && before.end + length <= full + 1e-6 ? before.end : 0;
    measure(time, start, length, into);
    before = { short: into + length < full - 1e-6, end: into + length };
  });
  return out.sort((a, b) => a.beat - b.beat);
}

/** Metronome clicks covering [fromBeat, toBeat), aligned to measures. */
export function clickEvents(score: Score, fromBeat: number, toBeat: number, onPulse?: (pulse: Pulse, when: number) => void, audible = true): TimedEvent[] {
  return pulsesOf(score, fromBeat, toBeat).map((p) => ({
    beat: p.beat,
    run: (when) => {
      if (audible) piano.click(when, p.accent);
      onPulse?.(p, when);
    },
  }));
}

export interface PlaybackOptions {
  hands?: Hand[];
  /** Only these of the hands' notes. */
  only?: (note: NoteEvent) => boolean;
  velocity?: number;
  /** Called on the audio thread schedule, slightly ahead of the sound. */
  onNote?: (noteId: string, when: number, midi: number, seconds: number) => void;
  /** Make the melody hand slightly louder than the accompaniment. */
  voicing?: boolean;
  /** A strength of its own for each note, 0 to 1, in place of the two above. */
  strength?: (note: NoteEvent) => number;
  /** The beat a note sounds until, as under the pedal, where that is not simply its written end. */
  until?: (note: NoteEvent) => number;
}

/**
 * The notes to strike. Where two lines or two hands are written on one key at
 * one moment there is one key to press, and it is held for the longer of them.
 */
export function strikes(notes: NoteEvent[]): NoteEvent[] {
  const byKey = new Map<string, NoteEvent>();
  for (const n of notes) {
    if (n.tied) continue;
    const at = `${n.midi} ${Math.round(n.start * 960)}`;
    const other = byKey.get(at);
    if (!other || n.dur > other.dur + 1e-6) byKey.set(at, n);
  }
  return notes.filter((n) => byKey.get(`${n.midi} ${Math.round(n.start * 960)}`) === n);
}

/** Note events for a score, to be given to a Transport. */
export function scoreEvents(score: Score, secondsPerBeat: number, opts: PlaybackOptions = {}): TimedEvent[] {
  const hands = opts.hands ?? score.hands;
  const base = opts.velocity ?? 0.68;
  const both = hands.length > 1 && opts.voicing !== false;
  return strikes(score.notes.filter((n) => hands.includes(n.hand) && (opts.only === undefined || opts.only(n))))
    .map((n) => ({
      beat: n.start,
      run: (when: number) => {
        // Hold notes for almost their full length, like a legato touch. Under the pedal they ring right up to its change.
        const until = opts.until ? opts.until(n) - n.start : n.dur;
        const seconds = Math.max(0.08, until > n.dur + 1e-3 ? until * secondsPerBeat - 0.02 : until * secondsPerBeat * 0.96);
        const v = opts.strength ? opts.strength(n) : both ? (n.hand === 'R' ? base + 0.06 : base - 0.12) : base;
        instrument.play(n.midi, seconds, v, when);
        opts.onNote?.(n.id, when, n.midi, Math.max(0.08, n.dur * secondsPerBeat * 0.96));
      },
    }));
}
