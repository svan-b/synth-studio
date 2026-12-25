'use client';

import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import { isNative, saveCopy, savedCopy } from '../native/bridge';
import { Emitter, dayKey, daysBetween } from '../util/emitter';
import { newCard, review, type Outcome, type StoredCard } from './srs';
import type { PieceState } from './coach';
import { readBackup } from './backup';
import type { Take } from '../engine/flow';
import { MOST_OWN, setOwnPieces } from '../content/own';
import type { Piece } from '../content/types';

export type Experience = 'new' | 'some' | 'returning';
export type ThemeChoice = 'auto' | 'light' | 'dark';

export interface Profile {
  onboarded: boolean;
  experience: Experience;
  /** Target length of a daily session in minutes. */
  minutes: number;
  startedOn: string;
  /**
   * The song the learner chose from the songbook, as the id of a piece or of a longer work.
   * 'none' once they have been asked and would rather not choose one now.
   */
  song?: string;
}

export interface Settings {
  theme: ThemeChoice;
  /** Play demonstrations on the connected piano instead of the iPad. Read only once the learner has chosen. */
  demoOnPiano: boolean;
  /** The learner has said where demonstrations should sound. Until then they go to the piano when it can play them. */
  demoChosen?: boolean;
  /** How firmly the learner tends to play, 0 to 1, so that the app can play as loudly on their piano. */
  touchLevel?: number;
  /** The keyboard has no sound of its own, so the iPad sounds its keys. */
  keysOnIpad?: boolean;
  remoteKeys: boolean;
  remotePedals: boolean;
  /** The two end keys of a piano with fewer than 88, as the learner pressed them. */
  highKey?: number;
  lowKey?: number;
  metronome: boolean;
  pianoVolume: number;
  clickVolume: number;
  /** Strings and bass play with the learner, in music that has a part for them. */
  players: boolean;
  playersVolume: number;
  /** Extra input delay found by calibration, in milliseconds. */
  latencyMs: number;
  /** Show letter names under the notes while reading is new. */
  noteNames: boolean;
  /** Reconnect to MIDI on launch without asking again. Set once a piano has been connected by hand. */
  autoMidi: boolean;
  /** The learner's piano is heard through the microphone, so the app listens as soon as it opens. */
  byEar?: boolean;
  /** The app plays along while it listens, and takes its own sound out of what it hears. */
  alongByEar: boolean;
  /** How far an acoustic piano is from concert pitch, in cents, as it was last heard. */
  pianoTuning?: number;
  /** How many keys the piano has that is heard, where it is a keyboard with fewer than 88. */
  heardKeys?: number;
}

export interface LessonProgress {
  done: boolean;
  doneOn?: string;
  /** Marked as known without being taken. */
  skipped?: boolean;
  /** Step to resume at: the furthest one reached. */
  step: number;
}

export interface DayLog {
  seconds: number;
  notes: number;
  activities: number;
}

/** The learner's own playing of a piece, kept to be heard again. */
export interface Recording {
  /** The day it was played. */
  on: string;
  take: Take;
}

/** The first time a piece was played through as learned, and the most recent time since. */
export interface PieceRecordings {
  first: Recording;
  latest?: Recording;
}

export interface DrillState {
  level: number;
  /** Recent results, newest last: 1 right, 0 wrong. */
  recent: number[];
  best?: number;
  /** The day it was last practised. */
  lastOn?: string;
}

/** A part of a session, as the planner lays it out. Kept as plain data. */
/**
 * The version of the course that progress is kept against. It goes up when
 * lessons are split or moved, so that progress from before can be carried over.
 */
export const COURSE = 2;

/**
 * Bring lesson progress from an earlier course up to this one. The lesson on
 * arpeggios became two, one hand and then both. Whoever finished it as it was
 * has had both.
 */
export function carryOver(lessons: Record<string, LessonProgress>): Record<string, LessonProgress> {
  const out = { ...lessons };
  if (out['arpeggios']?.done && !out['arpeggios-two-hands']) out['arpeggios-two-hands'] = { ...out['arpeggios'] };
  return out;
}

export interface SessionPart {
  kind: 'lesson' | 'piece' | 'drill' | 'choose';
  id: string;
  minutes: number;
  title: string;
  detail: string;
}

export interface SavedSession {
  /** The day it was begun. A session from an earlier day is not picked up. */
  on: string;
  blocks: SessionPart[];
  /** The part that comes next. */
  index: number;
  /** Parts that were passed over, by their place in the list. They are behind, and they are not done. */
  skipped?: number[];
  /** How the session's lessons and pieces stood when it began, so its closing account covers all of it. */
  base?: SessionBase;
}

export interface SessionBase {
  lessons: Record<string, boolean>;
  pieces: Record<string, PieceState | null>;
}

