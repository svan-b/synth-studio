/**
 * Reading a backup before it replaces anything. A backup can come from this
 * app's Save a backup, from the dated copies the iPad app keeps, or from the
 * browser's own store. Whatever it is, nothing in it is trusted: each record
 * is checked, records that do not make sense are left out, and a file that
 * is not a backup of this app at all is turned away, so that a wrong file
 * can never wipe out progress or leave a screen that will not open.
 */

import { entryOf, infoOf, isBuiltIn, lessonOrder, pieceInfo, readPiece } from '../content/catalog';
import { MOST_OWN, isOwn } from '../content/own';
import type { Piece } from '../content/types';
import type { Clef, ScoreChange } from '../music/score';
import { keyIsKnown, type Hand, type TimeSig } from '../music/theory';
import { newPieceState, type PieceInfo, type PieceState, type SectionState } from './coach';
import { AIMS } from './music';
import { PART_IDS, type PartId } from './parts';
import type { StoredCard } from './srs';
import type { DayLog, DrillState, LessonProgress, PieceRecordings, Profile, Recording, Settings } from './store';

type Obj = Record<string, unknown>;

const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isDay = (x: unknown): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x);
const count = (x: unknown, fallback = 0) => (isNum(x) && x >= 0 ? Math.floor(x) : fallback);

export interface Backup {
  /** The version of the course the backup was made under. */
  course: number;
  profile: Partial<Profile>;
  settings: Partial<Settings>;
  lessons: Record<string, LessonProgress>;
  pieces: Record<string, PieceState>;
  cards: Record<string, StoredCard>;
  days: Record<string, DayLog>;
  drills: Record<string, DrillState>;
  recordings: Record<string, PieceRecordings>;
  /** Music the learner opened from files of their own. */
  own: Piece[];
  sessionDoneOn: string | null;
}

/**
 * The backup in some text, cleaned, or null when the text is not a backup of
 * this app. `current` is the course version of this build: a dated copy that
 * does not say its course was made by a build that did not record it, and
 * every such build is past course 1 only where it says so.
 */
export function readBackup(text: string, current: number): Backup | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObj(parsed)) return null;
  // The browser's own store wraps the state as { state, version }.
  const wrapped = isObj(parsed.state) && isObj((parsed.state as Obj).profile);
  const data = (wrapped ? parsed.state : parsed) as Obj;
  if (!isObj(data.profile)) return null;
  const profile = data.profile;
  // Something with a profile, but not this app's: a profile here always says how long a session is.
  if (!isNum(profile.minutes) && typeof profile.onboarded !== 'boolean') return null;
  // And it has at least some of what a backup of this app holds.
  const parts = ['lessons', 'pieces', 'cards', 'days', 'drills', 'settings'].filter((k) => isObj(data[k]));
  if (parsed.app !== 'middle-c' && parts.length < 2) return null;

  const course = isNum(parsed.course)
    ? parsed.course
    : isNum(data.course)
      ? (data.course as number)
      : wrapped && isNum(parsed.version)
        ? parsed.version
        : // A backup saved from the app before it recorded the course was made under the first one.
          parsed.app === 'middle-c'
          ? 1
          : // A dated copy from an iPad build that did not record the course. Under the first course the lesson
            // on arpeggios was reached without the lesson on sharps and flats, which did not exist yet.
            isObj(data.lessons) && isObj(data.lessons.arpeggios) && data.lessons.arpeggios.done === true && !data.lessons.accidentals
            ? 1
            : current;

  const { own, infos } = cleanOwn(data.own);
  // Pieces that this backup may speak of: the app's own, and those the learner opened that came along in it.
  const infoFor = (id: string) => infos.get(id) ?? (isBuiltIn(id) ? pieceInfo(id) : null);

  return {
    course,
    profile: cleanProfile(profile, infos),
    settings: cleanSettings(data.settings),
    lessons: cleanLessons(data.lessons),
    pieces: cleanPieces(data.pieces, infoFor),
    cards: cleanCards(data.cards),
    days: cleanDays(data.days),
    drills: cleanDrills(data.drills),
    recordings: cleanRecordings(data.recordings, infoFor),
    own,
    sessionDoneOn: isDay(data.sessionDoneOn) ? data.sessionDoneOn : null,
  };
}

