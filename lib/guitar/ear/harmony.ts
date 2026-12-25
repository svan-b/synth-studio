/**
 * From "this moment sounds like C, or perhaps A minor" to the chords of a
 * song, beat by beat.
 *
 * A moment on its own is often in doubt. A song is not: it keeps to a key, it
 * goes from chord to chord in ways songs do, and it changes chord on the first
 * beat of a bar far more often than on the second. How often each of those
 * happens was counted from some seven hundred chart songs written out by ear,
 * the McGill Billboard set (Burgoyne, Wild and Fujinaga, ISMIR 2011). The
 * chords read out are the ones that fit the sound and the habits of songs at
 * once.
 */

import type { Beats } from './beats';
import { CHORD_CLASSES, type ChordView, type Weights } from './net';

/** Chord classes count major from A, then minor from A, then no chord. */
export const NO_CHORD = 24;

export interface HeardChords {
  /** One class a beat. */
  chords: number[];
  /** The key at each beat: the note it rests on, from A, and whether it is minor. */
  keys: { tonic: number; minor: boolean }[];
  /** For each beat, how well each class fits the sound alone, as a log chance. */
  fit: Float32Array;
}

export interface HarmonyOptions {
  /** How much one beat of sound counts for against the habits of songs. */
  sound?: number;
  /** How much the usual moves from chord to chord count. */
  habit?: number;
  /** What it costs to change key. */
  keyCost?: number;
}

/** Chance that a chord changes on each beat of a bar, counted from the same songs, and never quite nothing. */
const CHANGE: Record<3 | 4, number[]> = { 4: [0.66, 0.035, 0.19, 0.045], 3: [0.53, 0.02, 0.03] };

/** The sound of each beat: every moment inside it, the middle more than the edges. */
export function fitOfBeats(view: ChordView, times: number[]): Float32Array {
  const n = times.length;
  const C = CHORD_CLASSES;
  const out = new Float32Array(n * C);
  for (let k = 0; k < n; k++) {
    const a = times[k] / view.hop;
    const b = (times[k + 1] ?? times[k] + (times[k] - (times[k - 1] ?? times[k] - 0.5))) / view.hop;
    let sum = 0;
    for (let t = Math.max(0, Math.floor(a)); t <= Math.min(view.n - 1, Math.ceil(b)); t++) {
      const x = (t - a) / Math.max(1e-6, b - a);
      const w = x <= -0.05 || x >= 1.05 ? 0 : Math.sin(Math.PI * Math.min(1, Math.max(0, (x + 0.05) / 1.1))) + 0.05;
      if (w <= 0) continue;
      sum += w;
      for (let c = 0; c < C; c++) out[k * C + c] += w * view.chords[t * C + c];
    }
    if (sum > 0) for (let c = 0; c < C; c++) out[k * C + c] /= sum;
    else for (let c = 0; c < C; c++) out[k * C + c] = -Math.log(C);
  }
  return out;
}

/**
 * Songs say things more than once. The second verse has the chords of the
 * first, and a bar that was hard to hear in one is often plain in the other.
 * Each bar is heard again as the average of itself and the bars that sit in
 * the same place in a passage like its own, more of those that are more alike.
 */
export function foldRepeats(fit: Float32Array, beats: Pick<Beats, 'place' | 'per'>, opts: { reach?: number; strict?: number; own?: number } = {}): Float32Array {
  const C = CHORD_CLASSES;
  const { place, per } = beats;
  const reach = opts.reach ?? 5;
  const strict = opts.strict ?? 0.03;
  const own = opts.own ?? 1;
  const starts: number[] = [];
  place.forEach((p, i) => {
    if (p === 0 && i + per <= place.length && place.slice(i, i + per).every((q, j) => q === j)) starts.push(i);
  });
  const B = starts.length;
  if (B < 8) return fit;
  const prob = new Float32Array(fit.length);
  for (let i = 0; i < fit.length; i++) prob[i] = Math.exp(0.5 * fit[i]);
  // How alike two bars are, beat for beat: 1 for the same, 0 for nothing in common.
  const alike = new Float32Array(B * B);
  for (let a = 0; a < B; a++) {
    for (let b = a; b < B; b++) {
      let s = 0;
      for (let k = 0; k < per; k++) {
        const x = (starts[a] + k) * C;
        const y = (starts[b] + k) * C;
        for (let c = 0; c < C; c++) s += prob[x + c] * prob[y + c];
      }
      alike[a * B + b] = s / per;
      alike[b * B + a] = s / per;
    }
  }
  const out = fit.slice();
  for (let a = 0; a < B; a++) {
    let sum = own;
    const mix = new Float32Array(per * C);
    for (let k = 0; k < per * C; k++) mix[k] = own * fit[starts[a] * C + k];
    for (let b = 0; b < B; b++) {
      if (a === b) continue;
      let s = 0;
      let w = 0;
      for (let d = -reach; d <= reach; d++) {
        if (a + d < 0 || b + d < 0 || a + d >= B || b + d >= B) continue;
        const h = d === 0 ? 1 : 1 - Math.abs(d) / (reach + 1);
        s += h * alike[(a + d) * B + b + d];
        w += h;
      }
      const v = Math.exp((s / w - 0.92) / strict);
      if (v < 0.02) continue;
      const u = Math.min(1, v);
      sum += u;
      for (let k = 0; k < per * C; k++) mix[k] += u * fit[starts[b] * C + k];
    }
    for (let k = 0; k < per * C; k++) out[starts[a] * C + k] = mix[k] / sum;
  }
  return out;
}

