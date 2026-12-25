'use client';

/**
 * Playing along with a record.
 *
 * The recording is taken apart into plain samples, slowed to the learner's
 * speed and moved the few hundredths of a tone it may be out from a tuned
 * guitar (see stretch.ts), and played on the app's own clock. So the chart
 * can follow it to the beat, sticks can count it in, and the app's guitar can
 * strum the chords over it.
 */

import type { RecordMap } from '../content/types';
import { beatAt, timeOfBeat } from '../ear/edit';
import { callsFor, type Score } from '../music/score';
import { hold } from './instrument';
import { band } from './band';
import { guitar } from './engine';
import { Stretcher, strikes, type Sound } from './stretch';
import { playStep } from './transport';

/** A file that holds more than one song. */
export class TooLong extends Error {}

/** How many seconds of sound a file holds, told without unpacking it. Null where that cannot be told. */
export function secondsOf(blob: Blob): Promise<number | null> {
  return new Promise((resolve) => {
    let url = '';
    let player: HTMLAudioElement | null = null;
    const answer = (seconds: number | null) => {
      clearTimeout(late);
      if (player) {
        player.onloadedmetadata = null;
        player.onerror = null;
        player.removeAttribute('src');
      }
      player = null;
      if (url) URL.revokeObjectURL(url);
      url = '';
      resolve(seconds !== null && Number.isFinite(seconds) && seconds > 0 ? seconds : null);
    };
    const late = setTimeout(() => answer(null), 4000);
    try {
      url = URL.createObjectURL(blob);
      player = new Audio();
      player.preload = 'metadata';
      player.onloadedmetadata = () => answer(player?.duration ?? null);
      player.onerror = () => answer(null);
      player.src = url;
    } catch {
      answer(null);
    }
  });
}

/** A sound file, decoded for listening to: one channel, at a rate the ear can use. */
export async function decodeForEar(blob: Blob): Promise<{ samples: Float32Array; rate: number }> {
  const data = await blob.arrayBuffer();
  const W = window as unknown as { OfflineAudioContext?: typeof OfflineAudioContext; webkitOfflineAudioContext?: typeof OfflineAudioContext };
  const Ctor = W.OfflineAudioContext ?? W.webkitOfflineAudioContext;
  if (!Ctor) throw new Error('No sound');
  let ctx: OfflineAudioContext;
  try {
    ctx = new Ctor(1, 1, 22050);
  } catch {
    // Older iPads decode only at the rates a speaker uses.
    ctx = new Ctor(1, 1, 44100);
  }
  const buf = await decoded(ctx, data);
  const n = buf.length;
  const out = new Float32Array(n);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const ch = buf.getChannelData(c);
    for (let i = 0; i < n; i++) out[i] += ch[i] / buf.numberOfChannels;
  }
  return { samples: out, rate: buf.sampleRate };
}

/** Older iPads answer through functions and give nothing back. */
function decoded(ctx: BaseAudioContext, data: ArrayBuffer): Promise<AudioBuffer> {
  return new Promise((resolve, reject) => {
    const p = ctx.decodeAudioData(data, resolve, (e) => reject(e ?? new Error('Not a sound file')));
    if (p && typeof p.catch === 'function') p.catch(reject);
  });
}

/** A sound file, decoded for playing: up to two channels, at the rate the speaker runs at, as whole numbers to save room. */
export async function decodeSound(blob: Blob): Promise<Sound> {
  await guitar.unlock();
  const ctx = guitar.ctx;
  if (!ctx) throw new Error('No sound');
  const buf = await decoded(ctx, await blob.arrayBuffer());
  const channels: Int16Array[] = [];
  for (let c = 0; c < Math.min(2, buf.numberOfChannels); c++) {
    const ch = buf.getChannelData(c);
    const out = new Int16Array(ch.length);
    for (let i = 0; i < ch.length; i++) out[i] = Math.max(-32768, Math.min(32767, Math.round(ch[i] * 32767)));
    channels.push(out);
  }
  return { rate: buf.sampleRate, channels };
}

