/**
 * What a sheet music file holds, whatever kind of file it was, and how it is
 * written out in the app's own notation.
 *
 * A reader for each kind of file fills in a `Sheet`: staves, measures, and in
 * each measure the notes with their places and lengths. `compose` then takes
 * the staves that are to be played and writes them as a `ScoreSource`, the
 * same text the app's own pieces are written in. From there on opened music is
 * music like any other. The coach, the players and the page need not know
 * where it came from.
 *
 * Files hold more than that notation does. A staff can carry three or four
 * voices, and here it carries two lines. So where there are more, they are
 * gathered. Nothing is ever dropped without a word: whatever was left out or
 * written more simply is said in a plain sentence.
 */

import type { Clef, ScoreChange, ScoreSource } from '../music/score';
import { tupletTime, writtenBeats } from '../music/score';
import { chordPitches, diatonicIndex, measureBeats, parseChordSymbol, pitchName, pitchToMidi, type DurSym, type Hand, type Pitch, type TimeSig } from '../music/theory';

/** One note of a chord, or a note by itself. */
export interface Head {
  pitch: Pitch;
  midi: number;
  /** Tied on, so that it is held and not struck again. */
  tie: boolean;
  finger?: number;
}

/** How a note is written: its shape, its dots, and the tuplet it belongs to, 0 for none. */
export interface Written {
  sym: DurSym;
  dots: number;
  tuplet: number;
}

/** Notes that begin together and last as long as each other, or a rest. */
export interface Unit {
  /** Beats from the start of its measure. */
  start: number;
  dur: number;
  /** Empty for a rest. */
  heads: Head[];
  voice: string;
  written?: Written;
}

export interface SheetMeasure {
  time: TimeSig;
  key: string;
  /** Its true length in beats, which is less than a full measure for a pickup. */
  beats: number;
}

export interface SheetStaff {
  id: string;
  /** The name of the instrument, and which of its staves this is, where it has more than one. */
  name: string;
  /** Staves of one instrument share this. */
  part: string;
  units: Unit[][];
  clefs: Clef[];
  /** The clefs are a guess, since the kind of file says nothing of them. */
  guessed: boolean;
  /** How many notes it has, and the middle of their range. */
  notes: number;
  middle: number;
}

export interface SheetChord {
  measure: number;
  /** Beats from the start of its measure. */
  at: number;
  symbol: string;
}

export interface Sheet {
  title: string;
  composer: string;
  /** Quarter notes in a minute, or null where the file does not say. */
  tempo: number | null;
  measures: SheetMeasure[];
  staves: SheetStaff[];
  chords: SheetChord[];
  /** Plain sentences about what the file had that is not here. */
  changes: string[];
}

export type LeftFromChords = 'none' | 'bass' | 'chords';

/** Which staves are played, and with which hand. */
export interface Choice {
  right: string | null;
  left: string | null;
  /** For a tune with chord symbols and no left hand: one is made from the symbols. */
  leftFromChords: LeftFromChords;
}

const EPS = 1e-3;
const near = (a: number, b: number) => Math.abs(a - b) < EPS;
/** Whether a beat falls on a line of a grid with so many lines to the beat. */
const onGrid = (beat: number, lines: number) => Math.abs(beat * lines - Math.round(beat * lines)) < 0.02;

// ------------------------------------------------------------------- lengths

const PLAIN: Array<[number, Written]> = (
  [
    ['w', 1],
    ['w', 0],
    ['h', 1],
    ['h', 0],
    ['q', 1],
    ['q', 0],
    ['e', 1],
    ['e', 0],
    ['s', 1],
    ['s', 0],
    ['z', 0],
  ] as Array<[DurSym, number]>
).map(([sym, dots]) => [writtenBeats(sym, dots), { sym, dots, tuplet: 0 }]);

const THIRDS: Array<[number, Written]> = (
  [
    ['q', 0],
    ['e', 1],
    ['e', 0],
    ['s', 0],
    ['z', 0],
  ] as Array<[DurSym, number]>
).map(([sym, dots]) => [writtenBeats(sym, dots, 3), { sym, dots, tuplet: 3 }]);

