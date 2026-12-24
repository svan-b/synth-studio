/**
 * A round of chords, as names a player reads.
 *
 * A round is written a beat at a time, so a chord can change anywhere in a
 * bar, but nearly every round is a chord to a bar and is shown that way.
 */

import { isSmall } from '../music/chords';
import { keyOfChords, keyPlace, nameAt, pitchOf, spell } from '../music/keys';
import type { Feel } from '../audio/band';

export interface Round {
  /** The chord on each beat of one time round. */
  chords: string[];
  /** Beats to a bar. */
  per: 3 | 4;
  bpm: number;
}

/** The longest a round can be, in bars. */
export const LONGEST_ROUND = 16;

/** A chord as the ear counts it, majors from A and then minors, from its name. Sevenths and the rest count as the plain chord they are built on. */
export function earOf(chord: string): number {
  const m = /^([A-G](?:#|b)?)(.*)$/.exec(chord.split('/')[0]);
  if (!m) return -1;
  return ((pitchOf(m[1]) + 3) % 12) + (/^m(?!aj)/.test(m[2]) ? 12 : 0);
}

const plain = (c: number) => spell((c % 12) + 9, c >= 12, 0) + (c >= 12 ? 'm' : '');

/** The names of chords the ear has heard, spelled for the key they make together. */
export function namesOf(heard: number[]): string[] {
  const place = keyOfChords(heard.map(plain));
  return heard.map((c) => spell((c % 12) + 9, c >= 12, place) + (c >= 12 ? 'm' : ''));
}

export function barsIn(round: Round): string[][] {
  const out: string[][] = [];
  for (let i = 0; i < round.chords.length; i += round.per) out.push(round.chords.slice(i, i + round.per));
  return out;
}

/** The chords of a bar with a chord that lasts said once, i.e. ["G"] or ["C", "D"]. */
export function saidOnce(bar: string[]): string[] {
  return bar.filter((c, i) => i === 0 || c !== bar[i - 1]);
}

/** A round as a chart: a chord to a bar, or one for each beat where a bar has more. */
export function chartOfRound(round: Round): string {
  return barsIn(round)
    .map((bar) => (saidOnce(bar).length === 1 ? bar[0] : bar.map((c, i) => (i > 0 && c === bar[i - 1] ? '.' : c)).join(' ')))
    .join(' | ');
}

/** The different chords of a round, in the order they come. */
export function chordsIn(round: Round): string[] {
  return Array.from(new Set(round.chords));
}

/** A round of a chord to a bar. */
export function roundOf(bars: string[], per: 3 | 4, bpm: number): Round {
  return { chords: bars.flatMap((c) => new Array<string>(per).fill(c)), per, bpm };
}

/** The same round with one bar's chord changed, for one that was heard wrong. Where the same chord was heard in other bars it stays. */
export function withBar(round: Round, bar: number, chord: string): Round {
  return { ...round, chords: round.chords.map((c, i) => (Math.floor(i / round.per) === bar ? chord : c)) };
}

export interface JamKey {
  /** The home note, C being 0. */
  tonic: number;
  minor: boolean;
  /** Where the major key with these notes lies on the line of fifths. */
  place: number;
}

/** The key a round is at home in. A round that starts on the minor chord of the family is taken to live there. */
export function keyOf(chords: string[]): JamKey {
  // A round comes back to its first chord, so that one is heard at the end as well, and is home more often than any other.
  const place = keyOfChords([...chords, ...chords.slice(0, 1)]);
  const major = (((place * 7) % 12) + 12) % 12;
  const relative = (major + 9) % 12;
  const first = chords[0] ? /^([A-G](?:#|b)?)(.*)$/.exec(chords[0].split('/')[0]) : null;
  const minor = first !== null && /^m(?!aj)/.test(first[2]) && pitchOf(first[1]) === relative;
  return { tonic: minor ? relative : major, minor, place };
}

/** The key as it is spoken of: "G", "E minor". */
export function sayKey(key: JamKey): string {
  if (!key.minor) return nameAt(key.place);
  return `${nameAt(key.place + 3 > 8 ? key.place - 9 : key.place + 3)} minor`;
}

/** Is this a blues: the first, fourth and fifth chords of the key and nothing else, all major or sevenths, over eight or twelve bars? */
export function isBlues(round: Round): boolean {
  const bars = round.chords.length / round.per;
  if (bars !== 12 && bars !== 8) return false;
  const home = pitchOf(/^[A-G](?:#|b)?/.exec(round.chords[0])?.[0] ?? 'C');
  const steps = new Set(round.chords.map((c) => (earOf(c) >= 12 ? -1 : (pitchOf(/^[A-G](?:#|b)?/.exec(c)?.[0] ?? 'C') - home + 12) % 12)));
  return Array.from(steps).every((s) => s === 0 || s === 5 || s === 7) && steps.size === 3;
}

/** A way of playing for the band to start with, from how the round goes and how fast. The player can change it with a tap. */
export function feelOf(round: Round): Feel {
  if (round.per === 3) return 'waltz';
  if (isBlues(round)) return round.bpm > 118 ? 'rocknroll' : 'shuffle';
  if (round.bpm < 76) return 'ballad';
  if (round.bpm < 96) return 'folk';
  return round.bpm > 132 ? 'country' : 'rock';
}

// ------------------------------------------------- choosing chords by hand

/** The chords that belong together in a major key and in a minor one, the ones used most first: the step above home, and whether it is minor. */
const FAMILY: Record<'major' | 'minor', Array<[number, boolean]>> = {
  major: [
    [0, false],
    [7, false],
    [5, false],
    [9, true],
    [2, true],
    [4, true],
  ],
  minor: [
    [0, true],
    [8, false],
    [3, false],
    [10, false],
    [5, true],
    [7, false],
  ],
};

/** The chords that go with a home chord, the home chord first. */
export function familyOf(home: string): string[] {
  const minor = earOf(home) >= 12;
  const tonic = pitchOf(/^[A-G](?:#|b)?/.exec(home)?.[0] ?? 'C');
  const place = keyPlace(tonic, minor);
  return FAMILY[minor ? 'minor' : 'major'].map(([step, m]) => spell(tonic + step, m, place) + (m ? 'm' : ''));
}

/** Home chords to begin from, the kindest to a beginner's hand first. */
export const HOMES = ['G', 'Em', 'D', 'C', 'A', 'Am', 'E'];

/** How far a round lies from the learner's hands: chords not met yet, then chords still held small. */
export function newIn(chords: string[], known: string[]): string[] {
  const own = new Set(known.map(earOf));
  return Array.from(new Set(chords)).filter((c) => !own.has(earOf(c)));
}

export function smallIn(chords: string[]): string[] {
  return Array.from(new Set(chords)).filter((c) => isSmall(c));
}

export interface ReadyRound {
  id: string;
  /** Said under the chords. */
  about: string;
  bars: string[];
  per: 3 | 4;
  bpm: number;
  feel: Feel;
}

/** Rounds that belong to everyone. Each has been under more songs than anyone could count. */
export const READY: ReadyRound[] = [
  { id: 'em-d', about: 'Two chords, back and forth', bars: ['Em', 'D'], per: 4, bpm: 92, feel: 'folk' },
  { id: 'g-c', about: 'Two chords, wide open', bars: ['G', 'G', 'C', 'C'], per: 4, bpm: 88, feel: 'rock' },
  { id: 'g-d-em-c', about: 'The four chords of pop', bars: ['G', 'D', 'Em', 'C'], per: 4, bpm: 96, feel: 'ballad' },
  { id: 'em-c-g-d', about: 'The same four, from the dark side', bars: ['Em', 'C', 'G', 'D'], per: 4, bpm: 108, feel: 'rock' },
  { id: 'g-em-c-d', about: 'The fifties', bars: ['G', 'Em', 'C', 'D'], per: 4, bpm: 104, feel: 'motown' },
  { id: 'd-c-g', about: 'Rock, three chords', bars: ['D', 'C', 'G', 'G'], per: 4, bpm: 104, feel: 'rock' },
  { id: 'a-d-e', about: 'Rock and roll', bars: ['A', 'D', 'E', 'E'], per: 4, bpm: 126, feel: 'rocknroll' },
  { id: 'blues-a', about: 'Twelve bar blues in A', bars: ['A7', 'A7', 'A7', 'A7', 'D7', 'D7', 'A7', 'A7', 'E7', 'D7', 'A7', 'A7'], per: 4, bpm: 92, feel: 'shuffle' },
  { id: 'c-am-f-g', about: 'A slow waltz', bars: ['C', 'Am', 'F', 'G'], per: 3, bpm: 96, feel: 'waltz' },
  { id: 'am-g-f-e', about: 'The road to Spain', bars: ['Am', 'G', 'F', 'E'], per: 4, bpm: 104, feel: 'latin' },
  { id: 'g-c-reggae', about: 'Sun and sand', bars: ['G', 'C', 'D', 'C'], per: 4, bpm: 78, feel: 'reggae' },
  { id: 'dm-g-c-a', about: 'Round in fifths', bars: ['Dm', 'G', 'C', 'Am'], per: 4, bpm: 84, feel: 'ballad' },
];