/** Samples written as a sound file any device can open. */
export function wavOf(samples: Float32Array, rate: number): Blob {
  const data = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) data.setUint8(at + i, s.charCodeAt(i));
  };
  text(0, 'RIFF');
  data.setUint32(4, 36 + samples.length * 2, true);
  text(8, 'WAVEfmt ');
  data.setUint32(16, 16, true);
  data.setUint16(20, 1, true);
  data.setUint16(22, 1, true);
  data.setUint32(24, rate, true);
  data.setUint32(28, rate * 2, true);
  data.setUint16(32, 2, true);
  data.setUint16(34, 16, true);
  text(36, 'data');
  data.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) data.setInt16(44 + i * 2, Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767))), true);
  return new Blob([data.buffer], { type: 'audio/wav' });
}

/** How loud a recording is where it is loud, as a share of full scale. */
export function loudness(sound: Sound): number {
  const w = Math.round(sound.rate * 0.4);
  const levels: number[] = [];
  const ch = sound.channels[0];
  for (let a = 0; a + w <= ch.length; a += w) {
    let sum = 0;
    let n = 0;
    for (let i = a; i < a + w; i += 5) {
      sum += ch[i] * ch[i];
      n++;
    }
    levels.push(Math.sqrt(sum / n) / 32768);
  }
  if (levels.length === 0) return 0;
  levels.sort((x, y) => x - y);
  return levels[Math.floor(levels.length * 0.85)];
}

/** Something to happen at a place in the recording: a strum over it, a tick, the chart moving on. `place` is in seconds of the recording. */
export interface Cue {
  place: number;
  run: (when: number) => void;
}

export interface Pass {
  /** Where to begin and end, in seconds of the recording. */
  from: number;
  to: number;
  /** 0.75 for three quarters of its speed. */
  speed: number;
  /** Come round again from the beginning each time the end is reached. */
  loop?: boolean;
  /** Die away over this many seconds of the recording at the end, for a passage cut out of the middle of a song. */
  fade?: number;
  /** Seconds between the sticks that count it in, as they are heard. None for no count. */
  count?: number[];
  cues?: Cue[];
  onCount?: (n: number) => void;
  onDone?: () => void;
}

/** One helping of sound, and where it comes from in the recording. */
export interface Helping {
  sound: Float32Array[];
  place: number;
  pace: number;
  /** It is the last there is. */
  last: boolean;
}

/** The recording laid down helping by helping, from one place to another, and round again where asked. */
export class Reel {
  private at = 0;
  private left = 0;
  constructor(
    private readonly st: Stretcher,
    private readonly pass: Pick<Pass, 'from' | 'to' | 'speed' | 'loop'>,
  ) {
    this.rewind();
  }
  private rewind(): void {
    this.st.seek(this.pass.from, this.pass.speed);
    this.at = this.pass.from;
    this.left = Math.max(1, Math.round(((this.pass.to - this.pass.from) / this.st.pace) * this.st.rate));
  }
  /** Seconds of the recording gone by in each second played. */
  get pace(): number {
    return this.st.pace;
  }
  next(samples: number): Helping | null {
    if (this.left <= 0) {
      if (!this.pass.loop) return null;
      this.rewind();
    }
    const n = Math.min(samples, this.left);
    const sound = [new Float32Array(n), new Float32Array(n)];
    this.st.read(sound);
    const place = this.at;
    const pace = this.st.pace;
    this.at += (n / this.st.rate) * pace;
    this.left -= n;
    // The edges are softened, so that starting in the middle of a sound makes no click.
    const soft = Math.min(n, Math.round(this.st.rate * 0.004));
    for (const ch of sound) {
      if (Math.abs(place - this.pass.from) < 1e-6) for (let i = 0; i < soft; i++) ch[i] *= i / soft;
      if (this.left <= 0) for (let i = 0; i < soft; i++) ch[n - 1 - i] *= i / soft;
    }
    return { sound, place, pace, last: this.left <= 0 && !this.pass.loop };
  }
}

const HELPING_S = 0.2;
const AHEAD_S = 0.75;
const EVERY_MS = 60;
/** The level a recording is brought to where it is loud, as a share of full scale, whatever it was made at. */
const LEVEL = 0.2;

