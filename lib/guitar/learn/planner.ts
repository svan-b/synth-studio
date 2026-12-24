/**
 * Builds the daily session: short, varied, and sized to the time the learner
 * has. It always opens by tuning up, brings new material early while
 * attention is fresh, gives most of the time to songs, adds one different
 * skill for contrast, and ends with the band, on a short set of songs they
 * can play.
 *
 * Two songs are in hand at a time and take turns: the one nearest to being
 * theirs, and the newest, which is where the newest chords get their use.
 * Lessons keep coming. While songs pile up a day or two is left between them,
 * but never so long that a week goes by with nothing new.
 */

import { allSongs, getLesson, getSong, hasSong, lessonOrder, lessonUnlocked, songInfo } from '../content/catalog';
import { dayKey } from '../util/emitter';
import { atFullSpeed, songProgress, type SongState } from './coach';
import { isDue, type StoredCard } from './srs';
import { BAND_SOLID, inSet, oneChord, setWords } from './songbook';
import type { LessonProgress, PlayRecord, SessionPlace, SpeedRecord } from './store';

export type DrillKind = 'recall' | 'changes' | 'rhythm' | 'ear';

export type Block = (
  | { kind: 'tune'; id: 'tune' }
  | { kind: 'lesson'; id: string }
  | { kind: 'song'; id: string }
  /** A song played along with the band, with nobody listening. With `set`, several, one after another and each played once: `id` is the first. */
  | { kind: 'band'; id: string; set?: string[] }
  | { kind: 'drill'; id: DrillKind }
) & {
  minutes: number;
  title: string;
  detail: string;
  /** Passed over, in the session it is part of. */
  skipped?: boolean;
};

export interface PlanInput {
  minutes: number;
  lessons: Record<string, LessonProgress>;
  songs: Record<string, SongState>;
  cards: Record<string, StoredCard>;
  days?: Record<string, unknown>;
  drills?: Record<string, { lastOn?: string } | undefined>;
  /** The day's session is done. This is extra practice, with nothing new in it. */
  again?: boolean;
  now?: Date;
  /** Songs the learner has chosen to learn, most recent last. */
  picked?: string[];
  /** Playing along with the band, by song. */
  plays?: Record<string, PlayRecord>;
  /** Best speeds of pieces played round and round, by song. */
  speeds?: Record<string, SpeedRecord>;
}

const done = (lessons: Record<string, LessonProgress>) => (id: string) => lessons[id]?.done === true;

/** Songs the learner has been brought to, in the order they were met. A song from a lesson marked as known is left out unless opened. */
export function introducedSongs(lessons: Record<string, LessonProgress>, songs: Record<string, SongState> = {}): string[] {
  const out: string[] = [];
  for (const id of lessonOrder()) {
    if (!lessons[id]?.done) continue;
    for (const s of getLesson(id).songs ?? []) {
      if (lessons[id].skipped && !songs[s]) continue;
      if (!out.includes(s)) out.push(s);
    }
  }
  return out;
}

/** The lesson that opens each exercise. Before it, the exercise would ask for something not yet taught. */
export const DRILL_LESSON: Record<DrillKind, string> = {
  recall: 'e-and-e7',
  changes: 'a-chord',
  rhythm: 'steady-hand',
  ear: 'meet-guitar',
};

export const DRILL_LABEL: Record<DrillKind, [string, string]> = {
  recall: ['Chord check', 'Play the chords you know, from their names'],
  changes: ['One minute changes', 'How many clean changes in a minute'],
  rhythm: ['Strumming', 'Strum patterns in time with the click'],
  ear: ['Ear', 'Tell sounds apart by listening'],
};

export function openDrills(lessons: Record<string, LessonProgress>): DrillKind[] {
  const order: DrillKind[] = ['changes', 'rhythm', 'ear', 'recall'];
  return order.filter((k) => lessons[DRILL_LESSON[k]]?.done === true);
}

/** The day a song was last played, whichever way. */
function lastPlayed(id: string, songs: Record<string, SongState>, plays: Record<string, PlayRecord>): string {
  return [songs[id]?.lastOn ?? '', plays[id]?.lastOn ?? ''].sort().pop() ?? '';
}

/**
 * Songs the learner can get through in time, not played today, with the one
 * left longest first: that is the one a play through does most for.
 */
