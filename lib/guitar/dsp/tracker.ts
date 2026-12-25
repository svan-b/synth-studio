/**
 * Hears guitar notes in a microphone signal.
 *
 * Adapted from the piano app's detector, which was tuned against real grand
 * piano recordings. A guitar is the same kind of instrument to a microphone:
 * a string struck or plucked, ringing on and dying away. What differs is the
 * range, the much smaller stiffness of guitar strings, and the bass: through
 * a small microphone the lowest strings' fundamentals are faint, so low notes
 * are recognised by their run of harmonics.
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
 * the guitar. Its click is pitched between two frets, so it can be
 * recognised, kept from starting an analysis of its own, and left out of
 * the sound a struck note is judged by.
 */

import { FFT, hann } from './fft';

/** A pluck or strum heard, whether or not any note in it could be named. A muted string is a strike with no notes. */
export interface Strike {
  time: number;
  /** Rough loudness from 0 to 1. */
  strength: number;
  /** Share of the sound just after it that was not there before: high for a fresh strum, low for a knock. */
  novelty: number;
  /**
   * Where the newly struck sound sits among the twelve notes of the scale,
   * C first, summing to 1. A strum of the right chord puts most of it on
   * that chord's notes. Empty when nothing pitched was struck.
   */
  chroma: number[];
  /**
   * The same for all that sounds just after it, with nothing taken away for
   * what was ringing before. When a chord is strummed again while it still
   * rings, what is new is little more than its overtones, and they look like
   * another chord. The whole of it looks like what it is.
   */
  whole: number[];
  /** The part of `whole` that was struck afresh, and did not only ring on. A strum renews most of its strings, and a knock on the guitar none of them. */
  renewed: number[];
}

/** A chord or a note that was sounding already when the ear opened. Whatever struck it was not heard. */
export interface Ringing {
  time: number;
  /** Rough loudness from 0 to 1. */
  strength: number;
  /** Where the sound sits among the twelve notes of the scale, C first, summing to 1. */
  chroma: number[];
  /** Those of the notes the music expects that can be made out in it. */
  notes: number[];
}

/** What one ear leaves for the next, when the microphone closes and opens again. Levels are as they come in, before any gain. */
export interface Left {
  /** How loud a strike of this player usually is. */
  strike: number;
  /** How loud it was at the end. */
  end: number;
  /** The quiet of the room. */
  room: number;
  time: number;
}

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
/** The analysis window starts just after the strike, so its fade in mutes the click of the pick. */
const POST_OFFSET = 48;
const GUARD = 64;
const RING = 32768;
/** The longer look at a strike's chord: about a fifth of a second, starting just after the strike. */
const LONG_WIN = 4096;
const LONG_FFT = 8192;
const LONG_OFFSET = 300;
const F_MAX = 6000;
const F_MIN = 45;
const MAX_PEAKS = 70;
const MAX_NOTES = 6;
/** A strike on the click must bring at least this share of new sound beside the click. */
const CLICK_STRIKE_NOVELTY = 0.35;
/** And stand this many times above the room. */
const CLICK_STRIKE_ROOM = 3;
/** A strike must bring at least this share of new sound to be reported. */
const STRIKE_NOVELTY = 0.03;
/**
 * And that new sound may be at most this many decibels softer than a usual
 * strike of this player's. Two strings a hair apart swell and fade against
 * each other as a chord rings on, and on real recordings the little they
 * bring is what lies below.
 */
const STRIKE_FAINT_DB = 24;
/** Partials above this say little about which chord was struck, and much about the pick. */
const CHROMA_MAX_HZ = 1800;
const TOL_CENTS = 32;
const H_FULL = 20;
const MIN_GAP_S = 0.05;
const DEDUPE_S = 0.18;
/** Notes the music did not ask for are checked again this much later, to see that they ring on. */
const CONFIRM_S = 0.06;
/** Onsets this close together are one event, such as a chord whose notes land slightly apart. */
const GROUP_GAP_S = 0.1;
const GROUP_MAX_S = 0.3;
/** Share of the new sound that must sit on the click for an onset to count as a click. */
const CLICK_SHARE = 0.65;
/** How far either side of its pitch a loud click's sound spreads, in Hz, as measured for a strike. */
const CLICK_SPREAD_HZ = 400;
/**
 * The level the detector works at. It was measured on recordings made close
 * to the guitar, where a firm strum peaks near this (block RMS). An iPad on a
 * stand an arm's length away hears the same guitar twenty to thirty decibels
 * more quietly, so the input is brought to this level first. The gain moves
 * slowly, so it never changes the sound within the moment a strike is judged.
 */
const LEVEL_REF = 0.02;
const GAIN_MIN = 0.25;
const GAIN_MAX = 60;
/** After the gain, the quiet of the room stays below this block RMS, so hiss is never raised to the level of playing. */
const NOISE_CEIL = 0.004;
/** How fast the gain may rise, and fall, in decibels a second. */
const GAIN_UP_DB = 6;
const GAIN_DOWN_DB = 15;
/** How fast the remembered level of the playing fades when nothing is played, in decibels a second. */
const PLAY_FADE_DB = 1.5;
/**
 * The windowed level just after a strike, against the loudest fiftieth of a
 * second around it, which is what the working level is set by.
 */
const STRIKE_TO_BLOCK = 2;
/** The level of a strike is read below this, out of reach of the click. */
const LEVEL_MAX_HZ = 750;
/** How fast the level taken for the room may rise, in decibels a second. */
const NOISE_RISE_DB = 1;
/** Seconds of history for the quietest level, which is the room. */
const NOISE_SPAN_S = 8;

/**
 * For this long after a microphone opens, in seconds, nothing counts as a
 * strike. Sound does not begin gently there. Whatever is ringing in the room
 * is there all at once, and would look as if it had just been struck.
 */
const OPENING_S = 0.1;
/** What rings is looked at only this soon after the ear opens, in seconds. */
const LOOK_WITHIN_S = 0.6;
/**
 * How much softer than a strike a ringing chord may be, in decibels, to have
 * been struck a moment ago. Measured on real strums, a chord loses 9 dB in six
 * tenths of a second and 17 in a second and a half.
 */
const RING_BELOW_DB = 14;
/** The slowest a chord dies away, in decibels a second. What is louder than that allows was struck while nobody listened. */
const RING_FADE_DB = 3;
/** And by how many decibels it has to be louder. */
const RING_OVER_DB = 3;

/** How much of what was known of the guitar's tuning is left with each strike: the last ten or so decide. */
const TUNING_KEEP = 0.9;
/** What was known when listening began counts as this many strikes. */
const TUNING_PRIOR = 1;
/** How well the partials of one strike must agree on where the guitar sits, from 0 to 1. Those of a voice or a knock hardly do. */
const TUNING_AGREE = 0.6;
/** And how well the latest strikes must agree with one another. */
const TUNING_ALIKE = 0.5;
/** From here up a partial can be placed to within a few cents. Lower ones count for less. */
const TUNING_SURE_HZ = 300;

