/**
 * Which notes are sounding in a whole recording, moment by moment.
 *
 * The listener in `dsp/` hears one guitar and knows what it asked for. A
 * record is another matter: a singer, a bass, drums and guitars at once, and
 * nothing known about any of it. What a chord needs is only which of the
 * twelve notes are there, low down and higher up, and this finds that.
 *
 * The way there follows Mauch and Dixon, "Approximate note transcription for
 * the improved identification of difficult chords" (ISMIR 2010). The spectrum
 * is laid out by pitch, three steps to a semitone. The tuning of the record is
 * read off it, since old records run a little fast or slow. Each part of the
 * range is set against its neighbours, so a loud drum does not drown a quiet
 * guitar. Then the notes are found that together explain what is left, each
 * note with its overtones, so the overtones of the bass are not taken for a
 * chord of their own.
 */

import { hann } from '../dsp/fft';

/** Semitones covered, from the lowest A of a piano up seven octaves. */
const NOTES = 84;
/** Steps to a semitone. */
const FINE = 3;
/** The pitch axis: one semitone below the lowest note to one above the highest, three steps to each. */
const AXIS = (NOTES + 1) * FINE + 1;
const LOWEST = 21;

/** Seconds of sound each moment is read from, and from one moment to the next. */
const WINDOW_S = 16384 / 44100;
export const CHROMA_HOP_S = 4096 / 44100;

export interface Chroma {
  /** Moments. */
  n: number;
  /** Seconds from one moment to the next. The first is at 0. */
  hop: number;
  /** For each moment, twelve notes in the bass and then the same twelve above it, both from A. */
  data: Float32Array;
  /** What the record takes A to be, in Hz. */
  tuning: number;
  /** How loud each moment is, for finding where the music starts and ends. */
  level: Float32Array;
}

/** Lets the screen breathe during long work, and says how far the work has got. */
export interface Pace {
  /** Called often. Resolves at once, or after the screen has had its turn. Throws when the work is no longer wanted. */
  tick: (done: number) => Promise<void> | void;
}

export const NO_PACE: Pace = { tick: () => undefined };

/** Bring a recording down to about 11 kHz, which holds every note a chord is made of. */
export function toEarRate(samples: Float32Array, rate: number): { samples: Float32Array; rate: number } {
  const k = Math.max(1, Math.round(rate / 11025));
  if (k === 1) return { samples, rate };
  const half = 10 * k;
  const taps = new Float32Array(2 * half + 1);
  const cut = 0.46 / k;
  let sum = 0;
  for (let i = -half; i <= half; i++) {
    const x = 2 * Math.PI * cut * i;
    const w = 0.42 + 0.5 * Math.cos((Math.PI * i) / half) + 0.08 * Math.cos((2 * Math.PI * i) / half);
    taps[i + half] = (i === 0 ? 1 : Math.sin(x) / x) * w;
    sum += taps[i + half];
  }
  for (let i = 0; i < taps.length; i++) taps[i] /= sum;
  const n = Math.floor(samples.length / k);
  const out = new Float32Array(n);
  for (let j = 0; j < n; j++) {
    const at = j * k;
    let v = 0;
    const from = Math.max(-half, -at);
    const to = Math.min(half, samples.length - 1 - at);
    for (let i = from; i <= to; i++) v += samples[at + i] * taps[i + half];
    out[j] = v;
  }
  return { samples: out, rate: rate / k };
}

/** Two real signals through one complex transform, for their magnitudes. */
class PairFFT {
  private readonly cos: Float32Array;
  private readonly sin: Float32Array;
  private readonly rev: Uint32Array;
  readonly re: Float32Array;
  readonly im: Float32Array;

  constructor(readonly n: number) {
    this.cos = new Float32Array(n / 2);
    this.sin = new Float32Array(n / 2);
    for (let i = 0; i < n / 2; i++) {
      this.cos[i] = Math.cos((2 * Math.PI * i) / n);
      this.sin[i] = Math.sin((2 * Math.PI * i) / n);
    }
    this.rev = new Uint32Array(n);
    const bits = Math.round(Math.log2(n));
    for (let i = 0; i < n; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
      this.rev[i] = r;
    }
    this.re = new Float32Array(n);
    this.im = new Float32Array(n);
  }

  /** Put a sample in its place: `a` for the first signal, `b` for the second. */
  set(i: number, a: number, b: number): void {
    const j = this.rev[i];
    this.re[j] = a;
    this.im[j] = b;
  }

