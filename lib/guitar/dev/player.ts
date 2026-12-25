/**
 * A guitarist for tests. It plays a piece just as it is written, on the
 * synthesised guitar, to the app's own ear and its own follower, block by
 * block on a clock the test turns. What the development robot does inside the
 * app, this does without one and in a second or two, so that every piece of
 * the course and the songbook can be played through.
 *
 * It plays right notes at the right time. Whatever the app then calls wrong or
 * unclear is the app's mistake, not the player's.
 *
 * Tests only: it wants vitest's fake timers, for a clock that stands still
 * between blocks.
 */

import { guitar } from '../audio/engine';
import { VOICE, appNote, applyBody, applyFilters, strumTiming } from '../audio/synth';
import { GuitarTracker } from '../dsp/tracker';
import { Follower, type FollowEvent, type FollowOptions, type FollowResult } from '../engine/follow';
import { emitNote, emitStrike } from '../input/bus';
import { listener } from '../input/listen';
import { isSlurred, type Score, type Step } from '../music/score';
import { mulberry32 } from '../util/emitter';

export const RATE = 48000;
export const BLOCK = 1024;
const BLOCK_MS = (1000 * BLOCK) / RATE;
/** What a microphone adds before the app has a sound, in seconds. */
const MIC_DELAY = 0.06;
/** Seconds from one string of a strum to the next: the middle value of 4,391 strums by the players in GuitarSet. */
const STRUM_SPREAD = 0.007;
/** A pick or a finger touches the string a moment before it lets it go, and that stops the note still ringing on it. */
const TOUCH = Math.round(0.006 * RATE);
const TOUCH_FADE = 0.003 * RATE;
/** Where a note sounded by the fretting hand alone begins: after the snap of a pick, which it does not have. */
const JOINED_FROM = Math.round(0.03 * RATE);

export interface PlayerOptions extends FollowOptions {
  /** Turns the test's clock on by so many milliseconds. */
  tick: (ms: number) => void;
  /** Which way the strings happen to speak this time. */
  seed?: number;
  /** As an iPad hears a guitar from a stand an arm's length away: soft, with the bass thinned out. */
  far?: boolean;
  /** Seconds from one step to the next while the music waits. */
  gap?: number;
  /** Random spread of the strums and notes round the beat, in seconds either way. */
  jitter?: number;
  /** The share of single notes to play wrong the first time: a fret or two out, or the next string. */
  slips?: number;
  /** What the ear has made of the guitar's tuning before this piece, in cents from concert pitch. */
  tuning?: number;
  /** How far the guitar really sits from concert pitch, in cents, all of its strings alike. */
  detune?: number;
}

export interface Played {
  /** What the ear makes of the guitar's tuning at the end of it, in cents. */
  tuning: number;
  events: Array<{ at: number; event: FollowEvent }>;
  result: FollowResult | null;
  /** Steps that had to be played again before the app took them, once for each time, with what the ear had named of them. */
  again: Array<{ step: number; heard: string }>;
  /** Everything the app said against the playing: a step called wrong or unclear, and what was heard instead. */
  against: Array<{ step: number; what: string }>;
  /** Steps the app went on from before anything was played for them. */
  skipped: number[];
  /** The slips made on purpose, and whether the app let each one pass for right. */
  slipped: Array<{ step: number; midi: number; passed: boolean }>;
}

/** One string, with a note on it that stops when the next one starts. */
class Voice {
  data: Float32Array | null = null;
  from = 0;
  start = 0;
  level = 0;
  joined = false;
  /** The sample at which it is stopped by the next note. */
  ends = Infinity;
}

const made = new Map<string, Float32Array>();

/** A note with the brightness of a real guitar, which is what the app's own is matched to. */
function note(midi: number, take: number): Float32Array {
  const key = `${midi}:${take}`;
  let data = made.get(key);
  if (!data) {
    data = appNote(midi, RATE, take);
    applyBody(data, RATE);
    applyFilters(data, RATE, VOICE);
    made.set(key, data);
  }
  return data;
}

/** The guitar and the room, read a block at a time. */
export class Room {
  private voices = new Map<number, Voice[]>();
  private readonly rnd: () => number;
  private readonly gain: number;
  private readonly noise: number;
  private x1 = [0, 0];
  private x2 = [0, 0];
  private y1 = [0, 0];
  private y2 = [0, 0];

