/**
 * Reads a MIDI file into a `Sheet`.
 *
 * A MIDI file says which keys go down and when, and nothing about how the
 * music is written. So the rest is worked out: the rhythm by taking each beat
 * to be cut in four or in three, whichever fits it better, the spelling of the
 * black keys from the key, the key from the notes where the file does not say,
 * and the two hands from how far a hand can reach.
 *
 * A file written out from a score comes back as that score, near enough. One
 * that was played in freely does not, and the learner is told so.
 */

import { KEYS, measureBeats, pitchClass, type Mode, type Pitch, type TimeSig } from '../music/theory';
import type { Clef } from '../music/score';
import { keyName } from './musicxml';
import type { Head, Sheet, SheetMeasure, SheetStaff, Unit } from './sheet';

interface MidiNote {
  midi: number;
  /** In quarter notes from the start. */
  start: number;
  end: number;
}

interface MidiTrack {
  name: string;
  channel: number;
  program: number | null;
  notes: MidiNote[];
}

interface MidiFile {
  tracks: MidiTrack[];
  tempos: number[];
  meters: Array<{ at: number; time: TimeSig }>;
  keys: Array<{ at: number; fifths: number; mode: Mode }>;
  title: string;
}

/** Whether these bytes begin a MIDI file, on its own or in the wrapper some old ones have. */
export function isMidi(bytes: Uint8Array): boolean {
  return midiStart(bytes) >= 0;
}

function midiStart(bytes: Uint8Array): number {
  const tag = (at: number) => String.fromCharCode(...Array.from(bytes.subarray(at, at + 4)));
  if (tag(0) === 'MThd') return 0;
  if (tag(0) === 'RIFF' && tag(8) === 'RMID') for (let i = 12; i < Math.min(bytes.length - 4, 200); i++) if (tag(i) === 'MThd') return i;
  return -1;
}

export function parseMidi(input: Uint8Array): MidiFile {
  const from = midiStart(input);
  if (from < 0) throw new Error('This is not a MIDI file');
  const bytes = input.subarray(from);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint16(10);
  const division = view.getUint16(12);
  // Time in frames of film, which hardly any file uses. A second is then taken to be two quarter notes.
  const perQuarter = division & 0x8000 ? ((256 - (division >> 8)) * (division & 0xff)) / 2 : division || 480;
  const out: MidiFile = { tracks: [], tempos: [], meters: [], keys: [], title: '' };
  let at = 8 + view.getUint32(4);
  for (let t = 0; t < count && at + 8 <= bytes.length; t++) {
    const isTrack = view.getUint32(at) === 0x4d54726b;
    const end = Math.min(bytes.length, at + 8 + view.getUint32(at + 4));
    let i = at + 8;
    at = end;
    if (!isTrack) {
      t--;
      continue;
    }
    let tick = 0;
    let status = 0;
    let name = '';
    const programs = new Map<number, number>();
    const byChannel = new Map<number, MidiNote[]>();
    const down = new Map<number, MidiNote>();
    const number = () => {
      let n = 0;
      while (i < end) {
        const b = bytes[i++];
        n = (n << 7) | (b & 0x7f);
        if (!(b & 0x80)) break;
      }
      return n;
    };
    while (i < end) {
      tick += number();
      if (i >= end) break;
      const beat = tick / perQuarter;
      if (bytes[i] & 0x80) status = bytes[i++];
      if (status === 0xff) {
        const type = bytes[i++];
        const length = number();
        const data = bytes.subarray(i, i + length);
        i += length;
        if (type === 0x2f) break;
        if (type === 0x03 || (type === 0x04 && !name)) name = new TextDecoder().decode(data).replace(/\0/g, '').trim();
        else if (type === 0x51 && length >= 3) out.tempos.push(60_000_000 / Math.max(1, (data[0] << 16) | (data[1] << 8) | data[2]));
        else if (type === 0x58 && length >= 2 && data[0] > 0) out.meters.push({ at: beat, time: [data[0], Math.pow(2, Math.min(5, data[1]))] });
        else if (type === 0x59 && length >= 2) out.keys.push({ at: beat, fifths: data[0] > 127 ? data[0] - 256 : data[0], mode: data[1] === 1 ? 'minor' : 'major' });
        continue;
      }
      if (status === 0xf0 || status === 0xf7) {
        i += number();
        continue;
      }
      const kind = status & 0xf0;
      const channel = status & 0x0f;
      const a = bytes[i++];
      const b = kind === 0xc0 || kind === 0xd0 ? 0 : bytes[i++];
      if (kind === 0xc0) programs.set(channel, a);
      if (kind !== 0x90 && kind !== 0x80) continue;
      const key = channel * 128 + a;
      const held = down.get(key);
      if (held) {
        held.end = beat;
        down.delete(key);
      }
      if (kind === 0x90 && b > 0) {
        const note = { midi: a, start: beat, end: beat };
        down.set(key, note);
        byChannel.set(channel, [...(byChannel.get(channel) ?? []), note]);
      }
    }
    down.forEach((n) => (n.end = Math.max(n.end, tick / perQuarter)));
    if (t === 0 && name && byChannel.size === 0) out.title = name;
    byChannel.forEach((notes, channel) => {
      const real = notes.filter((n) => n.end - n.start > 1e-4 && n.midi >= 21 && n.midi <= 108);
      // The tenth channel is the drums.
      if (real.length > 0 && channel !== 9) out.tracks.push({ name, channel, program: programs.get(channel) ?? null, notes: real });
    });
  }
  return out;
}

