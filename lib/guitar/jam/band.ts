/**
 * A band that goes round and round.
 *
 * Everything else the band plays has an end that is known before it starts.
 * A jam has none: it goes round for as long as the player likes, and while
 * it does the player can ask for another style, a little more speed, or a
 * different chord, and hear it from the next bar. So the band is told what to
 * play a bar at a time, just before it is needed, by whatever has been asked
 * for by then. When the player has had enough, the drummer fills, and they
 * all land together on the first chord of the round.
 */

import { arrange, band, bandEvents, feelsFor, swung, type Feel } from '../audio/band';
import { guitar } from '../audio/engine';
import { playStep, type TimedEvent } from '../audio/transport';
import { parseScore, type Score } from '../music/score';
import type { StringNo } from '../music/theory';
import { chartOfRound, type Round } from './chords';

/** How far ahead sounds are handed over, in seconds, and how often that is looked to. */
const AHEAD = 0.16;
const EVERY_MS = 25;
/** A drummer thinks in phrases of about this many bars: a crash to open each and a fill to close it. */
const PHRASE = 8;

/** One note of a lead guitar, in beats from the start of its bar. */
export interface LeadNote {
  beat: number;
  beats: number;
  midi: number;
  string: StringNo;
  fret: number;
}

export interface Now {
  /** Bars since the band came in. Below 0 while the sticks are counting. */
  bar: number;
  /** Which bar of the round this is, from 0. */
  place: number;
  /** Beats into the bar, with the part of the beat gone by. */
  beat: number;
  chord: string;
  /** The next different chord, and the beats until it comes. */
  next: { chord: string; beats: number } | null;
}

/** What the guitar in the band strums, for each way of playing, where the player has asked for one. */
const STRUMS: Partial<Record<Feel, string>> = {
  rock: 'D.DUD.DU',
  ballad: 'D...D.DU',
  shuffle: 'D.DUD.DU',
  folk: 'D.DU.UDU',
  country: 'B.D.B.D.',
  latin: 'D.DU.UDU',
  reggae: '..U...U.',
  rocknroll: 'D.DUD.DU',
  motown: '..D...D.',
};

interface BarPlan {
  /** Counted from the bar the band came in on. */
  bar: number;
  place: number;
  at: number;
  spb: number;
  chords: string[];
}

export interface JamBandOptions {
  feel: Feel;
  /** A guitar in the band, strumming the chords: for a player with no guitar in their hands, or one taking a solo. */
  guitar?: boolean;
  /** A lead guitar's notes for a bar, asked for just before the bar is played. */
  lead?: (bar: number, place: number) => LeadNote[];
  /** Told as each note of the lead sounds. */
  onLead?: (note: LeadNote) => void;
  onBar?: (bar: number, place: number) => void;
  onDone?: () => void;
}

export class JamBand {
  private opts: JamBandOptions;
  private round: Round;
  private timer: ReturnType<typeof setInterval> | null = null;
  private waiting: Array<{ when: number; run: (when: number) => void }> = [];
  private plans: BarPlan[] = [];
  private nextAt = 0;
  private nextBar = 0;
  private first = 0;
  private spb: number;
  private made = new Map<string, TimedEvent[]>();
  private score: Score | null = null;
  private ending = false;
  private landed = Infinity;
  private later: Array<ReturnType<typeof setTimeout>> = [];
  running = false;

  constructor(round: Round, opts: JamBandOptions) {
    this.round = round;
    this.opts = { ...opts };
    this.spb = 60 / round.bpm;
  }

  get bars(): number {
    return this.round.chords.length / this.round.per;
  }

  get tempo(): number {
    return Math.round(60 / this.spb);
  }

  get feel(): Feel {
    return this.opts.feel;
  }

  /**
   * Come in. `at` is the audio time of the first bar, `place` the bar of the
   * round it is, and the sticks click every beat from `sticks` until then.
   * Left out, the sticks count one bar and the round starts from the top.
   */
  start(o: { at?: number; place?: number; sticks?: number } = {}): void {
    this.stop();
    this.running = true;
    this.ending = false;
    this.landed = Infinity;
    const { per } = this.round;
    this.spb = 60 / this.round.bpm;
    const at = o.at ?? guitar.now() + 0.2 + per * this.spb;
    const from = Math.max(guitar.now() + 0.03, o.sticks ?? at - per * this.spb - 0.01);
    this.first = o.place ?? 0;
    this.nextAt = at;
    this.nextBar = 0;
    for (let k = 1; k <= 64; k++) {
      const when = at - k * this.spb;
      if (when < from) break;
      this.put(when, (t) => band.play('stick', t, k % per === 0 ? 0.9 : 0.72));
    }
    // The bars counted in are known too, so the screen can count with them.
    for (let b = -1; b >= -8 && at + b * per * this.spb > from - per * this.spb; b--) this.plans.unshift({ bar: b, place: -1, at: at + b * per * this.spb, spb: this.spb, chords: this.barOf(this.first) });
    // A crash to say they are here, wherever in the round it is.
    if (this.first > 0) this.put(at, (t) => band.play('crash', t, 0.8));
    this.tick();
    this.timer = setInterval(() => this.tick(), EVERY_MS);
  }

