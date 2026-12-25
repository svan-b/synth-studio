/**
 * A robot guitarist for development and automated checks. It plays whatever
 * the running session expects as sound, straight into the listening input,
 * the way a microphone hears a real guitar in the room. It can play late,
 * leave strums out, play the wrong chord, or play out of tune, and the app's
 * own sound can be let into the pretend microphone as well.
 *
 * Loaded only when the address asks for it, with ?osdebug=1.
 */

import { guitar } from '../audio/engine';
import { speaking } from '../audio/speech';
import { pluck as renderPluck, strumTiming } from '../audio/synth';
import { activeFollow, type Follower } from '../engine/follow';
import { listener } from '../input/listen';
import { playedStrings, shapeFor, shapeMidis } from '../music/chords';
import type { Step } from '../music/score';
import { OPEN_MIDI, type StringNo } from '../music/theory';

export interface RobotOptions {
  /** Shift every strum by this many milliseconds in tempo mode. Positive is late. */
  offsetMs?: number;
  /** Random spread of each strum's time, in milliseconds either way. */
  jitterMs?: number;
  /** Leave out every Nth step. 0 for none. */
  missEvery?: number;
  /** Play this chord in place of every Nth one, as a slip. */
  wrongChord?: string;
  wrongEvery?: number;
  /** How loudly the microphone hears the app's own sound, the click included. 0 for not at all. */
  bleed?: number;
  /** Delay of the microphone path in milliseconds. */
  micDelayMs?: number;
  /** Loudness of the playing, 0 to 1. */
  level?: number;
  /** Milliseconds a person takes between chords in wait mode. */
  gapMs?: number;
  /** Play this many milliseconds after the voice stops, whether or not the microphone is back. Without it the robot waits until it is heard. */
  eagerMs?: number;
}

function waitFor(test: () => boolean, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    const start = performance.now();
    const tick = () => {
      if (test()) resolve(true);
      else if (performance.now() - start > timeoutMs) resolve(false);
      else setTimeout(tick, 25);
    };
    tick();
  });
}

/** Seconds a strum takes from one string to the next: the middle of some four thousand strums by six players, measured in GuitarSet. */
const SPREAD = 0.007;

let room: { ctx: BaseAudioContext; mix: GainNode; mic: DelayNode; bleed: GainNode; inlet: AudioNode | null } | null = null;

/** The microphone goes away whenever the app speaks or plays, as on an iPad, and comes back as a new one. What rings in the room rings on. */
function attach(): void {
  if (!room || room.inlet === listener.inlet) return;
  room.mic.disconnect();
  room.inlet = listener.inlet;
  if (room.inlet) room.mic.connect(room.inlet);
}

/**
 * The pretend room: the robot's guitar, and optionally the app's own sound,
 * on their way to the microphone, whether or not anybody listens just now.
 */
function theRoom(bleed: number, micDelay: number): GainNode | null {
  const ctx = guitar.ctx;
  if (!ctx) return null;
  if (!room || room.ctx !== ctx) {
    const mix = ctx.createGain();
    const mic = ctx.createDelay(1);
    const own = ctx.createGain();
    mix.connect(mic);
    if (guitar.outlet) {
      // What the iPad plays leaves its speaker a moment after it is scheduled.
      const out = ctx.createDelay(1);
      out.delayTime.value = guitar.outputLatency();
      guitar.outlet.connect(out);
      out.connect(own);
      own.connect(mix);
    }
    // No room is quite silent, and a microphone always hears a little.
    const hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = hiss.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * 2e-4;
    const quiet = ctx.createBufferSource();
    quiet.buffer = hiss;
    quiet.loop = true;
    quiet.connect(mic);
    quiet.start();
    room = { ctx, mix, mic, bleed: own, inlet: null };
  }
  room.bleed.gain.value = bleed;
  room.mic.delayTime.value = micDelay;
  attach();
  return room.mix;
}

// The room is there from the first moment anybody listens.
listener.status.subscribe((s) => {
  if (s.state === 'listening' && !room) theRoom(0, 0.06);
  attach();
});

/** The same, or null while the microphone is closed. */
function openRoom(bleed: number, micDelay: number): GainNode | null {
  return listener.inlet ? theRoom(bleed, micDelay) : null;
}

