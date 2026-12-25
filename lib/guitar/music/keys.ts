/**
 * Keys, and moving chords from one to another.
 *
 * A note between two white keys has two names, and the right one depends on
 * the key: the chord a player calls Bb in F is A# to nobody. Names follow the
 * line of fifths, F C G D A E B, with flats to the left of it and sharps to
 * the right. A key sits at one place on the line, and the chords it uses sit
 * close about it, so the name taken is the one that lies nearest the key.
 */

import { isChordSymbol } from './chords';

const LETTERS = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
/** Where each white key lies on the line of fifths, C being 0. */
const PLACE: Record<string, number> = { F: -1, C: 0, G: 1, D: 2, A: 3, E: 4, B: 5 };

/** Where a note name lies on the line of fifths: C is 0, G is 1, F is -1, Bb is -2, F# is 6. */
export function fifthsOf(name: string): number {
  const acc = name.slice(1);
  return PLACE[name[0]] + 7 * (acc.match(/#/g)?.length ?? 0) - 7 * (acc.match(/b/g)?.length ?? 0);
}

/** The note name at a place on the line of fifths. */
export function nameAt(place: number): string {
  const i = place + 1;
  const letter = LETTERS[((i % 7) + 7) % 7];
  const acc = Math.floor(i / 7);
  return letter + (acc > 0 ? '#'.repeat(acc) : 'b'.repeat(-acc));
}

/** The pitch class of a note name, C being 0. */
export function pitchOf(name: string): number {
  return (((fifthsOf(name) * 7) % 12) + 12) % 12;
}

/** Names nobody expects on a chord chart, and the ones they do. */
const PLAIN: Record<string, string> = { Cb: 'B', Fb: 'E', 'E#': 'F', 'B#': 'C' };

/**
 * The name of a chord's root in a key. `key` is the place of the major key on
 * the line of fifths, or of the major key a minor one shares its notes with.
 */
export function spell(pitch: number, minor: boolean, key: number): string {
  // The chords a song in the key uses run from the flat second to the sharp fourth, and minor ones lie three places further on.
  const from = key + (minor ? -3 : -5);
  const base = (((pitch * 7) % 12) + 12) % 12;
  const place = base + 12 * Math.ceil((from - base) / 12);
  const name = nameAt(place);
  return PLAIN[name] ?? (name.length > 2 ? nameAt(place > key ? place - 12 : place + 12) : name);
}

/**
 * The place on the line of fifths of a key given by its tonic, C being 0. A
 * minor key is the place of the major one with the same notes. Half way round,
 * a key can be written either way, and players write F# major in sharps and
 * Eb minor in flats.
 */
export function keyPlace(tonic: number, minor: boolean): number {
  const base = ((((tonic + (minor ? 3 : 0)) * 7) % 12) + 12) % 12;
  return base > 6 || (base === 6 && minor) ? base - 12 : base;
}

const ROOT = /^([A-G](?:#|b)?)(.*)$/;

/** A chord moved up by a number of semitones, named for the key it has come to. */
export function moveChord(chord: string, by: number, key: number): string {
  const [head, bass] = chord.split('/');
  const m = ROOT.exec(head);
  if (!m) return chord;
  const minor = /^m(?!aj)/.test(m[2]);
  const root = spell(pitchOf(m[1]) + by, minor, key) + m[2];
  if (!bass || !ROOT.test(bass)) return root;
  return `${root}/${spell(pitchOf(bass) + by, false, key)}`;
}

/** Which chords belong to a major key: the steps of its scale each is built on, and whether it is minor there. */
const BELONGS: Array<[number, boolean, number]> = [
  [0, false, 1],
  [7, false, 0.9],
  [5, false, 0.9],
  [9, true, 0.8],
  [2, true, 0.7],
  [4, true, 0.6],
  [10, false, 0.45],
  [2, false, 0.35],
  [5, true, 0.2],
  [4, false, 0.25],
  [9, false, 0.2],
];

/** Does a run of chords in this key begin on its minor chord? Then the minor key is its home. */
export function startsMinor(chords: string[], place: number): boolean {
  const m = chords[0] ? ROOT.exec(chords[0].split('/')[0]) : null;
  return m !== null && /^m(?!aj)/.test(m[2]) && pitchOf(m[1]) === (pitchOf(nameAt(place)) + 9) % 12;
}

/** The place of the key a run of chords is most at home in. */
export function keyOfChords(chords: string[]): number {
  let best = 0;
  let top = -1;
  const read = chords.map((c) => ROOT.exec(c.split('/')[0])).filter((m): m is RegExpExecArray => m !== null);
  // From the plainest key outwards, so that a tie goes to the one with fewer sharps and flats.
  for (const place of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6]) {
    const tonic = (((place * 7) % 12) + 12) % 12;
    let score = 0;
    read.forEach((m, i) => {
      const step = (pitchOf(m[1]) - tonic + 12) % 12;
      const minor = /^m(?!aj)/.test(m[2]);
      const fit = BELONGS.find(([s, mi]) => s === step && mi === minor)?.[2] ?? 0;
      // The first chord and the last are home more often than not.
      score += fit * (i === 0 || i === read.length - 1 ? 1.6 : 1);
    });
    if (score > top + 1e-9) {
      top = score;
      best = place;
    }
  }
  return best === 6 && startsMinor(chords, best) ? -6 : best;
}

/** A whole chart moved by a number of semitones, as when the capo goes somewhere else. Everything in it that is not a chord stays as it is. */
export function moveChart(chart: string, by: number): string {
  if (by % 12 === 0) return chart;
  const chords = chart.split(/[\s|]+/).filter((t) => isChordSymbol(t));
  const from = keyOfChords(chords);
  const minor = startsMinor(chords, from);
  const to = keyPlace((((from * 7) % 12) + 12 + by + 120 + (minor ? 9 : 0)) % 12, minor);
  return chart
    .split(/(\s+|\|)/)
    .map((t) => (isChordSymbol(t) ? moveChord(t, by, to) : t))
    .join('');
}