/** What a backup holds, in a few words, so the learner can see it is the right one before it replaces anything. */
export function describeBackup(b: Backup): string {
  const taken = Object.values(b.lessons).filter((l) => l.done && !l.skipped).length;
  const learned = Object.values(b.pieces).filter((p) => p.learned).length;
  const days = Object.keys(b.days)
    .filter((d) => b.days[d].seconds >= 60)
    .sort();
  const last = days[days.length - 1];
  const lessons = taken === 0 ? 'no lessons' : taken === 1 ? 'one lesson' : `${taken} lessons`;
  const pieces = learned === 0 ? 'no pieces learned' : learned === 1 ? 'one piece learned' : `${learned} pieces learned`;
  const practised = days.length === 0 ? 'no days of practice' : days.length === 1 ? 'one day of practice' : `${days.length} days of practice`;
  const own = b.own.length === 0 ? '' : b.own.length === 1 ? ', one piece of your own music' : `, ${b.own.length} pieces of your own music`;
  return `${lessons} taken, ${pieces}${own}, ${practised}${last ? `, the last on ${last}` : ''}`;
}

/** The settings, without end keys that no piano could have: they would leave the two buttons out of reach. */
function cleanSettings(x: unknown): Partial<Settings> {
  if (!isObj(x)) return {};
  const { highKey, lowKey, ...rest } = x;
  const ends = isNum(highKey) && isNum(lowKey) && lowKey >= 21 && highKey <= 108 && highKey - lowKey >= 12;
  return { ...(rest as Partial<Settings>), ...(ends ? { highKey, lowKey } : {}) };
}

const isText = (x: unknown, most: number): x is string => typeof x === 'string' && x.length <= most;
const isTime = (x: unknown): x is TimeSig => Array.isArray(x) && x.length === 2 && x.every((n) => isNum(n) && n >= 1 && n <= 64);
const isClef = (x: unknown): x is Clef => x === 'treble' || x === 'bass';

function cleanClefs(x: unknown): Partial<Record<Hand, Clef>> | undefined {
  if (!isObj(x)) return undefined;
  const out: Partial<Record<Hand, Clef>> = {};
  if (isClef(x.R)) out.R = x.R;
  if (isClef(x.L)) out.L = x.L;
  return out.R || out.L ? out : undefined;
}

/**
 * Music the learner opened. Each piece is read right through, as it will be
 * when it is opened, and one that cannot be read is left out.
 */
function cleanOwn(x: unknown): { own: Piece[]; infos: Map<string, PieceInfo> } {
  const own: Piece[] = [];
  const infos = new Map<string, PieceInfo>();
  const known = new Set(lessonOrder());
  for (const v of Array.isArray(x) ? x : []) {
    if (own.length >= MOST_OWN) break;
    if (!isObj(v) || typeof v.id !== 'string' || !/^own-[a-z0-9]{1,40}$/.test(v.id) || infos.has(v.id)) continue;
    if (!isText(v.title, 200) || !v.title.trim() || typeof v.key !== 'string' || !keyIsKnown(v.key) || !isTime(v.time) || !isNum(v.tempo)) continue;
    const piece: Piece = {
      id: v.id,
      title: v.title,
      stage: isNum(v.stage) ? Math.max(1, Math.min(6, Math.round(v.stage))) : 6,
      key: v.key,
      time: v.time,
      tempo: Math.max(10, Math.min(400, v.tempo)),
      shelf: 'own',
      needs: Array.isArray(v.needs) ? v.needs.filter((n): n is string => typeof n === 'string' && known.has(n)) : [],
      own: {
        on: isObj(v.own) && isDay(v.own.on) ? v.own.on : '2026-01-01',
        said: isObj(v.own) && Array.isArray(v.own.said) ? v.own.said.filter((s): s is string => isText(s, 400)).slice(0, 20) : [],
      },
    };
    if (isText(v.composer, 200) && v.composer.trim()) piece.composer = v.composer;
    if (isNum(v.pickup) && v.pickup > 0) piece.pickup = v.pickup;
    for (const k of ['rh', 'lh', 'rh2', 'lh2', 'chords'] as const) {
      const text = v[k];
      if (isText(text, 400_000)) piece[k] = text;
    }
    const clefs = cleanClefs(v.clefs);
    if (clefs) piece.clefs = clefs;
    if (Array.isArray(v.changes)) {
      const changes: ScoreChange[] = [];
      for (const c of v.changes.slice(0, 1000)) {
        if (!isObj(c) || !isNum(c.at) || c.at < 0) continue;
        const change: ScoreChange = { at: Math.floor(c.at) };
        if (typeof c.key === 'string' && keyIsKnown(c.key)) change.key = c.key;
        if (isTime(c.time)) change.time = c.time;
        if (isNum(c.beats) && c.beats > 0) change.beats = c.beats;
        const moved = cleanClefs(c.clefs);
        if (moved) change.clefs = moved;
        changes.push(change);
      }
      if (changes.length > 0) piece.changes = changes;
    }
    try {
      const score = readPiece(piece);
      if (score.hands.length === 0) continue;
      if (Array.isArray(v.sections)) {
        const sections = v.sections.filter(
          (s): s is [number, number] => Array.isArray(s) && s.length === 2 && s.every(isNum) && s[0] >= 1 && s[0] <= s[1] && s[1] <= score.measureCount,
        );
        if (sections.length > 0 && sections.length === v.sections.length) piece.sections = sections;
      }
      infos.set(piece.id, infoOf(piece, score));
      own.push(piece);
    } catch {
      // Its notes do not add up, so there is nothing to play.
    }
  }
  return { own, infos };
}

