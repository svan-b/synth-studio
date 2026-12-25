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

import { allSongs, getLesson, getSong, hasSong, isBuiltIn, lessonForSong, lessonOrder, plainStrum, shelfOf, songChords } from '../content/catalog';
import type { Shelf, Song } from '../content/types';
import { isSmall } from '../music/chords';
import type { StrumWay } from '../music/score';
import type { SongState } from './coach';
import type { LessonProgress, PlayRecord, SongRecordings, SpeedRecord } from './store';

/** Percent of a song's full speed at which playing it with the band, strumming every beat or more, and it feeling good, makes it one of the learner's songs. */
export const BAND_SOLID = 75;

/** The steps of speed the band offers, in percent of the song's own. */
export const BAND_STEPS = [60, 75, 90, 100];

export interface BandPlace {
  way: StrumWay;
  pct: number;
}

/** What else is known of a song when the band chooses its next step: whether its own strum is one a beat, and what the hands can keep up with. */
export interface BandHints {
  plain?: boolean;
  fit?: Record<StrumWay, number>;
  /** A tune or a picked piece. There is no strum to thin out, so only its speed moves. */
  speedOnly?: boolean;
  /** The strum to begin with, where a lesson has just taught it. */
  way?: StrumWay;
}

const stepUnder = (pct: number): number => BAND_STEPS.filter((p) => p <= pct).pop() ?? BAND_STEPS[0];

/** A strummed song with no chord change in it: good company in the first week, and thin once there are others. */
export function oneChord(id: string): boolean {
  return getSong(id).kind === 'strum' && songChords(id).length < 2;
}

/** The songs of a set in words: "Clementine, then Porch Swing", or "Clementine, Porch Swing and Amazing Grace". */
export function setWords(ids: string[]): string {
  const names = ids.map((id) => getSong(id).title);
  if (names.length === 2) return `${names[0]}, then ${names[1]}`;
  return listOf(names);
}

/** The step of speed nearest to one kept from before the band moved only in steps. */
export function nearestStep(pct: number): number {
  return BAND_STEPS.reduce((a, b) => (Math.abs(b - pct) < Math.abs(a - pct) ? b : a));
}

/** How much to strum with the band, in words. */
export function bandWords(way: StrumWay, plain: boolean): string {
  if (way === 'bar') return 'One strum a bar, and the rest of the bar to move to the next chord.';
  return way === 'beat' || plain ? 'One strum on each beat.' : "The song's own strum.";
}

/**
 * Where to start a song with the band. As much of the strum as these hands can
 * keep up with, at a speed that still sounds like the song. Less strum comes
 * before less speed: one strum a bar at three quarters is more of a song than
 * four at a crawl. A strum asked for by name, fresh from its lesson, is kept,
 * and only slowed.
 */
export function bandStart(hints: BandHints): BandPlace {
  const { plain, fit, way } = hints;
  if (way) return { way, pct: fit ? Math.min(75, stepUnder(fit[way])) : 75 };
  if (!fit) return { way: plain ? 'song' : 'beat', pct: 75 };
  const every: StrumWay = plain ? 'song' : 'beat';
  if (fit[every] >= 75) return { way: every, pct: 75 };
  return { way: 'bar', pct: Math.min(90, stepUnder(fit.bar)) };
}

/** The chords that were held small when the band last played a song, and are held whole now. */
export function grownIn(play: PlayRecord | undefined): string[] {
  return (play?.small ?? []).filter((c) => !isSmall(c));
}

const WAYS: StrumWay[] = ['bar', 'beat', 'song'];

/** The easier of two places to start from: less of the strum first, and then less speed. */
function easier(a: BandPlace, b: BandPlace): BandPlace {
  const less = WAYS.indexOf(a.way) - WAYS.indexOf(b.way);
  if (less === 0) return { way: a.way, pct: Math.min(a.pct, b.pct) };
  const low = less < 0 ? a : b;
  return low.way === 'bar' ? low : { way: low.way, pct: Math.min(a.pct, b.pct) };
}

/**
 * Where a song is taken up with the band: where it was left last time, or at
 * the speed the coach has heard it held at, or else at what these hands can
 * keep up with.
 */
