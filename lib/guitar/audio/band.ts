/**
 * The band that plays along: a drummer, a bass player, and a voice for the
 * tune.
 *
 * Two chords strummed alone are two chords. The same two chords over a kick,
 * a backbeat and a bass line are a song, and playing with a rhythm section is
 * what makes a beginner want to play it again. So any chord chart can be
 * handed to this band. It plays the way a good session rhythm section plays
 * behind an acoustic guitar: steady, plain, and out of the guitar's way.
 *
 * There are two halves.
 *
 * `arrange` is arithmetic and nothing else. It reads a score bar by bar and
 * writes out every hit the band will play: which drum, which bass note, on
 * which beat and how hard. No sound is involved, so all of it is tested.
 *
 * `band` makes the sounds. There are no recordings. Each drum is built from
 * tones and filtered noise, the bass is the plucked string model the guitar
 * uses, the tune is a soft pipe, and each sound is made once and kept, so
 * playing a hit costs the iPad next to nothing.
 *
 * An iPad's speaker gives almost nothing below about 200 Hz, which is where
 * a kick drum and a bass live. So each low sound also carries something
 * higher up that a small speaker can give: the kick has the knock and the
 * click of the beater, and the bass is plucked near the bridge and driven a
 * little, so its line can be followed from its harmonics alone.
 */

import { chordPitchClasses, parseChord, type Quality } from '../music/chords';
import type { Score } from '../music/score';
import { isCompound, measureBeats, pitchClass, pulseBeats, pulsesPerMeasure, type TimeSig } from '../music/theory';
import { Emitter, clamp, mulberry32 } from '../util/emitter';
import { guitar } from './engine';
import { bassFor, layerFor, loadKit, type Kit } from './kit';
import { Biquad, pluck } from './synth';
import type { TimedEvent } from './transport';

export type Feel = 'rock' | 'ballad' | 'shuffle' | 'folk' | 'country' | 'waltz' | 'sixeight' | 'latin' | 'reggae' | 'rocknroll' | 'motown';

export const FEEL_LABEL: Record<Feel, string> = {
  rock: 'Rock',
  ballad: 'Ballad',
  shuffle: 'Shuffle',
  folk: 'Folk',
  country: 'Country',
  waltz: 'Waltz',
  sixeight: 'Six eight',
  latin: 'Latin',
  reggae: 'Reggae',
  rocknroll: 'Rock and roll',
  motown: 'Sixties pop',
};

export type BandVoice = 'kick' | 'snare' | 'rim' | 'hat' | 'openhat' | 'ride' | 'crash' | 'tom' | 'shaker' | 'stick' | 'bass' | 'tune';

export interface BandHit {
  /** In quarter notes from the start of the score. Negative during a count in. */
  beat: number;
  voice: BandVoice;
  /** Above 0, up to 1. */
  velocity: number;
  /** The bass and the tune: the note. */
  midi?: number;
  /** The bass and the tune: how long the note is held, in beats. */
  beats?: number;
}

export interface BandPart {
  name: string;
  /** Measure numbers counted from 1, both included. A pickup measure is measure 1. */
  from: number;
  to: number;
}

export interface Arrangement {
  /** The feel that was played, which is the one asked for when it fits the time signature. */
  feel: Feel;
  hits: BandHit[];
  startBeat: number;
  endBeat: number;
  /** How far the off beat eighths are delayed, for `swung`. 0 for straight time. */
  swing: number;
  /** Where the band lands at the end, and on which chord, so the guitar can land there too. */
  final: { beat: number; chord: string } | null;
}

// ------------------------------------------------------------------- feels

type DrumVoice = Exclude<BandVoice, 'bass' | 'tune'>;

/**
 * A drum pattern. Each drum has a line with one character for every sixteenth
 * note: a digit is a hit, in tenths of full strength, and a dot is nothing.
 * Spaces between the beats are only there to make a line readable.
 */
type Groove = Partial<Record<DrumVoice, string>>;

/**
 * What the bass plays at one moment of a bar, as a step of the chord and not
 * as a note, so one line serves every chord.
 *
 *   R   the root, or the bass note of a slash chord
 *   5   the fifth
 *   8   the octave
 *   T   the root, and the fifth on every second bar of the same chord
 *   W1, W2, W3   the walking notes: third, fifth and sixth going up, and the
 *       same three coming back down on every second bar of the same chord
 *   A   a step into the next bar's root, when the chord is about to change
 *   N   the next bar's root, played early
 */
type Degree = 'R' | '5' | '8' | 'T' | 'W1' | 'W2' | 'W3' | 'A' | 'N';

interface BassStep {
  /** Beats into the bar. */
  at: number;
  /** Beats the note is held, unless the next note comes first. */
  len: number;
  deg: Degree;
  vel: number;
  /** For A: what to play when the chord is not about to change. Left out, the moment stays empty. */
  or?: Degree;
}

interface FeelDef {
  /** How far each off beat eighth is delayed, as a share of a beat. */
  swing: number;
  /** The length in beats of the bar the patterns are written for. */
  beats: number;
  main: Groove;
  /** A quieter way through the same groove, for an intro or a verse. */
  light: Groove;
  /** Lines that replace those of the main pattern on every fourth bar, to mark the middle of a phrase. */
  turn?: Groove;
  /** What replaces the end of a bar that leads into a new part. Its length is the stretch it replaces. */
  fill: Groove;
  /** Moments where the drummer may add a very quiet snare, some bars and not others. */
  ghost?: { slots: number[]; chance: number };
  bass: BassStep[];
  bassLight: BassStep[];
}

function g(lines: Groove): Groove {
  const out: Groove = {};
  for (const voice of Object.keys(lines) as DrumVoice[]) out[voice] = (lines[voice] as string).replace(/\s+/g, '');
  return out;
}

function b(at: number, len: number, deg: Degree, vel: number, or?: Degree): BassStep {
  return { at, len, deg, vel, or };
}

/** Root and fifth in half notes: the plainest bass line there is, shared by the quiet form of several feels. */
const TWO_FEEL: BassStep[] = [b(0, 1.9, 'R', 0.84), b(2, 1.9, '5', 0.78)];

/**
 * Every feel. Each is kept plain on purpose: the learner is counting, changing
 * chords and strumming at once, and has to be able to find beat one by ear.
 * So the backbeat stays where it is even in a fill, and nothing is busier than
 * eighth notes except the last beat of a fill.
 */