// ----------------------------------------------------------------- the rhythm

/** Where the beats of a measure can be cut, in shares of a beat: in four, or in three and those in two. */
const FOURS = [0, 0.25, 0.5, 0.75, 1];
const SIXES = [0, 1 / 6, 1 / 3, 0.5, 2 / 3, 5 / 6, 1];
const EIGHTHS = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1];

const nearestOf = (grid: number[], x: number) => grid.reduce((a, g) => (Math.abs(g - x) < Math.abs(a - x) ? g : a), grid[0]);

/** For each beat, the grid its notes fit. */
function gridsFor(starts: number[], beats: number): number[][] {
  const byBeat: number[][] = Array.from({ length: beats + 1 }, () => []);
  for (const s of starts) {
    // A note a hair before the beat belongs to the beat.
    const beat = Math.floor(s + 0.06);
    if (byBeat[beat]) byBeat[beat].push(Math.max(0, s - beat));
  }
  const miss = (xs: number[], grid: number[]) => xs.reduce((a, x) => a + Math.abs(nearestOf(grid, x) - x), 0) / Math.max(1, xs.length);
  return byBeat.map((xs) => {
    const four = miss(xs, FOURS);
    const six = miss(xs, SIXES);
    // Thirty seconds come in company. One note by itself that lands near one was played there by chance.
    if (xs.length > 1 && Math.min(four, six) > 0.03 && miss(xs, EIGHTHS) < 0.02) return EIGHTHS;
    return six < four - 0.012 ? SIXES : FOURS;
  });
}

/** Move a moment to its beat's grid. */
function settle(x: number, grids: number[][]): number {
  const beat = Math.floor(x + 0.06);
  const grid = grids[Math.min(beat, grids.length - 1)] ?? FOURS;
  return beat + nearestOf(grid, Math.max(0, x - beat));
}

/** The share of notes that fall nowhere near a place where a note is written. Next to none in a file made from a score. */
function looseness(starts: number[], grids: number[][]): number {
  return starts.filter((s) => Math.abs(settle(s, grids) - s) > 0.03).length / Math.max(1, starts.length);
}

/** The notes with their rhythm as it would be written. */
function quantise(notes: MidiNote[], grids: number[][]): MidiNote[] {
  const moved = notes
    .map((n) => {
      const start = settle(n.start, grids);
      return { midi: n.midi, start, end: Math.max(start, settle(n.end, grids)) };
    })
    .sort((a, b) => a.start - b.start || a.midi - b.midi);
  const starts = Array.from(new Set(moved.map((n) => n.start))).sort((a, b) => a - b);
  return moved.map((n, i) => {
    const next = starts.find((s) => s > n.start + 1e-6);
    let end = n.end;
    const real = notes.find((x) => x.midi === n.midi && Math.abs(settle(x.start, grids) - n.start) < 1e-6);
    const length = real ? real.end - real.start : end - n.start;
    // Notes are let go a little early when they are played. One that lasts most of the way to the next is written as reaching it.
    if (next !== undefined && next - n.start <= 2 && length >= (next - n.start) * 0.6 && end < next) end = next;
    if (end - n.start < 1e-6) end = Math.min(next ?? n.start + 0.25, n.start + 0.25);
    // The same key struck again ends the note before it.
    const again = moved.slice(i + 1).find((x) => x.midi === n.midi && x.start > n.start + 1e-6);
    if (again && again.start < end) end = again.start;
    return { ...n, end };
  });
}