/** Semitone distances to the 2nd through 8th harmonics. */
const HARMONIC_STEPS = [12, 19, 24, 28, 31, 34, 36];
const HARMONIC_NUMBER: Record<number, number> = { 12: 2, 19: 3, 24: 4, 28: 5, 31: 6, 34: 7, 36: 8 };

/** Some sound on the twelve notes of the scale, C first, summing to 1, and the part of it that was struck afresh. Both are empty when nothing in it was pitched. */
interface Fold {
  shares: number[];
  fresh: number[];
}

const NOTHING: Fold = { shares: [], fresh: [] };

/** The sound before a strike, and what a string that was only left to ring would still have of it by the look after the strike. */
interface Before {
  spec: Float32Array;
  left: number;
}

/** Strings left to ring fade by at least this much, in decibels a second. */
const RING_ON_DB = 5;
const leftAfter = (seconds: number): number => Math.pow(10, (-RING_ON_DB * seconds) / 20);

/** Was the peak at this place struck afresh? Then there is more of it than a string left to ring would have. */
const isStruck = (now: Float32Array, { spec, left }: Before, k: number): boolean => now[k] > left * Math.max(spec[k - 1] ?? 0, spec[k] ?? 0, spec[k + 1] ?? 0);

/** A strike on the twelve notes of the scale: what is new in it, all that sounds, and how much of that was struck afresh. */
type Folded = Pick<Strike, 'chroma' | 'whole' | 'renewed'>;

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
  /** Amplitude of the strongest matched partial. */
  maxA: number;
  /** Sum of matched peak amplitudes, uncompressed. */
  loud: number;
}

/** String stiffness, which stretches the upper harmonics. Guitar strings are far less stiff than piano strings. */
function inharmonicity(midi: number): number {
  return midi < 55 ? 6e-5 : 3e-5;
}

/** How many harmonics a note in this register reliably shows. High notes have few. */
function expectedHarmonics(midi: number): number {
  if (midi < 52) return 8;
  if (midi < 62) return 6;
  if (midi < 70) return 5;
  if (midi < 77) return 4;
  return 3;
}

/** Below this, the fundamental may be too faint to count on, and the harmonics above it are what identify a note. */
const FAINT_BASS = 47;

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

export class GuitarTracker {
  /** Notes the music expects next, used to settle close calls. */
  expected: Set<number> | null = null;
  /** Seconds the music leaves after a strum before the next can come, or 0 when that is not known. */
  room = 0;
  /** How far the guitar sits from concert pitch, learned as it is played. See `learnTuning`. */
  tuningCents = 0;
  /** Where the latest strikes put it, as an arrow on a dial that goes round once a semitone, and how many strikes are in it. */
  private readonly tuned = { x: 0, y: 0, n: 0 };
  /** Input level of the latest block in dBFS, for a level meter. */
  levelDb = -100;
  /**
   * The gain that brings the guitar to the level the detector works at. It
   * starts where an iPad at arm's length usually needs it, and is carried
   * from one opening of the microphone to the next.
   */
  gain = 8;
  /** Hold the gain where it is, for tests that measure one stage alone. */
  fixedGain = false;
  /** The quiet of the room, as block RMS before the gain. */
  noiseRms = 0;
  /** The level of recent playing, as block RMS before the gain. */
  playRms = 0;
  /** The level of his recent strikes alone, fading when he stops. */
  private strikeRms = 0;
  /** The level the gain aims for. Kept adjustable for the evaluation. */
  levelRef = LEVEL_REF;
  noiseCeil = NOISE_CEIL;
  /**
   * The app's click is playing now. While it is, the fast detector looks for
   * strikes away from the click's pitch, so a strum on the click is not
   * hidden by it. The click itself then seldom starts an analysis at all.
   */
  clickActive = false;
  /** How much new sound beside the click makes a click also a strike. */
  clickStrikeNovelty = CLICK_STRIKE_NOVELTY;
  /** Ignore anything struck before this time (used while the app itself plays). */
  suppressUntil = -Infinity;
  /**
   * Pitches of the app's own metronome click, which reaches the microphone
   * too. Each sits between two frets, where no string in tune sounds, and that
   * is how a click is told from a strike.
   */
  clicks: number[] | null = null;
  /** Optional hook for tests and tuning. */
  debug: ((info: TrackerDebug) => void) | null = null;
  /** Called for every pluck or strum heard, named or not. */
  onStrike: ((s: Strike) => void) | null = null;
  /** Called once at the most, soon after the ear opens, when something struck a moment before is still ringing. */
  onRinging: ((r: Ringing) => void) | null = null;
  /** What the ear before this one left. Without it nothing is known of how loud this player is, and what rings is let be. */
  private left: Left | null = null;
  /** The look at what rings is still to come: where it begins, once that is known, and the gain there. */
  private look: { from: number; gain: number } | null = null;
  /** The latest onset reported as a strike. */
  private struckAt = -Infinity;
  /** The end of the first moment of listening, or null before there has been any sound at all. */
  private openedUntil: number | null = null;
  /** How loud a strike of this player usually is: a running average, in decibels. */
  private usual: number | null = null;

  readonly rate: number;
  private readonly decimate: number;
  private readonly taps: Float32Array;
  private tail: Float32Array;
  private phase = 0;

  private readonly ring = new Float32Array(RING);
  private count = 0;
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
  /** Recent onsets that were strikes, not clicks. */
  private readonly strikes: number[] = [];
  private readonly clickNow = new Float32Array(FLUX_N / 2 + 1);
  private readonly clickWas = new Float32Array(FLUX_N / 2 + 1);
  /** The sound just before the latest click, and where that click began. */
  private readonly clickPre = new Float32Array(FFT_N / 2 + 1);
  private clickPreAt = -Infinity;
  /** Bin ranges, as start and end pairs, that hold a click in the spectrum now being read. */
  private readonly clickBands: number[] = [];

  private readonly fft = new FFT(FFT_N);
  private readonly win = hann(WIN);
  private readonly seg = new Float32Array(WIN);
  private readonly post = new Float32Array(FFT_N / 2 + 1);
  private readonly diff = new Float32Array(FFT_N / 2 + 1);
  private readonly groupPre = new Float32Array(FFT_N / 2 + 1);
  private groupStart = -Infinity;
  private groupLast = -Infinity;

  private levelSum = 0;
  private levelCount = 0;
  private readonly quiet: number[] = [];