const FEELS: Record<Feel, FeelDef> = {
  // Straight eighths on the hat, kick on one and three with a push into three, snare on two and four.
  rock: {
    swing: 0,
    beats: 4,
    main: g({ hat: '7.5. 7.5. 7.5. 7.5.', kick: '9... ..6. 8... ....', snare: '.... 9... .... 9...' }),
    light: g({ hat: '6.4. 6.4. 6.4. 6.4.', kick: '8... .... 7... ....', rim: '.... 8... .... 8...' }),
    turn: g({ hat: '7.5. 7.5. 7.5. 7...', openhat: '.... .... .... ..6.' }),
    fill: g({ kick: '8... ....', hat: '7... ....', snare: '..6. 8...', tom: '.... ..9.' }),
    ghost: { slots: [7, 10], chance: 0.3 },
    bass: [b(0, 0.45, 'R', 0.9), b(0.5, 0.45, 'R', 0.72), b(1, 0.45, 'R', 0.82), b(1.5, 0.45, 'R', 0.72), b(2, 0.45, 'R', 0.86), b(2.5, 0.45, 'R', 0.72), b(3, 0.45, 'R', 0.82), b(3.5, 0.45, 'A', 0.76, 'R')],
    bassLight: [b(0, 0.9, 'R', 0.85), b(1, 0.9, 'R', 0.75), b(2, 0.9, 'R', 0.8), b(3, 0.9, 'R', 0.75)],
  },
  // A cross stick on two and four, a soft hat and a sparse kick, with the bass in half notes.
  ballad: {
    swing: 0,
    beats: 4,
    main: g({ hat: '6.4. 6.4. 6.4. 6.4.', kick: '8... .... 7... ....', rim: '.... 8... .... 8...' }),
    light: g({ hat: '5... 5... 5... 5...', kick: '8... .... .... ....', rim: '.... 7... .... 7...' }),
    fill: g({ kick: '7... ....', hat: '6.4. 6...', rim: '.... 8...', tom: '.... ..7.' }),
    bass: TWO_FEEL,
    bassLight: [b(0, 3.8, 'R', 0.8)],
  },
  // Rock with the off beats late, so each beat goes long, short. The bass walks.
  shuffle: {
    swing: 1 / 6,
    beats: 4,
    main: g({ hat: '7.5. 7.5. 7.5. 7.5.', kick: '9... .... 8... ....', snare: '.... 9... .... 9...' }),
    light: g({ hat: '6.4. 6.4. 6.4. 6.4.', kick: '8... .... 7... ....', rim: '.... 8... .... 8...' }),
    turn: g({ hat: '7.5. 7.5. 7.5. 7...', openhat: '.... .... .... ..6.' }),
    // With the swing, the three hits on the last beat fall as a triplet.
    fill: g({ kick: '8... ....', hat: '7.5. ....', snare: '.... 96..', tom: '.... ..8.' }),
    ghost: { slots: [2, 10], chance: 0.3 },
    bass: [b(0, 0.95, 'R', 0.9), b(1, 0.95, 'W1', 0.8), b(2, 0.95, 'W2', 0.85), b(3, 0.95, 'A', 0.8, 'W3')],
    bassLight: TWO_FEEL,
  },
  // A light two beat feel: a shaker, a brushed snare, and the bass on one and three.
  folk: {
    swing: 0,
    beats: 4,
    main: g({ shaker: '5.4. 7.4. 5.4. 7.4.', kick: '8... .... 7... ....', snare: '.... 5... .... 5...' }),
    light: g({ shaker: '5.4. 6.4. 5.4. 6.4.', kick: '7... .... 6... ....' }),
    fill: g({ kick: '7... ....', shaker: '5.4. 7.4.', snare: '.... 5.6.' }),
    bass: [b(0, 1.5, 'R', 0.85), b(2, 1.5, '5', 0.78)],
    bassLight: [b(0, 1.5, 'R', 0.82), b(2, 1.5, '5', 0.76)],
  },
  // A train beat: the snare never stops, brushed, and leans on two and four. The bass steps up into each new chord.
  country: {
    swing: 0,
    beats: 4,
    main: g({ snare: '5.5. 9.5. 5.5. 9.5.', kick: '8... .... 8... ....' }),
    light: g({ hat: '6.4. 6.4. 6.4. 6.4.', kick: '8... .... 7... ....', snare: '.... 6... .... 6...' }),
    fill: g({ kick: '8... ....', snare: '5.5. 9.56' }),
    bass: [b(0, 1.2, 'R', 0.88), b(2, 0.95, '5', 0.8), b(3, 0.95, 'A', 0.78)],
    bassLight: [b(0, 1.2, 'R', 0.85), b(2, 1.2, '5', 0.78)],
  },
  // Three in a bar: the kick on one and a brush on two and three, with one long bass note.
  waltz: {
    swing: 0,
    beats: 3,
    main: g({ kick: '8... .... ....', snare: '.... 5... 5...' }),
    light: g({ kick: '7... .... ....', hat: '.... 6... 6...' }),
    fill: g({ snare: '5... 6...', tom: '.... ..7.' }),
    bass: [b(0, 2.8, 'T', 0.85), b(2, 0.95, 'A', 0.75)],
    bassLight: [b(0, 2.8, 'T', 0.8)],
  },
  // Six eighths felt as two: the kick on the first, the snare on the second, the hat on all six.
  sixeight: {
    swing: 0,
    beats: 3,
    main: g({ hat: '7.4.4. 7.4.4.', kick: '8..... ......', snare: '...... 8.....' }),
    light: g({ hat: '6.4.4. 6.4.4.', kick: '8..... ......', rim: '...... 7.....' }),
    fill: g({ snare: '8.6...', tom: '....8.' }),
    bass: [b(0, 1.4, 'R', 0.88), b(1.5, 1.4, '5', 0.8), b(2.5, 0.45, 'A', 0.74)],
    bassLight: [b(0, 1.4, 'R', 0.85), b(1.5, 1.4, '5', 0.76)],
  },
  // A simple bossa: the cross stick plays the two bar clave over a heartbeat kick, and the bass comes in early on the next root.
  latin: {
    swing: 0,
    beats: 4,
    main: g({ hat: '6.4. 6.4. 6.4. 6.4.', kick: '8... ..5. 8... ..5.', rim: '7... ..7. .... 7... .... 7... ..7. ....' }),
    light: g({ shaker: '5.4. 5.4. 5.4. 5.4.', kick: '7... .... 7... ....', rim: '6... ..6. .... 6... .... 6... ..6. ....' }),
    fill: g({ kick: '8... ....', hat: '6.4. ....', rim: '..7. 7...', tom: '.... ..8.' }),
    bass: [b(0, 1.4, 'R', 0.86), b(1.5, 0.45, '5', 0.74), b(2, 1.4, '5', 0.82), b(3.5, 0.45, 'N', 0.76)],
    bassLight: TWO_FEEL,
  },
  // One drop: nothing on one, the kick and the cross stick together on three, the hat leaning on the off beats.
  reggae: {
    swing: 0,
    beats: 4,
    main: g({ hat: '4.7. 4.7. 4.7. 4.7.', kick: '.... .... 9... ....', rim: '.... .... 8... ....' }),
    light: g({ hat: '..6. ..6. ..6. ..6.', kick: '.... .... 8... ....', rim: '.... .... 7... ....' }),
    fill: g({ kick: '9... ....', rim: '8... ....', hat: '4.7. ....', tom: '.... 7.8.' }),
    bass: [b(1, 0.45, 'R', 0.86), b(1.5, 0.45, 'R', 0.76), b(2, 0.95, '5', 0.84), b(3, 0.9, 'R', 0.8)],
    bassLight: [b(1, 0.9, 'R', 0.82), b(2, 0.9, '5', 0.8), b(3, 0.9, 'R', 0.76)],
  },
  // Driving eighths on the ride, a strong backbeat, and a boogie bass with every note played twice.
  rocknroll: {
    swing: 0,
    beats: 4,
    main: g({ ride: '7.5. 7.5. 7.5. 7.5.', kick: '9... .... 8.6. ....', snare: '.... 9... .... 9...' }),
    light: g({ hat: '7.5. 7.5. 7.5. 7.5.', kick: '8... .... 8... ....', snare: '.... 7... .... 7...' }),
    fill: g({ kick: '8... 8...', snare: '7.7. 8.9.' }),
    ghost: { slots: [6], chance: 0.3 },
    bass: [b(0, 0.45, 'R', 0.9), b(0.5, 0.45, 'R', 0.72), b(1, 0.45, 'W1', 0.82), b(1.5, 0.45, 'W1', 0.72), b(2, 0.45, 'W2', 0.86), b(2.5, 0.45, 'W2', 0.72), b(3, 0.45, 'W3', 0.82), b(3.5, 0.45, 'A', 0.76, 'W3')],
    bassLight: [b(0, 0.95, 'R', 0.88), b(1, 0.95, 'W1', 0.78), b(2, 0.95, 'W2', 0.84), b(3, 0.95, 'W3', 0.78)],
  },
  // The snare on all four beats with a tambourine, here a shaker, and a bass that goes root, fifth, octave.
  motown: {
    swing: 0,
    beats: 4,
    main: g({ shaker: '6.4. 6.4. 6.4. 6.4.', snare: '7... 9... 7... 9...', kick: '9... ..6. 8... ....' }),
    light: g({ shaker: '5.4. 5.4. 5.4. 5.4.', snare: '.... 7... .... 7...', kick: '8... ..5. 8... ....' }),
    fill: g({ kick: '8... ....', snare: '7... 8.77' }),
    bass: [b(0, 1.4, 'R', 0.9), b(1.5, 0.45, 'R', 0.76), b(2, 0.95, '5', 0.84), b(3, 0.95, '8', 0.8)],
    bassLight: [b(0, 1.4, 'R', 0.86), b(1.5, 0.45, 'R', 0.74), b(2, 1.9, '5', 0.8)],
  },
};

const IN_FOUR: Feel[] = ['rock', 'ballad', 'folk', 'country', 'shuffle', 'motown', 'rocknroll', 'latin', 'reggae'];
/** Two in a bar is too short for the one drop and for the two bar clave, so those two are left out. */
const IN_TWO: Feel[] = ['folk', 'country', 'rock', 'ballad', 'shuffle', 'rocknroll', 'motown'];

/** The feels that fit a time signature, the best first. Every time signature gets at least one. */
export function feelsFor(time: TimeSig): Feel[] {
  if (isCompound(time)) return ['sixeight'];
  const pulses = pulsesPerMeasure(time);
  if (pulses % 2 === 0 && pulses % 3 !== 0) return (measureBeats(time) < 3 ? IN_TWO : IN_FOUR).slice();
  // Three in a bar, and anything stranger: the kick on one and a light touch on the other beats suits them all.
  return ['waltz'];
}

/**
 * Where a straight beat position falls once the off beat eighths are delayed
 * by `swing`, a share of a beat. The first half of each beat is stretched and
 * the second half squeezed, so everything stays in order: with a swing of one
 * sixth the off beat lands two thirds of the way through, and a sixteenth
 * before it lands one third of the way, on the middle note of a triplet.
 */
export function swung(beat: number, swing: number): number {
  if (!(swing > 0)) return beat;
  const s = Math.min(swing, 0.4);
  const whole = Math.floor(beat);
  const part = beat - whole;
  return whole + (part <= 0.5 ? part * (1 + 2 * s) : 0.5 + s + (part - 0.5) * (1 - 2 * s));
}

// ----------------------------------------------------------------- the bass

const EPS = 1e-6;
/** One sixteenth note, the grain of the drum patterns. */
const SLOT = 0.25;

/** The low E of a bass guitar, and the highest note the bass is given. Above that it would sit among the guitar's own bass strings. */
const BASS_LOW = 28;
const BASS_HIGH = 48;
/**
 * Roots are placed from the A string of a bass upward, A1 to G sharp 2. A
 * real bass would take E, F and G an octave lower, but down there even the
 * third harmonic is below what an iPad's speaker gives.
 */
const ROOT_FROM = 33;