  /** Magnitudes of both signals, n/2 values each. */
  run(outA: Float32Array, outB: Float32Array): void {
    const { n, re, im, cos, sin } = this;
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1;
      const step = n / size;
      for (let start = 0; start < n; start += size) {
        for (let k = 0, t = 0; k < half; k++, t += step) {
          const a = start + k;
          const b = a + half;
          const wr = cos[t];
          const wi = -sin[t];
          const xr = re[b] * wr - im[b] * wi;
          const xi = re[b] * wi + im[b] * wr;
          re[b] = re[a] - xr;
          im[b] = im[a] - xi;
          re[a] += xr;
          im[a] += xi;
        }
      }
    }
    outA[0] = Math.abs(re[0]);
    outB[0] = Math.abs(im[0]);
    for (let k = 1; k < n / 2; k++) {
      const m = n - k;
      const ar = re[k] + re[m];
      const ai = im[k] - im[m];
      const br = im[k] + im[m];
      const bi = re[m] - re[k];
      outA[k] = 0.5 * Math.sqrt(ar * ar + ai * ai);
      outB[k] = 0.5 * Math.sqrt(br * br + bi * bi);
    }
  }
}

/** A smooth bump of height 1 at 0, falling to nothing at `half` either side. */
function bump(x: number, half: number): number {
  return Math.abs(x) >= half ? 0 : 0.5 + 0.5 * Math.cos((Math.PI * x) / half);
}

interface Sparse {
  from: Int32Array;
  weights: Float32Array[];
}

/** How much each step of the frequency axis gives to each step of the pitch axis. */
function pitchKernel(rate: number, size: number): Sparse {
  const from = new Int32Array(AXIS);
  const weights: Float32Array[] = [];
  const bin = rate / size;
  const GRAIN = 24;
  for (let j = 0; j < AXIS; j++) {
    const centre = 440 * Math.pow(2, (LOWEST - 1 + j / FINE - 69) / 12);
    const lo = centre * Math.pow(2, -1 / 36);
    const hi = centre * Math.pow(2, 1 / 36);
    const a = Math.max(1, Math.floor(lo / bin) - 1);
    const b = Math.min(size / 2 - 1, Math.ceil(hi / bin) + 1);
    const w = new Float32Array(Math.max(0, b - a + 1));
    for (let i = a; i <= b; i++) {
      let v = 0;
      for (let g = -GRAIN + 1; g < GRAIN; g++) {
        const f = (i + g / GRAIN) * bin;
        if (f <= 0) continue;
        v += bump(g / GRAIN, 1) * bump(36 * Math.log2(f / centre), 1);
      }
      w[i - a] = v / GRAIN;
    }
    from[j] = a;
    weights.push(w);
  }
  return { from, weights };
}

/** What each note looks like on the pitch axis, with its overtones, each a little weaker than the last. */
function noteShapes(fall: number): Float32Array[] {
  const out: Float32Array[] = [];
  for (let n = 0; n < NOTES; n++) {
    const s = new Float32Array(AXIS);
    for (let h = 1; h <= 20; h++) {
      const at = FINE * (n + 1) + 36 * Math.log2(h);
      if (at > AXIS + 1) break;
      const amp = Math.pow(fall, h - 1);
      for (let j = Math.max(0, Math.floor(at) - 1); j <= Math.min(AXIS - 1, Math.ceil(at) + 1); j++) s[j] += amp * bump(j - at, 1);
    }
    out.push(s);
  }
  return out;
}

export interface ChromaOptions {
  pace?: Pace;
  /** How quickly overtones fall away in the notes looked for. */
  fall?: number;
}

