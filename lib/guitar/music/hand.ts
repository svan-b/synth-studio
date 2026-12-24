/**
 * A hand on the neck, worked out for any chord.
 *
 * The neck stands up as it does in a chord picture, so the hand comes in from
 * the side of the thin strings, with the first finger nearest the nut. What a
 * chord picture cannot say, this can: that two fingers in one fret do not
 * stand side by side but one behind the other, that a tip belongs just behind
 * the fret wire, and which finger reaches over which.
 *
 * Lengths are in the space between two strings. Across, 0 is the low E string
 * and 5 the high one. Down the neck, 0 is the nut, or the top of the picture
 * where it starts further up.
 */

import { anchorFingers, fretSpan, slidesBy, type Shape } from './chords';
import { STRINGS, STRING_NAME, type StringNo } from './theory';

/** The length of a fret. On a real neck it is longer still, and a picture that long would not fit beside anything. */
export const FRET = 1.9;
/** How far apart the fingers are where they leave the hand, and how far from the neck that is. */
const GAP = 1.0;
export const KNUCKLES = 6.55;
/** Where the tip of a finger rests that has nothing to hold: beside the neck, clear of every string. */
const RESTING = 5.78;
/** Half the thickness of a finger at the hand and at its tip. */
export const THICK = 0.57;
const TIP = 0.46;

export interface Finger {
  n: 1 | 2 | 3 | 4;
  /** 1 on its string, 0 at rest beside the neck, and between the two on the way. */
  down: number;
  /** 1 where it lies flat across several strings. */
  flat: number;
  /** Where the tip is. */
  x: number;
  y: number;
  string: StringNo | null;
  fret: number | null;
}

export interface Hand {
  fingers: Finger[];
  /** The middle of the hand, down the neck. */
  y: number;
}

/** Where in a fret the tips go, nearest the nut first, when so many fingers share it. */
const SHARE: Record<number, number[]> = { 1: [0.66], 2: [0.44, 0.8], 3: [0.28, 0.55, 0.82], 4: [0.2, 0.42, 0.64, 0.86] };

/** The frets a picture of these shapes has to show: the first of them, and how many. */
export function fretsFor(shapes: Shape[]): { base: number; frets: number } {
  const spans = shapes.map(fretSpan);
  const high = Math.max(...spans.map((s) => s.high));
  const base = high <= 4 ? 1 : Math.min(...spans.map((s) => s.low));
  return { base, frets: Math.max(4, high - base + 1) };
}

/** The hand holding a shape, in a picture that starts at fret `base`. */
export function handOn(shape: Shape, base = fretsFor([shape]).base): Hand {
  const fingers: Finger[] = [];
  for (const n of [1, 2, 3, 4] as const) {
    const at = STRINGS.map((s, i) => ({ s, i, f: shape.frets[i] })).filter((p) => shape.fingers[p.i] === n && p.f !== null && p.f > 0);
    if (at.length === 0) {
      fingers.push({ n, down: 0, flat: 0, x: RESTING, y: 0, string: null, fret: null });
      continue;
    }
    // A finger over more than one string lies flat, and reaches a little past the last of them.
    const flat = at.length > 1 || shape.barre?.finger === n;
    const reach = shape.barre?.finger === n ? Math.min(STRINGS.indexOf(shape.barre.from), STRINGS.indexOf(shape.barre.to)) : at[0].i;
    fingers.push({ n, down: 1, flat: flat ? 1 : 0, x: flat ? reach - 0.32 : at[0].i, y: at[0].f as number, string: at[0].s, fret: at[0].f });
  }
  const down = fingers.filter((f) => f.down === 1);
  for (const fret of Array.from(new Set(down.map((f) => f.fret as number)))) {
    const here = down.filter((f) => f.fret === fret);
    here.forEach((f, k) => {
      f.y = (fret - base + SHARE[here.length][k]) * FRET;
    });
  }
  // The hand sits where its fingers reach their strings with the least stretching. A flat finger is the hardest to bend, so it counts for most.
  let sum = 0;
  let of = 0;
  for (const f of down) {
    const w = f.flat ? 3 : 1;
    sum += w * (f.y - (f.n - 2.5) * GAP);
    of += w;
  }
  const y = Math.max(1.5 * GAP + 0.1, of > 0 ? sum / of : FRET + 1.5 * GAP);
  for (const f of fingers) if (f.down === 0) f.y = y + (f.n - 2.5) * GAP;
  return { fingers, y };
}

