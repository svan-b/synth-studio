/**
 * The pitch of one string, for the tuner.
 *
 * This is the YIN method (de Cheveigné and Kawahara, 2002). It looks for the
 * delay at which the sound best matches a copy of itself: that delay is one
 * period of the note. It reads the period directly, so it stays accurate to
 * a fraction of a cent, and it still works when the fundamental itself is
 * faint, as it often is from a low string through a small microphone.
 *
 * Its one known weakness on a guitar is the octave: a bass string with a weak
 * fundamental can look like the note an octave up. So the result is checked
 * for the odd harmonics a note an octave lower would have, and moved down
 * when they are there.
 */

export interface PitchReading {
  /** Frequency in Hz. */
  freq: number;
  /** 0 to 1: how clearly periodic the sound is. Above about 0.85 is a clean note. */
  clarity: number;
  /** Level of the window in dB below full scale. */
  levelDb: number;
  /**
   * A lower pitch that fits the sound a little better than `freq` does: an octave or a twelfth
   * below it. A bass string ringing on, whose odd harmonics have faded, reads this way, with the
   * string's true note here. So does a thin string in the instant it is plucked, while the body of
   * the guitar thumps under it, and then the true note is `freq`. Which it is takes more than one
   * reading to tell: see TunerEar.
   */
  under?: number;
  /** With `under`: the share of the sound, 0 to 1, that repeats at the lower pitch and not at `freq`. */
  gap?: number;
  /** From the tuner's ear only: a string was plucked just before this reading. */
  struck?: boolean;
}

export interface PitchOptions {
  minHz?: number;
  maxHz?: number;
  /** Settle which octave the note is in. Off, the best match is taken as it stands. */
  octaveCheck?: boolean;
}

/** Energy of a signal at one frequency, by the Goertzel method. */
export function goertzel(buf: Float32Array, freq: number, sampleRate: number): number {
  const w = (2 * Math.PI * freq) / sampleRate;
  const c = 2 * Math.cos(w);
  let s1 = 0;
  let s2 = 0;
  for (let i = 0; i < buf.length; i++) {
    // A Hann window keeps neighbouring partials from leaking in.
    const win = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (buf.length - 1));
    const s0 = buf[i] * win + c * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  return Math.max(0, s1 * s1 + s2 * s2 - c * s1 * s2);
}

/**
 * One period of a note matches as well as two or three of them, to within the room's noise. A
 * shorter delay that matches this nearly as well as the best one is a period beyond doubt.
 */
const AS_GOOD = 1.25;
const AS_GOOD_FLOOR = 0.01;
/**
 * Half a period of a bass string matches worse than a whole one by exactly the strength of its odd
 * harmonics, which fade as the string rings until a few hundredths of the sound is all they are.
 * A delay that leaves no more than this much of the sound unmatched is taken as the period on the
 * face of it, and the longer delay is offered beside it.
 */
const NEARLY = 0.12;

export class PitchDetector {
  private diff: Float32Array;
  private cmnd: Float32Array;
  private norm: Float32Array;

  constructor(
    readonly sampleRate: number,
    readonly size: number,
  ) {
    this.diff = new Float32Array(size);
    this.cmnd = new Float32Array(size);
    this.norm = new Float32Array(size);
  }