/** Whether a meter's beats are dotted quarter notes, as in 6/8. */
export const isCompound = ([top, bottom]: TimeSig) => bottom === 8 && top % 3 === 0;

/** The longest plain note, or triplet, no longer than this. */
const longest = (table: Array<[number, Written]>, most: number) => table.find(([beats]) => beats <= most + EPS);

/**
 * Write a length as notes to be tied together, given where in the measure it
 * begins. Beats are kept in sight: a note that begins off the beat is split
 * where the next beat falls, but for the one everybody reads, a quarter note
 * that begins half way through a beat. In a meter of dotted beats it is the
 * dotted beats that are kept in sight. Null where the length cannot be written.
 */
export function spell(at: number, length: number, compound = false): Written[] | null {
  const out: Written[] = [];
  const end = at + length;
  // The step that thirds are counted in: a beat, or in a dotted meter a third of one.
  const step = compound ? 0.5 : 1;
  const next = (t: number) => (Math.floor((t + EPS) / step) + 1) * step;
  for (let t = at; end - t > EPS; ) {
    if (out.length > 40) return null;
    const left = end - t;
    let pick: [number, Written] | undefined;
    if (!onGrid(t, 8) || (!onGrid(end, 8) && end < next(t) - EPS)) {
      const most = Math.min(left, next(t) - t);
      if (!onGrid(t, 12) || !onGrid(t + most, 12)) return null;
      pick = longest(THIRDS, most);
    } else {
      // A note that ends in the middle of a triplet is plain up to where the triplet begins.
      const plain = onGrid(end, 8) ? left : Math.floor((end + EPS) / step) * step - t;
      if (compound) {
        const into = t - Math.floor((t + EPS) / 1.5) * 1.5;
        if (into < EPS && plain > 1.5 - EPS) pick = PLAIN.find(([beats, w]) => w.dots === 1 && beats >= 1.5 && beats <= plain + EPS);
        else pick = longest(PLAIN, Math.min(plain, onGrid(t, 2) ? 1.5 - into : next(t) - t));
      } else {
        const off = !onGrid(t, 1);
        const over = off && t + plain > next(t) + EPS && !(onGrid(t, 2) && near(plain, 1));
        pick = longest(PLAIN, over ? next(t) - t : plain);
      }
    }
    if (!pick) return null;
    out.push(pick[1]);
    t += pick[0];
  }
  return out;
}

const beatsOf = (w: Written) => writtenBeats(w.sym, w.dots, w.tuplet);

/** Whether a tuplet of so many notes in the time of so many is one the notation can write. */
export function knownTuplet(actual: number, normal: number): boolean {
  return actual >= 3 && actual <= 31 && tupletTime(actual) === normal;
}

const token = (w: Written) => `${w.sym}${'.'.repeat(w.dots)}${w.tuplet === 0 ? '' : w.tuplet === 3 ? 't' : `t${w.tuplet}`}`;

// --------------------------------------------------------------------- lines

const sounding = (units: Unit[]) => units.filter((u) => u.heads.length > 0);
const endOf = (u: Unit) => u.start + u.dur;
const middleOf = (units: Unit[]) => {
  const all = units.flatMap((u) => u.heads.map((h) => h.midi));
  return all.length === 0 ? 0 : all.reduce((a, m) => a + m, 0) / all.length;
};

/** Notes that begin and end together are one chord. */
function gather(units: Unit[]): Unit[] {
  const out: Unit[] = [];
  for (const u of units.slice().sort((a, b) => a.start - b.start || b.dur - a.dur)) {
    const same = out.find((o) => near(o.start, u.start) && near(o.dur, u.dur));
    if (same) same.heads = join(same.heads, u.heads);
    else out.push({ ...u, heads: u.heads.slice() });
  }
  return out;
}

/** Two sets of notes as one, each key once. */
function join(a: Head[], b: Head[]): Head[] {
  const out = a.slice();
  for (const h of b) {
    const same = out.findIndex((o) => o.midi === h.midi);
    if (same < 0) out.push(h);
    else out[same] = { ...out[same], tie: out[same].tie || h.tie, finger: out[same].finger ?? h.finger };
  }
  return out.sort((x, y) => x.midi - y.midi);
}

