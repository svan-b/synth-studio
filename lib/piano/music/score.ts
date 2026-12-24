/**
 * Score model and the compact text notation used to author all music.
 *
 * A hand is written as measures separated by "|" and tokens separated by
 * spaces. A token is a pitch, a chord or a rest, followed by a duration:
 *
 *   C4q          middle C, quarter note
 *   F#4e         F sharp, eighth note
 *   Bb3h.        B flat, dotted half note
 *   C4+E4+G4w    a chord, whole note
 *   rq           quarter rest
 *   E4q~         tied to the next note of the same pitch
 *   G4et         eighth note triplet member
 *   G4st5        one of five sixteenths in the time of four, and t9 one of nine in the time of eight
 *   C4q:1        fingering (one digit per chord note, low to high)
 *   D5h.:5~      fingering and a tie, in either order
 *   C4~+E4q      a chord of which only the C is tied on
 *   xq           a quarter of nothing, which takes up time and is not drawn
 *
 * Durations: w whole, h half, q quarter, e eighth, s sixteenth, z thirty second.
 * One beat is always one quarter note.
 *
 * A hand can hold a tune over notes that move, or the other way about. Then it
 * has a second line of the same measures, `rh2` or `lh2`, and the first line is
 * the upper one.
 */

import {
  DUR_BEATS,
  type DurSym,
  type Hand,
  type Pitch,
  type TimeSig,
  measureBeats,
  parsePitch,
  pitchName,
  pitchToMidi,
  transposePitch,
} from './theory';
import { bringWithin } from './reach';

export interface NoteEvent {
  id: string;
  hand: Hand;
  midi: number;
  pitch: Pitch;
  /** Onset in beats from the start of the score. */
  start: number;
  /** Sounding length in beats, including any tied continuation. */
  dur: number;
  finger?: number;
  measure: number;
  /** True when this note continues a tie and is not struck again. */
  tied: boolean;
  /** Which line of the hand it is written in. 2 only where the hand has two. */
  voice: 1 | 2;
}

export interface StaffEvent {
  hand: Hand;
  /** A space takes up time in its line and is not drawn. */
  kind: 'note' | 'rest' | 'space';
  pitches: Pitch[];
  noteIds: string[];
  sym: DurSym;
  dots: number;
  /** How many notes share the time of fewer: 3 for a triplet, and 0 for plain notes. */
  tuplet: number;
  beats: number;
  start: number;
  measure: number;
  /** Any of its notes is tied on, to the same key as it next begins in the hand. */
  tieToNext: boolean;
  /** Which of its notes are tied on, where not all of them are. */
  ties?: boolean[];
  fingers?: number[];
  voice: 1 | 2;
}

export interface Step {
  index: number;
  start: number;
  measure: number;
  notes: NoteEvent[];
}

export type Clef = 'treble' | 'bass';

/** Something that changes on the way through a piece, from the measure it is written at. */
export interface ScoreChange {
  /** The measure it begins at, counted from zero. */
  at: number;
  key?: string;
  time?: TimeSig;
  clefs?: Partial<Record<Hand, Clef>>;
  /** The length of this one measure in beats, where it is not a full one, as before a repeat that begins with a pickup. */
  beats?: number;
}

/** What is in force in one measure. */
export interface MeasureSigns {
  key: string;
  time: TimeSig;
  clefs: Record<Hand, Clef>;
}

export interface ScoreSource {
  key?: string;
  time?: TimeSig;
  /** Target tempo in quarter notes per minute. */
  tempo?: number;
  /** Length of an opening pickup measure in beats. */
  pickup?: number;
  rh?: string;
  lh?: string;
  /** The lower line of a hand that has two. */
  rh2?: string;
  lh2?: string;
  clefs?: Partial<Record<Hand, Clef>>;
  /** New keys, meters, clefs and short measures on the way. */
  changes?: ScoreChange[];
  /** Chord symbols per measure: "C | F G | C". */
  chords?: string;
  /** The harmony the players take, written the same way. It is heard and never shown. */
  players?: string;
  /**
   * What the right foot does, for the app's own playing. It is heard and never shown.
   * Each measure is a rhythm in the letters of the notes, and the pedal is changed as each value begins:
   * "h h" changes it twice in a measure, "q re" holds it for a quarter and has it up for an eighth.
   * `w` is a whole measure, however long. One measure alone stands for all of them.
   */
  pedal?: string;
}

