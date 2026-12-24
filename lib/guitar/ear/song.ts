/**
 * A whole recording, listened to from end to end: its tuning, its beats, its
 * bars, its key and its chords.
 */

import { findBeats } from './beats';
import { NO_PACE, chromaOf, toEarRate, type Pace } from './chroma';
import { NO_CHORD, fitOfBeats, foldRepeats, readHarmony } from './harmony';
import { MEL_RATE, melOf, resample } from './mel';
import { CHORD_CLASSES, hearBeats, hearChords, type Weights } from './net';

export interface HeardBar {
  /** When each counted beat of the bar falls, in seconds from the start of the recording. */
  beats: number[];
  /** The chord on each beat, as a class: major from A, then minor from A, then no chord. */
  chords: number[];
  /** What else each bar might be, likeliest first, not counting what it was taken for. */
  others: number[];
  /** How sure the ear is of the bar, 0 to 1. */
  sure: number;
}

export interface HeardSong {
  /** Seconds the recording lasts. */
  seconds: number;
  /** What the recording takes A to be, in Hz. */
  tuning: number;
  /** Beats to a bar. */
  per: 3 | 4;
  /** Beats a minute. */
  tempo: number;
  key: { tonic: number; minor: boolean };
  bars: HeardBar[];
  /** When the last bar ends. */
  end: number;
  /** How sure the ear is of the whole, 0 to 1. */
  sure: number;
}

/** One part of a longer job, told apart so the whole counts up evenly. */
function share(pace: Pace, from: number, part: number): Pace {
  return { tick: (done) => pace.tick(from + part * done) };
}

export class NothingHeard extends Error {}

export async function hearSong(samples: Float32Array, rate: number, w: Weights, pace: Pace = NO_PACE): Promise<HeardSong> {
  const seconds = samples.length / rate;
  if (seconds < 8) throw new NothingHeard('Too short');
  let peak = 0;
  for (let i = 0; i < samples.length; i += 7) peak = Math.max(peak, Math.abs(samples[i]));
  if (peak < 1e-4) throw new NothingHeard('Silent');
  let mid = resample(samples, rate, MEL_RATE);
  // Every recording is brought to one level first, a quiet one from across the room like a loud one from a file.
  let sum = 0;
  for (let i = 0; i < mid.length; i++) sum += mid[i] * mid[i];
  const gain = 0.12 / Math.max(1e-6, Math.sqrt(sum / mid.length));
  mid = mid === samples ? mid.slice() : mid;
  for (let i = 0; i < mid.length; i++) mid[i] *= gain;
  await pace.tick(0.04);
  const mel = await melOf(mid, share(pace, 0.04, 0.14));
  const beatView = await hearBeats(mel, w, share(pace, 0.18, 0.3));
  const low = toEarRate(mid, MEL_RATE);
  const chroma = await chromaOf(low.samples, low.rate, { pace: share(pace, 0.48, 0.2) });
  const chordView = await hearChords(chroma, w, share(pace, 0.68, 0.28));
  const beats = findBeats(beatView, chordView);
  await pace.tick(0.97);
  if (beats.times.length < beats.per * 4) throw new NothingHeard('No beat');
  const fit = foldRepeats(fitOfBeats(chordView, beats.times), beats);
  const heard = readHarmony(chordView, beats, w, {}, fit);
  await pace.tick(0.99);

  const C = CHORD_CLASSES;
  const { per } = beats;
  const starts: number[] = [];
  beats.place.forEach((p, i) => p === 0 && starts.push(i));
  const bars: HeardBar[] = [];
  const last = beats.times.length;
  const gap = 60 / beats.tempo;
  starts.forEach((s, b) => {
    const e = Math.min(starts[b + 1] ?? last, s + per);
    const count = e - s;
    if (count < Math.min(2, per - 1)) return;
    const times: number[] = [];
    const chords: number[] = [];
    // A bar cut short is laid out over the usual number of beats, so the chart stays even and only its clock runs quicker.
    const until = beats.times[e] ?? beats.times[e - 1] + gap;
    for (let k = 0; k < per; k++) {
      const p = (k * count) / per;
      const a = s + Math.floor(p);
      const t0 = beats.times[a] ?? until;
      const t1 = beats.times[a + 1] ?? until;
      times.push(count === per ? beats.times[s + k] : t0 + (t1 - t0) * (p - Math.floor(p)));
      chords.push(heard.chords[Math.min(e - 1, a)]);
    }
    const score = new Float32Array(C);
    for (let i = s; i < e; i++) for (let c = 0; c < C; c++) score[c] += fit[i * C + c] / count;
    const order = Array.from({ length: C }, (_, c) => c).sort((x, y) => score[y] - score[x]);
    const others = order.filter((c) => c !== NO_CHORD && !chords.includes(c)).slice(0, 5);
    let sure = 0;
    for (let i = s; i < e; i++) sure += Math.exp(fit[i * C + heard.chords[i]]) / count;
    bars.push({ beats: times, chords, others, sure });
  });
  // The quiet before the first note and after the last is left off, and so are bars with no chord in them at either end.
  while (bars.length > 0 && bars[0].chords.every((c) => c === NO_CHORD)) bars.shift();
  let end = bars.length > 0 ? bars[bars.length - 1].beats[per - 1] + gap : 0;
  while (bars.length > 0 && bars[bars.length - 1].chords.every((c) => c === NO_CHORD)) end = bars.pop()!.beats[0];
  if (bars.length < 4) throw new NothingHeard('No chords');
  const mid2 = heard.keys[Math.floor(heard.keys.length / 2)];
  return {
    seconds,
    tuning: chroma.tuning,
    per,
    tempo: Math.round(beats.tempo * 10) / 10,
    key: mid2,
    bars,
    end: Math.min(end, seconds),
    sure: bars.reduce((a, b) => a + b.sure, 0) / bars.length,
  };
}