/** The three notes a walking bass adds to the root, in semitones above it, for each kind of chord. A minor chord takes its seventh in place of the sixth, which stays inside the key. */
const WALK: Record<Quality, [number, number, number]> = {
  '': [4, 7, 9],
  m: [3, 7, 10],
  '7': [4, 7, 9],
  m7: [3, 7, 10],
  maj7: [4, 7, 9],
  sus2: [2, 7, 9],
  sus4: [5, 7, 9],
  add9: [4, 7, 9],
  // A power chord has no third, so the line rocks between the fifth and the sixth, as rhythm guitars do.
  '5': [7, 9, 7],
  '6': [4, 7, 9],
  dim: [3, 6, 9],
};

/** The notes the bass can take from one chord. */
interface Tones {
  root: number;
  /** The fifth above the root and the fifth below it, where each is in range. One of the two always is. */
  fifthUp: number | null;
  fifthDown: number | null;
  /** The root an octave away, up or down. A few roots have neither in range. */
  octave: number | null;
  walk: [number, number, number];
  /** The pitch classes of the chord, for judging the notes that pass between chords. */
  pcs: number[];
}

function tonesOf(symbol: string): Tones | null {
  let chord;
  try {
    chord = parseChord(symbol);
  } catch {
    return null;
  }
  const pc = chord.bass ?? chord.root;
  const pcs = chordPitchClasses(symbol);
  const root = ROOT_FROM + ((pc - pitchClass(ROOT_FROM) + 12) % 12);
  const far = root + 12 <= BASS_HIGH ? root + 12 : root - 12 >= BASS_LOW ? root - 12 : null;
  // Under a slash chord the bass note is not the root, so the fifth and the walk above it would be wrong notes. The bass stays on the one note it was given.
  if (chord.bass !== null && chord.bass !== chord.root) return { root, fifthUp: root, fifthDown: root, octave: far, walk: [root, root, root], pcs };
  const up = root + (chord.quality === 'dim' ? 6 : 7);
  const fifthUp = up <= BASS_HIGH ? up : null;
  const fifthDown = up - 12 >= BASS_LOW ? up - 12 : null;
  const steps = WALK[chord.quality];
  // Where the walk would climb out of range it goes below the root instead.
  const drop = root + Math.max(steps[0], steps[1], steps[2]) > BASS_HIGH ? 12 : 0;
  return { root, fifthUp, fifthDown, octave: far, walk: [root + steps[0] - drop, root + steps[1] - drop, root + steps[2] - drop], pcs };
}

/**
 * The fifth of a chord. When the next bar brings a new chord, the bass takes
 * the fifth on the side that chord lies, above or below, so the line moves
 * toward where it is going and does not leap away from it.
 */
function fifthOf(t: Tones, next: number | null): number {
  const up = t.fifthUp;
  const down = t.fifthDown;
  if (up === null || down === null) return up ?? down ?? t.root;
  if (next === null || next === t.root) return up;
  return Math.abs(down - next) < Math.abs(up - next) ? down : up;
}

/** The octave of a chord's root. Where neither octave is in range, the fifth on the other side from the one just played makes the same leap. */
function octaveOf(t: Tones, next: number | null): number {
  if (t.octave !== null) return t.octave;
  const fifth = fifthOf(t, next);
  return (fifth === t.fifthUp ? t.fifthDown : t.fifthUp) ?? fifth;
}

const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11];

/**
 * The scale a song sits in, as twelve yes or no answers, from the notes of
 * its chords. It only decides which note leads the bass into the next chord,
 * so a near miss does no harm.
 */
function scaleOf(score: Score): boolean[] {
  const marks = score.chords;
  let total = 0;
  const chords = marks.map((m) => {
    total += m.beats;
    try {
      return { pcs: chordPitchClasses(m.symbol), root: parseChord(m.symbol).root, beats: m.beats };
    } catch {
      return { pcs: [] as number[], root: -1, beats: 0 };
    }
  });
  let best = 0;
  let bestFit = -1;
  for (let key = 0; key < 12; key++) {
    const inKey = (pc: number) => MAJOR_SCALE.includes((pc - key + 12) % 12);
    let fit = 0;
    for (const c of chords) if (c.pcs.length > 0) fit += (c.beats * c.pcs.filter(inKey).length) / c.pcs.length;
    // A song most often ends on its home chord and often starts there, which settles two keys that fit the chords equally well.
    const home = (root: number) => root === key || root === (key + 9) % 12;
    if (chords.length > 0 && home(chords[chords.length - 1].root)) fit += 0.05 * total;
    if (chords.length > 0 && home(chords[0].root)) fit += 0.03 * total;
    if (fit > bestFit + EPS) {
      best = key;
      bestFit = fit;
    }
  }
  const scale: boolean[] = [];
  for (let pc = 0; pc < 12; pc++) scale.push(MAJOR_SCALE.includes((pc - best + 12) % 12));
  return scale;
}

/**
 * The note that leads into `target`, or null when no good one is to be had.
 * It is a step below the target or a step above it. A note of the chord that
 * is sounding is the best choice, then a note of the song's scale. A note
 * that rubs against the chord, a semitone from one of its notes, is avoided:
 * under a D chord the bass does not walk through F natural, whatever the key.
 * Between equals, the shorter move from the note before wins.
 */
function approach(target: number, from: number, scale: boolean[], chord: number[]): number | null {
  let best: number | null = null;
  let bestScore = 0;
  for (const step of [-1, -2, 1, 2]) {
    const midi = target + step;
    if (midi < BASS_LOW || midi > BASS_HIGH) continue;
    const pc = pitchClass(midi);
    const inChord = chord.includes(pc);
    const rubs = !inChord && (chord.includes(pitchClass(midi + 1)) || chord.includes(pitchClass(midi - 1)));
    let score = inChord ? 3 : 0;
    if (scale[pc]) score += 1;
    else if (!inChord) score -= 3;
    if (rubs) score -= 2;
    if (midi === from) score -= 2;
    score -= 0.04 * Math.abs(midi - from);
    if (score > bestScore + EPS) {
      best = midi;
      bestScore = score;
    }
  }
  return best;
}

interface BassNote {
  at: number;
  len: number;
  midi: number;
  vel: number;
}

/**
 * The bass for one bar. `segs` are the chords of the bar in order, each with
 * the beat it starts on. `next` is the root the following bar opens on, or
 * null when nothing follows.
 */
function bassBar(pattern: BassStep[], native: number, length: number, segs: Array<{ at: number; tones: Tones | null }>, next: number | null, second: boolean, scale: boolean[]): BassNote[] {
  // A bar longer than the pattern was written for takes the pattern again, so a bar of twelve eighths gets two bars of six.
  const steps: BassStep[] = [];
  for (let k = 0; k * native < length - EPS; k++) {
    for (const s of pattern) if (k * native + s.at < length - EPS) steps.push({ ...s, at: k * native + s.at });
  }
  const notes: BassNote[] = [];
  let before: number | null = null;

  /**
   * A step into the next bar's root. `own` is what the line would play here
   * anyway, or null for nothing. It stands when the chord is not changing,
   * and when it is already a step from where the line is going.
   */
  const lead = (own: number | null, t: Tones): number | null => {
    if (next === null || next === t.root || before === next) return own;
    if (own !== null && own !== next && Math.abs(own - next) <= 2) return own;
    const step = approach(next, before ?? t.root, scale, t.pcs);
    // Where the best step is the note already sounding, a held note is left to ring and not struck again.
    if (step !== null && step === before && own === null) return null;
    return step ?? own;
  };

  if (segs.length === 1) {
    const t = segs[0].tones;
    if (!t) return notes;
    const pitch = (deg: Degree | undefined, last: boolean, or?: Degree): number | null => {
      if (deg === undefined) return null;
      if (deg === 'R') return t.root;
      if (deg === '5') return fifthOf(t, next);
      if (deg === '8') return octaveOf(t, next);
      if (deg === 'T') return second ? fifthOf(t, next) : t.root;
      if (deg === 'W1') return t.walk[second ? 2 : 0];
      if (deg === 'W2') return t.walk[1];
      if (deg === 'W3') return t.walk[second ? 0 : 2];
      if (deg === 'N') return last ? next : null;
      const own = pitch(or, last);
      return last ? lead(own, t) : own;
    };
    steps.forEach((s, i) => {
      const midi = pitch(s.deg, i === steps.length - 1, s.or);
      if (midi === null) return;
      notes.push({ at: s.at, len: s.len, midi, vel: s.vel });
      before = midi;
    });
  } else {
    // Two or more chords in the bar leave no room for a line. The bass keeps the rhythm of the feel and plays each chord's root, and always sounds the root when the chord changes.
    const moments: number[] = [];
    const add = (at: number) => {
      if (!moments.some((m) => Math.abs(m - at) < EPS)) moments.push(at);
    };
    steps.forEach((s) => add(s.at));
    segs.slice(1).forEach((seg) => add(seg.at));
    moments.sort((x, y) => x - y);
    moments.forEach((at, i) => {
      let seg = segs[0];
      for (const sg of segs) if (sg.at <= at + EPS) seg = sg;
      const t = seg.tones;
      if (!t) return;
      const step = steps.find((s) => Math.abs(s.at - at) < EPS);
      const change = Math.abs(seg.at - at) < EPS;
      let midi: number | null = t.root;
      if (step && !change && (step.deg === 'A' || step.deg === 'N')) {
        const last = i === moments.length - 1;
        if (step.deg === 'N') midi = last ? next : null;
        else midi = last ? lead(step.or ? t.root : null, t) : step.or ? t.root : null;
      }
      if (midi === null) return;
      notes.push({ at, len: step ? step.len : native, midi, vel: step ? step.vel : 0.84 });
      before = midi;
    });
  }
  // One note at a time: each ends where the next begins, and none is held over the bar line.
  notes.forEach((n, i) => {
    const until = i + 1 < notes.length ? notes[i + 1].at : length;
    n.len = Math.max(0.05, Math.min(n.len, until - n.at));
  });
  return notes;
}

