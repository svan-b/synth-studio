'use client';

/**
 * Everything the app remembers about the learner. Kept in the browser's own
 * storage, and inside the iPad app also in a file the app owns, so progress
 * survives the web view's storage being cleared. Each copy carries the time
 * it was written, and the newer one is read back.
 */

import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import { getLesson, getSong, hasSong, heldSmall, isBuiltIn, plainStrum, setCapos, setOwnSongs, songFit, songInfo, songScore } from '../content/catalog';
import type { Song } from '../content/types';
import type { ChangeStat } from '../engine/follow';
import { changeRoom, type StrumWay } from '../music/score';
import { saveCopy, savedCopy } from '../native/bridge';
import { dayKey, daysBetween } from '../util/emitter';
import { fitState, type SongState } from './coach';
import type { Concert, ConcertPlayed } from './concert';
import { fromMinutes, noteChanges, noteMinute, noteRun, pairKey, roomFor, type HandLog } from './hands';
import type { Block } from './planner';
import { deleteRecord } from './records';
import { holdShapes, lessonsBefore, shapeWay, shapesBefore, type ShapeChoice, type ShapeWay, taughtSmall } from './shapes';
import { bandNext, setWords } from './songbook';
import type { Voice } from './singing';
import { newCard, review, type Outcome, type StoredCard } from './srs';

export type Experience = 'new' | 'some' | 'returning';
export type ThemeChoice = 'auto' | 'light' | 'dark';

export interface Profile {
  onboarded: boolean;
  experience: Experience;
  /** Target length of a daily session, in minutes. */
  minutes: number;
  startedOn: string;
  /** The time of day the learner plans to play, as "HH:MM", or null. */
  playAt: string | null;
  /** Where the guitar lives between sessions, as the learner said. */
  guitarOut: boolean;
  /** The decade the learner was twenty in, as its first year, when they have said. Songs from those years are put first. */
  twentyIn?: number;
  /** False until they have been asked when and for how long they mean to play, which is after the first session. Left out for anyone who was asked before that. */
  planAsked?: boolean;
  /** The version whose news they have seen. Whoever starts with this one has nothing to be told. */
  news?: string;
  /** Until this day, as YYYY-MM-DD, Today does not offer songs to choose from: the learner said not now. */
  songOfferFrom?: string;
}

export interface Settings {
  theme: ThemeChoice;
  /** The app's guitar, 0 to 1. */
  volume: number;
  clickVolume: number;
  metronome: boolean;
  /** Extra delay in hearing the guitar, in milliseconds, found by the timing check or from the playing itself. */
  latencyMs: number;
  /** Chord pictures drawn for a guitar held the other way round. */
  leftHanded: boolean;
  /** Everything a size larger. Kept for progress saved before there were three sizes. */
  bigText: boolean;
  /** Text size, chosen from where the learner sits: 0 standard, 1 large, 2 largest. */
  textSize?: 0 | 1 | 2;
  /** The teacher's voice reads out what to do and how it went. */
  speak?: boolean;
  /** The voice names each chord a beat ahead, while the band plays. */
  callChords?: boolean;
  /** A reminder at the time to play, inside the iPad app. */
  reminder: boolean;
  /** The band that plays along, 0 to 1. */
  bandVolume?: number;
  /** The app's own guitar strums along with the band, to follow. */
  guide?: boolean;
  /** The band plays the song's tune over the chords. Off, the tune is left for the learner to sing. */
  tune?: boolean;
  /** The app's own guitar strums the chords over a record the learner brought. */
  overRecord?: boolean;
  /** Small chords that grow with the lessons, or every chord small, or every chord whole. Left out, it goes by whether they have played before. */
  chordShapes?: ShapeWay;
}

export interface LessonProgress {
  done: boolean;
  doneOn?: string;
  /** Marked as known, or gone through without playing any of it. Counted as done, but not as taken. */
  skipped?: boolean;
  step: number;
  /** The last day it was worked on, while it is not done. */
  on?: string;
  /** The steps with playing in them that were played through, by their place in the lesson. */
  passed?: number[];
}

/** Where today's session has got to, so it picks up there if it is left. */
export interface SessionPlace {
  day: string;
  /** The parts of the session as it was begun. */
  blocks: Block[];
  /** The part to do next. */
  index: number;
  /** Parts that were opened, not skipped. */
  opened: number;
}

export interface DayLog {
  seconds: number;
  /** Strums and notes heard. */
  played: number;
  activities: number;
}

export interface DrillState {
  level: number;
  recent: number[];
  best?: number;
  lastOn?: string;
}

/** One minute changes between two chords: the best count, and each day's. */
export interface ChangeRecord {
  best: number;
  /** Day and count, oldest first. */
  history: Array<[string, number]>;
}

