/**
 * The practice coach. Given a song and what has happened so far, it picks
 * the next thing to practise, the way a good teacher would sitting beside you.
 *
 *   Practise what cannot yet be played. A first play through shows what is
 *   already known, and those parts are not drilled again.
 *   New chords and notes are learned with no time pressure: the music waits.
 *   Then the whole song, in time, at a beat the learner can keep.
 *   A trouble spot is taken out, fixed on its own, and put back.
 *
 * A strummed song is climbed by how much of the strumming is played, not by
 * slowing everything down until it falls apart:
 *
 *   1. the chords, in your own time
 *   2. the whole song, one strum a bar, which leaves the rest of each bar to
 *      move to the next chord
 *   3. one strum on every beat
 *   4. the song's own strum. Played through twice, it is learned.
 *   5. up to speed, a little at a time, on the days it comes back for review
 *
 * The beat for each step comes from how long the chord changes take this
 * learner, measured as they play (see hands.ts). Teachers start new songs at
 * one strum a bar for the same reason. A song used to count as learned only
 * at full speed, and a pretend beginner with real hands showed what that did:
 * the same song every day for weeks, most runs falling short, and nothing new
 * until it was done. Played through in time, it is yours. Speed is polish.
 */

import type { FollowResult } from '../engine/follow';
import { hardestChange, troubleSpots } from '../engine/follow';
import { sayChord } from '../music/chords';
import { changeTip, type StrumWay } from '../music/score';
import { noteLetter, sayLetter } from '../music/theory';
import { clamp, dayKey } from '../util/emitter';
import { delayWords, steadyDelay } from './delay';

export interface SectionState {
  rung: number;
  streak: number;
  fails: number;
}

export type Focus =
  | { type: 'measures'; from: number; to: number; left: number }
  /** One line of a strummed song, in time, at the step it was taken out of. */
  | { type: 'line'; index: number; left: number }
  /** One change, back and forth. In time where the hands can make it with no beat and it is the beat that catches them out. */
  | { type: 'change'; from: string; to: string; left: number; timed?: boolean };

/** Runs of one step that fell short in a day. */
export interface Missed {
  n: number;
  /** The speeds, in percent, that fell short and have not been held since. */
  at: number[];
}

export interface SongState {
  /** 2 since songs are learned at an easy pace, and strummed ones are climbed by how much is strummed. Older progress is brought up to it by `fitState`. */
  v?: 2;
  startedOn: string;
  lastOn: string;
  sections: SectionState[];
  /** Tunes: phrases 0..joined are linked into one stretch. */
  joined: number;
  /** The step of the whole song being worked on, into `levelsOf`. */
  wholeRung: number;
  wholeStreak: number;
  wholeFails: number;
  learned: boolean;
  learnedOn?: string;
  focus: Focus | null;
  tasksToday: number;
  bestAccuracy: number;
  /** The first play through, which shows what is already known. */
  trial?: 'pending' | 'done';
  /** Percent of the song's speed in use on this step, once the runs have moved it from where the hands put it. */
  pct?: number;
  /** Tunes: percent of the song's speed the learner kept with no beat, the last time the music waited for them. */
  pace?: number;
  /** The whole song has been played in time, one way or another. */
  through?: boolean;
  /** The band plays it with them next: how much of the strum, and at what percent of its speed. */
  band?: { way: StrumWay; pct: number };
  /** Runs that fell short today, by the step they were of. They count for the whole day, whatever holds in between, so no step goes round in circles. */
  short?: { on: string; by: Record<string, Missed> };
  /** Times today the hardest change was worked on before any beat, because no beat would be slow enough, and on how many days. `past` is the learner going on to the beat without it. */
  warm?: { on: string; n: number; days?: number; past?: boolean };
  /** The day this step was put by, after falling short too often. */
  restOn?: string;
  /** Learned songs: the speed it is held at, in percent. */
  held?: number;
  /** Learned songs: the day it was last played through and held. */
  keptOn?: string;
  /** Learned songs: the day the next speed was last tried. */
  triedOn?: string;
}

export interface SongInfo {
  id: string;
  title: string;
  kind: 'strum' | 'melody' | 'pick';
  /** Phrases as 0 based measure ranges, inclusive. */
  sections: Array<[number, number]>;
  measures: number;
  /** Counted beats a minute at full speed, so a slow beat is never too slow to feel. */
  pulse?: number;
  /** The song's own strum is one strum a beat, so that step does not come twice. */
  plain?: boolean;
  /** Percent of the song's speed the learner's hands can keep up with now, for each way of strumming it. */
  fit?: Record<StrumWay, number>;
  /** The chord change that holds these hands up most in this song, and how long it takes them now. */
  hard?: { from: string; to: string; seconds: number };
  /** Chords of the song held whole now, which can be held small instead. */
  easier?: string[];
}

export type TaskScope =
  | { type: 'trial' }
  | { type: 'section'; index: number }
  | { type: 'join'; upTo: number }
  | { type: 'whole' }
  | { type: 'focus' }
  /** The whole song with the band, nobody listening. */
  | { type: 'band' }
  /** A learned song played through again, at the speed it is held at. */
  | { type: 'kept' }
  /** The song's hardest change, back and forth, until the slowest beat gives it enough time. */
  | { type: 'warm' }
  /** Something within reach, on a day when the next step has been put by. It moves nothing. */
  | { type: 'easy' };

export interface Task {
  mode: 'listen' | 'wait' | 'tempo' | 'band';
  from: number;
  to: number;
  /** Percent of the performance tempo. */
  tempoPct: number;
  /** Strummed songs: how much of the strumming this asks for. */
  way: StrumWay;
  scope: TaskScope;
  title: string;
  prompt: string;
  need: number;
  have: number;
  /** A chord change to practise on its own, back and forth. */
  change?: { from: string; to: string };
  stopAfter?: { hints: number; wrong: number };
}

interface Rung {
  mode: 'listen' | 'wait' | 'tempo';
  tempoPct: number;
  need: number;
}

/** What each line of a strummed song goes through before the whole of it is played in time. */
const RUNGS_STRUM: Rung[] = [
  { mode: 'listen', tempoPct: 90, need: 1 },
  { mode: 'wait', tempoPct: 0, need: 1 },
];

const RUNGS_NOTES: Rung[] = [
  { mode: 'listen', tempoPct: 90, need: 1 },
  { mode: 'wait', tempoPct: 0, need: 2 },
  { mode: 'tempo', tempoPct: 60, need: 2 },
  { mode: 'tempo', tempoPct: 75, need: 2 },
];

export interface Level {
  way: StrumWay;
  /** Percent of the song's speed. On a step the hands set, the most it starts at. */
  pct: number;
  /** The hands set the speed. */
  fit: boolean;
  need: number;
}

const LEVELS_STRUM: Level[] = [
  { way: 'bar', pct: 80, fit: true, need: 1 },
  { way: 'beat', pct: 70, fit: true, need: 1 },
  { way: 'song', pct: 70, fit: true, need: 2 },
  { way: 'song', pct: 85, fit: false, need: 1 },
  { way: 'song', pct: 100, fit: false, need: 1 },
];

const LEVELS_NOTES: Level[] = [
  { way: 'song', pct: 70, fit: true, need: 2 },
  { way: 'song', pct: 85, fit: false, need: 1 },
  { way: 'song', pct: 100, fit: false, need: 1 },
];

/** The least share of its speed at which a song played through counts as learned. */
const LEARNED_AT = 60;
/** Counted beats further apart than this are hard to feel as a beat. */
const SLOWEST_PULSE = 40;
/** Runs of one step that may fall short in a day before it is put by until tomorrow. */
const ENOUGH = 3;
/** Rounds of the hardest change in a day, before the beat is left for tomorrow. */
const WARM = 3;
/** Days of that before the beat comes in, ready or not. Trying it is what brings it, and nobody is held at a gate. */
const WARM_DAYS = 2;

/** The steps of the whole song, in time. */
export function levelsOf(info: SongInfo): Level[] {
  return info.kind === 'strum' ? LEVELS_STRUM : LEVELS_NOTES;
}

/** The step that, held, makes the song the learner's own. */
function learnedLevel(info: SongInfo): number {
  return info.kind === 'strum' ? 2 : 0;
}

/** Learned songs: the next speed to try, above the one it is held at. */
function speedAbove(info: SongInfo, held: number): number {
  const levels = levelsOf(info);
  for (let i = learnedLevel(info) + 1; i < levels.length; i++) if (levels[i].pct > held) return i;
  return levels.length;
}

function levelAfter(info: SongInfo, level: number): number {
  // Where the song's own strum is one a beat, that step is the song's strum already.
  return level === 0 && info.kind === 'strum' && info.plain ? 2 : level + 1;
}