// ------------------------------------------------------------ the arranger

/** Parts whose names say they are played down. A verse is only played down when the song has something to build to. */
const QUIET_ALWAYS = /intro|outro/i;
const QUIET_VERSE = /verse/i;

/** Hits at the same moment are listed in this order, so two arrangements can be compared. */
const ORDER: BandVoice[] = ['stick', 'crash', 'kick', 'snare', 'rim', 'tom', 'hat', 'openhat', 'ride', 'shaker', 'bass'];
/** What a drummer's leading hand leaves out for the moment it goes to the crash. */
const CYMBALS: BandVoice[] = ['hat', 'openhat', 'ride'];

/** A snare this quiet or quieter is a ghost note. Every other hit is well above it. */
const GHOST_TOP = 0.24;

interface Bar {
  /** Bars since the part began, which keeps a pattern two bars long in step with the part. */
  index: number;
  light: boolean;
  crash: boolean;
  fill: boolean;
}

interface RawHit {
  /** Beat in straight time, before any swing. */
  at: number;
  voice: BandVoice;
  velocity: number;
  midi?: number;
  /** Beats held, in straight time. */
  len?: number;
  ghost?: boolean;
}

function strength(ch: string): number {
  return ch >= '1' && ch <= '9' ? (ch.charCodeAt(0) - 48) / 10 : 0;
}

/** What each bar of the score is to the band: where it sits in its part, and whether it opens one or closes one. */
function planBars(first: number, last: number, parts: BandPart[] | undefined, ending: boolean): Bar[] {
  const bars: Bar[] = [];
  for (let i = first; i <= last; i++) bars[i] = { index: i - first, light: false, crash: false, fill: false };
  if (last < first) return bars;
  const given = (parts ?? []).filter((p) => Number.isFinite(p.from) && Number.isFinite(p.to) && p.to >= p.from);
  if (given.length > 0) {
    const builds = given.some((p) => !QUIET_ALWAYS.test(p.name) && !QUIET_VERSE.test(p.name));
    const taken: boolean[] = [];
    for (const p of given) {
      const light = QUIET_ALWAYS.test(p.name) || (builds && QUIET_VERSE.test(p.name));
      let opens = -1;
      let closes = -1;
      // Measure numbers count from one. A part that opens on a pickup measure starts, for the band, on the first full bar.
      for (let i = Math.max(first, Math.round(p.from) - 1); i <= Math.min(last, Math.round(p.to) - 1); i++) {
        if (taken[i]) continue;
        taken[i] = true;
        if (opens < 0) opens = i;
        closes = i;
        bars[i].index = i - opens;
        bars[i].light = light;
      }
      if (opens >= 0) {
        bars[opens].crash = true;
        bars[closes].fill = true;
      }
    }
  } else {
    // With nothing known about the song's shape, the usual one is assumed: phrases of eight bars.
    bars[first].crash = true;
    for (let i = first; i <= last; i++) if ((i - first) % 8 === 7) bars[i].fill = true;
  }
  // A fill sets up the last hit, so the ending sounds meant. A very short exercise goes without one.
  if (ending && last - first >= 3) bars[last].fill = true;
  return bars;
}

/**
 * Work out everything the band plays under a score.
 *
 * The result is the same every time for the same score, options and seed. A
 * different seed changes how hard each hit is played, by a few percent, and
 * which ghost notes the drummer adds, and nothing else.
 */
export function arrange(score: Score, opts: { feel: Feel; parts?: BandPart[]; countIn?: boolean; ending?: boolean; seed?: number }): Arrangement {
  const fits = feelsFor(score.time);
  const feel = fits.includes(opts.feel) ? opts.feel : fits[0];
  const def = FEELS[feel];
  const rnd = mulberry32(opts.seed ?? 1);
  const full = measureBeats(score.time);
  const pulse = pulseBeats(score.time);
  const count = Math.min(score.measureStarts.length, score.measureLengths.length);
  // The band stays out of a pickup measure: those few notes belong to the tune, and the band comes in on the first full bar.
  const pickup = score.pickup > EPS && count > 0 ? score.pickup : 0;
  const first = pickup > 0 ? 1 : 0;
  const last = count - 1;
  const bars = planBars(first, last, opts.parts, opts.ending === true);
  const marks = score.chords.slice().sort((x, y) => x.start - y.start);
  const scale = scaleOf(score);
  const known = new Map<string, Tones | null>();
  const tones = (symbol: string | null): Tones | null => {
    if (symbol === null) return null;
    if (!known.has(symbol)) known.set(symbol, tonesOf(symbol));
    return known.get(symbol) ?? null;
  };
  /** The chord sounding at a beat. Before the first chord is written, the band takes the first chord as already there. */
  const chordAt = (beat: number): string | null => {
    let found: string | null = null;
    for (const m of marks) {
      if (m.start > beat + EPS) break;
      found = m.symbol;
    }
    return found ?? (marks.length > 0 ? marks[0].symbol : null);
  };

  const raw: RawHit[] = [];
  let sameFor = 0;
  let held: string | null = null;

  for (let i = first; i <= last; i++) {
    const start = score.measureStarts[i];
    const length = score.measureLengths[i];
    const bar = bars[i];
    const slots = Math.ceil(length / SLOT - EPS);
    if (slots <= 0) continue;

    // ---- drums
    const turn = !bar.light && !bar.fill && def.turn !== undefined && bar.index % 4 === 3;
    const groove: Groove = bar.light ? def.light : turn ? { ...def.main, ...def.turn } : def.main;
    const fillVoices = bar.fill ? (Object.keys(def.fill) as DrumVoice[]) : [];
    const fillSlots = fillVoices.length > 0 ? (def.fill[fillVoices[0]] as string).length : 0;
    // The fill takes the end of the bar. In a bar shorter than the fill, the end of the fill is what is kept.
    const fillFrom = Math.max(0, slots - fillSlots);
    const skipped = fillSlots - (slots - fillFrom);
    const struck: string[] = [];
    const strike = (voice: DrumVoice, slot: number, velocity: number) => {
      if (velocity <= 0) return;
      if (bar.crash && slot === 0 && CYMBALS.includes(voice)) return;
      struck.push(`${voice}:${slot}`);
      raw.push({ at: start + slot * SLOT, voice, velocity });
    };
    for (const voice of Object.keys(groove) as DrumVoice[]) {
      const line = groove[voice] as string;
      // A pattern longer than the bar carries on where it left off, so two bars of two beats make one bar of four.
      const offset = line.length % slots === 0 ? (bar.index * slots) % line.length : 0;
      for (let s = 0; s < fillFrom; s++) strike(voice, s, strength(line.charAt((offset + s) % line.length)));
    }
    for (const voice of fillVoices) {
      const line = def.fill[voice] as string;
      for (let s = fillFrom; s < slots; s++) strike(voice, s, strength(line.charAt(skipped + s - fillFrom)));
    }
    if (bar.crash) raw.push({ at: start, voice: 'crash', velocity: bar.light ? 0.6 : 0.8 });
    if (def.ghost && !bar.light && slots === def.beats * 4) {
      for (const slot of def.ghost.slots) {
        // Both numbers are drawn whether or not the note is played, so one bar's luck does not shift the next bar's.
        const luck = rnd();
        const touch = rnd();
        if (luck < def.ghost.chance && slot < fillFrom && !struck.includes(`snare:${slot}`)) raw.push({ at: start + slot * SLOT, voice: 'snare', velocity: 0.15 + 0.08 * touch, ghost: true });
      }
    }

    // ---- bass
    const segs: Array<{ at: number; symbol: string | null }> = [{ at: 0, symbol: chordAt(start) }];
    for (const m of marks) {
      if (m.start <= start + EPS || m.start >= start + length - EPS) continue;
      if (m.symbol !== segs[segs.length - 1].symbol) segs.push({ at: m.start - start, symbol: m.symbol });
    }
    const symbol = segs.length === 1 ? segs[0].symbol : null;
    // Bars on the same chord are counted, so the bass can answer its own line on every second one. A new part starts the count again.
    sameFor = symbol !== null && symbol === held && bar.index > 0 ? sameFor + 1 : 0;
    held = symbol;
    // At the end the band lands on the last chord, so nothing leads away from it. With no ending, what follows is not known.
    const after = i < last ? tones(chordAt(score.measureStarts[i + 1])) : opts.ending ? tones(chordAt(start + length)) : null;
    const line = bassBar(
      bar.light ? def.bassLight : def.bass,
      def.beats,
      length,
      segs.map((sg) => ({ at: sg.at, tones: tones(sg.symbol) })),
      after ? after.root : null,
      sameFor % 2 === 1,
      scale,
    );
    for (const n of line) raw.push({ at: start + n.at, voice: 'bass', velocity: n.vel, midi: n.midi, len: n.len });
  }

  // ---- the count in: sticks on the counted beats of one full bar, and of the part of a pickup bar that comes before the pickup.
  let startBeat = 0;
  if (opts.countIn && full > EPS && pulse > EPS) {
    startBeat = pickup > 0 ? pickup - 2 * full : -full;
    for (let k = 0; startBeat + k * pulse < -EPS; k++) {
      const into = (k * pulse) % full;
      const one = into < EPS || full - into < EPS;
      raw.push({ at: startBeat + k * pulse, voice: 'stick', velocity: one ? 0.9 : 0.75 });
    }
  }

  // ---- the ending: everyone lands together on the first beat of one more bar, on the chord the song ended on.
  let endBeat = score.totalBeats;
  let final: Arrangement['final'] = null;
  if (opts.ending) {
    const at = score.totalBeats;
    const symbol = marks.length > 0 ? marks[marks.length - 1].symbol : null;
    const t = tones(symbol);
    raw.push({ at, voice: 'kick', velocity: 1 });
    raw.push({ at, voice: 'crash', velocity: 0.9 });
    if (t) raw.push({ at, voice: 'bass', velocity: 0.95, midi: t.root, len: 4 });
    if (symbol !== null) final = { beat: at, chord: symbol };
    endBeat = at + 2;
  }

  // Swing is counted from the bar lines, which a pickup of half a beat puts between the whole beats.
  const origin = first <= last ? score.measureStarts[first] : 0;
  const shift = origin - Math.floor(origin);
  const place = (beat: number) => swung(beat - shift, def.swing) + shift;

  const hits: BandHit[] = raw.map((h) => {
    // A few percent of give in every hit, as a hand has. Ghost notes were given their own touch above.
    const velocity = h.ghost ? Math.min(GHOST_TOP, h.velocity) : clamp(h.velocity * (1 + 0.04 * (2 * rnd() - 1)), 0.3, 1);
    const hit: BandHit = { beat: place(h.at), voice: h.voice, velocity };
    if (h.voice === 'bass' && h.midi !== undefined) {
      // Over a capo the guitar sounds higher, and the bass goes up with it, or an octave below that where it would climb out of reach.
      const lifted = h.midi + (score.capo ?? 0);
      hit.midi = clamp(lifted > BASS_HIGH ? lifted - 12 : lifted, BASS_LOW, BASS_HIGH);
      hit.beats = place(h.at + (h.len ?? 1)) - hit.beat;
    }
    return hit;
  });
  hits.sort((x, y) => x.beat - y.beat || ORDER.indexOf(x.voice) - ORDER.indexOf(y.voice) || (x.midi ?? 0) - (y.midi ?? 0));

  return { feel, hits, startBeat, endBeat, swing: def.swing, final };
}

