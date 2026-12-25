/**
 * Hears piano notes in a microphone signal.
 *
 * The method has two parts. A fast detector finds the instant something new
 * is struck (a rise in energy across the spectrum). Then a slower, finer
 * analysis compares the sound just after that instant with the sound just
 * before it, so notes that were already ringing drop out and only the newly
 * struck notes remain. Each candidate note is scored by how much of the new
 * sound its series of harmonics accounts for.
 *
 * When the caller says which notes the music expects, those are checked
 * first. That is far more reliable than transcribing blind, and it is the
 * normal case in lessons and pieces.
 *
 * The app's own metronome reaches the microphone as well, often louder than
 * the piano. Its click is pitched between two piano keys, so it can be
 * recognised, kept from starting an analysis of its own, and left out of
 * the sound a struck note is judged by.
 *
 * Music that the app plays along is taken out of the sound before anything
 * else happens (see echo.ts), when the caller hands over what was played.
 *
 * Few pianos stand exactly at concert pitch, and an old one can be a whole key
 * low. Where the piano stands is learned from every strike and followed.
 */

import { ECHO_HOP, EchoCanceller } from './echo';
import { FFT, hann } from './fft';

export interface Detected {
  midi: number;
  /** Onset time, on the same clock as the times given to process(). */
  time: number;
  /** Rough loudness from 0 to 1. */
  strength: number;
  /** True when the note was accepted because the music expected it. */
  assisted: boolean;
}

export interface TrackerOptions {
  minMidi?: number;
  maxMidi?: number;
}

export interface TrackerDebug {
  stage: 'fast' | 'slow';
  time: number;
  peaks: number;
  crest: number;
  /** Share of the sound after the onset that was not there before it. */
  novelty: number;
  /** How many times more of the app's own sound began at that moment than of any other. */
  ours: number;
  /** Share of what is new that is new in the microphone's own sound as well, before anything was taken out. */
  real: number;
  best: number;
  bestScore: number;
  share: number;
  completeness: number;
  accepted: number[];
  restrike: boolean;
  /** Strongest peaks as "Hz:dB", for tuning. */
  top?: string;
}

const FLUX_N = 512;
const FLUX_HOP = 128;
const WIN = 2048;
const FFT_N = 4096;
/** The analysis window starts just after the strike, so its fade in mutes the hammer thump. */
const POST_OFFSET = 48;
const GUARD = 64;
const RING = 32768;
const F_MAX = 6000;
const F_MIN = 45;
const MAX_PEAKS = 70;
const MAX_NOTES = 6;
const TOL_CENTS = 32;
/** The two lowest harmonics of a string wander further than the rest in the first moment, by this many hertz. */
const TOL_LOW_HZ = 7;
/** Below this key that is more than the step to the next one, and the knock of a key would pass for a low note. There it does not go for a note that nothing speaks for but the sound. */
const TOL_LOW_FROM = 48;
/** How far from a harmonic of a note that was heard a sound may lie and still be taken for that note's. */
const COVER_CENTS = 45;
/** Where a piano that was never heard is taken to be, in cents from concert pitch, before the nearest key is chosen. */
const FIRST_GUESS = -18;
/** After this many right notes the tuning is no longer in question. */
const PROVEN = 5;
/** A piano this far from concert pitch, in cents, may first have been taken for its neighbour. */
const BETWEEN = [-80, 35];
/** The highest key of a piano. Above `maxMidi` a note is only looked for when the music asks for it. */
const TOP_KEY = 108;
/** The share of the app's own sound that is taken to be left when it has been taken out. */
const REMAINS = 0.2;
/** A note is what is left of the app's own when the app was this many times louder in the same places. */
const LEFTOVER = 1;
/** And this many times, for a note the music asks for. */
const LEFTOVER_ASKED = 3;
/** Where this many times more of the app's own sound began than of any other, as when its click is heard, nobody else struck a key. */
const OURS = 10;
/** Music that waits only goes on once the learner has played, so there even this much of the app's own sound in a strike says that it was the app's. */
const OURS_WAITING = 0.4;
/** What is new must be new in the microphone's own sound too, by at least this share of it. Taking out what is not known well yet can leave a ghost that never sounded. */
const GHOST = 0.03;
/** And this share for a note that the music did not ask for. */
const GHOST_UNASKED = 0.25;
/** A note only seems to begin where the app has just let one go: less than this share of it is new in the microphone's own sound, */
const LET_GO_NEW = 0.3;
/** and the app's own sound in the same places has fallen by at least this share of it. */
const LET_GO_FELL = 0.7;
/** How long the app's loudest moment is held against it, in seconds, when it is asked how loud it is beside the piano. */
const HOLD_S = 3;
/** Strikes to go by before that is answered. */
const ENOUGH = 6;
const H_FULL = 20;
const MIN_GAP_S = 0.05;
/**
 * A soft key makes little of a rise while other sound still rings. With a beat, down to this share of what a strike
 * usually needs will do. Music that waits asks for the same note until it comes, so sooner or later chance would
 * answer for the learner. There a strike has to be clear.
 */
const FAINT = 0.8;
/** But only where the sound rose by this much, as a logarithm, at the first harmonics of a note that was due just then. */
const ROSE = 0.9;
/** How many steps of the onset detector are kept to look back on. */
const FLUX_KEPT = 8;
const DEDUPE_S = 0.18;
/** Notes the music did not ask for are checked again this much later, to see that they ring on. */
const CONFIRM_S = 0.06;
/** Onsets this close together are one event, such as a chord whose notes land slightly apart. */
const GROUP_GAP_S = 0.1;
const GROUP_MAX_S = 0.3;
/** Share of the new sound that must sit on the click for an onset to count as a click. */
const CLICK_SHARE = 0.65;
/** A click spreads a little beyond the band that is blanked. This allows for the rest. */
const CLICK_SKIRT = 1.25;
/** Semitone distances to the 2nd through 8th harmonics. */
const HARMONIC_STEPS = [12, 19, 24, 28, 31, 34, 36];
const HARMONIC_NUMBER: Record<number, number> = { 12: 2, 19: 3, 24: 4, 28: 5, 31: 6, 34: 7, 36: 8 };

interface Peak {
  f: number;
  a: number;
}

interface NoteScore {
  score: number;
  /** Share of the harmonics a note of this register should show that are present. */
  completeness: number;
  /** Sum of the matched peak values, unweighted. */
  explained: number;
  /** Peak index for each harmonic, or -1. */
  matched: number[];
  f1: number;
  /** Amplitude of the strongest matched partial. */
  maxA: number;
  /** Sum of matched peak amplitudes, uncompressed. */
  loud: number;
  /** Which partial is the strongest, counting from 1. */
  strongest: number;
}

/** What the app itself was playing before a strike and after it, and the microphone's sound with that still in it. */
interface Around {
  ownPre: Float32Array;
  ownPost: Float32Array;
  micPre: Float32Array;
  micPost: Float32Array;
}

function around(): Around {
  const empty = () => new Float32Array(FFT_N / 2 + 1);
  return { ownPre: empty(), ownPost: empty(), micPre: empty(), micPost: empty() };
}

/** Bring every value down to that of the other, where the other is lower. */
function lower(a: Float32Array, b: Float32Array): void {
  for (let k = 0; k < a.length; k++) if (b[k] < a[k]) a[k] = b[k];
}

/** Semitone distances at which a note can seem to sound below another: an octave, a twelfth and two octaves. */
const SHADOW_STEPS = [12, 19, 24];

/** Whether what was heard on this key can come from one of these notes: an overtone of it, or a shadow beneath it. */
export function comesFrom(midi: number, notes: readonly number[]): boolean {
  return notes.some((n) => HARMONIC_STEPS.includes(midi - n) || SHADOW_STEPS.includes(n - midi));
}

/** Typical string stiffness of a piano, which stretches the upper harmonics. */
function inharmonicity(midi: number): number {
  return midi >= 36 ? 7e-5 * Math.pow(2, (midi - 36) / 8.5) : 7e-5 * Math.pow(2, (36 - midi) / 12);
}

/** How many harmonics a note in this register reliably shows. High notes have few. */
function expectedHarmonics(midi: number): number {
  if (midi < 54) return 8;
  if (midi < 66) return 6;
  if (midi < 72) return 5;
  if (midi < 78) return 4;
  if (midi < 84) return 3;
  return 2;
}

/** The same place between two keys, as the number of cents nearest to `about`. */
function nearestTo(cents: number, about: number): number {
  return about + ((((cents - about + 50) % 100) + 100) % 100) - 50;
}

