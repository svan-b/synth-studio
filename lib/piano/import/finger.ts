/**
 * Works out fingering for music that comes without it.
 *
 * Every way to play each moment is weighed, and the cheapest way through the
 * whole piece is taken, the way a pianist looks ahead and does not decide note
 * by note. What costs is what teachers warn of: stretching or cramping the
 * hand, moving it more often than the music needs, thumbs on black keys, weak
 * fingers where strong ones are free, one finger sliding from key to key.
 *
 * How far apart each pair of fingers comfortably lies is from the model by
 * Parncutt, Sloboda, Clarke, Raekallio and Desain, An Ergonomic Model of
 * Keyboard Fingering for Melodic Fragments, Music Perception, 1997. The rest
 * is weighed so that it comes out near the fingering of the app's own pieces.
 *
 * It is a good first fingering and not the only one. A fingering written in
 * the file is always kept.
 */

import type { Hand } from '../music/theory';

export interface FingerNote {
  id: string;
  midi: number;
  start: number;
  /** In beats, with any notes tied on. */
  dur: number;
  finger?: number;
}

/** For two fingers, the lower first: semitones at the least and most that can be played, are comfortable, and are at rest. */
const SPANS: Record<string, [number, number, number, number, number, number]> = {
  '12': [-5, -3, 1, 5, 8, 10],
  '13': [-4, -2, 3, 7, 10, 12],
  '14': [-3, -1, 5, 9, 12, 14],
  '15': [-1, 1, 7, 11, 13, 15],
  '23': [1, 1, 1, 2, 3, 5],
  '24': [1, 1, 3, 4, 5, 7],
  '25': [2, 2, 5, 6, 8, 10],
  '34': [1, 1, 1, 2, 2, 4],
  '35': [1, 1, 3, 4, 5, 7],
  '45': [1, 1, 1, 2, 3, 5],
};

/** What each thing costs. Set against the fingering of the app's own pieces. */
export const COSTS = {
  /** Wider than at rest, for each semitone, and closer. */
  stretch: 1.05,
  cramp: 0.45,
  /** Past what is comfortable, for each semitone, and past what can be played. */
  strain: 1.7,
  beyond: 5,
  /** The thumb passing under, or a finger over it. Easy where the finger is on a black key, awkward where the thumb is. */
  pass: 1.6,
  passFromBlack: 0.6,
  thumbPassesToBlack: 1.8,
  /** Moving the hand, for each white key, and at all. */
  move: 0.5,
  moveAtAll: 0.33,
  /**
   * The most that going from one key to the next costs by itself. Where two fingers cannot span it the hand
   * does not stretch, it jumps, and then it matters how far it has to travel: a low bass note before a chord
   * is for the little finger, which lies nearest to it.
   */
  jump: 8,
  /** One finger going from key to key, and one key going from finger to finger. */
  slide: 3.4,
  change: 0.95,
  weak: 0.55,
  thumbOnBlack: 4,
  littleOnBlack: 0.4,
  /** Changing the finger on a key that is held down. */
  swap: 14,
  /** Playing a pattern with other fingers than the last time. */
  unlike: 1.6,
  /** How much more the shape of a chord weighs than the same distance between two notes in turn. */
  chord: 3.9,
  /** In a chord, for each white key by which two neighbouring fingers lie other than they rest, one finger to a key. */
  rest: 0.45,
};
export type Costs = typeof COSTS;

const BLACK = [false, true, false, true, false, false, true, false, true, false, true, false];
/** Where a key lies among the white ones. A black key lies between two. */
const PLACE = [0, 0.5, 1, 1.5, 2, 3, 3.5, 4, 4.5, 5, 5.5, 6];
const isBlack = (key: number) => BLACK[((key % 12) + 12) % 12];
const placeOf = (key: number) => Math.floor(key / 12) * 7 + PLACE[((key % 12) + 12) % 12];