  /** Read the pitch of a window of samples, or null when there is no clear note. */
  detect(buf: Float32Array, opts: PitchOptions = {}): PitchReading | null {
    const rate = this.sampleRate;
    const minHz = opts.minHz ?? 60;
    const maxHz = opts.maxHz ?? 1100;
    const W = Math.floor(buf.length / 2);
    const tauMin = Math.max(2, Math.floor(rate / maxHz));
    const tauMax = Math.min(W - 1, Math.ceil(rate / minHz), this.size - 1);
    if (tauMax <= tauMin + 2) return null;

    let energy = 0;
    for (let i = 0; i < buf.length; i++) energy += buf[i] * buf[i];
    const levelDb = 10 * Math.log10(energy / buf.length + 1e-12);
    if (energy <= 1e-10) return null;

    // The difference between the sound and itself a little later, at every delay. It is kept in
    // two forms. YIN's own, divided by its running mean, says how clean the note is. Divided by
    // the energy of the two stretches compared, it can be set side by side at different delays.
    const d = this.diff;
    const c = this.cmnd;
    const n = this.norm;
    d[0] = 0;
    c[0] = 1;
    n[0] = 0;
    let e0 = 0;
    for (let j = 0; j < W; j++) e0 += buf[j] * buf[j];
    let et = e0;
    let running = 0;
    for (let tau = 1; tau <= tauMax; tau++) {
      let sum = 0;
      for (let j = 0; j < W; j++) {
        const delta = buf[j] - buf[j + tau];
        sum += delta * delta;
      }
      et += buf[tau - 1 + W] * buf[tau - 1 + W] - buf[tau - 1] * buf[tau - 1];
      d[tau] = sum;
      running += sum;
      c[tau] = running > 0 ? (sum * tau) / running : 1;
      n[tau] = sum / (e0 + et + 1e-12);
    }

    // The best match of all is one period, or two or three of them.
    let best = tauMin;
    for (let t = tauMin; t <= tauMax; t++) if (n[t] < n[best]) best = t;
    // The period is the shortest whole fraction of that delay which still matches. Two answers are
    // kept: the shortest that matches nearly as well, and the shortest that matches as well as the
    // best to within noise. They differ when the sound repeats almost, but not quite, at the shorter one.
    let tau = best;
    let sure = best;
    if (opts.octaveCheck !== false) {
      const asGood = n[best] * AS_GOOD + AS_GOOD_FLOOR;
      const nearly = Math.max(asGood, n[best] + NEARLY);
      let foundTau = false;
      let foundSure = false;
      for (let k = Math.min(8, Math.floor(best / tauMin)); k >= 2 && !(foundTau && foundSure); k--) {
        const want = best / k;
        const span = Math.max(1, Math.round(want * 0.03));
        const lo = Math.max(tauMin, Math.round(want) - span);
        const hi = Math.min(tauMax, Math.round(want) + span);
        let at = lo;
        for (let t = lo + 1; t <= hi; t++) if (n[t] < n[at]) at = t;
        if (!foundTau && n[at] <= nearly) {
          tau = at;
          foundTau = true;
        }
        if (!foundSure && n[at] <= asGood) {
          sure = at;
          foundSure = true;
        }
      }
    }
    const period = (t: number): number => {
      // Settle into the bottom of the dip, then a parabola through it gives a fraction of a sample.
      while (t + 1 <= tauMax && c[t + 1] < c[t]) t++;
      while (t - 1 >= tauMin && c[t - 1] < c[t]) t--;
      if (t <= 1 || t >= tauMax) return t;
      const a = c[t - 1];
      const b = c[t];
      const e = c[t + 1];
      const denom = a - 2 * b + e;
      return denom !== 0 ? t + Math.max(-0.5, Math.min(0.5, (0.5 * (a - e)) / denom)) : t;
    };
    const refined = period(tau);
    const clarity = Math.max(0, Math.min(1, 1 - c[Math.round(refined)]));
    if (clarity < 0.5) return null;
    const reading: PitchReading = { freq: rate / refined, clarity, levelDb };
    if (sure > tau * 1.3) {
      reading.under = rate / period(sure);
      reading.gap = Math.max(0, n[tau] - n[sure]);
    }
    return reading;
  }
}

/** A second order filter section, for the tuner's band. */
class Section {
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;
  constructor(
    private readonly b0: number,
    private readonly b1: number,
    private readonly b2: number,
    private readonly a1: number,
    private readonly a2: number,
  ) {}

  static pass(kind: 'high' | 'low', freq: number, rate: number): Section {
    const w = (2 * Math.PI * freq) / rate;
    const cos = Math.cos(w);
    const alpha = Math.sin(w) / Math.SQRT2;
    const a0 = 1 + alpha;
    const k = kind === 'high' ? (1 + cos) / 2 : (1 - cos) / 2;
    return new Section(k / a0, ((kind === 'high' ? -2 : 2) * k) / a0, k / a0, (-2 * cos) / a0, (1 - alpha) / a0);
  }