/** The pedal goes down at one beat and is let up at another. */
export interface PedalMark {
  measure: number;
  start: number;
  end: number;
}

export interface ChordMark {
  measure: number;
  start: number;
  symbol: string;
}

export interface Score {
  key: string;
  time: TimeSig;
  tempo: number;
  pickup: number;
  measureCount: number;
  /** Beat position where each measure starts. */
  measureStarts: number[];
  /** Length of each measure in beats. */
  measureLengths: number[];
  /** The key, meter and clefs of each measure. `key`, `time` and `clefs` are those of the first. */
  signs: MeasureSigns[];
  totalBeats: number;
  hands: Hand[];
  clefs: Record<Hand, Clef>;
  /** What is written on each hand's staff. Where the hand has two lines, all of the first and then all of the second. */
  staff: Record<Hand, StaffEvent[]>;
  notes: NoteEvent[];
  steps: Step[];
  chords: ChordMark[];
  /** The harmony for the players who accompany the learner. Empty where the music is played alone. */
  players: ChordMark[];
  /** Where the right pedal is down in the app's own playing. Empty where the piece does not say. */
  pedal: PedalMark[];
  /** Offset of this score's first measure in the score it was sliced from. */
  measureOffset: number;
}

const PITCH = '[A-G](?:##|#|bb|b|n)?-?\\d~?';
const TOKEN_RE = new RegExp(`^(r|x|${PITCH}(?:\\+${PITCH})*)([whqesz])(\\.{0,2})(t\\d{0,2})?(~?)(?::([1-5]+))?(~?)$`);

const EPS = 1e-6;

/** How many plain notes a tuplet takes the time of: two for three, four for five, six and seven, eight for nine and more. */
export function tupletTime(tuplet: number): number {
  return Math.pow(2, Math.ceil(Math.log2(tuplet)) - 1);
}

/** How long a written note lasts, in beats. */
export function writtenBeats(sym: DurSym, dots = 0, tuplet = 0): number {
  return DUR_BEATS[sym] * (dots === 1 ? 1.5 : dots === 2 ? 1.75 : 1) * (tuplet > 0 ? tupletTime(tuplet) / tuplet : 1);
}

interface RawEvent {
  kind: 'note' | 'rest' | 'space';
  pitches: Pitch[];
  sym: DurSym;
  dots: number;
  tuplet: number;
  beats: number;
  /** For each pitch, whether it is tied on. */
  ties: boolean[];
  fingers?: number[];
}

function parseToken(tok: string, where: string): RawEvent {
  const m = TOKEN_RE.exec(tok);
  if (!m) throw new Error(`Bad token "${tok}" ${where}`);
  const sym = m[2] as DurSym;
  const dots = m[3].length;
  const tuplet = !m[4] ? 0 : m[4] === 't' ? 3 : Number(m[4].slice(1));
  if (m[4] && tuplet < 3) throw new Error(`Bad token "${tok}" ${where}`);
  const beats = writtenBeats(sym, dots, tuplet);
  if (m[1] === 'r' || m[1] === 'x') {
    return { kind: m[1] === 'r' ? 'rest' : 'space', pitches: [], sym, dots, tuplet, beats, ties: [] };
  }
  const all = m[5] === '~' || m[7] === '~';
  const heads = m[1].split('+').map((p) => ({ pitch: parsePitch(p.replace('~', '')), tie: all || p.endsWith('~') }));
  heads.sort((a, b) => pitchToMidi(a.pitch) - pitchToMidi(b.pitch));
  const pitches = heads.map((h) => h.pitch);
  let fingers: number[] | undefined;
  if (m[6]) {
    fingers = m[6].split('').map((d) => parseInt(d, 10));
    if (fingers.length !== pitches.length) {
      throw new Error(`Fingering count does not match notes in "${tok}" ${where}`);
    }
  }
  return { kind: 'note', pitches, sym, dots, tuplet, beats, ties: heads.map((h) => h.tie), fingers };
}