export function bandPlace(song: Song, kept: { play?: PlayRecord; state?: SongState; mine?: boolean; pattern?: boolean }, fit: Record<StrumWay, number> | undefined): BandPlace {
  const { play, state, mine, pattern } = kept;
  const strummed = song.kind === 'strum';
  const plain = plainStrum(song);
  // Learned with the coach since the band last played it: the band takes it up from there, not from where it was left.
  const since = state?.learned === true && (state.learnedOn ?? '') > (play?.lastOn ?? '') && !((!strummed || play?.way === 'song') && play !== undefined && play.pct >= (state.held ?? 0));
  // A tune or a picked piece has only its speed.
  if (!strummed) return { way: 'song', pct: play && !since ? nearestStep(play.pct) : mine ? stepUnder(state?.held ?? 100) : 75 };
  if (play && !since) {
    // Records from before the strum was kept do not say which it was. One strum a beat, until the pattern has been taught.
    const way = play.way ?? (pattern ? 'song' : 'beat');
    const left: BandPlace = { way: way === 'beat' && plain ? 'song' : way, pct: nearestStep(play.pct) };
    // A chord that has grown from one finger to a whole hand since then makes new changes of the old ones. The song is taken up at what the hands can do with those.
    return grownIn(play).length > 0 ? easier(left, bandStart({ plain, fit })) : left;
  }
  if (mine) return { way: 'song', pct: stepUnder(state?.held ?? 100) };
  return bandStart({ plain, fit });
}

/**
 * What the band offers after a time through, from how it felt. Once at one
 * strum a bar is enough to try every beat, when the hands are ready for it.
 * After that it takes feeling good twice to go up. Losing the place more than
 * once brings a little less to do, and then a slower speed.
 */
export function bandNext(now: BandPlace, felt: 'rough' | 'nearly' | 'good', good: number, hints: BandHints = {}): BandPlace {
  const { plain, fit, speedOnly } = hints;
  const up = BAND_STEPS.find((p) => p > now.pct);
  const down = BAND_STEPS.filter((p) => p < now.pct).pop();
  const every: StrumWay = plain ? 'song' : 'beat';
  if (speedOnly) return { way: now.way, pct: (felt === 'rough' ? down : felt === 'good' && good >= 2 ? up : undefined) ?? now.pct };
  if (felt === 'rough') {
    if (now.way === 'song' && !plain) return { way: 'beat', pct: now.pct };
    if (now.way !== 'bar' && now.pct <= 75) return { way: 'bar', pct: 75 };
    return { way: now.way, pct: down ?? now.pct };
  }
  if (felt === 'good') {
    if (now.way === 'bar') {
      if (!fit || fit[every] >= 60) return { way: every, pct: Math.min(75, fit ? stepUnder(Math.max(60, fit[every])) : 75, Math.max(60, now.pct)) };
      // Near the song's real speed there is little more to be had from one strum a bar. Every beat is worth a try, slowly.
      return now.pct >= 90 ? { way: every, pct: 60 } : { way: 'bar', pct: up ?? now.pct };
    }
    if (good >= 2) {
      if (now.way === 'beat' && !plain) return { way: 'song', pct: Math.min(75, now.pct) };
      if (up !== undefined) return { way: now.way, pct: up };
    }
  }
  return now;
}

export interface SongbookInput {
  known: string[];
  lessons: Record<string, LessonProgress>;
  songs: Record<string, SongState>;
  plays: Record<string, PlayRecord>;
  /** Best speeds of pieces played round and round. */
  speeds?: Record<string, SpeedRecord>;
  picked: string[];
  /** The decade the learner was twenty in, as its first year. Left out, or 0 when they would rather not say. */
  twentyIn?: number;
}

/** The decades the learner can name as the one they were twenty in, by their first year. */
export const ERAS = [1950, 1960, 1970, 1980, 1990, 2000];

/** A decade, as the learner reads it. */
export function eraLabel(year: number): string {
  return year === 2000 ? 'The 2000s or later' : `The ${year}s`;
}

/**
 * A song the learner can play: learned with the coach listening, played with
 * the band at three quarters speed or more and feeling good, or, for a piece played round and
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

/**
 * The chords the lessons still to come will teach, each with the place in the
 * course of the first lesson that teaches it. A chord no lesson teaches is not
 * here, so nothing is ever promised that the course will not bring.
 */
export function chordsToCome(lessons: Record<string, LessonProgress>): Map<string, number> {
  const out = new Map<string, number>();
  lessonOrder().forEach((id, i) => {
    if (lessons[id]?.done === true) return;
    for (const c of getLesson(id).chords ?? []) if (!out.has(c)) out.set(c, i);
  });
  return out;
}