  run(x: number): number {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

/** Readings this clear can start a note at once. */
const CLEAR = 0.86;
/** Fainter ones are taken while they agree with the note being heard. */
const FAINT = 0.6;
/** How far above the room's own sound a note must stand, in dB. */
const ABOVE_ROOM = 6;
/** Two readings this close, in cents, are the same note. */
const SAME = 35;
/** How far a ringing string can move between one reading and the next while its peg is turned, in cents. */
const GLIDE = 80;
/** A rise in level this large, in dB, is a string being plucked. */
const PLUCK_DB = 5;
/** Readings without a note before the one being heard is let go. */
const LET_GO = 4;
/** Readings a note that came in with no pluck is weighed over before its octave is settled. */
const WEIGH = 6;
/** Plain readings in a row, an octave or so from the note being held, that show it was begun in the wrong octave. */
const REBEGIN = 3;
/** Readings in agreement with the note after which its octave is not in question again. */
const SETTLED = 4;
/** Readings after a note begins by which the pluck, and the thump of the body under it, are over. */
const PAST_THE_PLUCK = 8;

/**
 * The mistakes a period finder makes are whole number ones: it reports two or three periods as
 * one, or half of one. Heard part way through a ringing note, a reading at one of these ratios
 * to it is the same string, misread.
 */
const MISREADS = [2, 1 / 2, 3, 1 / 3, 4, 1 / 4, 3 / 2, 2 / 3];

const toCents = (hz: number): number => 1200 * Math.log2(hz);

/**
 * The tuner's ear: the detector, with what a real room and a small microphone need around it.
 *
 * A guitar a metre from an iPad can arrive very quietly, and a thin or a bass string more quietly
 * still, so no fixed level decides what counts as a note. The room's own level is followed instead,
 * and a note is whatever stands clear of it. Rumble below the lowest string and hiss above the
 * strings' strong partials are filtered off first, since both blur the period the detector looks for.
 *
 * It also knows what a plucked string does. In the first instant the body of the guitar thumps
 * under it and the reading can land an octave or more out, either way, with a second octave
 * offered beside it. A fifth of a second on, the reading is plain. Then the string rings on at one
 * pitch, moving only as fast as a peg can be turned, while its odd harmonics fade and the plain
 * reading of a bass string climbs an octave. So a note begins when two readings in a row agree and
 * leave no doubt about the octave, and from then on the octave is held: a reading at twice or half
 * the note, with no new pluck, is the same string and is put back. Any other leap has to last
 * before the ear moves to it.
 */
export class TunerEar {
  readonly detector: PitchDetector;
  private readonly buf: Float32Array;
  private readonly high: Section;
  private readonly low: Section;
  private fill = 0;
  private sinceRead = 0;
  private floorDb: number | null = null;
  /** The note being heard, in cents above 1 Hz, or null between notes. */
  private note: number | null = null;
  /** A pitch that may be a new note: see `lasts`. */
  private maybe: { at: number; count: number; plain: number; under: number; underAt: number } | null = null;
  /** Readings that have agreed with the note since it began, and readings of any kind since it began. */
  private confirmed = 0;
  private age = 0;
  private silent = 0;
  private levels: number[] = [];
  private rising = false;
  /** A pluck has been heard and not yet reported with a reading. */
  private plucked = false;

  constructor(
    readonly sampleRate: number,
    readonly size: number,
  ) {
    this.detector = new PitchDetector(sampleRate, size);
    this.buf = new Float32Array(size);
    this.high = Section.pass('high', 50, sampleRate);
    this.low = Section.pass('low', Math.min(1800, sampleRate * 0.4), sampleRate);
  }

  /** Is there a full window to read yet? */
  get ready(): boolean {
    return this.fill >= this.size;
  }

  /** The room's level as followed so far, in dB below full scale. */
  get roomDb(): number {
    return this.floorDb ?? -100;
  }

  /** Take in new samples, at the ear's own rate. */
  push(samples: Float32Array, count = samples.length): void {
    const buf = this.buf;
    const n = Math.min(count, buf.length);
    buf.copyWithin(0, n);
    const from = count - n;
    for (let i = 0; i < count; i++) {
      const y = this.low.run(this.high.run(samples[i]));
      if (i >= from) buf[buf.length - n + (i - from)] = y;
    }
    this.fill = Math.min(buf.length, this.fill + n);
    this.sinceRead += count;
  }

  /** Forget what was heard, as after the app's own sound has played. */
  reset(): void {
    this.note = null;
    this.maybe = null;
    this.silent = 0;
    this.levels = [];
    this.rising = false;
    this.plucked = false;
  }

  /** The pitch of what is in the window now, or null when no note stands out. */
  read(opts: PitchOptions = {}): PitchReading | null {
    const r = this.judge(opts);
    if (r && this.plucked) {
      this.plucked = false;
      return { ...r, struck: true };
    }
    return r;
  }

  private judge(opts: PitchOptions): PitchReading | null {
    if (!this.ready) return null;
    const seconds = this.sinceRead / this.sampleRate;
    this.sinceRead = 0;
    const r = this.detector.detect(this.buf, opts);
    let level = r?.levelDb;
    if (level === undefined) {
      let energy = 0;
      for (let i = 0; i < this.buf.length; i++) energy += this.buf[i] * this.buf[i];
      level = 10 * Math.log10(energy / this.buf.length + 1e-12);
    }
    // The room's level falls at once to anything quieter, and creeps up under anything that lasts.
    this.floorDb = this.floorDb === null ? level : Math.min(level, this.floorDb + 1.5 * seconds);
    // A pluck: the level has risen sharply over the last few readings.
    const plucked = this.levels.length > 0 && level - Math.min(...this.levels) >= PLUCK_DB;
    this.levels.push(level);
    if (this.levels.length > 3) this.levels.shift();
    if (plucked && !this.rising) this.plucked = true;
    this.rising = plucked;

    if (!r || r.clarity < FAINT || level < -84 || level <= this.floorDb + ABOVE_ROOM) {
      this.maybe = null;
      if (++this.silent >= LET_GO) {
        this.note = null;
        // A pluck that came to nothing is forgotten, but not one still on its way up.
        if (!plucked) this.plucked = false;
      }
      return null;
    }
    this.silent = 0;
    const at = toCents(r.freq);
    const under = r.under !== undefined ? toCents(r.under) : null;
    const clear = r.clarity >= CLEAR;
    const plain: PitchReading = { freq: r.freq, clarity: r.clarity, levelDb: r.levelDb };

    if (this.note !== null) {
      // The note ringing on, or moving as its peg is turned.
      this.age++;
      if (Math.abs(at - this.note) <= GLIDE) {
        if (under === null) this.confirmed++;
        return this.follow(at, plain);
      }
      if (under !== null && Math.abs(under - this.note) <= GLIDE) {
        // The detector itself says the note fits better than what it read on the face of it. Once the
        // pluck and its thump are well past, that settles the octave as surely as a plain reading does.
        if (this.age >= PAST_THE_PLUCK) this.confirmed++;
        return this.follow(under, { ...plain, freq: r.under! });
      }
      if (!plucked) {
        // The same string, misread by a whole number.
        const away = at - this.note;
        const misread = MISREADS.find((m) => Math.abs(away - 1200 * Math.log2(m)) <= GLIDE);
        if (misread !== undefined) {
          // Unless the note has only just begun, and this is read plainly, with no other octave on
          // offer, time after time: then the note was begun in the wrong octave, and this is where it is.
          if (this.confirmed < SETTLED && this.lasts(at, under).plain >= REBEGIN) return this.begin(at, plain);
          const freq = r.freq / misread;
          this.note += 0.6 * (toCents(freq) - this.note);
          return { ...plain, freq };
        }
      }
    }
    // A note begins, between notes or in place of the one ringing, when readings agree on it.
    const m = this.lasts(at, under);
    // Two in a row with only one octave they could be settle it. With no pluck and a note still
    // ringing, a faint reading somewhere else has to last longer than that.
    if (m.plain >= 2 && (this.note === null || plucked || clear || m.count >= 4)) return this.begin(at, plain);
    // Readings that keep offering a lower octave are weighed: a bass string heard part way through its ring.
    if (m.count >= WEIGH) {
      if (m.under * 2 > m.count) return this.begin(m.underAt, { ...plain, freq: Math.pow(2, m.underAt / 1200) });
      return this.begin(at, plain);
    }
    return null;
  }

  /** Count readings in a row at one pitch: how many, how many of the latest offered no lower octave, and how many offered the same one. */
  private lasts(at: number, under: number | null): { count: number; plain: number; under: number; underAt: number } {
    let m = this.maybe;
    if (m && Math.abs(at - m.at) <= SAME) {
      m.at = at;
      m.count++;
    } else {
      m = this.maybe = { at, count: 1, plain: 0, under: 0, underAt: 0 };
    }
    if (under === null) m.plain++;
    else {
      m.plain = 0;
      if (m.under === 0 || Math.abs(under - m.underAt) <= SAME) {
        m.under++;
        m.underAt = under;
      }
    }
    return m;
  }

  private follow(at: number, r: PitchReading): PitchReading {
    this.note = this.note === null ? at : this.note + 0.6 * (at - this.note);
    this.maybe = null;
    return r;
  }

  private begin(at: number, r: PitchReading): PitchReading {
    this.note = at;
    this.confirmed = 0;
    this.age = 0;
    this.maybe = null;
    return r;
  }
}

/** Seconds of sound the tuner reads at once: a dozen periods of the low E string. */
const WINDOW_SECONDS = 0.16;
/** Seconds between readings: about sixteen a second. */
const READ_EVERY = 0.045;

/**
 * The way in to the tuner's ear from the microphone: blocks of sound at the device's own rate go
 * in, and readings come out at a steady pace. Sound above 32 kHz is halved first, which is plenty
 * for a guitar and a quarter of the work.
 */
export class TunerInput {
  readonly ear: TunerEar;
  /** The rate the ear listens at. */
  readonly rate: number;
  private readonly step: 1 | 2;
  private block: Float32Array | null = null;
  private since = 0;

  constructor(readonly deviceRate: number) {
    this.step = deviceRate > 32000 ? 2 : 1;
    this.rate = deviceRate / this.step;
    this.ear = new TunerEar(this.rate, Math.pow(2, Math.ceil(Math.log2(WINDOW_SECONDS * this.rate))));
  }

  /**
   * Take in a block. Returns a reading when one is due and a note is heard, null when one is due
   * and none is, and undefined when it is not yet time. With `quiet` set, as while the app's own
   * sound is playing, what is heard is thrown away.
   */
  feed(samples: Float32Array, quiet = false): PitchReading | null | undefined {
    const step = this.step;
    const fresh = Math.floor(samples.length / step);
    let block = this.block;
    if (!block || block.length < fresh) block = this.block = new Float32Array(fresh);
    for (let i = 0; i < fresh; i++) {
      // A two point average before taking every other sample keeps the top end from folding down.
      const j = i * step;
      block[i] = step === 2 ? 0.5 * (samples[j] + (samples[j + 1] ?? samples[j])) : samples[j];
    }
    this.ear.push(block, fresh);
    this.since += fresh;
    if (!this.ear.ready || this.since < this.rate * READ_EVERY) return undefined;
    this.since = 0;
    if (quiet) {
      this.ear.reset();
      return null;
    }
    // Down to 52 Hz, so a bass string that has gone very slack is still heard and can be brought up.
    return this.ear.read({ minHz: 52, maxHz: 1100 });
  }
}

/** Median of the last few readings, which keeps a tuner's needle steady. */
export class Smoother {
  private values: number[] = [];

  constructor(private readonly size = 5) {}

  push(v: number): number {
    this.values.push(v);
    if (this.values.length > this.size) this.values.shift();
    const sorted = this.values.slice().sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  }

  reset(): void {
    this.values = [];
  }

  get count(): number {
    return this.values.length;
  }
}