/** The measures of one line, as text. */
function measuresOf(src: string): string[] {
  return src
    .split('|')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

interface Shape {
  /** The length each measure ought to have. */
  expected: number[];
  /** Whether a last measure may be short, to make up for the pickup. */
  lastShort: number | null;
}

function parseHand(src: string, hand: Hand, voice: 1 | 2, shape: Shape): { events: StaffEvent[]; notes: NoteEvent[]; measureLengths: number[] } {
  const measures = measuresOf(src);
  const events: StaffEvent[] = [];
  const notes: NoteEvent[] = [];
  const measureLengths: number[] = [];
  let cursor = 0;
  let n = 0;
  measures.forEach((mText, mi) => {
    const where = `(${hand === 'R' ? 'right' : 'left'} hand${voice === 2 ? ', lower line' : ''}, measure ${mi + 1})`;
    let total = 0;
    for (const tok of mText.split(/\s+/)) {
      const raw = parseToken(tok, where);
      const some = raw.ties.some(Boolean);
      const ev: StaffEvent = {
        hand,
        kind: raw.kind,
        pitches: raw.pitches,
        noteIds: [],
        sym: raw.sym,
        dots: raw.dots,
        tuplet: raw.tuplet,
        beats: raw.beats,
        start: cursor,
        measure: mi,
        tieToNext: some,
        ...(some && !raw.ties.every(Boolean) ? { ties: raw.ties } : {}),
        fingers: raw.fingers,
        voice,
      };
      raw.pitches.forEach((p, pi) => {
        const note: NoteEvent = {
          id: `${hand}${voice === 2 ? 'b' : ''}${n++}`,
          hand,
          midi: pitchToMidi(p),
          pitch: p,
          start: cursor,
          dur: raw.beats,
          finger: raw.fingers?.[pi],
          measure: mi,
          tied: false,
          voice,
        };
        ev.noteIds.push(note.id);
        notes.push(note);
      });
      events.push(ev);
      cursor += raw.beats;
      total += raw.beats;
    }
    const expected = shape.expected[mi] ?? total;
    const lastOk = mi === measures.length - 1 && shape.lastShort !== null && Math.abs(total - shape.lastShort) < EPS;
    if (Math.abs(total - expected) > EPS && !lastOk) {
      throw new Error(`Measure adds up to ${total} beats, expected ${expected} ${where}`);
    }
    // Thirds and fifths of a beat do not add up exactly. Each measure begins where it is written, however many came before.
    const length = Math.abs(total - expected) <= EPS ? expected : total;
    cursor += length - total;
    measureLengths.push(length);
  });
  return { events, notes, measureLengths };
}

/** Whether one note of an event is tied on to the next. */
export function tiedOn(ev: StaffEvent, index: number): boolean {
  return ev.tieToNext && (ev.ties ? ev.ties[index] === true : true);
}

/**
 * Work out which notes of a hand continue a tie. A continuation is not struck
 * again, and its length is added to the note that started the tie. It is the
 * note on the same key that begins as the tied one ends, in whichever line of
 * the hand it is written.
 */
function resolveTies(events: StaffEvent[], notes: NoteEvent[]): void {
  const byId = new Map(notes.map((n) => [n.id, n]));
  /** Notes tied on, by their key and the moment they are to go on from. */
  const open = new Map<string, NoteEvent>();
  const at = (midi: number, beat: number) => `${midi} ${Math.round(beat * 960)}`;
  const inOrder = events.some((ev) => ev.voice === 2) ? events.slice().sort((a, b) => a.start - b.start || a.voice - b.voice) : events;
  for (const ev of inOrder) {
    ev.noteIds.forEach((id, i) => {
      const note = byId.get(id);
      if (!note) return;
      const here = at(note.midi, ev.start);
      const origin = open.get(here);
      note.dur = ev.beats;
      note.tied = origin !== undefined;
      if (origin) {
        origin.dur += ev.beats;
        open.delete(here);
      }
      if (tiedOn(ev, i)) open.set(at(note.midi, ev.start + ev.beats), origin ?? note);
    });
  }
}

function parseChords(src: string | undefined, measureStarts: number[], measureLengths: number[]): ChordMark[] {
  if (!src) return [];
  const out: ChordMark[] = [];
  src
    .split('|')
    .map((s) => s.trim())
    .forEach((mText, mi) => {
      if (mi >= measureStarts.length || mText.length === 0) return;
      const toks = mText.split(/\s+/);
      toks.forEach((symbol, i) => {
        if (symbol === '.' || symbol === '') return;
        out.push({ measure: mi, start: measureStarts[mi] + (measureLengths[mi] * i) / toks.length, symbol });
      });
    });
  return out;
}

function parsePedal(src: string | undefined, measureStarts: number[], measureLengths: number[]): PedalMark[] {
  if (!src) return [];
  const written = src.split('|').map((s) => s.trim());
  if (written.length > 1 && written.length !== measureStarts.length) throw new Error(`The pedal has ${written.length} measures and the music ${measureStarts.length}`);
  const out: PedalMark[] = [];
  measureStarts.forEach((start, m) => {
    const text = written.length === 1 ? written[0] : written[m];
    let at = start;
    for (const tok of text.split(/\s+/)) {
      const found = /^(r?)([whqes])(\.?)$/.exec(tok);
      if (!found) throw new Error(`Cannot read the pedal "${tok}" in measure ${m + 1}`);
      const beats = tok === 'w' || tok === 'rw' ? measureLengths[m] : writtenBeats(found[2] as DurSym, found[3] ? 1 : 0);
      if (!found[1]) out.push({ measure: m, start: at, end: at + beats });
      at += beats;
    }
    if (Math.abs(at - start - measureLengths[m]) > EPS) throw new Error(`The pedal fills ${at - start} beats of measure ${m + 1}, which has ${measureLengths[m]}`);
  });
  return out;
}

function buildSteps(notes: NoteEvent[]): Step[] {
  const struck = notes.filter((n) => !n.tied);
  const byStart = new Map<number, NoteEvent[]>();
  for (const n of struck) {
    const key = Math.round(n.start * 960);
    const list = byStart.get(key);
    if (list) list.push(n);
    else byStart.set(key, [n]);
  }
  return Array.from(byStart.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, list], index) => ({
      index,
      start: list[0].start,
      measure: list[0].measure,
      notes: list.slice().sort((a, b) => a.midi - b.midi),
    }));
}

