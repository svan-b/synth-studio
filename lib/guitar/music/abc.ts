/**
 * Tunes written in ABC notation, read into the app's own notation.
 *
 * ABC is the plain text most traditional and public domain melodies are
 * passed around in. Reading it is how the songbook grows without anyone
 * retyping notes, and how a learner brings in a tune of their own. A tune
 * looks like this:
 *
 *   X:1
 *   T:Amazing Grace
 *   M:3/4
 *   L:1/8
 *   K:G
 *   D2 | "G"G4 (BG) | B4 A2 | "C"G4 E2 | "G"D4 |]
 *
 * The lines with a letter and a colon are the header: the title, the meter,
 * how long one written note is, and the key. The notes follow. C is middle
 * C and c the C above it, a number after a note makes it longer, a slash
 * makes it shorter, and a name in quotes is a chord to strum along.
 *
 * What comes out is a line that parseScore accepts. Three things are changed
 * on the way, and each is reported. The tune is moved by octaves so that it
 * sits in the first position. Measures that do not add up are made to. And
 * whatever one line of single notes cannot hold, such as a second voice,
 * grace notes or notes stacked into a chord, is left out.
 *
 * Text that people paste is often untidy, so nothing here throws. What cannot
 * be read is skipped, and the warnings say so in plain sentences.
 */

import { hasBookShape, hasShape } from './chords';
import { measureBeats, noteLetter, noteName, pulsesPerMeasure, type TimeSig } from './theory';

export interface AbcTune {
  title: string | null;
  /** From M:, and 4/4 when the tune does not say. */
  time: TimeSig;
  /** Quarter notes per minute from Q:, or null. */
  tempo: number | null;
  /** As written in K:, for example "G" or "Am". */
  key: string;
  /** Length of an opening short measure in beats, 0 for none. */
  pickup: number;
  /** The tune in the app's notation, ready for parseScore({ line, time, pickup }). */
  line: string;
  /**
   * A chord chart in the app's chart notation, made from the chord names
   * written over the notes when nearly every measure has one, else null. It
   * has one measure for each full measure of the line, so a pickup measure
   * has no place in it.
   */
  chords: string | null;
  /** Semitones the tune was moved, 0 for none. */
  transposed: number;
  /** Plain sentences about anything skipped or changed. */
  warnings: string[];
}

interface Options {
  transpose?: number | 'fit';
  repeats?: boolean;
}

/**
 * Lengths are counted in ticks, as whole numbers, so that measures add up
 * exactly. This many ticks make one beat: it divides by sixteen for the
 * shortest dotted notes, and by three, five and seven for tuplets.
 */
const TPB = 20160;
const SIXTEENTH = TPB / 4;

/** The first position runs from the open sixth string to the fourth fret of the first string. */
const LOWEST = 40;
const FIRST_POSITION_TOP = 68;
/** The fifth fret of the first string. Above it the hand has left the first position for good. */
const FIFTH_FRET = 69;
/** The fifteenth fret of the first string, the last one the app draws. */
const HIGHEST = 79;

/**
 * What a note off the guitar costs when an octave is chosen for the tune,
 * where a note that is only above the first position costs one.
 */
const OFF_THE_GUITAR = 4;

/** A section is never played more often than this, however many colons ask for it. */
const MOST_TIMES = 8;
/** Measures one bar rest may stand for. Longer waits are for players in a band, not a learner alone. */
const MOST_RESTS = 32;
/** A chart is made when at least this share of the measures have a chord written over them. */
const CHART_SHARE = 0.75;

const NOT_ABC = 'This does not look like ABC notation, so nothing was imported.';

// ------------------------------------------------------------------ lengths

interface Sym {
  text: string;
  ticks: number;
}

/** Every length the app can write as one symbol, longest first, and the triplet ones apart. */
const PLAIN: Sym[] = [];
const TRIPLET: Sym[] = [];
for (const [sym, beats] of [['w', 4], ['h', 2], ['q', 1], ['e', 0.5], ['s', 0.25]] as Array<[string, number]>) {
  PLAIN.push({ text: `${sym}..`, ticks: beats * 1.75 * TPB }, { text: `${sym}.`, ticks: beats * 1.5 * TPB }, { text: sym, ticks: beats * TPB });
  TRIPLET.push({ text: `${sym}t`, ticks: (beats * TPB * 2) / 3 });
}

function splitInto(ticks: number, table: Sym[], from: number): string[] | null {
  if (ticks === 0) return [];
  for (let i = from; i < table.length; i++) {
    if (table[i].ticks > ticks) continue;
    const rest = splitInto(ticks - table[i].ticks, table, i);
    if (rest) return [table[i].text, ...rest];
  }
  return null;
}

/**
 * A length as the app's duration symbols: one symbol where one will do,
 * otherwise several to be tied together, longest first. Null when the length
 * cannot be written at all, such as a thirty second note.
 */
function symbolsFor(ticks: number): string[] | null {
  for (const s of PLAIN) if (s.ticks === ticks) return [s.text];
  for (const s of TRIPLET) if (s.ticks === ticks) return [s.text];
  // The checks keep the search short: a length off these grids can never be reached.
  if (ticks > 0 && ticks % (SIXTEENTH / 4) === 0) {
    const plain = splitInto(ticks, PLAIN, 0);
    if (plain) return plain;
  }
  if (ticks > 0 && ticks % (TPB / 6) === 0) return splitInto(ticks, TRIPLET, 0);
  return null;
}

// ------------------------------------------------------------------- header

/** A line that is a field, such as "K:G". A note before a repeat sign, as in "c:|", is music. */
const FIELD = /^([A-Za-z+]):(?![|:\]])(.*)$/;

/** Where a comment starts on a line, leaving a percent sign inside quoted text alone. */
function uncomment(line: string): string {
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '"') quoted = !quoted;
    else if (line[i] === '%' && !quoted) return line.slice(0, i);
  }
  return line;
}

/**
 * Whether a line reads as words. Prose is full of letters that mean nothing
 * in ABC, and music has next to none of them.
 */
function proseLike(line: string): boolean {
  const bare = line.replace(/"[^"]*"/g, '').replace(/![^!\s]*!/g, '');
  const stray = (bare.match(/[I-KNQRU-Wh-tw]/g) ?? []).length;
  const notes = (bare.match(/[A-Ga-gxz]/g) ?? []).length;
  return stray >= 2 && stray * 2 > notes;
}

/** The meter of an M: field. "free" for a tune written without one, null when it cannot be read. */
function parseMeter(text: string): TimeSig | 'free' | null {
  const t = text.trim();
  if (t === '' || /^none$/i.test(t)) return 'free';
  if (t === 'C') return [4, 4];
  if (t === 'C|') return [2, 2];
  const m = /^\(?\s*(\d+(?:\s*\+\s*\d+)*)\s*\)?\s*\/\s*(\d+)$/.exec(t);
  if (!m) return null;
  const top = m[1].split('+').reduce((sum, part) => sum + parseInt(part, 10), 0);
  const bottom = parseInt(m[2], 10);
  if (top < 1 || top > 32 || [1, 2, 4, 8, 16].indexOf(bottom) < 0) return null;
  return [top, bottom];
}

/** The unit note length of an L: field as a fraction of a whole note. */
function parseUnit(text: string): [number, number] | null {
  const m = /^(\d+)\s*\/\s*(\d+)/.exec(text.trim());
  if (!m) return null;
  const top = parseInt(m[1], 10);
  const bottom = parseInt(m[2], 10);
  if (top < 1 || top > 16 || bottom < 1 || bottom > 128) return null;
  return [top, bottom];
}

/** ABC's rule for a tune with no L: field: sixteenths in a short meter such as 2/4, otherwise eighths. */
function defaultUnit(time: TimeSig | null): [number, number] {
  return time && time[0] / time[1] < 0.75 ? [1, 16] : [1, 8];
}