// --------------------------------------------------------------- the sounds

const TAU = 2 * Math.PI;

/** Below this an iPad's speaker gives very little. The same figure the guitar's notes are levelled by. */
const SPEAKER_HZ = 190;
/** How far a sound that lives below the speaker's reach may be lifted to make up for it, so it does not boom through headphones. */
const LOW_LIFT_DB = 6;
/** The level the kick, the snare and the bass are each brought to, as a small speaker gives them, over their loudest tenth of a second. */
const BAND_LEVEL = 0.105;
/** No sound peaks above this at full strength, so several can land together before the limiter has work to do. */
const PEAK = 0.5;

/**
 * How loud each drum sits beside the kick, the snare and the bass, in
 * decibels, and the most it may peak at. The cymbals and the shaker are kept
 * well down: they sit where the guitar's pick is heard.
 */
const VOICE_LEVEL: Record<DrumVoice, { db: number; peak: number }> = {
  kick: { db: 0, peak: PEAK },
  snare: { db: 0, peak: PEAK },
  tom: { db: -1, peak: PEAK },
  rim: { db: -3, peak: 0.42 },
  stick: { db: 0, peak: 0.46 },
  hat: { db: -11, peak: 0.28 },
  openhat: { db: -10, peak: 0.28 },
  ride: { db: -11, peak: 0.28 },
  crash: { db: -6, peak: 0.32 },
  shaker: { db: -12, peak: 0.25 },
};

/** The brushed snare beside the struck one. It is only ever asked for softly, so it need not be far below. */
const BRUSH_DB = -2;

type FilterKind = 'lowpass' | 'highpass' | 'bandpass' | 'allpass';

/** One second order filter over a buffer, as Web Audio defines them. */
function filter(buf: Float32Array, rate: number, kind: FilterKind, freq: number, q = Math.SQRT1_2): void {
  const w = (TAU * Math.min(freq, rate * 0.45)) / rate;
  const c = Math.cos(w);
  const alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha;
  const b0 = (kind === 'lowpass' ? (1 - c) / 2 : kind === 'highpass' ? (1 + c) / 2 : kind === 'bandpass' ? alpha : 1 - alpha) / a0;
  const b1 = (kind === 'lowpass' ? 1 - c : kind === 'highpass' ? -(1 + c) : kind === 'bandpass' ? 0 : -2 * c) / a0;
  const b2 = (kind === 'lowpass' ? (1 - c) / 2 : kind === 'highpass' ? (1 + c) / 2 : kind === 'bandpass' ? -alpha : 1 + alpha) / a0;
  const a1 = (-2 * c) / a0;
  const a2 = (1 - alpha) / a0;
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < buf.length; i++) {
    const x = buf[i];
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    buf[i] = y;
  }
}

/** Noise, the same every time for the same seed. */
function hiss(n: number, seed: number): Float32Array {
  const rnd = mulberry32(seed);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = rnd() * 2 - 1;
  return out;
}

/** A struck skin: a tone whose pitch falls from `from` to `to` hertz as the skin settles, dying away with `ring`. */
function thump(out: Float32Array, rate: number, from: number, to: number, fall: number, ring: number, level: number): void {
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    phase += (TAU * (to + (from - to) * Math.exp(-t / fall))) / rate;
    out[i] += level * Math.sin(phase) * Math.exp(-t / ring);
  }
}

/** A short tone that dies away, for wood on wood and for the ping of a stick on a cymbal. */
function ping(out: Float32Array, rate: number, freq: number, ring: number, level: number): void {
  const n = Math.min(out.length, Math.round(ring * 9 * rate));
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    out[i] += level * Math.sin(TAU * freq * t) * Math.exp(-t / ring);
  }
}

/** Filtered noise that swells over `rise` seconds and dies away with `ring`: snare wires, a beater's click, a shaker. */
function burst(out: Float32Array, rate: number, seed: number, kind: FilterKind, freq: number, q: number, ring: number, level: number, rise = 0): void {
  const n = Math.min(out.length, Math.round((rise + ring * 9) * rate));
  const x = hiss(n, seed);
  filter(x, rate, kind, freq, q);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    out[i] += level * x[i] * (t < rise ? t / rise : Math.exp(-(t - rise) / ring));
  }
}

/**
 * The raw sound of struck metal: six square waves whose pitches share no
 * harmonics, the way the old drum machines made their cymbals. Filtered down
 * to its top end it is a shimmer with no note in it.
 */
function metal(n: number, rate: number, base: number): Float32Array {
  const out = new Float32Array(n);
  for (const ratio of [2, 3, 4.16, 5.43, 6.79, 8.21]) {
    const step = (base * ratio) / rate;
    let phase = 0;
    for (let i = 0; i < n; i++) {
      phase += step;
      if (phase >= 1) phase -= 1;
      out[i] += phase < 0.5 ? 1 / 6 : -1 / 6;
    }
  }
  return out;
}

function peakOf(buf: Float32Array): number {
  let p = 0;
  for (let i = 0; i < buf.length; i++) p = Math.max(p, Math.abs(buf[i]));
  return p;
}

/** The level of the loudest tenth of a second of a sound. */
function loudest(buf: Float32Array, rate: number): number {
  const span = Math.max(1, Math.min(buf.length, Math.round(0.1 * rate)));
  const hop = Math.max(1, Math.round(0.01 * rate));
  let sum = 0;
  for (let i = 0; i < span; i++) sum += buf[i] * buf[i];
  let best = sum;
  for (let at = hop; at + span <= buf.length; at += hop) {
    for (let i = at - hop; i < at; i++) sum += buf[i + span] * buf[i + span] - buf[i] * buf[i];
    best = Math.max(best, sum);
  }
  return Math.sqrt(Math.max(0, best) / span);
}

/**
 * How loud a sound is through a small speaker: its level above the speaker's
 * lower limit. A sound that is nearly all below that limit is lifted only so
 * far, as the guitar's low notes are.
 */
function heard(buf: Float32Array, rate: number): number {
  const top = buf.slice();
  filter(top, rate, 'highpass', SPEAKER_HZ, 0.6);
  return Math.max(loudest(top, rate), loudest(buf, rate) * Math.pow(10, -LOW_LIFT_DB / 20));
}

/** Bring a finished sound to its level, and take the click off both ends. */
function finish(out: Float32Array, rate: number, db: number, peak: number): Float32Array {
  const fadeIn = Math.min(out.length, Math.round(0.0008 * rate));
  for (let i = 0; i < fadeIn; i++) out[i] *= i / fadeIn;
  const fadeOut = Math.min(out.length, Math.round(0.02 * rate));
  for (let i = 0; i < fadeOut; i++) out[out.length - 1 - i] *= i / fadeOut;
  const level = heard(out, rate);
  const top = peakOf(out);
  if (level <= 0 || top <= 0) return out;
  const gain = Math.min((BAND_LEVEL * Math.pow(10, db / 20)) / level, peak / top);
  for (let i = 0; i < out.length; i++) out[i] *= gain;
  return out;
}