/** The key, meter and clefs of every measure, from what a piece begins with and what changes on the way. */
function signsOf(src: ScoreSource, count: number): MeasureSigns[] {
  let now: MeasureSigns = {
    key: src.key ?? 'C',
    time: src.time ?? [4, 4],
    clefs: { R: src.clefs?.R ?? 'treble', L: src.clefs?.L ?? 'bass' },
  };
  const byMeasure = new Map((src.changes ?? []).map((c) => [c.at, c]));
  const out: MeasureSigns[] = [];
  for (let i = 0; i < count; i++) {
    const c = byMeasure.get(i);
    // Measures with the same signs share them, so that telling whether anything changed is one comparison.
    if (c && (c.key || c.time || c.clefs)) now = { key: c.key ?? now.key, time: c.time ?? now.time, clefs: { ...now.clefs, ...(c.clefs ?? {}) } };
    out.push(now);
  }
  return out;
}

/** Read music from its notation. With a `reach`, whatever lies beyond those two keys is moved to where there is a key. */
export function parseScore(src: ScoreSource, reach?: MidiRange | null): Score {
  const pickup = src.pickup ?? 0;
  const lines: Array<{ hand: Hand; voice: 1 | 2; text: string }> = [];
  for (const [hand, first, second] of [
    ['R', src.rh, src.rh2],
    ['L', src.lh, src.lh2],
  ] as Array<[Hand, string | undefined, string | undefined]>) {
    if (!first || first.trim().length === 0) continue;
    lines.push({ hand, voice: 1, text: first });
    if (second && second.trim().length > 0) lines.push({ hand, voice: 2, text: second });
  }
  if (lines.length === 0) throw new Error('Score has no notes');

  const count = measuresOf(lines[0].text).length;
  const signs = signsOf(src, count);
  const odd = new Map((src.changes ?? []).filter((c) => c.beats !== undefined).map((c) => [c.at, c.beats as number]));
  const full = signs.map((s) => measureBeats(s.time));
  const shape: Shape = {
    expected: full.map((len, i) => odd.get(i) ?? (i === 0 && pickup > 0 ? pickup : len)),
    lastShort: pickup > 0 ? full[count - 1] - pickup : null,
  };

  const hands: Hand[] = [];
  const staff: Record<Hand, StaffEvent[]> = { R: [], L: [] };
  let notes: NoteEvent[] = [];
  let measureLengths: number[] | null = null;
  for (const line of lines) {
    const parsed = parseHand(line.text, line.hand, line.voice, shape);
    if (!hands.includes(line.hand)) hands.push(line.hand);
    staff[line.hand] = staff[line.hand].concat(parsed.events);
    notes = notes.concat(reach ? bringWithin(parsed.events, parsed.notes, reach) : parsed.notes);
    if (measureLengths && measureLengths.length !== parsed.measureLengths.length) {
      throw new Error(
        `Hands have different measure counts (${measureLengths.length} and ${parsed.measureLengths.length})`,
      );
    }
    measureLengths = parsed.measureLengths;
  }
  if (!measureLengths) throw new Error('Score has no notes');
  for (const hand of hands) {
    resolveTies(
      staff[hand],
      notes.filter((n) => n.hand === hand),
    );
  }

  const measureStarts: number[] = [];
  let acc = 0;
  for (const len of measureLengths) {
    measureStarts.push(acc);
    acc += len;
  }
  notes.sort((a, b) => a.start - b.start || a.midi - b.midi);

  return {
    key: signs[0].key,
    time: signs[0].time,
    tempo: src.tempo ?? 80,
    pickup,
    measureCount: measureLengths.length,
    measureStarts,
    measureLengths,
    signs,
    totalBeats: acc,
    hands,
    clefs: signs[0].clefs,
    staff,
    notes,
    steps: buildSteps(notes),
    chords: parseChords(src.chords, measureStarts, measureLengths),
    players: parseChords(src.players, measureStarts, measureLengths),
    pedal: parsePedal(src.pedal, measureStarts, measureLengths),
    measureOffset: 0,
  };
}

