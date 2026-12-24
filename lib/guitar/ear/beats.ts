/**
 * From "a beat here, perhaps" to a steady row of beats, and from beats to bars.
 *
 * The network says how likely a beat is at each moment. Music keeps time, so
 * the beats are read as the one steady row that explains those guesses best:
 * a path through every tempo from slow to quick, where changing tempo costs
 * something (after Krebs, Boeck and Widmer, "An efficient state space model
 * for joint tempo and meter tracking", ISMIR 2015). Bars are then read along
 * the beats in the same way, in fours or in threes.
 */

import type { BeatView, ChordView } from './net';

export interface Beats {
  /** When each beat falls, in seconds. */
  times: number[];
  /** Where in its bar each beat is, from 0. */
  place: number[];
  /** Beats to a bar. */
  per: 3 | 4;
  /** Beats a minute, of the middle beat. */
  tempo: number;
  /** How much better the bars fit where they were put than one beat along, for each beat, in log odds. */
  sure: number;
}

const SLOWEST = 50;
const QUICKEST = 215;

const lsig = (x: number): number => (x < 0 ? x - Math.log1p(Math.exp(x)) : -Math.log1p(Math.exp(-x)));

/** The steady row of beats that explains the guesses best, as moments. */
export function steadyBeats(odds: Float32Array, hop: number, centre = 112): number[] {
  const n = odds.length;
  const lo = Math.round(60 / QUICKEST / hop);
  const hi = Math.round(60 / SLOWEST / hop);
  const T = hi - lo + 1;
  if (n < hi * 2) return [];
  const start = new Int32Array(T + 1);
  for (let i = 0; i < T; i++) start[i + 1] = start[i] + lo + i;
  const S = start[T];
  // A tempo may drift from beat to beat, but not leap.
  const move = new Float32Array(T * T);
  for (let a = 0; a < T; a++) for (let b = 0; b < T; b++) move[a * T + b] = -90 * Math.abs((lo + b) / (lo + a) - 1);
  const like = new Float32Array(T);
  for (let i = 0; i < T; i++) like[i] = -0.5 * Math.pow(Math.log2(60 / ((lo + i) * hop) / centre) / 0.75, 2);
  let now = new Float32Array(S);
  let next = new Float32Array(S);
  for (let i = 0; i < T; i++) for (let j = start[i]; j < start[i + 1]; j++) now[j] = like[i];
  const back = new Uint8Array(n * T);
  const wide = new Int32Array(T);
  for (let i = 0; i < T; i++) wide[i] = Math.max(1, Math.round((lo + i) / 16));
  for (let t = 0; t < n; t++) {
    const on = lsig(odds[t]);
    const off = lsig(-odds[t]) - Math.log(15);
    for (let b = 0; b < T; b++) {
      let best = -Infinity;
      let from = 0;
      for (let a = 0; a < T; a++) {
        const v = now[start[a + 1] - 1] + move[a * T + b];
        if (v > best) {
          best = v;
          from = a;
        }
      }
      back[t * T + b] = from;
      const s = start[b];
      next[s] = best + on;
      const e = start[b + 1];
      for (let j = s + 1; j < e; j++) next[j] = now[j - 1] + (j - s < wide[b] ? on : off);
    }
    const x = now;
    now = next;
    next = x;
    if ((t & 63) === 0) {
      let top = -Infinity;
      for (let j = 0; j < S; j++) if (now[j] > top) top = now[j];
      for (let j = 0; j < S; j++) now[j] -= top;
    }
  }
  let at = 0;
  for (let j = 1; j < S; j++) if (now[j] > now[at]) at = j;
  let tempo = 0;
  while (start[tempo + 1] <= at) tempo++;
  let t = n - 1 - (at - start[tempo]);
  const out: number[] = [];
  while (t >= 0) {
    out.push(t);
    const from = back[t * T + tempo];
    tempo = from;
    t -= lo + from;
  }
  return out.reverse();
}

/** Nudge each beat on to the peak it belongs to, to a finer grain than the moments themselves. */
function settle(beats: number[], odds: Float32Array): number[] {
  return beats.map((b) => {
    let k = b;
    for (let j = Math.max(1, b - 2); j <= Math.min(odds.length - 2, b + 2); j++) if (odds[j] > odds[k]) k = j;
    if (odds[k] < -2 || k < 1 || k >= odds.length - 1) return b;
    const [x, y, z] = [odds[k - 1], odds[k], odds[k + 1]];
    const d = x - 2 * y + z;
    return k + (d < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (x - z)) / d)) : 0);
  });
}

const around = (x: Float32Array, at: number, wide: number): number => {
  let top = -Infinity;
  for (let j = Math.max(0, Math.floor(at - wide)); j <= Math.min(x.length - 1, Math.ceil(at + wide)); j++) if (x[j] > top) top = x[j];
  return top === -Infinity ? -6 : top;
};

/** Which beats begin a bar. A bar may be cut short now and then, as songs do, but it costs. */
export function barsAlong(score: number[], per: number, slip = -7): { place: number[]; total: number } {
  const n = score.length;
  let now = new Float32Array(per);
  const back = new Uint8Array(n * per);
  for (let i = 0; i < n; i++) {
    const next = new Float32Array(per);
    let top = 0;
    for (let p = 1; p < per; p++) if (now[p] > now[top]) top = p;
    for (let p = 0; p < per; p++) {
      const usual = (p + per - 1) % per;
      const leap = now[top] + slip;
      const from = i === 0 || now[usual] >= leap ? usual : top;
      back[i * per + p] = from;
      const here = score[i];
      next[p] = (i === 0 ? 0 : from === usual ? now[usual] : leap) + (p === 0 ? here : -here / (per - 1));
    }
    now = next;
  }
  let at = 0;
  for (let p = 1; p < per; p++) if (now[p] > now[at]) at = p;
  const place = new Array<number>(n);
  const total = now[at];
  for (let i = n - 1; i >= 0; i--) {
    place[i] = at;
    at = back[i * per + at];
  }
  return { place, total };
}

/** Beats and bars from what the two networks heard. */
export function findBeats(view: BeatView, chords: ChordView | null, opts: { barWeight?: number; chordWeight?: number } = {}): Beats {
  const raw = steadyBeats(view.beats, view.hop);
  const fine = settle(raw, view.beats);
  const times = fine.map((b) => b * view.hop);
  const w1 = opts.barWeight ?? 1;
  const w2 = opts.chordWeight ?? 0.5;
  const score = fine.map((b, i) => {
    const m = Math.max(-5, Math.min(4, around(view.bars, b, 2)));
    const c = chords ? Math.max(-4, Math.min(3, around(chords.bars, times[i] / chords.hop, 0.8))) : 0;
    return w1 * m + w2 * c;
  });
  const mean = score.reduce((a, b) => a + b, 0) / Math.max(1, score.length);
  const level = score.map((s) => s - mean);
  const four = barsAlong(level, 4);
  const three = barsAlong(level, 3);
  // Songs in three are one in twenty, so they have to make their case.
  const per: 3 | 4 = three.total > four.total * 1.08 + 4 ? 3 : 4;
  const best = per === 3 ? three : four;
  const gaps = times.slice(1).map((t, i) => t - times[i]).sort((a, b) => a - b);
  const mid = gaps[Math.floor(gaps.length / 2)] ?? 0.5;
  return { times, place: best.place, per, tempo: 60 / mid, sure: best.total / Math.max(1, times.length) };
}
