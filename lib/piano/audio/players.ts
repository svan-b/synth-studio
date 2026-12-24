/**
 * The players who accompany the learner: a small string section, a plucked
 * bass and a harp.
 *
 * Teachers have long sat down at the other end of the keyboard and played
 * along, because five notes over real harmony are music and the same five
 * notes over a click are an exercise. This is that second player. It has two
 * ways of playing, and they follow the two ways the learner plays.
 *
 *   With a beat, the players keep it. The whole part is written out ahead by
 *   `arrange`, which is arithmetic and nothing else, so all of it is tested.
 *
 *   Without a beat, they follow. The chord under each note sounds as the
 *   learner reaches it and is held until they reach the next, however long
 *   that takes. `Follower` does that. Nobody waits for anybody: the learner
 *   cannot be late.
 *
 * There are no recordings. Each string is two bright waves a hair apart in
 * pitch, darkened, swelled in slowly and played into a small made up room. The
 * iPad gives almost nothing below 200 Hz, so the low notes carry their own
 * overtones and the bass can be followed from those alone.
 */

import { clamp } from '../util/emitter';
import { chordPitches, measureBeats, midiToFreq, parseChordSymbol, pitchClass, pitchToMidi, pulseBeats } from '../music/theory';
import type { ChordMark, Score } from '../music/score';
import { piano } from './engine';
import type { TimedEvent } from './transport';

// ------------------------------------------------------------- the arrangement

/** One chord as the players take it. */
export interface PlayersChord {
  /** Where it begins and how long it lasts, in beats. */
  start: number;
  beats: number;
  symbol: string;
  /** The bass player's note, and another note of the chord to move to. */
  bass: number;
  fifth: number;
  /** The upper strings, low to high. */
  strings: number[];
}

export type PlayersFeel = 'long' | 'light';

export interface PlayersHit {
  beat: number;
  beats: number;
  voice: 'strings' | 'bass' | 'pluck';
  notes: number[];
  /** Above 0, up to 1. */
  velocity: number;
}

export interface PlayersPart {
  feel: PlayersFeel;
  chords: PlayersChord[];
  hits: PlayersHit[];
}

const EPS = 1e-6;
/** The strings sit around and above the tune's lower half, where a small speaker still speaks. */
const STRINGS_LOW = 55;
const STRINGS_HIGH = 74;
const STRINGS_HOME = 63;
const BASS_LOW = 36;
const BASS_HIGH = 47;
/** Tunes at least this quick are given a light, plucked part. Slower ones are sung. */
const LIGHT_FROM = 98;

/** Pitch classes of a chord from the root up, and the one for the bass. */
function tonesOf(symbol: string): { tones: number[]; bass: number } | null {
  try {
    const c = parseChordSymbol(symbol);
    const tones = chordPitches(c.root, c.quality).map((p) => pitchClass(pitchToMidi(p)));
    return { tones, bass: c.bass ? pitchClass(pitchToMidi(c.bass)) : tones[0] };
  } catch {
    // A symbol that cannot be read leaves the players silent there. Tests see to it that there is none.
    return null;
  }
}

/** The key in the range that has this pitch class and is nearest to `near`. */
function nearest(pc: number, near: number, low: number, high: number): number {
  let best = low;
  let dist = Infinity;
  for (let m = low; m <= high; m++) {
    if (pitchClass(m) !== pc) continue;
    const d = Math.abs(m - near);
    if (d < dist) {
      best = m;
      dist = d;
    }
  }
  return best;
}

/** Every way of setting three notes for the upper strings, close together and with no two a semitone apart. */
function settings(tones: number[]): number[][] {
  // Three players. Of a chord with four notes the root is left to the bass.
  const pcs = tones.length > 3 ? tones.slice(1) : tones;
  const out: number[][] = [];
  for (let a = STRINGS_LOW; a <= STRINGS_HIGH; a++) {
    if (!pcs.includes(pitchClass(a))) continue;
    for (let b = a + 2; b <= Math.min(STRINGS_HIGH, a + 12); b++) {
      if (!pcs.includes(pitchClass(b)) || pitchClass(b) === pitchClass(a)) continue;
      for (let c = b + 2; c <= Math.min(STRINGS_HIGH, a + 16); c++) {
        const set = new Set([pitchClass(a), pitchClass(b), pitchClass(c)]);
        if (set.size === 3 && pcs.includes(pitchClass(c))) out.push([a, b, c]);
      }
    }
  }
  return out;
}