  private jobs: Array<{ onset: number; due: number; click: boolean }> = [];
  /** Strikes waiting for the longer look that names their chord. */
  private strikeJobs: Array<{ onset: number; due: number; time: number; strength: number; novelty: number; quick: Folded }> = [];
  private readonly longFft = new FFT(LONG_FFT);
  private readonly longWin = hann(LONG_WIN);
  private readonly longSeg = new Float32Array(LONG_WIN);
  private readonly longPost = new Float32Array(LONG_FFT / 2 + 1);
  private readonly longPre = new Float32Array(LONG_FFT / 2 + 1);
  private slow: Array<{
    onset: number;
    click: boolean;
    time: number;
    strength: number;
    due: number;
    lateStart: number;
    novelty: number;
    newEnergy: number;
    sameGroup: boolean;
    post: Float32Array;
    pre: Float32Array;
  }> = [];
  private readonly late = new Float32Array(FFT_N / 2 + 1);
  private lastEmit = new Map<number, number>();
  private recent: Array<{ midi: number; time: number; score: number }> = [];
  private readonly minMidi: number;
  private readonly maxMidi: number;

  /** Onset sample indexes found so far, kept for tests and tuning. */
  readonly onsetLog: number[] = [];
  /** How sharp a rise counts as a new strike: a fixed floor plus a multiple of the recent typical level. */
  onsetFloor = 3.5;
  onsetRatio = 1.6;
  /** How a strike's chroma is made. Kept adjustable for the evaluation. */
  chromaMode: 'compressed' | 'linear' | 'salience' = 'compressed';
  chromaMaxHz = CHROMA_MAX_HZ;
  chromaFloor = 0;
  /** Read a strike's chord from the first look, or wait for a longer one. */
  chromaWindow: 'short' | 'long' = 'long';
  /** Count each overtone toward the note that made it. */
  foldOvertones = false;

  constructor(sampleRate: number, opts: TrackerOptions = {}) {
    this.decimate = sampleRate > 32000 ? 2 : 1;
    this.rate = sampleRate / this.decimate;
    this.taps = lowpassTaps(31, 0.22);
    this.tail = new Float32Array(this.taps.length - 1);
    this.minMidi = opts.minMidi ?? 38;
    this.maxMidi = opts.maxMidi ?? 88;
    for (let i = 0; i < 3; i++) this.fluxHist.push(new Float32Array(FLUX_N / 2 + 1));
  }

  /** Feed a block of samples. `startTime` is the clock time of its first sample. */
  process(samples: Float32Array, startTime: number): Detected[] {
    if (this.openedUntil === null) {
      // Until the microphone delivers there is nothing whatever, not even the quiet of a room.
      let first = 0;
      while (first < samples.length && samples[first] === 0) first++;
      if (first === samples.length) return [];
      samples = samples.subarray(first);
      startTime += first / (this.rate * this.decimate);
      this.openedUntil = startTime + OPENING_S;
    }
    let sumSq = 0;
    for (let i = 0; i < samples.length; i++) sumSq += samples[i] * samples[i];
    this.levelDb = 10 * Math.log10(sumSq / Math.max(1, samples.length) + 1e-12);

    this.blockStartIndex = this.count;
    this.blockStartTime = startTime;
    if (this.look && this.look.from < 0) {
      const wait = this.deafUntil - startTime;
      if (wait > LOOK_WITHIN_S) this.look = null;
      else this.look.from = this.count + Math.round(wait * this.rate);
    }
    if (this.look && this.count <= this.look.from) this.look.gain = this.gain;
    const g0 = this.gain;
    this.follow(sumSq, samples.length);
    this.push(samples, g0, this.gain);

    const out: Detected[] = [];
    while (this.count >= this.fluxEnd) {
      const found = this.fluxStep(this.fluxEnd);
      if (found !== null) {
        this.onsetLog.push(found.onset);
        // A click waits a little longer, until it is known whether a strike followed it.
        const wait = found.click ? Math.max(POST_OFFSET + WIN, Math.round(GROUP_GAP_S * this.rate) + 5 * FLUX_HOP) : POST_OFFSET + WIN;
        this.jobs.push({ onset: found.onset, due: found.onset + wait, click: found.click });
      }
      this.fluxEnd += FLUX_HOP;
    }
    while (this.jobs.length > 0 && this.jobs[0].due <= this.count) {
      this.analyse(this.jobs.shift()!, out);
    }
    while (this.strikeJobs.length > 0 && this.strikeJobs[0].due <= this.count) {
      const job = this.strikeJobs[0];
      // The last strings of a slow strum may have come since, and then there is more to wait for.
      const due = this.lookFrom(job.onset) + LONG_WIN;
      if (due > this.count) {
        job.due = due;
        break;
      }
      this.strikeJobs.shift();
      this.onStrike?.({ time: job.time, strength: job.strength, novelty: job.novelty, ...(this.longLook(job.onset) ?? job.quick) });
    }
    while (this.slow.length > 0 && this.slow[0].due <= this.count) {
      this.analyseSlow(this.slow.shift()!, out);
    }
    if (this.look && this.count >= this.look.from + LONG_WIN) this.lookAtRinging();
    return out;
  }

  /** What is struck before this time does not count. */
  private get deafUntil(): number {
    return Math.max(this.suppressUntil, this.openedUntil ?? Infinity);
  }

  /** Begin with what the ear before this one knew, and look once at what is ringing already. */
  arrive(left: Left | null): void {
    if (!left) return;
    this.left = left;
    this.usual = 20 * Math.log10(Math.max(1e-9, left.strike));
    this.look = { from: -1, gain: this.gain };
  }

  /** What the next ear should know, when this one closes. */
  leave(): Left | null {
    if (this.count === 0) return this.left;
    if (this.usual === null) return null;
    const end = this.lowLevel(this.spectrum(this.count - WIN, this.post));
    return { strike: Math.pow(10, this.usual / 20), end: end / Math.max(1e-6, this.gain), room: this.noiseRms, time: this.timeOfIndex(this.count) };
  }