// ------------------------------------------------------------------- the key

/** How much each step of the scale is heard in music in a key, from listening studies by Krumhansl and Kessler. */
const PROFILE: Record<Mode, number[]> = {
  major: [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
  minor: [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17],
};

/** The key that music most likely is in, from how long each note of the scale sounds in it. */
export function findKey(notes: Array<{ midi: number; start: number; end: number }>): string {
  const heard = Array.from({ length: 12 }, () => 0);
  for (const n of notes) heard[pitchClass(n.midi)] += Math.min(2, n.end - n.start);
  const mean = (xs: number[]) => xs.reduce((a, x) => a + x, 0) / xs.length;
  const match = (xs: number[], ys: number[]) => {
    const [mx, my] = [mean(xs), mean(ys)];
    const top = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0);
    return top / Math.sqrt(xs.reduce((a, x) => a + (x - mx) ** 2, 0) * ys.reduce((a, y) => a + (y - my) ** 2, 0) || 1);
  };
  let best = 'C';
  let score = -Infinity;
  for (const k of Object.values(KEYS)) {
    if (Math.abs(k.signature) > 6) continue;
    const tonic = [0, 2, 4, 5, 7, 9, 11][k.tonic.letter] + k.tonic.acc;
    const profile = Array.from({ length: 12 }, (_, pc) => PROFILE[k.mode][(pc - tonic + 24) % 12]);
    // Of two names for the same key, the one with fewer sharps or flats.
    const s = match(heard, profile) - Math.abs(k.signature) * 1e-4;
    if (s > score) {
      score = s;
      best = k.id;
    }
  }
  return best;
}

/**
 * Spell a key of the piano as a note of the scale. Of the names it could have,
 * the one nearest to the key on the circle of fifths, which gives a G sharp in
 * A minor and an A flat in C minor.
 */
export function spellIn(midi: number, key: string): Pitch {
  const sig = KEYS[key]?.signature ?? 0;
  // F C G D A E B are 0 to 6 along the line of fifths, sharps go on from there and flats before.
  const letters = [3, 0, 4, 1, 5, 2, 6];
  const pc = pitchClass(midi);
  for (let i = sig - 2; i < sig + 10; i++) {
    const letter = letters[((i % 7) + 7) % 7];
    const acc = Math.floor(i / 7);
    if (((([0, 2, 4, 5, 7, 9, 11][letter] + acc) % 12) + 12) % 12 !== pc) continue;
    return { letter, acc, octave: Math.floor((midi - acc) / 12) - 1 };
  }
  return { letter: 0, acc: 0, octave: 4 };
}

// ----------------------------------------------------------------- the hands