/** A cymbal of some kind: metal and air through a high filter, with a fast first decay and a slower wash. */
function cymbal(rate: number, seconds: number, base: number, seed: number, low: number, centre: number, first: number, wash: number, share: number): Float32Array {
  const n = Math.round(seconds * rate);
  const out = metal(n, rate, base);
  const air = hiss(n, seed);
  for (let i = 0; i < n; i++) out[i] = 0.6 * out[i] + 0.45 * air[i];
  filter(out, rate, 'bandpass', centre, 0.6);
  filter(out, rate, 'highpass', low, 0.8);
  filter(out, rate, 'highpass', low, 0.8);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    out[i] *= (1 - share) * Math.exp(-t / first) + share * Math.exp(-t / wash);
  }
  return out;
}

/**
 * One drum, as it sounds at full strength. `soft` asks for the snare played
 * with a brush. `take` picks one of two versions of the sounds that come
 * again and again, so a row of hats is not one sample repeated.
 */
export function drumSound(voice: Exclude<BandVoice, 'bass' | 'tune'>, sampleRate: number, opts: { soft?: boolean; take?: number } = {}): Float32Array {
  const rate = sampleRate;
  const take = (opts.take ?? 0) % 2;
  const blank = (seconds: number) => new Float32Array(Math.round(seconds * rate));
  const level = VOICE_LEVEL[voice];
  let out: Float32Array;
  if (voice === 'kick') {
    out = blank(0.45);
    // The body of the drum, which only headphones and big speakers give.
    thump(out, rate, 155, 50, 0.022, 0.09, 1);
    // The knock of the beater on the skin, which is the kick as a small speaker gives it.
    thump(out, rate, 390, 170, 0.02, 0.045, 0.95);
    for (let i = 0; i < out.length; i++) out[i] = Math.tanh(1.5 * out[i]);
    // And its click, which places the hit exactly.
    burst(out, rate, 11, 'bandpass', 3000, 1.2, 0.004, 0.8);
  } else if (voice === 'snare' && opts.soft) {
    // A brush: the wires and very little drum, with the stroke swept on and not struck.
    out = blank(0.26);
    burst(out, rate, 61 + take, 'bandpass', 2800, 0.6, 0.05, 1, 0.006);
    filter(out, rate, 'highpass', 900, 0.7);
    thump(out, rate, 215, 185, 0.012, 0.04, 0.2);
    for (let i = 0; i < out.length; i++) out[i] = Math.tanh(2.2 * out[i]);
  } else if (voice === 'snare') {
    // The wires under the drum, kept to the range between the guitar's chords and the cymbals.
    out = blank(0.32);
    burst(out, rate, 21 + take, 'highpass', 1500, 0.7, 0.065, 0.9);
    filter(out, rate, 'lowpass', 7000, 0.7);
    // The skin, and the crack of the stick.
    thump(out, rate, 235, 185, 0.012, 0.055, 0.55);
    thump(out, rate, 400, 335, 0.01, 0.035, 0.3);
    burst(out, rate, 41 + take, 'bandpass', 4200, 0.8, 0.012, 0.45);
    for (let i = 0; i < out.length; i++) out[i] = Math.tanh(1.4 * out[i]);
  } else if (voice === 'tom') {
    out = blank(0.5);
    thump(out, rate, 215, 150, 0.03, 0.13, 1);
    thump(out, rate, 345, 245, 0.02, 0.05, 0.4);
    for (let i = 0; i < out.length; i++) out[i] = Math.tanh(1.3 * out[i]);
    burst(out, rate, 31, 'bandpass', 2500, 1, 0.005, 0.3);
  } else if (voice === 'rim') {
    // A stick laid across the snare and tapped on its rim: wood, with a little of the shell under it.
    out = blank(0.11);
    ping(out, rate, 1700, 0.01, 1);
    ping(out, rate, 2550, 0.005, 0.3);
    ping(out, rate, 480, 0.022, 0.55);
    burst(out, rate, 51, 'bandpass', 3000, 1, 0.003, 0.4);
  } else if (voice === 'stick') {
    // Two sticks struck together to count the band in. Brighter than the rim, with no drum in it.
    out = blank(0.08);
    ping(out, rate, 2050, 0.012, 1);
    ping(out, rate, 3100, 0.007, 0.5);
    ping(out, rate, 1180, 0.015, 0.35);
    burst(out, rate, 53, 'highpass', 2500, 0.7, 0.002, 0.4);
  } else if (voice === 'hat') {
    out = cymbal(rate, 0.07, 40, 71 + take, 5500, 8000, 0.012, 0.012, 0);
  } else if (voice === 'openhat') {
    out = cymbal(rate, 0.5, 40, 73, 5200, 7800, 0.03, 0.11, 0.7);
  } else if (voice === 'ride') {
    // The ping of the stick and a short wash. A real ride rings for seconds, which would fill the space the guitar needs.
    out = cymbal(rate, 0.9, 54.3, 75, 4500, 6800, 0.04, 0.26, 0.4);
    ping(out, rate, 5300, 0.05, 0.03);
  } else if (voice === 'crash') {
    out = cymbal(rate, 2.2, 47, 77, 3500, 7500, 0.09, 0.55, 0.4);
  } else {
    // A shaker: the beads slide before they land, so the sound swells and stops.
    out = blank(0.14);
    burst(out, rate, 81 + take, 'bandpass', 6000, 0.9, 0.028, 1, 0.012);
    filter(out, rate, 'highpass', 4000, 0.7);
  }
  return finish(out, rate, voice === 'snare' && opts.soft ? BRUSH_DB : level.db, level.peak);
}

/**
 * One bass note, as it sounds at full strength. It is the guitar's plucked
 * string at bass pitch, plucked near the bridge with a hard snap, which puts
 * as much into the second and third harmonics as into the note itself. A
 * little uneven drive adds to them, the top is let die away quickly as it
 * does on the flat strings of an old bass, and the range where a small
 * speaker begins to work is lifted. What is left is a round, short note
 * whose pitch can be heard without its bottom octave.
 */
export function bassSound(midi: number, sampleRate: number): Float32Array {
  const rate = sampleRate;
  const out = pluck(midi, rate, { velocity: 0.9, position: 0.11, snap: 0.8, seconds: 3.2, decay: 5.5, seed: 900 + midi });
  const DRIVE = 2.6;
  const top = peakOf(out) || 1;
  const bias = 0.12;
  const rest = Math.tanh(DRIVE * bias);
  for (let i = 0; i < out.length; i++) out[i] = Math.tanh(DRIVE * (out[i] / top + bias)) - rest;
  filter(out, rate, 'highpass', 40, 0.7);
  const dark = out.slice();
  filter(dark, rate, 'lowpass', 650, 0.7);
  filter(out, rate, 'lowpass', 2400, 0.7);
  for (let i = 0; i < out.length; i++) out[i] = dark[i] + (out[i] - dark[i]) * Math.exp(-i / rate / 0.28);
  Biquad.lowshelf(rate, 120, -5).process(out);
  Biquad.peaking(rate, 320, 0.7, 6).process(out);
  for (const hz of [70, 130, 240, 440]) filter(out, rate, 'allpass', hz, 0.7);
  return finish(out, rate, 0, PEAK);
}

/**
 * A recorded sound brought to the same level as the made one it stands in
 * for, so a song sounds as loud with either. The bass is shaped a little on
 * the way: less of the bottom octave, which a small speaker cannot give, and
 * more of the range just above it, where its notes can still be told apart.
 */
export function levelled(name: string, data: Float32Array, rate: number): Float32Array {
  const out = data.slice();
  const voice = name.split(':')[0];
  if (voice === 'bass') {
    const top = peakOf(out) || 1;
    for (let i = 0; i < out.length; i++) out[i] = Math.tanh((1.6 * out[i]) / top);
    Biquad.lowshelf(rate, 110, -4).process(out);
    Biquad.peaking(rate, 300, 0.7, 6).process(out);
    return finish(out, rate, -1.5, PEAK);
  }
  // Nothing listens while the band plays, so the cymbals can sit where they do on a record. A real snare and kick are given back some of the edge that the room took off.
  if (voice === 'snare') Biquad.peaking(rate, 5500, 0.5, 5).process(out);
  if (voice === 'snare' || voice.startsWith('tom')) {
    // The very tip of a stick stroke is rounded off, as tape did, and leaves room for the drum itself.
    const top = peakOf(out) || 1;
    for (let i = 0; i < out.length; i++) out[i] = Math.tanh((2.2 * out[i]) / top);
  }
  if (voice === 'kick') {
    // The knock of a real kick is brought up beside its boom, and rounded off, so a small speaker gives it too.
    Biquad.lowshelf(rate, 95, -6).process(out);
    Biquad.peaking(rate, 260, 0.6, 7).process(out);
    Biquad.peaking(rate, 3200, 0.6, 5).process(out);
    const top = peakOf(out) || 1;
    for (let i = 0; i < out.length; i++) out[i] = Math.tanh((2 * out[i]) / top);
  }
  const as = RECORDED_AS[voice] ?? { voice: voice as DrumVoice, db: 0 };
  const level = VOICE_LEVEL[as.voice];
  return finish(out, rate, level.db + as.db, as.db > 0 ? 0.45 : level.peak);
}

