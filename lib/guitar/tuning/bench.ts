/**
 * A bench for trying the tuner: a recorded string, put out of tune, heard across a room through a
 * small microphone, and fed to the tuner exactly as the app feeds it. Used by the tests only.
 */

import fs from 'node:fs';
import path from 'node:path';
import { TunerInput, type PitchReading } from '../dsp/pitch';
import { OPEN_MIDI, midiToFreq, type StringNo } from '../music/theory';
import { TuningSession, type TunerEvent, type TunerReading } from './follow';

/** The file each open string is kept in, within a guitar's folder. */
export const STRING_FILE: Record<StringNo, string> = { 6: 'E2', 5: 'A2', 4: 'D3', 3: 'G3', 2: 'B3', 1: 'E4' };

export function readWav(file: string): { data: Float32Array; rate: number } {
  const buf = fs.readFileSync(file);
  let pos = 12;
  let rate = 44100;
  let bits = 16;
  let channels = 1;
  while (pos + 8 <= buf.length) {
    const id = buf.toString('ascii', pos, pos + 4);
    const size = buf.readUInt32LE(pos + 4);
    if (id === 'fmt ') {
      channels = buf.readUInt16LE(pos + 10);
      rate = buf.readUInt32LE(pos + 12);
      bits = buf.readUInt16LE(pos + 22);
    } else if (id === 'data') {
      const frames = Math.floor(Math.min(size, buf.length - pos - 8) / (bits / 8) / channels);
      const data = new Float32Array(frames);
      for (let i = 0; i < frames; i++) data[i] = buf.readInt16LE(pos + 8 + i * channels * 2) / 32768;
      return { data, rate };
    }
    pos += 8 + size + (size % 2);
  }
  throw new Error(`No audio in ${file}`);
}

/** Save a sound as a 16 bit WAV file, to listen to it or to play it into the app as a pretend microphone. */
export function writeWav(file: string, data: Float32Array, rate: number): void {
  const out = Buffer.alloc(44 + data.length * 2);
  out.write('RIFF', 0, 'ascii');
  out.writeUInt32LE(36 + data.length * 2, 4);
  out.write('WAVEfmt ', 8, 'ascii');
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(1, 22);
  out.writeUInt32LE(rate, 24);
  out.writeUInt32LE(rate * 2, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write('data', 36, 'ascii');
  out.writeUInt32LE(data.length * 2, 40);
  for (let i = 0; i < data.length; i++) out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, data[i])) * 32767), 44 + i * 2);
  fs.writeFileSync(file, out);
}

/** The guitars in a folder of recordings: each a folder of its own holding E2.wav, A2.wav and so on. */
export function guitarsIn(dir: string): string[] {
  if (!dir || !fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((name) => fs.existsSync(path.join(dir, name, 'E2.wav')))
    .sort();
}

/** Play a sound faster or slower by a ratio, which moves its pitch by the same ratio. */
export function resample(sig: Float32Array, ratio: number): Float32Array {
  if (ratio === 1) return sig;
  const n = Math.floor((sig.length - 3) / ratio);
  const out = new Float32Array(Math.max(0, n));
  for (let i = 0; i < n; i++) {
    const x = i * ratio;
    const k = Math.floor(x);
    const f = x - k;
    const p0 = sig[Math.max(0, k - 1)];
    const p1 = sig[k];
    const p2 = sig[k + 1];
    const p3 = sig[k + 2];
    // Catmull-Rom: smooth through the four samples around the point.
    out[i] = p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)));
  }
  return out;
}

/** The same string, tuned off by a number of cents. */
export function detune(sig: Float32Array, cents: number): Float32Array {
  return resample(sig, Math.pow(2, cents / 1200));
}

export function highPass(sig: Float32Array, freq: number, rate: number): Float32Array {
  const w = (2 * Math.PI * freq) / rate;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / Math.SQRT2;
  const a0 = 1 + alpha;
  const b0 = (1 + cos) / 2 / a0;
  const b1 = -(1 + cos) / a0;
  const a1 = (-2 * cos) / a0;
  const a2 = (1 - alpha) / a0;
  const out = new Float32Array(sig.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < sig.length; i++) {
    const y = b0 * sig[i] + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = sig[i];
    y2 = y1;
    y1 = y;
    out[i] = y;
  }
  return out;
}