/** The cost of two fingers so many semitones apart, the finger of the lower number first. */
function span(low: number, high: number, semis: number, c: Costs): number {
  const [leastPlayed, leastEasy, leastRest, mostRest, mostEasy, mostPlayed] = SPANS[`${low}${high}`];
  let cost = 0;
  if (semis > mostRest) cost += (Math.min(semis, mostEasy) - mostRest) * c.stretch;
  if (semis > mostEasy) cost += (Math.min(semis, mostPlayed) - mostEasy) * c.strain;
  if (semis > mostPlayed) cost += c.beyond + (semis - mostPlayed) * c.strain;
  if (semis < leastRest) cost += (leastRest - Math.max(semis, leastEasy)) * c.cramp;
  if (semis < leastEasy) cost += (leastEasy - Math.max(semis, leastPlayed)) * c.strain;
  if (semis < leastPlayed) cost += c.beyond + (leastPlayed - semis) * c.strain;
  return cost;
}

interface Moment {
  start: number;
  /** Keys struck now and keys still held, low to high. */
  keys: number[];
  notes: FingerNote[];
  struck: boolean[];
  /** Seconds since the last note before it was let go. Below nothing where it is still held. */
  gap: number;
}

/** Every way to choose so many fingers out of five, in order. */
const HANDS: number[][][] = (() => {
  const out: number[][][] = [[], [], [], [], [], []];
  for (let bits = 1; bits < 32; bits++) {
    const set = [1, 2, 3, 4, 5].filter((f) => bits & (1 << (f - 1)));
    out[set.length].push(set);
  }
  return out;
})();

/** The cost of holding one hand in one shape. */
function shape(m: Moment, fingers: number[], usual: Map<string, number> | null, c: Costs): number {
  let cost = 0;
  for (let i = 0; i < fingers.length; i++) {
    if (!m.struck[i]) continue;
    const own = m.notes[i].finger;
    if (own !== undefined && own !== fingers[i]) cost += 60;
    const before = usual?.get(m.notes[i].id);
    if (before !== undefined && before !== fingers[i]) cost += c.unlike;
    if (fingers[i] >= 4) cost += c.weak;
    if (isBlack(m.keys[i])) cost += fingers[i] === 1 ? (fingers.length > 1 ? c.thumbOnBlack * 0.4 : c.thumbOnBlack) : fingers[i] === 5 && fingers.length === 1 ? c.littleOnBlack : 0;
  }
  // Neighbouring fingers, and the hand as a whole.
  for (let i = 1; i < fingers.length; i++) cost += span(fingers[i - 1], fingers[i], m.keys[i] - m.keys[i - 1], c) * c.chord;
  if (fingers.length > 2) {
    cost += span(fingers[0], fingers[fingers.length - 1], m.keys[m.keys.length - 1] - m.keys[0], c) * c.chord;
    for (let i = 1; i < fingers.length; i++) cost += Math.abs(placeOf(m.keys[i]) - placeOf(m.keys[i - 1]) - (fingers[i] - fingers[i - 1])) * c.rest;
  }
  return cost;
}

/** The cost of going from one key to another. */
function step(fromKey: number, from: number, toKey: number, to: number, c: Costs): number {
  if (fromKey === toKey) return from === to ? 0 : c.change;
  if (from === to) return Math.min(c.jump, c.slide + Math.min(6, Math.abs(toKey - fromKey) * 0.35));
  const cost = Math.min(c.jump, from < to ? span(from, to, toKey - fromKey, c) : span(to, from, fromKey - toKey, c));
  // The thumb goes under, or a finger over it.
  const passes = (from === 1 || to === 1) && (from < to ? toKey < fromKey : toKey > fromKey);
  if (!passes) return cost;
  const [thumb, finger] = to === 1 ? [toKey, fromKey] : [fromKey, toKey];
  return cost + (isBlack(thumb) ? c.pass + c.thumbPassesToBlack : isBlack(finger) ? c.passFromBlack : c.pass);
}

/** Where the hand lies, as the place of the thumb when the fingers rest on neighbouring white keys. */
const lies = (keys: number[], fingers: number[]) => fingers.reduce((a, f, i) => a + placeOf(keys[i]) - (f - 1), 0) / fingers.length;

