/** Lookups over the course content, with scores parsed once and kept. */

import { defaultSections, type PieceInfo } from '../learn/coach';
import { parseScore, scoreRange, sliceScore, type MidiRange, type Score, type ScoreSource } from '../music/score';
import { PIECES } from './pieces';
import { BOOK, SHELVES, WORK_OPENERS } from './songbook';
import { LESSONS, STAGES } from './lessons';
import { ownPieces } from './own';
import type { Lesson, Music, MusicRef, Piece, Shelf, Stage } from './types';

/** Every piece: those the lessons bring, then the songbook. */
const EVERY: Piece[] = [...PIECES, ...BOOK];
const pieceById = new Map(EVERY.map((p) => [p.id, p]));
const lessonById = new Map(LESSONS.map((l) => [l.id, l]));
const scoreCache = new Map<string, Score>();
/** The keys the learner has, where they are fewer than a full piano's. */
let reach: MidiRange | null = null;

/** Say which keys there are to play on. Music that goes beyond them is read so that it fits. */
export function setReach(low: number, high: number): void {
  const next = low > 21 || high < 108 ? { low, high } : null;
  if (next?.low === reach?.low && next?.high === reach?.high) return;
  reach = next;
  scoreCache.clear();
}

/** Read music that was made up on the spot, for the keys there are. */
export function readMusic(src: ScoreSource): Score {
  return parseScore(src, reach);
}

/** Is this one of the pieces that come with the app? */
export function isBuiltIn(id: string): boolean {
  return pieceById.has(id);
}

/** A piece of the app's, or one the learner opened, or nothing where it has since been taken away. */
export function findPiece(id: string): Piece | undefined {
  return pieceById.get(id) ?? ownPieces().find((p) => p.id === id);
}

export function getPiece(id: string): Piece {
  const p = findPiece(id);
  if (!p) throw new Error(`Unknown piece: ${id}`);
  return p;
}

export function getLesson(id: string): Lesson {
  const l = lessonById.get(id);
  if (!l) throw new Error(`Unknown lesson: ${id}`);
  return l;
}

/** Every piece, of the course and of the songbook, then the learner's own. */
export function allPieces(): Piece[] {
  const own = ownPieces();
  return own.length > 0 ? [...EVERY, ...own] : EVERY;
}

/** Pieces the lessons bring, in the order of the course. */
export function coursePieces(): Piece[] {
  return PIECES;
}

/** Pieces of the songbook, which the learner chooses for themselves. */
export function bookPieces(): Piece[] {
  return BOOK;
}

/** The lessons a piece leans on: those it names, or for a piece of the course the lesson that brings it. */
export function leansOn(id: string): string[] {
  const p = findPiece(id);
  if (!p || p.shelf || p.needs) return p?.needs ?? [];
  const from = LESSONS.find((l) => l.pieces?.includes(id));
  return from ? [from.id] : [];
}

const FIRST_TUNES = new Set((STAGES[0]?.lessons ?? []).flatMap((id) => LESSONS.find((l) => l.id === id)?.pieces ?? []));

/** Is this one of the small tunes the first stage teaches with? They have done their work once later pieces are learned. */
export function isFirstTune(id: string): boolean {
  return FIRST_TUNES.has(id);
}

/** Is this a piece the learner chose for themselves, from the songbook or from a file, and not one a lesson brought? */
export function isBookPiece(id: string): boolean {
  return findPiece(id)?.shelf !== undefined;
}

/**
 * A song of the songbook as the learner sees it: a piece on its own, or a
 * longer work that is learned a part at a time and then played whole.
 */
export interface BookEntry {
  /** The work's id, or the piece's own. */
  id: string;
  title: string;
  composer?: string;
  shelf: Shelf;
  blurb: string;
  /** The pieces to learn, in order. A work ends with the whole of it. */
  parts: string[];
  /** Lessons it leans on. */
  needs: string[];
  stage: number;
}

let entries: BookEntry[] | null = null;

/** The songbook, shelf by shelf, each work gathered into one entry. */
export function bookEntries(): BookEntry[] {
  if (entries) return entries;
  const out: BookEntry[] = [];
  const order = (p: Piece) => (p.work?.part === 'whole' ? 99 : (p.work?.part ?? 0));
  for (const shelf of SHELVES) {
    for (const p of BOOK.filter((x) => x.shelf === shelf.id)) {
      if (!p.work) {
        out.push({ id: p.id, title: p.title, composer: p.composer, shelf: shelf.id, blurb: p.blurb ?? '', parts: [p.id], needs: p.needs ?? [], stage: p.stage });
        continue;
      }
      if (out.some((e) => e.id === p.work!.id)) continue;
      const mine = BOOK.filter((x) => x.work?.id === p.work!.id).sort((a, b) => order(a) - order(b));
      const opener = WORK_OPENERS[p.work.id]?.piece;
      const first = mine[0];
      out.push({
        id: p.work.id,
        title: p.work.title,
        composer: p.composer,
        shelf: shelf.id,
        // A work is described by its first part, or by the whole where the course teaches the first part.
        blurb: (opener ? mine[mine.length - 1].blurb : first.blurb) ?? '',
        parts: [...(opener ? [opener] : []), ...mine.map((x) => x.id)],
        needs: Array.from(new Set(mine.flatMap((x) => x.needs ?? []))),
        stage: Math.max(...mine.map((x) => x.stage)),
      });
    }
  }
  entries = out;
  return out;
}

