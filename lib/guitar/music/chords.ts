/**
 * Chords: what a chord symbol means, and how each chord is held on the neck.
 *
 * A shape is written the way chord books write it, from the low E string to
 * the high one: "x32010" is C, with the low E string not played, the A string
 * at the third fret, and so on. Fingers use the same order: 1 is the index
 * finger and 4 the little finger, 0 an open string.
 */

import { OPEN_MIDI, STRINGS, parsePitchClass, pitchClass, type StringNo } from './theory';

export type Quality = '' | 'm' | '7' | 'm7' | 'maj7' | 'sus2' | 'sus4' | 'add9' | '5' | '6' | 'dim';

/** Intervals above the root, in semitones, for each kind of chord. */
const INTERVALS: Record<Quality, number[]> = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  '7': [0, 4, 7, 10],
  m7: [0, 3, 7, 10],
  maj7: [0, 4, 7, 11],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  add9: [0, 2, 4, 7],
  '5': [0, 7],
  '6': [0, 4, 7, 9],
  dim: [0, 3, 6],
};

/** What each kind of chord is called aloud. */
const QUALITY_WORDS: Record<Quality, string> = {
  '': 'major',
  m: 'minor',
  '7': 'seven',
  m7: 'minor seven',
  maj7: 'major seven',
  sus2: 'sus two',
  sus4: 'sus four',
  add9: 'add nine',
  '5': 'five',
  '6': 'six',
  dim: 'diminished',
};

export interface ChordSymbol {
  symbol: string;
  root: number;
  quality: Quality;
  /** The bass note of a slash chord such as G/B, or null. */
  bass: number | null;
}