export function songsToEndOn(songs: Record<string, SongState>, today: string, plays: Record<string, PlayRecord> = {}): string[] {
  return allSongs()
    .map((s) => s.id)
    .filter((id) => (songs[id]?.learned || songs[id]?.through || (plays[id]?.best ?? 0) >= BAND_SOLID || (plays[id]?.bar ?? 0) > 0) && lastPlayed(id, songs, plays) !== today)
    .sort((a, b) => lastPlayed(a, songs, plays).localeCompare(lastPlayed(b, songs, plays)));
}

/** Has the band a part in this song? A strummed one always, and a tune or a picked piece when there are chords written for it. */
function bandPlays(id: string): boolean {
  const song = getSong(id);
  return song.kind === 'strum' || Boolean(song.backing || song.chart);
}

/**
 * The song the learner chose most lately that is not yet one they can play.
 * Their own choice comes before the course's, in every session. A song on
 * their set list, by whichever road it got there, gives way to the next pick.
 */
export function pickedSong(picked: string[], songs: Record<string, SongState>, plays: Record<string, PlayRecord>, speeds: Record<string, SpeedRecord> = {}): string | null {
  for (let i = picked.length - 1; i >= 0; i--) {
    const id = picked[i];
    if (!hasSong(id)) continue;
    if (inSet(id, songs, plays, speeds)) continue;
    return id;
  }
  return null;
}

/**
 * The songs of the course in hand, two at most: the one nearest to being the
 * learner's, and the newest. A new song brings the newest chords into use
 * while they are fresh, and the other gets finished.
 */
export function songsInHand(lessons: Record<string, LessonProgress>, songs: Record<string, SongState>, plays: Record<string, PlayRecord> = {}, speeds: Record<string, SpeedRecord> = {}): string[] {
  const waiting = waitingSongs(lessons, songs, plays, speeds);
  if (waiting.length <= 1) return waiting;
  const far = (id: string) => songProgress(songInfo(id), songs[id]);
  const nearest = waiting.slice().sort((a, b) => far(b) - far(a) || waiting.indexOf(a) - waiting.indexOf(b))[0];
  for (const id of lessonOrder().reverse()) {
    if (!lessons[id]?.done) continue;
    const newest = (getLesson(id).songs ?? []).find((s) => s !== nearest && waiting.includes(s));
    if (newest) return [nearest, newest];
  }
  return [nearest, waiting.find((id) => id !== nearest) as string];
}

/** The song to work on now: of the two in hand, the one not played for longer. One already on the set list is not waiting. */
export function currentSong(lessons: Record<string, LessonProgress>, songs: Record<string, SongState>, plays: Record<string, PlayRecord> = {}, speeds: Record<string, SpeedRecord> = {}): string | null {
  const hand = songsInHand(lessons, songs, plays, speeds);
  if (hand.length === 0) return null;
  return hand.slice().sort((a, b) => lastPlayed(a, songs, plays).localeCompare(lastPlayed(b, songs, plays)))[0];
}

/** Songs the lessons have brought that are not yet the learner's: learned with the coach, made theirs with the band, or played round at full speed. */
export function waitingSongs(lessons: Record<string, LessonProgress>, songs: Record<string, SongState>, plays: Record<string, PlayRecord> = {}, speeds: Record<string, SpeedRecord> = {}): string[] {
  return introducedSongs(lessons, songs).filter((id) => !inSet(id, songs, plays, speeds));
}

/** Songs that may wait to be learned before new lessons are spaced out. */
export const SONGS_IN_HAND = 2;

/** Days of practice to leave after a lesson, by how many songs are waiting. Never more than three: something new keeps coming. */
function daysBetweenLessons(waiting: number): number {
  return waiting < SONGS_IN_HAND ? 0 : waiting < 5 ? 1 : waiting < 9 ? 2 : 3;
}

export type Held = 'taken' | 'songs' | 'turn';

export function songDueForReview(songs: Record<string, SongState>, cards: Record<string, StoredCard>, now: Date): string | null {
  for (const s of allSongs()) if (songs[s.id]?.learned && isDue(cards[`song:${s.id}`], now)) return s.id;
  return null;
}

/** Chords whose review has come round, soonest due first. */
export function dueChords(cards: Record<string, StoredCard>, now: Date): string[] {
  return Object.keys(cards)
    .filter((id) => id.startsWith('chord:') && isDue(cards[id], now))
    .sort((a, b) => new Date(cards[a].due).getTime() - new Date(cards[b].due).getTime())
    .map((id) => id.slice(6));
}