function cleanProfile(p: Obj, own: Map<string, PieceInfo>): Partial<Profile> {
  const out: Partial<Profile> = {};
  if (typeof p.onboarded === 'boolean') out.onboarded = p.onboarded;
  if (p.experience === 'new' || p.experience === 'some' || p.experience === 'returning') out.experience = p.experience;
  if (isNum(p.minutes) && p.minutes >= 5 && p.minutes <= 120) out.minutes = Math.round(p.minutes);
  if (isDay(p.startedOn)) out.startedOn = p.startedOn;
  if (typeof p.song === 'string' && (p.song === 'none' || own.has(p.song) || (!isOwn(p.song) && entryOf(p.song)))) out.song = p.song;
  return out;
}

function cleanLessons(x: unknown): Record<string, LessonProgress> {
  const out: Record<string, LessonProgress> = {};
  if (!isObj(x)) return out;
  // Lessons of this course, and the one an earlier course had under a name still in use.
  const known = new Set(lessonOrder());
  for (const [id, v] of Object.entries(x)) {
    if (!known.has(id) || !isObj(v) || typeof v.done !== 'boolean') continue;
    const l: LessonProgress = { done: v.done, step: count(v.step) };
    if (isDay(v.doneOn)) l.doneOn = v.doneOn;
    if (v.skipped === true) l.skipped = true;
    out[id] = l;
  }
  return out;
}

function cleanSection(v: unknown): SectionState | null {
  if (!isObj(v) || !isNum(v.rung)) return null;
  const s: SectionState = { rung: count(v.rung), streak: count(v.streak), fails: count(v.fails) };
  if (isNum(v.tries)) s.tries = count(v.tries);
  if (v.knows === 'R' || v.knows === 'L') s.knows = v.knows;
  return s;
}

function cleanPieces(x: unknown, infoFor: (id: string) => PieceInfo | null): Record<string, PieceState> {
  const out: Record<string, PieceState> = {};
  if (!isObj(x)) return out;
  for (const [id, v] of Object.entries(x)) {
    if (!isObj(v)) continue;
    const info = infoFor(id);
    if (!info) continue;
    const startedOn = isDay(v.startedOn) ? v.startedOn : isDay(v.lastOn) ? v.lastOn : null;
    if (!startedOn) continue;
    const fresh = newPieceState(info, startedOn);
    const sections = Array.isArray(v.sections) ? v.sections.map(cleanSection) : [];
    // Phrases kept against a different division of the piece cannot be matched up, so they start again.
    const fits = sections.length === fresh.sections.length && sections.every((s) => s !== null);
    const learned = v.learned === true;
    const piece: PieceState = {
      ...fresh,
      lastOn: isDay(v.lastOn) ? v.lastOn : startedOn,
      sections: fits ? (sections as SectionState[]) : fresh.sections,
      joined: fits ? Math.min(count(v.joined), fresh.sections.length - 1) : 0,
      wholeRung: Math.min(count(v.wholeRung), 3),
      wholeStreak: count(v.wholeStreak),
      wholeFails: count(v.wholeFails),
      learned,
      tasksToday: count(v.tasksToday),
      bestAccuracy: isNum(v.bestAccuracy) ? Math.max(0, Math.min(1, v.bestAccuracy)) : 0,
      trial: v.trial === 'pending' || v.trial === 'done' ? v.trial : learned || !fits ? 'done' : undefined,
    };
    if (isDay(v.learnedOn)) piece.learnedOn = v.learnedOn;
    if (isNum(v.joinFails)) piece.joinFails = count(v.joinFails);
    if (learned && isObj(v.music)) {
      const music: NonNullable<PieceState['music']> = {};
      for (const aim of AIMS) {
        const on = v.music[aim];
        if (isDay(on)) music[aim] = on;
      }
      if (Object.keys(music).length > 0) piece.music = music;
    }
    if (isObj(v.part) && (PART_IDS as string[]).includes(String(v.part.id)) && isNum(v.part.pct)) {
      piece.part = { id: v.part.id as PartId, pct: Math.max(0, Math.min(100, Math.round(v.part.pct))) };
    }
    const f = v.focus;
    if (isObj(f) && isNum(f.from) && isNum(f.to) && isNum(f.left) && Array.isArray(f.hands)) {
      const hands = f.hands.filter((h): h is 'R' | 'L' => h === 'R' || h === 'L');
      const from = count(f.from);
      const to = Math.min(count(f.to), info.measures - 1);
      if (hands.length > 0 && from <= to) piece.focus = { from, to, left: Math.max(1, count(f.left)), hands };
    }
    out[id] = piece;
  }
  return out;
}

