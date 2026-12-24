/**
 * Guitar music and the compact text it is written in.
 *
 * There are two ways to write music for the course.
 *
 * A line, for single notes, tab and anything picked note by note. Measures
 * are separated by "|" and tokens by spaces:
 *
 *   E4q          the E above middle C, a quarter note, in the first position
 *   F#4e@1       on string 1, wherever that puts it on the neck
 *   G3q@3:2      on string 3, with the second finger
 *   E2+B2+E3h    three notes at once, each in the first position
 *   E2+B2h@6+5   with a string for each note, low to high
 *   [Em]q        a down strum of E minor
 *   [G]eu        an up strum of G, an eighth note
 *   rq           a quarter rest
 *   C4q~         tied into the next note
 *   ^B3e@3       sounded without a pluck: the finger hammers on from the note
 *                before on that string, or pulls off to it when it is lower
 *   /B3e@3       the same, by sliding along the string
 *   [C]q@3+2+1   a strum over only some of the chord's strings
 *   {Am}         takes no time: the hand holds A minor from here, whatever is
 *                plucked, until the next one
 *
 * Durations: w whole, h half, q quarter, e eighth, s sixteenth, with up to
 * two dots, and t for a triplet. One beat is always a quarter note.
 *
 * A chart, for strummed and picked songs. Chords are written per counted
 * beat, with "." to keep the chord going, or one chord for the whole measure:
 *
 *   G . . . | C . G . | D | G
 *
 * and a pattern says what the strumming hand does in each measure, one
 * character for each eighth note:
 *
 *   D.DU.UDU     down, down up, up down up
 *   B.D.D.       a bass note, then two strums: a waltz
 *
 * D is a down strum, U an up strum, B the chord's bass note, A the
 * alternate bass note, x a strum with the strings stopped, which makes a
 * knock and no notes, and "." a moment where nothing is struck. The word
 * "bar" in place of a pattern is one down strum on each chord as it comes,
 * and at the start of every bar, left to ring. A chord that comes and goes
 * within a beat is passed over. A picking
 * pattern is written with spaces, one token per eighth note: p for the bass
 * string, digits for strings, and + to play two at once:
 *
 *   p 3 2 1 2 3  or  p+1 . 3 . 2 .
 */

import { fullShape, hasShape, parseChord, playedStrings, shapeFor, shapeMark, shapeNoteOn, type Shape } from './chords';
import { changeWords, landingWords } from './hand';
import {
  DUR_BEATS,
  OPEN_MIDI,
  STRINGS,
  firstPosition,
  measureBeats,
  onString,
  parseNote,
  pitchClass,
  pulseBeats,
  pulsesPerMeasure,
  type DurSym,
  type Place,
  type StringNo,
  type TimeSig,
} from './theory';

export type Direction = 'down' | 'up';

/**
 * How much of the strumming is played. `bar` is one strum on each chord as it
 * comes, which leaves the rest of the bar to move to the next. `beat` is one
 * on each counted beat. `song` is the song's own strum.
 */
export type StrumWay = 'bar' | 'beat' | 'song';

/** Written in place of a strum pattern, for one strum on each chord as it comes. */
export const ONE_A_BAR = 'bar';

interface EventBase {
  id: string;
  /** Onset in beats from the start of the score. */
  start: number;
  /** Written length in beats. */
  dur: number;
  /** Measure index in this score. */
  measure: number;
}

/** How a note is sounded without plucking the string: a finger comes down on it, comes off it, or slides along it. */
export type Slur = 'hammer' | 'pull' | 'slide';

export interface NoteEvent extends EventBase {
  kind: 'note';
  midi: number;
  place: Place;
  finger?: number;
  /** Continues a tie and is not played again. */
  tied: boolean;
  /** Sounded by the fretting hand alone, out of the note before it on the same string. */
  slur?: Slur;
  /** Part of a chord pattern: the chord it belongs to. */
  chord?: string;
}

export interface StrumEvent extends EventBase {
  kind: 'strum';
  chord: string;
  shape: Shape;
  dir: Direction;
  /** Strings the strum is expected to sound, in the order the pick meets them. */
  strings: StringNo[];
  /** Notes those strings sound, lowest first. */
  midis: number[];
  /** The fret a capo sits at, so the strum sounds that much higher than its shape. */
  capo?: number;
}

export type GEvent = NoteEvent | StrumEvent;

/** One moment the learner plays: some notes struck together, or one strum. */
export interface Step {
  index: number;
  start: number;
  measure: number;
  notes: NoteEvent[];
  strum: StrumEvent | null;
}

export interface ChordMark {
  measure: number;
  /** Beat position in the score. */
  start: number;
  /** Beats it lasts. */
  beats: number;
  symbol: string;
  /** How it is held. */
  shape: Shape;
}