/**
 * Playing a song along with the band. The app does not listen then, so how it
 * went is the learner's own word: the speed they played it at, and how it felt.
 */
export interface PlayRecord {
  /** Times played through with the band. */
  times: number;
  lastOn: string;
  /** How much of the strum to offer next. Left out in records from before there was a choice of three, when it was a strum on every beat or the song's own. */
  way?: StrumWay;
  /** Percent of the song's speed to offer next. */
  pct: number;
  /** The fastest speed, in percent, at which it felt good with a strum on every beat or more. 0 until it has. */
  best: number;
  /** The same, with one strum a bar. */
  bar?: number;
  /** Times it felt good at the speed it is at now. */
  good: number;
  /** The chords that were held small. Left out where there were none. */
  small?: string[];
}

/** A piece played round and round against the click, a little faster each clean time. */
export interface SpeedRecord {
  /** The fastest clean time through, in quarter notes per minute. */
  best: number;
  lastOn: string;
  /** Day and best speed that day, oldest first. */
  history: Array<[string, number]>;
}

/** A recording of the learner, kept in the browser's file store under `key`. */
export interface Recording {
  on: string;
  key: string;
  seconds: number;
}

export interface SongRecordings {
  first: Recording;
  latest?: Recording;
}

interface State {
  profile: Profile;
  settings: Settings;
  lessons: Record<string, LessonProgress>;
  songs: Record<string, SongState>;
  cards: Record<string, StoredCard>;
  days: Record<string, DayLog>;
  drills: Record<string, DrillState>;
  changes: Record<string, ChangeRecord>;
  /** How long each chord change takes the learner now, which sets the beat of everything they play in time. */
  hands: HandLog;
  recordings: Record<string, SongRecordings>;
  /** The day the guitar was last tuned with the app. */
  tunedOn: string | null;
  sessionDoneOn: string | null;
  sessionAt: SessionPlace | null;
  /** Songs the learner added on this device, by id. They are never part of the app itself. */
  mySongs: Record<string, Song>;
  /** Playing along with the band, by song. */
  plays: Record<string, PlayRecord>;
  /** Best speeds of pieces played round and round, by song. */
  speeds: Record<string, SpeedRecord>;
  /** Songs the learner has chosen to learn, most recent last. */
  picked: string[];
  /** Chords the learner chose to hold small, or whole, whatever the lessons say. */
  shapes: Record<string, ShapeChoice>;
  /** The concert ahead, if a day has been set for one. */
  concert: Concert | null;
  /** The concerts played, oldest first. */
  concerts: ConcertPlayed[];
  /** The day of a first that no lesson marks: the first jam, the first song brought in. */
  firsts: Record<string, string>;
  /** The fret the capo goes on for a song of the songbook, chosen to suit the learner's voice, by song. */
  capos: Record<string, number>;
  /** The notes the learner sings with ease, once they have been measured. */
  voice: Voice | null;

  /** Set a day for a concert, change it, or call it off. */
  setConcert: (concert: Concert | null) => void;
  /** The concert was played. */
  playedConcert: (songs: string[]) => void;
  /** Something was done for the first time. Later times change nothing. */
  noteFirst: (what: 'jam' | 'brought' | 'sung') => void;
  /** Put the capo at a fret for a song, or take it off with 0. */
  setCapo: (id: string, fret: number) => void;
  setVoice: (voice: Voice) => void;
  /** Hold a chord small or whole from now on. */
  chooseShape: (chord: string, shape: ShapeChoice) => void;
  saveMySong: (song: Song) => void;
  deleteMySong: (id: string) => void;
  /**
   * A song was played through with the band at `pct` percent of its speed, and this is how it felt.
   * `whole` is false when only one part of it was played: that moves the speed, but does not make it one of the learner's songs.
   * `way` is how much of the strum was played.
   */
  recordPlay: (id: string, pct: number, felt: 'rough' | 'nearly' | 'good', whole?: boolean, way?: StrumWay) => PlayRecord;
  /** Chord changes were made: in the learner's own time, each with how long it took, or with a beat, each with whether it came in time. */
  noteHands: (changes: ChangeStat[]) => void;
  /** A piece was played cleanly at this speed. Returns whether it is a new best, and the best before. */
  recordSpeed: (id: string, bpm: number) => { best: boolean; before: number };
  /** Choose a song to learn, or let it go. */
  pickSong: (id: string, on: boolean) => void;
  /** A song became one the learner can play, by their own word after playing it with the band. */
  setSongLearned: (id: string, state: SongState) => void;
  setProfile: (patch: Partial<Profile>) => void;
  setSettings: (patch: Partial<Settings>) => void;
  setLessonStep: (id: string, step: number) => void;
  /** A step with playing in it was played through. */
  passLessonStep: (id: string, step: number) => void;
  /** The end of a lesson was reached. `played` is false when all its playing was skipped: it is then kept as known, not as taken. */
  completeLesson: (id: string, played?: boolean) => void;
  skipLesson: (id: string) => void;
  setSessionAt: (place: SessionPlace | null) => void;
  setSong: (id: string, state: SongState) => void;
  keepRecording: (id: string, rec: Recording) => Recording[];
  addCards: (ids: string[]) => void;
  reviewCard: (id: string, outcome: Outcome) => void;
  logPractice: (seconds: number, played: number, activities?: number) => void;
  recordDrill: (id: string, correct: boolean, level?: number) => void;
  setDrillLevel: (id: string, level: number) => void;
  recordChanges: (a: string, b: string, count: number) => { best: boolean; before: number };
  markTuned: () => void;
  finishSession: () => void;
  importData: (json: string) => boolean;
  resetAll: () => void;
}