/** How far the strings travel from one setting to the next, with a little weight on staying in the middle of their range. */
function travel(from: number[] | null, to: number[]): number {
  const middle = (to[0] + to[1] + to[2]) / 3;
  const home = Math.abs(middle - STRINGS_HOME) * 0.35;
  if (!from) return Math.abs(middle - STRINGS_HOME);
  return to.reduce((a, m, i) => a + Math.abs(m - from[i]), 0) + home;
}

/** The upper strings for the notes of a chord, moving as little as they can from where they were. */
export function stringsFor(tones: number[], from: number[] | null): number[] {
  const ways = settings(tones);
  return ways.reduce((best, w) => (travel(from, w) < travel(from, best) ? w : best), ways[0] ?? []);
}

/**
 * The chords of a score with their notes set. Each player moves to the
 * nearest note there is. Where a chord goes on into another measure it is set
 * again another way, so that the harmony breathes and does not stand still.
 */
export function setChords(score: Score): PlayersChord[] {
  const marks: ChordMark[] = score.players;
  const out: PlayersChord[] = [];
  let strings: number[] | null = null;
  let bass = 41;
  marks.forEach((mark, i) => {
    const t = tonesOf(mark.symbol);
    if (!t) return;
    const end = i + 1 < marks.length ? marks[i + 1].start : score.totalBeats;
    if (end - mark.start < EPS) return;
    const last: PlayersChord | undefined = out[out.length - 1];
    const same = last !== undefined && last.symbol === mark.symbol && Math.abs(last.start + last.beats - mark.start) < EPS;
    const ways = settings(t.tones).sort((a, b) => travel(strings, a) - travel(strings, b));
    if (ways.length === 0) return;
    const pick: number[] = same && strings ? (ways.find((w) => w.some((m, k) => m !== (strings as number[])[k])) ?? ways[0]) : ways[0];
    strings = pick;
    bass = nearest(t.bass, bass, BASS_LOW, BASS_HIGH);
    // The second bass note is the fifth, or the third note of whatever chord it is.
    const fifth = nearest(t.tones[2] ?? t.bass, bass, BASS_LOW - 2, BASS_HIGH);
    out.push({ start: mark.start, beats: end - mark.start, symbol: mark.symbol, bass, fifth, strings: pick });
  });
  return out;
}

/** How the players take a piece when nothing says otherwise. */
export function feelOf(score: Score): PlayersFeel {
  return score.tempo >= LIGHT_FROM && measureBeats(score.time) >= 2 ? 'light' : 'long';
}

/** The whole part, written out, for playing with a beat. */
export function arrange(score: Score, feel: PlayersFeel = feelOf(score)): PlayersPart {
  const chords = setChords(score);
  const hits: PlayersHit[] = [];
  const pulse = pulseBeats(score.time);
  const threes = Math.round(measureBeats(score.time) / pulse) === 3;
  chords.forEach((c, i) => {
    const final = i === chords.length - 1;
    // The strings are under everything, and quieter where the plucked part carries the beat.
    hits.push({ beat: c.start, beats: c.beats, voice: 'strings', notes: c.strings, velocity: feel === 'light' && !final ? 0.42 : 0.62 });
    if (feel === 'long' || final) {
      hits.push({ beat: c.start, beats: c.beats, voice: 'bass', notes: [c.bass], velocity: 0.6 });
      return;
    }
    // Light: the bass on the strong beats and the harp between them.
    const count = Math.round(c.beats / pulse);
    for (let k = 0; k < count; k++) {
      const beat = c.start + k * pulse;
      const strong = threes ? k % 3 === 0 : k % 2 === 0;
      if (strong) hits.push({ beat, beats: pulse, voice: 'bass', notes: [k === 0 ? c.bass : c.fifth], velocity: k === 0 ? 0.62 : 0.5 });
      else hits.push({ beat, beats: pulse, voice: 'pluck', notes: c.strings, velocity: 0.34 });
    }
  });
  return { feel, chords, hits: hits.sort((a, b) => a.beat - b.beat) };
}