export interface ScoreSource {
  time?: TimeSig;
  /** Quarter notes per minute. */
  tempo?: number;
  /** Length of an opening pickup measure in beats, for lines. */
  pickup?: number;
  /** Single notes, tab and strums written note by note. */
  line?: string;
  /** Chords per beat, for strummed and picked songs. */
  chart?: string;
  /** What the strumming hand does in each measure, one character per eighth note, or "bar" for one strum on each chord as it comes. */
  strum?: string;
  /** What the picking hand does in each measure, one token per eighth note. */
  pick?: string;
  /** Chord shapes to use in place of the usual ones, such as { F: 'small' }. */
  variants?: Record<string, string>;
  /** A capo at this fret: the shapes and frets stay the same, and every note sounds this many semitones higher. */
  capo?: number;
}

export interface Score {
  time: TimeSig;
  tempo: number;
  pickup: number;
  measureCount: number;
  measureStarts: number[];
  measureLengths: number[];
  totalBeats: number;
  events: GEvent[];
  steps: Step[];
  chords: ChordMark[];
  /** What kind of playing this is, for what to show and how to judge it. `mixed` is a line with both single notes and strums in it, such as a tune on the thick strings with the chord brushed between. */
  kind: 'notes' | 'strum' | 'pick' | 'mixed';
  /** Capo fret, 0 for none. */
  capo: number;
  /** Offset of this score's first measure in the score it was sliced from. */
  measureOffset: number;
  /** Beats where a strum was taken out to make room for a change: the hand moves there. */
  moves?: number[];
  /** Strums with the strings stopped. They are part of the sound and of the pattern, and never something to be judged. */
  chucks?: StrumEvent[];
}

const EPS = 1e-6;

/** Is this moment sounded by the fretting hand alone, with nothing plucked? */
export function isSlurred(step: Step): boolean {
  return step.strum === null && step.notes.length > 0 && step.notes.every((n) => n.slur !== undefined);
}

// -------------------------------------------------------------------- lines

