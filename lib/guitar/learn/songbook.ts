/**
 * The songbook as the learner meets it: which songs they can already play,
 * which they are learning, which are ready for them tonight, and which are
 * one chord away.
 *
 * Research on what keeps adult beginners playing points the same way every
 * time: music they already know and love, a near and concrete next goal,
 * and a choice that is theirs to make from a few options, not a hundred.
 * So the songbook leads with a short list of songs ready now, names the one
 * chord that would open each of the next ones, and puts the songs of the
 * learner's own youth first, since those are the ones people know best
 * all their lives.
 */

import { allSongs, getSong, hasSong, isBuiltIn, lessonForSong, shelfOf, songChords } from '../content/catalog';
import type { Shelf, Song } from '../content/types';
import type { SongState } from './coach';
import type { LessonProgress, PlayRecord, SongRecordings, SpeedRecord } from './store';

/** Percent of a song's full speed at which playing it with the band, and it feeling good, makes it one of the learner's songs. */
export const BAND_SOLID = 90;

/** The steps of speed the band offers, in percent of the song's own. */
export const BAND_STEPS = [60, 75, 90, 100];

export interface SongbookInput {
  known: string[];
  lessons: Record<string, LessonProgress>;
  songs: Record<string, SongState>;
  plays: Record<string, PlayRecord>;
  /** Best speeds of pieces played round and round. */
  speeds?: Record<string, SpeedRecord>;
  picked: string[];
  /** The decade the learner was twenty in, as its first year. */
  twentyIn?: number;
}

/**
 * A song the learner can play: learned with the coach listening, played with
 * the band near full speed and feeling good, or, for a piece played round and
 * round, played clean at the speed it is written at.
 */
export function inSet(id: string, songs: Record<string, SongState>, plays: Record<string, PlayRecord>, speeds: Record<string, SpeedRecord> = {}): boolean {
  if (songs[id]?.learned === true || (plays[id]?.best ?? 0) >= BAND_SOLID) return true;
  const best = speeds[id]?.best;
  return best !== undefined && hasSong(id) && best >= getSong(id).tempo;
}

/** Chords of a song the learner has not been taught yet. A tune played note by note needs none. */
export function missingChords(song: Song, known: string[]): string[] {
  if (song.kind === 'melody') return [];
  return songChords(song.id).filter((c) => !known.includes(c));
}

/** Can the learner start on this song today? */
export function isOpen(song: Song, input: Pick<SongbookInput, 'known' | 'lessons'>): boolean {
  if (shelfOf(song) === 'mine') return true;
  const from = isBuiltIn(song.id) ? lessonForSong(song.id) : null;
  if (from && input.lessons[from.id]?.done === true) return true;
  if (song.kind === 'melody' || song.kind === 'pick') {
    // Tunes and picked pieces open once tab can be read, or with their own lesson.
    if (from) return false;
    const need = song.kind === 'pick' ? 'thumb-and-fingers' : 'reading-tab';
    return input.lessons[need]?.done === true && missingChords(song, input.known).length === 0;
  }
  return missingChords(song, input.known).length === 0;
}

/**
 * How near a song's record is to the years the learner was young. People know
 * the music of their teens and twenties best, all their lives. Smaller is nearer.
 */
function eraDistance(song: Song, twentyIn: number | undefined): number {
  if (twentyIn === undefined || song.year === undefined) return 50;
  // The years from about fourteen to twenty five: the decade named, and the years just before it.
  const from = twentyIn - 6;
  const to = twentyIn + 9;
  if (song.year >= from && song.year <= to) return 0;
  return Math.min(Math.abs(song.year - from), Math.abs(song.year - to));
}

/** Songs people know from records first, then old songs, then pieces, with the easier ones ahead. */
const SHELF_ORDER: Record<Shelf, number> = { records: 0, mine: 0, folk: 1, styles: 2, jams: 3, pieces: 4, course: 5 };

function order(twentyIn: number | undefined) {
  return (a: Song, b: Song) =>
    SHELF_ORDER[shelfOf(a)] - SHELF_ORDER[shelfOf(b)] || eraDistance(a, twentyIn) - eraDistance(b, twentyIn) || (a.level ?? 3) - (b.level ?? 3) || a.title.localeCompare(b.title);
}

export interface Songbook {
  /** Songs the learner can play, most lately played first. */
  set: Song[];
  /** Songs under way, the learner's own picks first. */
  learning: Song[];
  /** Songs not begun that can be started today. */
  ready: Song[];
  /** Songs that one more chord would open, with that chord. */
  near: Array<{ song: Song; chord: string }>;
  /** Everything else, in course order. */
  later: Song[];
}

export function songbook(input: SongbookInput): Songbook {
  const out: Songbook = { set: [], learning: [], ready: [], near: [], later: [] };
  const sort = order(input.twentyIn);
  const speeds = input.speeds ?? {};
  for (const song of allSongs()) {
    const state = input.songs[song.id];
    const play = input.plays[song.id];
    if (inSet(song.id, input.songs, input.plays, speeds)) out.set.push(song);
    else if (state || play || speeds[song.id] || input.picked.includes(song.id)) out.learning.push(song);
    else if (isOpen(song, input)) out.ready.push(song);
    else {
      const missing = missingChords(song, input.known);
      if (song.kind !== 'melody' && missing.length === 1) out.near.push({ song, chord: missing[0] });
      else out.later.push(song);
    }
  }
  const last = (s: Song) => [input.songs[s.id]?.lastOn ?? '', input.plays[s.id]?.lastOn ?? '', speeds[s.id]?.lastOn ?? ''].sort().pop() ?? '';
  out.set.sort((a, b) => last(b).localeCompare(last(a)));
  out.learning.sort((a, b) => input.picked.indexOf(b.id) - input.picked.indexOf(a.id) || last(b).localeCompare(last(a)));
  out.ready.sort(sort);
  out.near.sort((a, b) => sort(a.song, b.song));
  return out;
}

/** A few songs to offer tonight: a short choice, with the rest a touch away. */
export function readyTonight(book: Songbook, count = 4): Song[] {
  // Not four of one kind: the first of each shelf, then the rest in order.
  const seen = new Set<Shelf>();
  const firsts: Song[] = [];
  const rest: Song[] = [];
  for (const s of book.ready) {
    const shelf = shelfOf(s);
    if (shelf !== 'course' && !seen.has(shelf)) {
      seen.add(shelf);
      firsts.push(s);
    } else rest.push(s);
  }
  return [...firsts, ...rest].slice(0, count);
}

export interface LadderStep {
  name: string;
  done: boolean;
}

/**
 * Where a song has got to, as a short ladder. Each rung is something the
 * learner did, and none is ever taken away.
 */
export function ladder(song: Song, state: SongState | undefined, play: PlayRecord | undefined, recordings: SongRecordings | undefined): LadderStep[] {
  const started = Boolean(state) || Boolean(play);
  const withClick = state?.learned === true;
  const best = play?.best ?? 0;
  if (song.kind !== 'strum') {
    return [
      { name: 'Begun', done: started },
      { name: 'The notes', done: (state?.sections.some((s) => s.rung >= 2) ?? false) || withClick },
      { name: 'In time', done: withClick },
    ];
  }
  return [
    { name: 'Begun', done: started },
    { name: 'With the band', done: best >= BAND_STEPS[0] },
    { name: 'Full speed', done: best >= 100 || (withClick && best >= BAND_SOLID) },
    { name: 'In time, alone', done: withClick },
    { name: 'Recorded', done: Boolean(recordings) },
  ];
}