function overlaps(line: Unit[]): boolean {
  return line.some((u, i) => i > 0 && u.start < endOf(line[i - 1]) - EPS);
}

const sameRhythm = (a: Unit[], b: Unit[]) => a.length === b.length && a.every((u, i) => near(u.start, b[i].start) && near(u.dur, b[i].dur));

/**
 * Share notes out between two lines so that no line has to sound two things
 * at once, with the higher notes in the upper one. Null where it cannot be done.
 */
function shareOut(units: Unit[]): [Unit[], Unit[]] | null {
  interface State {
    ends: [number, number];
    cost: number;
    where: number[];
    last: [number | null, number | null];
  }
  let states: State[] = [{ ends: [0, 0], cost: 0, where: [], last: [null, null] }];
  for (const u of units) {
    const middle = middleOf([u]);
    const next = new Map<string, State>();
    for (const s of states) {
      for (const line of [0, 1] as const) {
        if (u.start < s.ends[line] - EPS) continue;
        const other = 1 - line;
        const sharing = s.ends[other] > u.start + EPS;
        const beside = s.last[other];
        let cost = s.cost;
        // Under the lower line, or over the upper one, is out of its place.
        if (beside !== null && (line === 0 ? middle < beside : middle > beside)) cost += sharing ? 6 : 1;
        const before = s.last[line];
        if (before !== null) cost += Math.abs(middle - before) / 12;
        // One line is the plainer reading wherever one will do.
        if (line === 1 && !sharing) cost += 0.5;
        const ends: [number, number] = line === 0 ? [endOf(u), s.ends[1]] : [s.ends[0], endOf(u)];
        const last: [number | null, number | null] = line === 0 ? [middle, s.last[1]] : [s.last[0], middle];
        const key = `${ends[0].toFixed(3)} ${ends[1].toFixed(3)} ${last[0] ?? ''} ${last[1] ?? ''}`;
        const known = next.get(key);
        if (!known || cost < known.cost) next.set(key, { ends, cost, where: [...s.where, line], last });
      }
    }
    if (next.size === 0) return null;
    states = Array.from(next.values())
      .sort((a, b) => a.cost - b.cost)
      .slice(0, 60);
  }
  const best = states[0];
  return [units.filter((_, i) => best.where[i] === 0), units.filter((_, i) => best.where[i] === 1)];
}

/**
 * Leave out notes that another voice holds longer from the same moment. On a
 * piano they are one key pressed once, and the longer note says all of it.
 */
function withoutDoubles(units: Unit[]): Unit[] {
  return units.flatMap((u) => {
    const heads = u.heads.filter((h) => !units.some((o) => o !== u && near(o.start, u.start) && o.dur > u.dur + EPS && o.heads.some((x) => x.midi === h.midi)));
    return heads.length === 0 ? [] : [heads.length === u.heads.length ? u : { ...u, heads }];
  });
}

/**
 * Notes of any number of voices as one line of chords, cut wherever anything
 * begins or ends, with what goes on held over by ties. It always works, and
 * reads worst, so it is the last resort.
 */
function flatten(units: Unit[]): Unit[] {
  const cuts = Array.from(new Set(units.flatMap((u) => [Math.round(u.start * 960), Math.round(endOf(u) * 960)]))).sort((a, b) => a - b);
  const out: Unit[] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const from = cuts[i] / 960;
    const to = cuts[i + 1] / 960;
    const here = units.filter((u) => u.start < to - EPS && endOf(u) > from + EPS);
    if (here.length === 0) continue;
    const heads = here.map((u): Head[] => {
      const goesOn = endOf(u) > to + EPS;
      const begins = near(u.start, from);
      return u.heads.map((h) => ({ ...h, tie: goesOn || h.tie, finger: begins ? h.finger : undefined }));
    });
    out.push({ start: from, dur: to - from, heads: heads.reduce(join), voice: '1' });
  }
  return out;
}

