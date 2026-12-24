/**
 * A concert of the learner's own: a day, three songs, and somebody to hear
 * them.
 *
 * A date changes what practice is for. From the day it is set, the songs on
 * the bill come up in the sessions as rehearsals, the ones not yet the
 * learner's are learned first, and the day before has nothing new in it. On
 * the day itself the session is the concert.
 */

import { allSongs, getSong, hasSong, shelfOf, songChords } from '../content/catalog';
import type { Song } from '../content/types';
import { daysBetween } from '../util/emitter';
import type { SongState } from './coach';
import { inSet, oneChord } from './songbook';
import type { PlayRecord, SpeedRecord } from './store';

export interface Concert {
  /** The day, as YYYY-MM-DD. */
  on: string;
  /** The time of day, as HH:MM, if there is one on the bill. */
  at: string | null;
  /** The songs, in the order they are played. */
  songs: string[];
  /** The name on the bill. */
  name: string;
}

/** A concert that was played, kept for good. */
export interface ConcertPlayed {
  /** The day it was played. */
  on: string;
  songs: string[];
  name: string;
}

/** Songs on a bill. */
export const CONCERT_SONGS = 3;

/** Can a song be on a bill? The band needs a part in it, it has to have an end, and one chord does not make an evening. */
export function canGoOn(song: Song): boolean {
  if (song.loop || shelfOf(song) === 'jams') return false;
  if (song.kind === 'strum') return !oneChord(song.id);
  return Boolean(song.backing || song.chart);
}

export type Ready = 'yours' | 'close' | 'new';

type Kept = { songs: Record<string, SongState>; plays: Record<string, PlayRecord>; speeds?: Record<string, SpeedRecord> };

/** How far a song is from the stage. */
export function readyFor(id: string, kept: Kept): Ready {
  if (inSet(id, kept.songs, kept.plays, kept.speeds)) return 'yours';
  return kept.songs[id] || kept.plays[id] ? 'close' : 'new';
}

/** How sure of a song they are, for putting the surest first. */
function sureness(id: string, kept: Kept): number {
  const play = kept.plays[id];
  const state = kept.songs[id];
  return (readyFor(id, kept) === 'yours' ? 100 : 0) + (play?.best ?? 0) * 0.4 + Math.min(12, play?.times ?? 0) * 2 + (state?.learned ? 30 : 0) + (state?.held ?? 0) * 0.2;
}

/** Songs to choose a bill from: theirs, the surest first, then the ones they have begun. */
export function billChoices(kept: Kept): Song[] {
  return allSongs()
    .filter((s) => canGoOn(s) && readyFor(s.id, kept) !== 'new')
    .sort((a, b) => sureness(b.id, kept) - sureness(a.id, kept));
}

/**
 * Songs in the order to play them. Open with one that is safe, put the least
 * sure in the middle, and end on the surest, as players do.
 */
export function inOrder(ids: string[], kept: Kept): string[] {
  const by = ids.slice().sort((a, b) => sureness(b, kept) - sureness(a, kept));
  if (by.length < 3) return by.reverse();
  const [last, first, ...middle] = by;
  return [first, ...middle, last];
}

/** The songs on a bill that are still there and that the band can play. A song of the learner's own may have been removed since. */
export function billOf(concert: Concert | null | undefined): string[] {
  return (concert?.songs ?? []).filter((id) => hasSong(id) && canGoOn(getSong(id)));
}

/** Days from today to a concert. 0 is tonight, and less than 0 is past. */
export function daysTo(concert: Concert, today: string): number {
  return daysBetween(today, concert.on);
}

const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen'];

/** A small number as a word, and a large one in figures. */
export function numberWord(n: number): string {
  return NUMBERS[n] ?? String(n);
}

/** How long there is to go, as someone would say it. */
export function toGoWords(days: number): string {
  if (days <= 0) return 'Tonight';
  if (days === 1) return 'Tomorrow';
  const n = numberWord(days);
  return `${n[0].toUpperCase()}${n.slice(1)} days to go`;
}

/** A day so many days after another. */
export function dayAfter(day: string, days: number): string {
  const d = new Date(day + 'T12:00:00');
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Evenings to choose from: Saturdays, the first of them far enough off to
 * rehearse for. With songs still to learn, there is longer before the first.
 */
export function eveningsFrom(today: string, toLearn = 0): string[] {
  const least = toLearn === 0 ? 5 : toLearn === 1 ? 12 : 19;
  const weekday = new Date(today + 'T12:00:00').getDay();
  let first = (6 - weekday + 7) % 7;
  while (first < least) first += 7;
  return [first, first + 7, first + 21].map((n) => dayAfter(today, n));
}

/** The chords of a whole bill, in the order they come, for whoever wants to run over them before going on. */
export function billChords(ids: string[]): string[] {
  const out: string[] = [];
  for (const id of ids) for (const c of getSong(id).kind === 'strum' ? songChords(id) : []) if (!out.includes(c)) out.push(c);
  return out;
}
