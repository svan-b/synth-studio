/**
 * Taking a solo with five notes.
 *
 * Every key has five notes that sound right over every chord in it. They have
 * been the first thing handed to someone who wants to play a tune of their own
 * for as long as anyone has taught guitar, because nothing played with them
 * is wrong: some notes only feel more at rest than others, and those are the
 * ones that are in the chord of the moment. So the app shows the five notes
 * where the hand already is, on the three thin strings within four frets, and
 * lights the ones that are in the chord as it changes.
 *
 * The lead guitar in the band plays short phrases with the same notes and
 * leaves the same time for an answer. Its phrases are made the way a player
 * makes them: a rhythm that breathes, small steps between notes, the same
 * idea said twice with another ending, and a last note that is in the chord.
 *
 * The same five notes lie higher up the neck too, where the frets are nearer
 * together and the strings are easier to bend. There they make a shape that
 * looks the same in every key, and only its place on the neck changes.
 */

import { chordPitchClasses } from '../music/chords';
import { OPEN_MIDI, type StringNo } from '../music/theory';
import type { LeadNote } from './band';
import type { JamKey } from './chords';

/** The two flavours: the notes of the key, which are sweet, and the ones of the blues, which bite. In a minor key they are the same. */
export type Flavour = 'sweet' | 'blue';

export interface SafeNote {
  string: StringNo;
  fret: number;
  midi: number;
}

const SWEET = [0, 2, 4, 7, 9];
const BLUE = [0, 3, 5, 7, 10];
const THIN: StringNo[] = [3, 2, 1];
const REACH = 4;

/** The five notes of a key, as pitch classes with C as 0. */
export function fiveNotes(key: JamKey, flavour: Flavour = 'sweet'): number[] {
  const steps = key.minor || flavour === 'blue' ? BLUE : SWEET;
  return steps.map((s) => (key.tonic + s) % 12);
}

/** Where they lie on the three thin strings within four frets, low to high. */
export function safeNotes(key: JamKey, flavour: Flavour = 'sweet', strings: StringNo[] = THIN): SafeNote[] {
  const own = new Set(fiveNotes(key, flavour));
  const out: SafeNote[] = [];
  for (const string of strings) {
    for (let fret = 0; fret <= REACH; fret++) {
      const midi = OPEN_MIDI[string] + fret;
      if (!own.has(midi % 12)) continue;
      // The same note open on the next string is there without a stretch.
      if (fret === REACH && string !== 1 && strings.includes((string - 1) as StringNo) && OPEN_MIDI[(string - 1) as StringNo] === midi) continue;
      out.push({ string, fret, midi });
    }
  }
  return out.sort((a, b) => a.midi - b.midi);
}

/** The lowest and highest place the shape up the neck begins. Below it there are open strings to play, and above it an acoustic guitar runs out of room. */
const UP_FROM = 3;
const UP_TO = 9;

/** The fret the first finger stays at for the five notes up the neck, or null where that shape has no good place in the key. */
export function boxAt(key: JamKey, flavour: Flavour = 'sweet'): number | null {
  // The shape hangs from the lowest of the five on the thick string, counted as the notes of a minor key are.
  const root = key.minor || flavour === 'blue' ? key.tonic : (key.tonic + 9) % 12;
  const at = (root - (OPEN_MIDI[6] % 12) + 12) % 12;
  return at >= UP_FROM && at <= UP_TO ? at : null;
}

/** The same five notes up the neck, on the three thin strings, with the first finger on one fret for all of them. */
export function boxNotes(key: JamKey, flavour: Flavour = 'sweet', strings: StringNo[] = THIN): SafeNote[] {
  const from = boxAt(key, flavour);
  if (from === null) return [];
  const own = new Set(fiveNotes(key, flavour));
  const out: SafeNote[] = [];
  for (const string of strings) for (let fret = from; fret < from + REACH; fret++) if (own.has((OPEN_MIDI[string] + fret) % 12)) out.push({ string, fret, midi: OPEN_MIDI[string] + fret });
  return out.sort((a, b) => a.midi - b.midi);
}

/** The ones that are in a chord, which are the notes to come to rest on while it lasts. */
export function restOn(notes: SafeNote[], chord: string): SafeNote[] {
  const pcs = new Set(chordPitchClasses(chord));
  return notes.filter((n) => pcs.has(n.midi % 12));
}

// --------------------------------------------------------------- phrases