/** Cut a recording to start just before its note does. */
export function fromOnset(sig: Float32Array, rate: number): Float32Array {
  let peak = 0;
  for (let i = 0; i < sig.length; i++) peak = Math.max(peak, Math.abs(sig[i]));
  let on = 0;
  while (on < sig.length && Math.abs(sig[on]) < 0.05 * peak) on++;
  return sig.subarray(Math.max(0, on - Math.round(0.01 * rate)));
}

/**
 * The pitch a recorded string really sounds at, near the pitch it is meant to. Read from the
 * clean recording by a long comparison of the sound with itself, the plain way, a third of a
 * second into the note. This is what the tuner's answer is held against.
 */
export function truePitch(sig: Float32Array, rate: number, near: number): number {
  const start = Math.round(0.3 * rate);
  const W = Math.min(Math.round(0.3 * rate), sig.length - start - Math.ceil((rate / near) * 1.1) - 2);
  if (W < rate * 0.05) throw new Error('The recording is too short to read its pitch.');
  const lo = Math.floor(rate / (near * Math.pow(2, 80 / 1200)));
  const hi = Math.ceil(rate / (near * Math.pow(2, -80 / 1200)));
  const diff = (lag: number) => {
    let sum = 0;
    for (let i = start; i < start + W; i++) {
      const d = sig[i] - sig[i + lag];
      sum += d * d;
    }
    return sum;
  };
  let best = lo;
  let bestD = Infinity;
  const ds: number[] = [];
  for (let lag = lo; lag <= hi; lag++) {
    const d = diff(lag);
    ds.push(d);
    if (d < bestD) {
      bestD = d;
      best = lag;
    }
  }
  const a = ds[best - lo - 1] ?? bestD;
  const b = bestD;
  const c = ds[best - lo + 1] ?? bestD;
  const denom = a - 2 * b + c;
  const refined = best + (denom !== 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / denom)) : 0);
  return rate / refined;
}

/**
 * A plucked string made from first principles, shaped to do what the recordings of real guitars
 * do and a plain synthesised string does not. Its odd harmonics die away faster than its even
 * ones, so that after half a second a bass string is mostly its second harmonic. The body of the
 * guitar rings near 190 Hz, which lifts whatever harmonic falls there. And the pluck sets the air
 * in the body thumping near 105 Hz for a few hundredths of a second, under every note.
 */
export function stringSound(
  freq: number,
  rate: number,
  o: {
    seconds?: number;
    /** How fast the odd harmonics fall away, per second. */
    oddFade?: number;
    /** What is left of them once they have: 0.2 is a fifth of their first strength, as on the recordings, and 0 is none at all. */
    oddFloor?: number;
    /** The body's thump at the pluck, as a share of the note's loudest moment. */
    thump?: number;
    seed?: number;
  } = {},
): Float32Array {
  const n = Math.round((o.seconds ?? 3.2) * rate);
  const out = new Float32Array(n);
  let s = (o.seed ?? 3) >>> 0;
  const rand = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const oddFade = o.oddFade ?? 3.5;
  const oddFloor = o.oddFloor ?? 0.2;
  for (let h = 1; h <= 40; h++) {
    const fh = freq * h * Math.sqrt(1 + 0.00008 * h * h);
    if (fh > 6000) break;
    const body = 1 + 2.2 * Math.exp(-Math.pow((fh - 190) / 55, 2));
    const amp = (Math.abs(Math.sin(Math.PI * h * 0.19)) / h) * body;
    const decay = 0.5 + 0.3 * h * Math.sqrt(freq / 110);
    const odd = h % 2 === 1;
    const phase = rand() * 2 * Math.PI;
    const w = (2 * Math.PI * fh) / rate;
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      const fade = odd ? oddFloor + (1 - oddFloor) * Math.exp(-oddFade * t) : 1;
      out[i] += amp * fade * Math.exp(-decay * t) * Math.sin(w * i + phase);
    }
  }
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(out[i]));
  const thump = (o.thump ?? 0.5) * peak;
  const wt = (2 * Math.PI * 105) / rate;
  for (let i = 0; i < n && i < rate * 0.4; i++) out[i] += thump * Math.exp(-i / (0.035 * rate)) * Math.sin(wt * i);
  // The pluck itself takes a few thousandths of a second to speak.
  const rise = Math.round(0.004 * rate);
  for (let i = 0; i < rise; i++) out[i] *= i / rise;
  return out;
}