/** A copy of the score containing only measures [from, to] (0 based, inclusive). */
export function sliceScore(score: Score, from: number, to: number): Score {
  const a = Math.max(0, from);
  const b = Math.min(score.measureCount - 1, to);
  if (a === 0 && b === score.measureCount - 1) return score;
  const t0 = score.measureStarts[a];
  const t1 = score.measureStarts[b] + score.measureLengths[b];
  const inRange = (m: number) => m >= a && m <= b;
  const staff: Record<Hand, StaffEvent[]> = { R: [], L: [] };
  const notes = score.notes
    .filter((n) => inRange(n.measure))
    .map((n) => ({ ...n, start: n.start - t0, measure: n.measure - a, tied: false }));
  for (const hand of score.hands) {
    for (const voice of [1, 2] as const) {
      const line = score.staff[hand]
        .filter((e) => e.voice === voice && inRange(e.measure))
        .map((e, i, arr) => ({
          ...e,
          start: e.start - t0,
          measure: e.measure - a,
          tieToNext: e.tieToNext && i < arr.length - 1,
        }));
      staff[hand] = staff[hand].concat(line);
    }
    resolveTies(
      staff[hand],
      notes.filter((n) => n.hand === hand),
    );
  }
  const signs = score.signs.slice(a, b + 1);
  return {
    ...score,
    key: signs[0].key,
    time: signs[0].time,
    clefs: signs[0].clefs,
    signs,
    pickup: a === 0 ? score.pickup : 0,
    measureCount: b - a + 1,
    measureStarts: score.measureStarts.slice(a, b + 1).map((s) => s - t0),
    measureLengths: score.measureLengths.slice(a, b + 1),
    totalBeats: t1 - t0,
    staff,
    notes,
    steps: buildSteps(notes),
    chords: score.chords.filter((c) => inRange(c.measure)).map((c) => ({ ...c, measure: c.measure - a, start: c.start - t0 })),
    players: score.players.filter((c) => inRange(c.measure)).map((c) => ({ ...c, measure: c.measure - a, start: c.start - t0 })),
    pedal: score.pedal.filter((p) => inRange(p.measure)).map((p) => ({ measure: p.measure - a, start: p.start - t0, end: p.end - t0 })),
    measureOffset: score.measureOffset + a,
  };
}