/** The players' part as events for a transport. The strings begin a touch early, since a bow takes a moment to speak. */
export function playersEvents(score: Score, secondsPerBeat: number, at: (beat: number) => number = (b) => b): TimedEvent[] {
  if (score.players.length === 0) return [];
  return arrange(score).hits.map((h) => ({
    beat: at(h.beat),
    run: (when: number) => {
      const seconds = h.beats * secondsPerBeat;
      if (h.voice === 'strings') players.bow(h.notes, when, seconds, h.velocity);
      else if (h.voice === 'bass') players.bass(h.notes[0], when, seconds, h.velocity);
      else players.pluck(h.notes, when, h.velocity);
    },
  }));
}

/** Keeps the players with a learner who sets their own pace. */
export class Follower {
  private readonly chords: PlayersChord[];
  private index = -1;
  private measure = -1;
  private since = 0;

  constructor(private readonly score: Score) {
    this.chords = setChords(score);
  }

  get playing(): boolean {
    return this.chords.length > 0;
  }

  /** The chord that belongs under a beat, or -1 before the first. */
  chordAt(beat: number): number {
    let at = -1;
    for (let i = 0; i < this.chords.length; i++) if (this.chords[i].start <= beat + EPS) at = i;
    return at;
  }

  /** The learner has reached this beat of the music. */
  reach(beat: number, when?: number): void {
    const at = this.chordAt(beat);
    if (at < 0) return;
    const chord = this.chords[at];
    let measure = 0;
    this.score.measureStarts.forEach((s, i) => {
      if (s <= beat + EPS) measure = i;
    });
    const now = when ?? piano.now();
    // One who stopped long enough for the strings to fall silent is met by them again.
    if (at !== this.index || now - this.since > HOLD) {
      this.index = at;
      this.since = now;
      players.hold(chord.strings, 0.6, when);
      players.bass(chord.bass, when ?? piano.now(), 2.6, 0.6);
    } else if (measure !== this.measure) {
      // A new measure on the same chord: the bass marks it.
      players.bass(chord.bass, when ?? piano.now(), 2.2, 0.45);
    }
    this.measure = measure;
  }

  /** The music is over. The last chord rings on a little and dies away. */
  finish(): void {
    players.release(1.1, 0.9);
  }
}

// -------------------------------------------------------------------- the sound

/** How long the strings wait for a learner who has stopped, in seconds, before they fall silent. */
const HOLD = 9;

/** How loud the players are at the top of their slider, against the sampled piano. */
const PLAYERS_GAIN = 0.75;

interface Bowed {
  gain: GainNode;
  oscs: OscillatorNode[];
  /** When it ends, or Infinity while it is held. */
  until: number;
}

class Players {
  private ctx: AudioContext | null = null;
  private bus: GainNode | null = null;
  private wave: PeriodicWave | null = null;
  private lowWave: PeriodicWave | null = null;
  private sounding = new Set<Bowed>();
  private held: Bowed[] = [];
  private on = true;
  private volume = 0.6;

  /** Whether they play at all, and how loudly. Turning them off or on is heard at once. */
  set(on: boolean, volume: number): void {
    this.on = on;
    this.volume = clamp(volume, 0, 1);
    if (this.bus && this.ctx) this.bus.gain.setTargetAtTime(this.level(), this.ctx.currentTime, 0.05);
  }

  private level(): number {
    return this.on ? this.volume * PLAYERS_GAIN : 0;
  }

  /** Their place in the app's sound: a bus of their own, dry and through a small room. Made once for each audio context. */
  private output(): { ctx: AudioContext; bus: GainNode } | null {
    const ctx = piano.ctx;
    const mix = piano.mix;
    if (!ctx || !mix) return null;
    if (this.ctx === ctx && this.bus) return { ctx, bus: this.bus };
    this.ctx = ctx;
    this.sounding.clear();
    this.held = [];
    const bus = ctx.createGain();
    bus.gain.value = this.level();
    const dry = ctx.createGain();
    dry.gain.value = 0.8;
    const wet = ctx.createGain();
    wet.gain.value = 0.5;
    const room = ctx.createConvolver();
    room.buffer = makeRoom(ctx);
    bus.connect(dry);
    dry.connect(mix);
    bus.connect(room);
    room.connect(wet);
    wet.connect(mix);
    this.bus = bus;
    this.wave = makeWave(ctx, 18, (n) => (1 / n) * (n % 2 === 0 ? 0.8 : 1) * (n > 9 ? 0.6 : 1));
    this.lowWave = makeWave(ctx, 12, (n) => (n === 1 ? 0.7 : 1 / Math.pow(n, 1.15)));
    return { ctx, bus };
  }