/** The version that has something new to tell of. */
export const NEWS = '2.0';

const defaultProfile: Profile = { onboarded: false, experience: 'new', minutes: 15, startedOn: dayKey(), playAt: null, guitarOut: true, news: NEWS };

const defaultSettings: Settings = {
  theme: 'auto',
  volume: 1,
  clickVolume: 0.7,
  metronome: true,
  latencyMs: 0,
  leftHanded: false,
  bigText: false,
  // Read from a chair with a guitar on the lap, so it starts a size up. The welcome screens ask.
  textSize: 1,
  // Eyes are wanted on the hands. The first pages say so, with a button beside them to turn it off.
  speak: true,
  reminder: false,
  bandVolume: 0.8,
  guide: true,
  tune: true,
};

/** Settings from a saved copy. The voice was off, or not there at all, before it had recordings of its own, and it stays off until it is asked for. */
function settingsFrom(saved: Partial<Settings> | undefined | null, usual: Settings): Settings {
  return saved ? { ...usual, ...saved, speak: saved.speak === true } : usual;
}

/** The text size in use: the chosen one, or what the older setting meant. */
export function textSizeOf(settings: Settings): 0 | 1 | 2 {
  return settings.textSize ?? (settings.bigText ? 1 : 0);
}

export { pairKey };

/** Is this a saved copy the app can read? */
function readable(value: string): boolean {
  try {
    const parsed = JSON.parse(value) as { state?: unknown } | null;
    return typeof parsed === 'object' && parsed !== null && typeof parsed.state === 'object' && parsed.state !== null;
  } catch {
    return false;
  }
}

/** A saved copy that could not be read is put to one side before anything is written over it, so it can still be looked at. */
function keepAside(name: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(`${name}:unread`, value);
  } catch {
    /* no room to keep it */
  }
}

function record<T>(value: Record<string, T> | undefined | null): Record<string, T> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

/** How quick the learner's hands are. Progress saved before the times were kept still has the minutes of changes, which say the same thing. */
function handsFrom(hands: unknown, changes: unknown): HandLog {
  const kept = record(hands as HandLog | undefined);
  return Object.keys(kept).length > 0 ? kept : fromMinutes(record(changes as Record<string, ChangeRecord> | undefined));
}

/** How the learner holds their chords. Progress saved before there were small ones is read for the chords already played whole. */
function shapesFrom(saved: Partial<State>): Record<string, ShapeChoice> {
  if (saved.shapes === undefined) return shapesBefore(record(saved.cards), handsFrom(saved.hands, saved.changes), record(saved.lessons));
  const kept = record(saved.shapes);
  return only(kept, (c) => kept[c] === 'small' || kept[c] === 'full');
}

/** Songs under way, brought onto the ladder as it is now. One this version does not know is kept as it stands. */
function songsFrom(value: unknown): Record<string, SongState> {
  const all = record(value as Record<string, SongState> | undefined);
  const out: Record<string, SongState> = {};
  for (const id of Object.keys(all)) {
    try {
      out[id] = hasSong(id) ? fitState(songInfo(id), all[id]) : all[id];
    } catch {
      out[id] = all[id];
    }
  }
  return out;
}

/** The learner's own songs out of a saved copy: only entries that look like songs, under their own kind of id. */
function ownSongsFrom(value: unknown): Record<string, Song> {
  const out: Record<string, Song> = {};
  const all = record(value as Record<string, Song> | undefined);
  for (const id of Object.keys(all)) {
    const song = all[id];
    if (!id.startsWith('my-') || !song || typeof song !== 'object' || song.id !== id || typeof song.title !== 'string') continue;
    // A song loaded from a file of songs known from records keeps that shelf. Everything else is the learner's own.
    out[id] = { ...song, shelf: song.shelf === 'records' ? 'records' : 'mine' };
  }
  return out;
}