  /** Ask for something else. It is heard from the next bar. */
  ask(wish: { feel?: Feel; bpm?: number; guitar?: boolean; round?: Round }): void {
    if (wish.feel) this.opts.feel = wish.feel;
    if (wish.bpm) {
      this.spb = 60 / wish.bpm;
      this.made.clear();
    }
    if (wish.guitar !== undefined) {
      this.opts.guitar = wish.guitar;
      this.made.clear();
    }
    if (wish.round) {
      this.round = { ...wish.round, bpm: this.round.bpm };
      this.score = null;
      this.made.clear();
    }
  }

  /** Bring it to an end: they play to the end of the round, or of the line where a round is long, and land together. */
  finish(): void {
    this.ending = true;
  }

  get finishing(): boolean {
    return this.ending;
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.later.forEach((t) => clearTimeout(t));
    this.later = [];
    if (this.running) {
      band.stop();
      guitar.stopAll();
    }
    this.running = false;
    this.waiting = [];
    this.plans = [];
    this.made.clear();
  }

  /** Where the music is. */
  where(time: number = guitar.now()): Now | null {
    const plan = this.plans.filter((p) => p.at <= time + 0.01).pop() ?? this.plans[0];
    if (!plan || time >= this.landed) return null;
    const { per, chords } = this.round;
    const beat = Math.min(per - 0.001, Math.max(0, (time - plan.at) / plan.spb));
    const n = chords.length;
    // While the sticks count, the chord shown is the one they come in on, still to come.
    if (plan.bar < 0) return { bar: plan.bar, place: this.first, beat, chord: chords[(this.first * per) % n], next: null };
    const i = plan.place * per + Math.floor(beat);
    let next: Now['next'] = null;
    for (let k = 1; k <= n; k++) {
      if (chords[(i + k) % n] !== chords[i]) {
        next = { chord: chords[(i + k) % n], beats: k - (beat % 1) };
        break;
      }
    }
    return { bar: plan.bar, place: plan.place, beat, chord: chords[i], next };
  }

  // ----------------------------------------------------------- bar by bar

  private barOf(place: number): string[] {
    const { per, chords } = this.round;
    return chords.slice(place * per, (place + 1) * per);
  }

  private put(when: number, run: (when: number) => void): void {
    this.waiting.push({ when, run });
  }

  /** The bars a phrase of the drummer's runs over: whole times round, eight bars or so. */
  private get phrase(): number {
    return this.bars * Math.max(1, Math.round(PHRASE / this.bars));
  }

  /** What the band plays over one phrase, in beats, for a way of playing. Kept, since it is asked for once a bar. */
  private events(feel: Feel, pass: number): TimedEvent[] {
    const { per } = this.round;
    const key = `${feel}|${pass % 4}`;
    const kept = this.made.get(key);
    if (kept) return kept;
    if (!this.score) {
      // One bar over, so that the bass knows where the last bar is going.
      const line = chartOfRound(this.round);
      const times = Math.round(this.phrase / this.bars);
      this.score = parseScore({ time: [per, 4], tempo: this.round.bpm, chart: `${new Array<string>(times).fill(line).join(' | ')} | ${line.split(' | ')[0]}`, strum: per === 3 ? 'D.D.D.' : 'D.D.D.D.' });
    }
    const { score } = this;
    const arr = arrange(score, { feel, parts: [{ name: 'Round', from: 1, to: this.phrase }], seed: pass + 1 });
    const out = bandEvents(arr, this.spb);
    if (this.opts.guitar) {
      const strummed = parseScore({ time: [per, 4], tempo: this.round.bpm, chart: chartOfRound({ ...this.round, chords: this.spread() }), strum: per === 3 ? 'B.D.D.' : (STRUMS[feel] ?? 'D.DUD.DU') });
      for (const step of strummed.steps) {
        const lean = arr.swing > 0 ? swung(step.start, arr.swing) : step.start;
        out.push({ beat: lean, run: (when) => void playStep(step, when, this.spb, 0.5) });
      }
    }
    out.sort((a, b) => a.beat - b.beat);
    this.made.set(key, out);
    return out;
  }