/** The one or two lines that the notes of a hand make in a measure, the upper first. Rests are left where the file has them. */
export function linesOf(units: Unit[]): { lines: Unit[][]; gathered: boolean } {
  const notes = sounding(units);
  if (notes.length === 0) return { lines: [[]], gathered: false };
  const voices = new Map<string, Unit[]>();
  for (const u of units) voices.set(u.voice, [...(voices.get(u.voice) ?? []), u]);
  const own = Array.from(voices.values())
    .filter((v) => sounding(v).length > 0)
    .map((v) => v.sort((a, b) => a.start - b.start || a.dur - b.dur));
  const sound = own.every((v) => !overlaps(v));
  if (sound && own.length === 1) return { lines: own, gathered: false };
  // Voices that move together are chords, and read more easily as such.
  if (sound && own.slice(1).every((v) => sameRhythm(sounding(v), sounding(own[0])))) return { lines: [gather(notes)], gathered: false };
  if (sound && own.length === 2) return { lines: own.sort((a, b) => middleOf(b) - middleOf(a)), gathered: false };
  const all = gather(notes);
  if (!overlaps(all)) return { lines: [all], gathered: false };
  const shared = shareOut(all) ?? shareOut(withoutDoubles(all));
  if (shared) return { lines: shared.filter((l) => l.length > 0), gathered: false };
  // The top voice keeps a line of its own. The rest are gathered into the one below.
  if (sound) {
    const byHeight = own.sort((a, b) => middleOf(b) - middleOf(a));
    return { lines: [byHeight[0], flatten(byHeight.slice(1).flatMap(sounding))], gathered: true };
  }
  return { lines: [flatten(all)], gathered: true };
}

// ---------------------------------------------------------------- the writing

interface Notes {
  /** Measures whose quickest notes had to be written more simply. */
  rounded: Set<number>;
  /** Measures where more than two voices were gathered. */
  gathered: Set<number>;
}

/** Move every note to the nearest thirty second, for rhythm that cannot be written as it is. Where two land together the first stays. */
function round(line: Unit[], length: number): Unit[] {
  const grid = (x: number) => Math.round(x * 8) / 8;
  const out: Unit[] = [];
  for (const u of line) {
    const start = Math.min(grid(u.start), length - 0.125);
    if (out.length > 0 && start <= out[out.length - 1].start + EPS) continue;
    const before = out[out.length - 1];
    if (before && endOf(before) > start + EPS) before.dur = start - before.start;
    out.push({ ...u, start, dur: Math.max(0.125, Math.min(grid(endOf(u)), length) - start), written: undefined });
  }
  return out;
}

/** Write one line of one measure. `empty` is what stands where the line has nothing: a rest, or a space that is not drawn. */
function writeLine(line: Unit[], length: number, empty: 'r' | 'x', compound: boolean, finger: (at: number, head: Head) => number | undefined = (_, h) => h.finger): string | null {
  const out: string[] = [];
  let at = 0;
  const gap = (to: number): boolean => {
    if (to - at < EPS) return true;
    const spelled = spell(at, to - at, compound);
    if (!spelled) return false;
    for (const w of spelled) out.push(`${empty}${token(w)}`);
    at = to;
    return true;
  };
  for (const u of line) {
    if (u.start < at - EPS || !gap(u.start)) return null;
    const dur = Math.min(u.dur, length - u.start);
    if (dur < EPS) continue;
    const asWritten = u.written && near(beatsOf(u.written), dur) ? [u.written] : spell(u.start, dur, compound);
    if (!asWritten) return null;
    asWritten.forEach((w, i) => {
      if (u.heads.length === 0) {
        out.push(`r${token(w)}`);
        return;
      }
      const last = i === asWritten.length - 1;
      const every = !last || u.heads.every((h) => h.tie);
      const pitches = u.heads.map((h) => `${pitchName(h.pitch)}${!every && h.tie ? '~' : ''}`).join('+');
      const own = i === 0 ? u.heads.map((h) => finger(u.start, h)) : [];
      const fingers = own.length > 0 && own.every((f) => f !== undefined) ? `:${own.join('')}` : '';
      out.push(`${pitches}${token(w)}${fingers}${every ? '~' : ''}`);
    });
    at = u.start + dur;
  }
  return gap(length) ? out.join(' ') : null;
}