export function readHarmony(view: ChordView, beats: Pick<Beats, 'times' | 'place' | 'per'>, w: Weights, opts: HarmonyOptions = {}, given?: Float32Array): HeardChords {
  const sound = opts.sound ?? 4;
  const habit = opts.habit ?? 0.5;
  const keyCost = opts.keyCost ?? -10;
  const C = CHORD_CLASSES;
  const n = beats.times.length;
  const fit = given ?? fitOfBeats(view, beats.times);
  const use = w['song.use'].data;
  const move = w['song.move'].data;
  const KEYS = 24;
  const S = KEYS * C;
  // What it costs to go from chord to chord in each key, laid out once.
  const step = new Float32Array(KEYS * C * C);
  for (let key = 0; key < KEYS; key++) {
    const tonic = key % 12;
    const mode = key >= 12 ? 1 : 0;
    const rel = (c: number) => ((c % 12) - tonic + 12) % 12 + (c >= 12 ? 12 : 0);
    for (let a = 0; a < C; a++) {
      for (let b = 0; b < C; b++) {
        let v: number;
        if (a === b) v = 0;
        else if (b === NO_CHORD) v = -4.5;
        else if (a === NO_CHORD) v = use[mode * 24 + rel(b)];
        else v = move[(mode * 24 + rel(a)) * 24 + rel(b)];
        step[(key * C + a) * C + b] = habit * v;
      }
    }
  }
  let now = new Float32Array(S);
  let next = new Float32Array(S);
  const back = new Uint16Array(n * S);
  for (let key = 0; key < KEYS; key++) {
    const mode = key >= 12 ? 1 : 0;
    for (let c = 0; c < C; c++) {
      const start = c === NO_CHORD ? -2 : habit * use[mode * 24 + ((c % 12) - (key % 12) + 12) % 12 + (c >= 12 ? 12 : 0)];
      now[key * C + c] = start + (mode ? -1.6 : -0.17) + sound * fit[c];
    }
  }
  for (let k = 1; k < n; k++) {
    const p = CHANGE[beats.per][beats.place[k]] ?? 0.1;
    const go = Math.log(p);
    const stay = Math.log(1 - p);
    // The best key for each chord, for a song that moves to another key.
    for (let b = 0; b < C; b++) {
      let topAny = -Infinity;
      let fromAny = 0;
      for (let key = 0; key < KEYS; key++) {
        const base = key * C;
        let best = now[base + b] + stay;
        let from = base + b;
        const col = base * C + b;
        for (let a = 0; a < C; a++) {
          if (a === b) continue;
          const v = now[base + a] + go + step[col + a * C];
          if (v > best) {
            best = v;
            from = base + a;
          }
        }
        next[base + b] = best;
        back[k * S + base + b] = from;
        if (best > topAny) {
          topAny = best;
          fromAny = from;
        }
      }
      for (let key = 0; key < KEYS; key++) {
        const i = key * C + b;
        if (topAny + keyCost > next[i]) {
          next[i] = topAny + keyCost;
          back[k * S + i] = fromAny;
        }
      }
    }
    let top = -Infinity;
    for (let i = 0; i < S; i++) {
      next[i] += sound * fit[k * C + (i % C)];
      if (next[i] > top) top = next[i];
    }
    for (let i = 0; i < S; i++) next[i] -= top;
    const x = now;
    now = next;
    next = x;
  }
  let at = 0;
  for (let i = 1; i < S; i++) if (now[i] > now[at]) at = i;
  const chords = new Array<number>(n);
  const keys = new Array<{ tonic: number; minor: boolean }>(n);
  for (let k = n - 1; k >= 0; k--) {
    chords[k] = at % C;
    const key = Math.floor(at / C);
    keys[k] = { tonic: key % 12, minor: key >= 12 };
    at = back[k * S + at];
  }
  return { chords, keys, fit };
}