const NOTE_RE = /^([\^/]?)(r|\[([^\]]+)\]|[A-G](?:#|b)?-?\d(?:\+[A-G](?:#|b)?-?\d)*)([whqes])(\.{0,2})(t?)(d|u)?(?:@([1-6](?:\+[1-6])*))?(?::([0-4]+))?(~?)$/;

interface RawToken {
  kind: 'rest' | 'note' | 'strum';
  midis: number[];
  chord?: string;
  dir: Direction;
  beats: number;
  strings?: StringNo[];
  fingers?: number[];
  tie: boolean;
  /** Not plucked: slurred out of the note before, or slid into. */
  joined?: 'slur' | 'slide';
}

function durBeats(sym: DurSym, dots: number, triplet: boolean): number {
  let beats = DUR_BEATS[sym];
  if (dots === 1) beats *= 1.5;
  if (dots === 2) beats *= 1.75;
  if (triplet) beats *= 2 / 3;
  return beats;
}

function parseToken(tok: string, where: string): RawToken {
  const m = NOTE_RE.exec(tok);
  if (!m) throw new Error(`Bad token "${tok}" ${where}`);
  const beats = durBeats(m[4] as DurSym, m[5].length, m[6] === 't');
  const dir: Direction = m[7] === 'u' ? 'up' : 'down';
  const joined = m[1] === '^' ? 'slur' : m[1] === '/' ? 'slide' : undefined;
  if (joined && (m[2] === 'r' || m[3] !== undefined)) throw new Error(`Only a note can be slurred, not "${tok}" ${where}`);
  if (m[2] === 'r') return { kind: 'rest', midis: [], dir, beats, tie: false };
  if (m[3] !== undefined) {
    if (!hasShape(m[3])) throw new Error(`No shape for chord "${m[3]}" ${where}`);
    return { kind: 'strum', midis: [], chord: m[3], dir, beats, strings: m[8] ? (m[8].split('+').map((d) => parseInt(d, 10)) as StringNo[]) : undefined, tie: false };
  }
  const midis = m[2].split('+').map(parseNote);
  const strings = m[8] ? (m[8].split('+').map((d) => parseInt(d, 10)) as StringNo[]) : undefined;
  if (strings && strings.length !== 1 && strings.length !== midis.length) {
    throw new Error(`Give one string for each note in "${tok}" ${where}`);
  }
  const fingers = m[9] ? m[9].split('').map((d) => parseInt(d, 10)) : undefined;
  if (fingers && fingers.length !== midis.length) throw new Error(`Give one finger for each note in "${tok}" ${where}`);
  return { kind: 'note', midis, dir, beats, strings, fingers, tie: m[10] === '~', joined };
}

function placeFor(midi: number, s: StringNo | undefined, where: string): Place {
  const p = s ? onString(midi, s) : (firstPosition(midi) ?? anywhere(midi));
  if (!p) throw new Error(`Note ${midi} cannot be played ${s ? `on string ${s}` : 'on the guitar'} ${where}`);
  return p;
}

/** Above the first position: the string that reaches the note at the lowest fret. */
function anywhere(midi: number): Place | null {
  let best: Place | null = null;
  for (const st of STRINGS) {
    const fret = midi - OPEN_MIDI[st];
    if (fret < 0 || fret > 20) continue;
    if (!best || fret < best.fret) best = { string: st, fret };
  }
  return best;
}

/** A tune so many semitones higher, for playing over chords that a capo has raised. It is for the ear only: where its notes lie on the neck is not worked out again. */
export function raised(score: Score, by: number): Score {
  if (by === 0) return score;
  const up = new Map<GEvent, GEvent>();
  const lift = <T extends GEvent>(e: T): T => {
    const had = up.get(e);
    if (had) return had as T;
    const now = (e.kind === 'note' ? { ...e, midi: e.midi + by } : { ...e, midis: e.midis.map((m) => m + by), capo: (e.capo ?? 0) + by }) as T;
    up.set(e, now);
    return now;
  };
  return { ...score, events: score.events.map(lift), steps: score.steps.map((s) => ({ ...s, notes: s.notes.map(lift), strum: s.strum ? lift(s.strum) : null })) };
}

/** The strings a strum sounds. An up strum catches the thinner strings only. */
export function strumStrings(shape: Shape, dir: Direction): StringNo[] {
  const played = playedStrings(shape);
  if (dir === 'down') return played;
  // Up strums are short: the top four strings of the chord at most, thinnest first.
  return played.slice(-Math.min(4, played.length)).reverse();
}

function makeStrum(id: string, chord: string, dir: Direction, start: number, dur: number, measure: number, shape: Shape, capo = 0, only?: StringNo[]): StrumEvent {
  // A brush over a few strings, as between the notes of a tune, names the ones it sounds.
  const strings = only ? strumStrings(shape, 'down').filter((s) => only.includes(s)) : strumStrings(shape, dir);
  if (only && strings.length !== only.length) throw new Error(`${chord} does not sound every string of @${only.join('+')} in measure ${measure + 1}`);
  if (only && dir === 'up') strings.reverse();
  const midis = strings.map((s) => (shapeNoteOn(shape, s) as number) + capo).sort((a, b) => a - b);
  return { kind: 'strum', id, chord, shape, dir, start, dur, measure, strings, midis, ...(capo ? { capo } : {}) };
}

/**
 * How a chord is held to be picked. The thumb needs the thick strings, so it
 * is the whole chord, also for hands that still strum the small one.
 */
function pickedShape(chord: string, variant?: string): Shape {
  return variant ? shapeFor(chord, variant) : fullShape(chord);
}

/** Where the hand takes hold of a chord in a line. */
interface Hold {
  start: number;
  symbol: string;
  shape: Shape;
}

interface Layout {
  measureStarts: number[];
  measureLengths: number[];
  totalBeats: number;
}

function parseLine(src: string, time: TimeSig, pickup: number, variants?: Record<string, string>, capo = 0): { events: GEvent[]; layout: Layout; holds: Hold[] } {
  const measures = src
    .split('|')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  const full = measureBeats(time);
  const events: GEvent[] = [];
  const measureStarts: number[] = [];
  const measureLengths: number[] = [];
  let cursor = 0;
  let n = 0;
  // Ties carry into the next note of the same pitch.
  const tieOpen = new Map<number, NoteEvent>();
  // The last note on each string, for a slur to come out of.
  const lastOn = new Map<StringNo, NoteEvent>();
  const holds: Hold[] = [];
  measures.forEach((text, mi) => {
    const where = `(measure ${mi + 1})`;
    measureStarts.push(cursor);
    let total = 0;
    for (const tok of text.split(/\s+/)) {
      const start = cursor + total;
      const hold = /^\{([^}]+)\}$/.exec(tok)?.[1];
      if (hold !== undefined) {
        if (!hasShape(hold)) throw new Error(`No shape for chord "${hold}" ${where}`);
        holds.push({ start, symbol: hold, shape: pickedShape(hold, variants?.[hold]) });
        continue;
      }
      const raw = parseToken(tok, where);
      if (raw.kind === 'strum') {
        const holding = holds[holds.length - 1];
        if (holding && holding.symbol !== raw.chord) throw new Error(`${raw.chord} is strummed while ${holding.symbol} is held ${where}`);
        events.push(makeStrum(`s${n++}`, raw.chord!, raw.dir, start, raw.beats, mi, holding?.shape ?? shapeFor(raw.chord!, variants?.[raw.chord!]), capo, raw.strings));
      } else if (raw.kind === 'note') {
        raw.midis.forEach((midi, i) => {
          const s = raw.strings ? (raw.strings.length === 1 ? raw.strings[0] : raw.strings[i]) : undefined;
          // With a capo, a note is written as it sounds, and found on the neck above the capo.
          const at = placeFor(midi - capo, s, where);
          const place = { string: at.string, fret: at.fret };
          const open = tieOpen.get(midi);
          const note: NoteEvent = {
            kind: 'note',
            id: `n${n++}`,
            start,
            dur: raw.beats,
            measure: mi,
            midi,
            place,
            finger: raw.fingers?.[i],
            tied: open !== undefined,
          };
          if (raw.joined) {
            const from = lastOn.get(place.string);
            if (!from || from.midi === midi || Math.abs(from.start + from.dur - start) > EPS) throw new Error(`"${tok}" has no other note just before it on the same string ${where}`);
            note.slur = raw.joined === 'slide' ? 'slide' : midi > from.midi ? 'hammer' : 'pull';
          }
          if (open) {
            open.dur += raw.beats;
            tieOpen.delete(midi);
          }
          lastOn.set(place.string, open ?? note);
          events.push(note);
          if (raw.tie) tieOpen.set(midi, open ?? note);
        });
      }
      total += raw.beats;
    }
    const expected = mi === 0 && pickup > 0 ? pickup : full;
    const last = mi === measures.length - 1;
    if (Math.abs(total - expected) > EPS && !(last && total < expected)) {
      throw new Error(`Measure ${mi + 1} has ${total} beats, expected ${expected}`);
    }
    measureLengths.push(total);
    cursor += total;
  });
  return { events, layout: { measureStarts, measureLengths, totalBeats: cursor }, holds };
}