function turn(a: Moment, af: number[], b: Moment, bf: number[], c: Costs): number {
  let cost = 0;
  // A key held on is held by the finger that is on it.
  b.keys.forEach((key, i) => {
    if (b.struck[i]) return;
    const was = a.keys.indexOf(key);
    if (was >= 0 && af[was] !== bf[i]) cost += c.swap;
  });
  const top = b.keys.length - 1;
  const single = a.keys.length === 1 && b.keys.length === 1;
  let way = 0;
  if (single) way = step(a.keys[0], af[0], b.keys[0], bf[0], c);
  else {
    // Between chords the hand lifts. What counts is that the outer line carries on, and that a shared key keeps its finger.
    if (b.struck[top]) way += step(a.keys[a.keys.length - 1], af[a.keys.length - 1], b.keys[top], bf[top], c) * 0.4;
    if (b.struck[0]) way += step(a.keys[0], af[0], b.keys[0], bf[0], c) * 0.25;
    b.keys.forEach((key, i) => {
      const was = a.keys.indexOf(key);
      if (b.struck[i] && was >= 0 && af[was] !== bf[i]) way += c.change * 0.5;
    });
  }
  const moved = Math.abs(lies(b.keys, bf) - lies(a.keys, af));
  way += moved * c.move + (moved > 0.75 ? c.moveAtAll : 0);
  // With time to lift the hand and set it down again, almost any move is easy.
  const ease = b.gap <= 0.05 ? 1 : b.gap >= 0.6 ? 0.35 : 1 - ((b.gap - 0.05) / 0.55) * 0.65;
  return cost + way * ease;
}

/** The keyboard is the same from either side about D, so the left hand is the right hand seen in a mirror. */
const mirror = (midi: number) => 124 - midi;

function moments(notes: FingerNote[], hand: Hand, beatSeconds: number): Moment[] {
  const key = (n: FingerNote) => (hand === 'R' ? n.midi : mirror(n.midi));
  const sorted = notes.slice().sort((a, b) => a.start - b.start || key(a) - key(b));
  const out: Moment[] = [];
  let held: FingerNote[] = [];
  let ended = 0;
  for (let i = 0; i < sorted.length; ) {
    const start = sorted[i].start;
    const now: FingerNote[] = [];
    for (; i < sorted.length && sorted[i].start < start + 1e-3; i++) {
      const same = now.findIndex((n) => n.midi === sorted[i].midi);
      if (same < 0) now.push(sorted[i]);
      else if (sorted[i].dur > now[same].dur) now[same] = { ...sorted[i], finger: sorted[i].finger ?? now[same].finger };
    }
    // Five fingers, so of what is still held only as much as they can hold. The pedal keeps the rest.
    held = held.filter((n) => n.start + n.dur > start + 0.02 && !now.some((x) => x.midi === n.midi));
    const struck = now.slice(0, 5);
    const reach = (list: FingerNote[]) => Math.max(...list.map(key)) - Math.min(...list.map(key));
    while (held.length > 0 && (held.length + struck.length > 5 || reach([...held, ...struck]) > 14)) held.shift();
    const all = [...held.map((n) => ({ n, struck: false })), ...struck.map((n) => ({ n, struck: true }))].sort((a, b) => key(a.n) - key(b.n));
    out.push({
      start,
      keys: all.map((x) => key(x.n)),
      notes: all.map((x) => x.n),
      struck: all.map((x) => x.struck),
      gap: out.length === 0 ? 1 : (start - ended) * beatSeconds,
    });
    held = [...held, ...struck];
    ended = Math.max(...held.map((n) => n.start + n.dur));
  }
  return out;
}

/** The cheapest way through one hand's part. */
function wayThrough(all: Moment[], usual: Map<string, number> | null, costs: Costs): Map<string, number> {
  const out = new Map<string, number>();
  interface Way {
    fingers: number[];
    cost: number;
    before: number;
  }
  const table: Way[][] = [];
  all.forEach((m, i) => {
    const before = table[i - 1];
    table.push(
      HANDS[m.keys.length].map((fingers): Way => {
        const own = shape(m, fingers, usual, costs);
        if (!before) return { fingers, cost: own, before: -1 };
        let best = Infinity;
        let from = 0;
        before.forEach((w, k) => {
          const cost = w.cost + turn(all[i - 1], w.fingers, m, fingers, costs);
          if (cost < best) {
            best = cost;
            from = k;
          }
        });
        return { fingers, cost: best + own, before: from };
      }),
    );
  });
  let at = table[table.length - 1].reduce((a, w, k, list) => (w.cost < list[a].cost ? k : a), 0);
  for (let i = all.length - 1; i >= 0; i--) {
    const way = table[i][at];
    all[i].notes.forEach((n, k) => {
      if (all[i].struck[k]) out.set(n.id, way.fingers[k]);
    });
    at = way.before;
  }
  return out;
}