interface State {
  profile: Profile;
  settings: Settings;
  lessons: Record<string, LessonProgress>;
  pieces: Record<string, PieceState>;
  cards: Record<string, StoredCard>;
  days: Record<string, DayLog>;
  drills: Record<string, DrillState>;
  recordings: Record<string, PieceRecordings>;
  /** Music the learner opened from files of their own, the newest first. */
  own: Piece[];
  /** Day the daily session was last finished. */
  sessionDoneOn: string | null;
  /**
   * The day's session while it is under way: its parts and which comes next.
   * Kept so that a session left part way, or cut off by the app closing, is
   * picked up where it stopped.
   */
  session: SavedSession | null;

  setProfile: (patch: Partial<Profile>) => void;
  setSettings: (patch: Partial<Settings>) => void;
  setLessonStep: (id: string, step: number) => void;
  completeLesson: (id: string) => void;
  /** Mark a lesson as known without taking it. */
  skipLesson: (id: string) => void;
  /** Take back a mark of "known", so the lesson is to be taken after all. */
  unskipLesson: (id: string) => void;
  keepSession: (session: SavedSession | null) => void;
  setPiece: (id: string, state: PieceState) => void;
  /** Keep a take of a learned piece. The first is kept for good, later ones replace each other. */
  keepRecording: (id: string, take: Take) => void;
  /** Keep a piece the learner opened. False, with nothing changed, when there is no room for another. */
  addOwn: (piece: Piece) => boolean;
  renameOwn: (id: string, title: string) => void;
  /** Take a piece of the learner's own away, with all that was kept about it. */
  removeOwn: (id: string) => void;
  addCards: (ids: string[]) => void;
  /** Take review cards out again, where they have never been reviewed. */
  dropCards: (ids: string[]) => void;
  reviewCard: (id: string, outcome: Outcome) => void;
  logPractice: (seconds: number, notes: number, activities?: number) => void;
  recordDrill: (id: string, correct: boolean, level?: number) => void;
  setDrillLevel: (id: string, level: number) => void;
  finishSession: () => void;
  /** Replace all progress with a backup's. False, with nothing changed, when the text is not a backup of this app. */
  importData: (json: string) => boolean;
  /** Put back what the last restore replaced, during the same visit. */
  undoImport: () => boolean;
  resetAll: () => void;
}

const defaultProfile: Profile = { onboarded: false, experience: 'new', minutes: 20, startedOn: dayKey() };

const defaultSettings: Settings = {
  theme: 'auto',
  demoOnPiano: false,
  remoteKeys: true,
  remotePedals: true,
  metronome: true,
  pianoVolume: 0.9,
  clickVolume: 0.6,
  players: true,
  playersVolume: 0.6,
  latencyMs: 0,
  noteNames: false,
  autoMidi: false,
  alongByEar: true,
};

/**
 * Where progress is kept. In a browser that is the browser's own storage.
 * Inside the iPad app it is also written to a file the app owns, so progress
 * survives the web view's storage being cleared. Each copy carries the time
 * it was written, and the newer one is read back.
 */