/** The room as it is once the microphone is open and nobody is talking. A person hears the voice out before they play, and so does the robot. */
async function readyRoom(opts: RobotOptions, timeoutMs = 30000): Promise<GainNode | null> {
  if (opts.eagerMs !== undefined && room) {
    const talking = speaking();
    if (!(await waitFor(() => !speaking(), timeoutMs))) return null;
    if (talking) await new Promise((r) => setTimeout(r, opts.eagerMs));
    return theRoom(opts.bleed ?? 0, (opts.micDelayMs ?? 60) / 1000);
  }
  if (!(await waitFor(() => listener.active && listener.inlet !== null && !speaking(), timeoutMs))) return null;
  return openRoom(opts.bleed ?? 0, (opts.micDelayMs ?? 60) / 1000);
}

/** The strings and notes of a chord shape, low string first. */
function chordNotes(chord: string): Array<{ string: StringNo; midi: number }> {
  const shape = shapeFor(chord);
  const strings = playedStrings(shape).slice().sort((a, b) => b - a);
  const midis = shapeMidis(shape).slice().sort((a, b) => a - b);
  return strings.map((s, i) => ({ string: s, midi: midis[i] }));
}

/** One strum of a chord, held the way the learner holds it. */
function strumOnce(chord: string): Step {
  const notes = chordNotes(chord);
  return { index: 0, start: 0, measure: 0, notes: [], strum: { kind: 'strum', id: 'x', start: 0, dur: 1, measure: 0, chord, shape: shapeFor(chord), dir: 'down', strings: notes.map((n) => n.string), midis: notes.map((n) => n.midi) } };
}

function stepNotes(step: Step, swap: string | null): Array<{ string: StringNo; midi: number }> {
  if (step.strum) {
    if (swap) return chordNotes(swap);
    const strings = step.strum.strings.slice().sort((a, b) => b - a);
    const midis = step.strum.midis.slice().sort((a, b) => a - b);
    return strings.map((s, i) => ({ string: s, midi: midis[i] }));
  }
  return step.notes.filter((n) => !n.tied).map((n) => ({ string: n.place.string, midi: swap ? n.midi + 1 : n.midi }));
}

/** The robot's own strings: a new note on a string stops the one before it, as on a real guitar. */
const voices = new Map<StringNo, GainNode>();

function voice(mix: GainNode, string: StringNo, at: number): GainNode {
  const ctx = guitar.ctx!;
  const old = voices.get(string);
  if (old) {
    old.gain.setTargetAtTime(0, Math.max(ctx.currentTime, at - 0.005), 0.01);
    setTimeout(() => old.disconnect(), Math.max(0, (at - ctx.currentTime) * 1000) + 300);
  }
  const g = ctx.createGain();
  g.connect(mix);
  voices.set(string, g);
  return g;
}

function play(mix: GainNode, step: Step, when: number, level: number, swap: string | null): void {
  const notes = stepNotes(step, swap);
  if (notes.length === 0) return;
  if (step.strum) {
    const dir = step.strum.dir === 'up' ? 'up' : 'down';
    const byMidi = new Map(notes.map((n) => [n.midi, n.string] as const));
    for (const s of strumTiming(notes.map((n) => n.midi), dir, level, SPREAD, Math.floor(when * 1000))) {
      const string = byMidi.get(s.midi)!;
      guitar.pluck(s.midi, when + s.offset, { velocity: s.velocity, string, into: voice(mix, string, when + s.offset), seconds: 1.4 });
    }
  } else {
    for (const n of notes) guitar.pluck(n.midi, when, { velocity: level, string: n.string, into: voice(mix, n.string, when), seconds: 1.2 });
  }
}

function session(): Follower | null {
  return activeFollow.current;
}

/** Steps the robot had to play again because the first try was not taken, since the last time this was read. */
const tries: number[] = [];
export function retries(): number[] {
  return tries.splice(0);
}

/**
 * Play the session that is running now. In tempo mode the robot first strums
 * once, which is what starts a timed run, then plays in time with the click.
 * Resolves with how the session ended.
 */