/** Keep only one hand. */
export function handOnly(score: Score, hand: Hand): Score {
  if (!score.hands.includes(hand)) return score;
  const notes = score.notes.filter((n) => n.hand === hand);
  return {
    ...score,
    hands: [hand],
    staff: { R: hand === 'R' ? score.staff.R : [], L: hand === 'L' ? score.staff.L : [] },
    notes,
    steps: buildSteps(notes),
  };
}

export interface MidiRange {
  low: number;
  high: number;
}

export function scoreRange(score: Score, hand?: Hand): MidiRange {
  const ns = hand ? score.notes.filter((n) => n.hand === hand) : score.notes;
  if (ns.length === 0) return { low: 60, high: 72 };
  let low = Infinity;
  let high = -Infinity;
  for (const n of ns) {
    if (n.midi < low) low = n.midi;
    if (n.midi > high) high = n.midi;
  }
  return { low, high };
}

/** Steps restricted to the given hands, and to certain of their notes where `only` names them. Re-indexed. */
export function stepsFor(score: Score, hands: Hand[], only: Set<string> | null = null): Step[] {
  if (hands.length === score.hands.length && !only) return score.steps;
  return buildSteps(score.notes.filter((n) => hands.includes(n.hand) && (!only || only.has(n.id))));
}

/** Transpose a score by a spelled interval and place it in a new key. */
export function transposeScore(score: Score, steps: number, semitones: number, newKey: string): Score {
  const move = (p: Pitch) => transposePitch(p, steps, semitones);
  const staff: Record<Hand, StaffEvent[]> = { R: [], L: [] };
  for (const hand of score.hands) {
    staff[hand] = score.staff[hand].map((e) => ({ ...e, pitches: e.pitches.map(move) }));
  }
  const notes = score.notes.map((n) => {
    const pitch = move(n.pitch);
    return { ...n, pitch, midi: pitchToMidi(pitch) };
  });
  // For music that stays in one key, which is all that is ever moved.
  const signs = score.signs.map((s) => ({ ...s, key: newKey }));
  return { ...score, key: newKey, signs, staff, notes, steps: buildSteps(notes) };
}

// ---------------------------------------------------------------------------
// Builders for generated material
// ---------------------------------------------------------------------------

export interface SeqNote {
  pitches: Pitch[];
  sym: DurSym;
  dots?: number;
  fingers?: number[];
  rest?: boolean;
}

/** Turn a list of notes into the text notation, inserting barlines. */
export function seqToText(seq: SeqNote[], time: TimeSig = [4, 4]): string {
  const mLen = measureBeats(time);
  const parts: string[] = [];
  let acc = 0;
  for (const n of seq) {
    let beats = DUR_BEATS[n.sym];
    if (n.dots === 1) beats *= 1.5;
    if (acc > 0 && acc + beats > mLen + EPS) {
      throw new Error('Generated sequence crosses a barline');
    }
    const body = n.rest ? 'r' : n.pitches.map(pitchName).join('+');
    const fing = n.fingers && !n.rest ? `:${n.fingers.join('')}` : '';
    parts.push(`${body}${n.sym}${'.'.repeat(n.dots ?? 0)}${fing}`);
    acc += beats;
    if (Math.abs(acc - mLen) < EPS) {
      parts.push('|');
      acc = 0;
    }
  }
  if (parts[parts.length - 1] === '|') parts.pop();
  return parts.join(' ');
}

/** Fill the rest of the last measure with rests so the text parses. */
export function padToBar(seq: SeqNote[], time: TimeSig = [4, 4]): SeqNote[] {
  const mLen = measureBeats(time);
  let acc = 0;
  for (const n of seq) {
    let beats = DUR_BEATS[n.sym];
    if (n.dots === 1) beats *= 1.5;
    acc = (acc + beats) % mLen;
    if (Math.abs(acc - mLen) < EPS) acc = 0;
  }
  const out = seq.slice();
  let remaining = acc < EPS ? 0 : mLen - acc;
  const order: DurSym[] = ['w', 'h', 'q', 'e', 's'];
  while (remaining > EPS) {
    const sym = order.find((s) => DUR_BEATS[s] <= remaining + EPS)!;
    out.push({ pitches: [], sym, rest: true });
    remaining -= DUR_BEATS[sym];
  }
  return out;
}