/** The notes of a recording. `samples` is one channel at any rate. */
export async function chromaOf(samples: Float32Array, rate: number, opts: ChromaOptions = {}): Promise<Chroma> {
  const pace = opts.pace ?? NO_PACE;
  const size = Math.pow(2, Math.round(Math.log2(WINDOW_S * rate)));
  const hop = CHROMA_HOP_S * rate;
  const n = Math.max(1, Math.floor(samples.length / hop) + 1);
  const span = Math.min(size, Math.round(WINDOW_S * rate));
  const win = hann(span);
  // A Hamming window: a narrower peak than Hann, for notes that sit close together low down.
  for (let i = 0; i < span; i++) win[i] = 0.08 + 0.92 * win[i];
  const kernel = pitchKernel(rate, size);
  const fft = new PairFFT(size);
  const magA = new Float32Array(size / 2);
  const magB = new Float32Array(size / 2);
  const axis = new Float32Array(n * AXIS);
  const level = new Float32Array(n);

  const lay = (mag: Float32Array, t: number) => {
    // The lowest rumble, up to a hundredth of the whole, is left out.
    let all = 0;
    for (let i = 2; i < mag.length; i++) all += mag[i] * mag[i];
    let run = 0;
    let first = 2;
    while (first < mag.length - 1 && run < all * 0.01) {
      run += mag[first] * mag[first];
      first++;
    }
    level[t] = Math.sqrt(all) / span;
    const at = t * AXIS;
    for (let j = 0; j < AXIS; j++) {
      const w = kernel.weights[j];
      const a = kernel.from[j];
      let v = 0;
      for (let i = Math.max(0, first - a); i < w.length; i++) v += mag[a + i] * w[i];
      axis[at + j] = v;
    }
  };

  for (let t = 0; t < n; t += 2) {
    const s0 = Math.round(t * hop - span / 2);
    const s1 = Math.round((t + 1) * hop - span / 2);
    for (let i = 0; i < size; i++) {
      const a = i < span ? (samples[s0 + i] ?? 0) * win[i] : 0;
      const b = i < span && t + 1 < n ? (samples[s1 + i] ?? 0) * win[i] : 0;
      fft.set(i, a, b);
    }
    fft.run(magA, magB);
    lay(magA, t);
    if (t + 1 < n) lay(magB, t + 1);
    if (t % 8 === 0) await pace.tick((0.55 * t) / n);
  }

  // The tuning: where, between one semitone and the next, the peaks of the whole record sit.
  let x = 0;
  let y = 0;
  for (let j = 12 * FINE; j < 72 * FINE; j++) {
    let sum = 0;
    for (let t = 0; t < n; t++) sum += axis[t * AXIS + j];
    x += sum * Math.cos((2 * Math.PI * j) / FINE);
    y += sum * Math.sin((2 * Math.PI * j) / FINE);
  }
  const off = Math.atan2(y, x) / (2 * Math.PI);
  const tuning = 440 * Math.pow(2, off / 12);

  const shapes = noteShapes(opts.fall ?? 0.7);
  const gram = new Float32Array(NOTES * NOTES);
  for (let a = 0; a < NOTES; a++) {
    for (let b = a; b < NOTES; b++) {
      let v = 0;
      for (let j = 0; j < AXIS; j++) v += shapes[a][j] * shapes[b][j];
      gram[a * NOTES + b] = v;
      gram[b * NOTES + a] = v;
    }
  }
  const HALF = 9;
  const near = new Float32Array(2 * HALF + 1);
  let nearSum = 0;
  for (let i = 0; i < near.length; i++) {
    near[i] = 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (near.length - 1));
    nearSum += near[i];
  }
  for (let i = 0; i < near.length; i++) near[i] /= nearSum;

  const low = new Float32Array(NOTES);
  const high = new Float32Array(NOTES);
  for (let i = 0; i < NOTES; i++) {
    const p = (Math.PI * (i + 0.5)) / (112 / 3);
    low[i] = p < Math.PI ? Math.sin(p) ** 2 : 0;
    high[i] = Math.sin((Math.PI * (i + 0.5)) / NOTES) ** 2;
  }

  const data = new Float32Array(n * 24);
  const tuned = new Float32Array(AXIS);
  const flat = new Float32Array(AXIS);
  const want = new Float32Array(NOTES);
  const got = new Float32Array(NOTES);
  const live = new Int32Array(NOTES);
  const shift = off * FINE;
  for (let t = 0; t < n; t++) {
    const at = t * AXIS;
    for (let j = 0; j < AXIS; j++) {
      const p = j + shift;
      const a = Math.floor(p);
      const f = p - a;
      tuned[j] = a >= 0 && a + 1 < AXIS ? axis[at + a] * (1 - f) + axis[at + a + 1] * f : 0;
    }
    for (let j = 0; j < AXIS; j++) {
      let mean = 0;
      for (let i = -HALF; i <= HALF; i++) mean += near[i + HALF] * (tuned[j + i] ?? tuned[j]);
      let spread = 0;
      for (let i = -HALF; i <= HALF; i++) {
        const d = (tuned[j + i] ?? tuned[j]) - mean;
        spread += near[i + HALF] * d * d;
      }
      const over = tuned[j] - mean;
      flat[j] = spread > 0 && over > 0 ? over / Math.sqrt(spread) : 0;
    }
    // Only a note whose own pitch is sounding can be there.
    let count = 0;
    for (let k = 0; k < NOTES; k++) {
      const c = FINE * (k + 1);
      got[k] = 0;
      if (flat[c - 1] + flat[c] + flat[c + 1] > 0) {
        let v = 0;
        const s = shapes[k];
        for (let j = c - 1; j < AXIS; j++) if (s[j] !== 0) v += s[j] * flat[j];
        want[k] = v;
        live[count++] = k;
      }
    }
    for (let sweep = 0; sweep < 40; sweep++) {
      let moved = 0;
      for (let a = 0; a < count; a++) {
        const k = live[a];
        const row = k * NOTES;
        let v = want[k];
        for (let b = 0; b < count; b++) v -= gram[row + live[b]] * got[live[b]];
        const next = Math.max(0, got[k] + v / gram[row + k]);
        moved = Math.max(moved, Math.abs(next - got[k]));
        got[k] = next;
      }
      if (moved < 0.004) break;
    }
    for (let a = 0; a < count; a++) {
      const k = live[a];
      data[t * 24 + (k % 12)] += got[k] * low[k];
      data[t * 24 + 12 + (k % 12)] += got[k] * high[k];
    }
    if (t % 16 === 0) await pace.tick(0.55 + (0.45 * t) / n);
  }
  return { n, hop: CHROMA_HOP_S, data, tuning, level };
}