export async function playCurrent(opts: RobotOptions = {}): Promise<string> {
  await guitar.unlock();
  const first = await readyRoom(opts);
  if (!first) return 'not listening';
  let mix: GainNode = first;
  const level = opts.level ?? 0.8;

  // A timed run waits for one strum before it counts in.
  let f = session();
  if (!f) {
    await new Promise((r) => setTimeout(r, 600));
    play(mix, strumOnce('Em'), guitar.now() + 0.05, level, null);
  }
  if (!(await waitFor(() => session() !== null && session()!.phase !== 'ready', 8000))) return 'no session';
  f = session()!;
  const later: Array<ReturnType<typeof setTimeout>> = [];
  const wrongOn = (i: number) => (opts.wrongEvery && opts.wrongChord && (i + 1) % opts.wrongEvery === 0 ? opts.wrongChord : null);

  if (f.mode === 'wait') {
    const gap = opts.gapMs ?? 600;
    let reached = 0;
    /** Play one step, into the microphone that is open now: a word of advice in the middle of an exercise closes it for a while. */
    const strike = async (step: Step, swap: string | null) => {
      const now = await readyRoom(opts);
      if (now) mix = now;
      play(mix, step, guitar.now() + 0.03, level, swap);
    };
    const off = f.events.subscribe((e) => {
      if (e.type === 'step') reached = e.index;
    });
    /** How often each step has been played. */
    const played = new Map<number, number>();
    while (f.phase === 'playing') {
      // What the app asks for now, whatever was played before. Something the app says or sounds itself can leave a strum or two unheard.
      const i = reached;
      const times = played.get(i) ?? 0;
      // Nobody goes on for ever at a note that is never taken.
      if (times >= 8) break;
      played.set(i, times + 1);
      if (times === 0) {
        if (opts.missEvery && (i + 1) % opts.missEvery === 0) await new Promise((r) => setTimeout(r, 5000));
        const swap = wrongOn(i);
        if (swap) {
          await strike(f.steps[i], swap);
          await new Promise((r) => setTimeout(r, gap + 400));
        }
      }
      await strike(f.steps[i], null);
      if (!(await waitFor(() => reached !== i || f!.phase !== 'playing', 2500))) {
        tries.push(i);
        continue;
      }
      await new Promise((r) => setTimeout(r, gap));
    }
    off();
  } else {
    await waitFor(() => f!.phase === 'playing' || f!.phase === 'countin', 4000);
    // A person plays to the click they hear, which leaves the speaker a moment after it is scheduled.
    const delay = guitar.outputLatency() + (opts.offsetMs ?? 0) / 1000;
    const jitter = (opts.jitterMs ?? 0) / 1000;
    f.steps.forEach((step, i) => {
      if (opts.missEvery && (i + 1) % opts.missEvery === 0) return;
      const at = f!.timeOfStep(i) + delay + (Math.random() * 2 - 1) * jitter;
      // Notes are made a little ahead, so the sound is ready on time.
      later.push(setTimeout(() => play(mix, step, at, level, wrongOn(i)), Math.max(0, (at - guitar.now() - 0.25) * 1000)));
    });
  }
  await waitFor(() => f!.phase === 'done' || f!.phase === 'stopped', 180000);
  // Nobody plays on to a click that has stopped.
  if (f.phase === 'stopped') later.forEach(clearTimeout);
  return f.phase;
}

/** Strum a chord once into the microphone, as for a chord check or to start a timed run. */
export async function strum(chord: string, opts: { level?: number; bleed?: number } = {}): Promise<boolean> {
  await guitar.unlock();
  const mix = openRoom(opts.bleed ?? 0, 0.06);
  if (!mix) return false;
  play(mix, strumOnce(chord), guitar.now() + 0.03, opts.level ?? 0.8, null);
  return true;
}

/** Pluck one note into the microphone. */
export async function note(midi: number, string: StringNo | null = null, level = 0.8): Promise<boolean> {
  await guitar.unlock();
  const mix = openRoom(0, 0.06);
  if (!mix) return false;
  guitar.pluck(midi, guitar.now() + 0.03, { velocity: level, string, into: mix, seconds: 1.5 });
  return true;
}

/** Pluck one open string for a while, out of tune by `cents`, for the tuner. */
export async function ring(string: StringNo, cents: number, seconds = 2.5, level = 0.7): Promise<boolean> {
  await guitar.unlock();
  const ctx = guitar.ctx;
  const mix = openRoom(0, 0.06);
  if (!ctx || !mix) return false;
  const data = renderPluck(OPEN_MIDI[string], ctx.sampleRate, { velocity: 0.8, seconds, decay: seconds * 3, detune: cents, seed: string * 13 });
  const buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
  buf.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const g = ctx.createGain();
  g.gain.value = level * 4;
  src.connect(g);
  g.connect(mix);
  src.start(guitar.now() + 0.02);
  return true;
}

