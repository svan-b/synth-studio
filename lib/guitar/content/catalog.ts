/** Lookups over the course, with scores parsed once and kept. */

import { defaultSections, type SongInfo } from '../learn/coach';
import { fitBeat, fitBpm, roomFor, type HandLog } from '../learn/hands';
import { easyShape, isSmall, onHeld } from '../music/chords';
import { ONE_A_BAR, parseScore, raised, sliceScore, chordsUsed, type Score, type ScoreSource, type StrumWay } from '../music/score';
import { measureBeats, pulseBeats, type TimeSig } from '../music/theory';
import { LESSONS, STAGES } from './lessons';
import { SONGS } from './songs';
import type { Lesson, Music, MusicRef, Shelf, Song, Stage } from './types';

const songById = new Map(SONGS.map((s) => [s.id, s]));
const lessonById = new Map(LESSONS.map((l) => [l.id, l]));
const scoreCache = new Map<string, Score>();
// Music holds the shapes its chords are played with, so it is made again when those change.
onHeld(() => scoreCache.clear());
/** Songs the learner has added on this device. They live beside the songbook, never in it. */
let ownSongs: Song[] = [];
const ownById = new Map<string, Song>();
/** The fret the learner puts the capo at for a song of the songbook, to bring it to where they sing, by song. */
let capos: Record<string, number> = {};

/** Where the learner puts the capo, as the store holds it now. Music made before is made again. */
export function setCapos(next: Record<string, number>): void {
  if (next === capos) return;
  capos = next;
  scoreCache.clear();
}

export function getSong(id: string): Song {
  const s = songById.get(id) ?? ownById.get(id);
  if (!s) throw new Error(`Unknown song: ${id}`);
  return s;
}

export function hasSong(id: string): boolean {
  return songById.has(id) || ownById.has(id);
}

/** Is this one of the songbook's own songs, as against one the learner added? */
export function isBuiltIn(id: string): boolean {
  return songById.has(id);
}

/**
 * The learner's own songs, as the store holds them now. Any that cannot be
 * read as music are left out, so one bad entry never stops the app.
 */
export function setOwnSongs(list: Song[]): void {
  ownSongs = [];
  ownById.clear();
  // Music made from an earlier version of one of these songs is forgotten. The songbook's own my-bonnie is kept.
  for (const key of Array.from(scoreCache.keys())) if (key.startsWith('my-') && !songById.has(key.slice(0, key.lastIndexOf(':')))) scoreCache.delete(key);
  for (const song of list) {
    if (!song || typeof song.id !== 'string' || !song.id.startsWith('my-') || songById.has(song.id)) continue;
    try {
      parseScore(songSource(song, 'song'));
    } catch {
      continue;
    }
    ownSongs.push(song);
    ownById.set(song.id, song);
  }
}