/** Where a finger leaves the hand. */
export function knuckle(hand: { y: number }, n: number): [number, number] {
  return [KNUCKLES, hand.y + (n - 2.5) * GAP];
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Starts and stops gently. */
const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

export interface Moving extends Finger {
  /** How far it is off the neck, 0 to 1. */
  lift: number;
}

/**
 * The hand part of the way from one chord to another. `t` goes from 0 to 1.
 * A finger that holds the same place in both does not stir. The others come
 * off together, travel close to the strings and land together.
 */
export function between(a: Hand, b: Hand, t: number): { fingers: Moving[]; y: number } {
  const e = ease(t);
  return {
    y: mix(a.y, b.y, e),
    fingers: a.fingers.map((p, i) => {
      const q = b.fingers[i];
      const stays = p.down === 1 && q.down === 1 && p.string === q.string && p.fret === q.fret && p.flat === q.flat;
      const lift = stays || (p.down === 0 && q.down === 0) ? 0 : Math.sin(Math.PI * e);
      return { ...(t < 0.5 ? p : q), down: mix(p.down, q.down, e), flat: mix(p.flat, q.flat, e), x: mix(p.x, q.x, e) + 0.35 * lift, y: mix(p.y, q.y, e), lift };
    }),
  };
}

/** The hand as it is, with nothing on the move. */
export const resting = (h: Hand): { fingers: Moving[]; y: number } => ({ y: h.y, fingers: h.fingers.map((f) => ({ ...f, lift: 0 })) });

/** The hand putting its fingers down one at a time, lowest number first. `t` counts fingers: at 1.5 the first is down and the second half way. */
export function building(hand: Hand, t: number): { fingers: Moving[]; y: number } {
  let k = 0;
  return {
    y: hand.y,
    fingers: hand.fingers.map((f) => {
      if (f.down === 0) return { ...f, lift: 0 };
      const e = ease(t - k);
      k++;
      const rest = hand.y + (f.n - 2.5) * GAP;
      return { ...f, down: e, x: mix(RESTING, f.x, e), y: mix(rest, f.y, e), lift: Math.sin(Math.PI * e) };
    }),
  };
}

const at = (n: number) => +n.toFixed(3);

/**
 * The outline of a finger from the hand to its tip, open at the hand. It is a
 * little thicker at its joints and bends a little toward the nut, as a finger
 * does that reaches over the neck. `mirror` turns it round for a left handed neck.
 */
export function fingerPath(from: [number, number], f: Pick<Moving, 'x' | 'y' | 'flat' | 'lift'>, across: (x: number) => number = (x) => x): string {
  const [kx, ky] = from;
  const dx = f.x - kx;
  const dy = f.y - ky;
  const long = Math.hypot(dx, dy) || 1;
  const nx = -dy / long;
  const ny = dx / long;
  // Toward the nut is up.
  const up = ny < 0 ? 1 : -1;
  const bow = (1 - f.flat) * 0.045 * long * up;
  const swell = 1 + 0.1 * f.lift;
  const half = (t: number) => swell * (mix(THICK, TIP, t) + (long > 2 ? 0.035 * (Math.exp(-(((t - 0.42) / 0.07) ** 2)) + Math.exp(-(((t - 0.74) / 0.06) ** 2))) : 0));
  const N = 18;
  const one: string[] = [];
  const other: string[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const b = bow * Math.sin(Math.PI * t);
    const cx = kx + dx * t + nx * b;
    const cy = ky + dy * t + ny * b;
    const w = half(t);
    one.push(`${at(across(cx + nx * w * up))} ${at(cy + ny * w * up)}`);
    other.push(`${at(across(cx - nx * w * up))} ${at(cy - ny * w * up)}`);
  }
  const r = at(half(1));
  // Round the tip the short way about, whichever way the picture faces.
  const turned = across(1) < across(0);
  return `M${one.join('L')}A${r} ${r} 0 0 ${turned ? 1 : 0} ${other.reverse().join('L')}`;
}

/** The back of the hand, from the knuckles to the wrist, as a line round it. The wrist is narrower than the hand. */
export function palmPath(y: number, across: (x: number) => number = (x) => x): string {
  const top = y - 1.5 * GAP - THICK;
  const low = y + 1.5 * GAP + THICK;
  const p = (x: number, v: number) => `${at(across(x))} ${at(v)}`;
  const k = KNUCKLES;
  return `M${p(k, top)}C${p(k + 0.75, top - 0.05)} ${p(k + 1.15, top + 0.42)} ${p(k + 2.1, top + 0.66)}L${p(k + 2.1, low - 0.66)}C${p(k + 1.15, low - 0.42)} ${p(k + 0.75, low + 0.05)} ${p(k, low)}Z`;
}

// ------------------------------------------------------------ what the hand does, in words

const NAMES = ['', 'first', 'second', 'third', 'little'];
const FRETS = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh'];
const COUNTS = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
const listOf = (ns: number[]) => {
  const w = ns.map((n) => NAMES[n]);
  return w.length < 2 ? w.join('') : `${w.slice(0, -1).join(', ')} and ${w[w.length - 1]}`;
};
const fingersOf = (ns: number[]) => `${listOf(ns)} ${ns.length === 1 ? 'finger' : 'fingers'}`;

/** Which finger is where: its number, its string and its fret. A finger that lies flat is given once, at its thickest string. */
function places(s: Shape): Map<number, { string: StringNo; fret: number }> {
  const out = new Map<number, { string: StringNo; fret: number }>();
  STRINGS.forEach((string, i) => {
    const n = s.fingers[i];
    const fret = s.frets[i];
    if (n && fret && !out.has(n)) out.set(n, { string, fret });
  });
  return out;
}

/** A finger named without the word: "the third", but "the little finger". */
const alone = (n: number): string => (n === 4 ? 'little finger' : NAMES[n]);

/**
 * What a teacher would say about going from one chord to another: which
 * fingers stay, or that the whole shape moves over, or which finger slides
 * along its string or keeps to its fret. Null when nothing links the two.
 */
export function changeWords(a: Shape, b: Shape): string | null {
  const what = linkWords(a, b);
  return what && `From ${a.chord} to ${b.chord}, ${what}`;
}

/** The same without the names of the chords. They stand in a clause of their own, since the voice says the two apart. */
function linkWords(a: Shape, b: Shape): string | null {
  const from = places(a);
  const to = places(b);
  if (to.size === 0) return from.size === 0 ? null : `just lift your ${fingersOf(Array.from(from.keys()).sort())}.`;
  const along = slidesBy(a, b);
  if (along !== 0 && to.size > 1) return `the whole hand slides ${along > 0 ? 'up' : 'down'} ${Math.abs(along) === 1 ? 'one fret' : `${COUNTS[Math.abs(along)] ?? Math.abs(along)} frets`}, and nothing else changes. Ease off as you go, and press again when you are there.`;
  const stay = Array.from(new Set(anchorFingers(a, b).map((k) => k.finger))).sort();
  const move = Array.from(to.keys())
    .filter((n) => !stay.includes(n))
    .sort();
  // A finger that keeps its string but goes from its tip to lying flat, or comes up again, has something to do all the same.
  // One that lies flat in both does not, however many of the strings under it are left to it.
  const over = (s: Shape, n: number) => s.fingers.filter((f) => f === n).length;
  const flat = (s: Shape, n: number) => over(s, n) > 1 || s.barre?.finger === n;
  const turn = stay.find((n) => flat(a, n) !== flat(b, n));
  if (turn !== undefined) {
    return flat(b, turn)
      ? `your ${NAMES[turn]} finger keeps its place, and leans over to lie flat across ${over(b, turn) === 2 ? 'two' : over(b, turn) === 3 ? 'three' : 'the'} strings.`
      : `your ${NAMES[turn]} finger keeps its place, and comes up onto its tip.`;
  }
  if (stay.length > 0) {
    const off = Array.from(from.keys())
      .filter((n) => !to.has(n))
      .sort();
    if (move.length === 0 && off.length > 0) return `just lift your ${fingersOf(off)}. The rest of the hand stays where it is.`;
    const only = move.length === 1 && stay.length > 1 ? (from.has(move[0]) ? ` Only the ${alone(move[0])} moves.` : ` Just add the ${alone(move[0])}.`) : '';
    if (stay.length === 1) return `your ${NAMES[stay[0]]} finger stays where it is. Let it guide the ${move.length === 1 ? 'other' : 'others'}.`;
    return `your ${fingersOf(stay)} stay where they are.${only}`;
  }
  if (from.size === 0) return `your ${fingersOf(move)} ${move.length === 1 ? 'goes' : 'go'} down.`;
  if (to.size === 1 && from.size === 1) {
    const there = `the ${STRING_NAME[to.get(move[0])!.string]} string`;
    return from.has(move[0]) ? `one finger does it all. Your ${NAMES[move[0]]} moves over to ${there}.` : `your ${NAMES[Array.from(from.keys())[0]]} finger comes up, and the ${alone(move[0])} goes down on ${there}.`;
  }
  // The same shape, on other strings.
  if (to.size > 1 && to.size === from.size) {
    const by = move.map((n) => (from.has(n) && from.get(n)!.fret === to.get(n)!.fret ? STRINGS.indexOf(to.get(n)!.string) - STRINGS.indexOf(from.get(n)!.string) : NaN));
    if (by.every((d) => d === by[0] && d !== 0))
      return `the shape stays the same. Move all ${move.length === 2 ? 'both' : ['', '', '', 'three', 'four'][move.length]} fingers over ${Math.abs(by[0]) === 1 ? 'one string' : `${Math.abs(by[0])} strings`}, toward the ${by[0] > 0 ? 'thin' : 'thick'} strings.`.replace('all both', 'both');
  }
  const slides = move.filter((n) => from.has(n) && from.get(n)!.string === to.get(n)!.string);
  if (slides.length > 0) {
    const n = slides[slides.length - 1];
    const d = to.get(n)!.fret - from.get(n)!.fret;
    return `your ${NAMES[n]} finger stays on the ${STRING_NAME[to.get(n)!.string]} string. Let it slide ${d > 0 ? 'up' : 'down'} ${Math.abs(d) === 1 ? 'one fret' : `${Math.abs(d)} frets`}${to.size === 1 ? '' : to.size === 2 ? ', and the other follows' : ', and the others follow'}.`;
  }
  // Fingers that keep to their frets and only cross the strings: two of them together, or one.
  const cross = move
    .filter((n) => from.has(n) && from.get(n)!.fret === to.get(n)!.fret)
    .map((n) => ({ n, by: STRINGS.indexOf(to.get(n)!.string) - STRINGS.indexOf(from.get(n)!.string) }))
    .filter((c) => Math.abs(c.by) <= 2);
  const pair = cross.find((c, i) => cross.some((d, j) => j > i && d.by === c.by));
  if (pair) {
    const both = cross.filter((c) => c.by === pair.by).map((c) => c.n);
    return `your ${fingersOf(both)} keep their shape. Move them together, ${Math.abs(pair.by) === 1 ? 'one string' : 'two strings'} over, toward the ${pair.by > 0 ? 'thin' : 'thick'} strings.`;
  }
  const lead = cross.sort((x, y) => Math.abs(x.by) - Math.abs(y.by) || y.n - x.n)[0];
  if (lead) {
    const rest = to.size > 1 ? (to.size === 2 ? 'the other lands beside it' : 'the others land around it') : from.size === 2 ? 'the other comes off' : 'the others come off';
    return `your ${NAMES[lead.n]} finger stays at the ${FRETS[to.get(lead.n)!.fret] ?? 'same'} fret. It only crosses ${Math.abs(lead.by) === 1 ? 'to the next string' : 'two strings'}, and ${rest}.`;
  }
  return null;
}

/** Which finger to put down first where nothing else guides the hand: the one on the string the strum meets first. Null where that string rings open. */
export function landingWords(b: Shape): string | null {
  const first = STRINGS.findIndex((_, i) => b.frets[i] !== null);
  const n = first < 0 ? null : b.fingers[first];
  if (!n || places(b).size < 2) return null;
  if (b.barre?.finger === n) {
    const others = places(b).size - 1;
    return `For ${b.chord}, your ${NAMES[n]} finger lies flat across the strings. Let ${others === 1 ? 'the other finger find its place' : `the other ${COUNTS[others]} take their shape`}, and lay it down behind ${others === 1 ? 'it' : 'them'}.`;
  }
  return `Aim your ${NAMES[n]} finger first, for the ${STRING_NAME[STRINGS[first]]} string. That is the string the strum meets first.`;
}