/** For notes in patterns that come back, the fingers that pattern gets most often. A pattern is what is struck in one beat. */
function usualFingers(all: Moment[], fingers: Map<string, number>): Map<string, number> {
  const patterns = new Map<string, Array<Array<[string, number]>>>();
  let beat = -1;
  let notes: Array<[id: string, finger: number]> = [];
  let name = '';
  const close = () => {
    if (notes.length >= 3) patterns.set(name, [...(patterns.get(name) ?? []), notes]);
    notes = [];
    name = '';
  };
  for (const m of all) {
    const b = Math.floor(m.start + 1e-3);
    if (b !== beat) close();
    beat = b;
    m.notes.forEach((n, i) => {
      if (!m.struck[i]) return;
      notes.push([n.id, fingers.get(n.id) ?? 0]);
      name += `${Math.round((m.start - b) * 24)}:${m.keys[i]} `;
    });
  }
  close();
  const out = new Map<string, number>();
  patterns.forEach((times) => {
    if (times.length < 2) return;
    const ways = new Map<string, number>();
    for (const t of times) {
      const way = t.map(([, f]) => f).join('');
      ways.set(way, (ways.get(way) ?? 0) + 1);
    }
    const [most] = Array.from(ways).sort((a, b) => b[1] - a[1])[0];
    for (const t of times) t.forEach(([id], i) => out.set(id, Number(most[i])));
  });
  return out;
}

/** A finger for every note of one hand, by the id of the note. */
export function fingerHand(notes: FingerNote[], hand: Hand, beatSeconds = 0.6, costs: Costs = COSTS): Map<string, number> {
  const all = moments(notes, hand, beatSeconds);
  if (all.length === 0) return new Map();
  const first = wayThrough(all, null, costs);
  const usual = usualFingers(all, first);
  return usual.size === 0 ? first : wayThrough(all, usual, costs);
}

/** Beats after which a pattern is worth a reminder. */
const REMIND = 16;

/**
 * Which of the fingers to print. Every one of them would be read in place of
 * the notes, so a finger is shown where the hand has to be told something: at
 * the start, after a rest, and where the hand moves or a finger crosses. A
 * pattern that has just been shown is not shown again.
 */
export function worthShowing(notes: FingerNote[], fingers: Map<string, number>, hand: Hand): Set<string> {
  const all = moments(notes, hand, 0.6);
  const show = new Set<string>();
  const seen = new Map<string, number>();
  let lay: number | null = null;
  for (let i = 0; i < all.length; ) {
    // One beat at a time, since that is what a pattern fills.
    const beat = Math.floor(all[i].start + 1e-3);
    let to = i;
    while (to < all.length && Math.floor(all[to].start + 1e-3) === beat) to++;
    const here = all.slice(i, to);
    const name = here.map((m) => `${Math.round((m.start - beat) * 24)}:${m.keys.map((k, j) => `${k}/${fingers.get(m.notes[j].id) ?? 0}`).join(',')}`).join(' ');
    const last = seen.get(name);
    const known = last !== undefined && beat - last < REMIND;
    here.forEach((m, k) => {
      const mine = m.notes.map((n) => fingers.get(n.id) ?? 0);
      if (mine.some((f) => f === 0)) return;
      const now = lies(m.keys, mine);
      const moved = lay === null || Math.abs(now - lay) > 0.75;
      const rested = i + k > 0 && m.gap > 0.55;
      if (!known && (moved || rested)) {
        m.notes.forEach((n, j) => m.struck[j] && show.add(n.id));
        seen.set(name, beat);
      }
      lay = now;
    });
    if (known) seen.set(name, last);
    i = to;
  }
  return show;
}