/**
 * Quarter notes per minute from a Q: field. "1/4=120" and "3/8=80" name the
 * note that is counted. A bare number is taken as quarter notes, which is how
 * the players people test their tunes with read it.
 */
function parseTempo(text: string, unit: [number, number]): number | null {
  const t = text.replace(/"[^"]*"/g, ' ').trim();
  const whole = (count: number, ofWhole: number): number | null => {
    const quarters = count * ofWhole * 4;
    return isFinite(quarters) && quarters >= 1 ? Math.round(quarters) : null;
  };
  let m = /^(\d+(?:\.\d+)?)$/.exec(t);
  if (m) return whole(parseFloat(m[1]), 1 / 4);
  m = /^((?:\d+\s*\/\s*\d+\s*)+)=\s*(\d+(?:\.\d+)?)$/.exec(t);
  if (m) {
    let beat = 0;
    const re = /(\d+)\s*\/\s*(\d+)/g;
    let part: RegExpExecArray | null;
    while ((part = re.exec(m[1])) !== null) beat += parseInt(part[1], 10) / parseInt(part[2], 10);
    return whole(parseFloat(m[2]), beat);
  }
  // The old form counts in written notes: "C3=40" is forty dotted notes a minute.
  m = /^[CL](\d*)\s*=\s*(\d+(?:\.\d+)?)$/.exec(t);
  if (m) return whole(parseFloat(m[2]), ((m[1] ? parseInt(m[1], 10) : 1) * unit[0]) / unit[1]);
  return null;
}

interface Key {
  label: string;
  /** Sharps and flats by letter: 1 for a sharp, -1 for a flat. */
  sig: Record<string, number>;
}

/** Where each letter's major key sits on the circle of fifths: the number of sharps it has. */
const FIFTHS: Record<string, number> = { F: -1, C: 0, G: 1, D: 2, A: 3, E: 4, B: 5 };
/** How many sharps a mode has fewer than the major key on the same note. */
const MODES: Record<string, number> = { maj: 0, ion: 0, lyd: 1, mix: -1, dor: -2, min: -3, aeo: -3, phr: -4, loc: -5 };
const SHARP_ORDER = 'FCGDAEB';
const FLAT_ORDER = 'BEADGCF';
const ACCIDENTAL: Record<string, number> = { '^': 1, '^^': 2, _: -1, __: -2, '=': 0 };
const EXPLICIT = /^(\^\^|\^|__|_|=)([A-Ga-g])$/;

/**
 * The key of a K: field. "same" when the field only speaks of clefs and the
 * like, and null when it cannot be read.
 */