/** Write one hand from the staff it plays: its upper line, and a lower one where it needs it. */
function writeHand(units: Unit[][], measures: SheetMeasure[], notes: Notes, hand: Hand, fingers: Fingers | null): { first: string; second?: string } {
  const first: string[] = [];
  const second: string[] = [];
  let two = false;
  const write = (line: Unit[], m: number, empty: 'r' | 'x'): string => {
    const { beats, time } = measures[m];
    const dotted = isCompound(time);
    const finger = fingers ? (at: number, h: Head) => fingers.get(fingerKey(hand, m, at, h.midi)) : undefined;
    const text = writeLine(line, beats, empty, dotted, finger);
    if (text !== null) return text;
    notes.rounded.add(m);
    return writeLine(round(line, beats), beats, empty, dotted, finger) ?? writeLine([], beats, empty, dotted) ?? 'rw';
  };
  units.forEach((here, m) => {
    const { lines, gathered } = linesOf(here);
    if (gathered) notes.gathered.add(m);
    if (lines.length < 2) {
      first.push(write(lines[0] ?? [], m, 'r'));
      second.push(write([], m, 'x'));
      return;
    }
    two = true;
    first.push(write(lines[0], m, 'x'));
    second.push(write(lines[1], m, 'x'));
  });
  return { first: first.join(' | '), ...(two ? { second: second.join(' | ') } : {}) };
}

/** Chord symbols as the notation has them: measures with their symbols evenly spread, and dots to hold a place. */
export function writeChords(chords: SheetChord[], measures: SheetMeasure[]): string {
  return measures
    .map((measure, m) => {
      const here = chords.filter((c) => c.measure === m && c.at < measure.beats - EPS).sort((a, b) => a.at - b.at);
      if (here.length === 0) return '.';
      const fits = (n: number) => here.every((c) => onGrid(c.at / measure.beats, n));
      const parts = [1, 2, 3, 4, 6, 8, 12, 16].find(fits) ?? 16;
      const slots: string[] = Array.from({ length: parts }, () => '.');
      for (const c of here) slots[Math.min(parts - 1, Math.round((c.at / measure.beats) * parts))] = c.symbol;
      return slots.join(' ');
    })
    .join(' | ');
}

/** A plain left hand from chord symbols: the bass note alone, or the whole chord close under the middle of the keyboard. */
function leftFrom(chords: SheetChord[], measures: SheetMeasure[], how: 'bass' | 'chords'): Unit[][] {
  let now: string | null = null;
  let near: number | null = null;
  return measures.map((measure, m) => {
    const here = chords.filter((c) => c.measure === m).sort((a, b) => a.at - b.at);
    const marks: Array<{ at: number; symbol: string }> = [];
    if (now !== null && (here.length === 0 || here[0].at > EPS)) marks.push({ at: 0, symbol: now });
    for (const c of here) marks.push(c);
    if (here.length > 0) now = here[here.length - 1].symbol;
    return marks.flatMap((mark, i): Unit[] => {
      const dur = (marks[i + 1]?.at ?? measure.beats) - mark.at;
      const heads = leftChord(mark.symbol, how, near);
      if (heads.length === 0 || dur < EPS) return [];
      near = heads[0].midi;
      return [{ start: mark.at, dur, heads, voice: '1' }];
    });
  });
}