/** The concerts, the firsts, the capos and the voice out of a saved copy. Progress from before there were any has none. */
function eveningsOf(saved: Partial<State>): Pick<State, 'concert' | 'concerts' | 'firsts' | 'capos' | 'voice'> {
  const day = (d: unknown): d is string => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d);
  const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  const c = saved.concert;
  const firsts = record(saved.firsts);
  const capos = record(saved.capos);
  return {
    concert: c && day(c.on) ? { on: c.on, at: typeof c.at === 'string' ? c.at : null, songs: list(c.songs), name: typeof c.name === 'string' ? c.name : '' } : null,
    concerts: (Array.isArray(saved.concerts) ? saved.concerts : []).filter((x) => x && day(x.on)).map((x) => ({ on: x.on, songs: list(x.songs), name: typeof x.name === 'string' ? x.name : '' })),
    firsts: only(firsts, (k) => day(firsts[k])),
    capos: only(capos, (k) => Number.isInteger(capos[k]) && capos[k] > 0 && capos[k] < 12),
    voice: saved.voice && [saved.voice.low, saved.voice.high].every((n) => typeof n === 'number' && n > 20 && n < 100) && saved.voice.low < saved.voice.high && day(saved.voice.on) ? { low: saved.voice.low, high: saved.voice.high, on: saved.voice.on } : null,
  };
}

function only<T>(value: Record<string, T>, keep: (key: string) => boolean): Record<string, T> {
  const out: Record<string, T> = {};
  for (const key of Object.keys(value)) if (keep(key)) out[key] = value[key];
  return out;
}

/**
 * Read a backup file. It must be one of this app's: a file saved from
 * Settings, or one of the dated copies the iPad app keeps. The piano
 * teacher's backups look alike at a glance and are turned away.
 */
export function readBackup(json: string): Partial<State> | null {
  try {
    const parsed = JSON.parse(json) as (Partial<State> & { state?: Partial<State>; app?: string }) | null;
    if (!parsed || typeof parsed !== 'object') return null;
    const wrapped = parsed.state && typeof parsed.state === 'object' ? parsed.state : null;
    if (!wrapped && parsed.app !== undefined && parsed.app !== 'open-string') return null;
    // The dated copies in the Files app are the progress by itself, with nothing around it and no name on it.
    const data: Partial<State> = wrapped ?? parsed;
    if (typeof data.profile !== 'object' || data.profile === null) return null;
    // Without a name, a copy is known by what only a guitar teacher keeps.
    if (parsed.app !== 'open-string' && !('changes' in data) && !('tunedOn' in data)) return null;
    return data;
  } catch {
    return null;
  }
}

const progressStorage: StateStorage = {
  getItem: (name) => {
    let local: string | null = null;
    let localAt = 0;
    try {
      if (typeof localStorage !== 'undefined') {
        local = localStorage.getItem(name);
        localAt = Number(localStorage.getItem(`${name}:at`) ?? 0) || 0;
      }
    } catch {
      local = null;
    }
    const saved = savedCopy(name);
    // The newer copy is used, as long as it can be read. If it cannot, the other one is.
    const first = saved && (local === null || saved.at >= localAt) ? saved.value : local;
    const second = first === local ? (saved?.value ?? null) : local;
    if (first !== null && readable(first)) return first;
    if (first !== null) keepAside(name, first);
    if (second !== null && readable(second)) return second;
    return null;
  },
  setItem: (name, value) => {
    const at = Date.now();
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(name, value);
        localStorage.setItem(`${name}:at`, String(at));
      }
    } catch {
      /* full or switched off: the app's own file still has it */
    }
    saveCopy(name, value, at);
  },
  removeItem: (name) => {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(name);
        localStorage.removeItem(`${name}:at`);
      }
    } catch {
      /* nothing to remove */
    }
  },
};

export const STORE_KEY = 'open-string-v1';