/** Tell the two hands apart, where one track has them both. */
export function splitHands<T extends { midi: number; start: number; end: number }>(notes: T[]): { right: T[]; left: T[] } {
  const groups: T[][] = [];
  for (const n of notes.slice().sort((a, b) => a.start - b.start || a.midi - b.midi)) {
    const last = groups[groups.length - 1];
    if (last && Math.abs(last[0].start - n.start) < 1e-3) last.push(n);
    else groups.push([n]);
  }
  interface State {
    cost: number;
    left: number;
    right: number;
    cuts: number[];
    leftEnd: number;
    rightEnd: number;
  }
  const mean = (xs: T[]) => xs.reduce((a, n) => a + n.midi, 0) / xs.length;
  let states: State[] = [{ cost: 0, left: 48, right: 67, cuts: [], leftEnd: 0, rightEnd: 0 }];
  for (const g of groups) {
    const next: State[] = [];
    for (let cut = 0; cut <= g.length; cut++) {
      const low = g.slice(0, cut);
      const high = g.slice(cut);
      const span = (xs: T[]) => (xs.length > 1 ? xs[xs.length - 1].midi - xs[0].midi : 0);
      const reach = (xs: T[]) => Math.max(0, span(xs) - 12) * 4 + Math.max(0, xs.length - 5) * 20;
      // The middle of the keyboard is where the hands meet. Each is a little out of its place on the other's side.
      const place = low.reduce((a, n) => a + Math.max(0, n.midi - 62) * 0.35, 0) + high.reduce((a, n) => a + Math.max(0, 57 - n.midi) * 0.35, 0);
      let best: State | null = null;
      for (const s of states) {
        const l = low.length > 0 ? mean(low) : s.left;
        const r = high.length > 0 ? mean(high) : s.right;
        const move = (low.length > 0 ? Math.abs(l - s.left) * 0.25 : 0) + (high.length > 0 ? Math.abs(r - s.right) * 0.25 : 0);
        const crossed = l > r - 1 ? 8 : 0;
        const cost = s.cost + reach(low) + reach(high) + place + move + crossed;
        if (!best || cost < best.cost) best = { cost, left: l, right: r, cuts: [...s.cuts, cut], leftEnd: 0, rightEnd: 0 };
      }
      if (best) next.push(best);
    }
    states = next;
  }
  const cuts = states.reduce((a, s) => (s.cost < a.cost ? s : a), states[0])?.cuts ?? [];
  return { left: groups.flatMap((g, i) => g.slice(0, cuts[i])), right: groups.flatMap((g, i) => g.slice(cuts[i])) };
}

// ----------------------------------------------------------------- the sheet

const UPPER = /\b(upper|right|r\.?h\.?|treble|up|soprano)\b/i;
const LOWER = /\b(lower|left|l\.?h\.?|bass|down)\b/i;
/** Names that are only what the program calls its tracks are no use to the learner. */
const plainName = (name: string) => name.replace(/^\\\w+:?/, '').replace(/[:_]+/g, ' ').trim();
const total = (ns: MidiNote[]) => ns.reduce((a, n) => a + n.midi, 0) / Math.max(1, ns.length);

/** Cut the notes of a hand into measures, tied over where they go on. */
function unitsOf(notes: MidiNote[], starts: number[], measures: SheetMeasure[]): Unit[][] {
  return measures.map((measure, m) => {
    const from = starts[m];
    const to = from + measure.beats;
    const units: Unit[] = [];
    for (const n of notes) {
      if (n.start >= to - 1e-6 || n.end <= from + 1e-6) continue;
      const start = Math.max(n.start, from) - from;
      const dur = Math.min(n.end, to) - from - start;
      const head: Head = { pitch: spellIn(n.midi, measure.key), midi: n.midi, tie: n.end > to + 1e-6 };
      const same = units.find((u) => Math.abs(u.start - start) < 1e-6 && Math.abs(u.dur - dur) < 1e-6);
      if (!same) units.push({ start, dur, heads: [head], voice: '1' });
      else if (!same.heads.some((h) => h.midi === n.midi)) same.heads = [...same.heads, head].sort((a, b) => a.midi - b.midi);
    }
    return units.sort((a, b) => a.start - b.start);
  });
}