  /** The chords of a whole phrase, a beat at a time. */
  private spread(): string[] {
    const times = Math.round(this.phrase / this.bars);
    return new Array<string[]>(times).fill(this.round.chords).flat();
  }

  private plan(): void {
    const { per } = this.round;
    const at = this.nextAt;
    const count = this.first + this.nextBar;
    const place = count % this.bars;
    // They land at the end of the round. In a long one, at the end of a line of four.
    const line = this.bars > 8 ? 4 : this.bars;
    if (this.ending && this.nextBar > 0 && place % line === 0) {
      this.land(at);
      return;
    }
    const feels = feelsFor([per, 4]);
    const feel = feels.includes(this.opts.feel) ? this.opts.feel : feels[0];
    const inPhrase = count % this.phrase;
    const events = this.events(feel, Math.floor(count / this.phrase));
    const closing = this.ending && (place + 1) % line === 0;
    const from = inPhrase * per;
    const spb = this.spb;
    for (const e of events) {
      if (e.beat < from - 1e-6 || e.beat >= from + per - 1e-6) continue;
      this.put(at + (e.beat - from) * spb, e.run);
    }
    if (closing) for (const [beat, voice, v] of FILL) if (beat < per) this.put(at + beat * spb, (t) => band.play(voice, t, v));
    const lead = this.opts.lead?.(this.nextBar, place) ?? [];
    for (const n of lead) {
      this.put(at + n.beat * spb, (t) => {
        guitar.pluck(n.midi, t, { velocity: 0.95, string: n.string, seconds: Math.max(0.3, n.beats * spb * 1.15) });
        this.tell(t, () => this.opts.onLead?.(n));
      });
    }
    const bar = this.nextBar;
    this.put(at, (t) => this.tell(t, () => this.opts.onBar?.(bar, place)));
    this.plans.push({ bar, place, at, spb, chords: this.barOf(place) });
    if (this.plans.length > 24) this.plans.shift();
    this.nextAt = at + per * spb;
    this.nextBar++;
  }

  private tell(when: number, fn: () => void): void {
    this.later.push(setTimeout(fn, Math.max(0, (when - guitar.now()) * 1000)));
    if (this.later.length > 80) this.later.splice(0, 40);
  }

  private land(at: number): void {
    const chord = this.round.chords[0];
    const { per } = this.round;
    this.landed = at;
    // The bass lands on the note it has started every round from.
    const home = arrange(parseScore({ time: [per, 4], tempo: this.round.bpm, chart: `${chord} | ${chord}`, strum: per === 3 ? 'D.....' : 'D.......' }), { feel: per === 3 ? 'waltz' : 'rock' }).hits.find((h) => h.voice === 'bass');
    this.put(at, (t) => {
      band.play('kick', t, 1);
      band.play('crash', t, 0.95);
      if (home?.midi !== undefined) band.play('bass', t, 0.95, home.midi, 4 * this.spb);
      if (this.opts.guitar) {
        const s = parseScore({ time: [per, 4], tempo: this.round.bpm, chart: chord, strum: per === 3 ? 'D.....' : 'D.......' });
        void playStep(s.steps[0], t, this.spb, 0.7);
      }
      const ring = Math.max(2.4, 3 * this.spb);
      this.tell(t + ring, () => {
        const done = this.opts.onDone;
        this.stop();
        done?.();
      });
    });
    this.nextAt = Infinity;
  }

  private tick(): void {
    if (!this.running) return;
    const now = guitar.now();
    const horizon = now + AHEAD;
    // After the iPad has been asleep the band picks up at the bar it was going to play, as if no time had gone by.
    if (this.nextAt < now - 0.4) this.nextAt = now + 0.1;
    while (this.nextAt < horizon + 0.1) this.plan();
    this.waiting.sort((a, b) => a.when - b.when);
    while (this.waiting.length > 0 && this.waiting[0].when <= horizon) {
      const e = this.waiting.shift()!;
      // After the iPad has been asleep, what should have sounded long ago is left out and not played all at once.
      if (e.when < guitar.now() - 0.25) continue;
      try {
        e.run(e.when);
      } catch {
        /* one bad event must not stop the band */
      }
    }
  }
}

/** The drummer's way of saying that this is the last bar. */
const FILL: Array<[number, 'snare' | 'tom', number]> = [
  [2, 'snare', 0.62],
  [2.5, 'tom', 0.7],
  [3, 'tom', 0.78],
  [3.5, 'snare', 0.86],
];