/** The listening input and the session now running, for looking inside them from a test. */
export function ears(): { listener: typeof listener; follow: Follower | null } {
  return { listener, follow: session() };
}

// ------------------------------------------------------------------ tracing

const traceLog: Array<Array<string | number>> = [];
let tracing: (() => void) | null = null;

/** Keep a record of what is heard and how each session answers, for reading back from a test. */
export async function trace(on = true): Promise<void> {
  tracing?.();
  tracing = null;
  if (!on) return;
  const { noteBus, ringingBus, strikeBus } = await import('../input/bus');
  const t = () => +guitar.now().toFixed(2);
  let watched: Follower | null = null;
  let offEvents: (() => void) | null = null;
  const timer = setInterval(() => {
    const f = activeFollow.current;
    if (f === watched) return;
    offEvents?.();
    watched = f;
    if (f) {
      traceLog.push([t(), 'session', f.mode, f.steps.length]);
      offEvents = f.events.subscribe((e) => {
        if (e.type === 'pulse') return;
        const row: Array<string | number> = [t(), e.type];
        if ('index' in e) row.push(e.index);
        if (e.type === 'phase') row.push(e.phase);
        if (e.type === 'mark') row.push(e.state);
        if ((e.type === 'note' || e.type === 'wrong') && e.midi !== undefined) row.push(e.midi);
        if (e.type === 'wrong' && e.heard) row.push(e.heard);
        traceLog.push(row);
      });
    }
  }, 50);
  const offN = noteBus.subscribe((e) => traceLog.push([t(), 'heard', e.midi, e.assisted ? 'guided' : '']));
  const offS = strikeBus.subscribe((e) => traceLog.push([t(), 'strike', +e.strength.toFixed(2)]));
  const offR = ringingBus.subscribe((e) => traceLog.push([t(), 'ringing', +e.strength.toFixed(2), e.notes.join(' ')]));
  tracing = () => {
    offR();
    clearInterval(timer);
    offEvents?.();
    offN();
    offS();
  };
}

/** What the trace has recorded since it was last read. */
export function traced(): Array<Array<string | number>> {
  return traceLog.splice(0);
}

/**
 * Strum a round of chords into the pretend microphone, over and over, as
 * somebody does who is waiting for a band to join in. Returns at once with a
 * way to stop, and the time of the first strum.
 */
export async function strumRound(bars: string[], opts: RobotOptions & { bpm?: number; per?: number; pattern?: string } = {}): Promise<{ stop: () => void; at: number } | null> {
  await guitar.unlock();
  if (!(await readyRoom(opts))) return null;
  const { bpm = 90, per = 4, pattern = 'D.D.D.D.', level = 0.8 } = opts;
  const jitter = (opts.jitterMs ?? 30) / 1000;
  const slot = 60 / bpm / 2;
  const at = guitar.now() + 0.4;
  let k = 0;
  const timer = setInterval(() => {
    while (at + k * slot < guitar.now() + 0.3) {
      const what = pattern[k % pattern.length];
      const chord = bars[Math.floor(k / (per * 2)) % bars.length];
      // Whoever is strumming goes on through a word from the app, though the microphone is closed for it and nobody hears.
      const mix = what === 'D' || what === 'U' ? theRoom(opts.bleed ?? 0, (opts.micDelayMs ?? 60) / 1000) : null;
      if (mix) {
        const notes = chordNotes(chord);
        play(mix, { index: 0, start: 0, measure: 0, notes: [], strum: { kind: 'strum', id: 'x', start: 0, dur: 1, measure: 0, chord, shape: shapeFor(chord), dir: what === 'U' ? 'up' : 'down', strings: notes.map((n) => n.string), midis: notes.map((n) => n.midi) } }, Math.max(guitar.now() + 0.01, at + k * slot + (Math.random() * 2 - 1) * jitter), level * (k % (per * 2) === 0 ? 1 : 0.86), null);
      }
      k++;
    }
  }, 40);
  return { stop: () => clearInterval(timer), at };
}