// ------------------------------------------------------------------- charts

/** Chords per measure from a chart, as [symbol, beats] pairs. */
export function parseChart(chart: string, time: TimeSig): Array<Array<{ symbol: string; beats: number }>> {
  const pulses = pulsesPerMeasure(time);
  const pulse = pulseBeats(time);
  const full = measureBeats(time);
  const measures = chart
    .split('|')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  let last: string | null = null;
  return measures.map((text, mi) => {
    const tokens = text.split(/\s+/);
    const where = `(chart measure ${mi + 1})`;
    let slots: string[];
    if (tokens.length === 1) slots = [tokens[0]];
    else if (tokens.length === pulses) slots = tokens;
    else if (tokens.length === 2 && pulses % 2 === 0) slots = [tokens[0], ...Array(pulses / 2 - 1).fill('.'), tokens[1], ...Array(pulses / 2 - 1).fill('.')];
    else throw new Error(`Measure has ${tokens.length} chords, expected 1 or ${pulses} ${where}`);
    const out: Array<{ symbol: string; beats: number }> = [];
    const each = slots.length === 1 ? full : pulse;
    for (const t of slots) {
      if (t === '.' || t === '%') {
        if (last === null) throw new Error(`A chart cannot start with "${t}" ${where}`);
        if (out.length > 0) out[out.length - 1].beats += each;
        else out.push({ symbol: last, beats: each });
        continue;
      }
      if (!hasShape(t)) throw new Error(`No shape for chord "${t}" ${where}`);
      out.push({ symbol: t, beats: each });
      last = t;
    }
    return out;
  });
}

/** The chord sounding at a beat within a measure. */
function chordAt(measure: Array<{ symbol: string; beats: number }>, beat: number): string {
  let at = 0;
  for (const c of measure) {
    if (beat < at + c.beats - EPS) return c.symbol;
    at += c.beats;
  }
  return measure[measure.length - 1].symbol;
}

/**
 * The bass strings of a shape: the lowest string sounding the root, and the
 * one the thumb goes to in between. That is a thick string with the chord's
 * fifth: one the shape holds, as in G, or the open string under the root, as
 * the A string is for D, though a strum of D leaves it out. Where there is
 * neither, as in C, it is the next string along. A small chord has no thick
 * strings to speak of, so its two are simply the lowest it has.
 */
export function bassStrings(shape: Shape, chord: string): { root: StringNo; alt: StringNo } {
  const played = playedStrings(shape);
  if (shape.variant === 'easy') return { root: played[0], alt: played[1] };
  const { root: rootPc, bass } = parseChord(chord);
  const root = played.find((s) => pitchClass(shapeNoteOn(shape, s) as number) === (bass ?? rootPc)) ?? played[0];
  const fifth = pitchClass(rootPc + 7);
  const pcOf = (s: StringNo) => pitchClass(bassNote(shape, s));
  const above = [root - 1, root - 2].filter((s) => s >= 4 && played.includes(s as StringNo)) as StringNo[];
  const held = above.find((s) => pcOf(s) === fifth);
  if (held) return { root, alt: held };
  const under = root + 1;
  if (under <= 6 && pcOf(under as StringNo) === fifth) return { root, alt: under as StringNo };
  const next = played.filter((s) => s < root).sort((a, b) => b - a);
  return { root, alt: next.find((s) => pcOf(s) !== (bass ?? rootPc)) ?? next[0] ?? root };
}

/** The note a string gives as a bass note: what the shape holds down on it, or the open string where the shape leaves it out. */
function bassNote(shape: Shape, s: StringNo): number {
  return shapeNoteOn(shape, s) ?? OPEN_MIDI[s];
}