  constructor(
    seed: number,
    private readonly far: boolean,
  ) {
    this.rnd = mulberry32(seed * 977 + 5);
    this.gain = far ? 0.5 * Math.pow(10, -30 / 20) : 0.5;
    this.noise = Math.pow(10, (far ? -80 : -56) / 20);
  }

  play(midi: number, string: number, at: number, velocity: number, joined = false): void {
    const v = new Voice();
    v.data = note(midi, this.rnd() < 0.5 ? 0 : 1);
    v.joined = joined;
    v.from = joined ? JOINED_FROM : 0;
    v.start = Math.round(at * RATE);
    v.level = Math.pow(velocity, 1.4) * 1.25 * (joined ? 0.7 : 1);
    const list = (this.voices.get(string) ?? []).filter((o) => o.data !== null);
    for (const o of list) o.ends = Math.min(o.ends, joined ? v.start : v.start - TOUCH);
    list.push(v);
    this.voices.set(string, list);
  }

  read(from: number): Float32Array {
    const out = new Float32Array(BLOCK);
    const rise = 0.012 * RATE;
    this.voices.forEach((list) => {
      for (const v of list) {
        const data = v.data;
        if (!data) continue;
        const first = Math.max(0, v.start - from);
        for (let i = first; i < BLOCK; i++) {
          const k = from + i - v.start;
          const j = v.from + k;
          if (j >= data.length) {
            v.data = null;
            break;
          }
          let g = v.level;
          if (v.joined && k < rise) g *= k / rise;
          const over = from + i - v.ends;
          if (over > 0) {
            g *= Math.exp(-over / TOUCH_FADE);
            if (over > 12 * TOUCH_FADE) {
              v.data = null;
              break;
            }
          }
          out[i] += data[j] * g;
        }
      }
    });
    if (this.far) for (let pass = 0; pass < 2; pass++) this.thin(out, pass);
    for (let i = 0; i < BLOCK; i++) out[i] = out[i] * this.gain + (this.rnd() * 2 - 1) * this.noise;
    return out;
  }

  /** The bass an iPad's microphone does not pick up well: a highpass at 120 Hz, used twice. */
  private thin(buf: Float32Array, pass: number): void {
    const w = (2 * Math.PI * 120) / RATE;
    const alpha = Math.sin(w) / Math.SQRT2;
    const c = Math.cos(w);
    const a0 = 1 + alpha;
    const b0 = (1 + c) / 2 / a0;
    const b1 = -(1 + c) / a0;
    const a1 = (-2 * c) / a0;
    const a2 = (1 - alpha) / a0;
    for (let i = 0; i < buf.length; i++) {
      const x = buf[i];
      const y = b0 * x + b1 * this.x1[pass] + b0 * this.x2[pass] - a1 * this.y1[pass] - a2 * this.y2[pass];
      this.x2[pass] = this.x1[pass];
      this.x1[pass] = x;
      this.y2[pass] = this.y1[pass];
      this.y1[pass] = y;
      buf[i] = y;
    }
  }
}