/** Says when progress could not be written down in this browser. */
export const saveTrouble = new Emitter<boolean>();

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
    if (saved && (local === null || saved.at >= localAt)) return saved.value;
    return local;
  },
  setItem: (name, value) => {
    const at = Date.now();
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(name, value);
        localStorage.setItem(`${name}:at`, String(at));
      }
    } catch {
      // Storage full or switched off. Inside the iPad app its own file still has it. In a browser nothing does, and the learner is told once.
      if (!isNative()) saveTrouble.emit(true);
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

/** What the last restore replaced, kept until the page closes. */
let beforeImport: Partial<State> | null = null;

export const usePiano = create<State>()(
  persist(
    (set, get) => ({
      profile: defaultProfile,
      settings: defaultSettings,
      lessons: {},
      pieces: {},
      cards: {},
      days: {},
      drills: {},
      recordings: {},
      own: [],
      sessionDoneOn: null,
      session: null,

      setProfile: (patch) => set((s) => ({ profile: { ...s.profile, ...patch } })),
      setSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),
      setLessonStep: (id, step) =>
        set((s) => {
          const had = s.lessons[id];
          // A lesson already taken can be looked through again without changing that.
          if (had?.done && !had.skipped) return {};
          // One marked as known stays marked, and keeps its place, so taking it after all picks up where it was left.
          if (had?.skipped) return had.step >= step ? {} : { lessons: { ...s.lessons, [id]: { ...had, step } } };
          // The place kept is the furthest step reached, so turning back to look at something does not lose it.
          return { lessons: { ...s.lessons, [id]: { done: false, step: Math.max(had?.step ?? 0, step) } } };
        }),
      completeLesson: (id) =>
        set((s) => ({ lessons: { ...s.lessons, [id]: { done: true, doneOn: s.lessons[id]?.doneOn ?? dayKey(), step: 0 } } })),
      skipLesson: (id) =>
        set((s) => {
          const had = s.lessons[id];
          if (had?.done) return {};
          // The place in a lesson left part way is kept with the mark, so taking the mark back does not lose it.
          return { lessons: { ...s.lessons, [id]: { done: true, skipped: true, doneOn: dayKey(), step: had?.step ?? 0 } } };
        }),
      setPiece: (id, state) => set((s) => ({ pieces: { ...s.pieces, [id]: state } })),
      keepRecording: (id, take) =>
        set((s) => {
          const made: Recording = { on: dayKey(), take };
          const had = s.recordings[id];
          return { recordings: { ...s.recordings, [id]: had ? { first: had.first, latest: made } : { first: made } } };
        }),
      addOwn: (piece) => {
        if (get().own.length >= MOST_OWN) return false;
        set((s) => ({ own: [piece, ...s.own.filter((p) => p.id !== piece.id)] }));
        return true;
      },
      renameOwn: (id, title) =>
        set((s) => {
          const name = title.trim();
          return name ? { own: s.own.map((p) => (p.id === id ? { ...p, title: name } : p)) } : {};
        }),
      removeOwn: (id) =>
        set((s) => {
          const { [id]: _piece, ...pieces } = s.pieces;
          const { [id]: _recording, ...recordings } = s.recordings;
          const { [`piece:${id}`]: _card, ...cards } = s.cards;
          const { song, ...profile } = s.profile;
          return {
            own: s.own.filter((p) => p.id !== id),
            pieces,
            recordings,
            cards,
            profile: song === id ? profile : s.profile,
            // A session under way that has the piece in it is laid out again.
            session: s.session?.blocks.some((b) => b.kind === 'piece' && b.id === id) ? null : s.session,
          };
        }),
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
      dropCards: (ids) =>
        set((s) => {
          const cards = { ...s.cards };
          let changed = false;
          for (const id of ids) {
            if (cards[id] && cards[id].reps === 0) {
              delete cards[id];
              changed = true;
            }
          }
          return changed ? { cards } : {};
        }),
      reviewCard: (id, outcome) => set((s) => ({ cards: { ...s.cards, [id]: review(s.cards[id], outcome) } })),
      logPractice: (seconds, notes, activities = 0) =>
        set((s) => {
          const day = dayKey();
          const prev = s.days[day] ?? { seconds: 0, notes: 0, activities: 0 };
          return {
            days: {
              ...s.days,
              [day]: { seconds: prev.seconds + Math.max(0, seconds), notes: prev.notes + notes, activities: prev.activities + activities },
            },
          };
        }),
      recordDrill: (id, correct, level) =>
        set((s) => {
          const prev = s.drills[id] ?? { level: 1, recent: [] };
          const recent = [...prev.recent, correct ? 1 : 0].slice(-20);
          return { drills: { ...s.drills, [id]: { ...prev, level: level ?? prev.level, recent, lastOn: dayKey() } } };
        }),
      setDrillLevel: (id, level) =>
        set((s) => ({ drills: { ...s.drills, [id]: { ...(s.drills[id] ?? { recent: [] }), level, recent: [] } } })),
      finishSession: () => set({ sessionDoneOn: dayKey(), session: null }),
      keepSession: (session) => set({ session }),
      unskipLesson: (id) =>
        set((s) => {
          const had = s.lessons[id];
          if (!had?.skipped) return {};
          const lessons = { ...s.lessons };
          if (had.step > 0) lessons[id] = { done: false, step: had.step };
          else delete lessons[id];
          return { lessons };
        }),
      importData: (json) => {
        const backup = readBackup(json, COURSE);
        if (!backup) return false;
        const s = get();
        // What is replaced is kept for the rest of this visit, so a restore can be taken back.
        beforeImport = {
          profile: s.profile,
          settings: s.settings,
          lessons: s.lessons,
          pieces: s.pieces,
          cards: s.cards,
          days: s.days,
          drills: s.drills,
          recordings: s.recordings,
          own: s.own,
          sessionDoneOn: s.sessionDoneOn,
          session: s.session,
        };
        // A copy made before the course changed is brought up to the course as it is now.
        const lessons = backup.course < COURSE ? carryOver(backup.lessons) : backup.lessons;
        set({
          profile: { ...defaultProfile, ...backup.profile },
          // Settings that belong to this iPad and this piano stay as they are: the timing check, how firmly the learner plays here,
          // how the piano is heard, tuned and sounded, and its two end keys once they were found.
          settings: {
            ...defaultSettings,
            ...backup.settings,
            latencyMs: s.settings.latencyMs,
            touchLevel: s.settings.touchLevel,
            autoMidi: s.settings.autoMidi,
            byEar: s.settings.byEar,
            alongByEar: s.settings.alongByEar,
            pianoTuning: s.settings.pianoTuning,
            heardKeys: s.settings.heardKeys,
            keysOnIpad: s.settings.keysOnIpad,
            ...(s.settings.highKey || s.settings.lowKey ? { highKey: s.settings.highKey, lowKey: s.settings.lowKey } : {}),
          },
          lessons,
          pieces: backup.pieces,
          cards: backup.cards,
          days: backup.days,
          drills: backup.drills,
          recordings: backup.recordings,
          own: backup.own,
          sessionDoneOn: backup.sessionDoneOn,
          session: null,
        });
        return true;
      },
      undoImport: () => {
        if (!beforeImport) return false;
        set(beforeImport);
        beforeImport = null;
        return true;
      },
      resetAll: () =>
        set({
          // What the learner told the app about themselves is kept, with their settings.
          profile: { ...get().profile, startedOn: dayKey() },
          settings: get().settings,
          lessons: {},
          pieces: {},
          cards: {},
          days: {},
          drills: {},
          recordings: {},
          sessionDoneOn: null,
          session: null,
        }),
    }),
    {
      name: 'middle-c-v1',
      version: COURSE,
      // Without this, progress kept by an earlier version would be thrown away.
      migrate: (kept, version) => {
        const state = (kept ?? {}) as Partial<State>;
        if (version < COURSE && state.lessons) state.lessons = carryOver(state.lessons);
        // A session saved against the old list of lessons is not picked up.
        if (version < COURSE) state.session = null;
        return state as State;
      },
      // Settings added since the progress was last written start at their defaults, and are not left without a value.
      merge: (kept, now) => {
        const saved = (kept ?? {}) as Partial<State>;
        return { ...now, ...saved, settings: { ...now.settings, ...(saved.settings ?? {}) } };
      },
      storage: createJSONStorage(() => progressStorage),
      partialize: (s) => ({
        profile: s.profile,
        settings: s.settings,
        lessons: s.lessons,
        pieces: s.pieces,
        cards: s.cards,
        days: s.days,
        drills: s.drills,
        recordings: s.recordings,
        own: s.own,
        sessionDoneOn: s.sessionDoneOn,
        session: s.session,
      }),
    },
  ),
);