/** Minutes a day may run over what was asked for. */
const OVER = 2;
/** Minutes for one song with the band at the end of the day. */
const SHORTEST_END = 2;

export function planSession(input: PlanInput): Block[] {
  return planDay(input).blocks;
}

export function planDay(input: PlanInput): { blocks: Block[]; upNext: string | undefined; held: Held | null; waiting: string[]; comesIn: number | null } {
  const now = input.now ?? new Date();
  const today = dayKey(now);
  const isDone = done(input.lessons);
  const budget = input.minutes;

  // Every session starts with the guitar in tune. A guitar drifts from day to day, and nothing sounds right out of tune.
  const tune: Block = { kind: 'tune', id: 'tune', minutes: 1, title: 'Tune up', detail: 'Every string in tune before you play' };

  const due = dueChords(input.cards, now);
  const recall: Block | null =
    due.length > 0 && input.lessons[DRILL_LESSON.recall]?.done
      ? { kind: 'drill', id: 'recall', minutes: 2, title: 'Chord check', detail: due.length === 1 ? `${due[0]} is due for a check` : `${due.length} chords are due for a check` }
      : null;

  // One new lesson, early, while attention is fresh. The first is short and ends with a band, and the second brings a whole song, so where there is time they share the first day.
  const order = lessonOrder();
  const taken = Object.values(input.lessons).filter((l) => l.done && !l.skipped && l.doneOn);
  const lessonToday = taken.some((l) => l.doneOn === today);
  const takenIds = order.filter((id) => input.lessons[id]?.done && !input.lessons[id]?.skipped);
  const roomForTwo = budget + OVER >= getLesson(order[0]).minutes + 5;
  const onlyTheFirst = roomForTwo && takenIds.length === 1 && takenIds[0] === order[0];
  const upNext = order.find((id) => !isDone(id) && lessonUnlocked(id, isDone));
  const lastLesson = taken.map((l) => l.doneOn as string).sort().pop();
  const practised = Object.keys(input.days ?? {})
    .filter((d) => d < today)
    .sort();

  const plays = input.plays ?? {};
  const speeds = input.speeds ?? {};
  const waiting = waitingSongs(input.lessons, input.songs, plays, speeds);
  const daysSince = lastLesson ? practised.filter((d) => d > lastLesson).length : 0;
  const leave = daysBetweenLessons(waiting.length);
  let held: Held | null = null;
  if (input.again || (lessonToday && !onlyTheFirst)) held = 'taken';
  else if (lastLesson && daysSince < leave) held = 'songs';

  const lessonBlock = (id: string): Block => {
    const l = getLesson(id);
    return { kind: 'lesson', id, minutes: l.minutes, title: l.title, detail: l.summary };
  };
  let lesson: Block | null = upNext && !held ? lessonBlock(upNext) : null;
  const second: Block | null = lesson && roomForTwo && upNext === order[0] && order.length > 1 ? lessonBlock(order[1]) : null;

  // A song of the learner's own choosing leads. Strummed, it is played with the band, unless the coach is already part way through it.
  const ownId = pickedSong(input.picked ?? [], input.songs, plays, speeds);
  let own: Block | null = null;
  if (ownId) {
    const picked = getSong(ownId);
    const coached = input.songs[ownId] !== undefined;
    own =
      picked.kind === 'strum' && !coached
        ? { kind: 'band', id: ownId, minutes: budget >= 20 ? 6 : 5, title: picked.title, detail: plays[ownId] ? 'Your choice. Play it with the band again' : 'Your choice. Play it with the band' }
        : { kind: 'song', id: ownId, minutes: budget >= 20 ? 6 : 5, title: picked.title, detail: coached ? `Your choice. Carry on, ${Math.round(songProgress(songInfo(ownId), input.songs[ownId]) * 100)} percent learned` : 'Your choice. Start learning it' };
  }

  const courseId = currentSong(input.lessons, input.songs, plays, speeds);
  const songId = courseId === ownId ? null : courseId;
  let song: Block | null = null;
  if (songId) {
    const p = songProgress(songInfo(songId), input.songs[songId]);
    song = {
      kind: 'song',
      id: songId,
      minutes: budget >= 20 ? 7 : 5,
      title: getSong(songId).title,
      detail: p === 0 ? 'Start learning this song' : `Carry on, ${Math.round(p * 100)} percent learned`,
    };
  }

  const reviewId = songDueForReview(input.songs, input.cards, now);
  const review: Block | null =
    reviewId && reviewId !== songId ? { kind: 'song', id: reviewId, minutes: 3, title: getSong(reviewId).title, detail: atFullSpeed(songInfo(reviewId), input.songs[reviewId]) ? 'Play it through to keep it in your fingers' : 'Play it through, then try it a little faster' } : null;

  const open = openDrills(input.lessons).filter((k) => k !== 'recall');
  const dayIndex = Math.floor(new Date(today + 'T12:00:00').getTime() / 86400000);
  const turn = open.map((_, i) => open[(dayIndex + i) % Math.max(1, open.length)]);
  const last = (k: DrillKind) => input.drills?.[k]?.lastOn ?? '';
  const kinds = input.drills ? turn.slice().sort((a, b) => last(a).localeCompare(last(b))) : turn;
  const drillOf = (k: DrillKind): Block => ({ kind: 'drill', id: k, minutes: k === 'changes' ? 2 : 3, title: DRILL_LABEL[k][0], detail: DRILL_LABEL[k][1] });
  const drill = kinds.length > 0 ? drillOf(kinds[0]) : null;

  // With little time, a new lesson and a song do not both fit. They take the days in turn.
  if (lesson && !second && song && lesson.minutes + song.minutes + tune.minutes > budget + OVER) {
    const lastDay = practised[practised.length - 1];
    if (lastLesson && lastDay && lastLesson >= lastDay) {
      lesson = null;
      held = 'turn';
    }
  }

  // On a day with no new lesson and time for it, the other song in hand shares the session.
  const otherId = !lesson && songId && budget >= 20 ? songsInHand(input.lessons, input.songs, plays, speeds).find((id) => id !== songId && id !== ownId) : undefined;
  let song2: Block | null = null;
  if (otherId) {
    const p = songProgress(songInfo(otherId), input.songs[otherId]);
    song2 = { kind: 'song', id: otherId, minutes: 5, title: getSong(otherId).title, detail: p === 0 ? 'Start learning this song' : `Carry on, ${Math.round(p * 100)} percent learned` };
  }

  // The session ends with the band, on a short set of songs they can get through, each played once: the best minutes of the
  // day come last. Room for one song is kept from the start, and nothing that could wait for tomorrow takes it.
  const rested = songsToEndOn(input.songs, today, plays);
  const keep = rested.some((id) => id !== ownId) ? SHORTEST_END : 0;

  // The very first lesson teaches tuning itself, so the first day starts with it instead.
  const blocks: Block[] = isDone(order[0]) ? [tune] : [];
  let total = blocks.length > 0 ? tune.minutes : 0;
  const add = (b: Block | null) => {
    if (!b) return;
    if (total + b.minutes > budget + OVER) return;
    blocks.push(b);
    total += b.minutes;
  };
  const fits = (minutes: number) => total + minutes <= budget + OVER;
  /** Room for so many minutes more, found by taking a minute or two from the longest song of the day where there is none. */
  const makeRoom = (minutes: number): boolean => {
    const short = total + minutes - (budget + OVER);
    if (short <= 0) return true;
    const long = blocks.filter((b) => b.kind === 'song' || b.kind === 'band').sort((a, b) => b.minutes - a.minutes)[0];
    if (!long || long.minutes - short < 4) return false;
    long.minutes -= short;
    total -= short;
    return true;
  };
  const crowded = recall && lesson && !fits(recall.minutes + lesson.minutes + keep);
  add(crowded ? null : recall);
  if (lesson) {
    // A lesson is never left out for time. It is the one new thing of the day.
    blocks.push(lesson);
    total += lesson.minutes;
  }
  if (lesson && second) {
    blocks.push(second);
    total += second.minutes;
  }
  add(own);
  add(song);
  if (song2 && fits(song2.minutes + keep)) add(song2);
  if (review && makeRoom(review.minutes + keep)) add(review);
  const yesterday = dayKey(new Date(new Date(today + 'T12:00:00').getTime() - 86400000));
  const before = (list: string[]) => list.filter((id) => lastPlayed(id, input.songs, plays) < yesterday);
  /**
   * The end of the day, made of songs that are not already in it: as long a set as there is time for, and one song at the
   * least, if that takes a minute from the song before it.
   *
   * Songs left for a while lead the set, since those are the ones about to slip away. While there are few, the one just worked
   * on joins them, at the end, now with everyone behind it. A song played yesterday sits out, so that no day is the day before
   * over again, unless there is nothing else to end on.
   */
  const findEnd = (): Block | null => {
    const on = blocks.map((b) => b.id);
    const free = rested.filter((id) => !on.includes(id));
    const full = free.filter((id) => bandPlays(id) && !oneChord(id));
    const thin = free.filter(oneChord);
    const worked = songId && on.includes(songId) && input.songs[songId]?.through && getSong(songId).kind === 'strum' ? [songId] : [];
    let some = [...before(full), ...worked, ...before(thin)].slice(0, budget >= 30 ? 4 : budget >= 20 ? 3 : 2);
    if (some.length === 0) some = [...full, ...thin].slice(0, 1);
    const alone = free.find((id) => !bandPlays(id));
    /** The end with so many songs in it. The ones first in line stay longest. */
    const endOn = (n: number): Block | null => {
      const chosen = some.slice(0, n);
      const set = [...chosen.filter((id) => !worked.includes(id)), ...chosen.filter((id) => worked.includes(id))];
      if (set.length > 1) return { kind: 'band', id: set[0], set, minutes: Math.ceil(set.length * 1.5), title: 'Your set', detail: `${setWords(set)}, with the band` };
      if (set.length === 1) return { kind: 'band', id: set[0], minutes: SHORTEST_END, title: getSong(set[0]).title, detail: worked.includes(set[0]) ? "Today's song, with the band behind you" : 'End with the band, on a song you can play' };
      return alone ? { kind: 'song', id: alone, minutes: SHORTEST_END, title: getSong(alone).title, detail: 'End on something you play well' } : null;
    };
    for (let n = Math.max(1, some.length); n > 0; n--) {
      const end = endOn(n);
      if (end && (fits(end.minutes) || (n === 1 && makeRoom(end.minutes)))) return end;
    }
    return null;
  };
  let ending = findEnd();
  // In the first days the song that has come back for review may be the only one there is to end on. It is then kept for the
  // end, with the band, and its review waits until there is another.
  if (!ending && review && blocks.includes(review)) {
    const at = blocks.indexOf(review);
    blocks.splice(at, 1);
    total -= review.minutes;
    ending = findEnd();
    if (!ending) {
      blocks.splice(at, 0, review);
      total += review.minutes;
    }
  }
  // An exercise goes before it where there is time for both.
  if (drill && fits(drill.minutes + (ending?.minutes ?? 0))) add(drill);
  add(ending);

  let spare = budget - total;
  const main = blocks.find((b) => b.kind === 'song' && b.id === songId);
  const also = song2 && blocks.includes(song2) ? song2 : null;
  if (main && spare >= 1) {
    const more = Math.min(spare, 8);
    const toOther = also ? Math.floor(more / 2) : 0;
    main.minutes += more - toOther;
    if (also) also.minutes += toOther;
    spare -= more;
  }
  const other = kinds.length > 1 ? kinds[1] : null;
  if (spare >= 3 && drill && other && other !== drill.id && blocks.includes(drill)) {
    const at = ending && blocks.includes(ending) ? blocks.indexOf(ending) : blocks.length;
    blocks.splice(at, 0, drillOf(other));
  }
  const comesIn = held === 'songs' ? Math.max(1, leave - daysSince) : null;
  return { blocks, upNext, held: upNext && !blocks.some((b) => b.kind === 'lesson') ? (held ?? 'taken') : null, waiting, comesIn };
}

export function planMinutes(blocks: Block[]): number {
  return blocks.reduce((a, b) => a + b.minutes, 0);
}

/**
 * Today's session, when it was begun and left part way: its parts as they were
 * begun, and the one to do next. A lesson taken on its own since then is not
 * asked for a second time.
 */
export function sessionLeft(at: SessionPlace | null, today: string, isDone: (lesson: string) => boolean): SessionPlace | null {
  if (!at || at.day !== today || at.index <= 0) return null;
  const blocks = at.blocks.filter((b, i) => i < at.index || b.kind !== 'lesson' || !isDone(b.id));
  return at.index < blocks.length ? { ...at, blocks } : null;
}
