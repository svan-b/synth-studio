/**
 * Two small networks: one names the chord of each moment, the other taps its
 * foot. Between them they hold some eighty thousand numbers, a hundredth of a
 * photograph, and they run on the iPad itself, so that no recording ever
 * leaves it.
 *
 * What they learned from, and how well they do on songs they had never heard,
 * is written down in docs/GUITAR.md.
 */

import { NO_PACE, type Chroma, type Pace } from './chroma';

export interface Tensor {
  shape: number[];
  data: Float32Array;
}

export type Weights = Record<string, Tensor>;

/** The file the weights travel in: a line of JSON saying what is where, then whole numbers of two bytes each. */
export function readWeights(buffer: ArrayBuffer): Weights {
  const head = new DataView(buffer).getUint32(0, true);
  const list = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, head))) as { name: string; shape: number[]; scale: number }[];
  const out: Weights = {};
  let at = 4 + head;
  for (const t of list) {
    const n = t.shape.reduce((a, b) => a * b, 1);
    const ints = new Int16Array(buffer.slice(at, at + n * 2));
    const data = new Float32Array(n);
    for (let i = 0; i < n; i++) data[i] = ints[i] * t.scale;
    out[t.name] = { shape: t.shape, data };
    at += n * 2;
  }
  return out;
}

let loading: Promise<Weights> | null = null;

/** The weights that come with the app. */
export function earWeights(): Promise<Weights> {
  loading ??= fetch('/guitar/ear.bin')
    .then((r) => {
      if (!r.ok) throw new Error('ear.bin did not load');
      return r.arrayBuffer();
    })
    .then(readWeights)
    .catch((err) => {
      loading = null;
      throw err;
    });
  return loading;
}

const get = (w: Weights, name: string): Tensor => {
  const t = w[name];
  if (!t) throw new Error(`the ear has no ${name}`);
  return t;
};

/** How many blocks of a kind there are. */
function count(w: Weights, prefix: string): number {
  let n = 0;
  while (w[`${prefix}.${n}.t.weight`]) n++;
  return n;
}

/** Each moment brought to one level, then each channel given its own. `x` is laid out moment, channel, place. */
function level(x: Float32Array, n: number, c: number, p: number, g: Float32Array, b: Float32Array, eps: number, out: Float32Array): void {
  const size = c * p;
  for (let t = 0; t < n; t++) {
    const at = t * size;
    let sum = 0;
    for (let i = 0; i < size; i++) sum += x[at + i] * x[at + i];
    const k = 1 / Math.sqrt(sum / size + eps);
    for (let ch = 0; ch < c; ch++) {
      const row = at + ch * p;
      for (let i = 0; i < p; i++) out[row + i] = x[row + i] * k * g[ch] + b[ch];
    }
  }
}

/** Each channel looks along time for itself. */
function along(x: Float32Array, n: number, c: number, p: number, w: Float32Array, k: number, dil: number, bias: Float32Array, out: Float32Array): void {
  const size = c * p;
  const half = k >> 1;
  for (let t = 0; t < n; t++) {
    const at = t * size;
    for (let ch = 0; ch < c; ch++) for (let i = 0; i < p; i++) out[at + ch * p + i] = bias[ch];
    for (let j = 0; j < k; j++) {
      const s = t + (j - half) * dil;
      if (s < 0 || s >= n) continue;
      const from = s * size;
      for (let ch = 0; ch < c; ch++) {
        const v = w[ch * k + j];
        const a = at + ch * p;
        const b = from + ch * p;
        for (let i = 0; i < p; i++) out[a + i] += v * x[b + i];
      }
    }
    for (let i = 0; i < size; i++) if (out[at + i] < 0) out[at + i] = 0;
  }
}

export interface ChordView {
  n: number;
  hop: number;
  /** For each moment, 25 log chances: major from A, minor from A, and no chord. */
  chords: Float32Array;
  /** For each moment, the chance that a bar begins there, before squashing. */
  bars: Float32Array;
}

export const CHORD_CLASSES = 25;