function rungsFor(info: SongInfo): Rung[] {
  return info.kind === 'strum' ? RUNGS_STRUM : RUNGS_NOTES;
}

const by5 = (x: number) => Math.floor(x / 5 + 1e-6) * 5;

/** The slowest a song is ever taken, in percent. Slower than this the beat stops feeling like one. */
export function slowest(info: SongInfo): number {
  if (!info.pulse) return 50;
  return clamp(Math.ceil((SLOWEST_PULSE / info.pulse) * 20) * 5, 50, 80);
}

/**
 * The most a step starts at. Where the changes leave these hands time to
 * spare, the song starts nearer its real speed, since that is where it sounds
 * like itself and where there is something in it to learn. A strum with a
 * pattern is held back a little: that is news to the other hand.
 */
function topPct(info: SongInfo, level: Level): number {
  const fit = info.fit?.[level.way];
  if (fit === undefined || fit < 110) return level.pct;
  return fit >= 125 && (level.way !== 'song' || info.plain) ? 100 : 85;
}

/** Percent of the song's speed for the step being worked on. */
export function levelPct(info: SongInfo, state: SongState, today: string = dayKey()): number {
  const levels = levelsOf(info);
  const level = levels[Math.min(state.wholeRung, levels.length - 1)];
  if (!level.fit) return level.pct;
  if (state.pct !== undefined) return state.pct;
  if (info.kind !== 'strum') {
    const pct = clamp(state.pace !== undefined ? by5(state.pace * 1.2) : level.pct, Math.max(LEARNED_AT, slowest(info)), level.pct);
    // No quicker than what the lines would not come at today.
    return triedToday(state, 'beat', today, pct) ? Math.max(slowest(info), Math.min(...missedToday(state, 'beat', today).at) - 10) : pct;
  }
  const fit = info.fit?.[level.way];
  const top = Math.max(topPct(info, level), slowest(info));
  return fit === undefined || !Number.isFinite(fit) ? top : clamp(by5(fit), slowest(info), top);
}

/** Is there no beat slow enough yet, even at one strum a bar? Then it is the change that needs the time, not the song. */
function tooSoonForBeat(info: SongInfo, state: SongState, today: string): boolean {
  if (state.warm?.past || (state.warm && state.warm.on !== today && (state.warm.days ?? 1) >= WARM_DAYS)) return false;
  return info.kind === 'strum' && !state.through && state.wholeRung === 0 && info.fit !== undefined && info.hard !== undefined && info.fit.bar < slowest(info) * 0.9;
}

/** Are these hands within reach of a strum on every beat, at a speed worth playing? Within reach is enough: trying it is what brings it. */
function readyForBeats(info: SongInfo): boolean {
  if (!info.fit) return true;
  return info.fit.beat >= slowest(info) * 0.9;
}

export function newSongState(info: SongInfo, today: string = dayKey()): SongState {
  return {
    v: 2,
    startedOn: today,
    lastOn: today,
    sections: info.sections.map(() => ({ rung: 0, streak: 0, fails: 0 })),
    joined: 0,
    wholeRung: 0,
    wholeStreak: 0,
    wholeFails: 0,
    learned: false,
    focus: null,
    tasksToday: 0,
    bestAccuracy: 0,
    trial: 'pending',
  };
}

/**
 * Progress kept by an older version, brought onto the ladder as it is now.
 *
 * Until version 2 each line of a strummed song climbed listen, changes, a
 * strum a beat and the strum, and the whole song then went 70, 85 and 100
 * percent, learned only at the last. Nobody loses a step by the change, and
 * a song already held at 70 percent or better needs one more good run to be
 * theirs, so that it is marked as it should be, with them there to see it.
 */
function upgrade(info: SongInfo, state: SongState): SongState {
  if (state.v === 2) return state;
  const was = state.sections;
  const whole = state.wholeRung;
  const next: SongState = { ...state, v: 2, focus: null };
  if (info.kind === 'strum') {
    next.sections = was.map((x) => ({ rung: Math.min(RUNGS_STRUM.length, x.rung), streak: 0, fails: 0 }));
    const least = was.length > 0 ? Math.min(...was.map((x) => x.rung)) : 0;
    next.wholeRung = whole >= 1 || least >= 4 || (least >= 3 && info.plain) ? 2 : least >= 3 ? 1 : 0;
    if (whole >= 1) next.through = true;
  } else next.wholeRung = 0;
  next.wholeStreak = whole >= 1 ? 1 : 0;
  next.wholeFails = 0;
  if (state.learned) {
    next.wholeRung = levelsOf(info).length;
    next.held = 100;
    next.through = true;
    next.wholeStreak = 0;
  }
  return next;
}

/** A state brought into line with the song as it is now: its phrases, and the ladder. */
export function fitState(info: SongInfo, old: SongState): SongState {
  const state = upgrade(info, old);
  if (state.sections.length === info.sections.length) return state;
  const sections = info.sections.map((_, i) => state.sections[i] ?? { rung: 0, streak: 0, fails: 0 });
  return { ...state, sections, joined: Math.min(state.joined, sections.length - 1) };
}

export function trialPending(state: SongState): boolean {
  if (state.learned) return false;
  if (state.trial !== undefined) return state.trial === 'pending';
  return state.joined === 0 && state.wholeRung === 0 && !state.focus && state.sections.every((s) => s.rung === 0);
}

export function skipTrial(state: SongState): SongState {
  return { ...state, trial: 'done' };
}

function phraseLabel(info: SongInfo, i: number): string {
  return info.sections.length === 1 ? 'The whole song' : `Line ${i + 1}`;
}

function secure(info: SongInfo, s: SectionState): boolean {
  return s.rung >= rungsFor(info).length;
}

/** A learned song held at its full speed: there is nothing left to polish. */
export function atFullSpeed(info: SongInfo, state: SongState): boolean {
  return state.learned && state.wholeRung >= levelsOf(info).length;
}

const LEVEL_WORDS: Record<StrumWay, [string, string]> = {
  bar: ['The whole song, one strum a bar', 'Strum once as each chord comes, and let it ring. The beats in between are your time to move to the next one.'],
  beat: ['The whole song, a strum on every beat', 'One strum on each click. Before a change, let the last strum go if you need the time, and land the new chord on the one.'],
  song: ["The whole song, with its own strum", 'Start to finish at an easy pace. Keep the hand moving, and let the last strum before a change go if you need it.'],
};