export const useGuitar = create<State>()(
  persist(
    (set, get) => ({
      profile: defaultProfile,
      settings: defaultSettings,
      lessons: {},
      songs: {},
      cards: {},
      days: {},
      drills: {},
      changes: {},
      hands: {},
      recordings: {},
      tunedOn: null,
      sessionDoneOn: null,
      sessionAt: null,
      mySongs: {},
      plays: {},
      speeds: {},
      picked: [],
      shapes: {},
      concert: null,
      concerts: [],
      firsts: {},
      capos: {},
      voice: null,

      setConcert: (concert) => set({ concert }),
      playedConcert: (songs) =>
        set((s) => {
          const on = dayKey();
          const played: ConcertPlayed = { on, songs, name: s.concert?.name ?? '' };
          // The same evening played over again is still one concert.
          return { concert: null, concerts: [...s.concerts.filter((c) => c.on !== on), played] };
        }),
      setVoice: (voice) => set({ voice }),
      noteFirst: (what) => set((s) => (s.firsts[what] ? {} : { firsts: { ...s.firsts, [what]: dayKey() } })),
      setCapo: (id, fret) =>
        set((s) => {
          const capos = { ...s.capos };
          if (fret > 0) capos[id] = Math.min(11, Math.round(fret));
          else delete capos[id];
          return { capos };
        }),
      chooseShape: (chord, shape) => set((s) => ({ shapes: { ...s.shapes, [chord]: shape } })),
      // A song of the learner's own is kept under its own kind of id, and never under one the songbook uses, where it would never be seen.
      saveMySong: (song) => {
        if (!song || typeof song.id !== 'string' || !song.id.startsWith('my-') || isBuiltIn(song.id)) return;
        // A song that has parted from its recording has no more use for it, and it takes up room.
        if (get().mySongs[song.id]?.record && !song.record) void deleteRecord(song.id);
        set((s) => ({ mySongs: { ...s.mySongs, [song.id]: song } }));
      },
      deleteMySong: (id) => {
        // Its recording goes with it.
        if (get().mySongs[id]?.record) void deleteRecord(id);
        set((s) => {
          const mySongs = { ...s.mySongs };
          delete mySongs[id];
          const songs = { ...s.songs };
          delete songs[id];
          const plays = { ...s.plays };
          delete plays[id];
          const speeds = { ...s.speeds };
          delete speeds[id];
          // It comes off the bill too, and a concert with nothing left to play is off.
          const songsLeft = s.concert?.songs.filter((x) => x !== id) ?? [];
          const concert = s.concert && songsLeft.length > 0 ? { ...s.concert, songs: songsLeft } : null;
          return { mySongs, songs, plays, speeds, concert, picked: s.picked.filter((x) => x !== id) };
        });
      },
      recordPlay: (id, pct, felt, whole = true, way = 'song') => {
        const prev = get().plays[id] ?? { times: 0, lastOn: dayKey(), pct, best: 0, good: 0 };
        const same = prev.pct === pct && (prev.way ?? way) === way;
        const good = felt === 'good' ? (same ? prev.good + 1 : 1) : 0;
        const strummed = hasSong(id) && getSong(id).kind === 'strum';
        let hands = get().hands;
        if (strummed && felt === 'good' && whole) {
          // Nobody listens while the band plays, but a song that felt good from start to finish had its changes made in the time it gave.
          const quarter = 6000 / (getSong(id).tempo * pct);
          const day = dayKey();
          hands = noteRun(hands, changeRoom(roomFor(songScore(id, way), hands, 60 / quarter)).map((c) => ({ from: c.from, to: c.to, held: c.held, measure: 0, state: 'ok' as const, room: c.beats * quarter })), day);
        }
        const next = bandNext({ way, pct }, felt, good, strummed ? { plain: plainStrum(getSong(id)), fit: songFit(id, hands) } : { speedOnly: true });
        const held = felt === 'good' && whole;
        const rec: PlayRecord = {
          times: prev.times + 1,
          lastOn: dayKey(),
          way: next.way,
          pct: next.pct,
          best: held && way !== 'bar' ? Math.max(prev.best, pct) : prev.best,
          bar: held && way === 'bar' ? Math.max(prev.bar ?? 0, pct) : prev.bar,
          good: next.pct === pct && next.way === way ? good : 0,
        };
        const small = strummed ? heldSmall(id) : [];
        if (small.length > 0) rec.small = small;
        set((s) => ({ plays: { ...s.plays, [id]: rec }, hands }));
        return rec;
      },
      noteHands: (changes) =>
        set((s) => {
          const day = dayKey();
          const hands = noteRun(noteChanges(s.hands, changes, day), changes, day);
          return hands === s.hands ? {} : { hands };
        }),
      recordSpeed: (id, bpm) => {
        const prev = get().speeds[id];
        const before = prev?.best ?? 0;
        const today = dayKey();
        const history = (prev?.history ?? []).filter(([d]) => d !== today);
        const todayBest = Math.max(bpm, (prev?.history ?? []).find(([d]) => d === today)?.[1] ?? 0);
        history.push([today, todayBest]);
        set((s) => ({ speeds: { ...s.speeds, [id]: { best: Math.max(before, bpm), lastOn: today, history: history.slice(-60) } } }));
        return { best: bpm > before && before > 0, before };
      },
      pickSong: (id, on) => set((s) => ({ picked: on ? [...s.picked.filter((x) => x !== id), id] : s.picked.filter((x) => x !== id) })),
      setSongLearned: (id, state) => set((s) => ({ songs: { ...s.songs, [id]: state } })),
      setProfile: (patch) => set((s) => ({ profile: { ...s.profile, ...patch } })),
      setSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),
      setLessonStep: (id, step) => set((s) => ({ lessons: { ...s.lessons, [id]: { ...(s.lessons[id] ?? { done: false }), step, on: dayKey() } } })),
      passLessonStep: (id, step) =>
        set((s) => {
          const prev = s.lessons[id] ?? { done: false, step: 0 };
          if (prev.passed?.includes(step)) return {};
          return { lessons: { ...s.lessons, [id]: { ...prev, passed: [...(prev.passed ?? []), step] } } };
        }),
      completeLesson: (id, played = true) =>
        set((s) => {
          const prev = s.lessons[id];
          // A lesson taken properly before stays so, whatever is done with it later.
          if (prev?.done && !prev.skipped) return { lessons: { ...s.lessons, [id]: { ...prev, step: 0 } } };
          if (!played) return { lessons: { ...s.lessons, [id]: { done: true, skipped: true, step: 0 } } };
          return { lessons: { ...s.lessons, [id]: { done: true, doneOn: dayKey(), step: 0, passed: prev?.passed } } };
        }),
      skipLesson: (id) => set((s) => (s.lessons[id]?.done ? {} : { lessons: { ...s.lessons, [id]: { done: true, skipped: true, step: 0 } } })),
      setSessionAt: (place) => set({ sessionAt: place }),
      setSong: (id, state) => set((s) => ({ songs: { ...s.songs, [id]: state } })),
      keepRecording: (id, rec) => {
        // The first recording of a learned song is kept for good. Later ones replace each other. Returns what was let go.
        const had = get().recordings[id];
        const dropped: Recording[] = had?.latest ? [had.latest] : [];
        set((s) => ({ recordings: { ...s.recordings, [id]: had ? { first: had.first, latest: rec } : { first: rec } } }));
        return dropped;
      },
      addCards: (ids) =>
        set((s) => {
          const cards = { ...s.cards };
          let changed = false;
          for (const id of ids) {
            if (!cards[id]) {
              cards[id] = newCard();
              changed = true;
            }
          }
          return changed ? { cards } : {};
        }),
      reviewCard: (id, outcome) => set((s) => ({ cards: { ...s.cards, [id]: review(s.cards[id], outcome) } })),
      logPractice: (seconds, played, activities = 0) =>
        set((s) => {
          const day = dayKey();
          const prev = s.days[day] ?? { seconds: 0, played: 0, activities: 0 };
          return { days: { ...s.days, [day]: { seconds: prev.seconds + Math.max(0, seconds), played: prev.played + played, activities: prev.activities + activities } } };
        }),
      recordDrill: (id, correct, level) =>
        set((s) => {
          const prev = s.drills[id] ?? { level: 1, recent: [] };
          const recent = [...prev.recent, correct ? 1 : 0].slice(-20);
          return { drills: { ...s.drills, [id]: { ...prev, level: level ?? prev.level, recent, lastOn: dayKey() } } };
        }),
      setDrillLevel: (id, level) => set((s) => ({ drills: { ...s.drills, [id]: { ...(s.drills[id] ?? { recent: [] }), level, recent: [] } } })),
      recordChanges: (a, b, count) => {
        const key = pairKey(a, b);
        const prev = get().changes[key];
        const before = prev?.best ?? 0;
        const today = dayKey();
        const history = (prev?.history ?? []).filter(([d]) => d !== today);
        const todayBest = Math.max(count, (prev?.history ?? []).find(([d]) => d === today)?.[1] ?? 0);
        history.push([today, todayBest]);
        set((s) => ({ changes: { ...s.changes, [key]: { best: Math.max(before, count), history: history.slice(-60) } }, hands: noteMinute(s.hands, a, b, count, today) }));
        return { best: count > before && before > 0, before };
      },
      markTuned: () => set({ tunedOn: dayKey() }),
      finishSession: () => set({ sessionDoneOn: dayKey(), sessionAt: null }),
      importData: (json) => {
        const data = readBackup(json);
        if (!data) return false;
        const here = get().settings;
        // The learner's own songs come first, so what is kept about them is not thrown away as belonging to no song.
        // Songs written on this iPad stay, as they do through a fresh start: a backup made before they were written holds none of them.
        const mine = { ...get().mySongs, ...ownSongsFrom(data.mySongs) };
        setOwnSongs(Object.values(mine));
        set({
          mySongs: mine,
          plays: only(record(data.plays), hasSong),
          speeds: only(record(data.speeds), hasSong),
          picked: Array.isArray(data.picked) ? data.picked.filter((id) => typeof id === 'string' && hasSong(id)) : [],
          ...eveningsOf(data),
          profile: { ...defaultProfile, ...data.profile },
          // How this iPad hears and reminds belongs to this iPad, not to the one the backup came from.
          settings: { ...settingsFrom(data.settings, defaultSettings), latencyMs: here.latencyMs, reminder: here.reminder },
          lessons: lessonsBefore(record(data.lessons)),
          shapes: shapesFrom(data),
          songs: songsFrom(only(record(data.songs), hasSong)),
          cards: record(data.cards),
          days: record(data.days),
          drills: record(data.drills),
          changes: record(data.changes),
          hands: handsFrom(data.hands, data.changes),
          recordings: only(record(data.recordings), hasSong),
          tunedOn: typeof data.tunedOn === 'string' ? data.tunedOn : null,
          sessionDoneOn: typeof data.sessionDoneOn === 'string' ? data.sessionDoneOn : null,
          sessionAt: null,
        });
        return true;
      },
      resetAll: () =>
        set({
          profile: { ...get().profile, startedOn: dayKey() },
          settings: get().settings,
          lessons: {},
          songs: {},
          cards: {},
          days: {},
          drills: {},
          changes: {},
          hands: {},
          recordings: {},
          tunedOn: null,
          sessionDoneOn: null,
          sessionAt: null,
          // The learner's own songs are kept. They are not progress, and they took work to write in.
          plays: {},
          speeds: {},
          picked: [],
          shapes: {},
          concert: null,
          concerts: [],
          firsts: {},
        }),
    }),
    {
      name: STORE_KEY,
      version: 1,
      storage: createJSONStorage(() => progressStorage),
      // Progress saved by an older or a newer version is read as it stands, never thrown away.
      migrate: (saved) => saved as State,
      // Anything a saved copy lacks takes its usual value, so a setting added later is never missing.
      merge: (saved, current) => {
        const old = (saved ?? {}) as Partial<State>;
        const mine = ownSongsFrom(old.mySongs);
        // The catalog is told of the learner's own songs first, so what is kept about them can be read against them.
        setOwnSongs(Object.values(mine));
        return {
          ...current,
          ...old,
          profile: { ...current.profile, ...(old.profile ?? {}), ...(old.profile && !old.profile.news ? { news: '1' } : null) },
          settings: settingsFrom(old.settings, current.settings),
          lessons: lessonsBefore(record(old.lessons)),
          shapes: shapesFrom(old),
          songs: songsFrom(old.songs),
          cards: record(old.cards),
          days: record(old.days),
          drills: record(old.drills),
          changes: record(old.changes),
          hands: handsFrom(old.hands, old.changes),
          recordings: record(old.recordings),
          mySongs: mine,
          plays: record(old.plays),
          speeds: record(old.speeds),
          picked: Array.isArray(old.picked) ? old.picked.filter((id) => typeof id === 'string') : [],
          ...eveningsOf(old),
        };
      },
      // The catalog is told of the learner's own songs as soon as they are read back in.
      onRehydrateStorage: () => (state) => {
        if (state) setOwnSongs(Object.values(state.mySongs ?? {}));
      },
      partialize: (s) => ({
        profile: s.profile,
        settings: s.settings,
        lessons: s.lessons,
        songs: s.songs,
        cards: s.cards,
        days: s.days,
        drills: s.drills,
        changes: s.changes,
        hands: s.hands,
        recordings: s.recordings,
        tunedOn: s.tunedOn,
        sessionDoneOn: s.sessionDoneOn,
        sessionAt: s.sessionAt,
        mySongs: s.mySongs,
        plays: s.plays,
        speeds: s.speeds,
        picked: s.picked,
        shapes: s.shapes,
        concert: s.concert,
        concerts: s.concerts,
        firsts: s.firsts,
        capos: s.capos,
        voice: s.voice,
      }),
    },
  ),
);