function ownEntry(p: Piece): BookEntry {
  return { id: p.id, title: p.title, composer: p.composer, shelf: 'own', blurb: p.blurb ?? '', parts: [p.id], needs: p.needs ?? [], stage: p.stage };
}

/** The music the learner opened from files of their own, the newest first. */
export function ownEntries(): BookEntry[] {
  return ownPieces().map(ownEntry);
}

/** The songbook entry a piece belongs to, as itself or as a part. */
export function entryOf(id: string): BookEntry | undefined {
  const own = ownPieces().find((p) => p.id === id);
  if (own) return ownEntry(own);
  return bookEntries().find((e) => e.id === id || e.parts.includes(id));
}

/** What a part of a longer work is called beside the others: "Part 1", and for the last what it adds up to. */
export function partLabel(entry: BookEntry, id: string): string {
  const i = entry.parts.indexOf(id);
  if (entry.parts.length === 1) return '';
  return i === entry.parts.length - 1 ? (findPiece(id)?.work?.label ?? 'Together') : `Part ${i + 1}`;
}

/** The shelves of the songbook, in the order they stand. In December the music for the winter stands in front. */
export function bookShelves(now: Date = new Date()): Array<{ id: Shelf; title: string; note: string }> {
  if (now.getMonth() !== 11) return SHELVES;
  return [...SHELVES].sort((a, b) => Number(b.id === 'winter') - Number(a.id === 'winter'));
}

export function allLessons(): Lesson[] {
  return LESSONS;
}

export function allStages(): Stage[] {
  return STAGES;
}

/** The music of a piece, read from its notation, and as it is written unless there are fewer keys to play it on. */
export function readPiece(p: Piece, within?: MidiRange | null): Score {
  return parseScore(
    {
      key: p.key,
      time: p.time,
      tempo: p.tempo,
      pickup: p.pickup,
      rh: p.rh,
      lh: p.lh,
      rh2: p.rh2,
      lh2: p.lh2,
      clefs: p.clefs,
      changes: p.changes,
      chords: p.chords,
      players: p.players === false ? undefined : (p.players ?? p.chords),
      pedal: p.pedal,
    },
    within,
  );
}

export function pieceScore(id: string): Score {
  let s = scoreCache.get(id);
  if (!s) {
    s = readPiece(getPiece(id), reach);
    scoreCache.set(id, s);
  }
  return s;
}

/** Whether a piece goes beyond the learner's keyboard, and so is not quite as it was written. */
export function isFitted(id: string): boolean {
  if (!reach) return false;
  const { low, high } = scoreRange(readPiece(getPiece(id)));
  return low < reach.low || high > reach.high;
}

export function pieceInfo(id: string): PieceInfo {
  return infoOf(getPiece(id), pieceScore(id));
}

/** What the coach needs to know of a piece. */
export function infoOf(p: Piece, score: Score): PieceInfo {
  const sections: Array<[number, number]> = p.sections
    ? p.sections.map(([a, b]) => [a - 1, b - 1])
    : defaultSections(score.measureCount, score.pickup > 0);
  // A hand that only rests through a phrase has nothing to practise there on its own.
  const sectionHands = sections.map(([from, to]) => score.hands.filter((h) => score.notes.some((n) => n.hand === h && !n.tied && n.measure >= from && n.measure <= to)));
  const uneven = sectionHands.some((h) => h.length < score.hands.length);
  const tune = p.tune !== undefined ? p.tune : score.hands.length === 2 ? 'R' : score.hands[0];
  return {
    id: p.id,
    title: p.title,
    hands: score.hands,
    sections,
    measures: score.measureCount,
    tune,
    ...(score.notes.some((n) => n.hand === tune && n.voice === 2) ? { topLine: true } : {}),
    ...(uneven ? { sectionHands } : {}),
    ...(p.sound ? { sound: p.sound } : {}),
    // Opened music with chord symbols is a song with an accompaniment, and those are pedalled.
    ...(p.own || p.pedal || p.needs?.includes('pedal') ? { pedal: true } : {}),
  };
}

function isRef(m: Music): m is MusicRef {
  return (m as MusicRef).piece !== undefined;
}

/** Turn a lesson's music, inline or a reference to a piece, into a score. */
export function resolveMusic(m: Music): Score {
  if (isRef(m)) {
    const score = pieceScore(m.piece);
    if (m.from === undefined && m.to === undefined) return score;
    return sliceScore(score, (m.from ?? 1) - 1, (m.to ?? score.measureCount) - 1);
  }
  const key = JSON.stringify(m);
  let s = scoreCache.get(key);
  if (!s) {
    s = readMusic(m);
    scoreCache.set(key, s);
  }
  return s;
}

/** Lessons in course order. */
export function lessonOrder(): string[] {
  return STAGES.flatMap((s) => s.lessons);
}

/** The first lesson not yet finished, or null when the course is complete. */
export function nextLesson(done: (id: string) => boolean): Lesson | null {
  for (const id of lessonOrder()) if (!done(id)) return getLesson(id);
  return null;
}

/** A lesson opens once the one before it is done. */
export function lessonUnlocked(id: string, done: (id: string) => boolean): boolean {
  const order = lessonOrder();
  const i = order.indexOf(id);
  return i <= 0 || done(order[i - 1]);
}

/** The stage the learner is working in. */
export function currentStage(done: (id: string) => boolean): number {
  const next = nextLesson(done);
  return next ? next.stage : STAGES[STAGES.length - 1].id;
}