/** The next thing to practise. */
export function nextTask(info: SongInfo, state: SongState, today: string = dayKey()): Task | null {
  const all = { from: 0, to: info.measures - 1 };
  const strum = info.kind === 'strum';
  const levels = levelsOf(info);
  if (trialPending(state)) {
    return {
      mode: 'wait',
      ...all,
      tempoPct: 0,
      way: 'song',
      scope: { type: 'trial' },
      title: 'First, play it through',
      prompt: strum
        ? 'Strum each new chord once, in your own time. Whatever you already have will not be drilled again.'
        : 'Play what you know of it, in your own time. Whatever you already have will not be drilled again.',
      need: 1,
      have: 0,
      stopAfter: { hints: 2, wrong: 4 },
    };
  }
  if (state.focus && !state.band) return focusTask(info, state, state.focus, today);
  if (state.band) {
    const { way, pct } = state.band;
    return {
      mode: 'band',
      ...all,
      tempoPct: pct,
      way,
      scope: { type: 'band' },
      title: way === 'bar' ? 'Now with the band, one strum a bar' : 'Now with the band',
      prompt: 'Nobody is listening now, so just play. If you lose your place, come back in on the next bar. The band will not stop.',
      need: 1,
      have: 0,
    };
  }
  if (state.learned) return state.restOn === today ? easyTask(info, state) : learnedTask(info, state, today);

  const rungs = rungsFor(info);
  for (let i = 0; i < info.sections.length; i++) {
    const s = state.sections[i];
    if (!secure(info, s)) {
      const rung = rungs[Math.min(s.rung, rungs.length - 1)];
      const [from, to] = info.sections[i];
      const label = phraseLabel(info, i);
      let prompt: string;
      let title: string;
      if (rung.mode === 'tempo' && state.restOn === today) {
        // The beat has been put by for the day. What there is of the tune can still be played.
        return { mode: 'wait', from: info.sections[0][0], to, tempoPct: 0, way: 'song', scope: { type: 'easy' }, title: 'In your own time', prompt: 'The beat can wait for tomorrow. Play what you have of it once more, at your own pace. This is how it gets quicker.', need: 1, have: 0 };
      }
      if (rung.mode === 'listen') {
        title = `${label}: listen`;
        prompt = strum ? 'Listen first, and follow the chords with your eyes. Sing along if you like.' : 'Listen first, and follow the notes with your eyes. Hum along if you like.';
      } else if (rung.mode === 'wait') {
        title = strum ? `${label}, the chord changes` : `${label}, the notes`;
        prompt = strum ? 'Strum each new chord once. Take all the time you need to find the shape. The music waits.' : 'In your own time. The music waits for you.';
      } else {
        title = `${label}, with the beat`;
        prompt = s.rung === 2 ? 'With a beat now, set to about the pace you just played it. Keep going even if a note slips.' : 'A little quicker now. Keep going even if a note slips.';
      }
      return { mode: rung.mode, from, to, tempoPct: s.rung === 2 && !strum ? firstBeatPct(info, state, today) : rung.tempoPct, way: 'song', scope: { type: 'section', index: i }, title, prompt, need: rung.need, have: s.streak };
    }
    if (!strum && i >= 1 && state.joined < i) {
      const [from] = info.sections[i - 1];
      const [, to] = info.sections[i];
      return {
        mode: 'tempo',
        from,
        to,
        // At the speed the lines themselves were held at: it is the join that is new.
        tempoPct: firstBeatPct(info, state, today),
        way: 'song',
        scope: { type: 'join', upTo: i },
        title: `Join lines ${i} and ${i + 1}`,
        prompt: 'Now link the two lines, so there is no gap where one ends and the next begins.',
        need: 1,
        have: 0,
      };
    }
  }

  if (state.restOn === today) return easyTask(info, state);
  if (tooSoonForBeat(info, state, today) && info.hard) {
    const { from, to, seconds } = info.hard;
    return {
      mode: 'wait',
      ...all,
      tempoPct: 0,
      way: 'song',
      scope: { type: 'warm' },
      title: `First, ${from} to ${to}`,
      prompt: `That change takes you about ${Math.round(seconds)} seconds now. Bring it down a little, back and forth, and the beat can come in. ${changeTip(from, to) ?? 'Look at the next shape before you move.'}`,
      need: 1,
      have: 0,
      change: { from, to },
    };
  }
  const level = levels[Math.min(state.wholeRung, levels.length - 1)];
  const pct = levelPct(info, state, today);
  const last = state.wholeRung >= learnedLevel(info);
  const [title, prompt] = strum
    ? level.way === 'song' && info.plain
      ? LEVEL_WORDS.beat
      : LEVEL_WORDS[level.way]
    : ['The whole tune, with the beat', 'Start to finish, steady and unhurried.'];
  return {
    mode: 'tempo',
    ...all,
    tempoPct: pct,
    way: level.way,
    scope: { type: 'whole' },
    title: state.wholeRung > learnedLevel(info) ? `${title}, at ${pct} percent of its speed` : title,
    prompt: last && state.wholeStreak > 0 ? 'Once more like that, and the song is yours.' : prompt,
    need: level.need,
    have: state.wholeStreak,
  };
}

/** One strum a bar, as near the song's real speed as these hands can go. The nearer it is, the more it sounds like the song. */
function barPct(info: SongInfo, least = 0): number {
  const fit = info.fit?.bar;
  return clamp(fit === undefined || !Number.isFinite(fit) ? 75 : by5(fit), Math.max(least, slowest(info)), Math.max(least, 90));
}

/** Tunes: the first beat a line is played to is set from how fast the learner played it with none, and is slower than what would not come on another line today. */
function firstBeatPct(info: SongInfo, state: SongState, today: string): number {
  const top = RUNGS_NOTES[2].tempoPct;
  const least = Math.min(top, Math.max(40, slowest(info) - 10));
  const pct = state.pace === undefined ? top : clamp(by5(state.pace * 1.15), least, top);
  const { n, at } = missedToday(state, 'beat', today);
  return n >= 2 && at.some((x) => x <= pct) ? Math.max(least, Math.min(...at) - 10) : pct;
}

function focusTask(info: SongInfo, state: SongState, f: Focus, today: string): Task {
  if (f.type === 'change' && f.timed) {
    const level = levelsOf(info)[Math.min(state.wholeRung, learnedLevel(info))];
    return {
      mode: 'tempo',
      from: 0,
      to: info.measures - 1,
      tempoPct: levelPct(info, state, today),
      way: level.way,
      scope: { type: 'focus' },
      title: `${f.from} to ${f.to}, in time`,
      prompt: `Just these two, a bar of each, round and round. ${changeTip(f.from, f.to) ?? 'Have the next shape in mind before the bar runs out.'}`,
      need: 1,
      have: 0,
      change: { from: f.from, to: f.to },
    };
  }
  if (f.type === 'change') {
    return {
      mode: 'wait',
      from: 0,
      to: info.measures - 1,
      tempoPct: 0,
      way: 'song',
      scope: { type: 'focus' },
      title: `${f.from} to ${f.to}, on its own`,
      prompt: `Back and forth between the two, one strum each. Look at the next shape before you move. ${changeTip(f.from, f.to) ?? ''}`.trim(),
      need: 2,
      have: 2 - f.left,
      change: { from: f.from, to: f.to },
    };
  }
  if (f.type === 'line') {
    const level = levelsOf(info)[Math.min(state.wholeRung, learnedLevel(info))];
    const [from, to] = info.sections[Math.min(f.index, info.sections.length - 1)];
    return { mode: 'tempo', from, to, tempoPct: levelPct(info, state, today), way: level.way, scope: { type: 'focus' }, title: `Line ${f.index + 1}, on its own`, prompt: 'Just this line, the same way, until it holds. Then back to the whole song.', need: 1, have: 0 };
  }
  return {
    mode: 'wait',
    from: f.from,
    to: f.to,
    tempoPct: 0,
    way: 'song',
    scope: { type: 'focus' },
    title: f.from === f.to ? `Measure ${f.from + 1}, on its own` : 'A short part, on its own',
    prompt: 'This is the spot that tripped you. Play just this, slowly, until it comes out right twice.',
    need: 2,
    have: 2 - f.left,
  };
}

/** On a day when the next step has been put by: something they can do, which still does the hands good. */
function easyTask(info: SongInfo, state: SongState): Task {
  const all = { from: 0, to: info.measures - 1 };
  if (info.kind === 'strum' && state.wholeRung > 0) {
    return { mode: 'tempo', ...all, tempoPct: barPct(info), way: 'bar', scope: { type: 'easy' }, title: 'One strum a bar again', prompt: `${state.learned ? 'The rest of it' : 'The step after this'} can wait for tomorrow. Play it through this way, and enjoy it.`, need: 1, have: 0 };
  }
  return { mode: 'wait', ...all, tempoPct: 0, way: 'song', scope: { type: 'easy' }, title: 'In your own time', prompt: 'The beat can wait for tomorrow. Go through it once more at your own pace. This is how it gets quicker.', need: 1, have: 0 };
}

/**
 * Learned songs: how fast the next try is. The next speed on the ladder where
 * the hands have room for it, and part of the way there where they have not:
 * a try nobody could make teaches nothing.
 */
function tryPct(info: SongInfo, state: SongState): number {
  const goal = levelsOf(info)[Math.min(state.wholeRung, levelsOf(info).length - 1)].pct;
  const held = state.held ?? LEARNED_AT;
  const fit = info.kind === 'strum' ? info.fit?.song : undefined;
  const reach = fit === undefined ? held + 15 : Number.isFinite(fit) ? by5(fit) : goal;
  return Math.min(goal, Math.max(held + 10, reach));
}

/** A learned song, back for a play through: first at the speed it is held at, then, if that goes well, one try a little faster. */
function learnedTask(info: SongInfo, state: SongState, today: string): Task {
  const all = { from: 0, to: info.measures - 1 };
  const levels = levelsOf(info);
  const held = state.held ?? 100;
  if (state.keptOn === today && state.triedOn !== today && state.wholeRung < levels.length) {
    const pct = tryPct(info, state);
    return {
      mode: 'tempo',
      ...all,
      tempoPct: pct,
      way: 'song',
      scope: { type: 'whole' },
      title: pct >= 100 ? 'Now at full speed, to see how it feels' : 'Now a little faster, to see how it feels',
      prompt: 'It is yours already, so nothing hangs on this. Keep the beat, and let go of anything you cannot reach.',
      need: 1,
      have: 0,
    };
  }
  return {
    mode: 'tempo',
    ...all,
    tempoPct: held,
    way: 'song',
    scope: { type: 'kept' },
    title: 'Play it through',
    prompt: held >= 100 ? 'The whole song, as you would play it for someone listening.' : 'The whole song, at the speed you have it, as you would play it for someone listening.',
    need: 1,
    have: 0,
  };
}

export interface Verdict {
  passed: boolean;
  message: string;
  learned: boolean;
  /** Neither a pass nor a miss, as after the first play through of a new song. */
  plain?: boolean;
  /** One more thing worth a word after a run that counted. */
  aside?: string;
  /** That is all this song needs today: it is kept, or the next step is better left for tomorrow. */
  over?: 'kept' | 'rest';
}