/** The lesson open now, which shows each of its chords the way it teaches it. */
let teaching: string | null = null;

function hold(): void {
  const s = useGuitar.getState();
  holdShapes({ lessons: s.lessons, shapes: s.shapes, way: shapeWay(s.profile.experience, s.settings.chordShapes), teaching });
}

/** Is this chord held small because the lesson open now teaches it so, whatever the learner chose? */
export function shapeFixed(chord: string): boolean {
  return teaching !== null && taughtSmall(teaching, chord);
}

/** Say which lesson is open, or that none is. */
export function setTeaching(lesson: string | null): void {
  teaching = lesson;
  hold();
  putCapos();
}

const NO_CAPO: Record<string, number> = {};

/** The catalog is told where the capo goes. A lesson plays its songs as it teaches them, without one. */
function putCapos(): void {
  setCapos(teaching ? NO_CAPO : useGuitar.getState().capos);
}

// Every picture, every strum and every beat follows how the learner holds their chords now.
hold();
putCapos();
useGuitar.subscribe((s, prev) => {
  if (s.lessons !== prev.lessons || s.shapes !== prev.shapes || s.settings.chordShapes !== prev.settings.chordShapes || s.profile.experience !== prev.profile.experience) hold();
});

// And where they put the capo.
useGuitar.subscribe((s, prev) => {
  if (s.capos !== prev.capos) putCapos();
});