/** How much each peak counts. Loud ones count for more, but not by as much as they are louder. */
function strengths(peaks: Peak[]): Float32Array {
  return Float32Array.from(peaks, (p) => Math.pow(p.a, 0.6));
}

function lowpassTaps(count: number, cutoff: number): Float32Array {
  const h = new Float32Array(count);
  const mid = (count - 1) / 2;
  let sum = 0;
  for (let i = 0; i < count; i++) {
    const x = i - mid;
    const sinc = x === 0 ? 1 : Math.sin(2 * Math.PI * cutoff * x) / (2 * Math.PI * cutoff * x);
    const win = 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (count - 1));
    h[i] = 2 * cutoff * sinc * win;
    sum += h[i];
  }
  for (let i = 0; i < count; i++) h[i] /= sum;
  return h;
}

export class PitchTracker {
  /** Notes the music expects next, used to settle close calls. */
  expected: ReadonlySet<number> | null = null;
  /** With a beat, the notes that were due around a moment. A strike is only judged a tenth of a second after it, when the music has gone on. */
  expectedAt: ((time: number) => ReadonlySet<number> | null) | null = null;
  /** How far the piano sits from concert pitch, learned as notes are heard. */
  tuningCents = 0;
  /** Input level of the latest block in dBFS, for a level meter. */
  levelDb = -100;
  /** Ignore anything struck before this time (used while the app itself plays). */
  suppressUntil = -Infinity;
  /**
   * Pitches of the app's own metronome click, which reaches the microphone
   * too. Each sits between two piano keys, where no string sounds, and that
   * is how a click is told from a strike.
   */
  clicks: number[] | null = null;
  /** Optional hook for tests and tuning. */
  debug: ((info: TrackerDebug) => void) | null = null;

  readonly rate: number;
  private readonly decimate: number;
  private readonly taps: Float32Array;
  private readonly micSide: { tail: Float32Array; phase: number };
  private readonly ownSide: { tail: Float32Array; phase: number };
  /** Samples taken in, which may be a few more than have been written where they are read. */
  private pushed = 0;

  private readonly ring = new Float32Array(RING);
  /** What was taken out of the sound as the app's own, beside it. */
  private readonly echoRing = new Float32Array(RING);
  private count = 0;
  /** Learns how the app's own sound comes back in, from the first time it is told what the app plays. */
  echo: EchoCanceller | null = null;
  private waiting = 0;
  /** The loudest the app was just now, and how much louder than each of the learner's last strikes, in decibels. */
  private ownPeak = 0;
  private louder: number[] = [];
  private readonly micHop = new Float32Array(ECHO_HOP);
  private readonly ownHop = new Float32Array(ECHO_HOP);
  private readonly cleanHop = new Float32Array(ECHO_HOP);
  private readonly echoHop = new Float32Array(ECHO_HOP);
  private readonly echoMag = new Float32Array(FFT_N / 2 + 1);
  /** For the first look at a strike and for the second. */
  private readonly first = around();
  private readonly second = around();
  private blockStartIndex = 0;
  private blockStartTime = 0;

  private readonly fluxFft = new FFT(FLUX_N);
  private readonly fluxWin = hann(FLUX_N);
  private readonly fluxBuf = new Float32Array(FLUX_N);
  private readonly fluxMag = new Float32Array(FLUX_N / 2 + 1);
  private readonly fluxHist: Float32Array[] = [];
  private fluxEnd = FLUX_N;
  private readonly flux: number[] = [];
  private readonly fluxEnds: number[] = [];
  private lastOnsetIndex = -Infinity;
  /** Recent onsets that were clear strikes, and not clicks. */
  private readonly strikes: number[] = [];
  private readonly clickNow = new Float32Array(FLUX_N / 2 + 1);
  private readonly clickWas = new Float32Array(FLUX_N / 2 + 1);
  /** The sound just before the latest click, the app's own part of it, the plain microphone, and where that click began. */
  private readonly clickPre = new Float32Array(FFT_N / 2 + 1);
  private readonly clickOwn = new Float32Array(FFT_N / 2 + 1);
  private readonly clickMic = new Float32Array(FFT_N / 2 + 1);
  private clickPreAt = -Infinity;
  /** Bin ranges, as start and end pairs, that hold a click in the spectrum now being read. */
  private readonly clickBands: number[] = [];

  private readonly fft = new FFT(FFT_N);
  private readonly win = hann(WIN);
  private readonly seg = new Float32Array(WIN);
  private readonly post = new Float32Array(FFT_N / 2 + 1);
  private readonly diff = new Float32Array(FFT_N / 2 + 1);
  private readonly groupPre = new Float32Array(FFT_N / 2 + 1);
  private readonly justBefore = new Float32Array(FFT_N / 2 + 1);
  private groupStart = -Infinity;
  private groupLast = -Infinity;

  private jobs: Array<{ onset: number; due: number; click: boolean; faint: boolean }> = [];
  private slow: Array<{
    onset: number;
    click: boolean;
    time: number;
    /** When the strike was noticed, which is later than it began if it came with a click. */
    noticed: number;
    strength: number;
    due: number;
    lateStart: number;
    novelty: number;
    newEnergy: number;
    ours: number;
    real: number;
    ownStrike: boolean;
    sameGroup: boolean;
    post: Float32Array;
    pre: Float32Array;
    ownPre: Float32Array;
    micPre: Float32Array;
  }> = [];
  private readonly late = new Float32Array(FFT_N / 2 + 1);
  /** Where the peaks of the last strikes lie between two keys, as a direction on a circle of one semitone. */
  private readonly lean = [0, 0];
  /** Where the piano stands has been heard, or was known from the start. */
  tuned = false;
  private away = 0;
  /** By which step the last notes came back wrong, where that says the piano is a key away from where it was thought to be. */
  private offBy = 0;
  /** Strikes that brought a note that was asked for, since the tuning was last in question. */
  private right = 0;
  private lastEmit = new Map<number, number>();
  private recent: Array<{ midi: number; time: number; score: number }> = [];
  private readonly minMidi: number;
  private readonly maxMidi: number;

  /** Onset sample indexes found so far, kept for tests and tuning. */
  readonly onsetLog: number[] = [];

  constructor(sampleRate: number, opts: TrackerOptions = {}) {
    this.decimate = sampleRate > 32000 ? 2 : 1;
    this.rate = sampleRate / this.decimate;
    this.taps = lowpassTaps(31, 0.22);
    this.micSide = { tail: new Float32Array(this.taps.length - 1), phase: 0 };
    this.ownSide = { tail: new Float32Array(this.taps.length - 1), phase: 0 };
    this.minMidi = opts.minMidi ?? 28;
    this.maxMidi = opts.maxMidi ?? 98;
    for (let i = 0; i < FLUX_KEPT; i++) this.fluxHist.push(new Float32Array(FLUX_N / 2 + 1));
  }

  /** Feed a block of samples. `startTime` is the clock time of its first sample. */
  process(samples: Float32Array, startTime: number, own: Float32Array | null = null): Detected[] {
    let sumSq = 0;
    for (let i = 0; i < samples.length; i++) sumSq += samples[i] * samples[i];
    this.levelDb = 10 * Math.log10(sumSq / Math.max(1, samples.length) + 1e-12);

    this.blockStartIndex = this.pushed;
    this.blockStartTime = startTime;
    this.push(samples, own);

    const out: Detected[] = [];
    while (this.count >= this.fluxEnd) {
      const found = this.fluxStep(this.fluxEnd);
      if (found !== null) {
        this.onsetLog.push(found.onset);
        // A click waits a little longer, until it is known whether a strike followed it.
        const wait = found.click ? Math.max(POST_OFFSET + WIN, Math.round(GROUP_GAP_S * this.rate) + 5 * FLUX_HOP) : POST_OFFSET + WIN;
        this.jobs.push({ onset: found.onset, due: found.onset + wait, click: found.click, faint: found.faint });
      }
      this.fluxEnd += FLUX_HOP;
    }
    while (this.jobs.length > 0 && this.jobs[0].due <= this.count) {
      const job = this.jobs.shift()!;
      const last = this.groupLast;
      const heard = out.length;
      this.analyse(job, out);
      // A faint strike that brought nothing leaves no trace, so a real one right after it is not taken for its second half.
      if (job.faint && out.length === heard) this.groupLast = last;
    }
    while (this.slow.length > 0 && this.slow[0].due <= this.count) {
      this.analyseSlow(this.slow.shift()!, out);
    }
    return out;
  }