function cleanCards(x: unknown): Record<string, StoredCard> {
  const out: Record<string, StoredCard> = {};
  if (!isObj(x)) return out;
  for (const [id, v] of Object.entries(x)) {
    if (!isObj(v) || typeof v.due !== 'string' || Number.isNaN(new Date(v.due).getTime())) continue;
    if (!isNum(v.stability) || !isNum(v.difficulty) || !isNum(v.state)) continue;
    out[id] = {
      due: v.due,
      stability: v.stability,
      difficulty: v.difficulty,
      scheduled_days: count(v.scheduled_days),
      reps: count(v.reps),
      lapses: count(v.lapses),
      learning_steps: count(v.learning_steps),
      state: v.state,
      ...(typeof v.last_review === 'string' ? { last_review: v.last_review } : {}),
    };
  }
  return out;
}

function cleanDays(x: unknown): Record<string, DayLog> {
  const out: Record<string, DayLog> = {};
  if (!isObj(x)) return out;
  for (const [day, v] of Object.entries(x)) {
    if (!isDay(day) || !isObj(v) || !isNum(v.seconds)) continue;
    // A day has no more than a day in it.
    out[day] = { seconds: Math.min(86_400, Math.max(0, v.seconds)), notes: count(v.notes), activities: count(v.activities) };
  }
  return out;
}

function cleanDrills(x: unknown): Record<string, DrillState> {
  const out: Record<string, DrillState> = {};
  if (!isObj(x)) return out;
  for (const [id, v] of Object.entries(x)) {
    if (!isObj(v) || !isNum(v.level)) continue;
    const recent = Array.isArray(v.recent) ? v.recent.filter((r): r is number => r === 0 || r === 1).slice(-20) : [];
    const d: DrillState = { level: Math.max(1, Math.min(12, Math.round(v.level))), recent };
    if (isNum(v.best)) d.best = v.best;
    if (isDay(v.lastOn)) d.lastOn = v.lastOn;
    out[id] = d;
  }
  return out;
}

function cleanRecording(v: unknown): Recording | null {
  if (!isObj(v) || !isDay(v.on) || !isObj(v.take)) return null;
  const t = v.take;
  const areNotes = (x: unknown): x is Array<[number, number, number, number]> => Array.isArray(x) && x.every((n) => Array.isArray(n) && n.length === 4 && n.every(isNum));
  if (!areNotes(t.notes)) return null;
  const pedal = Array.isArray(t.pedal) ? t.pedal.filter((p): p is [number, number] => Array.isArray(p) && p.length === 2 && p.every(isNum)) : [];
  const notes = t.notes;
  // The notes the app played with them, where it took a part.
  const others = areNotes(t.with) && t.with.length > 0 ? { with: t.with.slice(0, 4000) } : {};
  const seconds = isNum(t.seconds) ? t.seconds : notes.reduce((a, n) => Math.max(a, n[1] + n[2]), 0);
  return { on: v.on, take: { bpm: isNum(t.bpm) ? t.bpm : 0, lead: isNum(t.lead) ? t.lead : 0, notes, pedal, seconds, ...others } };
}

function cleanRecordings(x: unknown, infoFor: (id: string) => PieceInfo | null): Record<string, PieceRecordings> {
  const out: Record<string, PieceRecordings> = {};
  if (!isObj(x)) return out;
  for (const [id, v] of Object.entries(x)) {
    if (!isObj(v) || !infoFor(id)) continue;
    const first = cleanRecording(v.first);
    if (!first) continue;
    const latest = cleanRecording(v.latest);
    out[id] = latest ? { first, latest } : { first };
  }
  return out;
}