/** The share of chord changes that landed: a strum of the new chord, about when it was due. Null when the music has none. */
export function changesMade(result: FollowResult): number | null {
  let due = 0;
  let made = 0;
  let before: string | null = null;
  for (const d of result.detail) {
    if (!d.chord) continue;
    if (before !== null && d.chord !== before) {
      due++;
      if (d.state === 'ok' || d.state === 'off') made++;
    }
    before = d.chord;
  }
  return due === 0 ? null : made / due;
}

/**
 * Was this run good enough to count? A microphone mishears the odd strum, and
 * hands that are learning drop the odd one, so there is room for both.
 */
export function passes(task: Task, result: FollowResult, kind: SongInfo['kind']): boolean {
  if (task.mode === 'wait') {
    // Chords are judged by ear, and a strum now and then is misheard, so a strummed song gets more room.
    const pauses = Math.max(1, Math.round(result.totalSteps * 0.2));
    return result.accuracy >= (kind === 'strum' ? 0.74 : 0.84) && result.pausedSteps <= pauses;
  }
  const chords = result.chordsRight === null || result.chordsRight >= 0.55;
  const need = kind !== 'strum' ? 0.8 : task.way === 'bar' ? 0.75 : task.tempoPct >= 85 ? 0.82 : 0.78;
  // The strums between the changes are easy. A strummed song is held when most of its changes land.
  const made = kind === 'strum' ? changesMade(result) : null;
  return result.accuracy >= need && result.onTime >= 0.55 && chords && (made === null || made >= 0.6);
}

/** So good a second run would teach nothing. */
export function cleanPass(task: Task, result: FollowResult): boolean {
  if (result.cutShort) return false;
  if (task.mode === 'wait') return result.clean && result.fluency >= 0.9;
  return result.clean && result.onTime >= 0.8;
}

const mean = (xs: number[]) => (xs.length === 0 ? 0 : xs.reduce((a, x) => a + x, 0) / xs.length);

/** Why the timing was off, when the strums show a clear pattern. */
export function whyOffTheBeat(result: FollowResult, strict = false): string | null {
  const timed = result.detail.filter((d) => d.errMs !== undefined);
  if (timed.length < 6) return null;
  const k = strict ? 1.4 : 1;
  // Late on the first strum after each change, while the rest are on time: the fingers move too late.
  const changes = new Set<number>();
  for (let i = 1; i < result.detail.length; i++) if (result.detail[i].chord && result.detail[i].chord !== result.detail[i - 1].chord) changes.add(i);
  const after = timed.filter((d) => changes.has(d.index)).map((d) => d.errMs as number);
  const rest = timed.filter((d) => !changes.has(d.index)).map((d) => d.errMs as number);
  if (after.length >= 2 && rest.length >= 3 && mean(after) >= 70 * k && mean(after) - mean(rest) >= 50 * k) {
    return 'The first strum after each chord change came late. Start moving your fingers while the last strum of the old chord still rings.';
  }
  // Speeding up or slowing down across the run.
  if (timed.length >= 8) {
    const xs = timed.map((d) => d.start);
    const ys = timed.map((d) => d.errMs as number);
    const mx = mean(xs);
    const my = mean(ys);
    const sxx = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
    const syy = ys.reduce((a, y) => a + (y - my) ** 2, 0);
    const sxy = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0);
    if (sxx > 0 && syy > 0) {
      const change = (sxy / sxx) * (Math.max(...xs) - Math.min(...xs));
      const fit = (sxy * sxy) / (sxx * syy);
      if (fit >= 0.45 && change <= -110 * k) return 'You sped up as it went on. Let the click hold you back.';
      if (fit >= 0.45 && change >= 110 * k) return 'You fell further behind as it went on. Keep your eyes a chord ahead of your hands.';
    }
  }
  return null;
}

/** The new chords came late because the old ones were strummed to the last moment, though the beat before each change was left free to move in. */
export function lateFromStrumming(result: FollowResult): string | null {
  const made = changesMade(result);
  if (result.mode !== 'tempo' || result.kind !== 'strum' || made === null || made >= 0.6) return null;
  const changes = result.changes.length;
  return changes > 0 && result.spareStrikes >= Math.max(2, changes * 0.4) ? 'You strummed right up to each change, so the new chord came late. Leave the beat before a change silent, and use it to move.' : null;
}

/** For strums that took in strings the chords leave out. */
export const ACROSS = 'The thick strings rang along. Begin each strum just past the strings with an X over them.';

/** For notes hammered or pulled that hardly any of came through. */
export function slurWord(result: FollowResult): string | null {
  const s = result.slurs;
  // The microphone misses about one in three of them however well they are played, so it is said only when nearly all were missed.
  if (!s || s.asked < 3 || s.heard > s.asked * 0.3) return null;
  return 'The notes you do not pluck were hard to hear. Bring the finger down fast, right behind the fret, and flick it a little as it comes off.';
}

/** What a run says about the sound of the chords and the strumming hand. */
function soundWord(result: FollowResult): string | null {
  if (result.mode === 'tempo' && result.extraStrikes >= Math.max(3, result.totalSteps * 0.2)) {
    return 'Some extra strums crept in. Keep the hand moving down and up, and just miss the strings where the pattern has a gap.';
  }
  if (result.deadStrikes >= Math.max(3, result.totalSteps * 0.25)) {
    return 'Several strums had hardly any note in them, as if the strings were muted. Press with the fingertips, just behind the frets, and let the strings ring.';
  }
  if (result.chordsRight !== null && result.chordsRight < 0.6 && result.quietNotes.length > 0) {
    const names = result.quietNotes.map((pc) => noteLetter(pc));
    return `The chords did not ring clearly. One note was hard to hear, ${sayLetter(names[0])}. Pick each string of the chord on its own to find the one that is muted.`;
  }
  return result.across ? ACROSS : slurWord(result);
}

/** A way out of a change that will not come: a chord of it may be held small for now, so that the song can go on. */
function smallWord(info: SongInfo, change: { from: string; to: string }): string | null {
  const c = [change.to, change.from].find((x) => info.easier?.includes(x));
  return c ? `The small ${sayChord(c)} is there too, if the whole one is still too much. It is beside the picture of the chord.` : null;
}

/** The most useful single thing to say about a run that fell short. */
export function diagnose(result: FollowResult): string | null {
  if (result.mode === 'wait') {
    const spots = troubleSpots(result, 1);
    const change = hardestChange(result);
    if (change) return `One change took longest, ${change.from} to ${change.to}.`;
    if (spots.length > 0 && result.perMeasure.length > 1) return `Most of the slips were in one place, measure ${spots[0].measure + 1}.`;
    return soundWord(result);
  }
  return soundWord(result) ?? whyOffTheBeat(result) ?? null;
}

/** A run without a beat in a few words. */
export function waitSummary(result: FollowResult): string {
  if (result.clean) return result.kind === 'strum' ? 'Every chord right the first time' : 'Every note right the first time';
  const parts: string[] = [];
  const unit = result.kind === 'strum' ? 'chord' : 'note';
  const missed = result.wrongTries + result.unclearTries;
  parts.push(missed === 0 ? `No ${unit}s missed` : missed === 1 ? `One ${unit} took a second try` : `${missed} ${unit}s took another try`);
  if (result.hintedSteps > 0) parts.push(result.hintedSteps === 1 ? 'one shown' : `${result.hintedSteps} shown`);
  return parts.join(', ');
}

/** A run with a beat in a few words. */
export function tempoSummary(result: FollowResult): string {
  const pct = Math.round(result.accuracy * 100);
  return `${pct} percent of the ${result.kind === 'strum' ? 'strums' : 'notes'}, ${timingWords(result)}`;
}

function timingWords(result: FollowResult): string {
  return result.onTime >= 0.8 ? 'well in time' : result.biasMs > 30 ? 'a little behind the beat' : result.biasMs < -30 ? 'a little ahead of the beat' : 'a little uneven';
}

const FEW = ['No', 'One', 'Two', 'Three'];

/** A run as a teacher would put it, with nothing to work out: how much of it came, and how it sat with the beat. */
export function inWords(result: FollowResult): string {
  const strums = result.kind === 'strum';
  if (result.mode === 'wait') {
    if (result.clean) return strums ? 'Every chord right the first time.' : 'Every note right the first time.';
    const unit = strums ? 'chord' : 'note';
    const missed = result.wrongTries + result.unclearTries;
    const tries = missed === 0 ? `No ${unit}s missed.` : missed === 1 ? `One ${unit} took a second try.` : `${FEW[missed] ?? 'A few'} ${unit}s took another try.`;
    return result.hintedSteps === 0 ? tries : `${tries} ${result.hintedSteps === 1 ? 'One was shown.' : 'Some were shown.'}`;
  }
  const unit = strums ? 'strum' : 'note';
  const a = result.accuracy;
  const much = a >= 0.98 ? `Every ${unit}` : a >= 0.88 ? `Nearly every ${unit}` : a >= 0.7 ? `Most of the ${unit}s` : a >= 0.4 ? `Some of the ${unit}s` : `A few of the ${unit}s`;
  return `${much}, ${timingWords(result)}.`;
}