/** Play a piece to the app, from the first note to its verdict. */
export function playThrough(score: Score, opts: PlayerOptions): Played {
  const { tick, seed = 1, far = false, gap = 0.55, jitter = 0.02, slips = 0, tuning = 0, detune = 0, ...follow } = opts;
  const rnd = mulberry32(seed * 31 + 7);
  const room = new Room(seed, far);
  // An ear that takes the samples to come a little faster than they do hears the whole guitar that much higher.
  const tracker = new GuitarTracker(RATE * Math.pow(2, detune / 1200));
  tracker.tuningCents = tuning;
  const f = new Follower(score, follow);
  const zero = guitar.now();
  const out: Played = { tuning, events: [], result: null, again: [], against: [], skipped: [], slipped: [] };
  const now = () => guitar.now() - zero;
  tracker.onStrike = (s) => {
    heard.push('strike');
    emitStrike({ ...s, source: 'mic' });
  };
  const expect = listener.expect;
  // The follower tells the ear what to listen for. Here the ear is this one.
  listener.expect = (notes, room = 0) => {
    tracker.expected = notes && notes.length > 0 ? new Set(notes) : null;
    tracker.room = room;
  };

  /** The step the app waits for, and since when. */
  let at = 0;
  let since = 0;
  /** Steps that have been played, and when. */
  const played = new Map<number, number>();
  let next = 0.5;
  let tries = 0;
  /** What the ear has made of the last thing played. */
  let heard: string[] = [];
  /** The step now being played wrong on purpose. */
  let slipping = -1;

  const off = f.events.subscribe((event) => {
    out.events.push({ at: now(), event });
    if (event.type === 'done') out.result = event.result;
    if (event.type === 'wrong') out.against.push({ step: event.index, what: event.heard ?? (event.midi !== undefined ? String(event.midi) : 'extra') });
    if (event.type === 'unclear') out.against.push({ step: event.index, what: 'unclear' });
    if (event.type === 'mark' && f.mode === 'wait' && !played.has(event.index)) out.skipped.push(event.index);
    if (event.type === 'mark' && event.state === 'ok') for (const slip of out.slipped) if (slip.step === event.index && slipping === event.index) slip.passed = true;
    if (event.type === 'step' && f.mode === 'wait') {
      at = event.index;
      since = now();
      tries = 0;
      next = since + (isSlurred(f.steps[at]) ? 0.12 : gap * (0.8 + 0.4 * rnd()));
    }
  });

  const sound = (step: Step, when: number, first = true) => {
    const loud = 0.62 + 0.25 * rnd();
    const wrong = first && slips > 0 && !step.strum && step.notes.length === 1 && !isSlurred(step) && !step.notes[0].tied && rnd() < slips;
    slipping = wrong ? f.steps.indexOf(step) : -1;
    if (wrong) {
      const n = step.notes[0];
      const by = [-2, -1, 1, 2, 5, -5][Math.floor(rnd() * 6)];
      // Below the lowest string there is nothing to play.
      const midi = n.midi + by < 40 ? n.midi + 2 : n.midi + by;
      out.slipped.push({ step: slipping, midi, passed: false });
      room.play(midi, n.place.string, when + MIC_DELAY, loud);
      return;
    }
    if (step.strum) {
      const strings = step.strum.strings.slice().sort((a, b) => b - a);
      const midis = step.strum.midis.slice().sort((a, b) => a - b);
      const on = new Map(midis.map((m, i) => [m, strings[i]] as const));
      for (const s of strumTiming(midis, step.strum.dir === 'up' ? 'up' : 'down', loud, STRUM_SPREAD, Math.floor(rnd() * 1e6))) room.play(s.midi, on.get(s.midi)!, when + s.offset + MIC_DELAY, s.velocity);
      return;
    }
    for (const n of step.notes) if (!n.tied) room.play(n.midi, n.place.string, when + MIC_DELAY, loud, isSlurred(step));
  };

  f.start();
  let due: number[] | null = null;
  if (f.mode === 'tempo') due = f.steps.map((_, i) => f.timeOfStep(i) - zero + (rnd() * 2 - 1) * jitter);

  // Long enough for the slowest piece, with each step played three times.
  const limit = 20 + (f.mode === 'tempo' ? due![due!.length - 1] + 4 : f.steps.length * 9);
  for (let block = 0; now() < limit && f.phase !== 'done' && f.phase !== 'stopped'; block++) {
    const t = now();
    if (due) {
      for (let i = 0; i < due.length; i++) {
        if (played.has(i) || due[i] > t + 0.1) continue;
        sound(f.steps[i], Math.max(due[i], t));
        played.set(i, due[i]);
      }
    } else if (t >= next && f.phase === 'playing') {
      if (tries > 0) out.again.push({ step: at, heard: heard.join('+') || 'nothing' });
      heard = [];
      sound(f.steps[at], t + 0.01, tries === 0);
      played.set(at, t);
      tries++;
      next = t + 2.2;
    }
    tick(BLOCK_MS);
    const samples = room.read(block * BLOCK);
    const time = zero + (block * BLOCK) / RATE;
    for (const d of tracker.process(samples, time)) {
      heard.push(String(d.midi));
      emitNote({ midi: d.midi, velocity: d.strength, time: d.time, source: 'mic', assisted: d.assisted });
    }
  }
  off();
  f.stop();
  listener.expect = expect;
  out.tuning = tracker.tuningCents;
  return out;
}