function parsePattern(pattern: string, time: TimeSig, kind: 'strum' | 'pick'): string[] {
  const slots = kind === 'pick' ? pattern.trim().split(/\s+/) : pattern.replace(/\s+/g, '').split('');
  const want = Math.round(measureBeats(time) * 2);
  if (slots.length !== want) throw new Error(`A ${kind} pattern in ${time[0]}/${time[1]} needs ${want} eighth notes, found ${slots.length}: "${pattern}"`);
  for (const s of slots) {
    if (kind === 'strum' && !/^[DUBA.x]$/.test(s)) throw new Error(`Bad strum pattern symbol "${s}" in "${pattern}"`);
    if (kind === 'pick' && !/^(\.|[pP1-6](\+[pP1-6])*)$/.test(s)) throw new Error(`Bad picking pattern token "${s}" in "${pattern}"`);
  }
  return slots;
}

function fromChart(src: ScoreSource, time: TimeSig): { events: GEvent[]; layout: Layout; chords: ChordMark[]; kind: 'strum' | 'pick'; chucks: StrumEvent[] } {
  const capo = src.capo ?? 0;
  const bars = parseChart(src.chart!, time);
  const kind: 'strum' | 'pick' = src.pick ? 'pick' : 'strum';
  const once = kind === 'strum' && src.strum === ONE_A_BAR;
  const slots = once ? [] : parsePattern(src.pick ?? src.strum ?? 'D.D.D.D.'.slice(0, Math.round(measureBeats(time) * 2)), time, kind);
  const full = measureBeats(time);
  const events: GEvent[] = [];
  const chucks: StrumEvent[] = [];
  const chords: ChordMark[] = [];
  const measureStarts: number[] = [];
  const measureLengths: number[] = [];
  let n = 0;
  const held = (chord: string) => (kind === 'pick' ? pickedShape(chord, src.variants?.[chord]) : shapeFor(chord, src.variants?.[chord]));
  bars.forEach((bar, mi) => {
    const m0 = mi * full;
    measureStarts.push(m0);
    measureLengths.push(full);
    let at = 0;
    for (const c of bar) {
      // A chord held over a bar line is one mark per measure, so each measure shows what it holds.
      chords.push({ measure: mi, start: m0 + at, beats: c.beats, symbol: c.symbol, shape: held(c.symbol) });
      // A chord that is gone again within a beat is passed over: there is no time in it to let anything ring.
      if (once && (at === 0 || c.beats > pulseBeats(time) + EPS)) events.push(makeStrum(`s${n++}`, c.symbol, 'down', m0 + at, c.beats, mi, held(c.symbol), capo));
      at += c.beats;
    }
    // Slots that strike something, so each event can last until the next.
    const struck: Array<{ slot: number; token: string }> = [];
    slots.forEach((token, slot) => {
      if (token !== '.') struck.push({ slot, token });
    });
    struck.forEach(({ slot, token }, k) => {
      const beat = slot * 0.5;
      const next = k + 1 < struck.length ? struck[k + 1].slot * 0.5 : full;
      const dur = next - beat;
      const chord = chordAt(bar, beat);
      const start = m0 + beat;
      const shape = held(chord);
      if (kind === 'strum') {
        if (token === 'D' || token === 'U') {
          events.push(makeStrum(`s${n++}`, chord, token === 'D' ? 'down' : 'up', start, dur, mi, shape, capo));
        } else if (token === 'B' || token === 'A') {
          const bass = bassStrings(shape, chord);
          const s = token === 'B' ? bass.root : bass.alt;
          const midi = bassNote(shape, s);
          events.push({ kind: 'note', id: `n${n++}`, start, dur, measure: mi, midi: midi + capo, place: { string: s, fret: midi - OPEN_MIDI[s] }, tied: false, chord });
        }
        // With the strings stopped a strum is heard as a knock, never as notes, so it asks nothing of the follower.
        else if (token === 'x') chucks.push(makeStrum(`x${n++}`, chord, 'down', start, dur, mi, shape, capo));
      } else {
        for (const part of token.split('+')) {
          const bass = bassStrings(shape, chord);
          const s: StringNo = part === 'p' ? bass.root : part === 'P' ? bass.alt : (parseInt(part, 10) as StringNo);
          const midi = /[pP]/.test(part) ? bassNote(shape, s) : shapeNoteOn(shape, s);
          if (midi === null) throw new Error(`String ${s} is not part of ${chord} in measure ${mi + 1}`);
          events.push({ kind: 'note', id: `n${n++}`, start, dur, measure: mi, midi: midi + capo, place: { string: s, fret: midi - OPEN_MIDI[s] }, tied: false, chord });
        }
      }
    });
  });
  return { events, layout: { measureStarts, measureLengths, totalBeats: bars.length * full }, chords, kind, chucks };
}

// ------------------------------------------------------------------- scores

