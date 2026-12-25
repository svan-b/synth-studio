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

import { arrange, band, bandBus, bandEvents, feelsFor, swung, type BandVoice, type Feel } from '../audio/band';
import { guitar } from '../audio/engine';
import { playStep, type TimedEvent } from '../audio/transport';
import { parseScore, type Score } from '../music/score';
import { isCompound, pulseBeats, type StringNo, type TimeSig } from '../music/theory';
import { barOf, beatOf, chartOfRound, timeOf, type Round } from './chords';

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
  /** Beats into the bar, as the round counts them, with the part of the beat gone by. */
  beat: number;
  chord: string;
  /** The next different chord, and the beats until it comes. */
  next: { chord: string; beats: number } | null;
}

/** What the guitar in the band strums, for each way of playing. */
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
  waltz: 'B.D.D.',
  sixeight: 'D.DD.D',
};

/** One sound of the band, by the beat it falls on in a cycle. */
interface Sound extends TimedEvent {
  voice: BandVoice | 'guitar';
}

/**
 * The voices of a drummer who is only keeping time until everyone is ready.
 * The bass drum is one of them: cymbals and shakers alone are thin on an iPad,
 * and the first thing older ears lose is just where they sound.
 */
const TIME: Array<BandVoice | 'guitar'> = ['kick', 'hat', 'openhat', 'shaker', 'ride', 'rim', 'guitar'];
/** How firmly the sticks tap the rim on the backbeat, meanwhile, where the drummer's own part has nothing there. */
const TAP = 0.6;

/** Beats of clicking before the drummer starts, at the least, for the player to find the beat in. */
const FIND_IT = 2;

/**
 * How to come in on somebody who is already playing. `bar` is the audio time
 * and the place in the round of a bar of theirs, and `now` is when the band is
 * free to make a sound. The drummer starts at the next bar line that leaves
 * room to find the beat, and everybody else at the top of the round, or at the
 * next line of four where a round is long.
 */
export function wayIn(round: Round, bar: { time: number; place: number }, now: number): { at: number; place: number; sticks: number; full: number } {
  const spb = 60 / round.bpm;
  const long = barOf(round) * spb;
  const bars = round.chords.length / round.per;
  const k = Math.ceil((now + FIND_IT * spb - bar.time) / long - 1e-6);
  const place = (((bar.place + k) % bars) + bars) % bars;
  const line = bars >= 8 && bars % 4 === 0 ? 4 : bars;
  return { at: bar.time + k * long, place, sticks: now, full: (line - (place % line)) % line };
}

interface BarPlan {
  /** Counted from the bar the drummer came in on. */
  bar: number;
  place: number;
  at: number;
  spb: number;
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
  /** Told as they land on the last chord, which is left to ring. */
  onLand?: () => void;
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
  /** The bar at which all of them are in, counted from the first. The drummer keeps time until then. */
  private full = 0;
  private spb: number;
  private made = new Map<string, Sound[]>();
  private score: Score | null = null;
  private ending = false;
  private landed = Infinity;
  private later = new Set<ReturnType<typeof setTimeout>>();
  running = false;

  constructor(round: Round, opts: JamBandOptions) {
    this.round = round;
    this.opts = { ...opts };
    this.spb = 60 / round.bpm;
  }