  private string(midi: number, when: number, velocity: number, attack: number, pan: number): Bowed | null {
    const out = this.output();
    if (!out || !this.wave) return null;
    const { ctx, bus } = out;
    const t = Math.max(when, ctx.currentTime);
    const f = midiToFreq(midi) * piano.bend;
    piano.mark(midi, t);
    const gain = quiet(ctx);
    gain.gain.setValueAtTime(0.0001, t);
    const peak = 0.085 * Math.pow(clamp(velocity, 0.05, 1), 1.2);
    gain.gain.setTargetAtTime(peak, t, attack);
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.Q.value = 0.4;
    // Bowed harder, a string is brighter. It also brightens as the note swells.
    const open = clamp(f * 3 + 900 + 2200 * velocity, 900, 5200);
    tone.frequency.setValueAtTime(open * 0.55, t);
    tone.frequency.setTargetAtTime(open, t, attack * 1.8);
    const oscs: OscillatorNode[] = [];
    // Two desks a hair apart, each with a slow vibrato of its own that comes in late, as a player's does.
    [-5.5, 6.5].forEach((cents, i) => {
      const osc = ctx.createOscillator();
      osc.setPeriodicWave(this.wave as PeriodicWave);
      osc.frequency.value = f;
      osc.detune.value = cents;
      const sway = ctx.createOscillator();
      sway.frequency.value = 4.9 + i * 0.55 + ((midi * 7) % 5) * 0.06;
      const depth = ctx.createGain();
      depth.gain.setValueAtTime(0, t);
      depth.gain.setTargetAtTime(5.5, t + 0.25, 0.4);
      sway.connect(depth);
      depth.connect(osc.detune);
      osc.connect(tone);
      osc.start(t);
      sway.start(t);
      oscs.push(osc, sway);
    });
    tone.connect(gain);
    const place = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
    if (place) {
      place.pan.value = pan;
      gain.connect(place);
      place.connect(bus);
    } else {
      gain.connect(bus);
    }
    const voice: Bowed = { gain, oscs, until: Infinity };
    this.sounding.add(voice);
    oscs[0].onended = () => {
      this.sounding.delete(voice);
      try {
        gain.disconnect();
        place?.disconnect();
      } catch {
        /* already gone */
      }
    };
    return voice;
  }

  private end(voice: Bowed, when: number, fall: number): void {
    if (!this.ctx) return;
    const t = Math.max(when, this.ctx.currentTime);
    if (voice.until <= t) return;
    voice.until = t;
    try {
      // What was still to come is dropped, and the sound falls from wherever it is by then.
      voice.gain.gain.cancelScheduledValues(t);
      voice.gain.gain.setTargetAtTime(0, t, fall);
      for (const o of voice.oscs) o.stop(t + fall * 7 + 0.05);
    } catch {
      /* already stopped */
    }
  }

  private static pan(i: number): number {
    return [-0.38, 0.05, 0.42][i] ?? 0;
  }

  /** The strings, for a set length. */
  bow(notes: number[], when: number, seconds: number, velocity: number): void {
    if (!this.on) return;
    notes.forEach((m, i) => {
      const v = this.string(m, when - 0.05, velocity, 0.09, Players.pan(i));
      // They let go as the next chord speaks, so that one melts into the other.
      if (v) this.end(v, when + Math.max(0.15, seconds - 0.02), 0.16);
    });
  }

  /** The strings, held until the next chord or until they are let go. If nobody comes they sink to a murmur, and after a while to nothing. */
  hold(notes: number[], velocity: number, when: number = piano.now()): void {
    this.held.forEach((v) => this.end(v, when + 0.03, 0.22));
    this.held = [];
    if (!this.on) return;
    notes.forEach((m, i) => {
      const v = this.string(m, when, velocity, 0.07, Players.pan(i));
      if (!v) return;
      v.gain.gain.setTargetAtTime(0.085 * Math.pow(velocity, 1.2) * 0.35, when + 3.2, 2.2);
      v.gain.gain.setTargetAtTime(0, when + HOLD, 2.5);
      this.held.push(v);
    });
  }