/** How far a recording may be from concert pitch and still be brought to it, in hundredths of a semitone. Further out, it is left as it is and the guitar follows. */
const NEAR_CENTS = 45;

/** How much higher a recording should be played to agree with a tuned guitar. */
export function pitchTo440(tuning: number): number {
  const cents = 1200 * Math.log2(440 / Math.max(1, tuning));
  return Math.abs(cents) < 3 || Math.abs(cents) > NEAR_CENTS ? 1 : 440 / tuning;
}

export class RecordPlayer {
  private readonly st: Stretcher;
  private readonly gain: number;
  readonly seconds: number;
  private timer: ReturnType<typeof setInterval> | null = null;
  private playing: AudioBufferSourceNode[] = [];
  private laid: { t: number; place: number; pace: number; s: number }[] = [];
  private give: (() => void) | null = null;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private run = 0;

  constructor(sound: Sound, tuning = 440) {
    this.st = new Stretcher(sound, pitchTo440(tuning), strikes(sound));
    this.seconds = sound.channels[0].length / sound.rate;
    this.gain = Math.min(20, LEVEL / Math.max(1e-4, loudness(sound)));
  }

  get isPlaying(): boolean {
    return this.timer !== null;
  }

  play(pass: Pass): void {
    this.stop();
    const run = ++this.run;
    void guitar.unlock();
    const reel = new Reel(this.st, pass);
    const cues = (pass.cues ?? []).slice().sort((a, b) => a.place - b.place);
    this.give = hold((finished) => {
      const ctx = guitar.ctx;
      const into = guitar.recordInput;
      if (!ctx || !into || run !== this.run) {
        finished();
        return;
      }
      let t = ctx.currentTime + 0.15;
      (pass.count ?? []).forEach((gap, i) => {
        const when = t;
        band.play('stick', when, i === 0 ? 0.95 : 0.75);
        this.timers.push(setTimeout(() => pass.onCount?.(i + 1), Math.max(0, (when - ctx.currentTime) * 1000)));
        t += gap;
      });
      const level = ctx.createGain();
      level.gain.value = this.gain;
      level.connect(into);
      if (pass.fade && !pass.loop) {
        const pace = reel.pace;
        const end = t + (pass.to - pass.from) / pace;
        level.gain.setValueAtTime(this.gain, Math.max(t, end - pass.fade / pace));
        level.gain.linearRampToValueAtTime(0, end);
      }
      let over = false;
      const lay = () => {
        while (!over && t < ctx.currentTime + AHEAD_S) {
          const h = reel.next(Math.round(HELPING_S * this.st.rate));
          if (!h) {
            over = true;
            break;
          }
          const s = h.sound[0].length / this.st.rate;
          // Woken after a long sleep, it carries on from now and does not try to catch up.
          if (t < ctx.currentTime) t = ctx.currentTime + 0.03;
          const buf = ctx.createBuffer(2, h.sound[0].length, this.st.rate);
          h.sound.forEach((ch, c) => buf.copyToChannel(ch as Float32Array<ArrayBuffer>, c));
          const src = ctx.createBufferSource();
          src.buffer = buf;
          src.connect(level);
          src.start(t);
          this.playing.push(src);
          src.onended = () => {
            const i = this.playing.indexOf(src);
            if (i >= 0) this.playing.splice(i, 1);
          };
          this.laid.push({ t, place: h.place, pace: h.pace, s });
          if (this.laid.length > 40) this.laid.shift();
          const until = h.place + s * h.pace;
          for (const c of cues) if (c.place >= h.place - 1e-4 && c.place < until - 1e-4) c.run(t + (c.place - h.place) / h.pace);
          t += s;
          if (h.last) over = true;
        }
        if (over && ctx.currentTime > t) {
          this.halt();
          finished();
          pass.onDone?.();
        }
      };
      lay();
      this.timer = setInterval(lay, EVERY_MS);
    });
  }

  /** The place in the recording being heard now, in seconds, or null when none is. Before the first of it, as during the count, it counts up to where it will begin. */
  place(): number | null {
    if (!this.timer || this.laid.length === 0) return null;
    const now = guitar.now() - guitar.outputLatency();
    let on = this.laid[0];
    for (const l of this.laid) if (l.t <= now) on = l;
    return on.place + Math.min(on.s, now - on.t) * on.pace;
  }