function buildSteps(events: GEvent[]): Step[] {
  const playable = events.filter((e) => e.kind === 'strum' || !e.tied).sort((a, b) => a.start - b.start);
  const steps: Step[] = [];
  for (const e of playable) {
    const last = steps[steps.length - 1];
    if (last && Math.abs(last.start - e.start) < EPS && e.kind === 'note' && !last.strum) {
      last.notes.push(e);
      continue;
    }
    steps.push({ index: steps.length, start: e.start, measure: e.measure, notes: e.kind === 'note' ? [e] : [], strum: e.kind === 'strum' ? e : null });
  }
  return steps;
}

function chordsOfLine(events: GEvent[], layout: Layout, holds: Hold[]): ChordMark[] {
  const out: ChordMark[] = [];
  // Where the line says what the hand holds, that is what each measure shows.
  holds.forEach((h, i) => {
    const end = holds[i + 1]?.start ?? layout.totalBeats;
    layout.measureStarts.forEach((m0, measure) => {
      const from = Math.max(h.start, m0);
      const to = Math.min(end, m0 + layout.measureLengths[measure]);
      if (to - from > EPS) out.push({ measure, start: from, beats: to - from, symbol: h.symbol, shape: h.shape });
    });
  });
  if (holds.length > 0) return out;
  for (const e of events) {
    if (e.kind !== 'strum') continue;
    const last = out[out.length - 1];
    if (last && last.symbol === e.chord && last.measure === e.measure) {
      last.beats = e.start + e.dur - last.start;
      continue;
    }
    out.push({ measure: e.measure, start: e.start, beats: e.dur, symbol: e.chord, shape: e.shape });
  }
  return out;
}

/** The chord the hand holds at a beat, and the one it goes to next, or null where there is none. */
export function heldAt(score: Score, beat: number): { now: ChordMark | null; next: ChordMark | null } {
  let at = -1;
  score.chords.forEach((c, i) => {
    if (c.start <= beat + EPS) at = i;
  });
  // Before the first one, the hand gets ready for it.
  const now = score.chords[Math.max(0, at)] ?? null;
  const next = now ? (score.chords.slice(Math.max(0, at) + 1).find((c) => c.shape !== now.shape) ?? null) : null;
  return { now, next };
}

/** How long before a chord its name has to be said, in seconds, to be heard and still leave time to move. */
const CALL_AHEAD_S = 0.7;

/**
 * Where to call out each chord ahead of its change, as somebody at a dance
 * calls the next figure: on a beat, one beat before it or two when they go by
 * quickly. Where the chords come so close together that the name of the next
 * would fall on top of the last one, it is left out. In beats of the score,
 * the first of them before it begins.
 */
export function callsFor(score: Score, secondsPerBeat: number): Array<{ symbol: string; beat: number }> {
  const pulse = pulseBeats(score.time);
  const ahead = pulse * Math.max(1, Math.ceil((CALL_AHEAD_S / secondsPerBeat - EPS) / pulse));
  const out: Array<{ symbol: string; beat: number }> = [];
  let last: ChordMark | null = null;
  for (const c of score.chords) {
    if (last && last.symbol === c.symbol) continue;
    const beat = c.start - ahead;
    if (!last || beat >= last.start + pulse / 2 - EPS) out.push({ symbol: c.symbol, beat });
    last = c;
  }
  return out;
}

export function parseScore(src: ScoreSource): Score {
  const time = src.time ?? [4, 4];
  const tempo = src.tempo ?? 80;
  if (src.chart) {
    const { events, layout, chords, kind, chucks } = fromChart(src, time);
    return {
      time,
      tempo,
      pickup: 0,
      measureCount: layout.measureStarts.length,
      ...layout,
      events,
      steps: buildSteps(events),
      chords,
      kind,
      capo: src.capo ?? 0,
      measureOffset: 0,
      ...(chucks.length > 0 ? { chucks } : {}),
    };
  }
  if (!src.line) throw new Error('A score needs a line or a chart');
  const pickup = src.pickup ?? 0;
  const { events, layout, holds } = parseLine(src.line, time, pickup, src.variants, src.capo ?? 0);
  const strums = events.filter((e) => e.kind === 'strum').length;
  const kind = strums === 0 ? 'notes' : strums === events.length ? 'strum' : 'mixed';
  return {
    time,
    tempo,
    pickup,
    measureCount: layout.measureStarts.length,
    ...layout,
    events,
    steps: buildSteps(events),
    chords: chordsOfLine(events, layout, holds),
    kind,
    capo: src.capo ?? 0,
    measureOffset: 0,
  };
}