// The catalog follows the learner's own songs as they are added, changed and removed.
useGuitar.subscribe((s, prev) => {
  if (s.mySongs !== prev.mySongs) setOwnSongs(Object.values(s.mySongs));
});

// A song of the learner's own that is removed leaves today's session too, so carrying on never opens a song that is gone.
useGuitar.subscribe((s, prev) => {
  const at = s.sessionAt;
  if (s.mySongs === prev.mySongs || !at) return;
  const gone = (id: string) => prev.mySongs[id] !== undefined && s.mySongs[id] === undefined;
  const without = (b: Block): Block | null => {
    if ((b.kind === 'band' || b.kind === 'concert') && b.set) {
      const set = b.set.filter((id) => !gone(id));
      if (set.length === b.set.length) return b;
      return set.length > 0 ? { ...b, id: set[0], set, detail: b.kind === 'concert' ? setWords(set) : `${setWords(set)}, with the band` } : null;
    }
    return (b.kind === 'song' || b.kind === 'band') && gone(b.id) ? null : b;
  };
  const left = at.blocks.map(without);
  if (left.every((b, i) => b === at.blocks[i])) return;
  const blocks = left.filter((b): b is Block => b !== null);
  // The place moves back by the parts taken out ahead of it.
  const index = at.index - left.slice(0, at.index).filter((b) => b === null).length;
  useGuitar.setState({ sessionAt: blocks.length > 0 ? { ...at, blocks, index } : null });
});

