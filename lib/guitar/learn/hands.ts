/**
 * How long each chord change takes these hands, measured and not guessed.
 *
 * What stops a beginner's song is the change. A teacher sitting beside them
 * sees how long it takes and sets the beat to suit. The app can do the same,
 * because it hears every change made in the learner's own time: in a lesson,
 * in a song while the music waits, in the minute of changes. Each run with
 * the beat then says whether the time it gave was enough.
 *
 * Teachers set sixty changes a minute, one a second, as the goal of the first
 * months. Ten to twenty is where most people start. A beat that asks for the
 * goal on the fourth day is a wall, so the beat is set from here instead.
 */

import type { ChangeStat } from '../engine/follow';
import { easyShape, fingersMoving, fullShape, hasShape, isSmall, markedVariant, shapeFor, slidesBy, type Shape } from '../music/chords';
import { changeRoom, makeRoom, type Score } from '../music/score';
import { pulseBeats } from '../music/theory';

export interface ChangeTime {
  /** Seconds from a strum of one chord to a strum of the other. */
  s: number;
  /** Changes it rests on. */
  n: number;
  /** The day it was last heard. */
  on: string;
  /** The first time it was ever heard, and then where it stood at the end of each day, oldest first, to show how far these hands have come. */
  h?: Array<[string, number]>;
}

/** Days kept for each change. The first is kept for good, since that is the one to look back at. */
const KEPT_DAYS = 40;

/** By pair of chords, the same whichever way round. */
export type HandLog = Record<string, ChangeTime>;

/** Put after the name of a chord that was held small. A change between small shapes is not the same change as between full ones, and says little of how long that will take. */
const SMALL = '*';

/** The key a pair of chords is kept under, the same whichever way round, and with the shapes they are held in now. `held` marks the ones that were asked for in a shape by name. */
export function pairKey(a: string, b: string, held?: [string, string]): string {
  const named = (c: string, mark = '') => (mark ? c + mark : isSmall(c) ? c + SMALL : c);
  return [named(a, held?.[0]), named(b, held?.[1])].sort().join('|');
}

/** The two chords a key stands for, whether each was held small, and the shape each was asked for in, by its name, where it was. */
export function pairOf(key: string): { chords: [string, string]; small: [boolean, boolean]; shape: [string | undefined, string | undefined] } {
  const [a = '', b = ''] = key.split('|');
  const cut = (c: string) => (c.endsWith(SMALL) ? c.length - 1 : c.includes('^') ? c.indexOf('^') : c.length);
  const bare = (c: string) => c.slice(0, cut(c));
  const mark = (c: string) => markedVariant(c.slice(cut(c)));
  return { chords: [bare(a), bare(b)], small: [a.endsWith(SMALL), b.endsWith(SMALL)], shape: [mark(a), mark(b)] };
}

/** A change that took longer than this was a pause for something else. */
const LONGEST = 12;
const QUICKEST = 0.3;

const median = (xs: number[]): number => {
  const s = xs.slice().sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

/** About how long a change takes someone who has never made it: longer the more fingers move. */
function firstTry(key: string): number {
  const { chords, small, shape } = pairOf(key);
  if (!chords.every(hasShape)) return 5;
  const [from, to] = chords.map((c, i): Shape => (shape[i] ? shapeFor(c, shape[i]) : small[i] ? easyShape(c) : null) ?? fullShape(c));
  // A shape that slides along the neck is one move, however many fingers are in it.
  return 1.6 + 1.3 * (slidesBy(from, to) !== 0 ? 1 : fingersMoving(from, to));
}

/** How long the change under this key takes these hands now, in seconds. */
function secondsFor(log: HandLog, key: string): number {
  const own = log[key];
  if (own) return own.s;
  const shares = Object.keys(log)
    .map((k) => log[k].s / firstTry(k))
    .filter((x) => Number.isFinite(x));
  const share = shares.length > 0 ? Math.min(1.2, Math.max(0.2, median(shares))) : 1;
  return firstTry(key) * Math.sqrt(share);
}

/**
 * How long a change takes these hands now, in seconds. One not heard yet is
 * judged from the shapes, and from how quick the hands have been elsewhere:
 * practice on one change helps the others, though not as much as their own.
 */
export function changeSeconds(log: HandLog, from: string, to: string, held?: [string, string]): number {
  return secondsFor(log, pairKey(from, to, held));
}

function put(log: HandLog, key: string, s: number, n: number, day: string): HandLog {
  const before = log[key];
  const now = Math.round(Math.min(LONGEST, Math.max(QUICKEST, s)) * 100) / 100;
  // The very first time heard is the start of the line, so the first day keeps it and adds where it ended.
  const past = before?.h ?? (before ? [[before.on, before.s] as [string, number]] : []);
  const rest = past.length > 1 && past[past.length - 1][0] === day ? past.slice(0, -1) : past;
  const h = [...rest, [day, now] as [string, number]];
  return { ...log, [key]: { s: now, n: Math.min(9999, (before?.n ?? 0) + n), on: day, h: h.length > KEPT_DAYS ? [h[0], ...h.slice(-(KEPT_DAYS - 1))] : h } };
}

/** How far one change has come. */
export interface Quicker {
  from: string;
  to: string;
  small: [boolean, boolean];
  /** The shape each is held in, by its name, where it is not the usual one. */
  shape: [string | undefined, string | undefined];
  /** Seconds, the first time and now. */
  was: number;
  now: number;
  line: Array<[string, number]>;
}

/** The changes that have become quicker, the ones that came furthest first. */
export function quicker(log: HandLog): Quicker[] {
  return Object.keys(log)
    .flatMap((key) => {
      const { s, h } = log[key];
      if (!h || h.length < 2) return [];
      const { chords, small, shape } = pairOf(key);
      const was = h[0][1];
      return was - s >= 0.2 ? [{ from: chords[0], to: chords[1], small, shape, was, now: s, line: h }] : [];
    })
    .sort((a, b) => b.was / b.now - a.was / a.now);
}

function byPair<T extends { from: string; to: string; held?: [string, string] }>(list: T[]): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const c of list) {
    if (c.from === c.to) continue;
    const key = pairKey(c.from, c.to, c.held);
    out.set(key, [...(out.get(key) ?? []), c]);
  }
  return out;
}