  /**
   * What rings already as the ear opens. On an iPad the microphone is away
   * while the app speaks, and needs up to half a second to come back. That is
   * just when somebody with their fingers in place plays. The strike itself is
   * lost, but the strings still sound, and can be told by how loud they are
   * from a chord that has been dying away since before the app spoke.
   */
  private lookAtRinging(): void {
    // Something struck in the meantime is heard in the ordinary way.
    if (this.jobs.some((j) => !j.click)) return;
    const { left, look } = this;
    this.look = null;
    if (!left || !look || !this.onRinging) return;
    const { from } = look;
    const time = this.timeOfIndex(from);
    if (this.struckAt >= from || time < this.suppressUntil - 1e-6) return;
    const level = this.lowLevel(this.spectrum(from, this.post));
    const db = (x: number) => 20 * Math.log10(Math.max(1e-9, x));
    const now = level / Math.max(1e-6, look.gain);
    if (db(now) < db(left.strike) - RING_BELOW_DB) return;
    if (db(now) < db(left.end) - RING_FADE_DB * Math.max(0, time - left.time) + RING_OVER_DB) return;
    if (now * STRIKE_TO_BLOCK < CLICK_STRIKE_ROOM * left.room) return;
    const peaks = this.findPeaks(this.post);
    const weighed = this.weigh(peaks);
    if (peaks.length === 0 || weighed.crest < 0.3) return;
    this.longSpectrum(from, this.longPost);
    const chroma = this.fold(this.longPost, false).shares;
    if (chroma.length === 0) return;
    const notes = this.expected ? this.expectedIn(this.expected, peaks, weighed, []).map((n) => n.midi) : [];
    this.onRinging({ time, strength: this.strengthOf(level), chroma, notes });
  }

  private timeOfIndex(index: number): number {
    return this.blockStartTime + (index - this.blockStartIndex) / this.rate;
  }

  /**
   * Follow the level of the room and of the playing, in steps of about a
   * fiftieth of a second, and move the gain toward what brings the playing
   * to the working level without raising the room above its ceiling.
   */
  private follow(sumSq: number, n: number): void {
    const inRate = this.rate * this.decimate;
    this.levelSum += sumSq;
    this.levelCount += n;
    const step = 0.02 * inRate;
    if (this.levelCount < step) return;
    const rms = Math.sqrt(this.levelSum / this.levelCount);
    const dt = this.levelCount / inRate;
    this.levelSum = 0;
    this.levelCount = 0;
    // The room: the quietest moments of the last few seconds.
    this.quiet.push(rms);
    const keep = Math.round(NOISE_SPAN_S / dt);
    while (this.quiet.length > keep) this.quiet.shift();
    let low = Infinity;
    for (const q of this.quiet) if (q < low) low = q;
    // It may fall at once, but rises only slowly: in steady strumming the
    // quietest moment is the ringing of the strings, not the room.
    const rise = Math.pow(10, (NOISE_RISE_DB * dt) / 20);
    this.noiseRms = this.noiseRms === 0 ? low : Math.min(low, this.noiseRms * rise);
    // The playing: the level of his recent strikes (see `heardStrike`),
    // fading slowly when he stops. Not the loudest sound in the room, which
    // on an iPad is the app's own click, a few centimetres from the microphone.
    // Kept apart from the room, so a loud first moment (the count in) that
    // briefly reads as the room does not hold the playing level up after it.
    const fade = Math.pow(10, (-PLAY_FADE_DB * dt) / 20);
    this.strikeRms *= fade;
    this.playRms = Math.max(this.strikeRms, 4 * this.noiseRms);
    if (this.fixedGain) return;
    const want = Math.max(GAIN_MIN, Math.min(GAIN_MAX, this.levelRef / Math.max(1e-7, this.playRms), this.noiseCeil / Math.max(1e-7, this.noiseRms)));
    const now = 20 * Math.log10(this.gain);
    const to = 20 * Math.log10(Math.max(GAIN_MIN, want));
    const next = to > now ? Math.min(to, now + GAIN_UP_DB * dt) : Math.max(to, now - GAIN_DOWN_DB * dt);
    this.gain = Math.pow(10, next / 20);
  }

  /**
   * The level of the sound just read, counting only what lies below the
   * click's pitch. Most of a guitar's sound is there, and none of the click's,
   * which where the iPad hears it can be far louder than the guitar.
   */
  private lowLevel(postRms: number): number {
    const top = Math.floor(LEVEL_MAX_HZ / (this.rate / FFT_N));
    let low = 0;
    let all = 0;
    for (let k = 0; k < this.post.length; k++) {
      const e = this.post[k] * this.post[k];
      all += e;
      if (k <= top) low += e;
    }
    return postRms * Math.sqrt(low / Math.max(1e-12, all));
  }

  /** The level of the sound just read in decibels, as it was before the gain. */
  private rawDb(postRms: number): number {
    return 20 * Math.log10(Math.max(1e-9, postRms / Math.max(1e-6, this.gain)));
  }

  /** Is what is new here, this share of all that sounds, far softer than anything this player strikes? */
  private isFaint(postRms: number, novelty: number): boolean {
    return this.usual !== null && this.rawDb(postRms) + 10 * Math.log10(Math.max(1e-9, novelty)) < this.usual - STRIKE_FAINT_DB;
  }

  /** A strike was heard, at this level in the analysis window after the gain. It sets the level of the playing. */
  private heardStrike(postRms: number): void {
    const db = this.rawDb(postRms);
    this.usual = this.usual === null ? db : 0.75 * this.usual + 0.25 * db;
    const raw = (STRIKE_TO_BLOCK * postRms) / Math.max(1e-6, this.gain);
    if (raw > this.strikeRms) this.strikeRms = raw;
    if (raw > this.playRms) this.playRms = raw;
  }

  private push(samples: Float32Array, g0 = 1, g1 = g0): void {
    // The gain glides from its old value to its new one across the block.
    const n = samples.length;
    const dg = (g1 - g0) / Math.max(1, n);
    if (this.decimate === 1) {
      for (let i = 0; i < n; i++) {
        this.ring[this.count % RING] = samples[i] * (g0 + dg * i);
        this.count++;
      }
      return;
    }
    const taps = this.taps;
    const tl = this.tail.length;
    const tmp = new Float32Array(tl + n);
    tmp.set(this.tail, 0);
    for (let i = 0; i < n; i++) tmp[tl + i] = samples[i] * (g0 + dg * i);
    let i = this.phase;
    for (; i < n; i += 2) {
      let acc = 0;
      for (let j = 0; j < taps.length; j++) acc += taps[j] * tmp[i + j];
      this.ring[this.count % RING] = acc;
      this.count++;
    }
    this.phase = i - n;
    this.tail = tmp.slice(tmp.length - tl);
  }

  private read(start: number, dest: Float32Array, window: Float32Array): void {
    for (let i = 0; i < dest.length; i++) {
      const idx = start + i;
      dest[i] = idx < 0 || idx >= this.count ? 0 : this.ring[((idx % RING) + RING) % RING] * window[i];
    }
  }

  // ----------------------------------------------------------------- onsets