// In a browser, another tab of the app may save progress. Take it in, so this tab does not later write over it with what it knew before.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === STORE_KEY && e.newValue) void useGuitar.persist.rehydrate();
  });
}

export function exportData(): string {
  const s = useGuitar.getState();
  return JSON.stringify(
    {
      app: 'open-string',
      exportedAt: new Date().toISOString(),
      profile: s.profile,
      settings: s.settings,
      lessons: s.lessons,
      songs: s.songs,
      cards: s.cards,
      days: s.days,
      drills: s.drills,
      changes: s.changes,
      hands: s.hands,
      recordings: s.recordings,
      tunedOn: s.tunedOn,
      sessionDoneOn: s.sessionDoneOn,
      mySongs: s.mySongs,
      plays: s.plays,
      speeds: s.speeds,
      picked: s.picked,
      shapes: s.shapes,
      concert: s.concert,
      concerts: s.concerts,
      firsts: s.firsts,
      capos: s.capos,
      voice: s.voice,
    },
    null,
    2,
  );
}

/** A day counts as played with a minute or more at the guitar. */
export function played(days: Record<string, DayLog>, day: string): boolean {
  return (days[day]?.seconds ?? 0) >= 60;
}

/**
 * Days played in the seven days ending today. Used in place of a run of days
 * in a row: one missed day does not undo a habit forming, so it should not
 * look as if it does.
 */
export function daysThisWeek(days: Record<string, DayLog>, today: string = dayKey()): boolean[] {
  const out: boolean[] = [];
  const base = new Date(today + 'T12:00:00');
  for (let i = 6; i >= 0; i--) out.push(played(days, dayKey(new Date(base.getTime() - i * 86400000))));
  return out;
}

/** Days since the guitar was last played, counting from today. 0 when played today. */
export function daysAway(days: Record<string, DayLog>, today: string = dayKey()): number | null {
  const list = Object.keys(days)
    .filter((d) => played(days, d) && d <= today)
    .sort();
  if (list.length === 0) return null;
  return daysBetween(list[list.length - 1], today);
}

export function totalMinutes(days: Record<string, DayLog>): number {
  return Math.round(Object.values(days).reduce((a, d) => a + d.seconds, 0) / 60);
}

export function daysPlayed(days: Record<string, DayLog>): number {
  return Object.keys(days).filter((d) => played(days, d)).length;
}