/** Which made sound sets the level of each recorded one, and how far from it to sit, in decibels. */
const RECORDED_AS: Record<string, { voice: DrumVoice; db: number }> = {
  tom1: { voice: 'tom', db: 0 },
  tom2: { voice: 'tom', db: 0 },
  tom3: { voice: 'tom', db: 0 },
  brush: { voice: 'snare', db: BRUSH_DB },
  hat: { voice: 'hat', db: 5 },
  brushhat: { voice: 'hat', db: 3 },
  openhat: { voice: 'openhat', db: 4 },
  foot: { voice: 'hat', db: 2 },
  ride: { voice: 'ride', db: 5 },
  bell: { voice: 'ride', db: 5 },
  crash: { voice: 'crash', db: 3 },
};

/** Seconds a note of the tune can be held. Longer than any note in the songbook lasts at the slowest speed the band plays. */
const TUNE_SECONDS = 6;

/**
 * One note of the tune, held. A soft wooden pipe: mostly the note itself,
 * a few quiet harmonics, a breath at the start, and a vibrato that comes in
 * once the note has settled, as a singer's does. It is nothing like a guitar
 * on purpose, so the tune is never taken for the learner's part. It is gentle
 * rather than bright, for ears that no longer hear the top of a sound, and
 * low notes are given more harmonics, since an iPad gives little of the note
 * itself down there.
 */
export function tuneSound(midi: number, sampleRate: number): Float32Array {
  const rate = sampleRate;
  const n = Math.round(TUNE_SECONDS * rate);
  const out = new Float32Array(n);
  const freq = 440 * Math.pow(2, (midi - 69) / 12);
  // From the E on the top string down, more of the sound goes into the harmonics a small speaker can give.
  const low = clamp((330 - freq) / 170, 0, 1);
  const harmonics = [1, 0.3 + 0.35 * low, 0.16 + 0.24 * low, 0.05 + 0.13 * low, 0.03 + 0.07 * low, 0.012 + 0.04 * low];
  // One turn of the wave is worked out once and read round and round, so a note takes a few thousandths of a second to make.
  const TURN = 2048;
  const wave = new Float32Array(TURN + 1);
  for (let i = 0; i <= TURN; i++) harmonics.forEach((h, k) => (wave[i] += h * Math.sin((TAU * (k + 1) * i) / TURN + k * 0.9)));
  const perCent = Math.LN2 / 1200;
  const drift = mulberry32(1300 + midi);
  let wander = 0;
  let toward = 0;
  let at = 0;
  let scoop = -18;
  let settle = 0.22;
  const scoopFall = Math.exp(-1 / (0.035 * rate));
  const settleFall = Math.exp(-1 / (1.6 * rate));
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    if (i % 2048 === 0) toward = drift() * 2 - 1;
    wander += (toward - wander) * 0.0004;
    // The note is reached from just under it, and the vibrato waits until it has been held a while.
    const depth = t < 0.32 ? 0 : Math.min(1, (t - 0.32) / 0.6);
    const sway = depth > 0 ? depth * Math.sin(TAU * 5.1 * t) : 0;
    at += (TURN * freq * (1 + (scoop + 11 * sway + 2.5 * wander) * perCent)) / rate;
    if (at >= TURN) at -= TURN;
    const k = at | 0;
    const x = wave[k] + (wave[k + 1] - wave[k]) * (at - k);
    const rise = t < 0.05 ? 0.5 - 0.5 * Math.cos((Math.PI * t) / 0.05) : 1;
    out[i] = x * (1 + 0.06 * sway) * rise * (0.78 + settle);
    scoop *= scoopFall;
    settle *= settleFall;
  }
  // The breath: a puff as the note is started, and a very little of it all the way through.
  const air = hiss(n, 1700 + midi);
  filter(air, rate, 'bandpass', Math.min(2 * freq, 3000), 1.1);
  const loud = peakOf(air) || 1;
  let puff = 0.16;
  const puffFall = Math.exp(-1 / (0.03 * rate));
  for (let i = 0; i < n; i++) {
    out[i] += (air[i] / loud) * (puff + 0.012) * Math.min(1, i / (0.008 * rate));
    puff *= puffFall;
  }
  filter(out, rate, 'lowpass', 5200, 0.7);
  return finish(out, rate, TUNE_DB, PEAK);
}

/** The tune sits a little above the bass and the backbeat, since it is what the song is known by. */
const TUNE_DB = 0.5;

// ----------------------------------------------------------------- playing

/** A sound that has been started and has not ended. */
interface Ringing {
  source: AudioBufferSourceNode;
  gain: GainNode;
}

/** Velocity sets level on a curve, as on the guitar: soft hits are clearly softer, hard ones only a little louder. */
const VELOCITY_CURVE = 1.5;
/** A snare at or below this strength is played with the brush. It falls between the strengths the patterns use, so the small give in each hit never moves one across it. */
const BRUSH_BELOW = 0.65;
/** Sounds that come again and again are made twice over, and the two are played in turn. */
const TWO_TAKES: BandVoice[] = ['hat', 'shaker', 'snare'];
/** The order the sounds are made ready in: what the first bar needs first. */
const KIT_ORDER = [
  ...['kick:1', 'kick:2', 'kick:0', 'hat:1', 'hat:2', 'snare:2', 'snare:3', 'snare:1', 'brush:1', 'brush:2', 'brush:3', 'brush:0', 'rim:1', 'crash:1', 'hat:0', 'hat:3'],
  ...[36, 34, 32, 39, 41, 43, 30, 28, 48].map((n) => `bass:${n}`),
  ...['ride:1', 'ride:2', 'ride:0', 'ride:3', 'snare:4', 'rim:0', 'rim:2', 'crash:0', 'crash:2', 'openhat:0', 'openhat:1', 'tom1:1', 'tom2:1', 'tom3:1', 'tom1:0', 'tom2:0', 'tom3:0'],
];
const WARM_ORDER = ['stick:0', 'kick:0', 'hat:0', 'hat:1', 'snare:0', 'snare:1', 'rim:0', 'crash:0', 'brush:0', 'brush:1', 'shaker:0', 'shaker:1', 'ride:0', 'tom:0', 'openhat:0'];

class BandPlayer {
  /** The sound engine the kept sounds were made for. They are made again if it is ever replaced. */
  private ctx: AudioContext | null = null;
  private sounds = new Map<string, AudioBuffer>();
  /** Everything the band plays goes through this one gain, so all of it can be faded at once. */
  private bus: GainNode | null = null;
  private busInto: AudioNode | null = null;
  private ringing: Ringing[] = [];
  private openHats: Ringing[] = [];
  private bassNote: Ringing | null = null;
  private tuneNote: Ringing | null = null;
  private turns = 0;
  private queue: string[] = [];
  private pumping = false;
  private warmed = false;
  private lastTom = -10;
  private fill = 0;
  /** The recorded instruments, once they have been read. */
  private kit: Kit | null = null;

  private context(): AudioContext | null {
    const ctx = guitar.ctx;
    if (ctx !== this.ctx) {
      this.ctx = ctx;
      this.sounds.clear();
      this.bus = null;
      this.busInto = null;
      this.ringing = [];
      this.openHats = [];
      this.bassNote = null;
      this.tuneNote = null;
      this.queue = [];
      this.warmed = false;
    }
    return ctx;
  }

  private output(ctx: AudioContext): GainNode | null {
    const into = guitar.bandInput;
    if (!into) return null;
    if (!this.bus || this.busInto !== into) {
      this.bus = ctx.createGain();
      this.bus.connect(into);
      this.busInto = into;
    }
    return this.bus;
  }

  /** A sound by its name, made the first time it is asked for and kept. */
  private sound(ctx: AudioContext, key: string): AudioBuffer | null {
    const had = this.sounds.get(key);
    if (had) return had;
    if (key.startsWith('kit:')) {
      const rec = this.kit?.get(key.slice(4));
      if (!rec) return null;
      const made = ctx.createBuffer(1, rec.data.length, rec.rate);
      made.copyToChannel(levelled(key.slice(4), rec.data, rec.rate) as Float32Array<ArrayBuffer>, 0);
      this.sounds.set(key, made);
      return made;
    }
    const [name, which] = key.split(':');
    const n = parseInt(which, 10) || 0;
    const rate = ctx.sampleRate;
    const data = name === 'bass' ? bassSound(n, rate) : name === 'tune' ? tuneSound(n, rate) : name === 'brush' ? drumSound('snare', rate, { soft: true, take: n }) : drumSound(name as DrumVoice, rate, { take: n });
    if (data.length === 0) return null;
    const buf = ctx.createBuffer(1, data.length, rate);
    buf.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
    this.sounds.set(key, buf);
    return buf;
  }