/** What chord each moment holds. */
export async function hearChords(chroma: Chroma, w: Weights, pace: Pace = NO_PACE): Promise<ChordView> {
  const n = chroma.n;
  const P = 12;
  const inp = get(w, 'chord.inp.weight');
  const inpB = get(w, 'chord.inp.bias').data;
  const C = inp.shape[0];
  const size = C * P;
  let mean = 0;
  for (let i = 0; i < chroma.data.length; i++) mean += chroma.data[i];
  mean = mean / chroma.data.length + 1e-6;
  const x = new Float32Array(n * 24);
  for (let i = 0; i < x.length; i++) x[i] = Math.sqrt(Math.min(12, Math.max(0, chroma.data[i] / mean)));

  // A look round the circle of notes: every root is treated alike. The weights
  // are laid out so that each note that sounds adds one run of numbers, and a
  // note that does not sound costs nothing.
  const lay = (wt: Float32Array, from: number): Float32Array => {
    const out = new Float32Array(from * P * size);
    for (let ch = 0; ch < C; ch++)
      for (let f = 0; f < from; f++)
        for (let q = 0; q < P; q++)
          for (let p = 0; p < P; p++) out[(f * P + ((p + q) % P)) * size + ch * P + p] = wt[(ch * from + f) * P + q];
    return out;
  };
  const round = async (src: Float32Array, from: number, wt: Float32Array, bias: Float32Array, add: Float32Array | null, dst: Float32Array, done: number, part: number) => {
    const runs = lay(wt, from);
    const inSize = from * P;
    const sum = new Float64Array(size);
    for (let t = 0; t < n; t++) {
      const at = t * inSize;
      const o = t * size;
      for (let ch = 0; ch < C; ch++) for (let p = 0; p < P; p++) sum[ch * P + p] = bias[ch];
      for (let i = 0; i < inSize; i++) {
        const v = src[at + i];
        if (v === 0) continue;
        const r = i * size;
        for (let j = 0; j < size; j += 4) {
          sum[j] += v * runs[r + j];
          sum[j + 1] += v * runs[r + j + 1];
          sum[j + 2] += v * runs[r + j + 2];
          sum[j + 3] += v * runs[r + j + 3];
        }
      }
      if (add) for (let j = 0; j < size; j++) dst[o + j] = add[o + j] + sum[j];
      else for (let j = 0; j < size; j++) dst[o + j] = sum[j];
      if (t % 24 === 0) await pace.tick(done + (part * t) / n);
    }
  };

  let h: Float32Array = new Float32Array(n * size);
  let a: Float32Array = new Float32Array(n * size);
  let b: Float32Array = new Float32Array(n * size);
  await round(x, 2, inp.data, inpB, null, h, 0, 0.04);
  const blocks = count(w, 'chord.blocks');
  for (let k = 0; k < blocks; k++) {
    const name = `chord.blocks.${k}`;
    level(h, n, C, P, get(w, `${name}.n.g`).data, get(w, `${name}.n.b`).data, 1e-5, a);
    const tw = get(w, `${name}.t.weight`);
    along(a, n, C, P, tw.data, tw.shape[2], get(w, `${name}.dil`).data[0], get(w, `${name}.t.bias`).data, b);
    await round(b, C, get(w, `${name}.p.weight`).data, get(w, `${name}.p.bias`).data, h, a, 0.04 + (0.94 * k) / blocks, 0.94 / blocks);
    [h, a] = [a, h];
  }
  level(h, n, C, P, get(w, 'chord.n.g').data, get(w, 'chord.n.b').data, 1e-5, a);
  for (let i = 0; i < a.length; i++) if (a[i] < 0) a[i] = 0;

  const cw = get(w, 'chord.chord.weight').data;
  const cb = get(w, 'chord.chord.bias').data;
  const nw = get(w, 'chord.none.weight').data;
  const nb = get(w, 'chord.none.bias').data[0];
  const dw = get(w, 'chord.down.weight');
  const db = get(w, 'chord.down.bias').data[0];
  const mid = new Float32Array(n * C);
  const chords = new Float32Array(n * CHORD_CLASSES);
  for (let t = 0; t < n; t++) {
    const at = t * size;
    let none = nb;
    for (let ch = 0; ch < C; ch++) {
      let s = 0;
      for (let p = 0; p < P; p++) s += a[at + ch * P + p];
      mid[t * C + ch] = s / P;
      none += (nw[ch] * s) / P;
    }
    const o = t * CHORD_CLASSES;
    let top = none;
    for (let q = 0; q < 2; q++) {
      for (let p = 0; p < P; p++) {
        let v = cb[q];
        for (let ch = 0; ch < C; ch++) v += cw[q * C + ch] * a[at + ch * P + p];
        chords[o + q * P + p] = v;
        if (v > top) top = v;
      }
    }
    chords[o + 24] = none;
    let sum = 0;
    for (let i = 0; i < CHORD_CLASSES; i++) sum += Math.exp(chords[o + i] - top);
    const norm = top + Math.log(sum);
    for (let i = 0; i < CHORD_CLASSES; i++) chords[o + i] -= norm;
  }
  const bars = new Float32Array(n);
  const K = dw.shape[2];
  for (let t = 0; t < n; t++) {
    let v = db;
    for (let j = 0; j < K; j++) {
      const s = t + j - (K >> 1);
      if (s < 0 || s >= n) continue;
      for (let ch = 0; ch < C; ch++) v += dw.data[ch * K + j] * mid[s * C + ch];
    }
    bars[t] = v;
  }
  return { n, hop: chroma.hop, chords, bars };
}