/** The notes a left hand takes for a chord symbol, as near as can be to where it was. */
function leftChord(symbol: string, how: 'bass' | 'chords', from: number | null): Head[] {
  let chord;
  try {
    chord = parseChordSymbol(symbol);
  } catch {
    return [];
  }
  const want = from ?? 48;
  const head = (p: Pitch): Head => ({ pitch: p, midi: pitchToMidi(p), tie: false });
  if (how === 'bass') {
    const { letter, acc } = chord.bass ?? chord.root;
    const places = [1, 2, 3].map((octave) => head({ letter, acc, octave })).filter((h) => h.midi >= 40 && h.midi <= 57);
    return places.sort((a, b) => Math.abs(a.midi - want) - Math.abs(b.midi - want)).slice(0, 1);
  }
  // Three notes are plenty for one hand. Of four the fifth is the one not missed, unless it is what makes the chord.
  const all = chordPitches(chord.root, chord.quality);
  const tones = all.length < 4 ? all : chord.quality === 'm7b5' || chord.quality === 'dim7' ? all.slice(0, 3) : [all[0], all[1], all[3]];
  // The chord in whichever position lies nearest, so that the hand hardly moves.
  let best: Head[] = [];
  let cost = Infinity;
  for (let turn = 0; turn < tones.length; turn++) {
    for (const shift of [-2, -1, 0, 1]) {
      const set = tones.map((p, i) => head({ ...p, octave: p.octave + shift + (i < turn ? 1 : 0) })).sort((a, b) => a.midi - b.midi);
      const low = set[0].midi;
      const high = set[set.length - 1].midi;
      if (low < 43 || high > 62 || high - low > 12) continue;
      const c = Math.abs(low - want) + (from === null ? turn * 3 : 0);
      if (c < cost) {
        cost = c;
        best = set;
      }
    }
  }
  return best;
}

/** The staves a file most likely means for the two hands. */
export function defaultChoice(sheet: Sheet): Choice {
  const played = sheet.staves.filter((s) => s.notes > 0);
  const none: Choice = { right: null, left: null, leftFromChords: 'none' };
  if (played.length === 0) return none;
  const pianoish = (s: SheetStaff) => /piano|klavier|keyboard|pf\.?$|clav|organ/i.test(s.name);
  // One instrument with two staves is a piano, whatever it is called. Where there are several, one that says so.
  const parts = new Map<string, SheetStaff[]>();
  for (const s of sheet.staves) parts.set(s.part, [...(parts.get(s.part) ?? []), s]);
  const pairs = Array.from(parts.values()).filter((p) => p.length >= 2 && p.some((s) => s.notes > 0));
  const pair = pairs.find((p) => p.some(pianoish)) ?? pairs[0];
  if (pair) {
    const [r, l] = pair;
    return { ...none, right: r.notes > 0 ? r.id : null, left: l.notes > 0 ? l.id : null };
  }
  // Two staves on their own, one high and one low, are two hands.
  const named = played.filter(pianoish);
  const two = named.length === 2 ? named : played.length === 2 ? played : null;
  if (two) {
    const [high, low] = two.slice().sort((a, b) => b.middle - a.middle);
    if (high.middle - low.middle > 6) return { ...none, right: high.id, left: low.id };
  }
  const one = named[0] ?? played[0];
  const low = one.clefs.filter((c) => c === 'bass').length > one.clefs.length / 2 && one.middle < 55;
  return low ? { ...none, left: one.id } : { ...none, right: one.id, leftFromChords: sheet.chords.length > 0 ? 'bass' : 'none' };
}

/**
 * The clef for each measure. A file's own is kept, unless the notes lie far
 * from it for a long stretch. Where the clef is only a guess, the notes decide:
 * the fewest short lines above and below the staff, without changing often.
 */
function clefsFor(units: Unit[][], given: Clef[], guessed: boolean): Clef[] {
  const strain = (m: number, clef: Clef) => {
    const [bottom, top] = clef === 'treble' ? [30, 38] : [18, 26];
    const heads = units[m].flatMap((u) => u.heads);
    const out = heads.reduce((a, h) => a + Math.max(0, diatonicIndex(h.pitch) - top - 2, bottom - 2 - diatonicIndex(h.pitch)), 0);
    return heads.length === 0 ? 0 : out / heads.length;
  };
  const CLEFS: Clef[] = ['treble', 'bass'];
  const other = guessed ? 0.75 : 4;
  let paths = CLEFS.map((clef) => ({ clef, cost: 0, list: [] as Clef[] }));
  units.forEach((_, m) => {
    paths = CLEFS.map((clef) => {
      const here = strain(m, clef) + (clef === given[m] ? 0 : other);
      const turn = (from: Clef) => (m === 0 || from === clef || (given[m - 1] === from && given[m] === clef) ? 0 : 5);
      const best = paths.reduce((a, p) => (p.cost + turn(p.clef) < a.cost + turn(a.clef) ? p : a), paths[0]);
      return { clef, cost: best.cost + turn(best.clef) + here, list: [...best.list, clef] };
    });
  });
  return paths.reduce((a, p) => (p.cost < a.cost ? p : a), paths[0]).list;
}