/** Take in changes made in the learner's own time, each with how long it took. */
export function noteChanges(log: HandLog, changes: ChangeStat[], day: string): HandLog {
  let out = log;
  byPair(changes.filter((c) => c.seconds !== undefined && c.seconds > 0 && c.seconds <= LONGEST)).forEach((list, key) => {
    // A change that needed a second try took the time of both. The ones that rang at once say most, where there are any.
    const clean = list.filter((c) => c.state === 'ok');
    const now = median((clean.length > 0 ? clean : list).map((c) => c.seconds as number));
    const before = out[key]?.s;
    // A quicker time is believed sooner than a slower one: anyone may stop to think.
    out = put(out, key, before === undefined ? now : before + (now < before ? 0.6 : 0.3) * (now - before), list.length, day);
  });
  return out;
}

/** Take in a minute of changes between two chords, by how many were clean. */
export function noteMinute(log: HandLog, a: string, b: string, count: number, day: string): HandLog {
  return noteCount(log, pairKey(a, b), count, day);
}

function noteCount(log: HandLog, key: string, count: number, day: string): HandLog {
  if (count < 3) return log;
  const now = 60 / count;
  const before = log[key]?.s;
  return put(log, key, before === undefined ? now : before + 0.6 * (now - before), count, day);
}

/** What the minutes of changes say on their own, for a learner whose times were not kept until now. */
export function fromMinutes(minutes: Record<string, { history?: Array<[string, number]> }>): HandLog {
  let out: HandLog = {};
  for (const key of Object.keys(minutes)) {
    const history = minutes[key]?.history;
    if (!pairOf(key).chords.every(Boolean) || !Array.isArray(history)) continue;
    // The last few days say how quick the change is now.
    for (const [day, count] of history.slice(-3)) out = noteCount(out, key, count, day);
  }
  return out;
}

/** Take in a run with the beat: the time it gave for each change, and whether that was enough. */
export function noteRun(log: HandLog, changes: ChangeStat[], day: string): HandLog {
  let out = log;
  byPair(changes.filter((c) => c.room !== undefined && c.room > 0)).forEach((list, key) => {
    const now = secondsFor(out, key);
    const room = median(list.map((c) => c.room as number));
    const made = list.filter((c) => c.state === 'ok').length / list.length;
    // Made in time, so it takes no longer than that. Mostly late, so it takes longer.
    if (made >= 0.7 && room < now) out = put(out, key, now + 0.5 * (room - now), list.length, day);
    else if (made <= 0.4 && room > now) out = put(out, key, now + 0.5 * (room * 1.1 - now), list.length, day);
  });
  return out;
}

export interface BeatFit {
  /** The quickest beat these hands can keep, in quarter notes a minute. */
  bpm: number;
  /** The change that sets it, and how long it takes them now. */
  hard: { from: string; to: string; seconds: number } | null;
}

/**
 * The quickest beat these hands can keep on this music. The times are from
 * playing with no beat, where there is always a moment's thought in them, and
 * that moment is the margin. One hard change that comes once is allowed to be
 * late: it is the changes that come round and round that set the beat.
 */
export function fitBeat(score: Score, log: HandLog): BeatFit {
  // The widest space a change may be given is what decides whether it can be made at all.
  const need = changeRoom(makeRoom(score, () => Infinity))
    .map((c) => {
      const seconds = changeSeconds(log, c.from, c.to, c.held);
      return { from: c.from, to: c.to, seconds, each: seconds / c.beats };
    })
    .sort((a, b) => a.each - b.each);
  if (need.length === 0) return { bpm: Infinity, hard: null };
  const { from, to, seconds, each } = need[Math.min(need.length - 1, Math.floor(0.85 * need.length))];
  return { bpm: 60 / each, hard: { from, to, seconds } };
}

export function fitBpm(score: Score, log: HandLog): number {
  return fitBeat(score, log).bpm;
}

/**
 * Music with a beat, with room made for each change that these hands need it
 * for, as wide as they need. A quick change keeps its strums, and the space
 * closes by itself as a slow one gets quicker.
 */
export function roomFor(score: Score, log: HandLog, bpm: number): Score {
  const quarter = 60 / bpm;
  return makeRoom(score, (from, to, held) => {
    const beats = changeSeconds(log, from, to, held) / quarter;
    return beats > 0.7 * pulseBeats(score.time) ? Math.max(pulseBeats(score.time) + 0.01, beats) : 0;
  });
}