/** Rhythms two bars long, by quarter notes to the bar, one character for each half of one: x a note, - the note held, . a rest. Each leaves room at the end to breathe. */
const RHYTHMS: Record<3 | 4, string[]> = {
  4: [
    'x-x-x---x---....',
    'x--xx---x---....',
    '..x-x-x-x---....',
    'x-xxx-x-x---....',
    '..xxx-x-..xxx---',
    'x---x-x-x---....',
    '..x-xxx-x---....',
    'x-x-..x-x-x-....',
    '.xx-x---.xx-x---',
    'x-xxx-..x-x-x---',
  ],
  3: ['x-x-x-x---..', 'x---x-x---..', '..x-x-x---..', 'x-xxx-x---..', 'x-x---x-x---', '..xxx-..x---'],
};
/** The first ones a learner is given to answer: few notes, on the beat. */
const PLAIN = 3;

/** A stream of chances that is the same for the same number. */
function chances(seed: number): () => number {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A phrase of two bars from the notes given. `chordAt` says which chord is
 * sounding at a beat of the phrase. The same seed gives the same phrase.
 */
export function phrase(seed: number, notes: SafeNote[], per: 3 | 4, chordAt: (beat: number) => string, opts: { plain?: boolean } = {}): LeadNote[] {
  if (notes.length === 0) return [];
  // A few are made up, and the one that says most is played: one that moves, and does not sit on a single note.
  let best: LeadNote[] = [];
  let most = -Infinity;
  for (let k = 0; k < 10; k++) {
    const made = tryPhrase(chances(seed * 16 + k + 1), notes, per, chordAt, opts.plain === true);
    const own = new Set(made.map((n) => n.midi)).size;
    let stuck = 0;
    for (let i = 2; i < made.length; i++) if (made[i].midi === made[i - 1].midi && made[i].midi === made[i - 2].midi) stuck++;
    const span = Math.max(...made.map((n) => n.midi)) - Math.min(...made.map((n) => n.midi));
    const home = chordPitchClasses(chordAt(made[made.length - 1].beat)).includes(made[made.length - 1].midi % 12) ? 0 : 2;
    const worth = Math.min(own, 4) + (span >= 3 && span <= 9 ? 1 : 0) - 2 * stuck - home;
    if (worth > most) {
      most = worth;
      best = made;
    }
  }
  return best;
}

function tryPhrase(rnd: () => number, notes: SafeNote[], per: 3 | 4, chordAt: (beat: number) => string, plain: boolean): LeadNote[] {
  const all = RHYTHMS[per];
  const rhythm = all[Math.floor(rnd() * (plain ? Math.min(PLAIN, all.length) : all.length))];
  const starts: Array<{ at: number; long: number }> = [];
  for (let i = 0; i < rhythm.length; i++) {
    if (rhythm[i] !== 'x') continue;
    let long = 1;
    while (rhythm[i + long] === '-') long++;
    starts.push({ at: i, long });
  }
  const inChord = (index: number, at: number) => chordPitchClasses(chordAt(at / 2)).includes(notes[index].midi % 12);
  const near = (from: number, at: number): number => {
    for (let d = 0; d < notes.length; d++) for (const side of rnd() < 0.5 ? [d, -d] : [-d, d]) if (notes[from + side] && inChord(from + side, at)) return from + side;
    return from;
  };
  const top = notes.length - 1;
  // The last note is chosen first, and the way there is found backwards from it: a phrase is going somewhere.
  const path = new Array<number>(starts.length);
  const last = starts.length - 1;
  path[last] = near(Math.round(top * (0.25 + 0.5 * rnd())), starts[last].at);
  const falling = rnd() < 0.6;
  for (let k = last - 1; k >= 0; k--) {
    const r = rnd();
    const step = r < 0.12 ? 0 : r < 0.84 ? 1 : 2;
    // Most phrases come down to rest, so going backwards they climb.
    const up = rnd() < (falling ? 0.68 : 0.36);
    let to = path[k + 1] + (up ? step : -step);
    if (to > top) to = path[k + 1] - Math.max(1, step);
    if (to < 0) to = path[k + 1] + Math.max(1, step);
    to = Math.min(top, Math.max(0, to));
    // A note that is held, or falls on the first beat of a bar, sounds best when it is in the chord.
    if ((starts[k].long >= 3 || starts[k].at % (per * 2) === 0) && rnd() < 0.8) to = near(to, starts[k].at);
    path[k] = to;
  }
  // A rhythm that says the same thing twice says the same notes, up to the last one.
  const half = rhythm.length / 2;
  if (rhythm.slice(0, half) === rhythm.slice(half)) {
    const n = starts.length / 2;
    for (let k = 0; k < n - 1; k++) path[k + n] = path[k];
  }
  return starts.map(({ at, long }, k) => {
    const n = notes[path[k]];
    return { beat: at / 2, beats: long / 2, midi: n.midi, string: n.string, fret: n.fret };
  });
}

/** Whose turn it is in a bar when the lead guitar and the player trade: two bars each, the lead first. */
export function turnOf(bar: number): 'lead' | 'you' {
  return bar % 4 < 2 ? 'lead' : 'you';
}