function phraseOf(info: SongInfo, measure: number): number {
  const i = info.sections.findIndex(([a, b]) => measure >= a && measure <= b);
  return i < 0 ? 0 : i;
}

function placeFromTrial(info: SongInfo, state: SongState, result: FollowResult): { state: SongState; verdict: Verdict } {
  const rungs = rungsFor(info);
  const strum = info.kind === 'strum';
  const waitRung = 1;
  // A tune known note for note but played haltingly still needs its slow beat. For chords, the hands set the beat anyway.
  const fluent = strum || result.pace === null || result.pace >= 0.4;
  const next: SongState = { ...state, trial: 'done', sections: state.sections.map((s) => ({ ...s })) };
  const levels = info.sections.map(([from, to]) => {
    const stats = result.perMeasure.filter((m) => m.measure >= from && m.measure <= to);
    const reached = stats.length > 0 && stats.every((m) => m.played >= m.steps);
    const errors = stats.reduce((a, m) => a + m.errors, 0);
    const hints = stats.reduce((a, m) => a + m.hints, 0);
    const pauses = stats.reduce((a, m) => a + m.hesitations, 0);
    if (!reached) return 'new' as const;
    if (errors === 0 && hints === 0 && pauses <= 1) return 'known' as const;
    // A strummed line got through with a slip or a pause is known well enough: the beat it is played to next is set to these hands.
    if (strum && errors <= 1 && hints <= 1) return 'known' as const;
    return errors <= 2 && hints <= 1 && pauses <= 2 ? ('nearly' as const) : ('new' as const);
  });
  levels.forEach((level, i) => {
    const s = next.sections[i];
    s.streak = 0;
    s.fails = 0;
    if (level === 'known') s.rung = fluent ? rungs.length : waitRung + 1;
    else if (level === 'nearly' || strum) s.rung = waitRung;
  });
  let joined = 0;
  while (joined + 1 < info.sections.length && secure(info, next.sections[joined]) && secure(info, next.sections[joined + 1])) joined++;
  next.joined = secure(info, next.sections[0]) ? joined : 0;
  settle(info, next);
  const known = levels.map((l, i) => (l === 'known' ? i + 1 : 0)).filter((n) => n > 0);
  const many = info.sections.length > 1;
  let message: string;
  let passed = true;
  let plain = false;
  if (known.length === levels.length) {
    message = fluent ? `You know ${strum ? 'the changes' : 'the notes'} already. Next, the whole song in time.` : 'The notes are right. Next comes a slow beat.';
  } else if (known.length > 0) {
    message = known.length === 1 ? 'One line of it is in your fingers already. We will work on the rest.' : 'Some of the lines are in your fingers already. We will work on the rest.';
  } else if (levels.some((l) => l === 'nearly')) {
    message = `Nearly there already. A little work on the ${strum ? 'changes' : 'notes'}, then the beat.`;
  } else {
    passed = false;
    plain = true;
    message = many ? 'That is all that was needed. This one is new to you, so we will build it a line at a time.' : 'That is all that was needed. This one is new to you, so we will build it step by step.';
  }
  return { state: next, verdict: { passed, message, learned: false, plain } };
}

/** With every line's changes known, the whole song starts at the step the hands are ready for. Quick ones have no need of one strum a bar. */
function settle(info: SongInfo, state: SongState): void {
  if (info.kind !== 'strum' || state.through || state.wholeRung > 0) return;
  if (!state.sections.every((s) => secure(info, s))) return;
  if (info.fit && info.fit.beat >= LEVELS_STRUM[1].pct) state.wholeRung = levelAfter(info, 0);
}

/** The step the learner stands on, as the name its short runs are counted under. The beat of a tune is one step from its first line to the whole of it: what is too quick on one line today is too quick on the next. */
function stepName(info: SongInfo, state: SongState): string {
  if (state.learned) return 'kept';
  const rungs = rungsFor(info);
  for (let i = 0; i < info.sections.length; i++) {
    const s = state.sections[i];
    if (!secure(info, s)) return rungs[s.rung].mode === 'tempo' ? 'beat' : `line ${i}`;
    if (info.kind !== 'strum' && i >= 1 && state.joined < i) return 'join';
  }
  return info.kind === 'strum' ? `whole ${Math.min(state.wholeRung, levelsOf(info).length - 1)}` : 'beat';
}

function missedToday(state: SongState, step: string, today: string): Missed {
  return (state.short?.on === today ? state.short.by[step] : undefined) ?? { n: 0, at: [] };
}

/** Count a run of this step that fell short, and the speed it fell short at, if it was the step itself and not a part of it taken out. Returns how many there have been today. */
function countShort(state: SongState, step: string, today: string, pct?: number): number {
  const { n, at } = missedToday(state, step, today);
  state.short = { on: today, by: { ...(state.short?.on === today ? state.short.by : {}), [step]: { n: n + 1, at: pct === undefined ? at : [...at, pct] } } };
  return n + 1;
}

/** A run that holds shows its own speed to be within reach today, and every slower one. The count stands. */
function countHeld(state: SongState, step: string, today: string, pct: number): void {
  const { n, at } = missedToday(state, step, today);
  if (n > 0 && state.short) state.short = { on: today, by: { ...state.short.by, [step]: { n, at: at.filter((x) => x > pct) } } };
}

/** Has this speed had its chances today? It, or a slower one, fell short and has not been held since, and it was not the only run that did. A run that holds is then the place to stop. */
function triedToday(state: SongState, step: string, today: string, pct: number): boolean {
  const { n, at } = missedToday(state, step, today);
  return n >= 2 && at.some((x) => x <= pct);
}