  /** Make sounds ready one at a time with a pause between, so the screen never stalls. Sounds asked for by name go to the front. */
  need(keys: string[]): void {
    if (!this.context()) return;
    const wanted = keys.filter((k) => !this.sounds.has(k));
    this.queue = wanted.concat(this.queue.filter((k) => !wanted.includes(k)));
    if (this.pumping || this.queue.length === 0) return;
    this.pumping = true;
    const step = () => {
      const ctx = this.context();
      const key = this.queue.shift();
      if (!ctx || key === undefined) {
        this.pumping = false;
        return;
      }
      try {
        this.sound(ctx, key);
      } catch {
        /* it will be made when it is first played */
      }
      setTimeout(step, 12);
    };
    setTimeout(step, 20);
  }

  /** Get every drum and the whole range of the bass ready ahead of time, so the first bar is not late. */
  warm(): void {
    if (!this.context() || this.warmed) return;
    this.warmed = true;
    const keys = WARM_ORDER.slice();
    for (let midi = ROOT_FROM; midi <= BASS_HIGH; midi++) keys.push(`bass:${midi}`);
    for (let midi = BASS_LOW; midi < ROOT_FROM; midi++) keys.push(`bass:${midi}`);
    void loadKit().then((kit) => {
      this.kit = kit;
      if (!kit) {
        this.need(keys);
        return;
      }
      // What was not recorded is still made here: the count in, and the shaker.
      this.need(KIT_ORDER.filter((name) => kit.has(name)).map((name) => `kit:${name}`).concat(keys.filter((k) => /^(stick|shaker)/.test(k))));
    });
  }

  /** The recording for a hit, and how fast to play it, or null to use a made sound. */
  private recorded(voice: BandVoice, velocity: number, midi: number | undefined, turn: number): { key: string; speed: number } | null {
    const { kit } = this;
    if (!kit) return null;
    if (voice === 'bass') {
      const note = bassFor(kit, midi as number);
      return note && { key: `kit:${note.name}`, speed: note.speed };
    }
    const name = layerFor(voice === 'snare' && velocity <= BRUSH_BELOW ? 'brush' : voice, velocity, turn);
    return name !== null && kit.has(name) ? { key: `kit:${name}`, speed: 1 } : null;
  }

  /** Which drum of the fill this is: hits close together go down the kit, and a new fill starts from the top. */
  private tomTurn(when: number): number {
    this.fill = when - this.lastTom < 0.8 && when >= this.lastTom ? this.fill + 1 : 0;
    this.lastTom = when;
    return Math.min(2, this.fill);
  }

  /** Let a sound go quickly, as a hand on a string or a closing hat does. */
  private damp(r: Ringing, when: number, quick: number): void {
    try {
      r.gain.gain.cancelScheduledValues(when);
      r.gain.gain.setTargetAtTime(0, when, quick);
      r.source.stop(when + quick * 8);
    } catch {
      /* already stopped */
    }
  }

  /**
   * Play one hit at an audio time. `midi` and `seconds` are for the bass and
   * the tune: the note, and how long it is held before it is let go.
   */
  play(voice: BandVoice, when: number, velocity: number, midi?: number, seconds?: number): void {
    const ctx = this.context();
    if (!ctx) return;
    const bus = this.output(ctx);
    if (!bus) return;
    const v = clamp(velocity, 0, 1);
    if (!(v > 0)) return;
    const pitched = voice === 'bass' || voice === 'tune';
    if (pitched && (midi === undefined || !Number.isFinite(midi))) return;
    const turn = this.turns++;
    const take = TWO_TAKES.includes(voice) ? turn % 2 : 0;
    const key = voice === 'bass' ? `bass:${clamp(Math.round(midi as number), 16, 72)}` : voice === 'tune' ? `tune:${clamp(Math.round(midi as number), 48, 96)}` : voice === 'snare' && v <= BRUSH_BELOW ? `brush:${take}` : `${voice}:${take}`;
    const rec = this.recorded(voice, v, midi === undefined ? undefined : Math.round(midi), voice === 'tom' ? this.tomTurn(when) : turn);
    const buf = (rec && this.sound(ctx, rec.key)) ?? this.sound(ctx, key);
    if (!buf) return;
    const t = Math.max(when, ctx.currentTime);
    const source = ctx.createBufferSource();
    source.buffer = buf;
    const speed = rec && this.sounds.get(rec.key) === buf ? rec.speed : 1;
    if (speed !== 1) source.playbackRate.value = speed;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Math.pow(v, VELOCITY_CURVE), t);
    source.connect(gain);
    gain.connect(bus);
    const ring: Ringing = { source, gain };

    if (voice === 'hat' || voice === 'openhat') {
      // A hat that is struck again, or closed, stops ringing.
      for (const open of this.openHats) this.damp(open, t, 0.008);
      this.openHats = voice === 'openhat' ? [ring] : [];
    }
    if (voice === 'bass') {
      // One string, one note: a new note stops the one before it.
      if (this.bassNote) this.damp(this.bassNote, t, 0.012);
      this.bassNote = ring;
    }
    if (voice === 'tune') {
      // One voice too. The note before gives way gently, so the line is joined up as a singer joins it.
      if (this.tuneNote) this.damp(this.tuneNote, t, 0.022);
      this.tuneNote = ring;
    }
    source.start(t);
    bandBus.emit({ voice, when: t, velocity: v, midi });
    if (pitched && seconds !== undefined && Number.isFinite(seconds)) {
      const hold = Math.max(0.04, seconds);
      if (hold < buf.duration / speed - 0.15) {
        gain.gain.setTargetAtTime(0, t + hold, voice === 'tune' ? 0.045 : 0.03);
        source.stop(t + hold + (voice === 'tune' ? 0.4 : 0.25));
      }
    }
    this.ringing.push(ring);
    source.onended = () => {
      try {
        gain.disconnect();
      } catch {
        /* gone */
      }
      const i = this.ringing.indexOf(ring);
      if (i >= 0) this.ringing.splice(i, 1);
      if (this.bassNote === ring) this.bassNote = null;
      if (this.tuneNote === ring) this.tuneNote = null;
      const h = this.openHats.indexOf(ring);
      if (h >= 0) this.openHats.splice(h, 1);
    };
  }

  /**
   * Silence the band with a short fade. Hits already handed over for the next
   * instant are silenced too, since they were sent through the same gain,
   * and what is played after this goes through a new one.
   */
  stop(): void {
    const ctx = this.ctx;
    const bus = this.bus;
    const ringing = this.ringing;
    this.bus = null;
    this.busInto = null;
    this.ringing = [];
    this.openHats = [];
    this.bassNote = null;
    this.tuneNote = null;
    if (!ctx || !bus) return;
    const now = ctx.currentTime;
    try {
      bus.gain.cancelScheduledValues(now);
      bus.gain.setTargetAtTime(0, now, 0.02);
    } catch {
      /* nothing to fade */
    }
    for (const r of ringing) {
      try {
        r.source.stop(now + 0.15);
      } catch {
        /* already stopped */
      }
    }
    setTimeout(() => {
      try {
        bus.disconnect();
      } catch {
        /* gone */
      }
    }, 400);
  }
}

/** A sound of the band on its way, for whatever draws the band to move with it. */
export interface BandPulse {
  voice: BandVoice | 'guitar';
  /** On the sound engine's clock. It may be a moment ahead. */
  when: number;
  velocity: number;
  midi?: number;
}

export const bandBus = new Emitter<BandPulse>();

const player = new BandPlayer();

/** The band's sounds. `play` does nothing until the sound engine has started. */
export const band: { play(voice: BandVoice, when: number, velocity: number, midi?: number, seconds?: number): void; stop(): void; warm(): void } = player;

/**
 * A song's tune for the band to sing over the chords, as events for a
 * Transport. Beats are counted from the first full bar, so a tune that starts
 * with a few notes ahead of it comes in during the count. A tune written low
 * is taken up an octave, to where a small speaker and a voice both sit.
 */
export function tuneEvents(tune: Score, secondsPerBeat: number, lean: (beat: number) => number = (beat) => beat): TimedEvent[] {
  const notes = tune.steps.flatMap((st) => st.notes.slice(0, 1).map((n) => ({ beat: st.start - tune.pickup, midi: Math.max(...st.notes.map((x) => x.midi)), beats: n.dur })));
  if (notes.length === 0) return [];
  const middle = notes.reduce((a, n) => a + n.midi * n.beats, 0) / notes.reduce((a, n) => a + n.beats, 0);
  const up = middle < 62 ? 12 : 0;
  player.need(Array.from(new Set(notes.map((n) => `tune:${n.midi + up}`))));
  return notes.map((n) => {
    const at = lean(n.beat);
    return { beat: at, run: (when: number) => player.play('tune', when, 0.92, n.midi + up, (lean(n.beat + n.beats) - at) * secondsPerBeat * 0.97) };
  });
}

/** One event for each hit of an arrangement, for a Transport. A bass note's length in beats becomes seconds at the tempo given. */
export function bandEvents(arr: Arrangement, secondsPerBeat: number): TimedEvent[] {
  // The bass notes this arrangement uses are made ready first, while the count in plays.
  const notes: string[] = [];
  for (const h of arr.hits) if (h.voice === 'bass' && h.midi !== undefined && !notes.includes(`bass:${h.midi}`)) notes.push(`bass:${h.midi}`);
  player.need(notes);
  return arr.hits.map((h) => ({
    beat: h.beat,
    run: (when: number) => player.play(h.voice, when, h.velocity, h.midi, h.beats !== undefined ? h.beats * secondsPerBeat : undefined),
  }));
}