/** A list in words: "F", "F and G7", "C, F and G7". */
export function listOf(names: string[]): string {
  return names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/**
 * What a song's page says about the chords in it the learner has not been
 * taught. Only a chord a lesson ahead really teaches is said to be coming.
 */
export function chordNote(missing: string[], comes: Map<string, number>, small: (chord: string) => boolean = () => false): string {
  // Drawn small, a new chord is a finger or two, and nothing to wait for a lesson with.
  if (missing.every(small)) return `${listOf(missing)} ${missing.length === 1 ? 'is' : 'are'} new to you, and drawn small here, with a finger or two. Touch ${missing.length === 1 ? 'it' : 'one'} to see it large and hear it. Try the change to it a few times, then play.`;
  const later = missing.filter((c) => comes.has(c));
  const never = missing.filter((c) => !comes.has(c));
  const tail = 'You can try it now all the same.';
  if (never.length === 0) return `It uses ${listOf(later)}, which ${later.length === 1 ? 'is' : 'are'} still to come in the lessons. ${tail}`;
  const shapes = never.length === 1 ? 'Its shape is drawn above.' : 'Their shapes are drawn above.';
  if (later.length === 0) return `It uses ${listOf(never)}, which the lessons do not teach. ${shapes} ${tail}`;
  return `It uses ${listOf(missing)}. ${listOf(later)} ${later.length === 1 ? 'is' : 'are'} still to come in the lessons. The lessons do not teach ${listOf(never)}. ${shapes} ${tail}`;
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
export function eraDistance(song: Song, twentyIn: number | undefined): number {
  // Not said, or rather not say: every song is as near as any other.
  if (!twentyIn || song.year === undefined) return 50;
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
  /** Songs that one more chord would open, with that chord, which a lesson still to come teaches. Soonest in the course first. */
  near: Array<{ song: Song; chord: string }>;
  /** Everything else, in course order. */
  later: Song[];
}

export function songbook(input: SongbookInput): Songbook {
  const out: Songbook = { set: [], learning: [], ready: [], near: [], later: [] };
  const sort = order(input.twentyIn);
  const speeds = input.speeds ?? {};
  const comes = chordsToCome(input.lessons);
  for (const song of allSongs()) {
    const state = input.songs[song.id];
    const play = input.plays[song.id];
    if (inSet(song.id, input.songs, input.plays, speeds)) out.set.push(song);
    else if (state || play || speeds[song.id] || input.picked.includes(song.id)) out.learning.push(song);
    else if (isOpen(song, input)) out.ready.push(song);
    else {
      // One chord away only when a lesson still to come teaches that chord, and once it is known nothing else stands in the way.
      const missing = missingChords(song, input.known);
      const opens = missing.length === 1 && comes.has(missing[0]) && isOpen(song, { known: [...input.known, missing[0]], lessons: input.lessons });
      if (song.kind !== 'melody' && opens) out.near.push({ song, chord: missing[0] });
      else out.later.push(song);
    }
  }
  const last = (s: Song) => [input.songs[s.id]?.lastOn ?? '', input.plays[s.id]?.lastOn ?? '', speeds[s.id]?.lastOn ?? ''].sort().pop() ?? '';
  out.set.sort((a, b) => last(b).localeCompare(last(a)));
  out.learning.sort((a, b) => input.picked.indexOf(b.id) - input.picked.indexOf(a.id) || last(b).localeCompare(last(a)));
  out.ready.sort(sort);
  out.near.sort((a, b) => (comes.get(a.chord) ?? 99) - (comes.get(b.chord) ?? 99) || sort(a.song, b.song));
  return out;
}

/** The most of the learner's own songs, not yet begun, offered among the few for tonight. */
const OWN_TONIGHT = 6;

/** A few songs to offer tonight: a short choice, with the rest a touch away. */
export function readyTonight(book: Songbook, count = 4): Song[] {
  // The learner's own songs, not yet begun, come first, so one just written in is in sight.
  const mine = book.ready.filter((s) => shelfOf(s) === 'mine').slice(0, OWN_TONIGHT);
  // Then not four of one kind: the first of each shelf, then the rest in order.
  const seen = new Set<Shelf>();
  const firsts: Song[] = [];
  const rest: Song[] = [];
  for (const s of book.ready) {
    const shelf = shelfOf(s);
    if (shelf === 'mine') continue;
    if (shelf !== 'course' && !seen.has(shelf)) {
      seen.add(shelf);
      firsts.push(s);
    } else rest.push(s);
  }
  return [...mine, ...[...firsts, ...rest].slice(0, Math.max(0, count - mine.length))];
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
  const learned = state?.learned === true;
  const best = play?.best ?? 0;
  if (song.kind !== 'strum') {
    return [
      { name: 'Begun', done: started },
      { name: 'The notes', done: (state?.sections.some((s) => s.rung >= 2) ?? false) || learned },
      { name: 'Learned', done: learned },
      { name: 'Full speed', done: learned && (state?.held ?? 0) >= 100 },
    ];
  }
  const mine = learned || best >= BAND_SOLID;
  return [
    { name: 'Begun', done: started },
    { name: 'Through it, in time', done: mine || state?.through === true || best > 0 || (play?.bar ?? 0) > 0 },
    { name: 'A strum on every beat', done: mine || best > 0 || (state?.wholeRung ?? 0) >= 2 },
    { name: 'Learned', done: mine },
    { name: 'Full speed', done: best >= 100 || (learned && (state?.held ?? 0) >= 100) },
    { name: 'Recorded', done: Boolean(recordings) },
  ];
}