/** Measures `from` to `to` (0 based, inclusive) as a score of their own, starting at beat 0. */
export function sliceScore(score: Score, from: number, to: number): Score {
  const a = Math.max(0, from);
  const b = Math.min(score.measureCount - 1, to);
  if (a === 0 && b === score.measureCount - 1) return score;
  const start = score.measureStarts[a];
  const end = score.measureStarts[b] + score.measureLengths[b];
  const shift = <T extends { start: number; measure: number }>(e: T): T => ({ ...e, start: e.start - start, measure: e.measure - a });
  const events = score.events.filter((e) => e.start >= start - EPS && e.start < end - EPS).map(shift);
  // A note tied or slurred in from before the slice is struck afresh.
  for (const e of events) {
    if (e.kind !== 'note' || e.start >= EPS) continue;
    e.tied = false;
    delete e.slur;
  }
  return {
    ...score,
    pickup: a === 0 ? score.pickup : 0,
    measureCount: b - a + 1,
    measureStarts: score.measureStarts.slice(a, b + 1).map((s) => s - start),
    measureLengths: score.measureLengths.slice(a, b + 1),
    totalBeats: end - start,
    events,
    steps: buildSteps(events),
    chords: score.chords.filter((c) => c.measure >= a && c.measure <= b).map(shift),
    measureOffset: score.measureOffset + a,
    moves: score.moves?.filter((m) => m >= start - EPS && m < end - EPS).map((m) => m - start),
    chucks: score.chucks?.filter((e) => e.start >= start - EPS && e.start < end - EPS).map(shift),
  };
}

/**
 * The chord changes of a strummed score as steps: the first strum of each
 * new chord. Learning a song's chords without a beat means playing each
 * change once, in your own time.
 */
export function changeSteps(score: Score): Step[] {
  const out: Step[] = [];
  let last: string | null = null;
  for (const s of score.steps) {
    if (!s.strum) continue;
    if (s.strum.chord === last) continue;
    last = s.strum.chord;
    // Strummed down, so every string of the chord is asked for.
    const shape = s.strum.shape;
    const strings = strumStrings(shape, 'down');
    const midis = strings.map((st) => (shapeNoteOn(shape, st) as number) + (s.strum?.capo ?? 0)).sort((a, b) => a - b);
    out.push({ index: out.length, start: s.start, measure: s.measure, notes: [], strum: { ...s.strum, dir: 'down', strings, midis } });
  }
  return out;
}

/** The chord a step belongs to: the one strummed, or the one a bass note was taken from. */
export function chordOf(step: Step): string | null {
  return step.strum?.chord ?? step.notes[0]?.chord ?? null;
}

/**
 * Strums in the last beat before a chord change. Players let these go when
 * they need the time to move, and so may a learner: the beat stays, the new
 * chord lands on time, and nobody misses the strum. Returned by step index.
 * The first strum of a chord is never one of them.
 */
export function liftSteps(score: Score): Set<number> {
  const out = new Set<number>();
  if (score.kind !== 'strum') return out;
  const beat = pulseBeats(score.time);
  const steps = score.steps;
  for (let i = 1; i < steps.length; i++) {
    const chord = chordOf(steps[i]);
    if (!chord || chordOf(steps[i - 1]) !== chord) continue;
    let j = i + 1;
    while (j < steps.length && chordOf(steps[j]) === chord) j++;
    if (j < steps.length && steps[j].start - steps[i].start <= beat + EPS) out.add(i);
  }
  return out;
}

/** The mark for how a step's chord is held, where that is one of the shapes asked for by name. */
const markOf = (step: Step): string => (step.strum ? shapeMark(step.strum.shape) : '');

/** Marks for the two chords of a change, kept only where there is one to keep. */
export function heldIn(from: Step, to: Step): { held?: [string, string] } {
  const held: [string, string] = [markOf(from), markOf(to)];
  return held[0] || held[1] ? { held } : {};
}

/** The most room made for a change, in counted beats. Wider than that and it is no longer strumming. */
const WIDEST = 2;

/**
 * The same music with room made for its changes: strum, strum, strum, move.
 * `want` says how many quarter notes these hands need for a change, or 0 for
 * none. The strums that fall inside that space are taken out, so it is there
 * to be seen on the page, and what is left is what is asked for. The first
 * strum of a chord always stays.
 */
export function makeRoom(score: Score, want: (from: string, to: string, held?: [string, string]) => number): Score {
  if (score.kind !== 'strum') return score;
  const widest = WIDEST * pulseBeats(score.time);
  const moves: number[] = [];
  const steps = score.steps;
  // A hand on its way to the next chord has no strings to stop, so the knocks inside the space go too.
  let chucks = score.chucks;
  for (let i = 0; i < steps.length; ) {
    const from = chordOf(steps[i]);
    let j = i + 1;
    while (j < steps.length && (from === null || chordOf(steps[j]) === from)) j++;
    const to = j < steps.length ? chordOf(steps[j]) : null;
    const room = from && to ? Math.min(widest, want(from, to, heldIn(steps[i], steps[j]).held)) : 0;
    if (room > 0) {
      for (let k = i + 1; k < j; k++) if (steps[j].start - steps[k].start < room - EPS) moves.push(steps[k].start);
      const next = steps[j].start;
      const inside = chucks?.filter((c) => c.start < next - EPS && next - c.start < room - EPS) ?? [];
      if (inside.length > 0) {
        chucks = chucks?.filter((c) => !inside.includes(c));
        moves.push(...inside.map((c) => c.start));
      }
    }
    i = j;
  }
  if (moves.length === 0) return score;
  const events = score.events.filter((e) => !moves.some((m) => Math.abs(m - e.start) < EPS));
  return { ...score, events, steps: buildSteps(events), moves: moves.sort((a, b) => a - b), ...(chucks ? { chucks } : {}) };
}