/** Why a song cannot be read as music, in words for the person who wrote it, or null when it can. */
export function songProblem(song: Song): string | null {
  try {
    const score = parseScore(songSource(song, 'song'));
    if (score.measureCount === 0) return 'There is no music in it yet.';
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
}

export function getLesson(id: string): Lesson {
  const l = lessonById.get(id);
  if (!l) throw new Error(`Unknown lesson: ${id}`);
  return l;
}

/** Every song: the songbook's, then the learner's own. */
export function allSongs(): Song[] {
  return ownSongs.length > 0 ? [...SONGS, ...ownSongs] : SONGS;
}

/** The songs on one shelf. A song with no shelf named came with the course. */
export function shelfOf(song: Song): Shelf {
  return song.shelf ?? 'course';
}

export function allLessons(): Lesson[] {
  return LESSONS;
}

export function allStages(): Stage[] {
  return STAGES;
}

/** One down strum on each counted beat: the first way any song is strummed. */
export function simpleStrum(time: TimeSig): string {
  const slots = Math.round(measureBeats(time) * 2);
  if (time[1] === 8 && time[0] % 3 === 0) return Array.from({ length: slots }, (_, i) => (i % 3 === 0 ? 'D' : '.')).join('');
  return Array.from({ length: slots }, (_, i) => (i % 2 === 0 ? 'D' : '.')).join('');
}

/**
 * The capo a song is played with, or none. A song of the learner's own is
 * written as they play it, so a capo they set is on the guitar, and the band,
 * the coach and the app's own playing all sound above it. A songbook song is
 * played without one, unless the learner has put one on to sing it. Where it
 * names a capo itself, that is only a way to reach the key of the record.
 */
export function songCapo(song: Pick<Song, 'id' | 'rights' | 'capo'>): number | undefined {
  if (song.rights === 'own') return song.capo || undefined;
  return capos[song.id] || undefined;
}

/** A strummed song's tune, as high as its chords are with the capo where it is. */
export function songTune(song: Song): Score | null {
  if (!song.melody) return null;
  return raised(parseScore({ line: song.melody, time: song.time, tempo: song.tempo, pickup: song.pickup }), capos[song.id] ?? 0);
}

/** The tune of a song, to play over its chords, when the passage played is the whole song. */
export function songMelody(songId: string | null, score: Score): Score | null {
  const song = songId ? getSong(songId) : null;
  if (!song?.melody || score.measureOffset !== 0 || score.measureCount !== resolveMusic({ song: song.id }).measureCount) return null;
  return songTune(song);
}

/** The strum pattern for a way of strumming a song. */
export function strumFor(song: Pick<Song, 'time' | 'strum'>, way: StrumWay): string | undefined {
  return way === 'bar' ? ONE_A_BAR : way === 'beat' ? simpleStrum(song.time) : song.strum;
}

/** A strum pattern as the screen shows it, one character for each eighth note. One strum a bar is a strum and then room to move. */
export function strumShown(song: Pick<Song, 'time' | 'strum'>, way: StrumWay): string | undefined {
  return way === 'bar' ? 'D'.padEnd(Math.round(measureBeats(song.time) * 2), '.') : strumFor(song, way);
}

/** Is the song's own strum just one strum a beat? */
export function plainStrum(song: Pick<Song, 'time' | 'strum' | 'kind'>): boolean {
  return song.kind === 'strum' && (song.strum === undefined || song.strum.replace(/\s+/g, '') === simpleStrum(song.time));
}

function songSource(song: Song, way: StrumWay): ScoreSource {
  return {
    time: song.time,
    tempo: song.tempo,
    pickup: song.pickup,
    line: song.line,
    chart: song.chart,
    strum: song.kind === 'strum' ? strumFor(song, way) : song.strum,
    pick: song.pick,
    variants: song.variants,
    capo: songCapo(song),
  };
}

/** A song as playable music: strummed as it is meant to go, or with less of the strum while it is being learned. */
export function songScore(id: string, way: StrumWay = 'song'): Score {
  const key = `${id}:${way}`;
  let s = scoreCache.get(key);
  if (!s) {
    s = parseScore(songSource(getSong(id), way));
    scoreCache.set(key, s);
  }
  return s;
}

export function songInfo(id: string): SongInfo {
  const song = getSong(id);
  const score = songScore(id);
  // A song with named parts is practised part by part: a verse, a chorus. Otherwise in phrases of four bars.
  const sections: Array<[number, number]> = song.sections
    ? song.sections.map(([a, b]) => [a - 1, b - 1])
    : song.parts && song.parts.length > 0
      ? song.parts.map((p) => [p.from - 1, p.to - 1] as [number, number])
      : defaultSections(score.measureCount, score.pickup > 0);
  return { id, title: song.title, kind: song.kind, sections, measures: score.measureCount, pulse: song.tempo / pulseBeats(song.time), plain: plainStrum(song) };
}

/** Percent of a song's speed these hands can keep up with now, for each way of strumming it. */
export function songFit(id: string, hands: HandLog): Record<StrumWay, number> | undefined {
  const song = getSong(id);
  if (song.kind !== 'strum') return undefined;
  const pct = (way: StrumWay) => (fitBpm(songScore(id, way), hands) / song.tempo) * 100;
  return { bar: pct('bar'), beat: pct('beat'), song: pct('song') };
}

/** A song for the coach, with the beat set to these hands. */
export function songInfoFor(id: string, hands: HandLog): SongInfo {
  const info = songInfo(id);
  if (info.kind !== 'strum') return info;
  const variants = getSong(id).variants ?? {};
  const easier = songChords(id).filter((c) => !variants[c] && !isSmall(c) && easyShape(c) !== null);
  return { ...info, fit: songFit(id, hands), hard: fitBeat(songScore(id, 'bar'), hands).hard ?? undefined, easier };
}

/** The chords of a song that are held small now. */
export function heldSmall(id: string): string[] {
  const variants = getSong(id).variants ?? {};
  return songChords(id).filter((c) => !variants[c] && isSmall(c));
}

/** The chords a song uses, in the order they first come. */
export function songChords(id: string): string[] {
  return chordsUsed(songScore(id));
}

function isRef(m: Music): m is MusicRef {
  return (m as MusicRef).song !== undefined;
}

/** A lesson's music, written inline or taken from a song. */
export function resolveMusic(m: Music): Score {
  if (isRef(m)) {
    const score = songScore(m.song);
    if (m.from === undefined && m.to === undefined) return score;
    return sliceScore(score, (m.from ?? 1) - 1, (m.to ?? score.measureCount) - 1);
  }
  const key = JSON.stringify(m);
  let s = scoreCache.get(key);
  if (!s) {
    s = parseScore(m);
    scoreCache.set(key, s);
  }
  return s;
}

/** A lesson's music with less of the strum, where there is a strum to thin out. */
function thinned(m: Music, way: StrumWay): Score {
  if (way === 'song') return resolveMusic(m);
  if (isRef(m)) {
    const score = songScore(m.song, way);
    if (m.from === undefined && m.to === undefined) return score;
    return sliceScore(score, (m.from ?? 1) - 1, (m.to ?? score.measureCount) - 1);
  }
  if (!m.chart || m.pick) return resolveMusic(m);
  return resolveMusic({ ...m, strum: strumFor({ time: m.time ?? [4, 4], strum: m.strum }, way) });
}

export interface SetToHands {
  score: Score;
  way: StrumWay;
  /** Percent of the written speed. */
  pct: number;
}

/**
 * A lesson's music with a beat, set to these hands. It is played as written
 * where they can keep up with it, and slower where they cannot. Where slower
 * is not enough, there is less of the strum: one on each beat, and then one a
 * bar, which leaves the rest of the bar to change chord. A strum to `keep` is
 * what the lesson is about, so it is only ever slowed.
 */
export function setToHands(music: Music, pct: number, hands: HandLog, way: StrumWay = 'song', keep = false): SetToHands {
  const written = thinned(music, way);
  if (written.kind !== 'strum') return { score: written, way, pct };
  const pulse = written.tempo / pulseBeats(written.time);
  const least = Math.min(80, Math.max(50, Math.ceil((40 / pulse) * 20) * 5));
  const ways: StrumWay[] = keep ? [way] : way === 'song' ? ['song', 'beat', 'bar'] : way === 'beat' ? ['beat', 'bar'] : ['bar'];
  for (const w of ways) {
    const score = thinned(music, w);
    const fit = (fitBpm(score, hands) / score.tempo) * 100;
    const at = fit >= pct * 0.95 ? pct : fit >= least ? Math.min(pct, Math.max(least, Math.floor(fit / 5) * 5)) : null;
    if (at !== null) return { score: roomFor(score, hands, (score.tempo * at) / 100), way: w, pct: at };
  }
  const slowest = Math.min(pct, least);
  if (keep) return { score: roomFor(written, hands, (written.tempo * slowest) / 100), way, pct: slowest };
  return { score: thinned(music, 'bar'), way: 'bar', pct: slowest };
}

/** What a change taken out of a song keeps of it: the shapes its chords are played with, and the capo they sound above. */
type ChangeOf = Pick<Song, 'id' | 'variants' | 'rights' | 'capo'>;

/** The chords the band plays under a tune, or undefined where none are written. They begin at the tune's first full bar. */
export function songBacking(song: Song): Score | undefined {
  if (song.kind !== 'melody' || !song.backing) return undefined;
  return parseScore({ time: song.time, tempo: song.tempo, chart: song.backing, strum: simpleStrum(song.time), variants: song.variants, capo: songCapo(song) });
}

/** Back and forth between two chords, one strum each, as many changes as asked, as they are played in the song they come from. */
export function changeScore(from: string, to: string, changes: number, tempo = 60, song?: ChangeOf | Pick<Song, 'variants'>): Score {
  const chords = Array.from({ length: changes + 1 }, (_, i) => (i % 2 === 0 ? from : to));
  return parseScore({ line: chords.map((c) => `[${c}]w`).join(' | '), tempo, time: [4, 4], variants: song?.variants, capo: song && 'id' in song ? songCapo(song) : undefined });
}

/** One change on its own, in time: a bar of each chord, round and round, four changes in all. */
export function changeLoop(from: string, to: string, way: StrumWay, song: ChangeOf & Pick<Song, 'time' | 'strum' | 'tempo'>): Score {
  return resolveMusic({ time: song.time, tempo: song.tempo, chart: [from, to, from, to, from].join(' | '), strum: strumFor(song, way), variants: song.variants, capo: songCapo(song) });
}

/** Lessons in course order. */
export function lessonOrder(): string[] {
  return STAGES.flatMap((s) => s.lessons);
}

/**
 * The course proper goes in order, up to this stage. The stages after it are
 * roads of their own. They all open together once it is done, and can be
 * taken in any order, since someone who longs to take a solo should not have
 * to learn to pick first.
 */
export const LAST_OF_COURSE = 6;

/** The stages after the course proper, each a road of its own. */
export function roads(): Stage[] {
  return STAGES.filter((s) => s.id > LAST_OF_COURSE);
}

/**
 * The lesson to take next, or null when every one is done. After the course
 * proper it stays on the road the learner was on last, by when each lesson was
 * last `touched`, as a day, or nothing for never.
 */
export function nextUp(done: (id: string) => boolean, touched: (id: string) => string = () => ''): string | null {
  const next = STAGES.filter((s) => s.id <= LAST_OF_COURSE)
    .flatMap((s) => s.lessons)
    .find((id) => !done(id));
  if (next) return next;
  const last = (s: Stage) => s.lessons.map(touched).sort().pop() ?? '';
  const left = roads().filter((s) => s.lessons.some((id) => !done(id)));
  const begun = left.filter((s) => last(s) !== '' || s.lessons.some(done)).sort((a, b) => last(b).localeCompare(last(a)));
  return (begun[0] ?? left[0])?.lessons.find((id) => !done(id)) ?? null;
}

/** A lesson opens once the one before it is done. The first of each road opens when the course proper is. One that has been taken stays open, whatever has come in before it since. */
export function lessonUnlocked(id: string, done: (id: string) => boolean): boolean {
  if (done(id)) return true;
  const order = lessonOrder();
  const i = order.indexOf(id);
  if (i <= 0) return true;
  const road = roads().find((s) => s.lessons[0] === id);
  const before = road ? STAGES.filter((s) => s.id <= LAST_OF_COURSE).pop()!.lessons.slice(-1)[0] : order[i - 1];
  return done(before);
}

/** Chords the finished lessons have taught, small or whole, in the order they were taught. */
export function chordsKnown(done: (id: string) => boolean): string[] {
  const out: string[] = [];
  for (const id of lessonOrder()) {
    if (!done(id)) continue;
    const l = getLesson(id);
    for (const c of [...(l.small ?? []), ...(l.chords ?? [])]) if (!out.includes(c)) out.push(c);
  }
  return out;
}

/** The lesson that teaches the whole of a chord, if one does. */
export function lessonForChord(chord: string): Lesson | null {
  return LESSONS.find((l) => l.chords?.includes(chord)) ?? null;
}

/** Songs whose every chord the learner knows: ones they could play today. */
export function playableSongs(known: string[]): Song[] {
  return SONGS.filter((s) => s.kind === 'strum' && songChords(s.id).every((c) => known.includes(c)));
}

/** The lesson that brings a song, if one does. */
export function lessonForSong(id: string): Lesson | null {
  return LESSONS.find((l) => l.songs?.includes(id)) ?? null;
}