  /** One step of the fast onset detector. Returns an onset sample index, or null. */
  private fluxStep(end: number): { onset: number; click: boolean } | null {
    this.read(end - FLUX_N, this.fluxBuf, this.fluxWin);
    this.fluxFft.magnitudes(this.fluxBuf, this.fluxMag);
    const binHz = this.rate / FLUX_N;
    const k0 = Math.max(1, Math.ceil(70 / binHz));
    const k1 = Math.min(FLUX_N / 2, Math.floor(5000 / binHz));
    const cur = this.fluxHist.shift()!;
    const ref = this.fluxHist[0];
    let sum = 0;
    const norm = 4 / FLUX_N;
    const blank = this.clickActive && this.clicks ? this.clicks.map((f) => [(f - CLICK_SPREAD_HZ) / binHz, (f + CLICK_SPREAD_HZ) / binHz]) : null;
    for (let k = k0; k <= k1; k++) {
      const y = Math.log(1 + 1500 * this.fluxMag[k] * norm);
      cur[k] = y;
      if (blank && blank.some(([lo, hi]) => k >= lo && k <= hi)) continue;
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
    const threshold = this.onsetFloor + this.onsetRatio * median;
    if (v < threshold) return null;
    const onset = this.fluxEnds[c] - Math.round(FLUX_HOP * 2.5);
    if (onset - this.lastOnsetIndex < MIN_GAP_S * this.rate) return null;
    // The app's own click is not a strike, so it must not hide one that follows it closely.
    const click = this.clicks !== null && this.isClick(onset);
    if (!click) {
      this.lastOnsetIndex = onset;
      this.strikes.push(onset);
      if (this.strikes.length > 8) this.strikes.shift();
    }
    return { onset, click };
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

  /** Is this bin within the spread of a click found by `findClicks`? */
  private nearClick(): (k: number) => boolean {
    const spread = CLICK_SPREAD_HZ / (this.rate / FFT_N);
    const centres: number[] = [];
    for (let i = 0; i < this.clickBands.length; i += 2) centres.push((this.clickBands[i] + this.clickBands[i + 1]) / 2);
    return (k) => centres.some((c) => Math.abs(k - c) <= spread);
  }

  // --------------------------------------------------------------- analysis

  private spectrum(start: number, out: Float32Array): number {
    this.read(start, this.seg, this.win);
    let sumSq = 0;
    for (let i = 0; i < WIN; i++) sumSq += this.seg[i] * this.seg[i];
    this.fft.magnitudes(this.seg, out);
    const norm = 4 / WIN;
    for (let k = 0; k < out.length; k++) out[k] *= norm;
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
  private scoreNote(midi: number, peaks: Peak[], vals: Float32Array): NoteScore {
    const f0 = this.noteFreq(midi);
    const b = inharmonicity(midi);
    const hMax = Math.min(H_FULL, Math.floor(F_MAX / f0));
    const hc = Math.min(hMax, expectedHarmonics(midi));
    const matched: number[] = [];
    const tolRatio = Math.pow(2, TOL_CENTS / 1200) - 1;
    let sum = 0;
    let explained = 0;
    let present = 0;
    let maxA = 0;
    let loud = 0;
    for (let h = 1; h <= hMax; h++) {
      const target = h * f0 * Math.sqrt(1 + b * h * h);
      const idx = this.nearest(peaks, target, Math.max(target * tolRatio, 3.5));
      matched.push(idx);
      if (idx < 0) continue;
      const w = h <= 8 ? 1 : h <= 14 ? 0.7 : 0.4;
      sum += vals[idx] * w;
      explained += vals[idx];
      loud += peaks[idx].a;
      if (peaks[idx].a > maxA) maxA = peaks[idx].a;
      if (h <= hc) present++;
    }
    const zero: NoteScore = { score: 0, completeness: 0, explained: 0, matched, maxA: 0, loud: 0 };
    if (hMax < 1 || sum === 0) return zero;
    const amp = (h: number) => (matched[h - 1] >= 0 ? peaks[matched[h - 1]].a : 0);
    // A real string's strongest partial is always one of its first few.
    let strongest = 1;
    for (let h = 2; h <= hMax; h++) if (amp(h) > amp(strongest)) strongest = h;
    if (strongest > (midi < FAINT_BASS ? 6 : 5)) return zero;
    if (midi >= FAINT_BASS) {
      // From the low tenor up the fundamental is one of the stronger partials.
      // In the middle register it can hide behind a strong second
      // harmonic, and then the second and third must both be there.
      const hasFundamental = amp(1) >= 0.1 * maxA;
      const hasNext = midi <= 72 && hMax >= 3 && amp(1) > 0 && amp(2) >= 0.1 * maxA && amp(3) >= 0.05 * maxA;
      if (!hasFundamental && !hasNext) return zero;
    } else {
      // In the bass the fundamental can be faint, but its neighbours are not,
      // and a low string always shows a long run of harmonics.
      let strong = 0;
      for (let h = 1; h <= Math.min(4, hMax); h++) if (amp(h) >= 0.2 * maxA) strong++;
      if (strong < 2) return zero;
    }
    if (midi < 45) {
      let count = 0;
      for (let h = 1; h <= hMax; h++) if (matched[h - 1] >= 0) count++;
      if (count < 5) return zero;
    }
    const completeness = present / hc;
    return { score: sum * (0.3 + 0.7 * completeness), completeness, explained, matched, maxA, loud };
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
      const s = this.scoreNote(m, peaks, vals);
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
  private analyse(job: { onset: number; click: boolean }, out: Detected[]): void {
    const onset = job.onset;
    const time = this.timeOfIndex(onset);
    const postStart = onset + POST_OFFSET;
    const postRms = this.spectrum(postStart, this.post);

    // Onsets close together are one event. They share the spectrum from just
    // before the event began, so a chord whose notes land a few hundredths
    // of a second apart is still compared with what came before all of it.
    const sameGroup = onset - this.groupLast < GROUP_GAP_S * this.rate && onset - this.groupStart < GROUP_MAX_S * this.rate;
    let pre = this.groupPre;
    // A click on its own begins nothing. One that lands just after a strike
    // is simply part of that strike's moment, and is treated like the rest of it.
    const loneClick = job.click && !sameGroup;
    if (loneClick) {
      // Keep what was sounding just before it, for the strike that often
      // follows a moment later. That strike is heard on its own terms, not from here.
      this.spectrum(onset - GUARD - WIN, this.clickPre);
      this.clickPreAt = onset;
      pre = this.clickPre;
      if (this.struckAfter(onset)) return;
    } else {
      if (!sameGroup) {
        this.spectrum(onset - GUARD - WIN, this.groupPre);
        const since = onset - this.clickPreAt;
        if (since > 0 && since < WIN + GUARD + 0.03 * this.rate && !this.strikes.some((s) => s > this.clickPreAt && s < onset)) {
          // The click is still in that stretch of sound. Where it is, what
          // was there before it began is the truer picture.
          const before = this.clickPre;
          const g = this.groupPre;
          for (let k = 0; k < g.length; k++) if (before[k] < g[k]) g[k] = before[k];
        }
        this.groupStart = onset;
      }
      this.groupLast = onset;
    }
    if (time < this.deafUntil || postRms < 0.0012) return;

    const diff = this.diff;
    let newEnergy = 0;
    let allEnergy = 0;
    for (let k = 0; k < diff.length; k++) {
      const d = this.post[k] - pre[k];
      diff[k] = d > 0 ? d : 0;
      newEnergy += diff[k] * diff[k];
      allEnergy += this.post[k] * this.post[k];
    }
    // The level of what was struck, without the click.
    let level = postRms;
    if (this.clicks && this.findClicks(diff) > 0) {
      // A click heard inside this stretch is not part of what was struck.
      // Where the iPad hears it, the click can be thirty decibels louder than
      // the guitar, and the spread of its sound around its pitch then
      // outweighs a whole strum. So the click and the band around it are left
      // out of both sides of the measure, not just the click's own energy.
      const near = this.nearClick();
      let fresh = 0;
      let all = 0;
      for (let k = 0; k < diff.length; k++) {
        if (near(k)) continue;
        fresh += diff[k] * diff[k];
        all += this.post[k] * this.post[k];
      }
      level = postRms * Math.sqrt(all / Math.max(1e-12, allEnergy));
      newEnergy = fresh;
      allEnergy = Math.max(1e-12, all);
    }
    // A false alarm from the onset detector brings almost nothing new.
    const novelty = allEnergy > 0 ? newEnergy / allEnergy : 0;
    const strength = this.strengthOf(level);
    // A strum right on the click is heard as the click, since the click is
    // louder where the iPad hears it. What is new beside the click says
    // whether something was struck with it.
    // Beside a lone click there may be nothing but the hiss of the room, which
    // always looks a little new, so a strike there must also stand well
    // above the room.
    const clear = (level / Math.max(1e-6, this.gain)) * STRIKE_TO_BLOCK >= CLICK_STRIKE_ROOM * this.noiseRms;
    const low = this.lowLevel(postRms);
    const struck = !sameGroup && (loneClick ? novelty >= this.clickStrikeNovelty && clear : novelty >= STRIKE_NOVELTY && !this.isFaint(low, novelty));
    if (struck) {
      this.struckAt = onset;
      this.heardStrike(low);
    }
    if (struck && this.onStrike) {
      const all = this.chroma(this.post, { spec: pre, left: leftAfter((POST_OFFSET + GUARD + WIN) / this.rate) });
      const quick = { chroma: this.chroma(diff).shares, whole: all.shares, renewed: all.fresh };
      if (this.chromaWindow === 'long') {
        // The chord is read from a longer stretch, once it has all arrived. The next strike, if it comes first, cuts it short.
        this.strikeJobs.push({ onset, due: onset + LONG_OFFSET + LONG_WIN, time, strength, novelty, quick });
      } else {
        this.onStrike({ time, strength, novelty, ...quick });
      }
    }
    const expected = this.expected;
    const accepted: number[] = [];
    let restrike = false;
    let dbgPeaks = 0;
    let crest = 0;

    if (expected && expected.size > 0) {
      const peaks = this.findPeaks(diff, this.clicks ? this.clickBands : undefined);
      dbgPeaks = peaks.length;
      const look = this.weigh(peaks);
      crest = look.crest;
      if (peaks.length > 0 && crest >= 0.3 && novelty >= 0.03) {
        for (const n of this.expectedIn(expected, peaks, look, this.findPeaks(pre))) {
          accepted.push(n.midi);
          this.emit(n.midi, time, strength, n.score, true, out);
        }
      }
      // Nothing new, yet something was struck: an expected note that was
      // already ringing may have been played again.
      if (accepted.length === 0 && !sameGroup && novelty < 0.25) {
        const hit = this.findRestrike(pre, expected, novelty >= 0.02 ? 0.9 : 1.03);
        if (hit !== null) {
          restrike = true;
          accepted.push(hit.midi);
          this.emit(hit.midi, time, strength, hit.score, true, out);
        }
      }
    }

    if (loneClick && (accepted.length > 0 || struck)) {
      // Something was struck together with the click after all.
      this.groupPre.set(pre);
      this.groupStart = onset;
      this.groupLast = onset;
    }

    // A lone click with nothing beside it that stands above the room has
    // nothing to look at again. In a very quiet room the gain is high, and the
    // hiss after a click could otherwise be read as a note.
    if (loneClick && !clear) return;
    const delay = Math.round(CONFIRM_S * this.rate);
    this.slow.push({
      onset,
      click: loneClick,
      time,
      strength,
      due: postStart + delay + WIN,
      lateStart: postStart + delay,
      novelty,
      newEnergy,
      sameGroup,
      post: this.post.slice(),
      pre: pre.slice(),
    });

    this.debug?.({ stage: 'fast', time, peaks: dbgPeaks, crest, novelty, best: -1, bestScore: 0, share: 0, completeness: 0, accepted, restrike });
  }

  /** Rough loudness from 0 to 1, of a level at the working gain. */
  private strengthOf(level: number): number {
    return Math.max(0, Math.min(1, (20 * Math.log10(level + 1e-9) + 48) / 42));
  }

  /** The peaks as a note is scored by them, the loudest, and how much of the sound sits in the tallest few. Noise has many of similar height. */
  private weigh(peaks: Peak[]): { vals: Float32Array; loudest: number; crest: number } {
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
    return { vals, loudest, crest: total > 0 ? top8 / total : 0 };
  }

  /** Those of the notes asked for that are in the new sound, given what was sounding before it. */
  private expectedIn(expected: Set<number>, peaks: Peak[], { vals, loudest }: { vals: Float32Array; loudest: number }, prePeaks: Peak[]): Array<{ midi: number; score: number }> {
    const found: Array<{ midi: number; score: number }> = [];
    // Notes that were sounding before this strike. Striking one of them
    // again mostly adds to its upper harmonics, which can look like the
    // octave above, so those need gentler rules.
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
    expected.forEach((e) => {
      if (e < this.minMidi || e > this.maxMidi) return;
      const s = this.scoreNote(e, peaks, vals);
      // The note must be complete for its register and among the loud new sounds.
      if (s.score <= 0 || s.completeness < 0.5 || s.maxA < 0.2 * loudest) {
        // Unless it was already ringing and its octave has clearly been struck.
        if (!ringing(e)) return;
        const above = this.scoreNote(e + 12, peaks, vals);
        if (above.score <= 0 || above.maxA < 0.3 * loudest || expected.has(e + 12)) return;
        found.push({ midi: e, score: above.score });
        return;
      }
      for (const step of HARMONIC_STEPS) {
        // A stronger note below, not asked for, with harmonics of its own
        // means this one is only its overtone.
        const q = e - step;
        if (q >= this.minMidi && !expected.has(q)) {
          const sq = this.scoreNote(q, peaks, vals);
          if (sq.score >= 1.15 * s.score && this.ownSupport(sq, step, peaks, vals, q)) return;
        }
        // A note above that carries all of this one's peaks means this
        // one is a phantom beneath it.
        const u = e + step;
        if (u <= this.maxMidi && !ringing(e)) {
          const su = this.scoreNote(u, peaks, vals);
          if (su.score >= 0.5 * s.score && !this.ownSupport(s, step, peaks, vals, e)) return;
        }
      }
      found.push({ midi: e, score: s.score });
    });
    return found;
  }

  /**
   * Some sound folded onto the twelve notes of the scale. Peaks that fall
   * between two notes, such as the click, are left out. `fresh` is the part
   * of it that did not only ring on from `before`, the sound just before the
   * strike.
   */
  private chroma(diff: Float32Array, before?: Before): Fold {
    const mode = this.chromaMode;
    const binHz = this.rate / FFT_N;
    const out = new Array<number>(12).fill(0);
    const fresh = new Array<number>(12).fill(0);
    let total = 0;
    const add = (f: number, w: number) => {
      const m = 69 + 12 * Math.log2(f / 440) - this.tuningCents / 100;
      const near = Math.round(m);
      if (Math.abs(m - near) > 0.4) return;
      const pc = ((near % 12) + 12) % 12;
      out[pc] += w;
      total += w;
      if (!before || isStruck(diff, before, Math.round(f / binHz))) fresh[pc] += w;
    };
    if (mode === 'salience') {
      // Each note scored by its harmonic series, then folded: overtones count toward the note that made them.
      const peaks = this.findPeaks(diff, this.clicks ? this.clickBands : undefined);
      if (peaks.length === 0) return NOTHING;
      const vals = new Float32Array(peaks.length);
      for (let i = 0; i < peaks.length; i++) vals[i] = Math.pow(peaks[i].a, 0.6);
      const sal: number[] = [];
      for (let m = this.minMidi; m <= 76; m++) sal.push(Math.max(0, this.scoreNote(m, peaks, vals).score));
      const top = Math.max(...sal);
      sal.forEach((v, i) => {
        if (v > 0.15 * top) {
          out[(this.minMidi + i) % 12] += v;
          fresh[(this.minMidi + i) % 12] += v;
          total += v;
        }
      });
    } else {
      const peaks = this.findPeaks(diff, this.clicks ? this.clickBands : undefined);
      let max = 0;
      for (const p of peaks) if (p.f >= 70 && p.f <= this.chromaMaxHz) max = Math.max(max, p.a);
      for (const p of peaks) {
        if (p.f < 70 || p.f > this.chromaMaxHz) continue;
        if (p.a < this.chromaFloor * max) continue;
        add(p.f, mode === 'linear' ? p.a : Math.pow(p.a, 0.6));
      }
    }
    if (total <= 0) return NOTHING;
    return { shares: out.map((v) => v / total), fresh: fresh.map((v) => v / total) };
  }

  /**
   * Where the strum that began here ends, and where whatever was struck after
   * it begins. The strings of one strum sound a few hundredths of a second
   * apart, and in a slow one the last of them can be heard on their own.
   */
  private strumFrom(onset: number): { last: number; next: number } {
    let last = onset;
    for (const s of this.strikes) {
      if (s <= onset) continue;
      if (s - last >= GROUP_GAP_S * this.rate || s - onset >= GROUP_MAX_S * this.rate) return { last, next: s };
      last = s;
    }
    return { last, next: Infinity };
  }

  /**
   * Where the long look at a strike begins: just after the strike, or in a
   * slow strum just after the last of its strings. Only the music can say
   * whether a string heard a little later ends this strum or begins the next
   * one, so the look moves no further than `room` allows.
   */
  private lookFrom(onset: number): number {
    const spare = Math.max(0, Math.floor(this.room * this.rate - LONG_OFFSET - LONG_WIN));
    return Math.min(this.strumFrom(onset).last, onset + spare) + LONG_OFFSET;
  }

  /**
   * The chord of a strike from a longer stretch of sound: from just after
   * the strike for about a fifth of a second, against the same length just
   * before it. Long enough to tell neighbouring bass notes apart. When the
   * next strike lands inside that stretch, the shorter first look stands. The
   * later strings of the same strum are no next strike.
   */
  private longLook(onset: number): Folded | null {
    const start = this.lookFrom(onset);
    if (this.strumFrom(onset).next < start + LONG_WIN * 0.6) return null;
    if (this.count - (onset - LONG_WIN - GUARD) > RING) return null;
    this.longSpectrum(start, this.longPost);
    this.longSpectrum(onset - GUARD - LONG_WIN, this.longPre);
    const diff = new Float32Array(this.longPost.length);
    for (let k = 0; k < diff.length; k++) {
      const d = this.longPost[k] - this.longPre[k];
      diff[k] = d > 0 ? d : 0;
    }
    const chroma = this.fold(diff, true).shares;
    const all = this.fold(this.longPost, false, { spec: this.longPre, left: leftAfter((start - onset + GUARD + LONG_WIN) / this.rate) });
    return { chroma, whole: all.shares, renewed: all.fresh };
  }

  /**
   * A long look at some sound, folded onto the twelve notes of the scale. With
   * `learn`, it also says something of the guitar's tuning. `fresh` is the
   * part of it that did not only ring on from `before`, the sound just before
   * the strike.
   */
  private fold(diff: Float32Array, learn: boolean, before?: Before): Fold {
    const binHz = this.rate / LONG_FFT;
    const out = new Array<number>(12).fill(0);
    const fresh = new Array<number>(12).fill(0);
    let total = 0;
    let max = 0;
    const k0 = Math.ceil(70 / binHz);
    const k1 = Math.min(diff.length - 3, Math.floor(this.chromaMaxHz / binHz));
    for (let k = k0; k <= k1; k++) max = Math.max(max, diff[k]);
    if (max <= 0) return NOTHING;
    const all: Array<{ f: number; m: number; v: number; struck: boolean }> = [];
    const dial = { x: 0, y: 0, w: 0 };
    for (let k = k0; k <= k1; k++) {
      const v = diff[k];
      if (v < 0.02 * max || v <= diff[k - 1] || v < diff[k + 1] || v <= diff[k - 2] || v < diff[k + 2]) continue;
      const a = Math.log(diff[k - 1] + 1e-12);
      const b = Math.log(v);
      const c = Math.log(diff[k + 1] + 1e-12);
      const den = a - 2 * b + c;
      const shift = den === 0 ? 0 : Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / den));
      const f = (k + shift) * binHz;
      const m = 69 + 12 * Math.log2(f / 440);
      const sure = Math.min(1, f / TUNING_SURE_HZ);
      const w = v * sure * sure;
      dial.x += w * Math.cos(2 * Math.PI * m);
      dial.y += w * Math.sin(2 * Math.PI * m);
      dial.w += w;
      all.push({ f, m, v, struck: !before || isStruck(diff, before, k) });
    }
    if (learn) this.learnTuning(dial);
    const peaks: Array<{ f: number; v: number; pc: number; struck: boolean }> = [];
    for (const { f, m, v, struck } of all) {
      const near = Math.round(m - this.tuningCents / 100);
      if (Math.abs(m - this.tuningCents / 100 - near) > 0.35) continue;
      peaks.push({ f, v, struck, pc: ((near % 12) + 12) % 12 });
    }
    for (const p of peaks) {
      let pc = p.pc;
      if (this.foldOvertones) {
        // An overtone of a lower note that is clearly sounding belongs to that note. The third harmonic of a D is an A, but it says D.
        for (const q of peaks) {
          if (q.f >= p.f * 0.9) break;
          if (q.v < 0.3 * p.v) continue;
          const h = p.f / q.f;
          const n = Math.round(h);
          if (n >= 2 && n <= 6 && Math.abs(1200 * Math.log2(h / n)) < 25) {
            pc = q.pc;
            break;
          }
        }
      }
      const w = Math.pow(p.v, 0.6);
      out[pc] += w;
      total += w;
      if (p.struck) fresh[pc] += w;
    }
    if (total <= 0) return NOTHING;
    return { shares: out.map((x) => x / total), fresh: fresh.map((x) => x / total) };
  }

  /**
   * Learn how far the guitar sits from concert pitch. Nearly all the strong
   * partials of a note or a chord fall on notes of the scale, so they say it
   * by themselves, each by how far it lies from the nearest one. What the
   * notes were taken for has no part in it. If it had, a wrong idea of the
   * tuning would misplace the next notes, and they would bear it out.
   */
  private learnTuning(dial: { x: number; y: number; w: number }): void {
    if (dial.w <= 0 || Math.hypot(dial.x, dial.y) < TUNING_AGREE * dial.w) return;
    const tuned = this.tuned;
    if (tuned.n === 0) {
      const known = (2 * Math.PI * this.tuningCents) / 100;
      tuned.x = TUNING_PRIOR * Math.cos(known);
      tuned.y = TUNING_PRIOR * Math.sin(known);
      tuned.n = TUNING_PRIOR;
    }
    tuned.x = TUNING_KEEP * tuned.x + dial.x / dial.w;
    tuned.y = TUNING_KEEP * tuned.y + dial.y / dial.w;
    tuned.n = TUNING_KEEP * tuned.n + 1;
    if (Math.hypot(tuned.x, tuned.y) < TUNING_ALIKE * tuned.n) return;
    let cents = (100 * Math.atan2(tuned.y, tuned.x)) / (2 * Math.PI);
    // Half way between two notes it could be either of them. It stays on the side it was on, so that notes do not change their names.
    if (Math.abs(cents) > 40 && Math.abs(this.tuningCents) > 30 && cents * this.tuningCents < 0) cents += cents < 0 ? 100 : -100;
    this.tuningCents = cents;
  }

  private longSpectrum(start: number, out: Float32Array): void {
    for (let i = 0; i < LONG_WIN; i++) {
      const idx = start + i;
      this.longSeg[i] = idx < 0 || idx >= this.count ? 0 : this.ring[((idx % RING) + RING) % RING] * this.longWin[i];
    }
    this.longFft.magnitudes(this.longSeg, out);
  }

  /** A ringing note that grew louder at this onset, or null. */
  private findRestrike(pre: Float32Array, expected: Set<number> | null, minGrowth = 1.03): { midi: number; score: number } | null {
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
   * Second look, a moment later. By now the scrape and click of the pick
   * have died away while the strings still ring, so
   * what remains of the new sound is the notes themselves. This look finds
   * every note, including ones the music did not ask for.
   */
  private analyseSlow(job: (typeof this.slow)[number], out: Detected[]): void {
    const { time, strength, post, pre } = job;
    if (time < this.deafUntil) return;
    if (job.click && this.struckAfter(job.onset)) return;
    this.spectrum(job.lateStart, this.late);
    const late = this.late;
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
    if (this.clicks && this.findClicks(diff) > 0) {
      // As in the first look: the click and the spread around it are left out.
      const near = this.nearClick();
      lasting = 0;
      for (let k = 0; k < diff.length; k++) if (!near(k)) lasting += diff[k] * diff[k];
    }
    const expected = this.expected;
    const isExpected = (m: number) => expected?.has(m) ?? false;
    this.recent = this.recent.filter((r) => time - r.time < 0.3);
    const accepted: Array<{ midi: number; score: number }> = [];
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
      if (crest >= 0.3) {
        for (let round = 0; round < MAX_NOTES + 3 && accepted.length < MAX_NOTES; round++) {
          const hit = this.bestNote(peaks, vals, taken);
          if (!hit) break;
          const { midi, s } = hit;
          if (round === 0) {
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
          const phantom =
            !isExpected(midi) &&
            (accepted.some((a) => related(a.midi) && s.score < 0.75 * a.score) ||
              this.recent.some((r) => r.time !== time && related(r.midi) && s.score < 0.75 * r.score) ||
              // A held note that is struck again brightens, which reads as a note
              // on one of its harmonics: the octave, the twelfth, or higher still.
              HARMONIC_STEPS.some((step) => wasRinging(midi - step, s.maxA)));
          this.damp(s.matched, vals);
          if (phantom) continue;
          accepted.push({ midi, score: s.score });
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
        accepted.push({ midi: hit.midi, score: hit.score });
      }
    }

    for (const a of accepted) this.emit(a.midi, time, strength, a.score, false, out);

    this.debug?.({
      stage: 'slow',
      time,
      peaks: peaks.length,
      crest,
      novelty: job.novelty,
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

  /** Did a strike follow this onset closely enough to be the same moment? */
  private struckAfter(onset: number): boolean {
    const span = GROUP_GAP_S * this.rate;
    return this.strikes.some((s) => s > onset && s - onset < span);
  }

  private emit(midi: number, time: number, strength: number, score: number, assisted: boolean, out: Detected[]): void {
    const last = this.lastEmit.get(midi);
    if (last !== undefined && Math.abs(time - last) < DEDUPE_S) return;
    this.lastEmit.set(midi, time);
    this.recent.push({ midi, time, score });
    out.push({ midi, time, strength, assisted });
  }

  private damp(matched: number[], vals: Float32Array): void {
    for (const idx of matched) if (idx >= 0) vals[idx] *= 0.3;
  }
}