  /** Let the held strings go, after `ring` seconds. */
  release(ring = 0, fall = 0.3): void {
    const t = piano.now() + ring;
    this.held.forEach((v) => this.end(v, t, fall));
    this.held = [];
  }

  /** A plucked bass string. */
  bass(midi: number, when: number, seconds: number, velocity: number): void {
    const out = this.output();
    if (!out || !this.lowWave || !this.on) return;
    const { ctx, bus } = out;
    const t = Math.max(when, ctx.currentTime);
    const f = midiToFreq(midi) * piano.bend;
    piano.mark(midi, t);
    const osc = ctx.createOscillator();
    osc.setPeriodicWave(this.lowWave);
    osc.frequency.value = f;
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.setValueAtTime(1500, t);
    tone.frequency.setTargetAtTime(420, t, 0.12);
    const gain = quiet(ctx);
    const peak = 0.3 * clamp(velocity, 0.05, 1);
    const ring = clamp(seconds, 0.25, 3.5);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + 0.012);
    gain.gain.setTargetAtTime(0, t + 0.02, ring * 0.42);
    gain.gain.setTargetAtTime(0, t + ring, 0.07);
    osc.connect(tone);
    tone.connect(gain);
    gain.connect(bus);
    this.once(osc, gain, t, ring + 0.6);
  }

  /** The harp: a chord spread very quickly from the bottom. */
  pluck(notes: number[], when: number, velocity: number): void {
    const out = this.output();
    if (!out || !this.on) return;
    const { ctx, bus } = out;
    notes.forEach((m, i) => {
      const t = Math.max(when + i * 0.012, ctx.currentTime);
      const f = midiToFreq(m) * piano.bend;
      piano.mark(m, t);
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = f;
      const gain = quiet(ctx);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.16 * clamp(velocity, 0.05, 1), t + 0.004);
      gain.gain.setTargetAtTime(0, t + 0.006, 0.16);
      osc.connect(gain);
      gain.connect(bus);
      this.once(osc, gain, t, 1.2);
    });
  }

  /** A sound that starts, dies away by itself and is cleared up after. */
  private once(osc: OscillatorNode, gain: GainNode, t: number, seconds: number): void {
    const voice: Bowed = { gain, oscs: [osc], until: t + seconds };
    this.sounding.add(voice);
    osc.start(t);
    osc.stop(t + seconds);
    osc.onended = () => {
      this.sounding.delete(voice);
      try {
        gain.disconnect();
      } catch {
        /* already gone */
      }
    };
  }

  /** How many voices are sounding or about to. For tests and development tools. */
  get voices(): number {
    return this.sounding.size;
  }

  /** Quiet, now, whatever was still to come. */
  stop(): void {
    this.held = [];
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.sounding.forEach((v) => {
      try {
        v.gain.gain.cancelScheduledValues(t);
        v.gain.gain.setTargetAtTime(0, t, 0.05);
        for (const o of v.oscs) o.stop(t + 0.4);
      } catch {
        /* already stopped */
      }
      v.until = t;
    });
  }
}

/**
 * A level that is silent until it is told otherwise. One made in the ordinary
 * way stands fully open, and a note called off just before it began would be
 * heard at that level for an instant.
 */
function quiet(ctx: AudioContext): GainNode {
  const gain = ctx.createGain();
  gain.gain.value = 0.0001;
  return gain;
}

/** A wave from the strength of each of its overtones. */
function makeWave(ctx: AudioContext, count: number, strength: (n: number) => number): PeriodicWave {
  const real = new Float32Array(count + 1);
  const imag = new Float32Array(count + 1);
  for (let n = 1; n <= count; n++) imag[n] = strength(n);
  return ctx.createPeriodicWave(real, imag);
}

/** The echo of a small warm room, made from noise that dies away. */
function makeRoom(ctx: AudioContext): AudioBuffer {
  const seconds = 1.7;
  const n = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let low = 0;
    let seed = 1234567 + ch * 7919;
    for (let i = 0; i < n; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const white = seed / 2147483648 - 1;
      const x = i / n;
      // Walls take the brightness out first, so the tail is darker than the start.
      low += (0.42 - 0.3 * x) * (white - low);
      const rise = Math.min(1, i / (ctx.sampleRate * 0.012));
      d[i] = low * rise * Math.pow(1 - x, 2) * Math.exp(-3.2 * x);
    }
  }
  return buf;
}

export const players = new Players();