/** Record a run and return the new state with the coach's reply. */
export function applyResult(info: SongInfo, state: SongState, task: Task, result: FollowResult | null, today: string = dayKey()): { state: SongState; verdict: Verdict } {
  const next: SongState = {
    ...state,
    v: 2,
    sections: state.sections.map((s) => ({ ...s })),
    focus: state.focus ? { ...state.focus } : null,
    lastOn: today,
    tasksToday: state.lastOn === today ? state.tasksToday + 1 : 1,
  };
  const say = (passed: boolean, message: string, more: Partial<Verdict> = {}) => ({ state: next, verdict: { passed, message, learned: false, ...more } as Verdict });
  const rungs = rungsFor(info);
  const strum = info.kind === 'strum';

  if (task.scope.type === 'band') {
    next.band = undefined;
    if (state.restOn === today) return say(true, 'That is plenty for today.', { over: 'rest' });
    if (state.learned) return say(true, 'That is the song, and it is yours.', { over: 'kept' });
    return say(true, 'That is the song, and that was you in it.');
  }
  if (task.mode === 'listen' || !result) {
    if (task.scope.type === 'section') {
      const s = next.sections[task.scope.index];
      s.rung = Math.max(s.rung, 1);
      s.streak = 0;
    }
    return say(true, 'Now your turn.');
  }
  if (!strum && task.mode === 'wait' && result.pace !== null) next.pace = Math.round(result.pace * 100);
  if (task.scope.type === 'trial') return placeFromTrial(info, next, result);

  const ok = passes(task, result, info.kind);
  const clean = ok && cleanPass(task, result);
  next.bestAccuracy = Math.max(next.bestAccuracy, result.accuracy);
  const found = ok ? null : diagnose(result);
  const aside = ok ? ((task.mode === 'tempo' ? (soundWord(result) ?? whyOffTheBeat(result, true)) : result.across ? ACROSS : slurWord(result)) ?? undefined) : undefined;

  // Off the beat by the same amount from end to end. That may be the sound on its way and not the learner, so it counts for nothing. Should it come again, the app allows for it (see delay.ts).
  const lag = steadyDelay(result);
  if (!ok && lag !== null) return say(false, delayWords(result, lag), { plain: true });

  if (task.scope.type === 'warm') {
    const again = state.warm?.on === today;
    const n = (again ? (state.warm?.n ?? 0) : 0) + 1;
    next.warm = { on: today, n, days: (state.warm?.days ?? (state.warm ? 1 : 0)) + (again ? 0 : 1) };
    // The times just made are in already, so this says whether the beat can come in now.
    if (!tooSoonForBeat(info, next, today)) return say(true, 'That is quick enough now. In comes the beat, slowly.');
    if (n < WARM) return say(true, 'Quicker already. Once more.');
    next.restOn = today;
    return say(true, 'That is coming along. The beat can wait for tomorrow, when it will be quicker still.', { plain: true, over: 'rest' });
  }

  if (task.scope.type === 'easy') return say(ok, ok ? 'Good. That is plenty for today.' : 'It is settling. That is plenty for today.', { over: 'rest', plain: !ok });

  if (task.scope.type === 'focus' && next.focus) {
    const f = next.focus;
    if (ok) {
      f.left = clean ? 0 : f.left - 1;
      if (f.left > 0) return say(true, 'Good. Once more the same way, to make it stick.');
      next.focus = null;
      return say(true, f.type === 'change' ? 'That change is quicker now. Back to the song.' : f.type === 'line' ? 'That line holds. Back to the whole song.' : 'That spot is fixed. Back to the song.');
    }
    const timed = task.mode === 'tempo';
    if (countShort(next, stepName(info, state), today) >= (timed ? ENOUGH : ENOUGH + 1)) {
      // It will not come today, and nobody is held on it. The song it came out of is taken slower, or it would only trip there again.
      next.focus = null;
      const slower = Math.max(slowest(info), task.tempoPct - 10);
      const ease = timed && !state.learned && levelsOf(info)[Math.min(state.wholeRung, learnedLevel(info))].fit && slower < task.tempoPct;
      if (ease) next.pct = slower;
      return say(false, `Leave that for today. It will be easier tomorrow. Back to the song${ease ? ', a little slower' : ''}.`, { plain: true, aside: f.type === 'change' ? (smallWord(info, f) ?? undefined) : undefined });
    }
    f.left = f.type === 'line' || (f.type === 'change' && f.timed) ? 1 : 2;
    return say(false, f.type === 'change' ? (f.timed ? (lateFromStrumming(result) ?? 'Not quite. Start moving the moment the last strum has sounded.') : 'Slower still. Picture the next shape before your fingers move.') : f.type === 'line' ? `${found ? `${found} ` : ''}Once more, just this line.` : 'Slower still. Look at the next note before you play it.');
  }

  if (task.scope.type === 'section') return applySection(info, state, next, task, task.scope.index, result, ok, clean, found, aside, today);

  if (task.scope.type === 'join') {
    if (ok) {
      next.joined = Math.max(next.joined, task.scope.upTo);
      return say(true, 'Joined. No gap at all.', { aside });
    }
    if (countShort(next, stepName(info, state), today) >= ENOUGH) {
      next.joined = Math.max(next.joined, task.scope.upTo);
      return say(false, 'Near enough for now. Playing the whole tune will join it up.', { plain: true });
    }
    return say(false, 'The join is where it wobbles. Once more, and think ahead to the first note of the next line.');
  }

  if (task.scope.type === 'kept') {
    if (ok) {
      next.keptOn = today;
      const more = state.wholeRung < levelsOf(info).length && state.triedOn !== today;
      return say(true, more ? 'Still in your fingers. Now try it a little faster, just to see.' : 'Still in your fingers.', { aside, over: more ? undefined : 'kept' });
    }
    const n = countShort(next, stepName(info, state), today);
    const held = state.held ?? 100;
    const change = hardestChange(result);
    const slower = n >= 2 && held > LEARNED_AT;
    if (slower) {
      // A step slower at least, and as much more as the hands say, so that it does not take a week of misses to find where it is held now.
      const fit = strum ? (info.fit?.song ?? Infinity) : Infinity;
      next.held = Math.max(LEARNED_AT, Math.min(held - 15, Number.isFinite(fit) ? by5(fit) : held));
      next.wholeRung = speedAbove(info, next.held);
    }
    if (n >= ENOUGH) {
      // Songs go rusty, and come back. The day ends on a way of playing it that works.
      next.restOn = today;
      if (strum) next.band = { way: 'bar', pct: barPct(info) };
      return say(false, `It has gone a little rusty, and it will come back. ${strum ? 'Now play it with the band, one strum a bar.' : 'Play it once in your own time, to finish.'}`, { plain: true });
    }
    if (slower) return say(false, `A step slower, at ${next.held} percent of its speed, and it will come back.`);
    if (strum && change && n === 1) {
      next.focus = { type: 'change', from: change.from, to: change.to, left: 1 };
      return say(false, `A little rusty. One change needs waking up, ${change.from} to ${change.to}. Just that, then the song again.`);
    }
    return say(false, `${found ?? 'A little rusty.'} Once more. It comes back quickly.`);
  }

  if (state.learned) {
    // One try at the next speed. It is offered, not asked for, so a miss takes nothing away.
    next.triedOn = today;
    if (ok) {
      next.held = task.tempoPct;
      next.wholeRung = speedAbove(info, next.held);
      return say(true, task.tempoPct >= 100 ? 'Full speed. That is how the song was meant to go.' : `It holds now, at ${task.tempoPct} percent of its speed.`, { aside, over: 'kept' });
    }
    return say(false, `That speed will come. The song is still yours, at ${state.held ?? LEARNED_AT} percent of its speed.`, { plain: true, over: 'kept' });
  }
  return applyWhole(info, state, next, task, result, ok, clean, found, aside, today);
}

type Reply = { state: SongState; verdict: Verdict };

/** One line, before the whole song is played in time. */
function applySection(info: SongInfo, state: SongState, next: SongState, task: Task, index: number, result: FollowResult, ok: boolean, clean: boolean, found: string | null, aside: string | undefined, today: string): Reply {
  const strum = info.kind === 'strum';
  const rungs = rungsFor(info);
  const s = next.sections[index];
  const rung = rungs[Math.min(s.rung, rungs.length - 1)];
  const say = (passed: boolean, message: string, more: Partial<Verdict> = {}): Reply => ({ state: next, verdict: { passed, message, learned: false, ...more } });
  const step = stepName(info, state);
  if (ok) {
    if (task.mode === 'tempo') countHeld(next, step, today, task.tempoPct);
    const once = clean && s.streak === 0 && rung.need > 1;
    s.streak = clean ? rung.need : s.streak + 1;
    s.fails = 0;
    if (s.streak < rung.need) return say(true, task.mode === 'wait' ? 'Right. Once more, just as calmly.' : 'Good. One more like that and we move on.', { aside });
    s.rung += 1;
    s.streak = 0;
    const lead = once ? 'Clean, so once is enough.' : null;
    settle(info, next);
    if (strum) return say(true, next.sections.every((x) => secure(info, x)) ? 'You know the changes. Next, the whole song, in time.' : 'Good. On to the next line.', { aside });
    if (s.rung >= rungs.length) return say(true, lead ? `${lead} This line is secure.` : 'This line is secure. Well done.', { aside });
    if (task.mode === 'wait') return say(true, `${lead ?? 'You know the notes.'} Next, with a slow beat.`, { aside });
    if (triedToday(next, step, today, rungs[s.rung].tempoPct)) {
      // It keeps to a beat, and the quicker one would not come today. The whole tune is played no quicker than this to begin with, so the line has done its work.
      s.rung = rungs.length;
      return say(true, 'That holds, and it is plenty to go on with. The speed will come as you play the whole tune.', { aside });
    }
    return say(true, `${lead ?? 'Good.'} A little faster next.`, { aside });
  }
  s.streak = 0;
  s.fails += 1;
  const change = hardestChange(result);
  if (strum) {
    if (change && s.fails === 2) {
      next.focus = { type: 'change', from: change.from, to: change.to, left: 2 };
      return say(false, `One change keeps holding you up, ${change.from} to ${change.to}. Let us practise just that, back and forth.`, { aside: smallWord(info, change) ?? undefined });
    }
    if (s.fails >= 3) {
      s.rung += 1;
      s.fails = 0;
      settle(info, next);
      return say(false, 'Near enough for now. It will settle as you play the song.', { plain: true });
    }
    return say(false, found ? `${found} Take that part slowly.` : 'Take your time with each shape. Strum only once your fingers are all in place.');
  }
  const n = countShort(next, step, today, task.mode === 'tempo' ? task.tempoPct : undefined);
  if (task.mode === 'wait') {
    if (n > ENOUGH + 1) {
      s.rung += 1;
      s.fails = 0;
      return say(false, 'Near enough for now. It will settle as you play it.', { plain: true });
    }
    const spots = troubleSpots(result, 1);
    if (s.fails >= 2 && spots.length > 0 && task.to > task.from) {
      const m = spots[0].measure;
      next.focus = { type: 'measures', from: m, to: m, left: 2 };
      s.fails = 0;
      return say(false, `One spot keeps tripping you, measure ${m + 1}. Let us fix it on its own.`);
    }
    return say(false, found ? `${found} Take that part slowly.` : 'Slow down, and pause before any note you are unsure of.');
  }
  if (n > ENOUGH) {
    // One more than for the whole song, since these go slower between tries. Then it is left for tomorrow.
    s.fails = 0;
    next.restOn = today;
    return say(false, 'That is enough of the beat for today. It will be easier tomorrow. Once more in your own time, to finish.', { plain: true });
  }
  if (s.fails >= 2) {
    s.fails = 0;
    if (rungs[Math.max(0, s.rung - 1)].mode === 'tempo') {
      s.rung -= 1;
      return say(false, 'That speed is too quick for today. One step back, then up again.');
    }
    // The slow beat itself is too quick: it is set lower, from a slower idea of the learner's own pace.
    next.pace = Math.round((task.tempoPct - 10) / 1.15);
    if (firstBeatPct(info, next, today) < task.tempoPct) return say(false, `${found ? `${found} ` : ''}A slower beat, then up again.`);
    s.rung -= 1;
    return say(false, 'Once more with no beat, to be sure of the notes.');
  }
  return say(false, found ? `${found} Try again, and keep going through any slip.` : 'Close. Try again, and keep going through any slip.');
}