  private halt(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.timers.forEach((x) => clearTimeout(x));
    this.timers = [];
    for (const s of this.playing) {
      try {
        s.stop();
      } catch {
        /* already over */
      }
    }
    this.playing = [];
    this.laid = [];
  }

  stop(): void {
    this.run++;
    this.halt();
    this.give?.();
    this.give = null;
    band.stop();
    guitar.stopAll();
  }
}

/** The beats of a chart within the recording it was written out from: where a score cut from it begins and ends, and the length of a beat there. */
export function spanOf(map: RecordMap, score: Pick<Score, 'time' | 'measureOffset' | 'measureCount'>, seconds: number): { first: number; per: number; from: number; to: number; whole: boolean; beat: number } {
  const per = score.time[0];
  const first = score.measureOffset * per;
  const last = first + score.measureCount * per;
  const from = Math.max(0, timeOfBeat(map, first));
  const whole = last >= map.beats.length;
  // The end of the song is let ring. A part from the middle of it goes one beat into the next, dying away.
  const to = Math.min(seconds, whole ? map.end / 1000 + 6 : timeOfBeat(map, last + 1));
  return { first, per, from, to: Math.max(from + 0.5, to), whole, beat: Math.max(0.15, (timeOfBeat(map, first + per) - timeOfBeat(map, first)) / per) };
}

/** The steps of a score that has been cut to nothing but its place in time, for following. */
export function stepAt(starts: number[], beat: number): number {
  let lo = -1;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= beat + 1e-6) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

export interface Followed {
  onStep?: (index: number) => void;
  onPulse?: (n: number, accent: boolean, countIn: boolean) => void;
  onDone?: () => void;
  /** Name a chord aloud at a time, a beat or two before it comes. */
  call?: (symbol: string, when: number) => void;
}

/**
 * Play the recording with a chart following it, told the same things in the
 * same way as the band tells them (see playAlong). `guide` has the app's own
 * guitar strum the chart over the record.
 */
export function playRecord(player: RecordPlayer, map: RecordMap, score: Score, opts: Followed & { pct?: number; guide?: boolean; loop?: boolean }): () => void {
  const speed = (opts.pct ?? 100) / 100;
  const { first, per, from, to, whole, beat } = spanOf(map, score, player.seconds);
  const starts = score.steps.map((s) => s.start);
  const total = score.measureCount * per;
  const gap = beat / speed;
  let pulse = -1;
  let step = -1;
  const follow = () => {
    const p = player.place();
    if (p === null) return;
    const at = beatAt(map, p) - first + 0.03;
    if (at < 0 || at >= total) return;
    const b = Math.floor(at);
    if (b !== pulse) {
      pulse = b;
      opts.onPulse?.((b % per) + 1, b % per === 0, false);
    }
    const s = stepAt(starts, at);
    if (s !== step && s >= 0) {
      step = s;
      opts.onStep?.(s);
    }
  };
  const eye = setInterval(follow, 25);
  const stop = () => clearInterval(eye);
  player.play({
    from,
    to: opts.loop ? timeOfBeat(map, first + total) : to,
    speed,
    loop: opts.loop,
    fade: whole ? 0.5 : beat,
    count: Array.from({ length: per }, () => gap),
    cues: [
      ...(opts.guide ? score.steps.map((s) => ({ place: timeOfBeat(map, first + s.start), run: (when: number) => void playStep(s, when, gap, 0.6) })) : []),
      // The one that would come before the record begins is left out, since the count is not part of it.
      ...(opts.call ? callsFor(score, gap).flatMap((c) => (c.beat < 0 ? [] : [{ place: timeOfBeat(map, first + c.beat), run: (when: number) => opts.call?.(c.symbol, when) }])) : []),
    ],
    onCount: (n) => opts.onPulse?.(n, n === 1, true),
    onDone: () => {
      stop();
      opts.onDone?.();
    },
  });
  return () => {
    stop();
    player.stop();
  };
}