/**
 * The counts of one measure that are free to change chord in, by eighth note,
 * each with the chord to move to. Those are the spaces made for a change, and
 * in music strummed once a bar, all the counts after the strum when another
 * chord comes next.
 */
export function movesIn(score: Score, measure: number, once = false): Map<number, string> {
  const out = new Map<number, string>();
  if (score.kind !== 'strum') return out;
  const start = score.measureStarts[measure] ?? 0;
  const end = start + (score.measureLengths[measure] ?? 0);
  for (let i = 1; i < score.steps.length; i++) {
    const a = score.steps[i - 1];
    const b = score.steps[i];
    const to = chordOf(b);
    if (!to || chordOf(a) === null || chordOf(a) === to) continue;
    if (!once && !score.moves?.some((m) => m > a.start + EPS && m < b.start - EPS)) continue;
    for (let t = a.start + 0.5; t < Math.min(end, b.start) - EPS; t += 0.5) if (t >= start - EPS) out.set(Math.round((t - start) * 2), to);
  }
  return out;
}

/**
 * The strums of one measure as a pattern, one character for each eighth note.
 * With one strum on each chord as it comes, a measure with two chords in it
 * has two of them, so there it is not the same pattern all the way through.
 */
export function strumsIn(score: Score, measure: number): string {
  const start = score.measureStarts[measure] ?? 0;
  const out = Array.from({ length: Math.round((score.measureLengths[measure] ?? 0) * 2) }, () => '.');
  for (const s of score.steps) if (s.measure === measure && s.strum) out[Math.round((s.start - start) * 2)] = s.strum.dir === 'up' ? 'U' : 'D';
  return out.join('');
}

export interface ChangeRoom {
  from: string;
  to: string;
  /** The step on which the new chord comes. */
  index: number;
  /** Quarter notes from the last strum that has to be there to the first of the new chord. */
  beats: number;
  /** Marks for the shapes the two are held in, where a shape was asked for by name. */
  held?: [string, string];
}

/** Every chord change in strummed music, with how long the hand has to make it as it is written. */
export function changeRoom(score: Score): ChangeRoom[] {
  const out: ChangeRoom[] = [];
  if (score.kind !== 'strum') return out;
  const lift = liftSteps(score);
  let last: Step | null = null;
  for (const st of score.steps) {
    const chord = chordOf(st);
    if (!chord) continue;
    const before = last ? chordOf(last) : null;
    if (last && before && before !== chord) out.push({ from: before, to: chord, index: st.index, beats: st.start - last.start, ...heldIn(last, st) });
    if (!lift.has(st.index)) last = st;
  }
  return out;
}

/** The chords a score uses, in the order they first appear. */
export function chordsUsed(score: Score): string[] {
  const out: string[] = [];
  for (const c of score.chords) if (!out.includes(c.symbol)) out.push(c.symbol);
  for (const e of score.events) if (e.kind === 'note' && e.chord && !out.includes(e.chord)) out.push(e.chord);
  return out;
}

/** Chord changes in a score as ordered pairs, with how often each comes. */
export function changesIn(score: Score): Array<{ from: string; to: string; count: number }> {
  const out: Array<{ from: string; to: string; count: number }> = [];
  const seq = score.chords.map((c) => c.symbol).filter((s, i, a) => i === 0 || s !== a[i - 1]);
  for (let i = 1; i < seq.length; i++) {
    const from = seq[i - 1];
    const to = seq[i];
    const had = out.find((c) => c.from === from && c.to === to);
    if (had) had.count++;
    else out.push({ from, to, count: 1 });
  }
  return out;
}

/** What links two chords for the hand: fingers that stay, a shape that moves over, a finger that slides. Said plainly, or null. */
export function changeTip(from: string, to: string): string | null {
  return changeWords(shapeFor(from), shapeFor(to));
}

/** What to tell somebody about to practise a change: what links the two chords, or which finger to aim with. */
export function changeAdvice(from: string, to: string, variants?: Record<string, string>): string {
  const a = shapeFor(from, variants?.[from]);
  const b = shapeFor(to, variants?.[to]);
  return changeWords(a, b) ?? landingWords(b) ?? landingWords(a) ?? 'Look at the next shape before you move, then move all the fingers at once.';
}

/** Every string a strum touches, for drawing which strings to hit. */
export function stringsOfShape(shape: Shape): StringNo[] {
  return STRINGS.filter((_, i) => shape.frets[i] !== null);
}