/** The whole song, in time, on the way to being learned. */
function applyWhole(info: SongInfo, state: SongState, next: SongState, task: Task, result: FollowResult, ok: boolean, clean: boolean, found: string | null, aside: string | undefined, today: string): Reply {
  const strum = info.kind === 'strum';
  const levels = levelsOf(info);
  const at = Math.min(state.wholeRung, levels.length - 1);
  const level = levels[at];
  const pct = task.tempoPct;
  const step = stepName(info, state);
  const say = (passed: boolean, message: string, more: Partial<Verdict> = {}): Reply => ({ state: next, verdict: { passed, message, learned: false, ...more } });

  if (ok) {
    countHeld(next, step, today, pct);
    next.wholeFails = 0;
    // The first time through in time, the band plays it with them.
    const first = strum && !state.through;
    next.through = true;
    if (first) next.band = { way: task.way, pct: task.way === 'bar' ? barPct(info, pct) : pct };
    if (at < learnedLevel(info)) {
      if (level.way === 'bar' && !readyForBeats(info) && pct < 80) {
        // Nearer the song's real speed next, as far as these hands can go. Not past eighty percent: from there a strum on every beat is the thing to try.
        const far = Math.min(80, pct + 15, info.fit ? by5(info.fit.bar) + 15 : 80);
        const tried = triedToday(next, step, today, far);
        if (!tried && (far >= pct + 10 || far === 80)) {
          next.pct = far;
          return say(true, first ? 'You played the whole song, in time. Now with the band.' : 'Good. Next, a little nearer its real speed.', { aside });
        }
        next.pct = pct;
        const rounds = state.warm?.on === today ? state.warm.n : 0;
        if (!tried && info.hard && rounds < WARM - 1) {
          // It held, and it is one change that keeps it from going quicker. A round of that, and then on.
          next.focus = { type: 'change', from: info.hard.from, to: info.hard.to, left: 1 };
          next.warm = { ...state.warm, on: today, n: rounds + 1 };
          return say(true, first ? 'You played the whole song, in time. Now with the band.' : `That held. One change sets the pace, ${info.hard.from} to ${info.hard.to}. So now a round of just that.`, { aside });
        }
        next.restOn = today;
        if (!first) next.band = { way: 'bar', pct: barPct(info, pct) };
        return say(true, first ? 'You played the whole song, in time. Now with the band.' : 'That held, and it is as quick as those changes go today. Tomorrow it will go further. Now with the band.', { aside });
      }
      next.wholeRung = levelAfter(info, at);
      next.wholeStreak = 0;
      next.pct = undefined;
      const missed = missedToday(next, step, today);
      if (level.way === 'beat' && missed.at.length > 0 && next.short) {
        // A speed that would not come with a strum on every beat will not come with the song's own strum either. It starts from what was held.
        next.short = { on: today, by: { ...next.short.by, [stepName(info, next)]: missed } };
        if (pct < levelPct(info, next, today)) next.pct = pct;
      }
      const then = levels[next.wholeRung].way === 'beat' || info.plain ? 'a strum on every beat' : "the song's own strum";
      return say(true, first ? 'You played the whole song, in time. Now with the band.' : `That holds together. Next, ${then}.`, { aside });
    }
    if (pct < LEARNED_AT) {
      next.pct = Math.min(level.pct, pct + 10);
      if (triedToday(next, step, today, next.pct)) {
        // The quicker one has been tried today and would not come. The day ends here, on the one that did.
        next.restOn = today;
        if (strum) next.band = { way: task.way, pct };
        return say(true, `That holds, at ${pct} percent of its speed. It is a good place to leave it. Tomorrow it will go further.${strum ? ' Now with the band.' : ''}`, { aside, over: strum ? undefined : 'rest' });
      }
      return say(true, `That holds, at ${pct} percent of its speed. A little quicker now.`, { aside });
    }
    next.wholeStreak = clean ? level.need : state.wholeStreak + 1;
    if (next.wholeStreak < level.need) return say(true, first ? 'You played the whole song, in time. Now with the band.' : 'Good. Once more like that, to show it was no accident.', { aside });
    next.learned = true;
    next.learnedOn = today;
    next.held = pct;
    next.keptOn = today;
    // One new thing at a time: the next speed is for another day.
    next.triedOn = today;
    next.wholeRung = speedAbove(info, pct);
    next.wholeStreak = 0;
    next.pct = undefined;
    next.band = undefined;
    return say(true, 'You have learned this song. It will come back for a play through now and then, a little faster each time it is ready.', { learned: true });
  }

  next.wholeStreak = 0;
  next.wholeFails = state.wholeFails + 1;
  const n = countShort(next, step, today, pct);
  const change = hardestChange(result);
  const spots = troubleSpots(result, 1);
  if (n >= (strum ? ENOUGH : ENOUGH + 1)) {
    // Three is enough, whatever held in between. The step is put by, and the day ends on something that works.
    next.restOn = today;
    // Tomorrow begins at the speed it got down to today.
    next.pct = level.fit ? pct : undefined;
    next.focus = null;
    if (level.way !== 'bar' && strum && !readyForBeats(info)) {
      next.wholeRung = 0;
      next.pct = info.fit ? clamp(by5(info.fit.bar) + 10, slowest(info), 100) : undefined;
    }
    if (strum && state.through) next.band = { way: 'bar', pct: barPct(info) };
    // What is said last is what comes next: the band, one strum a bar, or their own time. See easyTask.
    const finish = strum && next.wholeRung > 0 ? 'Once more with one strum a bar, to finish.' : 'Once more in your own time, to finish.';
    return say(false, next.band ? 'That step can wait. It will be easier tomorrow. Now play it with the band, one strum a bar.' : `That is enough of the beat for today. It will be easier tomorrow. ${finish}`, { plain: true });
  }
  const slower = Math.max(slowest(info), pct - 10);
  if (strum && change && n === 1) {
    // If the hands can make it in the time there is, it is the beat that needs practising with, and if not, the change itself.
    const timed = info.hard === undefined || info.fit === undefined || info.fit[level.way] >= pct * 0.9;
    next.focus = { type: 'change', from: change.from, to: change.to, left: timed ? 1 : 2, timed };
    return say(false, lateFromStrumming(result) ?? `One change kept coming late, ${change.from} to ${change.to}. Let us practise just that, then go back.`);
  }
  if (level.fit && slower < pct) {
    next.pct = slower;
    return say(false, `${found ? `${found} ` : ''}A little slower, then back up.`);
  }
  if (info.sections.length > 1 && spots.length > 0) {
    const i = phraseOf(info, spots[0].measure);
    if (strum) {
      next.focus = { type: 'line', index: i, left: 1 };
      return say(false, `Most of the slips were in one place, line ${i + 1}. Let us take that out and fix it.`);
    }
    const m = spots[0].measure;
    next.focus = { type: 'measures', from: m, to: Math.min(info.measures - 1, m + 1), left: 2 };
    return say(false, `Most of the slips were in one place, around measure ${m + 1}. Let us take that out and fix it.`);
  }
  return say(false, found ? `${found} Again, and keep the beat steady above all.` : 'Nearly. Again, and keep the beat steady above all.');
}

// ------------------------------------------------------------------ the plan

/** A place on the plan that can be gone straight to. */
export type PlanPlace = { type: 'section'; index: number; rung: number } | { type: 'join'; upTo: number } | { type: 'whole'; rung: number };

export interface PlanStep {
  label: string;
  state: 'done' | 'now' | 'todo';
  /** Where this step is, for going straight to it. */
  place?: PlanPlace;
}