  /** How much louder the app's own sound is at the microphone than the learner's playing, in decibels. Null until a few strikes have told. */
  get over(): number | null {
    if (this.louder.length < ENOUGH) return null;
    const sorted = this.louder.slice().sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  }

  /** The app plays louder or softer from here on, so what was measured is out of date. */
  measureAgain(): void {
    this.louder = [];
    this.ownPeak = 0;
  }

  /** What the music asks for of a strike at this moment. */
  private wanted(time: number): ReadonlySet<number> | null {
    return this.expectedAt ? this.expectedAt(time) : this.expected;
  }

  private timeOfIndex(index: number): number {
    return this.blockStartTime + (index - this.blockStartIndex) / this.rate;
  }

  /** Take a block in at half the rate, without what the app itself was playing. */
  private push(samples: Float32Array, own: Float32Array | null): void {
    const mic = this.halve(samples, this.micSide);
    this.pushed += mic.length;
    if (!own && this.waiting === 0 && !this.echo) {
      for (let i = 0; i < mic.length; i++) this.store(mic[i], 0);
      return;
    }
    if (!this.echo) this.echo = new EchoCanceller(this.rate);
    const ours = own ? this.halve(own, this.ownSide) : new Float32Array(mic.length);
    for (let i = 0; i < mic.length; i++) {
      this.micHop[this.waiting] = mic[i];
      this.ownHop[this.waiting] = ours[i];
      if (++this.waiting < ECHO_HOP) continue;
      this.waiting = 0;
      this.echo.process(this.micHop, this.ownHop, this.cleanHop, this.echoHop);
      let sum = 0;
      for (let j = 0; j < ECHO_HOP; j++) {
        this.store(this.cleanHop[j], this.echoHop[j]);
        sum += this.echoHop[j] * this.echoHop[j];
      }
      this.ownPeak = Math.max(Math.sqrt(sum / ECHO_HOP), this.ownPeak * Math.exp(-ECHO_HOP / (HOLD_S * this.rate)));
    }
  }

  private store(clean: number, echo: number): void {
    this.ring[this.count % RING] = clean;
    this.echoRing[this.count % RING] = echo;
    this.count++;
  }

  private halve(samples: Float32Array, side: { tail: Float32Array; phase: number }): Float32Array {
    if (this.decimate === 1) return samples;
    const taps = this.taps;
    const tl = side.tail.length;
    const tmp = new Float32Array(tl + samples.length);
    tmp.set(side.tail, 0);
    tmp.set(samples, tl);
    const out = new Float32Array(Math.ceil((samples.length - side.phase) / 2));
    let i = side.phase;
    for (let n = 0; i < samples.length; i += 2, n++) {
      let acc = 0;
      for (let j = 0; j < taps.length; j++) acc += taps[j] * tmp[i + j];
      out[n] = acc;
    }
    side.phase = i - samples.length;
    side.tail = tmp.slice(tmp.length - tl);
    return out;
  }

  private read(start: number, dest: Float32Array, window: Float32Array): void {
    for (let i = 0; i < dest.length; i++) {
      const idx = start + i;
      dest[i] = idx < 0 || idx >= this.count ? 0 : this.ring[((idx % RING) + RING) % RING] * window[i];
    }
  }

  // ----------------------------------------------------------------- onsets

  /** One step of the fast onset detector. Returns an onset sample index, or null. */
  private fluxStep(end: number): { onset: number; click: boolean; faint: boolean } | null {
    this.read(end - FLUX_N, this.fluxBuf, this.fluxWin);
    this.fluxFft.magnitudes(this.fluxBuf, this.fluxMag);
    const binHz = this.rate / FLUX_N;
    const k0 = Math.max(1, Math.ceil(70 / binHz));
    const k1 = Math.min(FLUX_N / 2, Math.floor(5000 / binHz));
    const cur = this.fluxHist.shift()!;
    const ref = this.fluxHist[FLUX_KEPT - 3];
    let sum = 0;
    const norm = 4 / FLUX_N;
    for (let k = k0; k <= k1; k++) {
      const y = Math.log(1 + 1500 * this.fluxMag[k] * norm);
      cur[k] = y;
      const d = y - ref[k];
      if (d > 0) sum += d;
    }
    this.fluxHist.push(cur);
    this.flux.push(sum);
    this.fluxEnds.push(end);
    if (this.flux.length > 80) {
      this.flux.shift();
      this.fluxEnds.shift();
    }

    // Decide about the frame two steps back, so we can see both sides of a peak.
    const n = this.flux.length;
    const c = n - 3;
    if (c < 4) return null;
    const v = this.flux[c];
    if (v < this.flux[c - 1] || v < this.flux[c - 2] || v <= this.flux[c + 1] || v <= this.flux[c + 2]) return null;
    // Compare with the recent typical level, leaving out the frames near the peak.
    const recent = this.flux.slice(Math.max(0, c - 44), Math.max(0, c - 3)).sort((a, b) => a - b);
    const median = recent.length > 0 ? recent[Math.floor(recent.length / 2)] : 0;
    const threshold = 4 + 2 * median;
    const faint = v < threshold;
    if (v < FAINT * threshold) return null;
    const onset = this.fluxEnds[c] - Math.round(FLUX_HOP * 2.5);
    if (onset - this.lastOnsetIndex < MIN_GAP_S * this.rate) return null;
    if (faint && !this.dueRose(onset)) return null;
    // The app's own click is not a strike, so it must not hide one that follows it closely.
    const click = this.clicks !== null && this.isClick(onset);
    // Nor must a faint one, which may be nothing.
    if (!click && !faint) {
      this.lastOnsetIndex = onset;
      this.strikes.push(onset);
      if (this.strikes.length > 8) this.strikes.shift();
    }
    return { onset, click, faint };
  }

  /** Whether the sound has just risen at the first harmonics, taken together, of a note that was due at this moment. */
  private dueRose(onset: number): boolean {
    const due = this.expectedAt?.(this.timeOfIndex(onset));
    if (!due) return false;
    const binHz = this.rate / FLUX_N;
    return Array.from(due).some((midi) => {
      if (midi < this.minMidi || midi > TOP_KEY) return false;
      const f0 = this.noteFreq(midi);
      for (let i = FLUX_KEPT - 4; i < FLUX_KEPT; i++) {
        const now = this.fluxHist[i];
        const was = this.fluxHist[i - 3];
        let sum = 0;
        let n = 0;
        for (let h = 1; h <= 6 && h * f0 < 4500; h++, n++) {
          const k = Math.round((h * f0) / binHz);
          sum += Math.max(0, now[k - 1] - was[k - 1], now[k] - was[k], now[k + 1] - was[k + 1]);
        }
        if (n > 0 && sum >= ROSE * n) return true;
      }
      return false;
    });
  }