const count = (n: number, one: string, many: string) => (n === 1 ? `one ${one}` : `${n} ${many}`);

/** Fingers to print, by the hand, the measure, the place in it and the key. */
export type Fingers = Map<string, number>;
export const fingerKey = (hand: Hand, measure: number, at: number, midi: number) => `${hand} ${measure} ${Math.round(at * 96)} ${midi}`;

export interface Composed {
  source: ScoreSource;
  /** Plain sentences about what was left out or written more simply. */
  changes: string[];
}

/** Write the chosen staves in the app's own notation. Throws when they have no notes. */
export function compose(sheet: Sheet, choice: Choice, fingers: Fingers | null = null): Composed {
  const { measures } = sheet;
  const staff = (id: string | null) => sheet.staves.find((s) => s.id === id && s.notes > 0);
  const right = staff(choice.right);
  const left = staff(choice.left);
  const made = !left && choice.leftFromChords !== 'none' && sheet.chords.length > 0 ? leftFrom(sheet.chords, measures, choice.leftFromChords) : null;
  if (!right && !left) throw new Error('No notes to play');
  const notes: Notes = { rounded: new Set(), gathered: new Set() };

  const source: ScoreSource = { key: measures[0].key, time: measures[0].time };
  const clefs: Partial<Record<Hand, Clef[]>> = {};
  if (right) {
    const text = writeHand(right.units, measures, notes, 'R', fingers);
    source.rh = text.first;
    if (text.second) source.rh2 = text.second;
    clefs.R = clefsFor(right.units, right.clefs, right.guessed);
  }
  const lower = left?.units ?? made;
  if (lower) {
    const text = writeHand(lower, measures, notes, 'L', fingers);
    source.lh = text.first;
    if (text.second) source.lh2 = text.second;
    clefs.L = clefsFor(lower, left?.clefs ?? measures.map(() => 'bass'), left?.guessed ?? true);
  }

  const full = (m: SheetMeasure) => measureBeats(m.time);
  if (measures[0].beats < full(measures[0]) - EPS && measures.length > 1) source.pickup = measures[0].beats;
  const changes: ScoreChange[] = [];
  measures.forEach((m, i) => {
    const before = i > 0 ? measures[i - 1] : m;
    const change: ScoreChange = { at: i };
    if (before.key !== m.key) change.key = m.key;
    if (before.time[0] !== m.time[0] || before.time[1] !== m.time[1]) change.time = m.time;
    for (const hand of ['R', 'L'] as Hand[]) {
      const list = clefs[hand];
      if (list && i > 0 && list[i] !== list[i - 1]) change.clefs = { ...change.clefs, [hand]: list[i] };
    }
    if (!near(m.beats, i === 0 && source.pickup ? source.pickup : full(m))) change.beats = m.beats;
    if (Object.keys(change).length > 1) changes.push(change);
  });
  if (changes.length > 0) source.changes = changes;
  source.clefs = { ...(clefs.R ? { R: clefs.R[0] } : {}), ...(clefs.L ? { L: clefs.L[0] } : {}) };
  if (sheet.chords.length > 0) source.chords = writeChords(sheet.chords, measures);
  if (sheet.tempo) source.tempo = sheet.tempo;

  const said = sheet.changes.slice();
  if (notes.gathered.size > 0) said.push(`${cap(count(notes.gathered.size, 'measure', 'measures'))} had more than two voices in one hand. They are gathered into two.`);
  if (notes.rounded.size > 0) said.push(`The quickest notes in ${count(notes.rounded.size, 'measure', 'measures')} are written a little more simply.`);
  return { source, changes: said };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
