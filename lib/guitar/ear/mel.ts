/**
 * The sound of a recording as the foot tapping network wants it: 128 bands,
 * fifty times a second.
 *
 * The network learned from the spectrograms that Foscarin, Schlueter and
 * Widmer published with "Beat This! Accurate beat tracking without DBN
 * postprocessing" (ISMIR 2024), so this makes the same picture: 1024 samples
 * at 22050 Hz, Slaney's mel scale from 30 to 11000 Hz, magnitudes, then the
 * logarithm of one plus a thousand times that.
 */

import { NO_PACE, type Pace } from './chroma';
import { FFT } from '../dsp/fft';

export const MEL_RATE = 22050;
const SIZE = 1024;
const HOP = 441;
const BANDS = 128;

const toMel = (f: number): number => (f < 1000 ? (3 * f) / 200 : 15 + Math.log(f / 1000) / (Math.log(6.4) / 27));
const toHz = (m: number): number => (m < 15 ? (200 * m) / 3 : 1000 * Math.exp((Math.log(6.4) / 27) * (m - 15)));

function bands(): { from: number; w: Float32Array }[] {
  const lo = toMel(30);
  const hi = toMel(11000);
  const edge = Array.from({ length: BANDS + 2 }, (_, i) => toHz(lo + ((hi - lo) * i) / (BANDS + 1)));
  const bin = MEL_RATE / SIZE;
  return Array.from({ length: BANDS }, (_, b) => {
    const [l, c, r] = [edge[b], edge[b + 1], edge[b + 2]];
    const from = Math.max(0, Math.ceil(l / bin));
    const to = Math.min(SIZE / 2, Math.floor(r / bin));
    const w = new Float32Array(Math.max(0, to - from + 1));
    for (let i = from; i <= to; i++) {
      const f = i * bin;
      w[i - from] = Math.max(0, Math.min((f - l) / (c - l), (r - f) / (r - c)));
    }
    return { from, w };
  });
}

export interface Mel {
  n: number;
  hop: number;
  data: Float32Array;
}

/** `samples` is one channel at 22050 Hz. */
export async function melOf(samples: Float32Array, pace: Pace = NO_PACE): Promise<Mel> {
  const n = Math.floor(samples.length / HOP) + 1;
  const data = new Float32Array(n * BANDS);
  const fft = new FFT(SIZE);
  const win = new Float32Array(SIZE);
  for (let i = 0; i < SIZE; i++) win[i] = (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE)) / Math.sqrt(SIZE);
  const bank = bands();
  const frame = new Float32Array(SIZE);
  const mag = new Float32Array(SIZE / 2 + 1);
  const last = samples.length - 1;
  for (let t = 0; t < n; t++) {
    const s = t * HOP - SIZE / 2;
    for (let i = 0; i < SIZE; i++) {
      let j = s + i;
      if (j < 0) j = -j;
      if (j > last) j = 2 * last - j;
      frame[i] = (samples[j] ?? 0) * win[i];
    }
    fft.magnitudes(frame, mag);
    const at = t * BANDS;
    for (let b = 0; b < BANDS; b++) {
      const { from, w } = bank[b];
      let v = 0;
      for (let i = 0; i < w.length; i++) v += w[i] * mag[from + i];
      data[at + b] = Math.log1p(1000 * v);
    }
    if (t % 64 === 0) await pace.tick(t / n);
  }
  return { n, hop: HOP / MEL_RATE, data };
}

/** Any rate to any other, with what would fold back taken out first. */
export function resample(samples: Float32Array, from: number, to: number): Float32Array {
  if (Math.abs(from - to) < 1e-6) return samples;
  const step = from / to;
  const cut = 0.47 * Math.min(1, to / from);
  const HALF = Math.ceil(12 / Math.min(1, to / from));
  const GRID = 256;
  const table = new Float32Array(HALF * GRID + 2);
  for (let i = 0; i < table.length; i++) {
    const x = i / GRID;
    const w = x < HALF ? 0.42 + 0.5 * Math.cos((Math.PI * x) / HALF) + 0.08 * Math.cos((2 * Math.PI * x) / HALF) : 0;
    const a = 2 * Math.PI * cut * x;
    table[i] = 2 * cut * (x === 0 ? 1 : Math.sin(a) / a) * w;
  }
  const n = Math.floor(samples.length / step);
  const out = new Float32Array(n);
  for (let j = 0; j < n; j++) {
    const at = j * step;
    const a = Math.max(0, Math.ceil(at - HALF));
    const b = Math.min(samples.length - 1, Math.floor(at + HALF));
    let v = 0;
    for (let i = a; i <= b; i++) {
      const p = Math.abs(i - at) * GRID;
      const k = p | 0;
      v += samples[i] * (table[k] + (table[k + 1] - table[k]) * (p - k));
    }
    out[j] = v;
  }
  return out;
}