const SYMBOL_RE = /^([A-G](?:#|b)?)(m7|maj7|m|7|sus2|sus4|add9|5|6|dim)?(?:\/([A-G](?:#|b)?))?$/;

export function parseChord(symbol: string): ChordSymbol {
  const m = SYMBOL_RE.exec(symbol.trim());
  if (!m) throw new Error(`Not a chord symbol: "${symbol}"`);
  return { symbol, root: parsePitchClass(m[1]), quality: (m[2] ?? '') as Quality, bass: m[3] ? parsePitchClass(m[3]) : null };
}

export function isChordSymbol(s: string): boolean {
  return SYMBOL_RE.test(s.trim());
}

/** The pitch classes a chord is made of. */
export function chordPitchClasses(symbol: string): number[] {
  const c = parseChord(symbol);
  const pcs = INTERVALS[c.quality].map((i) => pitchClass(c.root + i));
  if (c.bass !== null && !pcs.includes(c.bass)) pcs.push(c.bass);
  return pcs;
}

/** How to say a chord's name: "E minor", "A seven", "D". */
export function sayChord(symbol: string): string {
  const c = parseChord(symbol);
  const letter = (s: string) => s.replace('#', ' sharp').replace(/^([A-G])b$/, '$1 flat');
  const root = letter(symbol.match(/^[A-G](#|b)?/)![0]);
  const q = c.quality === '' ? '' : ` ${QUALITY_WORDS[c.quality]}`;
  const bass = c.bass !== null ? ` over ${letter(symbol.split('/')[1])}` : '';
  return `${root}${q}${bass}`;
}

/** Whether a chord sounds major, minor or neither, for ear training. */
export function chordColour(symbol: string): 'major' | 'minor' | 'other' {
  const q = parseChord(symbol).quality;
  if (q === '' || q === '7' || q === 'maj7' || q === '6' || q === 'add9') return 'major';
  if (q === 'm' || q === 'm7') return 'minor';
  return 'other';
}

// ------------------------------------------------------------------ shapes

export interface Barre {
  fret: number;
  /** Strings covered, from the lower string number to the higher one: 1 to 6 for a full barre. */
  from: StringNo;
  to: StringNo;
  finger: number;
}

export interface Shape {
  /** The chord symbol this shape plays. */
  chord: string;
  /** A name for this way of holding it, where there is more than one: "easy", "full". */
  variant?: string;
  /** Low E string first. null is a string that is not played. */
  frets: Array<number | null>;
  /** Fingers in the same order. 0 for an open string, null for one not played. */
  fingers: Array<number | null>;
  barre?: Barre;
  /** One line on how to hold it, for the chord's first lesson and the chord sheet. */
  tip?: string;
}

/** Parse "x32010" into frets, low E first. Two digit frets are written in brackets: "x(10)(12)". */
export function parseFrets(text: string): Array<number | null> {
  const out: Array<number | null> = [];
  const re = /x|\d|\((\d+)\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m[0] === 'x') out.push(null);
    else out.push(m[1] ? parseInt(m[1], 10) : parseInt(m[0], 10));
  }
  if (out.length !== 6) throw new Error(`A shape needs six strings: "${text}"`);
  return out;
}

function shape(chord: string, frets: string, fingers: string, extra: Partial<Shape> = {}): Shape {
  const f = parseFrets(frets);
  const g = parseFrets(fingers);
  return { chord, frets: f, fingers: g, ...extra };
}

/**
 * Every chord shape the course uses. The first shape listed for a chord is
 * the one taught. The others are named variants, such as an easier form.
 */
export const SHAPES: Shape[] = [
  shape('Em', '022000', '023000', { tip: 'Two fingers on the second fret, side by side. Every string rings.' }),
  shape('E', '022100', '023100', { tip: 'E minor with the first finger added on the G string, first fret.' }),
  shape('E7', '020100', '020100', { tip: 'Like E, with the third finger lifted off the D string.' }),
  shape('Am', 'x02210', 'x02310', { tip: 'The same shape as E, moved over one string. Leave the low E string out.' }),
  shape('A', 'x02220', 'x01230', { tip: 'Three fingers in a row on the second fret, tucked close behind it. Leave the low E string out.' }),
  shape('A7', 'x02020', 'x01030', { tip: 'Like A, with the middle finger lifted so the G string rings open.' }),
  shape('D', 'xx0232', 'xx0132', { tip: 'A small triangle on the top three strings. Strum from the D string down.' }),
  shape('D7', 'xx0212', 'xx0213', { tip: 'A triangle the other way up. Strum from the D string down.' }),
  shape('Dm', 'xx0231', 'xx0231', { tip: 'Like D, with the finger on the high E string moved to the first fret.' }),
  shape('G', '320003', '210003', { tip: 'Fingers on the two thick strings and the thinnest one. All six strings ring.' }),
  shape('G7', '320001', '320001', { tip: 'Like G, with the little finger moved to the first fret of the high E string.' }),
  shape('C', 'x32010', 'x32010', { tip: 'Three fingers stepping down from the A string. Leave the low E string out.' }),
  shape('C7', 'x32310', 'x32410', { tip: 'C with the little finger added on the G string, third fret.' }),
  shape('Fmaj7', 'xx3210', 'xx3210', { tip: 'A friendly stand in for F. Fingers step down across the middle strings, and the high E rings open.' }),
  shape('F', 'xx3211', 'xx3211', {
    variant: 'small',
    barre: { fret: 1, from: 1, to: 2, finger: 1 },
    tip: 'The first finger lies across the two thinnest strings at the first fret. Strum the top four strings.',
  }),
  shape('F', '133211', '134211', {
    variant: 'full',
    barre: { fret: 1, from: 1, to: 6, finger: 1 },
    tip: 'The first finger lies flat across all six strings at the first fret, with the E shape above it.',
  }),
  shape('B7', 'x21202', 'x21304', { tip: 'Four fingers, and the G string open. Take your time with this one.' }),
  shape('Bm', 'xx4432', 'xx3421', { variant: 'small', tip: 'Four strings only. The first finger on the high E string, second fret.' }),
  shape('Bm', 'x24432', 'x13421', {
    variant: 'full',
    barre: { fret: 2, from: 1, to: 5, finger: 1 },
    tip: 'The A minor shape with a first finger barre at the second fret.',
  }),
  shape('Asus2', 'x02200', 'x01200', { tip: 'Two fingers, and the B string open. Bright and easy.' }),
  shape('Asus4', 'x02230', 'x01240', { tip: 'A with the little finger added on the third fret of the B string.' }),
  shape('Dsus2', 'xx0230', 'xx0130', { tip: 'D with the finger on the high E string lifted.' }),
  shape('Dsus4', 'xx0233', 'xx0134', { tip: 'D with the little finger on the third fret of the high E string.' }),
  shape('Em7', '022030', '023040', { tip: 'E minor with the little finger on the B string, third fret.' }),
  shape('Cadd9', 'x32033', 'x21034', { tip: 'Two fingers low and two high, with the third and fourth fingers on the top two strings at the third fret. It pairs well with G.' }),
  shape('G/B', 'x20003', 'x10003', { tip: 'G with its B in the bass. A quick step between C and Am.' }),
  shape('Am7', 'x02010', 'x02010', { tip: 'A minor with the third finger lifted, so the G string rings open.' }),
  shape('Cmaj7', 'x32000', 'x32000', { tip: 'C with the first finger lifted, so the B string rings open.' }),
  shape('Dm7', 'xx0211', 'xx0211', { barre: { fret: 1, from: 1, to: 2, finger: 1 }, tip: 'The first finger lies across the two thinnest strings at the first fret, with the second finger on the G string.' }),
  shape('Dmaj7', 'xx0222', 'xx0111', { barre: { fret: 2, from: 1, to: 3, finger: 1 }, tip: 'One finger laid across the top three strings at the second fret.' }),
  shape('Amaj7', 'x02120', 'x02130', { tip: 'Like A, with the finger on the G string moved back to the first fret.' }),
  shape('Gmaj7', '320002', '210003', { tip: 'G with the finger on the high E string moved back to the second fret.' }),
  shape('G6', '320000', '210000', { tip: 'G with the high E string left open.' }),
  shape('D6', 'xx0202', 'xx0102', { tip: 'D with the B string left open.' }),
  shape('C/G', '332010', '342010', { tip: 'C with the low E string added at the third fret. A full, six string C.' }),
  shape('F#m', 'xx4222', 'xx3111', { variant: 'small', barre: { fret: 2, from: 1, to: 3, finger: 1 }, tip: 'Four strings only. One finger across the top three strings at the second fret, and the third finger on the D string, fourth fret.' }),
  shape('E5', '022xxx', '012xxx', { tip: 'A power chord: three low strings only, the rest kept quiet.' }),
  shape('A5', 'x022xx', 'x012xx', { tip: 'The same power chord moved over one string.' }),
  shape('D5', 'xx023x', 'xx013x', { tip: 'The same shape again, a string higher, with the third fret note.' }),
];

/**
 * The small way into a chord: the one or two fingers that matter most, on the
 * thin strings, with the open strings doing the rest. Each is a real chord
 * with its own sound, and the band has the bass, so a song played this way is
 * the song. The fingers stand where they stand in the whole shape, C7 and B
 * minor apart, so growing into it only ever adds a finger, and nothing has to
 * be learned twice. The small D, D7 and F let the thinnest string ring open,
 * which gives them a colour of their own.
 */
export const EASY: Shape[] = [
  shape('Em', 'xx2000', 'xx3000', { variant: 'easy', tip: 'One finger, on the D string at the second fret. Strum the four thin strings.' }),
  shape('E', 'xxx100', 'xxx100', { variant: 'easy', tip: 'One finger, on the G string at the first fret. Strum the three thin strings.' }),
  shape('E7', 'xx0100', 'xx0100', { variant: 'easy', tip: 'One finger, on the G string at the first fret. Strum the four thin strings.' }),
  shape('Am', 'xxx210', 'xxx310', { variant: 'easy', tip: 'Two fingers, on the G and B strings. Strum the three thin strings.' }),
  shape('A', 'xxx220', 'xxx230', { variant: 'easy', tip: 'Two fingers side by side on the second fret, G and B strings. Strum the three thin strings.' }),
  shape('A7', 'xxx020', 'xxx030', { variant: 'easy', tip: 'One finger, on the B string at the second fret. Strum the three thin strings. The bass player has the A.' }),
  shape('D', 'xx0230', 'xx0130', { variant: 'easy', tip: 'Two fingers, on the G and B strings, and the thinnest string open. Strum the four thin strings.' }),
  shape('D7', 'xx0210', 'xx0210', { variant: 'easy', tip: 'Two fingers, on the G and B strings, and the thinnest string open. Strum the four thin strings.' }),
  shape('G', 'xx0003', 'xx0003', { variant: 'easy', tip: 'One finger, on the thinnest string at the third fret. Strum the four thin strings.' }),
  shape('G7', 'xx0001', 'xx0001', { variant: 'easy', tip: 'One finger, on the thinnest string at the first fret. Strum the four thin strings.' }),
  shape('C', 'xxx010', 'xxx010', { variant: 'easy', tip: 'One finger, on the B string at the first fret. Strum the three thin strings.' }),
  shape('C7', 'xxx310', 'xxx310', { variant: 'easy', tip: 'Two fingers, on the G and B strings. Strum the three thin strings.' }),
  shape('F', 'xx3210', 'xx3210', { variant: 'easy', tip: 'Three fingers stepping down, and the thinnest string open. Strum the four thin strings.' }),
  shape('B7', 'xx1202', 'xx1304', { variant: 'easy', tip: 'B7 without its lowest note. Three fingers, with the B string open. Strum the four thin strings.' }),
  shape('Bm', 'xxx432', 'xxx321', { variant: 'easy', tip: 'Three fingers stepping down the thin strings. Strum only those three.' }),
  shape('F#m', 'xxx222', 'xxx111', { variant: 'easy', barre: { fret: 2, from: 1, to: 3, finger: 1 }, tip: 'One finger laid flat across the three thin strings at the second fret.' }),
  shape('Em7', 'xx0000', 'xx0000', { variant: 'easy', tip: 'No fingers at all. The four thin strings, open, are E minor seven.' }),
  shape('G6', 'xx0000', 'xx0000', { variant: 'easy', tip: 'No fingers at all. The four thin strings, open.' }),
];

/** Shapes that no lesson teaches and no song in the book asks for, for the songs learners bring. */
const EXTRA: Shape[] = [
  shape('Bm7', 'x20202', 'x10203', { tip: 'Three fingers on the second fret, a string between each, and the open strings ring among them. A soft way out of Bm.' }),
  shape('Esus4', '022200', '023400', { tip: 'E with the little finger on the G string, second fret.' }),
  shape('Emaj7', '021100', '031200', { tip: 'E with the finger on the D string moved back a fret.' }),
  shape('Gsus4', '3x0013', '3x0014', { tip: 'G with the first finger on the B string. The A string is kept quiet by the finger beside it.' }),
  shape('D/F#', '2x0232', '1x0243', { tip: 'D with its F sharp in the bass, a step between G and Em. The A string is kept quiet.' }),
  shape('Csus2', 'x30033', 'x10034', { tip: 'The first finger low, and two more on the thin strings.' }),
  shape('Csus4', 'x3301x', 'x3401x', { tip: 'C with the little finger on the D string, third fret. The thinnest string stays quiet.' }),
  shape('Am/G', '302210', '402310', { tip: 'A minor with the little finger on the low E string, third fret.' }),
  shape('C/B', 'x22010', 'x23010', { tip: 'C with the ring finger moved in, for a step down to Am.' }),
  shape('Em/D', 'xx0000', 'xx0000', { tip: 'The four thin strings, open. No fingers at all.' }),
];

/**
 * Other ways to hold a chord that a lesson or a song may ask for by name.
 * The big G and the big E minor seven keep the third and fourth fingers at
 * the third fret of the two thin strings, where C add nine and D sus four
 * have them too, so those four chords go round with two fingers that never
 * move.
 */
const NAMED: Shape[] = [
  shape('G', '320033', '210034', { variant: 'big', tip: 'G with the third finger added on the B string, third fret. Those two on the thin strings can stay down for the chords that follow.' }),
  shape('Em7', '022033', '012034', { variant: 'big', tip: 'The first two fingers on the second fret, and the other two stay where the big G has them.' }),
];

/** A shape that can be moved up and down the neck, written for its root at the first fret of the string it hangs from. */
interface Movable {
  /** The string the root is found on. */
  root: 6 | 5 | 4;
  variant: 'small' | 'full';
  /** Frets above the root's own, low E first. */
  frets: string;
  fingers: string;
  /** Strings a finger lies across, how far above the root's fret, and which finger when it is not the first. */
  barre?: [up: number, from: StringNo, to: StringNo, finger?: number];
}

/** The shapes that move, by kind of chord. In these the letters a to e stand for 0 to 4 frets above the root, and "-" for one below. */
const MOVABLE: Partial<Record<Quality, Movable[]>> = {
  '': [
    { root: 6, variant: 'small', frets: 'xxcbaa', fingers: 'xx3211', barre: [0, 1, 2] },
    { root: 5, variant: 'small', frets: 'xxccca', fingers: 'xx2341' },
    { root: 4, variant: 'small', frets: 'xxacdc', fingers: 'xx1243' },
    { root: 6, variant: 'full', frets: 'accbaa', fingers: '134211', barre: [0, 1, 6] },
    { root: 5, variant: 'full', frets: 'xaccca', fingers: 'x12341', barre: [0, 1, 5] },
  ],
  m: [
    { root: 6, variant: 'small', frets: 'xxcaaa', fingers: 'xx3111', barre: [0, 1, 3] },
    { root: 5, variant: 'small', frets: 'xxccba', fingers: 'xx3421' },
    { root: 4, variant: 'small', frets: 'xxacdb', fingers: 'xx1342' },
    { root: 6, variant: 'full', frets: 'accaaa', fingers: '134111', barre: [0, 1, 6] },
    { root: 5, variant: 'full', frets: 'xaccba', fingers: 'x13421', barre: [0, 1, 5] },
  ],
  '7': [
    { root: 6, variant: 'small', frets: 'xxabaa', fingers: 'xx1211', barre: [0, 1, 4] },
    { root: 5, variant: 'small', frets: 'xxcccd', fingers: 'xx1112', barre: [2, 1, 4] },
    { root: 4, variant: 'small', frets: 'xxacbc', fingers: 'xx1324' },
    { root: 6, variant: 'full', frets: 'acabaa', fingers: '131211', barre: [0, 1, 6] },
    { root: 5, variant: 'full', frets: 'xacaca', fingers: 'x13141', barre: [0, 1, 5] },
  ],
  m7: [
    { root: 6, variant: 'small', frets: 'xxaaaa', fingers: 'xx1111', barre: [0, 1, 4] },
    { root: 5, variant: 'small', frets: 'xxccbd', fingers: 'xx2314' },
    { root: 6, variant: 'full', frets: 'acaaaa', fingers: '131111', barre: [0, 1, 6] },
    { root: 5, variant: 'full', frets: 'xacaba', fingers: 'x13121', barre: [0, 1, 5] },
  ],
  maj7: [
    { root: 6, variant: 'small', frets: 'xxcba-', fingers: 'xx4321' },
    { root: 5, variant: 'small', frets: 'xxccce', fingers: 'xx1113', barre: [2, 1, 4] },
    { root: 4, variant: 'small', frets: 'xxaccc', fingers: 'xx1333', barre: [2, 1, 3, 3] },
    { root: 5, variant: 'full', frets: 'xacbca', fingers: 'x13241', barre: [0, 1, 5] },
  ],
  sus4: [
    { root: 6, variant: 'small', frets: 'xxccaa', fingers: 'xx3411', barre: [0, 1, 2] },
    { root: 5, variant: 'small', frets: 'xxccda', fingers: 'xx2341' },
    { root: 6, variant: 'full', frets: 'acccaa', fingers: '123411', barre: [0, 1, 6] },
    { root: 5, variant: 'full', frets: 'xaccda', fingers: 'x12341', barre: [0, 1, 5] },
  ],
  // The full one runs out of neck for some roots, and the small one stands in for it.
  sus2: [
    { root: 5, variant: 'small', frets: 'xxccaa', fingers: 'xx3411', barre: [0, 1, 2] },
    { root: 4, variant: 'small', frets: 'xxacda', fingers: 'xx1341', barre: [0, 1, 4] },
    { root: 5, variant: 'full', frets: 'xaccaa', fingers: 'x13411', barre: [0, 1, 5] },
  ],
  '6': [
    { root: 6, variant: 'small', frets: 'xxcbca', fingers: 'xx3241' },
    { root: 5, variant: 'small', frets: 'xxcccc', fingers: 'xx1111', barre: [2, 1, 4] },
  ],
  '5': [
    { root: 6, variant: 'full', frets: 'accxxx', fingers: '134xxx' },
    { root: 5, variant: 'full', frets: 'xaccxx', fingers: 'x134xx' },
  ],
  dim: [
    { root: 5, variant: 'small', frets: 'xxbcbx', fingers: 'xx132x' },
    { root: 4, variant: 'small', frets: 'xxabdb', fingers: 'xx1243' },
  ],
};

const UP: Record<string, number> = { '-': -1, a: 0, b: 1, c: 2, d: 3, e: 4 };

/** The black keys have two names each, and a shape under one serves for the other. */
const OTHER_NAME: Record<string, string> = { 'A#': 'Bb', 'C#': 'Db', 'D#': 'Eb', 'F#': 'Gb', 'G#': 'Ab', Bb: 'A#', Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Cb: 'B', Fb: 'E', 'E#': 'F', 'B#': 'C' };

function otherName(chord: string): string {
  return chord
    .split('/')
    .map((part) => {
      const root = /^[A-G](?:#|b)?/.exec(part)?.[0] ?? '';
      return OTHER_NAME[root] ? OTHER_NAME[root] + part.slice(root.length) : part;
    })
    .join('/');
}

/** Worked out once for each chord, so a shape is the same object every time it is asked for. */
const worked = new Map<string, Shape[]>();

function fromMovable(chord: string): Shape[] {
  if (!isChordSymbol(chord)) return [];
  const c = parseChord(chord);
  if (c.bass !== null) return [];
  const out: Shape[] = [];
  for (const want of ['small', 'full'] as const) {
    let best: { at: number; form: Movable } | null = null;
    for (const form of MOVABLE[c.quality] ?? []) {
      if (form.variant !== want) continue;
      const at = pitchClass(c.root - OPEN_MIDI[form.root]);
      // Shapes that reach a fret below the root need a fret there to reach.
      if (form.frets.includes('-') && at < 2) continue;
      if (!best || at < best.at) best = { at, form };
    }
    if (!best) continue;
    const { at, form } = best;
    if (want === 'full' && out.length > 0 && at > 6) continue;
    out.push(moved(chord, form, at, want));
  }
  return out;
}

/** A shape that moves, put down with its root at a fret. */
function moved(chord: string, form: Movable, at: number, variant: string): Shape {
  const frets = form.frets.split('').map((ch) => (ch === 'x' ? null : at + UP[ch]));
  const fingers = parseFrets(form.fingers).map((f, i) => (frets[i] === 0 ? 0 : f));
  const barreAt = form.barre ? at + form.barre[0] : 0;
  return {
    chord,
    variant,
    frets,
    fingers,
    barre: form.barre && barreAt > 0 ? { fret: barreAt, from: form.barre[1], to: form.barre[2], finger: form.barre[3] ?? 1 } : undefined,
    tip: tipFor(form, at),
  };
}

/**
 * The two shapes that go anywhere on the neck, for a lesson or a song that
 * asks for one by name: "barre6" has its root on the low E string and the E
 * shape above it, and "barre5" has its root on the A string and the A shape.
 * A power chord has the same two names and no finger laid flat.
 */
function upTheNeck(chord: string): Shape[] {
  if (!isChordSymbol(chord)) return [];
  const c = parseChord(chord);
  if (c.bass !== null) return [];
  const out: Shape[] = [];
  for (const root of [6, 5] as const) {
    const form = (MOVABLE[c.quality] ?? []).find((f) => f.root === root && f.variant === 'full');
    const at = pitchClass(c.root - OPEN_MIDI[root]);
    // With its root on the open string it is the open chord itself.
    if (!form || at === 0) continue;
    const s = moved(chord, form, at, `barre${root}`);
    // Above the tenth fret an acoustic guitar runs out of room, and the other string has the chord lower down.
    if (Math.max(...s.frets.map((f) => f ?? 0)) <= 10) out.push(s);
  }
  return out;
}

function tipFor(form: Movable, at: number): string {
  const strings = form.frets.split('').filter((ch) => ch !== 'x').length;
  const strum = strings === 6 ? 'Strum all six strings.' : `Strum ${['', '', 'two', 'three', 'four', 'five'][strings]} strings${form.frets.endsWith('x') ? '' : ', the thin ones'}.`;
  if (!form.barre || at + form.barre[0] === 0) return `Its lowest finger is at fret ${Math.max(1, at)}. ${strum}`;
  const across = form.barre[2] - form.barre[1] + 1;
  return `The ${form.barre[3] === 3 ? 'third' : 'first'} finger lies flat across ${['', '', 'two', 'three', 'four', 'five', 'six'][across]} strings at fret ${at + form.barre[0]}. ${strum}`;
}

/** Every way the app knows to hold a chord, the usual one first. Empty when it knows none. */
export function shapesOf(chord: string): Shape[] {
  const had = worked.get(chord);
  if (had) return had;
  const other = otherName(chord);
  let list: Shape[] = [];
  for (const book of [SHAPES, EXTRA]) {
    if (list.length === 0) list = book.filter((s) => s.chord === chord);
    if (list.length === 0) list = book.filter((s) => s.chord === other).map((s) => ({ ...s, chord }));
  }
  if (list.length === 0) list = fromMovable(chord);
  const own = (book: Shape[]) => book.filter((s) => s.chord === chord || s.chord === other).map((s) => (s.chord === chord ? s : { ...s, chord }));
  const all = [...list, ...own(EASY), ...(list.length > 0 ? [...own(NAMED), ...upTheNeck(chord)] : [])];
  if (worked.size > 2000) worked.clear();
  worked.set(chord, all);
  return all;
}

/** How the learner holds a chord now, when they hold it some other way than the usual one. Set from what is known of the learner. */
let held: (chord: string) => string | undefined = () => undefined;
let heldStamp = 0;
const heldWatchers = new Set<() => void>();

/**
 * Say how the learner holds each chord: the name of a variant, or nothing for
 * the usual shape. Everything that asks for a chord without naming a variant
 * then gets the shape their hand really makes: the pictures, the listening
 * and the count of fingers that move.
 */
export function setHeld(fn: ((chord: string) => string | undefined) | null): void {
  held = fn ?? (() => undefined);
  heldStamp += 1;
  heldWatchers.forEach((w) => w());
}

/** Goes up each time the way the learner holds their chords changes, so that music worked out before can be worked out again. */
export function heldNow(): number {
  return heldStamp;
}

/** Be told when the way the learner holds their chords changes. */
export function onHeld(fn: () => void): () => void {
  heldWatchers.add(fn);
  return () => {
    heldWatchers.delete(fn);
  };
}

/** Does the learner hold this chord small for now? */
export function isSmall(chord: string): boolean {
  return held(chord) === 'easy' && easyShape(chord) !== null;
}

/**
 * The shape a chord is played with. With a variant named, that one. Without,
 * the one the learner holds it in now, which is the usual shape unless they
 * are still on the small one.
 */
export function shapeFor(chord: string, variant?: string): Shape {
  const list = shapesOf(chord);
  if (list.length === 0) throw new Error(`No shape for chord "${chord}"`);
  const want = variant ?? held(chord);
  return (want && list.find((s) => s.variant === want)) || list[0];
}

/** The shape taught as the chord itself, however the learner holds it now. */
export function fullShape(chord: string): Shape {
  const list = shapesOf(chord);
  if (list.length === 0) throw new Error(`No shape for chord "${chord}"`);
  return list[0];
}

/** The small shape for a chord, when there is one that asks less of the hand than the usual one. */
export function easyShape(chord: string): Shape | null {
  return shapesOf(chord).find((s) => s.variant === 'easy') ?? null;
}

/** Does the app know a way to hold this chord? */
export function hasShape(chord: string): boolean {
  return shapesOf(chord).length > 0;
}

/** Is it one of the chords the app has written out by hand, and not only one it can work out from a shape that moves? */
export function hasBookShape(chord: string): boolean {
  return SHAPES.some((s) => s.chord === chord || s.chord === otherName(chord));
}

/** The strings a shape plays, from the lowest string up. */
export function playedStrings(s: Shape): StringNo[] {
  return STRINGS.filter((_, i) => s.frets[i] !== null);
}

/** The notes a shape sounds, lowest first. */
export function shapeMidis(s: Shape): number[] {
  const out: number[] = [];
  STRINGS.forEach((str, i) => {
    const f = s.frets[i];
    if (f !== null) out.push(OPEN_MIDI[str] + f);
  });
  return out;
}

/** The note a shape sounds on one string, or null when that string is not played. */
export function shapeNoteOn(s: Shape, str: StringNo): number | null {
  const i = STRINGS.indexOf(str);
  const f = s.frets[i];
  return f === null ? null : OPEN_MIDI[str] + f;
}

/** Fingers the shape needs, for the lesson that teaches it. */
export function fingerCount(s: Shape): number {
  return new Set(s.fingers.filter((f): f is number => f !== null && f > 0)).size;
}

/** The lowest and highest fret a shape uses, for drawing a diagram. */
export function fretSpan(s: Shape): { low: number; high: number } {
  const fretted = s.frets.filter((f): f is number => f !== null && f > 0);
  if (fretted.length === 0) return { low: 1, high: 1 };
  return { low: Math.min(...fretted), high: Math.max(...fretted) };
}

/** Fingers that have to move to get from one shape to another: put down somewhere new, or only lifted off. At least one. */
export function fingersMoving(a: Shape, b: Shape): number {
  const moved = new Set<number>();
  STRINGS.forEach((_, i) => {
    const f = b.fingers[i];
    if (f && (a.fingers[i] !== f || a.frets[i] !== b.frets[i])) moved.add(f);
  });
  return Math.max(1, moved.size);
}

/** How many frets the hand slides when one shape is the other moved along the neck, every finger with it, or 0 when it is not. */
export function slidesBy(a: Shape, b: Shape): number {
  let by = 0;
  for (let i = 0; i < STRINGS.length; i++) {
    const [fa, fb] = [a.frets[i], b.frets[i]];
    if ((fa === null) !== (fb === null) || a.fingers[i] !== b.fingers[i]) return 0;
    if (fa === null || fb === null || (fa === 0 && fb === 0)) continue;
    if (fa === 0 || fb === 0 || (by !== 0 && fb - fa !== by) || fa === fb) return 0;
    by = fb - fa;
  }
  return by;
}

/**
 * Marks put after a chord's name where it is held in one of the shapes that a
 * lesson or a song asks for by name. To the hands, the A of the open strings
 * and the A of the fifth fret are two chords.
 */
const MARKS: Record<string, string> = { barre6: '^6', barre5: '^5', big: '^b' };

/** The mark for a shape, or nothing for the usual one of its chord. */
export function shapeMark(s: Shape): string {
  return (s.variant && MARKS[s.variant]) || '';
}

/** The variant a mark stands for. */
export function markedVariant(mark: string): string | undefined {
  return Object.keys(MARKS).find((v) => MARKS[v] === mark);
}

/**
 * Fingers that can stay where they are between two shapes: same finger, same
 * string, same fret. The tip a teacher gives for a change.
 */
export function anchorFingers(a: Shape, b: Shape): Array<{ string: StringNo; fret: number; finger: number }> {
  const out: Array<{ string: StringNo; fret: number; finger: number }> = [];
  STRINGS.forEach((str, i) => {
    const fa = a.frets[i];
    const fb = b.frets[i];
    const ga = a.fingers[i];
    const gb = b.fingers[i];
    if (fa !== null && fa > 0 && fa === fb && ga !== null && ga === gb) out.push({ string: str, fret: fa, finger: ga });
  });
  return out;
}