export interface BeatView {
  n: number;
  hop: number;
  /** Log odds of a beat at each moment, and of a bar beginning there. */
  beats: Float32Array;
  bars: Float32Array;
}

/** Where the foot taps. `mel` holds 128 bands for each moment, fifty moments a second. */
export async function hearBeats(mel: { n: number; hop: number; data: Float32Array }, w: Weights, pace: Pace = NO_PACE): Promise<BeatView> {
  const { n } = mel;
  const M = 128;
  const front = get(w, 'beat.front.weight');
  const [F, , KT, KF] = front.shape;
  const fb = get(w, 'beat.front.bias').data;
  const mix = get(w, 'beat.mix.weight');
  const C = mix.shape[0];
  const places = mix.shape[1] / F;
  const mb = get(w, 'beat.mix.bias').data;
  const x = new Float32Array(n * M);
  const up = new Float32Array(n * M);
  for (let i = 0; i < x.length; i++) x[i] = (mel.data[i] - 4) / 2;
  for (let i = M; i < x.length; i++) up[i] = Math.max(0, x[i] - x[i - M]) * 2;
  let h: Float32Array = new Float32Array(n * C);
  const feat = new Float32Array(F * places);
  for (let t = 0; t < n; t++) {
    for (let f = 0; f < F; f++) {
      for (let k = 0; k < places; k++) {
        let v = fb[f];
        for (let j = 0; j < KT; j++) {
          const s = t + j - 1;
          if (s < 0 || s >= n) continue;
          const from = s * M + k * 4;
          const wx = (f * 2 * KT + j) * KF;
          const wu = ((f * 2 + 1) * KT + j) * KF;
          for (let q = 0; q < KF; q++) v += front.data[wx + q] * x[from + q] + front.data[wu + q] * up[from + q];
        }
        feat[f * places + k] = v > 0 ? v : 0;
      }
    }
    for (let c = 0; c < C; c++) {
      let v = mb[c];
      const row = c * F * places;
      for (let i = 0; i < feat.length; i++) v += mix.data[row + i] * feat[i];
      h[t * C + c] = v;
    }
    if (t % 64 === 0) await pace.tick((0.55 * t) / n);
  }
  let a: Float32Array = new Float32Array(n * C);
  const b: Float32Array = new Float32Array(n * C);
  const blocks = count(w, 'beat.blocks');
  for (let k = 0; k < blocks; k++) {
    const name = `beat.blocks.${k}`;
    level(h, n, C, 1, get(w, `${name}.n.g`).data, get(w, `${name}.n.b`).data, 1e-4, a);
    const tw = get(w, `${name}.t.weight`);
    along(a, n, C, 1, tw.data, tw.shape[2], get(w, `${name}.dil`).data[0], get(w, `${name}.t.bias`).data, b);
    const pw = get(w, `${name}.p.weight`).data;
    const pb = get(w, `${name}.p.bias`).data;
    for (let t = 0; t < n; t++) {
      const at = t * C;
      for (let c = 0; c < C; c++) {
        let v = pb[c];
        const row = c * C;
        for (let i = 0; i < C; i++) v += pw[row + i] * b[at + i];
        a[at + c] = h[at + c] + v;
      }
      if (t % 256 === 0) await pace.tick(0.55 + (0.45 * (k + t / n)) / blocks);
    }
    [h, a] = [a, h];
  }
  level(h, n, C, 1, get(w, 'beat.n.g').data, get(w, 'beat.n.b').data, 1e-4, a);
  const ow = get(w, 'beat.out.weight').data;
  const ob = get(w, 'beat.out.bias').data;
  const beats = new Float32Array(n);
  const bars = new Float32Array(n);
  for (let t = 0; t < n; t++) {
    let v = ob[0];
    let u = ob[1];
    for (let c = 0; c < C; c++) {
      const s = a[t * C + c];
      if (s <= 0) continue;
      v += ow[c] * s;
      u += ow[C + c] * s;
    }
    beats[t] = v;
    bars[t] = u;
  }
  return { n, hop: mel.hop, beats, bars };
}