/**
 * Leave the step the coach has set and go on to the one after, with no
 * credit for it. The learner decides what they already know. The run that
 * makes a song learned cannot be passed over: that one is the song.
 */
export function skipTask(info: SongInfo, state: SongState, today: string = dayKey()): SongState | null {
  const task = nextTask(info, state, today);
  if (!task || (state.learned && task.scope.type !== 'band' && task.scope.type !== 'easy')) return null;
  const next: SongState = { ...state, sections: state.sections.map((s) => ({ ...s })), focus: state.focus ? { ...state.focus } : null };
  const scope = task.scope;
  if (scope.type === 'trial') return skipTrial(next);
  if (scope.type === 'focus') {
    next.focus = null;
    return next;
  }
  if (scope.type === 'band') {
    next.band = undefined;
    return next;
  }
  if (scope.type === 'easy') {
    // The learner would like the step after all, so it starts afresh.
    next.restOn = undefined;
    next.short = undefined;
    return next;
  }
  if (scope.type === 'warm') {
    // On to the beat, ready or not. Nothing has been played through yet, so nothing says it has.
    next.warm = { on: today, n: state.warm?.n ?? 0, days: state.warm?.days, past: true };
    return next;
  }
  if (scope.type === 'section') {
    next.sections[scope.index] = { rung: next.sections[scope.index].rung + 1, streak: 0, fails: 0 };
    settle(info, next);
    return next;
  }
  if (scope.type === 'join') {
    next.joined = Math.max(next.joined, scope.upTo);
    return next;
  }
  if (next.wholeRung >= learnedLevel(info)) return null;
  next.wholeRung = levelAfter(info, next.wholeRung);
  next.wholeStreak = 0;
  next.wholeFails = 0;
  next.pct = undefined;
  return next;
}

/**
 * Go straight to a place on the plan. Everything before it is taken as
 * known, and the step itself, with what follows it, is still to do.
 */
export function jumpTo(info: SongInfo, state: SongState, place: PlanPlace): SongState {
  const rungs = rungsFor(info);
  const done = { rung: rungs.length, streak: 0, fails: 0 };
  const next: SongState = { ...state, sections: state.sections.map((s) => ({ ...s })), focus: null, trial: 'done', wholeStreak: 0, wholeFails: 0, pct: undefined, band: undefined, short: undefined, warm: undefined, restOn: undefined };
  if (place.type === 'section') {
    next.sections = next.sections.map((s, i) => (i < place.index ? { ...done } : i === place.index ? { rung: Math.max(0, Math.min(rungs.length - 1, place.rung)), streak: 0, fails: 0 } : s));
    next.joined = Math.min(next.joined, Math.max(0, place.index - 1));
    next.wholeRung = 0;
  } else if (place.type === 'join') {
    next.sections = next.sections.map((s, i) => (i <= place.upTo ? { ...done } : s));
    next.joined = Math.max(0, place.upTo - 1);
    next.wholeRung = 0;
  } else {
    next.sections = next.sections.map(() => ({ ...done }));
    next.joined = Math.max(0, info.sections.length - 1);
    next.wholeRung = Math.max(0, Math.min(levelsOf(info).length - 1, place.rung));
  }
  return next;
}

export interface PlanRow {
  title: string;
  detail?: string;
  steps: PlanStep[];
}

function rungLabel(rung: Rung, r: number): string {
  if (rung.mode === 'listen') return 'Listen';
  if (rung.mode === 'wait') return 'The notes';
  return r === 2 ? 'Slow beat' : 'Faster';
}

/** What a step of the whole song is called on the plan. */
function levelLabel(info: SongInfo, i: number): string {
  const level = levelsOf(info)[i];
  if (level.pct >= 100) return 'Full speed';
  if (!level.fit) return `${level.pct} percent`;
  if (info.kind !== 'strum') return 'An easy pace';
  return level.way === 'bar' ? 'One strum a bar' : level.way === 'beat' || info.plain ? 'One strum a beat' : "The song's strum";
}

/** The whole route to a learned song, with where the learner stands on it. */
export function planOutline(info: SongInfo, state: SongState, today: string = dayKey()): PlanRow[] {
  const rungs = rungsFor(info);
  const strum = info.kind === 'strum';
  const task = nextTask(info, state, today);
  const scope = task?.scope;
  const rows: PlanRow[] = [];
  const many = info.sections.length > 1;
  if (scope?.type === 'trial') rows.push({ title: 'To begin', steps: [{ label: 'Play it through', state: 'now' }] });
  if (scope?.type === 'focus' && task) rows.push({ title: 'A spot to fix', steps: [{ label: task.change ? `${task.change.from} to ${task.change.to}` : task.title, state: 'now' }] });
  // On a day when a step has been put by, the learner still stands on that step.
  const open = state.learned ? -1 : info.sections.findIndex((_, i) => !secure(info, state.sections[i]));
  const onLine = scope?.type === 'section' ? scope.index : scope?.type === 'easy' ? open : -1;
  const lineState = (i: number, r: number): PlanStep['state'] => (state.learned || r < state.sections[i].rung ? 'done' : onLine === i && r === state.sections[i].rung ? 'now' : 'todo');
  if (strum) {
    rows.push({
      title: 'The chords',
      detail: 'In your own time',
      steps: info.sections.map((_, i): PlanStep => {
        const known = state.learned || secure(info, state.sections[i]);
        return { label: many ? `Line ${i + 1}` : 'The changes', state: known ? 'done' : onLine === i ? 'now' : 'todo', place: { type: 'section', index: i, rung: 1 } };
      }),
    });
  } else {
    info.sections.forEach(([from, to], i) => {
      rows.push({
        title: many ? `Line ${i + 1}` : 'The notes and the beat',
        detail: many ? (from === to ? `Measure ${from + 1}` : `Measures ${from + 1} to ${to + 1}`) : undefined,
        steps: rungs.map((rung, r): PlanStep => ({ label: rungLabel(rung, r), state: lineState(i, r), place: { type: 'section', index: i, rung: r } })),
      });
    });
    if (many) {
      rows.push({
        title: 'Join the lines',
        steps: info.sections.slice(1).map((_, k) => {
          const i = k + 1;
          const here = scope?.type === 'join' && scope.upTo === i;
          return { label: `${i} and ${i + 1}`, state: state.learned || state.joined >= i ? 'done' : here ? 'now' : 'todo', place: { type: 'join', upTo: i } };
        }),
      });
    }
  }
  const mine = learnedLevel(info);
  const here = scope?.type === 'whole' || (scope?.type === 'easy' && open < 0) ? state.wholeRung : -1;
  const steps = levelsOf(info)
    .map((_, i): PlanStep & { i: number } => ({ i, label: levelLabel(info, i), state: i < state.wholeRung ? 'done' : i === here ? 'now' : 'todo', place: { type: 'whole', rung: i } }))
    .filter((x) => !(strum && info.plain && x.i === 1));
  const strip = (list: Array<PlanStep & { i: number }>): PlanStep[] => list.map(({ label, state: st, place }) => ({ label, state: st, place }));
  rows.push({ title: 'The whole song, in time', detail: strum ? 'The last of these makes it yours' : 'This makes it yours', steps: strip(steps.filter((x) => x.i <= mine)) });
  rows.push({ title: 'Up to speed', detail: 'Once it is yours, when you like', steps: strip(steps.filter((x) => x.i > mine)) });
  return rows;
}

/** How far along a song is, 0 to 1. Learned is all the way: speed comes after. */
export function songProgress(info: SongInfo, state: SongState | undefined): number {
  if (!state) return 0;
  if (state.learned) return 1;
  const rungs = rungsFor(info).length;
  const lines = state.sections.reduce((a, s) => a + Math.min(s.rung, rungs) / rungs, 0) / Math.max(1, state.sections.length);
  if (info.kind !== 'strum') return Math.min(0.98, lines * 0.8 + (state.wholeStreak > 0 ? 0.1 : 0) + (state.through ? 0.05 : 0));
  const levels = info.plain ? 2 : 3;
  const climbed = info.plain ? Math.min(1, state.wholeRung) : Math.min(2, state.wholeRung);
  const half = state.wholeStreak > 0 || (state.through && climbed === 0) ? 0.5 : 0;
  return Math.min(0.98, lines * 0.3 + ((climbed + half) / levels) * 0.7);
}

/** Default phrases: groups of four measures, a short tail merged in. */
export function defaultSections(measures: number, pickup: boolean): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const start = pickup ? 1 : 0;
  let from = 0;
  let next = start + 4;
  while (from < measures) {
    let to = Math.min(measures - 1, next - 1);
    if (measures - 1 - to <= 1) to = measures - 1;
    out.push([from, to]);
    from = to + 1;
    next = from + 4;
  }
  return out;
}