  /** Is the sound that begins here the app's own click, and little else? */
  private isClick(onset: number): boolean {
    const clicks = this.clicks;
    if (!clicks) return false;
    // The 23 ms around the onset, against the 23 ms before them.
    const start = onset - FLUX_HOP;
    this.read(start, this.fluxBuf, this.fluxWin);
    this.fluxFft.magnitudes(this.fluxBuf, this.clickNow);
    this.read(start - FLUX_N, this.fluxBuf, this.fluxWin);
    this.fluxFft.magnitudes(this.fluxBuf, this.clickWas);
    const binHz = this.rate / FLUX_N;
    const k0 = Math.max(1, Math.ceil(70 / binHz));
    const k1 = Math.min(FLUX_N / 2 - 1, Math.floor(F_MAX / binHz));
    const rise = this.clickNow;
    let total = 0;
    for (let k = k0; k <= k1; k++) {
      const d = rise[k] - this.clickWas[k];
      rise[k] = d > 0 ? d : 0;
      total += rise[k] * rise[k];
    }
    if (total <= 0) return false;
    for (const fc of clicks) {
      const kc = fc / binHz;
      const lo = Math.max(k0 + 1, Math.round(kc - 3));
      const hi = Math.min(k1 - 1, Math.round(kc + 3));
      let band = 0;
      let kp = lo;
      for (let k = lo; k <= hi; k++) {
        band += rise[k] * rise[k];
        if (rise[k] > rise[kp]) kp = k;
      }
      // Most of what is new sits at the click, and its peak is on the click's pitch.
      if (band < CLICK_SHARE * total) continue;
      const a = rise[kp - 1];
      const b = rise[kp];
      const c = rise[kp + 1];
      const denom = a - 2 * b + c;
      const shift = denom === 0 ? 0 : Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / denom));
      if (Math.abs((kp + shift) * binHz - fc) <= 14) return true;
    }
    return false;
  }

  /**
   * Find the app's click in a spectrum of new sound, so it cannot pass for
   * part of a note or drown a soft one. The bins it covers are noted for the
   * peak finder to pass over. Returns the energy they hold.
   */
  private findClicks(diff: Float32Array): number {
    this.clickBands.length = 0;
    const clicks = this.clicks;
    if (!clicks) return 0;
    const binHz = this.rate / FFT_N;
    const reach = Math.round(45 / binHz);
    const half = Math.round(75 / binHz);
    let energy = 0;
    for (const fc of clicks) {
      const kc = Math.round(fc / binHz);
      if (kc + half >= diff.length - 1 || kc - half < 1) continue;
      let kp = kc;
      for (let k = kc - reach; k <= kc + reach; k++) if (diff[k] > diff[kp]) kp = k;
      const top = diff[kp];
      // A lone bump right on the click's pitch. A string never sounds there.
      if (top < 1.5e-4 || Math.abs(kp - kc) * binHz > 12) continue;
      if (diff[kp - reach] > 0.75 * top || diff[kp + reach] > 0.75 * top) continue;
      for (let k = kp - half; k <= kp + half; k++) energy += diff[k] * diff[k];
      this.clickBands.push(kp - half, kp + half);
    }
    return energy;
  }

  // --------------------------------------------------------------- analysis

  private spectrum(start: number, out: Float32Array): number {
    this.read(start, this.seg, this.win);
    let sumSq = 0;
    for (let i = 0; i < WIN; i++) sumSq += this.seg[i] * this.seg[i];
    this.fft.magnitudes(this.seg, out);
    const norm = 4 / WIN;
    for (let k = 0; k < out.length; k++) out[k] *= norm;
    if (this.echo) {
      // What the app played is never taken out to the last bit. A share of it is counted off as well.
      let any = 0;
      for (let i = 0; i < WIN; i++) {
        const idx = start + i;
        this.seg[i] = idx < 0 || idx >= this.count ? 0 : this.echoRing[((idx % RING) + RING) % RING] * this.win[i];
        any += this.seg[i] * this.seg[i];
      }
      if (any > 1e-9) {
        this.fft.magnitudes(this.seg, this.echoMag);
        for (let k = 0; k < out.length; k++) {
          this.echoMag[k] *= norm;
          out[k] = Math.max(0, out[k] - REMAINS * this.echoMag[k]);
        }
      } else this.echoMag.fill(0);
    }
    return Math.sqrt(sumSq / WIN);
  }

  /** Peaks of a spectrum. Bins in `skip` (start and end pairs) are passed over. */
  private findPeaks(spec: Float32Array, skip?: number[]): Peak[] {
    const binHz = this.rate / FFT_N;
    const k0 = Math.max(5, Math.floor(F_MIN / binHz));
    const k1 = Math.min(spec.length - 6, Math.ceil(F_MAX / binHz));
    const skipped = (k: number): boolean => {
      if (!skip) return false;
      for (let i = 0; i < skip.length; i += 2) if (k >= skip[i] && k <= skip[i + 1]) return true;
      return false;
    };
    let max = 0;
    for (let k = k0; k <= k1; k++) if (spec[k] > max && !skipped(k)) max = spec[k];
    const floor = Math.max(max * 0.03, 1.5e-4);
    const peaks: Peak[] = [];
    for (let k = k0; k <= k1; k++) {
      const v = spec[k];
      if (v < floor || skipped(k)) continue;
      if (v <= spec[k - 1] || v < spec[k + 1] || v <= spec[k - 2] || v < spec[k + 2]) continue;
      // Parabolic interpolation on a log scale gives the true peak position.
      const a = Math.log(spec[k - 1] + 1e-12);
      const b = Math.log(v);
      const c = Math.log(spec[k + 1] + 1e-12);
      const denom = a - 2 * b + c;
      const shift = denom === 0 ? 0 : (0.5 * (a - c)) / denom;
      const s = Math.max(-0.5, Math.min(0.5, shift));
      peaks.push({ f: (k + s) * binHz, a: Math.exp(b - 0.25 * (a - c) * s) });
    }
    if (peaks.length > MAX_PEAKS) {
      peaks.sort((p, q) => q.a - p.a);
      peaks.length = MAX_PEAKS;
    }
    peaks.sort((p, q) => p.f - q.f);
    return peaks;
  }

  private nearest(peaks: Peak[], f: number, tolHz: number): number {
    let lo = 0;
    let hi = peaks.length - 1;
    if (hi < 0) return -1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (peaks[mid].f < f) lo = mid + 1;
      else hi = mid;
    }
    let best = -1;
    let bestD = tolHz;
    for (const i of [lo - 1, lo]) {
      if (i < 0 || i >= peaks.length) continue;
      const d = Math.abs(peaks[i].f - f);
      if (d <= bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  private noteFreq(midi: number): number {
    return 440 * Math.pow(2, (midi - 69 + this.tuningCents / 100) / 12);
  }

  /**
   * How well a note explains the peaks. A note scores by the peak energy its
   * harmonic series accounts for, scaled down when harmonics that should be
   * there are missing. A real string always shows its own lowest harmonics,
   * which is what separates it from a phantom an octave or more below.
   */
  private scoreNote(midi: number, peaks: Peak[], vals: Float32Array, asked = false, wander = TOL_LOW_HZ): NoteScore {
    const f0 = this.noteFreq(midi);
    const b = inharmonicity(midi);
    const hMax = Math.min(H_FULL, Math.floor(F_MAX / f0));
    const hc = Math.min(hMax, expectedHarmonics(midi));
    const matched: number[] = [];
    const tolRatio = Math.pow(2, TOL_CENTS / 1200) - 1;
    let sum = 0;
    let explained = 0;
    let present = 0;
    let f1 = 0;
    let maxA = 0;
    let loud = 0;
    for (let h = 1; h <= hMax; h++) {
      const target = h * f0 * Math.sqrt(1 + b * h * h);
      const idx = this.nearest(peaks, target, Math.max(target * tolRatio, h <= 2 ? wander : 3.5));
      matched.push(idx);
      if (idx < 0) continue;
      const w = h <= 8 ? 1 : h <= 14 ? 0.7 : 0.4;
      sum += vals[idx] * w;
      explained += vals[idx];
      loud += peaks[idx].a;
      if (peaks[idx].a > maxA) maxA = peaks[idx].a;
      if (h <= hc) present++;
      if (h === 1) f1 = peaks[idx].f;
    }
    const zero: NoteScore = { score: 0, completeness: 0, explained: 0, matched, f1, maxA: 0, loud: 0, strongest: 1 };
    if (hMax < 1 || sum === 0) return zero;
    const amp = (h: number) => (matched[h - 1] >= 0 ? peaks[matched[h - 1]].a : 0);
    // A series with nearly all of its next harmonics, odd ones among them, needs no fundamental to be believed when the music asks for it.
    const longSeries = (): boolean => {
      let have = 0;
      let odd = 0;
      for (let h = 2; h <= Math.min(8, hMax); h++) {
        if (amp(h) < 0.06 * maxA) continue;
        have++;
        if (h % 2 === 1) odd++;
      }
      return have >= 5 && odd >= 2 && amp(2) >= 0.08 * maxA;
    };
    // A real string's strongest partial is always one of its first few.
    let strongest = 1;
    for (let h = 2; h <= hMax; h++) if (amp(h) > amp(strongest)) strongest = h;
    if (!asked && strongest > (midi < 36 ? 6 : 5)) return zero;
    if (midi >= 39) {
      // From the low tenor up the fundamental is one of the stronger partials.
      // Around the middle of the keyboard it can hide behind a strong second
      // harmonic, and then the second and third must both be there.
      const hasFundamental = amp(1) >= 0.1 * maxA;
      const hasNext = midi <= 72 && hMax >= 3 && amp(1) > 0 && amp(2) >= 0.1 * maxA && amp(3) >= 0.05 * maxA;
      if (!hasFundamental && !hasNext && !(asked && midi <= 66 && longSeries())) return zero;
    } else {
      // In the bass the fundamental can be faint, but its neighbours are not,
      // and a low string always shows a long run of harmonics.
      let strong = 0;
      for (let h = 1; h <= Math.min(4, hMax); h++) if (amp(h) >= 0.2 * maxA) strong++;
      if (strong < 2 && !(asked && longSeries())) return zero;
    }
    if (midi < 45) {
      let count = 0;
      for (let h = 1; h <= hMax; h++) if (matched[h - 1] >= 0) count++;
      if (count < 5) return zero;
    }
    const completeness = present / hc;
    return { score: sum * (0.3 + 0.7 * completeness), completeness, explained, matched, f1, maxA, loud, strongest };
  }

  /**
   * Does the lower note have harmonics of its own, beyond those it shares
   * with a note `step` semitones above it? A phantom below a real note has
   * none: every peak it claims belongs to the upper note.
   */
  private ownSupport(lower: NoteScore, step: number, peaks: Peak[], vals: Float32Array, lowerMidi = 60): boolean {
    const m = HARMONIC_NUMBER[step];
    if (!m) return true;
    // A bass string has a long series, so look further up it.
    const bass = lowerMidi < 45;
    const limit = Math.min(lower.matched.length, bass ? 12 : Math.max(6, 2 * m));
    let own = 0;
    let shared = 0;
    let ownCount = 0;
    let ownSlots = 0;
    let maxA = 0;
    for (let h = 1; h <= limit; h++) {
      const idx = lower.matched[h - 1];
      if (idx >= 0 && peaks[idx].a > maxA) maxA = peaks[idx].a;
    }
    for (let h = 1; h <= limit; h++) {
      const idx = lower.matched[h - 1];
      const isShared = h % m === 0;
      if (!isShared) ownSlots++;
      if (idx < 0) continue;
      if (isShared) shared += vals[idx];
      else {
        own += vals[idx];
        if (peaks[idx].a >= (bass ? 0.05 : 0.1) * maxA) ownCount++;
      }
    }
    return own >= 0.35 * shared && ownCount >= Math.ceil(0.6 * ownSlots);
  }

  /** The best scoring note, preferring a higher note over a phantom beneath it. */
  private bestNote(peaks: Peak[], vals: Float32Array, skip: (m: number) => boolean): { midi: number; s: NoteScore } | null {
    const scores = new Map<number, NoteScore>();
    let best = -1;
    let bestScore = 0;
    for (let m = this.minMidi; m <= this.maxMidi; m++) {
      if (skip(m)) continue;
      const s = this.scoreNote(m, peaks, vals, false, m < TOL_LOW_FROM ? 3.5 : TOL_LOW_HZ);
      scores.set(m, s);
      if (s.score > bestScore) {
        best = m;
        bestScore = s.score;
      }
    }
    if (best < 0) return null;
    for (let guard = 0; guard < 3; guard++) {
      const cur = scores.get(best)!;
      let moved = false;
      for (const step of HARMONIC_STEPS) {
        const upper = scores.get(best + step);
        if (!upper || upper.score < 0.5 * cur.score) continue;
        if (!this.ownSupport(cur, step, peaks, vals, best)) {
          best += step;
          moved = true;
          break;
        }
      }
      if (!moved) break;
    }
    return { midi: best, s: scores.get(best)! };
  }

  /**
   * First look, as soon as a short window after the strike is available.
   * Only the notes the music asked for are decided here, so a right note is
   * confirmed quickly. Everything else waits for the second look.
   */
  private analyse(job: { onset: number; click: boolean; faint: boolean }, out: Detected[]): void {
    const onset = job.onset;
    const noticed = this.timeOfIndex(onset);
    let time = noticed;
    const postStart = onset + POST_OFFSET;
    const postRms = this.spectrum(postStart, this.post);
    if (this.echo) this.first.ownPost.set(this.echoMag);

    // Onsets close together are one event. They share the spectrum from just
    // before the event began, so a chord whose notes land a few hundredths
    // of a second apart is still compared with what came before all of it.
    const sameGroup = onset - this.groupLast < GROUP_GAP_S * this.rate && onset - this.groupStart < GROUP_MAX_S * this.rate;
    let pre = this.groupPre;
    // A click on its own begins nothing. One that lands just after a strike
    // is simply part of that strike's moment, and is treated like the rest of it.
    const loneClick = job.click && !sameGroup;
    let afterClick = false;
    if (loneClick) {
      // Keep what was sounding just before it, for the strike that often
      // follows a moment later. That strike is heard on its own terms, not from here.
      // The end of a click can look like another one, and is still the same.
      if (onset - this.clickPreAt >= GROUP_GAP_S * this.rate) {
        this.spectrum(onset - GUARD - WIN, this.clickPre);
        this.clickOwn.set(this.echoMag);
        this.untouched(onset - GUARD - WIN, this.clickMic);
        this.clickPreAt = onset;
      }
      this.first.ownPre.set(this.clickOwn);
      this.first.micPre.set(this.clickMic);
      pre = this.clickPre;
      if (this.struckAfter(onset)) return;
    } else {
      if (!sameGroup) {
        this.spectrum(onset - GUARD - WIN, this.groupPre);
        this.first.ownPre.set(this.echoMag);
        this.untouched(onset - GUARD - WIN, this.first.micPre);
        const since = onset - this.clickPreAt;
        if (since > 0 && since < WIN + GUARD + 0.03 * this.rate && !this.strikes.some((s) => s > this.clickPreAt && s < onset)) {
          // The click is still in that stretch of sound. Where it is, what
          // was there before it began is the truer picture.
          afterClick = true;
          this.justBefore.set(this.groupPre);
          lower(this.groupPre, this.clickPre);
          lower(this.first.ownPre, this.clickOwn);
          lower(this.first.micPre, this.clickMic);
        }
        this.groupStart = onset;
      }
      this.groupLast = onset;
    }
    if (time < this.suppressUntil || postRms < 0.0012) return;

    const diff = this.diff;
    let newEnergy = 0;
    let allEnergy = 0;
    let ownEnergy = 0;
    for (let k = 0; k < diff.length; k++) {
      const d = this.post[k] - pre[k];
      diff[k] = d > 0 ? d : 0;
      newEnergy += diff[k] * diff[k];
      allEnergy += this.post[k] * this.post[k];
      const e = this.first.ownPost[k] - this.first.ownPre[k];
      if (e > 0) ownEnergy += e * e;
    }
    const ours = this.echo ? ownEnergy / (newEnergy + 1e-12) : 0;
    const real = this.echo ? this.inMicrophone(postStart, diff, newEnergy) : 1;
    if (real < GHOST) return;
    const waits = this.expectedAt === null && this.expected !== null;
    const ownStrike = ours > (waits ? OURS_WAITING : OURS);
    if (this.clicks) {
      // A click heard inside this stretch is not part of what was struck.
      const gone = this.findClicks(diff);
      if (gone > 0) {
        allEnergy = Math.max(1e-12, allEnergy - gone);
        newEnergy = Math.max(0, newEnergy - CLICK_SKIRT * gone);
      }
    }
    // A key struck together with a click is often noticed only as the click ends. It began with the click.
    if (afterClick && this.soundedBefore()) time = this.timeOfIndex(this.clickPreAt);
    // A false alarm from the onset detector brings almost nothing new.
    const novelty = allEnergy > 0 ? newEnergy / allEnergy : 0;
    const strength = Math.max(0, Math.min(1, (20 * Math.log10(postRms + 1e-9) + 48) / 42));
    const strike = { time, noticed, strength };
    const expected = this.wanted(time);
    const accepted: number[] = [];
    let restrike = false;
    let dbgPeaks = 0;
    let crest = 0;

    if (expected && expected.size > 0 && !(waits && ownStrike)) {
      const peaks = this.findPeaks(diff, this.clicks ? this.clickBands : undefined);
      dbgPeaks = peaks.length;
      const vals = new Float32Array(peaks.length);
      let total = 0;
      let loudest = 0;
      for (let i = 0; i < peaks.length; i++) {
        vals[i] = Math.pow(peaks[i].a, 0.6);
        total += vals[i];
        if (peaks[i].a > loudest) loudest = peaks[i].a;
      }
      const top8 = Array.from(vals)
        .sort((a, b) => b - a)
        .slice(0, 8)
        .reduce((a, b) => a + b, 0);
      crest = total > 0 ? top8 / total : 0;
      if (peaks.length > 0 && crest >= 0.3 && novelty >= 0.03) {
        // Notes that were sounding before this strike. Striking one of them
        // again mostly adds to its upper harmonics, which can look like the
        // octave above, so those need gentler rules.
        const prePeaks = this.findPeaks(pre);
        const preVals = new Float32Array(prePeaks.length);
        let preLoud = 0;
        for (let i = 0; i < prePeaks.length; i++) {
          preVals[i] = Math.pow(prePeaks[i].a, 0.6);
          preLoud += prePeaks[i].a;
        }
        // Clearly sounding, not a chance line up of peaks in room noise.
        const ringing = (m: number): boolean => {
          if (prePeaks.length === 0) return false;
          const r = this.scoreNote(m, prePeaks, preVals);
          return r.score > 0 && r.completeness >= 0.6 && r.loud >= 0.25 * preLoud && r.maxA >= 0.15 * loudest;
        };
        for (const hit of this.confirm(Array.from(expected), peaks, vals, loudest, ringing)) {
          accepted.push(hit.midi);
          this.emit(hit.midi, strike, hit.score, true, out);
        }
      }
      // Nothing new, yet something was struck: an expected note that was
      // already ringing may have been played again.
      if (accepted.length === 0 && !sameGroup && novelty < 0.25 && !job.faint) {
        const hit = this.findRestrike(pre, expected, novelty >= 0.02 ? 0.9 : 1.03);
        if (hit !== null) {
          restrike = true;
          accepted.push(hit.midi);
          this.emit(hit.midi, strike, hit.score, true, out);
        }
      }
    }

    if (accepted.length > 0 && this.ownPeak > 1e-5) this.louder = [...this.louder.slice(-(2 * ENOUGH - 1)), 20 * Math.log10(this.ownPeak / postRms)];
    if (loneClick && accepted.length > 0) {
      // Something was struck together with the click after all.
      this.groupPre.set(pre);
      this.groupStart = onset;
      this.groupLast = onset;
    }

    this.debug?.({ stage: 'fast', time, peaks: dbgPeaks, crest, novelty, ours, real, best: -1, bestScore: 0, share: 0, completeness: 0, accepted, restrike });
    // A faint strike was only looked at for the sake of the notes that were asked for.
    if (job.faint) return;

    const delay = Math.round(CONFIRM_S * this.rate);
    this.slow.push({
      onset,
      click: loneClick,
      time,
      noticed,
      strength,
      due: postStart + delay + WIN,
      lateStart: postStart + delay,
      novelty,
      newEnergy,
      ours,
      real,
      ownStrike,
      sameGroup,
      post: this.post.slice(),
      pre: pre.slice(),
      ownPre: this.first.ownPre.slice(),
      micPre: this.first.micPre.slice(),
    });
  }

  /** Whether most of what is new since the click was there already just before the strike that followed it. */
  private soundedBefore(): boolean {
    let is = 0;
    let was = 0;
    for (const p of this.findPeaks(this.diff, this.clickBands)) {
      const k = Math.round((p.f * FFT_N) / this.rate);
      is += this.diff[k];
      was += Math.max(0, this.justBefore[k] - this.groupPre[k]);
    }
    // The stretch before it ends at the strike, so a note that began a thirtieth of a second earlier fills a fifth of it.
    return is > 0 && was > 0.2 * is;
  }

  /**
   * Which of the notes the music asks for were struck. They are taken
   * together, so that what one of them explains is not held against another.
   */
  private confirm(asked: number[], peaks: Peak[], vals: Float32Array, loudest: number, ringing: (m: number) => boolean): Array<{ midi: number; score: number }> {
    const out: Array<{ midi: number; score: number }> = [];
    const isAsked = new Set(asked);
    const found = asked
      .filter((m) => m >= this.minMidi && m <= TOP_KEY)
      .map((midi) => ({ midi, s: this.scoreNote(midi, peaks, vals, true), covers: this.near(midi, peaks) }));
    for (const { midi, s } of found) {
      // What is left of the sound once the other notes that were asked for have taken their part.
      const others = found.filter((x) => x.midi !== midi && x.s.score > 0);
      const shared = peaks.map((_, i) => others.some((x) => x.covers[i] === 1));
      const free = peaks.filter((_, i) => !shared[i]);
      const freeVals = strengths(free);
      const rest = free.reduce((a, p) => Math.max(a, p.a), 0);
      let own = 0;
      let ownAt = 1;
      s.matched.forEach((i, h) => {
        if (i < 0 || shared[i] || peaks[i].a <= own) return;
        own = peaks[i].a;
        ownAt = h + 1;
      });
      const at = (h: number) => ((s.matched[h - 1] ?? -1) >= 0 ? peaks[s.matched[h - 1]].a : 0);

      // A soft note, and any note of an electric piano, may show little more than its lowest harmonic. It is enough where nothing new is louder.
      const complete = s.completeness >= 0.5 || (midi >= 48 && at(1) >= 0.7 * loudest);
      // It is among the loud new sounds, or shows something of its own.
      const seen = s.maxA >= 0.2 * loudest || own >= 0.06 * loudest;
      // Where two of its first harmonics can only be its own, one of them has to be there.
      const places = this.ownPlaces(midi, others.map((x) => x.midi));
      const shown = places.length < 2 || places.some((h) => at(h) >= 0.1 * loudest);
      // Nothing loud is left over that says another key was struck instead.
      const alone = own >= 0.3 * rest || rest < 0.25 * loudest;
      // A real string's strongest harmonic is always one of its first few.
      const few = midi >= 64 ? 3 : midi >= 52 ? 6 : 8;
      const shaped = ownAt <= few || s.strongest <= few;
      const ours = this.onlyOurs(s, peaks, this.first);

      if (s.score <= 0 || !complete || !seen || !shown || !alone || !shaped || ours) {
        // Unless it was already ringing and its octave has clearly been struck.
        if (!ringing(midi) || isAsked.has(midi + 12)) continue;
        const above = this.scoreNote(midi + 12, peaks, vals);
        if (above.score > 0 && above.maxA >= 0.3 * loudest) out.push({ midi, score: above.score });
        continue;
      }
      if (!HARMONIC_STEPS.some((step) => this.belongsTo(step, midi, s, { peaks, vals, free, freeVals, isAsked, ringing }))) out.push({ midi, score: s.score });
    }
    return out;
  }

  /** Is this note only the overtone of one `step` below it, or a phantom beneath one `step` above? */
  private belongsTo(
    step: number,
    midi: number,
    s: NoteScore,
    sound: { peaks: Peak[]; vals: Float32Array; free: Peak[]; freeVals: Float32Array; isAsked: ReadonlySet<number>; ringing: (m: number) => boolean },
  ): boolean {
    const { peaks, vals, free, freeVals, isAsked, ringing } = sound;
    // A stronger note below, not asked for, with harmonics of its own.
    const below = midi - step;
    if (below >= this.minMidi && !isAsked.has(below)) {
      const b = this.scoreNote(below, free, freeVals);
      if (b.score >= 1.15 * s.score && this.ownSupport(b, step, free, freeVals, below)) return true;
    }
    // A note above that carries all of this one's peaks.
    const above = midi + step;
    if (above > this.maxMidi || ringing(midi)) return false;
    const a = isAsked.has(above) ? this.scoreNote(above, peaks, vals) : this.scoreNote(above, free, freeVals);
    return a.score >= 0.5 * s.score && !this.ownSupport(s, step, peaks, vals, midi) && this.ownCount(s, step, peaks, 0.08 * s.maxA) < 2;
  }

  /** For each peak, 1 where it lies near a harmonic of this note. */
  private near(midi: number, peaks: Peak[]): Uint8Array {
    const out = new Uint8Array(peaks.length);
    const f0 = this.noteFreq(midi);
    const b = inharmonicity(midi);
    const wide = Math.pow(2, COVER_CENTS / 1200) - 1;
    for (let h = 1; h <= 24; h++) {
      const f = h * f0 * Math.sqrt(1 + b * h * h);
      if (f > F_MAX) break;
      const tol = Math.max(f * wide, 10);
      for (let i = 0; i < peaks.length; i++) if (Math.abs(peaks[i].f - f) <= tol) out[i] = 1;
    }
    return out;
  }

  /** Which of a note's first harmonics no other of these notes can explain. High notes are known by fewer of them. */
  private ownPlaces(midi: number, others: number[]): number[] {
    const f0 = this.noteFreq(midi);
    const b = inharmonicity(midi);
    const out: number[] = [];
    for (let h = 1; h <= (midi >= 64 ? 3 : midi >= 52 ? 5 : 8); h++) {
      const f = h * f0 * Math.sqrt(1 + b * h * h);
      if (f > F_MAX) break;
      if (!others.some((o) => this.near(o, [{ f, a: 1 }])[0] === 1)) out.push(h);
    }
    return out;
  }

  /** The share of what is new after a strike that is new in the microphone's own sound as well. */
  private inMicrophone(start: number, fresh: Float32Array, energy: number): number {
    const { micPre, micPost } = this.first;
    this.untouched(start, micPost);
    let both = 0;
    for (let k = 0; k < fresh.length; k++) {
      const d = Math.min(fresh[k], micPost[k] - micPre[k]);
      if (d > 0) both += d * d;
    }
    return both / (energy + 1e-12);
  }

  /** The spectrum of the microphone's own sound, with the app still in it. */
  private untouched(start: number, out: Float32Array): void {
    if (!this.echo) return;
    for (let i = 0; i < WIN; i++) {
      const idx = start + i;
      const at = ((idx % RING) + RING) % RING;
      this.seg[i] = idx < 0 || idx >= this.count ? 0 : (this.ring[at] + this.echoRing[at]) * this.win[i];
    }
    this.fft.magnitudes(this.seg, out);
    const norm = 4 / WIN;
    for (let k = 0; k < out.length; k++) out[k] *= norm;
  }

  /** How loud the app itself was where this note was heard, against the note. */
  private echoOver(s: NoteScore, peaks: Peak[], { ownPost: own }: Around): number {
    const binHz = this.rate / FFT_N;
    let heard = 0;
    let played = 0;
    for (const i of s.matched) {
      if (i < 0) continue;
      const k = Math.round(peaks[i].f / binHz);
      heard += peaks[i].a;
      played += Math.max(own[k - 1] ?? 0, own[k], own[k + 1] ?? 0);
    }
    return heard > 0 ? played / heard : 0;
  }

  /** Whether a note the music asks for is no more than the app's own sound. */
  private onlyOurs(s: NoteScore, peaks: Peak[], heard: Around): boolean {
    return this.echo !== null && (this.echoOver(s, peaks, heard) > LEFTOVER_ASKED || this.onlyLetGo(s, peaks, heard));
  }

  /**
   * Whether a note only seems to begin because the app has let go of one of its
   * own. Until the app knows well how that comes back, the end of it is taken
   * out a moment too early, and what still sounds in the room looks new.
   */
  private onlyLetGo(s: NoteScore, peaks: Peak[], { ownPre, ownPost, micPre, micPost }: Around): boolean {
    const binHz = this.rate / FFT_N;
    const about = (spec: Float32Array, k: number) => Math.max(spec[k - 1] ?? 0, spec[k], spec[k + 1] ?? 0);
    let heard = 0;
    let fresh = 0;
    let fell = 0;
    for (const i of s.matched) {
      if (i < 0) continue;
      const k = Math.round(peaks[i].f / binHz);
      heard += peaks[i].a;
      fresh += Math.max(0, about(micPost, k) - about(micPre, k));
      fell += Math.max(0, about(ownPre, k) - about(ownPost, k));
    }
    return fresh < LET_GO_NEW * heard && fell > LET_GO_FELL * heard;
  }

  /** How many of a note's first harmonics it does not share with the note `step` semitones above it. */
  private ownCount(s: NoteScore, step: number, peaks: Peak[], floor: number): number {
    const m = HARMONIC_NUMBER[step];
    let n = 0;
    for (let h = 1; h <= Math.min(8, s.matched.length); h++) if (h % m !== 0 && s.matched[h - 1] >= 0 && peaks[s.matched[h - 1]].a >= floor) n++;
    return n;
  }

  /** A ringing note that grew louder at this onset, or null. */
  private findRestrike(pre: Float32Array, expected: ReadonlySet<number> | null, minGrowth = 1.03): { midi: number; score: number } | null {
    const postPeaks = this.findPeaks(this.post);
    if (postPeaks.length === 0) return null;
    const postVals = new Float32Array(postPeaks.length);
    let postTotal = 0;
    for (let i = 0; i < postPeaks.length; i++) {
      postVals[i] = Math.pow(postPeaks[i].a, 0.6);
      postTotal += postVals[i];
    }
    const binHz = this.rate / FFT_N;
    const growth = (s: NoteScore): number => {
      let now = 0;
      let before = 0;
      const hc = Math.min(s.matched.length, 6);
      for (let h = 0; h < hc; h++) {
        const idx = s.matched[h];
        if (idx < 0) continue;
        const k = Math.round(postPeaks[idx].f / binHz);
        now += this.post[k];
        before += pre[k];
      }
      return before > 0 ? now / before : 99;
    };
    let pick: { midi: number; score: number } | null = null;
    if (expected) {
      expected.forEach((e) => {
        if (e < this.minMidi || e > this.maxMidi) return;
        const s = this.scoreNote(e, postPeaks, postVals);
        if (s.score <= 0 || s.completeness < 0.6 || s.explained < 0.15 * postTotal) return;
        if (growth(s) >= minGrowth && (!pick || s.score > pick.score)) pick = { midi: e, score: s.score };
      });
      return pick;
    }
    const hit = this.bestNote(postPeaks, postVals, () => false);
    if (hit && hit.s.completeness >= 0.6 && hit.s.explained >= 0.3 * postTotal && growth(hit.s) >= 1.3) {
      pick = { midi: hit.midi, score: hit.s.score };
    }
    return pick;
  }

  /**
   * Second look, a moment later. By now the knock of the hammer and the
   * thump of the key bed have died away while the strings still ring, so
   * what remains of the new sound is the notes themselves. This look finds
   * every note, including ones the music did not ask for.
   */
  private analyseSlow(job: (typeof this.slow)[number], out: Detected[]): void {
    const { time, post, pre } = job;
    if (time < this.suppressUntil) return;
    if (job.click && this.struckAfter(job.onset)) return;
    if (this.echo) {
      this.second.ownPre.set(job.ownPre);
      this.second.micPre.set(job.micPre);
      this.untouched(job.lateStart, this.second.micPost);
    }
    this.spectrum(job.lateStart, this.late);
    if (this.echo) this.second.ownPost.set(this.echoMag);
    const late = this.late;
    // What is left of something the app played, and no more than that.
    const leftover = (n: NoteScore): boolean => this.echo !== null && this.echoOver(n, peaks, this.second) > LEFTOVER;
    const diff = this.diff;
    let lasting = 0;
    for (let k = 0; k < diff.length; k++) {
      const d = late[k] - pre[k];
      let v = d > 0 ? d : 0;
      lasting += v * v;
      if (v > 0 && post[k] > 1e-9) {
        // Sound that faded within a few hundredths of a second was not a string.
        const kept = late[k] / post[k];
        if (kept < 0.45) v *= (kept / 0.45) * (kept / 0.45);
      }
      diff[k] = v;
    }
    if (this.clicks) lasting = Math.max(0, lasting - this.findClicks(diff));
    const expected = this.wanted(time);
    const isExpected = (m: number) => expected?.has(m) ?? false;
    this.recent = this.recent.filter((r) => time - r.time < 0.3);
    const accepted: Array<{ midi: number; score: number; f1: number }> = [];
    const taken = (m: number) => accepted.some((a) => a.midi === m);
    let reference = 0;
    let dbgBest = -1;
    let dbgShare = 0;
    let dbgComp = 0;
    let considered = false;
    let crest = 0;

    // A note keeps most of its energy for a while. A knock, a cough or a
    // dropped pencil is gone almost at once.
    const persists = job.newEnergy > 0 && lasting / job.newEnergy >= 0.12;
    const peaks = this.findPeaks(diff, this.clicks ? this.clickBands : undefined);
    const prePeaks = this.findPeaks(pre);
    const preVals = new Float32Array(prePeaks.length);
    let preLoud = 0;
    for (let i = 0; i < prePeaks.length; i++) {
      preVals[i] = Math.pow(prePeaks[i].a, 0.6);
      preLoud += prePeaks[i].a;
    }
    // Clearly sounding before the strike, and loud enough to matter beside the new note.
    const wasRinging = (m: number, beside: number): boolean => {
      if (prePeaks.length === 0 || m < this.minMidi) return false;
      const r = this.scoreNote(m, prePeaks, preVals);
      return r.score > 0 && r.completeness >= 0.6 && r.loud >= 0.25 * preLoud && r.maxA >= 0.2 * beside;
    };
    if (peaks.length > 0 && job.novelty >= 0.05 && persists) {
      const vals = new Float32Array(peaks.length);
      let total = 0;
      let totalLoud = 0;
      for (let i = 0; i < peaks.length; i++) {
        vals[i] = Math.pow(peaks[i].a, 0.6);
        total += vals[i];
        totalLoud += peaks[i].a;
      }
      const top8 = Array.from(vals)
        .sort((a, b) => b - a)
        .slice(0, 8)
        .reduce((a, b) => a + b, 0);
      // A struck string gives a few tall peaks. Noise gives many of similar height.
      crest = total > 0 ? top8 / total : 0;
      if (crest >= 0.3 && !job.ownStrike) this.learnTuning(peaks);
      const covered = new Uint8Array(peaks.length);
      // What the first look has given already explains its part of the sound, and what is left is judged beside it.
      for (const g of this.recent) {
        if (g.time !== time) continue;
        const s = this.scoreNote(g.midi, peaks, vals, true);
        accepted.push({ midi: g.midi, score: Math.max(s.score, 0.01), f1: s.f1 });
        reference = Math.max(reference, s.score);
        this.cover(g.midi, peaks, vals, covered);
      }
      if (crest >= 0.3) {
        for (let round = 0; round < MAX_NOTES + 3 && accepted.length < MAX_NOTES; round++) {
          const hit = this.bestNote(peaks, vals, taken);
          if (!hit) break;
          const { midi, s } = hit;
          if (round === 0 && reference === 0) {
            reference = s.score;
            dbgBest = midi;
            dbgShare = s.loud / totalLoud;
            dbgComp = s.completeness;
            if (s.completeness < 0.5 || dbgShare < 0.2) break;
          } else if (s.completeness < 0.5 || s.score < (isExpected(midi) ? 0.22 : 0.33) * reference) {
            break;
          }
          considered = true;
          // A weaker note that sits on a harmonic of a stronger one, above or
          // below, is almost always a phantom.
          const related = (other: number) => HARMONIC_STEPS.includes(Math.abs(midi - other));
          const phantom = isExpected(midi)
            ? this.onlyOurs(s, peaks, this.second)
            : job.ownStrike ||
              job.real < GHOST_UNASKED ||
              accepted.some((a) => related(a.midi) && s.score < 0.75 * a.score) ||
              this.recent.some((r) => r.time !== time && related(r.midi) && s.score < 0.75 * r.score) ||
              // A held note that is struck again brightens, which reads as a note
              // on one of its harmonics: the octave, the twelfth, or higher still.
              HARMONIC_STEPS.some((step) => wasRinging(midi - step, s.maxA)) ||
              // Nothing of its own beside the notes that were given.
              !this.standsAlone(s, midi, peaks, covered) ||
              leftover(s);
          this.damp(s.matched, vals);
          if (phantom) continue;
          accepted.push({ midi, score: s.score, f1: s.f1 });
        }
      }
    }

    let restrike = false;
    if (!expected && accepted.length === 0 && !considered && !job.sameGroup && job.novelty < 0.25) {
      // Without a score to follow, a repeated ringing note is found here.
      this.post.set(post);
      const hit = this.findRestrike(pre, null);
      if (hit !== null) {
        restrike = true;
        accepted.push({ midi: hit.midi, score: hit.score, f1: 0 });
      }
    }

    for (const a of accepted) this.emit(a.midi, job, a.score, false, out);
    if (expected && accepted.length > 0) this.checkKey(expected, accepted.map((a) => a.midi));

    this.debug?.({
      stage: 'slow',
      time,
      peaks: peaks.length,
      crest,
      novelty: job.novelty,
      ours: job.ours,
      real: job.real,
      best: dbgBest,
      bestScore: reference,
      share: dbgShare,
      completeness: dbgComp,
      accepted: accepted.map((a) => a.midi),
      restrike,
      top: peaks
        .slice()
        .sort((a, b) => b.a - a.a)
        .slice(0, 10)
        .sort((a, b) => a.f - b.f)
        .map((p) => `${p.f.toFixed(0)}:${(20 * Math.log10(p.a)).toFixed(0)}`)
        .join(' '),
    });
  }

  /**
   * Start from a tuning that is known. From the sound check it is `certain`.
   * One from an earlier day may belong to another piano, and is still moved
   * over a key if the first notes say so.
   */
  setTuning(cents: number, certain = true): void {
    this.tuningCents = cents;
    this.tuned = true;
    this.right = certain ? PROVEN : 0;
    this.away = 0;
    this.offBy = 0;
    const angle = (2 * Math.PI * cents) / 100;
    this.lean[0] = 2 * Math.cos(angle);
    this.lean[1] = 2 * Math.sin(angle);
  }

  /** Hear the next strike as the first of a piano that is not known yet. */
  forgetTuning(): void {
    this.setTuning(0, false);
    this.tuned = false;
    this.lean[0] = 0;
    this.lean[1] = 0;
  }

  /**
   * Learn how the piano is tuned. Every peak of a strike lies near some key of
   * a piano at concert pitch, and how far off they are, taken together, is how
   * far off the piano is. That is known only to the nearest key, so a piano
   * that was never heard is taken to be a little flat rather than sharp, as old
   * pianos are, and one that is known is followed from where it was.
   */
  private learnTuning(peaks: Peak[]): void {
    let max = 0;
    for (const p of peaks) if (p.a > max) max = p.a;
    let x = 0;
    let y = 0;
    let w = 0;
    let n = 0;
    for (const p of peaks) {
      if (p.f < 80 || p.f > 2600 || p.a < 0.1 * max) continue;
      n++;
      const angle = 2 * Math.PI * 12 * Math.log2(p.f / 440);
      const g = Math.pow(p.a, 0.6);
      x += g * Math.cos(angle);
      y += g * Math.sin(angle);
      w += g;
    }
    // One or two peaks may lie anywhere, and peaks that do not agree were not struck strings.
    if (n < (this.tuned ? 3 : 2)) return;
    const sure = Math.hypot(x, y) / w;
    if (sure < 0.5) return;
    this.lean[0] = 0.8 * this.lean[0] + x / w;
    this.lean[1] = 0.8 * this.lean[1] + y / w;
    const read = (Math.atan2(this.lean[1], this.lean[0]) * 100) / (2 * Math.PI);
    if (!this.tuned) {
      this.tuned = true;
      this.tuningCents = nearestTo(read, FIRST_GUESS);
      return;
    }
    const off = nearestTo(read, this.tuningCents) - this.tuningCents;
    // Far off, and heard so more than once: the piano is not where it was thought to be.
    if (Math.abs(off) > 20) {
      if (++this.away >= 2) this.tuningCents += off;
    } else {
      this.away = 0;
      this.tuningCents += 0.3 * off;
    }
  }

  /**
   * A piano that lies between two keys can be taken for the wrong one of them.
   * Then every note that was asked for comes back exactly one key off, and
   * twice in a row is enough to move over. A piano near concert pitch is never
   * moved, nor one on which right notes have been heard, or a learner who is
   * one key off would drag the ear along.
   */
  private checkKey(expected: ReadonlySet<number>, heard: number[]): void {
    if (this.right >= PROVEN) return;
    if (heard.some((m) => expected.has(m))) this.right++;
    const step = [-1, 1].find((d) => heard.every((m) => !expected.has(m) && expected.has(m - d))) ?? 0;
    const moved = this.tuningCents + 100 * step;
    if (step === 0 || moved < BETWEEN[0] || moved > BETWEEN[1]) this.offBy = 0;
    else if (step !== this.offBy) this.offBy = step;
    else {
      this.tuningCents = moved;
      this.offBy = 0;
    }
  }

  /** Did a strike follow this onset closely enough to be the same moment? */
  private struckAfter(onset: number): boolean {
    const span = GROUP_GAP_S * this.rate;
    return this.strikes.some((s) => s > onset && s - onset < span);
  }

  private emit(midi: number, { time, noticed, strength }: { time: number; noticed: number; strength: number }, score: number, assisted: boolean, out: Detected[]): void {
    // One strike brings a note once, however often it stirs. A strike that began with a click was noticed later than it began.
    const last = this.lastEmit.get(midi);
    if (last !== undefined && Math.abs(noticed - last) < DEDUPE_S) return;
    this.lastEmit.set(midi, noticed);
    this.recent.push({ midi, time, score });
    out.push({ midi, time, strength, assisted });
  }

  /** Take a note that was heard out of the sound: everything near one of its harmonics. */
  private cover(midi: number, peaks: Peak[], vals: Float32Array, covered: Uint8Array): void {
    this.near(midi, peaks).forEach((v, i) => {
      if (v === 0 || covered[i]) return;
      covered[i] = 1;
      vals[i] *= 0.3;
    });
  }

  /** Does this note show enough that the notes already heard do not? */
  private standsAlone(s: NoteScore, midi: number, peaks: Peak[], covered: Uint8Array): boolean {
    let own = 0;
    for (let h = 1; h <= Math.min(6, s.matched.length); h++) {
      const i = s.matched[h - 1];
      if (i >= 0 && !covered[i] && peaks[i].a >= 0.1 * s.maxA) own++;
    }
    return own >= (midi >= 72 ? 1 : 2);
  }

  private damp(matched: number[], vals: Float32Array): void {
    for (const idx of matched) if (idx >= 0) vals[idx] *= 0.3;
  }
}