/** Where the guitar is heard from. */
export interface Room {
  /** The loudest moment of each pluck at the microphone, in dB below full scale. */
  peakDb: number;
  /** Below this frequency the microphone hears less and less, as a small one does. 0 for a full range microphone. */
  micCorner: number;
  /** The room's own hiss and rumble, in dB below full scale. */
  noiseDb: number;
}

export const ROOMS: Record<string, Room> = {
  /** Close to a good microphone. */
  close: { peakDb: -12, micCorner: 0, noiseDb: -66 },
  /** An arm's length from an iPad on a stand. */
  armsLength: { peakDb: -30, micCorner: 150, noiseDb: -62 },
  /** The same, through a microphone with little bass. */
  thin: { peakDb: -30, micCorner: 300, noiseDb: -62 },
  /** Across the room, played softly. */
  far: { peakDb: -42, micCorner: 300, noiseDb: -62 },
};

export interface Pluck {
  /** The sound, starting at its onset. */
  sound: Float32Array;
  /** When it is plucked, in seconds. */
  at: number;
  /** How long it rings before a hand stops it. The whole recording when left out. */
  seconds?: number;
}

/** A stretch of time in a room: plucks laid over the room's own sound, as the microphone hears them. */
export function scene(plucks: Pluck[], rate: number, room: Room, seconds: number, seed = 7): Float32Array {
  let sig: Float32Array = new Float32Array(Math.round(seconds * rate));
  for (const p of plucks) {
    let peak = 0;
    for (let i = 0; i < p.sound.length; i++) peak = Math.max(peak, Math.abs(p.sound[i]));
    const gain = Math.pow(10, room.peakDb / 20) / (peak || 1);
    const start = Math.round(p.at * rate);
    const n = Math.min(p.sound.length, p.seconds !== undefined ? Math.round(p.seconds * rate) : Infinity, sig.length - start);
    const fade = Math.round(0.03 * rate);
    for (let i = 0; i < n; i++) {
      // A hand on the string stops it over a few hundredths of a second.
      const stop = p.seconds !== undefined && n - i < fade ? (n - i) / fade : 1;
      sig[start + i] += p.sound[i] * gain * stop;
    }
  }
  if (room.micCorner > 0) sig = highPass(sig, room.micCorner, rate);
  let s = seed >>> 0;
  const rand = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const level = Math.pow(10, room.noiseDb / 20);
  let low = 0;
  for (let i = 0; i < sig.length; i++) {
    const w = (rand() - 0.5) * 2;
    low += 0.02 * (w - low);
    sig[i] += level * (0.5 * w + 6 * low);
  }
  return sig;
}

export interface Moment {
  /** Seconds from the start. */
  t: number;
  /** What the ear reported, or null for no note. */
  heard: PitchReading | null;
  /** What the tuner shows now. */
  target: StringNo | 'any';
  reading: TunerReading | null;
  events: TunerEvent[];
}

/** Feed a sound to the tuner in the blocks the app's microphone delivers, and keep what it showed at every reading. */
export function listenTo(sig: Float32Array, rate: number, session: TuningSession, block = 1024): Moment[] {
  const input = new TunerInput(rate);
  const out: Moment[] = [];
  for (let p = 0; p + block <= sig.length; p += block) {
    const r = input.feed(sig.subarray(p, p + block));
    if (r === undefined) continue;
    const t = (p + block) / rate;
    const events = session.hear(r, t * 1000);
    out.push({ t, heard: r, target: session.target, reading: session.reading ? { ...session.reading } : null, events });
  }
  return out;
}

/** The open note of a string, in Hz. */
export function openHz(s: StringNo): number {
  return midiToFreq(OPEN_MIDI[s]);
}
