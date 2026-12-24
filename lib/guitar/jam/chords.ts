/**
 * A round of chords, as names a player reads.
 *
 * A round is written a beat at a time, so a chord can change anywhere in a
 * bar, but nearly every round is a chord to a bar and is shown that way.
 */

import type { Song } from '../content/types';
import { barsOf } from '../learn/mysongs';
import { isSmall } from '../music/chords';
import { keyOfChords, keyPlace, nameAt, pitchOf, spell } from '../music/keys';
import type { TimeSig } from '../music/theory';
import type { Feel } from '../audio/band';

export interface Round {
  /** The chord on each beat of one time round. */
  chords: string[];
  /** Beats to a bar. Six are the quick ones of six eight, two to a quarter note. */
  per: 3 | 4 | 6;
  /** Quarter notes a minute. */
  bpm: number;
}

/** The longest a round can be, in bars. */
export const LONGEST_ROUND = 16;

export function timeOf(round: Round): TimeSig {
  return round.per === 6 ? [6, 8] : [round.per, 4];
}

/** Quarter notes to one beat of the round, and to a bar of it. */
export function beatOf(round: Round): number {
  return round.per === 6 ? 0.5 : 1;
}
export function barOf(round: Round): number {
  return round.per * beatOf(round);
}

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

/**
 * The chords somebody has played so far, in rows, so that the second time
 * round comes to stand under the first. `whole` says the first chord has come
 * back and everything since has followed the first time round. Only the last
 * two rows are given.
 */
export function rowsOf(chords: string[]): { rows: string[][]; whole: boolean } {
  const n = chords.length;
  let long = 0;
  for (let p = 2; p < n; p++) {
    if (chords.every((c, i) => i < p || c === chords[i - p])) {
      long = p;
      break;
    }
  }
  const across = long || 6;
  const rows: string[][] = [];
  for (let i = 0; i < n; i += across) rows.push(chords.slice(i, i + across));
  return { rows: rows.slice(-2), whole: long > 0 };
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

/** A round as a chart: a chord to a bar, or one for each counted beat where a bar has more. */
export function chartOfRound(round: Round): string {
  return barsIn(round)
    .map((bar) => {
      if (saidOnce(bar).length === 1) return bar[0];
      // Six eight is counted in two.
      const counted = round.per === 6 ? [bar[0], bar[3]] : bar;
      return counted.map((c, i) => (i > 0 && c === counted[i - 1] ? '.' : c)).join(' ');
    })
    .join(' | ');
}

/** The different chords of a round, in the order they come. */
export function chordsIn(round: Round): string[] {
  return Array.from(new Set(round.chords));
}

/** A round of a chord to a bar. */
export function roundOf(bars: string[], per: Round['per'], bpm: number): Round {
  return { chords: bars.flatMap((c) => new Array<string>(per).fill(c)), per, bpm };
}

/**
 * The round a song goes round in, for a song that is one, or null for one that
 * is a tune or in a time the band has no round for. A jam is written out a few
 * times over with an ending, so this finds what comes back, and lets the last
 * bars go another way.
 */
export function roundOfSong(song: Song): Round | null {
  if (song.kind !== 'strum' || !song.chart) return null;
  const [top, under] = song.time;
  const per = top === 6 && under === 8 ? 6 : under === 4 && (top === 3 || top === 4) ? top : null;
  if (per === null) return null;
  let last = '';
  const bars = barsOf(song.chart, song.time).map((bar) => {
    const full = bar.map((c) => (last = c === '.' || c === '' ? last : c));
    return per === 6 ? full.flatMap((c) => [c, c, c]) : full;
  });
  if (bars.length === 0 || bars.some((b) => b.length !== per || b.includes(''))) return null;
  const said = bars.map((b) => b.join(' '));
  const n = bars.length;
  let round = n;
  for (let p = 1; p * 2 <= n; p++) {
    if (said.every((b, i) => i >= n - Math.floor(p / 2) || b === said[i % p])) {
      round = p;
      break;
    }
  }
  if (round > LONGEST_ROUND) return null;
  return { chords: bars.slice(0, round).flat(), per, bpm: song.tempo };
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

/** The chord sounding so many quarter notes after the start of a bar of the round. */
export function chordAt(round: Round, place: number, quarters: number): string {
  const n = round.chords.length;
  return round.chords[(((place * round.per + Math.floor(quarters / beatOf(round) + 1e-6)) % n) + n) % n];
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
  if (round.per === 6) return 'sixeight';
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
