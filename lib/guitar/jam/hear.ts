/**
 * Hearing somebody strum a round of chords, as they do it.
 *
 * Two things listen at once. The detector that follows a lesson says exactly
 * when each strum came. The ear that writes out records says what chord was
 * sounding, and it hears a chord better with the sound around it, so the
 * last several seconds are listened to over and over as new strums come in,
 * and what was made of a strum at first is put right by what comes after it.
 */

import { CHORD_CLASSES, earWeights, hearChords, type Weights } from '../ear/net';
import { chromaOf, toEarRate, type Pace } from '../ear/chroma';
import { guitar } from '../audio/engine';
import { speaking } from '../audio/speech';
import { strikeBus, type StrikeInput } from '../input/bus';
import { listener } from '../input/listen';
import { CHORDS, chordSpans, findRound, type HeardRound, type Prior, type Span, type Struck } from './round';

/** How much of the sound is listened to each time, and how much is kept, in seconds. */
const LISTEN = 7;
const KEEP = 10;
/** A strum has said what it has to say after this long. */
const RING = 1.2;
/** And has said enough to name a chord after this long. */
const SPOKEN = 0.34;
/** Two strikes closer than this are one strum. */
const SAME = 0.13;
/** Softer than this is a hand on the strings and not a strum. */
const SOFT = 0.16;

export interface JamHeard {
  strums: number;
  /** The chords gone through, in order, each with how many strums it has had. */
  chords: Array<{ chord: number; strums: number }>;
  round: HeardRound | null;
}

interface Taken extends Struck {
  odds: Float64Array;
  /** How much of its ring has been listened to, in seconds. 0 while nothing has. */
  read: number;
}

/** What the ear makes of a stretch of sound, brought to one level first, a quiet guitar like a loud one. */
export async function readSound(samples: Float32Array, rate: number, w: Weights, pace?: Pace): Promise<{ n: number; hop: number; chords: Float32Array }> {
  const low = toEarRate(samples, rate);
  const own = low.samples === samples ? samples.slice() : low.samples;
  let sum = 0;
  for (let i = 0; i < own.length; i++) sum += own[i] * own[i];
  const gain = 0.12 / Math.max(1e-6, Math.sqrt(sum / own.length));
  for (let i = 0; i < own.length; i++) own[i] *= gain;
  return hearChords(await chromaOf(own, low.rate, { pace }), w, pace);
}

/** The average of what was made of the sound between two times, or null where that is no time at all. */
export function oddsBetween(view: { n: number; hop: number; chords: Float32Array }, from: number, to: number): Float64Array | null {
  const out = new Float64Array(CHORDS);
  let n = 0;
  for (let k = Math.max(0, Math.ceil(from / view.hop)); k <= Math.floor(to / view.hop) && k < view.n; k++) {
    n++;
    for (let c = 0; c < CHORDS; c++) out[c] += view.chords[k * CHORD_CLASSES + c];
  }
  if (n === 0) return null;
  for (let c = 0; c < CHORDS; c++) out[c] /= n;
  return out;
}

/** Let the screen draw between slices of work. */
function breather(): Pace {
  let last = performance.now();
  return {
    tick: () => {
      if (performance.now() - last < 7) return undefined;
      return new Promise<void>((r) => setTimeout(r, 0)).then(() => {
        last = performance.now();
      });
    },
  };
}

export class JamEar {
  private strums: Taken[] = [];
  private weights: Weights | null = null;
  private off: Array<() => void> = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private busy = false;
  private running = false;

  constructor(
    private readonly prior: Prior,
    private readonly onHeard: (h: JamHeard) => void,
    /** Told the moment a strum comes, before anything is known of its chord. */
    private readonly onStrum?: (strength: number) => void,
  ) {}

  async start(): Promise<void> {
    this.stop();
    this.running = true;
    this.strums = [];
    this.off.push(listener.keepSound(KEEP), strikeBus.subscribe((s) => this.take(s)));
    this.timer = setInterval(() => void this.listen(), 180);
    this.weights = await earWeights();
  }

  stop(): void {
    this.running = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.off.forEach((f) => f());
    this.off = [];
  }

  /** Forget everything and listen afresh. */
  again(): void {
    this.strums = [];
    this.onHeard({ strums: 0, chords: [], round: null });
  }

  /** The round as far as it can be told now, for a player who says to come in. */
  call(): HeardRound | null {
    return findRound(this.heard, guitar.now(), { call: true, prior: this.prior });
  }

  private take(s: StrikeInput): void {
    // The app's own voice is not somebody playing.
    if (!this.running || s.strength < SOFT || s.chroma.length !== 12 || speaking()) return;
    const last = this.strums[this.strums.length - 1];
    if (last && s.time - last.time < SAME) return;
    // After a long silence it is a new try.
    if (last && s.time - last.time > 12) this.strums = [];
    this.strums.push({ time: s.time, odds: new Float64Array(CHORDS), read: 0 });
    if (this.strums.length > 160) this.strums.shift();
    this.onStrum?.(s.strength);
  }

  private get heard(): Struck[] {
    return this.strums.filter((s) => s.read > 0);
  }

  private async listen(): Promise<void> {
    const w = this.weights;
    if (!w || this.busy || !this.running) return;
    const now = guitar.now();
    // Is there a strum with something new to say?
    const news = this.strums.some((s, i) => {
      const rang = Math.min(RING, (this.strums[i + 1]?.time ?? now) - s.time);
      return rang >= SPOKEN && (s.read === 0 || (s.read < 0.8 && rang - s.read > 0.4));
    });
    if (!news) return;
    const sound = listener.soundSince(now - LISTEN);
    if (!sound || sound.samples.length < sound.rate * 0.4) return;
    this.busy = true;
    try {
      const view = await readSound(sound.samples, sound.rate, w, breather());
      const until = sound.time + sound.samples.length / sound.rate;
      const from = sound.time;
      this.strums.forEach((s, i) => {
        // The first moments of the stretch are heard without what came before them, so what was made of them last time stands.
        if (s.time < from + (s.read > 0 ? 1.2 : 0) || s.time > until - SPOKEN + 0.02) return;
        const end = Math.min(this.strums[i + 1]?.time ?? Infinity, s.time + RING, until);
        const odds = oddsBetween(view, s.time + 0.04 - from, end - from);
        if (!odds) return;
        s.odds = odds;
        s.read = Math.max(0.01, end - s.time);
      });
    } catch {
      /* the next time round will do */
    }
    this.busy = false;
    if (!this.running) return;
    const strums = this.heard;
    const spans: Span[] = chordSpans(strums, this.prior);
    const last = strums[strums.length - 1];
    this.onHeard({
      strums: this.strums.length,
      chords: spans.map((s) => ({ chord: s.chord, strums: s.to - s.from })),
      round: last ? findRound(strums, Math.min(guitar.now(), last.time + RING), { prior: this.prior }) : null,
    });
  }
}