// The catalog looks a piece up without knowing about the store, so it is told of the learner's own now and
// whenever they change. This listens before any screen does, so no screen looks for a piece the catalog has not heard of.
setOwnPieces(usePiano.getState().own);
usePiano.subscribe((s) => setOwnPieces(s.own));

/** Everything worth backing up, as text. */
export function exportData(): string {
  const s = usePiano.getState();
  return JSON.stringify(
    {
      app: 'middle-c',
      course: COURSE,
      exportedAt: new Date().toISOString(),
      profile: s.profile,
      settings: s.settings,
      lessons: s.lessons,
      pieces: s.pieces,
      cards: s.cards,
      days: s.days,
      drills: s.drills,
      recordings: s.recordings,
      own: s.own,
      sessionDoneOn: s.sessionDoneOn,
    },
    null,
    2,
  );
}

/** Days in a row with practice, counting today or yesterday as the latest. */
export function streak(days: Record<string, DayLog>, today: string = dayKey()): number {
  const practised = (d: string) => (days[d]?.seconds ?? 0) >= 60;
  let cursor = new Date(today + 'T12:00:00');
  if (!practised(today)) cursor = new Date(cursor.getTime() - 86400000);
  let count = 0;
  for (;;) {
    const key = dayKey(cursor);
    if (!practised(key)) break;
    count++;
    cursor = new Date(cursor.getTime() - 86400000);
  }
  return count;
}

/**
 * How many of the last seven days had practice in them, today included. Unlike a run of days in a row
 * it cannot be broken: a day missed takes one off it and the next day puts one back.
 */
export function daysThisWeek(days: Record<string, DayLog>, today: string = dayKey()): number {
  let count = 0;
  let cursor = new Date(today + 'T12:00:00');
  for (let i = 0; i < 7; i++) {
    if ((days[dayKey(cursor)]?.seconds ?? 0) >= 60) count++;
    cursor = new Date(cursor.getTime() - 86400000);
  }
  return count;
}

export function totalMinutes(days: Record<string, DayLog>): number {
  return Math.round(Object.values(days).reduce((a, d) => a + d.seconds, 0) / 60);
}

export function daysSince(day: string | undefined, today: string = dayKey()): number {
  return day ? daysBetween(day, today) : Infinity;
}

// The same progress open in two browser tabs: when one writes, the other reads it in, so that neither
// overwrites what the other has done with what it had before.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === 'middle-c-v1') void usePiano.persist.rehydrate();
  });
}