  /** Quarter notes to a bar. */
  private get bar(): number {
    return barOf(this.round);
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
   * With `full`, only the drummer keeps time for that many bars, lightly, and
   * then everybody comes in at once.
   */
  start(o: { at?: number; place?: number; sticks?: number; full?: number } = {}): void {
    this.stop();
    this.running = true;
    this.ending = false;
    this.landed = Infinity;
    this.spb = 60 / this.round.bpm;
    const long = this.bar * this.spb;
    const at = o.at ?? guitar.now() + 0.2 + long;
    const from = Math.max(guitar.now() + 0.03, o.sticks ?? at - long - 0.01);
    this.first = o.place ?? 0;
    this.full = o.full ?? 0;
    this.nextAt = at;
    this.nextBar = 0;
    const click = pulseBeats(timeOf(this.round));
    const clicks = Math.round(this.bar / click);
    for (let k = 1; k <= 64; k++) {
      const when = at - k * click * this.spb;
      if (when < from) break;
      this.put(when, (t) => band.play('stick', t, k % clicks === 0 ? 0.9 : 0.72));
    }
    // The bars counted in are known too, so the screen can count with them.
    for (let b = -1; b >= -8 && at + b * long > from - long; b--) this.plans.unshift({ bar: b, place: -1, at: at + b * long, spb: this.spb });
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
    this.later.clear();
    if (this.running) {
      band.stop();
      guitar.stopAll();
    }
    this.running = false;
    this.waiting = [];
    this.plans = [];
    this.made.clear();
  }

  /** Bars gone by since everybody came in, or less than 0 while the drummer is still alone. */
  private get into(): number {
    return this.nextBar - this.full;
  }

  /** Where the music is. */
  where(time: number = guitar.now()): Now | null {
    const plan = this.plans.filter((p) => p.at <= time + 0.01).pop() ?? this.plans[0];
    if (!plan || time >= this.landed) return null;
    const { per, chords } = this.round;
    const beat = Math.min(per - 0.001, Math.max(0, (time - plan.at) / (plan.spb * beatOf(this.round))));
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

  private put(when: number, run: (when: number) => void): void {
    this.waiting.push({ when, run });
  }

  /** The bars a phrase of the drummer's runs over: whole times round, eight bars or so. */
  private get phrase(): number {
    return this.bars * Math.max(1, Math.round(PHRASE / this.bars));
  }

  /**
   * What the band plays over one cycle, in beats, for a way of playing: a
   * phrase with everything in it and then a lighter one, so that a long jam
   * breathes. Kept, since it is asked for once a bar.
   */
  private sounds(feel: Feel, cycle: number): Sound[] {
    const time = timeOf(this.round);
    const key = `${feel}|${cycle % 4}`;
    const kept = this.made.get(key);
    if (kept) return kept;
    const bars = 2 * this.phrase;
    // One bar over, so that the bass knows where the last bar is going.
    const line = chartOfRound(this.round);
    const times = Math.round(bars / this.bars);
    const chart = new Array<string>(times).fill(line).join(' | ');
    this.score ??= parseScore({ time, tempo: this.round.bpm, chart: `${chart} | ${line.split(' | ')[0]}`, strum: STRUMS[feel] ?? 'D.DUD.DU' });
    const parts = [
      { name: 'Chorus', from: 1, to: this.phrase },
      { name: 'Verse', from: this.phrase + 1, to: bars },
    ];
    const arr = arrange(this.score, { feel, parts, seed: cycle + 1 });
    const out: Sound[] = bandEvents(arr, this.spb).map((e, i) => ({ ...e, voice: arr.hits[i].voice }));
    const strummed = parseScore({ time, tempo: this.round.bpm, chart, strum: STRUMS[feel] ?? 'D.DUD.DU' });
    for (const step of strummed.steps) {
      out.push({
        beat: arr.swing > 0 ? swung(step.start, arr.swing) : step.start,
        voice: 'guitar',
        run: (when) => {
          if (this.opts.guitar) void playStep(step, when, this.spb, 0.5);
          // The player at the end of the stage moves with it, whoever is holding the guitar.
          bandBus.emit({ voice: 'guitar', when, velocity: 0.7 });
        },
      });
    }
    out.sort((x, y) => x.beat - y.beat);
    this.made.set(key, out);
    return out;
  }

  private plan(): void {
    const { bar: long } = this;
    const at = this.nextAt;
    const place = (this.first + this.nextBar) % this.bars;
    // They land at the end of the round. In a long one, at the end of a line of four.
    const line = this.bars > 8 ? 4 : this.bars;
    if (this.ending && this.nextBar > 0 && place % line === 0) {
      this.land(at);
      return;
    }
    const feels = feelsFor(timeOf(this.round));
    const feel = feels.includes(this.opts.feel) ? this.opts.feel : feels[0];
    const spb = this.spb;
    const alone = this.into < 0;
    const cycle = 2 * this.phrase;
    // Phrases are counted from the top of the round everybody came in on. Until then the drummer plays from the lighter one.
    const since = this.into + ((this.first + this.full) % this.bars);
    const sounds = this.sounds(feel, alone ? 0 : Math.floor(since / cycle));
    const from = (alone ? this.phrase + place : since % cycle) * long;
    const leads = alone && this.into === -1;
    const closes = this.ending && (place + 1) % line === 0;
    let tapped = false;
    for (const e of sounds) {
      if (e.beat < from - 1e-6 || e.beat >= from + long - 1e-6) continue;
      tapped ||= e.voice === 'rim';
      const drum = e.voice !== 'bass' && e.voice !== 'guitar';
      if (alone && !TIME.includes(e.voice)) continue;
      // The drummer's hands are busy with the fill.
      if ((leads || closes) && drum && e.voice !== 'kick' && e.beat - from >= long - FILL_BEATS - 1e-6) continue;
      this.put(at + (e.beat - from) * spb, e.run);
    }
    if (alone && !tapped) for (const beat of backbeats(timeOf(this.round))) if (!leads || beat < long - FILL_BEATS) this.put(at + beat * spb, (t) => band.play('rim', t, TAP));
    if (leads || closes) for (const [beat, voice, v] of FILL) this.put(at + (long - FILL_BEATS + beat) * spb, (t) => band.play(voice, t, v));
    // A crash to say they are here, where the arrangement has none of its own.
    if (this.into === 0 && since % this.phrase !== 0) this.put(at, (t) => band.play('crash', t, 0.8));
    const lead = this.opts.lead?.(this.nextBar, place) ?? [];
    for (const n of lead) {
      this.put(at + n.beat * spb, (t) => {
        guitar.pluck(n.midi, t, { velocity: 0.95, string: n.string, seconds: Math.max(0.3, n.beats * spb * 1.15) });
        this.tell(t, () => this.opts.onLead?.(n));
      });
    }
    const bar = this.nextBar;
    this.put(at, (t) => this.tell(t, () => this.opts.onBar?.(bar, place)));
    this.plans.push({ bar, place, at, spb });
    if (this.plans.length > 24) this.plans.shift();
    this.nextAt = at + long * spb;
    this.nextBar++;
  }

  private tell(when: number, fn: () => void): void {
    const t = setTimeout(
      () => {
        this.later.delete(t);
        fn();
      },
      Math.max(0, (when - guitar.now()) * 1000),
    );
    this.later.add(t);
  }

  private land(at: number): void {
    const chord = this.round.chords[0];
    const time = timeOf(this.round);
    const once = this.round.per === 4 ? 'D.......' : 'D.....';
    this.landed = at;
    // The bass lands on the note it has started every round from.
    const home = arrange(parseScore({ time, tempo: this.round.bpm, chart: `${chord} | ${chord}`, strum: once }), { feel: feelsFor(time)[0] }).hits.find((h) => h.voice === 'bass');
    this.put(at, (t) => {
      band.play('kick', t, 1);
      band.play('crash', t, 0.95);
      if (home?.midi !== undefined) band.play('bass', t, 0.95, home.midi, 4 * this.spb);
      if (this.opts.guitar) {
        const s = parseScore({ time, tempo: this.round.bpm, chart: chord, strum: once });
        void playStep(s.steps[0], t, this.spb, 0.7);
      }
      this.tell(t, () => this.opts.onLand?.());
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

/** Where people clap along: on two and four, on two and three of a waltz, and halfway through a bar of six eight. */
function backbeats(time: TimeSig): number[] {
  if (isCompound(time)) return [1.5];
  return time[0] === 3 ? [1, 2] : [1, 3];
}

/** The drummer's way of saying that something is coming: the last beats of a bar, counted from where they start. */
const FILL_BEATS = 2;
const FILL: Array<[number, 'snare' | 'tom', number]> = [
  [0, 'snare', 0.62],
  [0.5, 'snare', 0.56],
  [1, 'tom', 0.76],
  [1.5, 'tom', 0.84],
];