export function readMidi(bytes: Uint8Array, file: string): Sheet {
  const midi = parseMidi(bytes);
  const every = midi.tracks.flatMap((t) => t.notes);
  if (every.length === 0) throw new Error('There are no notes in this MIDI file');

  const last = Math.max(...every.map((n) => n.end));
  const grids = gridsFor(every.map((n) => n.start), Math.ceil(last) + 1);
  const loose = looseness(every.map((n) => n.start), grids);
  const tracks = midi.tracks.map((t) => ({ ...t, name: plainName(t.name), notes: quantise(t.notes, grids) }));
  const all = tracks.flatMap((t) => t.notes);

  // Measures, each in the meter that is in force where it begins. An early change is a pickup written as a short measure.
  const meters = midi.meters.slice().sort((a, b) => a.at - b.at);
  const end = Math.max(...all.map((n) => n.end));
  const said = midi.keys.some((k) => k.fifths !== 0) || midi.keys.length > 1 ? midi.keys.slice().sort((a, b) => a.at - b.at) : [];
  const found = said.length === 0 ? findKey(all) : 'C';
  const measures: SheetMeasure[] = [];
  const starts: number[] = [];
  for (let at = 0; at < end - 1e-3 && measures.length < 2000; ) {
    const meter = meters.filter((x) => x.at <= at + 1e-3).pop()?.time ?? meters[0]?.time ?? [4, 4];
    const next = meters.find((x) => x.at > at + 1e-3)?.at ?? Infinity;
    const key = said.length === 0 ? found : (() => {
      const k = said.filter((x) => x.at <= at + 1e-3).pop() ?? said[0];
      return keyName(k.fifths, k.mode);
    })();
    const beats = Math.min(measureBeats(meter), next - at);
    measures.push({ time: meter, key, beats });
    starts.push(at);
    at += beats;
  }
  // A first short measure is written with the meter of the music it leads into.
  if (measures.length > 1 && measureBeats(measures[0].time) < measureBeats(measures[1].time)) measures[0] = { ...measures[0], time: measures[1].time };

  const pianos = tracks.filter((t) => t.program === null || t.program < 8);
  const mine = pianos.length > 0 && pianos.length < tracks.length ? pianos : tracks;
  const staves: SheetStaff[] = [];
  const add = (id: string, name: string, part: string, notes: MidiNote[], clef: Clef) => {
    if (notes.length === 0) return;
    staves.push({ id, name, part, units: unitsOf(notes, starts, measures), clefs: measures.map(() => clef), guessed: true, notes: notes.length, middle: total(notes) });
  };
  const changes: string[] = [];
  if (mine.length === 1) {
    const { right, left } = splitHands(mine[0].notes);
    // A tune by itself is one hand's.
    if (Math.min(right.length, left.length) < all.length * 0.04) add('1', mine[0].name || 'Piano', '1', mine[0].notes, total(mine[0].notes) < 55 ? 'bass' : 'treble');
    else {
      add('1:1', mine[0].name || 'Piano', '1', right, 'treble');
      add('1:2', mine[0].name || 'Piano', '1', left, 'bass');
      changes.push('The file does not say which hand plays what, so that is worked out from how far a hand can reach.');
    }
  } else if (mine.length === 2) {
    const [high, low] = mine.slice().sort((a, b) => total(b.notes) - total(a.notes));
    add('1:1', high.name || 'Right hand', '1', high.notes, total(high.notes) < 55 ? 'bass' : 'treble');
    add('1:2', low.name || 'Left hand', '1', low.notes, total(low.notes) > 64 ? 'treble' : 'bass');
  }
  if (mine.length > 2 || mine.length < tracks.length) {
    const others = tracks.filter((t) => mine.length > 2 || !mine.includes(t));
    // Of several tracks, two that are called the upper and the lower staff, or the right hand and the left, are one piano.
    const upper = mine.length > 2 ? others.find((t) => UPPER.test(t.name)) : undefined;
    const lower = mine.length > 2 ? others.find((t) => LOWER.test(t.name)) : undefined;
    const pair = upper && lower ? [upper, lower] : [];
    pair.forEach((t, i) => add(`1:${i + 1}`, 'Piano', '1', t.notes, total(t.notes) < 55 ? 'bass' : 'treble'));
    others.filter((t) => !pair.includes(t)).forEach((t, i) => add(`t${i}`, t.name || `Track ${i + 1}`, `t${i}`, t.notes, total(t.notes) < 57 ? 'bass' : 'treble'));
  }
  if (loose > 0.25) changes.push('This was played in freely, not written to a beat, so the rhythm on the page is a guess. Every note is there. A MusicXML file of the same piece will read better.');

  const tempo = midi.tempos[0] ?? null;
  if (midi.tempos.length > 1 && Math.max(...midi.tempos) > Math.min(...midi.tempos) * 1.25) changes.push('It is kept at one speed throughout.');
  const fromFile = file.replace(/\.[a-z0-9]+$/i, '').replace(/[_+]+/g, ' ').trim();
  // The first track is often named after the program that wrote it, or the instrument, and not after the piece.
  const named = /^(|track.*|piano.*|untitled.*|midi.*|control.*|seq.*|new song|conductor.*)$/i.test(midi.title) ? '' : midi.title;
  return {
    title: (named || fromFile || 'Untitled').slice(0, 90),
    composer: '',
    tempo: tempo === null ? null : Math.round(Math.max(20, Math.min(300, tempo))),
    measures,
    staves,
    chords: [],
    changes,
  };
}