function parseKey(text: string): Key | 'same' | null {
  // Clefs, octave marks and other settings share the field with the key and mean nothing for one guitar.
  const words = text
    .trim()
    .split(/\s+/)
    .filter((w) => w !== '' && !/^[A-Za-z]+=/.test(w) && !/^(treble|bass|alto|tenor|perc)[-+\d]*$/i.test(w) && !/^[-+]\d+$/.test(w));
  if (words.length === 0) return text.trim() === '' ? { label: 'C', sig: {} } : 'same';
  const explicit = words.filter((w) => EXPLICIT.test(w));
  const named = words.filter((w) => !EXPLICIT.test(w)).join(' ');
  const sig: Record<string, number> = {};
  let label = '';
  if (/^none$/i.test(named) || named === 'HP') label = named;
  else if (named === 'Hp') {
    // The Highland pipe scale: F and C sharp, with a G that stays natural.
    label = named;
    sig.F = 1;
    sig.C = 1;
  } else if (named !== '' && !/^exp$/i.test(named)) {
    // People do write "K:g" or "K:am". The first letter is the key note either way.
    const m = /^([A-G])(#|b)?(\s*)([A-Za-z]*)$/.exec(named.charAt(0).toUpperCase() + named.slice(1));
    if (!m) return null;
    const word = m[4].toLowerCase();
    let fewer = 0;
    if (word === 'm') fewer = -3;
    else if (word !== '' && word !== 'exp') {
      if (MODES[word.slice(0, 3)] === undefined) return null;
      fewer = MODES[word.slice(0, 3)];
    }
    label = `${m[1]}${m[2] ?? ''}${m[3] ? ' ' : ''}${m[4]}`;
    if (word !== 'exp') {
      const count = FIFTHS[m[1]] + (m[2] === '#' ? 7 : m[2] === 'b' ? -7 : 0) + fewer;
      for (let i = 0; i < Math.min(7, Math.abs(count)); i++) sig[(count > 0 ? SHARP_ORDER : FLAT_ORDER)[i]] = count > 0 ? 1 : -1;
    }
  }
  for (const w of explicit) {
    const m = EXPLICIT.exec(w) as RegExpExecArray;
    sig[m[2].toUpperCase()] = ACCIDENTAL[m[1]];
  }
  if (explicit.length > 0) label = `${label} ${explicit.join(' ')}`.trim();
  return { label, sig };
}

/**
 * Whether note names should be flats. That is so when the key signature has
 * flats, in the key the tune ends up in after it has been moved.
 */
function usesFlats(sig: Record<string, number>, semis: number): boolean {
  const letters = Object.keys(sig);
  const moved = ((semis % 12) + 12) % 12;
  if (moved === 0) return letters.some((l) => sig[l] < 0);
  // Each semitone up adds seven sharps, counted round the circle of fifths.
  let count = 0;
  for (const l of letters) count += Math.sign(sig[l]);
  return (((count + 7 * moved) % 12) + 12) % 12 > 6;
}

// ------------------------------------------------------------------- chords

const LETTER_SEMIS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Ways of writing the kinds of chord the app knows. */
const KINDS: Array<[RegExp, string]> = [
  [/^(|maj|major|M)$/, ''],
  [/^(m|min|mi|-)$/, 'm'],
  [/^7$/, '7'],
  [/^(m|min|mi|-)7$/, 'm7'],
  [/^(maj|M|ma)7$/, 'maj7'],
  [/^sus2$/, 'sus2'],
  [/^(sus|sus4)$/, 'sus4'],
  [/^add[92]$/, 'add9'],
  [/^5$/, '5'],
  [/^6$/, '6'],
  [/^(dim|o|°)$/, 'dim'],
];
/** Richer chords, and the chord the app knows that sits inside each. */
const NEAR_KINDS: Array<[RegExp, string]> = [
  [/^(m|min|mi|-)(7b5|7-5)$/, 'dim'],
  [/^(dim|o|°|ø)7?$/, 'dim'],
  [/^(m|min|mi|-)(9|11|13)$/, 'm7'],
  [/^(m|min|mi|-)(6|add9|maj7|M7)$/, 'm'],
  [/^(maj|M|ma)(9|11|13)$/, 'maj7'],
  [/^(7|9|11|13)(sus4|sus|b5|#5|b9|#9|#11|b13)*$/, '7'],
  [/^(aug|\+)7?$/, ''],
  [/^(69|6add9|2|4)$/, ''],
];
/** The plain chord to fall back on when the app has no shape for a kind on some root. */
const PLAINER: Record<string, string> = { m7: 'm', '7': '', maj7: '', '6': '', add9: '', sus2: '', sus4: '', '5': '' };

/** A root or bass note of a chord, moved with the tune. Moves by whole octaves leave the name as written. */
function movedLetter(letter: string, mark: string, semis: number, flats: boolean): string {
  if (semis % 12 === 0) return `${letter}${mark}`;
  return noteLetter(LETTER_SEMIS[letter] + (mark === '#' ? 1 : mark === 'b' ? -1 : 0) + semis, flats);
}

/**
 * A chord name from quoted text, in the app's spelling, or null when the
 * text is not a chord. `said` is set when the chord had to be made simpler,
 * as words for a warning.
 */
function chordName(text: string, semis: number, flats: boolean): { symbol: string; said: string | null } | null {
  const m = /^([A-G])([#b]?)([^/]*)(?:\/([A-G])([#b]?))?$/.exec(text.replace(/[()\s]/g, ''));
  if (!m) return null;
  let kind: string | null = null;
  let exact = true;
  for (const [re, name] of KINDS) if (kind === null && re.test(m[3])) kind = name;
  if (kind === null) {
    exact = false;
    for (const [re, name] of NEAR_KINDS) if (kind === null && re.test(m[3])) kind = name;
  }
  // Words in quotes that are not chords, such as "Fine" or "Chorus", end up here.
  if (kind === null) return null;
  const root = movedLetter(m[1], m[2], semis, flats);
  const bass = m[4] ? movedLetter(m[4], m[5], semis, flats) : null;
  const full = `${root}${kind}${bass ? `/${bass}` : ''}`;
  const tries = [full, `${root}${kind}`];
  if (PLAINER[kind] !== undefined) tries.push(`${root}${PLAINER[kind]}`);
  // A chord with a shape of its own comes before one that needs a barre worked out for it, even where it says a little less.
  const symbol = tries.find(hasBookShape) ?? tries.find(hasShape) ?? `${root}${kind}`;
  const written = `${root}${m[3]}${bass ? `/${bass}` : ''}`;
  return { symbol, said: exact && symbol === full ? null : `${written} as ${symbol}` };
}

// ------------------------------------------------------------- reading notes

/** A note or a rest. */
interface Ev {
  kind: 'ev';
  /** MIDI number, or null for a rest. */
  midi: number | null;
  ticks: number;
  /** Tied into the note after it. */
  tie: boolean;
  /** Named with flats, from the key it was written in. */
  flats: boolean;
  /** A chord name written over it. */
  chord: string | null;
  /** Written after the meter changed, where measures are not expected to fit. */
  loose: boolean;
  /** The first note of a part of the tune: what a repeat sign or a double bar leads to, each time it is played. */
  lead: boolean;
}

interface BarLine {
  kind: 'bar';
  /** A line was drawn here. An ending number can also stand alone, inside a measure. */
  line: boolean;
  /** For the end of a repeat, how many times the section is played in all. 0 otherwise. */
  times: number;
  /** A repeat starts here. */
  start: boolean;
  /** A double bar, which ends a part of the tune. */
  section: boolean;
  /** The times through on which what follows is played, for a first or second ending. */
  ending: number[] | null;
}

type Item = Ev | BarLine;

interface Reader {
  items: Item[];
  time: TimeSig;
  /** Ticks in a full measure. */
  full: number;
  unit: [number, number];
  sig: Record<string, number>;
  flats: boolean;
  semis: number;
  /** How far an accidental reaches: this note only, its octave, or the letter in every octave. */
  propagate: 'not' | 'octave' | 'pitch';
  /** Accidentals met so far in this bar. */
  barAcc: Record<string, number>;
  /** The note or rest before this point, for ties. */
  prev: Ev | null;
  /** How the note before was written, letter and octave. */
  prevName: string;
  /** The note or rest before this point in the same bar, for broken rhythm. */
  here: Ev | null;
  /** What a broken rhythm sign does to the next note, as a fraction. */
  broken: [number, number] | null;
  tuplet: { p: number; q: number; left: number; evs: Ev[] } | null;
  /** A chord name waiting for the note it is written over. */
  chord: string | null;
  /** Inside a second voice written into the bar with "&". */
  overlay: boolean;
  firstVoice: string | null;
  voice: string | null;
  loose: boolean;
  /** Letters the tune gives a meaning of its own with U:, and whether each one stands for an ornament. */
  marks: Record<string, boolean>;
  // What was met along the way, for the warnings.
  notes: number;
  stray: number;
  unknown: string[];
  graces: boolean;
  stacked: boolean;
  voices: boolean;
  tuplets: number;
  meterChange: string | null;
  tempoChange: boolean;
  keySeen: boolean;
  badKeys: string[];
  simpler: string[];
}

function keeping(r: Reader): boolean {
  return r.voice === null || r.voice === r.firstVoice;
}

function setKey(r: Reader, key: Key): void {
  r.sig = key.sig;
  r.flats = usesFlats(key.sig, r.semis);
}

function switchVoice(r: Reader, value: string): void {
  const id = value.trim().split(/\s+/)[0];
  if (!id) return;
  if (r.firstVoice === null) r.firstVoice = id;
  if (id !== r.firstVoice) r.voices = true;
  endTuplet(r);
  r.voice = id;
  // Each voice is written as a line of its own, so nothing carries over from the last one.
  r.barAcc = {};
  r.broken = null;
  r.here = null;
}

/** A field met among the notes, on a line of its own or in square brackets. */
function bodyField(r: Reader, letter: string, value: string): void {
  if (letter === 'K') {
    const key = parseKey(value);
    if (key === null) r.badKeys.push(value);
    else if (key !== 'same') {
      setKey(r, key);
      r.keySeen = true;
    }
  } else if (letter === 'M') {
    const m = parseMeter(value);
    if (m === null || m === 'free') return;
    // The app keeps one meter for a tune. Measures written in another are fitted to it later.
    r.loose = m[0] !== r.time[0] || m[1] !== r.time[1];
    if (r.loose && r.meterChange === null) r.meterChange = `${m[0]}/${m[1]}`;
  } else if (letter === 'L') {
    const unit = parseUnit(value);
    if (unit) r.unit = unit;
  } else if (letter === 'V') {
    switchVoice(r, value);
  } else if (letter === 'Q') {
    r.tempoChange = true;
  } else if (letter === 'U') {
    userMark(r.marks, value);
  }
}

function pushBar(r: Reader, bar: BarLine): void {
  endTuplet(r);
  r.items.push(bar);
  r.barAcc = {};
  r.overlay = false;
  r.broken = null;
  r.here = null;
}

/** Ends a tuplet, and writes one that the app has no symbols for as even notes. */
function endTuplet(r: Reader): void {
  const t = r.tuplet;
  r.tuplet = null;
  if (!t || t.evs.length === 0) return;
  if (t.p === 3 && t.q === 2) return;
  r.tuplets++;
  if (t.evs.every((e) => symbolsFor(e.ticks) !== null)) return;
  // Share the time the group takes among its notes, on the finest grid that has room for them all.
  let total = 0;
  for (const e of t.evs) total += e.ticks;
  for (const grid of [SIXTEENTH, TPB / 6]) {
    const slots = total / grid;
    if (total % grid !== 0 || slots < t.evs.length) continue;
    const each = Math.floor(slots / t.evs.length);
    const extra = slots - each * t.evs.length;
    t.evs.forEach((e, k) => {
      e.ticks = (each + (k < extra ? 1 : 0)) * grid;
    });
    return;
  }
}

function addEvent(r: Reader, midi: number | null, num: number, den: number): Ev | null {
  if (num <= 0 || den <= 0) return null;
  let ticks = (TPB * 4 * r.unit[0] * num) / (r.unit[1] * den);
  if (r.broken) ticks = (ticks * r.broken[0]) / r.broken[1];
  r.broken = null;
  if (r.tuplet) ticks = (ticks * r.tuplet.q) / r.tuplet.p;
  const ev: Ev = { kind: 'ev', midi, ticks: Math.max(1, Math.round(ticks)), tie: false, flats: r.flats, chord: r.chord, loose: r.loose, lead: false };
  r.chord = null;
  r.items.push(ev);
  r.prev = ev;
  r.here = ev;
  if (midi !== null) r.notes++;
  if (r.tuplet) {
    r.tuplet.evs.push(ev);
    r.tuplet.left--;
    if (r.tuplet.left <= 0) endTuplet(r);
  }
  return ev;
}

interface Pitch {
  /** An accidental written on the note, or null. */
  acc: number | null;
  letter: string;
  octave: number;
  end: number;
}

/** An accidental, a letter and its octave marks at `i`, or null when no note starts there. */
function readPitch(text: string, i: number): Pitch | null {
  let j = i;
  let acc: number | null = null;
  if (text[j] === '^' || text[j] === '_') {
    const mark = text[j];
    acc = mark === '^' ? 1 : -1;
    j++;
    if (text[j] === mark) {
      acc *= 2;
      j++;
    }
  } else if (text[j] === '=') {
    acc = 0;
    j++;
  }
  const ch = j < text.length ? text[j] : '';
  if (!/^[A-Ga-g]$/.test(ch)) return null;
  j++;
  // C is middle C, and a small letter is the octave above.
  let octave = ch >= 'a' ? 5 : 4;
  while (j < text.length && (text[j] === ',' || text[j] === "'")) {
    octave += text[j] === ',' ? -1 : 1;
    j++;
  }
  return { acc, letter: ch.toUpperCase(), octave, end: j };
}

/** A length after a note, as a fraction of the unit length: "2", "3/2", "/", "/4", "//". */
function readLength(text: string, i: number): { num: number; den: number; end: number } {
  let j = i;
  let num = 1;
  let den = 1;
  const top = /^\d+/.exec(text.slice(j, j + 4));
  if (top) {
    num = parseInt(top[0], 10);
    j += top[0].length;
  }
  let slashes = 0;
  while (text[j] === '/') {
    slashes++;
    j++;
  }
  if (slashes > 0) {
    const bottom = /^\d+/.exec(text.slice(j, j + 4));
    if (bottom) {
      den = (parseInt(bottom[0], 10) || 1) * Math.pow(2, slashes - 1);
      j += bottom[0].length;
    } else {
      den = Math.pow(2, slashes);
    }
  }
  return { num, den, end: j };
}

/** The sounding pitch of a written note, from its own accidental, one earlier in the bar, or the key. */
function pitchOf(r: Reader, p: Pitch): number {
  const slot = r.propagate === 'octave' ? `${p.letter}${p.octave}` : p.letter;
  let acc = r.sig[p.letter] ?? 0;
  if (p.acc !== null) {
    acc = p.acc;
    if (r.propagate !== 'not') r.barAcc[slot] = acc;
  } else if (r.barAcc[slot] !== undefined) {
    acc = r.barAcc[slot];
  }
  return (p.octave + 1) * 12 + LETTER_SEMIS[p.letter] + acc;
}

/** The numbers after a bracket or bar line that mark an ending: "1", "1,3", "1-3". */
function readEnding(text: string, i: number): { passes: number[]; end: number } | null {
  const j = text[i] === '[' ? i + 1 : i;
  const m = /^\d+(?:[,-]\d+)*/.exec(text.slice(j, j + 16));
  if (!m) return null;
  const passes: number[] = [];
  for (const part of m[0].split(',')) {
    const ends = part.split('-').map((d) => parseInt(d, 10));
    for (let p = ends[0]; p <= ends[ends.length - 1] && p <= MOST_TIMES; p++) if (p >= 1 && passes.indexOf(p) < 0) passes.push(p);
  }
  if (passes.length === 0) return null;
  return { passes, end: j + m[0].length };
}

/** A bar line of any kind at `i`, with its repeat signs and an ending number written against it. */
function readBar(text: string, i: number): { bar: BarLine | null; end: number } {
  let j = i;
  let before = 0;
  while (text[j] === ':') {
    before++;
    j++;
  }
  let lines = 0;
  let thick = false;
  for (;;) {
    if (text[j] === '|') {
      lines++;
      j++;
    } else if (text[j] === ']' && lines > 0) {
      thick = true;
      j++;
    } else if (text[j] === '[' && text[j + 1] === '|') {
      thick = true;
      j++;
    } else break;
  }
  if (lines === 0) {
    // Colons alone: "::" ends one repeat and starts the next. A single colon means nothing here.
    if (before < 2) return { bar: null, end: i + 1 };
    return { bar: { kind: 'bar', line: true, times: 2, start: true, section: false, ending: null }, end: j };
  }
  let after = 0;
  while (text[j] === ':') {
    after++;
    j++;
  }
  const numbered = /^\[?\d/.test(text.slice(j, j + 2)) ? readEnding(text, j) : null;
  if (numbered) j = numbered.end;
  // Extra colons ask for the section more often: "::|" is three times through.
  const times = before > 0 ? Math.min(before + 1, MOST_TIMES) : 0;
  return { bar: { kind: 'bar', line: true, times, start: after > 0, section: thick || lines > 1, ending: numbered ? numbered.passes : null }, end: j };
}

/** Decorations that add notes of their own, which is worth telling the learner about when they go. */
const ORNAMENT = /^(trill|roll|turn|turnx|invertedturn|invertedturnx|mordent|lowermordent|uppermordent|pralltriller|slide|arpeggio)$/;

/** A U: field gives a letter a meaning of the writer's own, as in "R = !roll!". From then on the letter is a decoration. */
function userMark(marks: Record<string, boolean>, value: string): void {
  const m = /^([H-Wh-w~])\s*=\s*[!+]?([^!+]*)[!+]?$/.exec(value.trim());
  if (m) marks[m[1]] = ORNAMENT.test(m[2].trim());
}

/** Reads one line of music. */
function readMusic(text: string, r: Reader): void {
  const n = text.length;
  let i = 0;
  while (i < n) {
    if (!keeping(r)) {
      // Another voice is sounding. Skip to where the voice changes again on this line.
      const v = text.indexOf('[V:', i);
      if (v < 0) return;
      i = v;
    }
    const c = text[i];
    const next = i + 1 < n ? text[i + 1] : '';

    if (c === ' ' || c === '\t') {
      i++;
      continue;
    }

    if (c === '"') {
      const close = text.indexOf('"', i + 1);
      const inner = text.slice(i + 1, close < 0 ? n : close).trim();
      i = close < 0 ? n : close + 1;
      // Text placed with one of these marks is a note to the reader, not a chord.
      if (inner === '' || /^[\^_<>@]/.test(inner)) continue;
      const name = chordName(inner, r.semis, r.flats);
      if (!name) continue;
      r.chord = name.symbol;
      if (name.said && r.simpler.indexOf(name.said) < 0) r.simpler.push(name.said);
      continue;
    }

    if (c === '!' || c === '+') {
      // A decoration is a short word between two marks. A mark on its own is an old way to end a line.
      const close = text.indexOf(c, i + 1);
      const inner = close < 0 ? '' : text.slice(i + 1, close);
      if (inner !== '' && inner.length <= 24 && (c === '!' ? /^[^\s|[\]"]+$/ : /^[A-Za-z0-9.<>()]+$/).test(inner)) {
        if (ORNAMENT.test(inner)) r.graces = true;
        i = close + 1;
      } else i++;
      continue;
    }

    if (c === '{') {
      const close = text.indexOf('}', i + 1);
      r.graces = true;
      i = close < 0 ? n : close + 1;
      continue;
    }

    if (c === '[' && /[A-Za-z]/.test(next) && text[i + 2] === ':') {
      const close = text.indexOf(']', i);
      bodyField(r, next, text.slice(i + 3, close < 0 ? n : close).trim());
      i = close < 0 ? n : close + 1;
      continue;
    }

    if (c === '[' && /[0-9]/.test(next)) {
      const numbered = readEnding(text, i);
      if (numbered) {
        r.items.push({ kind: 'bar', line: false, times: 0, start: false, section: false, ending: numbered.passes });
        i = numbered.end;
      } else i += 2;
      continue;
    }

    if (c === '|' || c === ':' || (c === '[' && next === '|')) {
      const read = readBar(text, i);
      if (read.bar) pushBar(r, read.bar);
      i = read.end;
      continue;
    }

    if (c === '[') {
      // Notes stacked to sound together. One string of single notes can carry only the top one.
      const close = text.indexOf(']', i + 1);
      if (close < 0) {
        i++;
        continue;
      }
      const inner = text.slice(i + 1, close);
      const outer = readLength(text, close + 1);
      i = outer.end;
      if (r.overlay) continue;
      let top: number | null = null;
      let first: { num: number; den: number } | null = null;
      let different = false;
      let j = 0;
      while (j < inner.length) {
        const p = readPitch(inner, j);
        if (!p) {
          j++;
          continue;
        }
        const len = readLength(inner, p.end);
        j = len.end;
        const midi = pitchOf(r, p);
        if (top !== null && midi !== top) different = true;
        if (top === null || midi > top) top = midi;
        // The notes of a chord share one length, which is that of the first.
        if (!first) first = { num: len.num, den: len.den };
      }
      if (top === null || !first) continue;
      if (different) r.stacked = true;
      const ev = addEvent(r, top, first.num * outer.num, first.den * outer.den);
      if (ev) {
        r.prevName = '';
        if (inner.indexOf('-') >= 0) ev.tie = true;
      }
      continue;
    }

    if (c === 'z' || c === 'x') {
      const len = readLength(text, i + 1);
      i = len.end;
      if (!r.overlay) addEvent(r, null, len.num, len.den);
      continue;
    }

    if (c === 'Z' || c === 'X') {
      // A rest of whole measures, however long a measure is.
      const digits = /^\d+/.exec(text.slice(i + 1, i + 4));
      const count = Math.max(1, Math.min(MOST_RESTS, digits ? parseInt(digits[0], 10) : 1));
      i += 1 + (digits ? digits[0].length : 0);
      if (r.overlay) continue;
      for (let k = 0; k < count; k++) {
        if (k > 0) pushBar(r, { kind: 'bar', line: true, times: 0, start: false, section: false, ending: null });
        const ev: Ev = { kind: 'ev', midi: null, ticks: r.full, tie: false, flats: r.flats, chord: r.chord, loose: r.loose, lead: false };
        r.chord = null;
        r.items.push(ev);
        r.prev = ev;
        r.here = ev;
      }
      continue;
    }

    if (/[\^_=A-Ga-g]/.test(c)) {
      const p = readPitch(text, i);
      if (!p) {
        i++;
        continue;
      }
      const len = readLength(text, p.end);
      i = len.end;
      if (r.overlay) continue;
      let midi = pitchOf(r, p);
      const name = `${p.letter}${p.octave}`;
      // A note tied over a bar line keeps its accidental, though the bar line would end it.
      if (p.acc === null && r.prev && r.prev.midi !== null && r.prev.tie && r.prevName === name) midi = r.prev.midi;
      if (addEvent(r, midi, len.num, len.den)) r.prevName = name;
      continue;
    }

    if (c === '-') {
      if (r.prev && r.prev.midi !== null) r.prev.tie = true;
      i++;
      continue;
    }

    if (c === '>' || c === '<') {
      // Broken rhythm: the note on the open side takes time from the other, half of it for each sign.
      let signs = 0;
      while (i < n && text[i] === c) {
        signs++;
        i++;
      }
      const half = Math.pow(2, Math.min(signs, 3));
      const long: [number, number] = [2 * half - 1, half];
      const short: [number, number] = [1, half];
      if (r.here) {
        const before = c === '>' ? long : short;
        r.here.ticks = Math.max(1, Math.round((r.here.ticks * before[0]) / before[1]));
        r.broken = c === '>' ? short : long;
      }
      continue;
    }

    if (c === '(') {
      const m = /^\((\d)(?::(\d?))?(?::(\d?))?/.exec(text.slice(i, i + 6));
      if (!m || parseInt(m[1], 10) < 2) {
        // A slur, which changes nothing a beginner plays.
        i++;
        continue;
      }
      endTuplet(r);
      const p = parseInt(m[1], 10);
      // Unless it says otherwise, a group of p notes takes the time of two, or of three where the beat divides in three.
      const compound = r.time[1] === 8 && r.time[0] % 3 === 0;
      const usual = p === 3 || p === 6 ? 2 : p === 2 || p === 4 || p === 8 ? 3 : compound ? 3 : 2;
      r.tuplet = { p, q: m[2] ? parseInt(m[2], 10) || usual : usual, left: m[3] ? parseInt(m[3], 10) || p : p, evs: [] };
      i += m[0].length;
      continue;
    }

    if (c === '&') {
      r.overlay = true;
      r.voices = true;
      i++;
      continue;
    }

    if (c === '.' && next === '|') {
      // A dotted bar line is drawn inside a long measure to help the eye. It does not end the measure.
      i += 2;
      continue;
    }

    if (c === 'y') {
      i++;
      while (i < n && /[0-9]/.test(text[i])) i++;
      continue;
    }

    // What is left is decoration, spacing, or something that is not ABC.
    if (r.marks[c] !== undefined) {
      if (r.marks[c]) r.graces = true;
    } else if (c === '~' || c === 'T' || c === 'M' || c === 'P') r.graces = true;
    else if (/[I-KNQRU-Wh-tw]/.test(c)) r.stray++;
    else if (!/[.HLOSuv)\]}`*;$\\0-9/,']/.test(c)) {
      r.stray++;
      if (r.unknown.indexOf(c) < 0) r.unknown.push(c);
    }
    i++;
  }
}

// ------------------------------------------------------------------ repeats

/**
 * Plays out the repeats, or with `repeats` false goes through each section
 * once and takes its last ending, as a player does the last time through.
 * What comes back is the tune cut at its bar lines.
 */
function unroll(items: Item[], repeats: boolean): Ev[][] {
  type Run = Array<Ev | null>;
  const out: Run = [];
  let body: Run = [];
  let endings: Array<{ passes: number[]; run: Run }> = [];
  let ending: { passes: number[]; run: Run } | null = null;
  let times = 1;
  // An ending has been closed by a repeat sign, and the next ending may follow.
  let awaiting = false;
  // The part being read was opened by a repeat sign of its own.
  let opened = false;

  const copy = (run: Run, part: boolean): void => {
    let first = part;
    for (const x of run) {
      out.push(x ? { ...x, lead: first } : null);
      if (x) first = false;
    }
  };
  const emit = (last: { passes: number[]; run: Run } | null): void => {
    const all = last ? endings.concat([last]) : endings;
    if (all.length === 0) {
      for (let t = 0; t < (repeats ? Math.min(times, MOST_TIMES) : 1); t++) copy(body, true);
    } else if (!repeats) {
      copy(body, true);
      copy(all[all.length - 1].run, false);
    } else {
      let most = times;
      for (const e of all) for (const p of e.passes) most = Math.max(most, p);
      for (let p = 1; p <= Math.min(most, MOST_TIMES); p++) {
        copy(body, true);
        const mine = all.filter((e) => e.passes.indexOf(p) >= 0)[0];
        if (mine) copy(mine.run, false);
      }
    }
    body = [];
    endings = [];
    times = 1;
    awaiting = false;
    opened = false;
  };

  for (const it of items) {
    if (it.kind === 'ev') {
      if (awaiting) {
        emit(null);
        ending = null;
      }
      (ending ? ending.run : body).push(it);
      continue;
    }
    if (it.times > 0) {
      if (ending) {
        ending.run.push(null);
        endings.push(ending);
        ending = null;
        times = Math.max(times, it.times);
        awaiting = true;
      } else if (!awaiting) {
        body.push(null);
        times = it.times;
        emit(null);
      }
    } else if (it.line && !awaiting) {
      (ending ? ending.run : body).push(null);
    }
    // A new part begins at a repeat sign, and a later repeat goes back only this far. A double bar does the
    // same where no repeat sign opened the part, or once the endings have begun. Inside an open repeat it is
    // only a bar line, and the repeat still goes back to its sign.
    if ((it.start || (it.section && (!opened || endings.length > 0))) && !it.ending) {
      emit(ending);
      ending = null;
      opened = it.start;
    }
    if (it.ending) {
      if (ending) endings.push(ending);
      ending = { passes: it.ending, run: [] };
      awaiting = false;
    }
  }
  emit(ending);

  const segments: Ev[][] = [];
  let open: Ev[] = [];
  for (const x of out) {
    if (x) open.push(x);
    else if (open.length > 0) {
      segments.push(open);
      open = [];
    }
  }
  if (open.length > 0) segments.push(open);
  return segments;
}

// ----------------------------------------------------------------- measures

function lengthOf(evs: Ev[]): number {
  let total = 0;
  for (const e of evs) total += e.ticks;
  return total;
}

function restOf(ticks: number, like: Ev): Ev {
  return { kind: 'ev', midi: null, ticks, tie: false, flats: like.flats, chord: null, loose: like.loose, lead: false };
}

/** Cuts a run of notes every `full` ticks. A note that runs over a cut is written on both sides, tied. */
function chop(seg: Ev[], full: number): Ev[][] {
  const out: Ev[][] = [[]];
  let room = full;
  for (const ev of seg) {
    let left = ev.ticks;
    let first = true;
    while (left > 0) {
      if (room === 0) {
        out.push([]);
        room = full;
      }
      const take = Math.min(left, room);
      left -= take;
      room -= take;
      out[out.length - 1].push({ ...ev, ticks: take, tie: left > 0 ? ev.midi !== null : ev.tie, chord: first ? ev.chord : null, lead: first && ev.lead });
      first = false;
    }
  }
  return out;
}

/**
 * A measure with lengths the app cannot write, moved onto a grid of sixteenth
 * notes. Notes that land on the same sixteenth as the one before are left out.
 */
function snap(measure: Ev[], total: number): Ev[] {
  const slots = Math.max(1, Math.round(total / SIXTEENTH));
  const kept: Array<{ ev: Ev; at: number }> = [];
  let t = 0;
  for (const ev of measure) {
    // Halves round down, so a dotted pair that is too quick to write comes out as two even notes.
    const at = Math.max(0, Math.ceil(t / SIXTEENTH - 0.5));
    t += ev.ticks;
    if (at >= slots) continue;
    const before = kept[kept.length - 1];
    if (before && before.at === at) {
      // Of a rest and a note on the same sixteenth, the note is the one to keep.
      if (before.ev.midi === null && ev.midi !== null) before.ev = ev;
      continue;
    }
    kept.push({ ev, at });
  }
  return kept.map((k, i) => ({ ...k.ev, ticks: ((i + 1 < kept.length ? kept[i + 1].at : slots) - k.at) * SIXTEENTH }));
}

/** Whether a short measure is the pickup into a part: it opens the part, and is no longer than half a measure. */
function isPickup(seg: Ev[], full: number): boolean {
  return seg[0].lead && !seg[0].loose && lengthOf(seg) * 2 <= full;
}

interface Laid {
  measures: Ev[][];
  /** Ticks in the pickup measure, 0 for none. */
  pickup: number;
  // Measures that had to be changed, numbered from 1, by what was done to them.
  filled: number[];
  shortened: number[];
  cut: number[];
  split: number[];
  splitAndFilled: number[];
  rounded: number[];
}

/**
 * Makes measures that add up. A short measure at the start is the pickup,
 * short stretches either side of a bar line that make one measure between
 * them are joined, and anything else is filled with a rest, split or cut.
 * Pickup notes into a part are kept leading into its first full measure.
 */
function layOut(segments: Ev[][], full: number): Laid {
  const laid: Laid = { measures: [], pickup: 0, filled: [], shortened: [], cut: [], split: [], splitAndFilled: [], rounded: [] };

  // A part that ends short and the pickup into the next part are two halves of one measure.
  const joined: Ev[][] = [];
  // Which of those had their end shortened for a pickup.
  const trimmed: boolean[] = [];
  segments.forEach((seg, i) => {
    const before = joined[joined.length - 1];
    const a = before ? lengthOf(before) : 0;
    const b = lengthOf(seg);
    if (before && a < full && a + b <= full) {
      for (const e of seg) before.push(e);
      return;
    }
    // The last measure of a part is often written out in full although the part after it opens on pickup notes.
    // A player holds the last note only until the pickup comes in, so that note gives up the time.
    const end = before ? before[before.length - 1] : null;
    const tuneOpening = joined.length === 1 && a < full;
    if (end && isPickup(seg, full) && i < segments.length - 1 && !tuneOpening && a <= full && !end.loose) {
      const left = end.ticks - (a + b - full);
      // A rest of just the pickup's length is where the pickup belongs, and goes altogether. A note is never lost.
      if (left > 0 ? symbolsFor(left) !== null : left === 0 && end.midi === null) {
        if (left > 0) end.ticks = left;
        else {
          before.pop();
          if (end.chord && !seg[0].chord) seg[0].chord = end.chord;
        }
        for (const e of seg) before.push(e);
        trimmed[joined.length - 1] = true;
        return;
      }
    }
    joined.push(seg.slice());
  });

  joined.forEach((seg, i) => {
    const len = lengthOf(seg);
    const last = i === joined.length - 1;
    // After a change of meter one warning covers every measure, so these stay quiet.
    const quiet = seg.some((e) => e.loose);
    const at = laid.measures.length + 1;
    if (len === full) {
      laid.measures.push(seg);
      if (trimmed[i]) laid.shortened.push(at);
    } else if (len < full && i === 0 && !last) {
      laid.pickup = len;
      laid.measures.push(seg);
    } else if (len < full) {
      // A short last measure is the other half of the pickup, and needs no remark.
      // Pickup notes that found no room before them still lead into the next measure, so their rest comes first.
      if (!last && isPickup(seg, full)) laid.measures.push([restOf(full - len, seg[0])].concat(seg));
      else laid.measures.push(seg.concat([restOf(full - len, seg[seg.length - 1])]));
      if (!last && !quiet) laid.filled.push(at);
    } else {
      const pieces = chop(seg, full);
      const tail = pieces[pieces.length - 1];
      const over = lengthOf(tail);
      if (over === full) {
        if (!quiet) laid.split.push(at);
      } else if (over * 2 < full) {
        // A little too much is a slip of the pen: leave it out, so the beat is not lost for a whole measure.
        pieces.pop();
        const end = pieces[pieces.length - 1];
        const edge = end[end.length - 1];
        if (edge.tie && edge.midi === tail[0].midi) edge.tie = false;
        if (!quiet) laid.cut.push(at);
      } else {
        tail.push(restOf(full - over, tail[tail.length - 1]));
        if (!quiet) laid.splitAndFilled.push(at);
      }
      for (const piece of pieces) laid.measures.push(piece);
    }
  });

  laid.measures = laid.measures.map((measure, i) => {
    if (measure.every((e) => symbolsFor(e.ticks) !== null)) return measure;
    laid.rounded.push(i + 1);
    const even = snap(measure, lengthOf(measure));
    if (i === 0 && laid.pickup > 0) laid.pickup = lengthOf(even);
    return even;
  });
  // Rounding can stretch a pickup into a whole measure, which is then no pickup at all.
  if (laid.pickup >= full) laid.pickup = 0;
  return laid;
}

// -------------------------------------------------------------------- chart

/**
 * The chord names over the notes as a chart: one chord for a measure, or one
 * entry for each counted beat. Also how many measures had a chord written in
 * them, which decides whether the chart is worth having.
 */
function chartOf(measures: Ev[][], pickup: number, time: TimeSig, full: number): { chart: string; used: string[]; found: number; bars: number } {
  const pulses = pulsesPerMeasure(time);
  const pulse = full / pulses;
  const from = pickup > 0 ? 1 : 0;
  const used: string[] = [];
  // A chart cannot start on nothing, so measures before the first chord are given that chord.
  let sounding: string | null = null;
  for (const measure of measures) for (const ev of measure) if (sounding === null && ev.chord) sounding = ev.chord;
  if (from === 1) for (const ev of measures[0]) if (ev.chord) sounding = ev.chord;
  const out: string[] = [];
  let found = 0;
  for (let m = from; m < measures.length && sounding !== null; m++) {
    const slots: Array<string | null> = [];
    for (let k = 0; k < pulses; k++) slots.push(null);
    let t = 0;
    let any = false;
    for (const ev of measures[m]) {
      if (ev.chord) {
        any = true;
        // A chord that comes in between beats is heard as belonging to the nearest one.
        slots[Math.min(pulses - 1, Math.round(t / pulse))] = ev.chord;
      }
      t += ev.ticks;
    }
    if (any) found++;
    let now: string = slots[0] ?? sounding;
    const cells = [now];
    for (let k = 1; k < pulses; k++) {
      const s = slots[k];
      if (s !== null && s !== now) {
        now = s;
        cells.push(s);
      } else cells.push('.');
    }
    for (const c of cells) if (c !== '.' && used.indexOf(c) < 0) used.push(c);
    out.push(cells.slice(1).every((c) => c === '.') ? cells[0] : cells.join(' '));
    sounding = now;
  }
  return { chart: out.join(' | '), used, found, bars: measures.length - from };
}

// ----------------------------------------------------------------- the tune

function nothing(warnings: string[], known: Partial<AbcTune> = {}): AbcTune {
  return { title: null, time: [4, 4], tempo: null, key: 'C', pickup: 0, line: '', chords: null, transposed: 0, ...known, warnings };
}

/** "3", "3 and 7", "3, 7 and 9", and no more than a handful before it says how many are left. */
function listed(items: Array<number | string>): string {
  const shown = items.length > 8 ? items.slice(0, 7).map(String).concat([`${items.length - 7} more`]) : items.map(String);
  if (shown.length === 1) return shown[0];
  return `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`;
}

function measuresSaid(numbers: number[], one: string, many: string): string {
  return numbers.length === 1 ? `Measure ${numbers[0]} ${one}` : `Measures ${listed(numbers)} ${many}`;
}

function countSaid(count: number, one: string, many: string): string {
  return count === 1 ? `1 note ${one}` : `${count} notes ${many}`;
}

function convert(abc: string, opts: Options, joinBlank: boolean): AbcTune {
  const warnings: string[] = [];
  const all = abc.replace(/\r\n?/g, '\n').split('\n');
  const startsTune = (l: string): boolean => /^\s*X:/.test(l);

  // The tune starts at its X: line. Without one it starts at the first field, or failing that at the first line with anything on it.
  let start = -1;
  for (let i = 0; i < all.length && start < 0; i++) if (startsTune(all[i])) start = i;
  for (let i = 0; i < all.length && start < 0; i++) if (FIELD.test(all[i].trim())) start = i;
  for (let i = 0; i < all.length && start < 0; i++) if (all[i].trim() !== '') start = i;
  if (start < 0) return nothing([NOT_ABC]);
  let end = all.length;
  for (let i = start + 1; i < all.length && end === all.length; i++) if (startsTune(all[i]) || (!joinBlank && all[i].trim() === '')) end = i;
  const after = all.slice(end).filter((l) => l.trim() !== '');
  if (after.some(startsTune)) warnings.push('Only the first tune in the text was read.');
  else if (after.length > 0) warnings.push('The tune was read as far as its first empty line. The text after it was left out.');

  // Octaves are chosen afterwards, so only the part of a move that is less than an octave matters here.
  const asked = typeof opts.transpose === 'number' && isFinite(opts.transpose) ? Math.round(opts.transpose) : 0;
  const semis = (((asked % 12) + 12) % 12 > 6 ? -12 : 0) + (((asked % 12) + 12) % 12);
  let title: string | null = null;
  let time: TimeSig | null = null;
  let meterNote: string | null = 'The tune has no meter (M:) line, so it was read in 4/4.';
  let unit: [number, number] | null = null;
  let tempoText: string | null = null;
  let keyLabel = 'C';
  let headKey: Key | null = null;
  let badKey: string | null = null;
  let headVoice: string | null = null;
  let propagate: Reader['propagate'] = 'pitch';
  const marks: Record<string, boolean> = {};
  let fields = 0;
  let r: Reader | null = null;

  /** The header is over: settle what it left open and start reading notes. */
  const begin = (): Reader => {
    const t: TimeSig = time ?? [4, 4];
    const reader: Reader = {
      items: [],
      time: t,
      full: Math.round(measureBeats(t) * TPB),
      unit: unit ?? defaultUnit(time),
      sig: {},
      flats: false,
      semis,
      propagate,
      barAcc: {},
      prev: null,
      prevName: '',
      here: null,
      broken: null,
      tuplet: null,
      chord: null,
      overlay: false,
      firstVoice: headVoice,
      voice: null,
      loose: false,
      marks,
      notes: 0,
      stray: 0,
      unknown: [],
      graces: false,
      stacked: false,
      voices: false,
      tuplets: 0,
      meterChange: null,
      tempoChange: false,
      keySeen: headKey !== null,
      badKeys: [],
      simpler: [],
    };
    if (headKey) setKey(reader, headKey);
    return reader;
  };

  const lines = all.slice(start, end);
  // The header ends at the K: line. Older tunes run a history or a note over several lines before it.
  const keyed = lines.some((l) => /^K:/.test(l.trim()));
  for (const raw of lines) {
    const reach = /^\s*%%\s*propagate-accidentals\s+(not|octave|pitch)\b/.exec(raw);
    if (reach) {
      propagate = reach[1] as Reader['propagate'];
      if (r) r.propagate = propagate;
      continue;
    }
    let line = uncomment(raw).trim();
    // A backslash joins a line to the next. Line ends mean nothing to the notes, so it can simply go.
    if (line.charAt(line.length - 1) === '\\') line = line.slice(0, -1).trim();
    if (line === '') continue;
    const f = FIELD.exec(line);
    if (f) fields++;
    if (!r) {
      if (f) {
        const value = f[2].trim();
        if (f[1] === 'T' && title === null && value !== '') title = value;
        else if (f[1] === 'M') {
          const m = parseMeter(value);
          time = m === null || m === 'free' ? null : m;
          meterNote = m === null ? `The meter "${value}" was not understood, so the tune was read in 4/4.` : m === 'free' ? 'The tune is written without a meter, so it was read in 4/4.' : null;
        } else if (f[1] === 'L') unit = parseUnit(value) ?? unit;
        else if (f[1] === 'Q') tempoText = value;
        else if (f[1] === 'V' && headVoice === null) headVoice = value.split(/\s+/)[0] || null;
        else if (f[1] === 'U') userMark(marks, value);
        else if (f[1] === 'K') {
          // The key is the last line of the header.
          const key = parseKey(value);
          if (key === null) badKey = value;
          else if (key !== 'same') {
            headKey = key;
            keyLabel = key.label;
          }
          r = begin();
        }
        continue;
      }
      if (keyed && proseLike(line)) continue;
      r = begin();
    }
    if (f) {
      if (f[1] === 'T' && title === null && f[2].trim() !== '') title = f[2].trim();
      if (f[1] === 'Q' && tempoText === null) tempoText = f[2].trim();
      else bodyField(r, f[1], f[2].trim());
    } else readMusic(line, r);
  }

  if (!r) return nothing([fields > 0 ? 'The tune has no notes.' : NOT_ABC], { title });
  endTuplet(r);
  const tempo = tempoText === null ? null : parseTempo(tempoText, r.unit);
  const known: Partial<AbcTune> = { title, time: r.time, tempo, key: keyLabel };

  // Prose has many letters that mean nothing in ABC, and music has next to none.
  if (r.stray >= 3 && r.stray * 2 > r.notes) return nothing([NOT_ABC]);
  if (r.notes === 0) return nothing([fields > 0 ? 'The tune has no notes.' : NOT_ABC], fields > 0 ? known : {});

  if (badKey !== null) warnings.push(`The key "${badKey}" was not understood, so the tune was read in C.`);
  else if (!r.keySeen) warnings.push('The tune has no key (K:) line, so it was read in C.');
  for (const k of r.badKeys) warnings.push(`A change of key to "${k}" was not understood and was left out.`);
  if (meterNote !== null) warnings.push(meterNote);
  if (tempoText !== null && tempo === null && !/^\s*"[^"]*"\s*$/.test(tempoText)) warnings.push(`The tempo "${tempoText}" was not understood.`);
  if (r.tempoChange) warnings.push('A change of tempo inside the tune was left out.');
  if (r.meterChange !== null) warnings.push(`The meter changes to ${r.meterChange} part way through. The app keeps one meter for a tune, so those measures were fitted to ${r.time[0]}/${r.time[1]}.`);
  if (r.voices) warnings.push('The tune has more than one voice. Only the first was kept.');
  if (r.stacked) warnings.push('Notes written to sound together were reduced to the highest one.');
  if (r.graces) warnings.push('Grace notes and ornaments were left out.');
  if (r.tuplets > 0) warnings.push(r.tuplets === 1 ? 'A tuplet that is not a triplet was written as even notes.' : `${r.tuplets} tuplets that are not triplets were written as even notes.`);
  if (r.unknown.length > 0) warnings.push(`Some characters were not understood and were skipped: ${r.unknown.slice(0, 10).join(' ')}`);

  const meter = `${r.time[0]}/${r.time[1]}`;
  const laid = layOut(unroll(r.items, opts.repeats !== false), r.full);
  if (laid.rounded.length > 0) warnings.push(measuresSaid(laid.rounded, 'has notes too short for the app to write, so its rhythm was rounded to sixteenth notes.', 'have notes too short for the app to write, so their rhythm was rounded to sixteenth notes.'));
  if (laid.filled.length > 0) warnings.push(measuresSaid(laid.filled, `was too short for ${meter}, so a rest was added to fill it.`, `were too short for ${meter}, so rests were added to fill them.`));
  if (laid.shortened.length > 0) warnings.push(measuresSaid(laid.shortened, 'was written with no room for the pickup notes that come after it, so its last note or rest was shortened to make room.', 'were written with no room for the pickup notes that come after them, so their last notes or rests were shortened to make room.'));
  if (laid.cut.length > 0) warnings.push(measuresSaid(laid.cut, `was too long for ${meter}, so its last notes were cut.`, `were too long for ${meter}, so their last notes were cut.`));
  if (laid.split.length > 0) warnings.push(measuresSaid(laid.split, `held more than one measure of ${meter}, so bar lines were added.`, `each held more than one measure of ${meter}, so bar lines were added.`));
  if (laid.splitAndFilled.length > 0) warnings.push(measuresSaid(laid.splitAndFilled, `was too long for ${meter}, so it was split and a rest was added to fill what was left.`, `were too long for ${meter}, so they were split and rests were added to fill what was left.`));

  const flat: Ev[] = [];
  for (const measure of laid.measures) for (const ev of measure) flat.push(ev);
  const pitched = flat.filter((e) => e.midi !== null);
  if (pitched.length === 0) return nothing(['The tune has no notes.'], known);

  // Move by octaves to where the most notes fall in the first position, and of equal choices take the highest.
  // A note that falls off the guitar counts for more than one that is only up the first string, since it
  // would have to be moved an octave by itself, and that changes the tune.
  let octaves = 0;
  let least = Infinity;
  for (let k = -9; k <= 9; k++) {
    let cost = 0;
    for (const e of pitched) {
      const m = (e.midi as number) + semis + 12 * k;
      if (m < LOWEST || m > HIGHEST) cost += OFF_THE_GUITAR;
      else if (m > FIRST_POSITION_TOP) cost += 1;
    }
    if (cost <= least) {
      least = cost;
      octaves = k;
    }
  }
  const transposed = semis + 12 * octaves;
  let raised = 0;
  let lowered = 0;
  let aboveFifth = 0;
  // A note held over from a tie is not played again, so it is not counted again.
  const held = flat.map((e, i) => i > 0 && flat[i - 1].tie && e.midi !== null && flat[i - 1].midi === e.midi);
  flat.forEach((e, i) => {
    if (e.midi === null) return;
    let m = e.midi + transposed;
    if (m < LOWEST) {
      m += 12 * Math.ceil((LOWEST - m) / 12);
      if (!held[i]) raised++;
    } else if (m > HIGHEST) {
      m -= 12 * Math.ceil((m - HIGHEST) / 12);
      if (!held[i]) lowered++;
    }
    if (m > FIFTH_FRET && !held[i]) aboveFifth++;
    e.midi = m;
  });
  if (raised > 0) warnings.push(`${countSaid(raised, 'was', 'were')} too low for the guitar and ${raised === 1 ? 'was' : 'were'} moved up an octave.`);
  if (lowered > 0) warnings.push(`${countSaid(lowered, 'was', 'were')} too high for the guitar and ${lowered === 1 ? 'was' : 'were'} moved down an octave.`);
  if (aboveFifth > 0) warnings.push(`${countSaid(aboveFifth, 'sits', 'sit')} above the fifth fret of the first string.`);

  const bars: string[] = [];
  let at = 0;
  for (const measure of laid.measures) {
    const tokens: string[] = [];
    for (const ev of measure) {
      const follows = at + 1 < flat.length ? flat[at + 1] : null;
      at++;
      // Every length here can be written: a measure that had one that could not was rounded above.
      const syms = symbolsFor(ev.ticks) ?? ['q'];
      if (ev.midi === null) {
        for (const s of syms) tokens.push(`r${s}`);
        continue;
      }
      // Above the first position a note has to say where it is played: on the first string.
      const name = noteName(ev.midi, ev.flats);
      const where = ev.midi > FIRST_POSITION_TOP ? '@1' : '';
      // A tie is only written into the same note. Left hanging, it would swallow the next note of that pitch, however far off.
      const tiedOn = ev.tie && follows !== null && follows.midi === ev.midi;
      syms.forEach((s, k) => tokens.push(`${name}${s}${where}${k < syms.length - 1 || tiedOn ? '~' : ''}`));
    }
    bars.push(tokens.join(' '));
  }

  let chords: string | null = null;
  const chart = chartOf(laid.measures, laid.pickup, r.time, r.full);
  if (chart.found > 0) {
    const shapeless = chart.used.filter((c) => !hasShape(c));
    if (chart.bars === 0 || chart.found / chart.bars < CHART_SHARE) {
      warnings.push(`Chord names were found in only ${chart.found} of ${chart.bars} measures, so no chord chart was made.`);
    } else if (shapeless.length > 0) {
      warnings.push(`The app has no shape for ${shapeless.length === 1 ? 'the chord' : 'the chords'} ${listed(shapeless)}, so no chord chart was made.`);
    } else {
      chords = chart.chart;
      const said = r.simpler.filter((s) => chart.used.indexOf(s.slice(s.lastIndexOf(' as ') + 4)) >= 0);
      if (said.length > 0) warnings.push(`Some chords were written in a simpler form that the app has a shape for: ${listed(said)}.`);
    }
  }

  return { title, time: r.time, tempo, key: keyLabel, pickup: laid.pickup / TPB, line: bars.join(' | '), chords, transposed, warnings };
}

/**
 * Reads the first tune in a piece of ABC text.
 *
 * `transpose` is "fit" unless given: the tune is moved by whole octaves to
 * where most of it can be played in the first position. A number moves it
 * by that many semitones first. `repeats` set to false plays each repeated
 * section once, with its last ending.
 */
export function abcToTune(abc: string, opts: { transpose?: number | 'fit'; repeats?: boolean } = {}): AbcTune {
  try {
    const text = typeof abc === 'string' ? abc : '';
    const options = opts ?? {};
    const tune = convert(text, options, false);
    // Text copied from a web page often has an empty line after every line, which would end the tune at once.
    if (tune.line === '' && /\n[ \t\r]*\n/.test(text)) {
      const again = convert(text, options, true);
      if (again.line !== '') return again;
    }
    return tune;
  } catch {
    return nothing(['The tune could not be read.']);
  }
}
