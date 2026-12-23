/** Lookups over the course content, with scores parsed once and kept. */

import { defaultSections, type PieceInfo } from '../learn/coach';
import { parseScore, sliceScore, type Score } from '../music/score';
import { PIECES } from './pieces';
import { BOOK, SHELVES, WORK_OPENERS } from './songbook';
import { LESSONS, STAGES } from './lessons';
import type { Lesson, Music, MusicRef, Piece, Shelf, Stage } from './types';

/** Every piece: those the lessons bring, then the songbook. */
const EVERY: Piece[] = [...PIECES, ...BOOK];
const pieceById = new Map(EVERY.map((p) => [p.id, p]));
const lessonById = new Map(LESSONS.map((l) => [l.id, l]));
const scoreCache = new Map<string, Score>();

export function getPiece(id: string): Piece {
  const p = pieceById.get(id);
  if (!p) throw new Error(`Unknown piece: ${id}`);
  return p;
}

export function getLesson(id: string): Lesson {
  const l = lessonById.get(id);
  if (!l) throw new Error(`Unknown lesson: ${id}`);
  return l;
}

/** Every piece, of the course and of the songbook. */
export function allPieces(): Piece[] {
  return EVERY;
}

/** Pieces the lessons bring, in the order of the course. */
export function coursePieces(): Piece[] {
  return PIECES;
}

/** Pieces of the songbook, which the learner chooses for themselves. */
export function bookPieces(): Piece[] {
  return BOOK;
}

export function isBookPiece(id: string): boolean {
  return pieceById.get(id)?.shelf !== undefined;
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

/** The songbook entry a piece belongs to, as itself or as a part. */
export function entryOf(id: string): BookEntry | undefined {
  return bookEntries().find((e) => e.id === id || e.parts.includes(id));
}

/** What a part of a longer work is called beside the others: "Part 1", "Whole". */
export function partLabel(entry: BookEntry, id: string): string {
  const i = entry.parts.indexOf(id);
  if (entry.parts.length === 1) return '';
  return i === entry.parts.length - 1 ? 'Whole' : `Part ${i + 1}`;
}

export function bookShelves(): Array<{ id: Shelf; title: string; note: string }> {
  return SHELVES;
}

export function allLessons(): Lesson[] {
  return LESSONS;
}

export function allStages(): Stage[] {
  return STAGES;
}

export function pieceScore(id: string): Score {
  let s = scoreCache.get(id);
  if (!s) {
    const p = getPiece(id);
    s = parseScore({
      key: p.key,
      time: p.time,
      tempo: p.tempo,
      pickup: p.pickup,
      rh: p.rh,
      lh: p.lh,
      chords: p.chords,
      players: p.players === false ? undefined : (p.players ?? p.chords),
    });
    scoreCache.set(id, s);
  }
  return s;
}

export function pieceInfo(id: string): PieceInfo {
  const p = getPiece(id);
  const score = pieceScore(id);
  const sections: Array<[number, number]> = p.sections
    ? p.sections.map(([a, b]) => [a - 1, b - 1])
    : defaultSections(score.measureCount, score.pickup > 0);
  // A hand that only rests through a phrase has nothing to practise there on its own.
  const sectionHands = sections.map(([from, to]) => score.hands.filter((h) => score.notes.some((n) => n.hand === h && !n.tied && n.measure >= from && n.measure <= to)));
  const uneven = sectionHands.some((h) => h.length < score.hands.length);
  const tune = p.tune !== undefined ? p.tune : score.hands.length === 2 ? 'R' : score.hands[0];
  return { id, title: p.title, hands: score.hands, sections, measures: score.measureCount, tune, ...(uneven ? { sectionHands } : {}) };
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
    s = parseScore(m);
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
