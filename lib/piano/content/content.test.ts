import { describe, expect, it } from 'vitest';
import { allLessons, allPieces, allStages, bookEntries, bookPieces, getLesson, lessonOrder, lessonUnlocked, nextLesson, pieceInfo, pieceScore, resolveMusic } from './catalog';
import { ringing } from '../audio/partner';
import { strikes } from '../audio/transport';
import type { Music, Step } from './types';

function musicOf(step: Step): Music[] {
  if (step.kind === 'listen' || step.kind === 'play') return [step.music];
  if (step.kind === 'echo') return step.motifs.map((m) => (step.hand === 'L' ? { lh: m, key: step.key } : { rh: m, key: step.key }));
  if ((step.kind === 'say' || step.kind === 'quiz') && step.figure?.kind === 'staff') return [step.figure.music];
  return [];
}

describe('pieces', () => {
  it('all parse, with measures that add up', () => {
    for (const p of allPieces()) {
      expect(() => pieceScore(p.id), p.id).not.toThrow();
    }
  });

  it('have unique ids and sensible ranges', () => {
    const seen = new Set<string>();
    for (const p of allPieces()) {
      expect(seen.has(p.id), `duplicate ${p.id}`).toBe(false);
      seen.add(p.id);
      const score = pieceScore(p.id);
      for (const n of score.notes) {
        // The songbook reaches lower, for the bass octaves of the famous pieces. The very bottom key is a button.
        expect(n.midi, `${p.id} note out of range`).toBeGreaterThanOrEqual(p.shelf ? 28 : 33);
        expect(n.midi, `${p.id} note out of range`).toBeLessThanOrEqual(96);
        if (n.finger !== undefined) expect(n.finger).toBeGreaterThanOrEqual(1);
      }
      expect(p.tempo).toBeGreaterThanOrEqual(40);
      expect(p.tempo).toBeLessThanOrEqual(160);
    }
  });

  it('keep each hand on its own side of the other', () => {
    for (const p of allPieces()) {
      const score = pieceScore(p.id);
      if (score.hands.length < 2) continue;
      for (const step of score.steps) {
        const r = step.notes.filter((n) => n.hand === 'R').map((n) => n.midi);
        const l = step.notes.filter((n) => n.hand === 'L').map((n) => n.midi);
        if (r.length && l.length) expect(Math.min(...r), `${p.id} hands cross at beat ${step.start}`).toBeGreaterThanOrEqual(Math.max(...l));
      }
    }
  });

  it('have sections that cover the piece exactly once', () => {
    for (const p of allPieces()) {
      const info = pieceInfo(p.id);
      let next = 0;
      for (const [a, b] of info.sections) {
        expect(a, `${p.id} section start`).toBe(next);
        expect(b).toBeGreaterThanOrEqual(a);
        next = b + 1;
      }
      expect(next, `${p.id} sections end`).toBe(info.measures);
    }
  });

  it('give a start fingering for every hand', () => {
    for (const p of allPieces()) {
      const score = pieceScore(p.id);
      for (const hand of score.hands) {
        const first = score.notes.find((n) => n.hand === hand);
        expect(first?.finger, `${p.id} ${hand} first note has no finger`).toBeDefined();
      }
    }
  });
});

describe('the pedal in the app\'s own playing', () => {
  it('lets no two neighbouring keys ring together, except where a tune moves over them', () => {
    const pedalled = allPieces().filter((p) => pieceInfo(p.id).pedal);
    expect(pedalled.map((p) => p.id)).toEqual(expect.arrayContaining(['moonlight', 'clair-de-lune', 'chopin-prelude', 'gymnopedie', 'first-light', 'fur-elise-all', 'prelude-c']));
    for (const p of pedalled) {
      const score = pieceScore(p.id);
      const tune = pieceInfo(p.id).tune ?? null;
      const until = ringing(score, tune);
      const under = strikes(score.notes).filter((n) => !(n.hand === tune && n.voice === 1));
      for (const a of under) {
        const with_ = under.filter((b) => b !== a && b.start >= a.start - 1e-6 && b.start < until(a) - 1e-6);
        for (const b of with_) expect(Math.abs(a.midi - b.midi), `${p.id}, measure ${b.measure + 1}: ${a.midi} rings into ${b.midi}`).toBeGreaterThan(1);
      }
    }
  });

  it('holds the low notes that the hand has to leave', () => {
    const ring = (id: string, measure: number) => {
      const score = pieceScore(id);
      const lowest = score.notes.filter((n) => n.measure === measure - 1 && !n.tied).reduce((a, n) => (n.midi < a.midi ? n : a));
      return ringing(score, pieceInfo(id).tune ?? null)(lowest) - lowest.start;
    };
    expect(ring('clair-de-lune', 9)).toBeCloseTo(4.5);
    expect(ring('gymnopedie', 1)).toBeCloseTo(3);
    // An eighth note in the bass of the Prelude, under the storm.
    expect(ring('chopin-prelude-2', 6)).toBeCloseTo(2);
  });
});

describe('lessons', () => {
  it('have unique ids and belong to a stage', () => {
    const seen = new Set<string>();
    const staged = new Set(lessonOrder());
    for (const l of allLessons()) {
      expect(seen.has(l.id), `duplicate ${l.id}`).toBe(false);
      seen.add(l.id);
      expect(staged.has(l.id), `${l.id} missing from stages`).toBe(true);
      expect(l.steps.length).toBeGreaterThan(3);
    }
    expect(staged.size).toBe(allLessons().length);
  });

  it('contain only music that parses and pieces that exist', () => {
    for (const l of allLessons()) {
      l.steps.forEach((step, i) => {
        for (const m of musicOf(step)) {
          expect(() => resolveMusic(m), `${l.id} step ${i + 1}`).not.toThrow();
        }
      });
      for (const id of l.pieces ?? []) expect(() => pieceScore(id), `${l.id} piece ${id}`).not.toThrow();
    }
  });

  it('have quizzes with a valid answer', () => {
    for (const l of allLessons()) {
      for (const step of l.steps) {
        if (step.kind !== 'quiz') continue;
        expect(step.answer).toBeGreaterThanOrEqual(0);
        expect(step.answer).toBeLessThan(step.choices.length);
        expect(step.choices.length).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('use well formed review card ids', () => {
    for (const l of allLessons()) {
      for (const id of l.cards ?? []) expect(id, l.id).toMatch(/^read:[TB]:\d+$/);
    }
  });

  it('introduce every piece of a stage at or before that stage', () => {
    const introduced = new Map<string, number>();
    for (const l of allLessons()) for (const id of l.pieces ?? []) introduced.set(id, l.stage);
    const stages = new Set(allStages().map((s) => s.id));
    for (const p of allPieces()) {
      if (!stages.has(p.stage)) continue;
      const at = introduced.get(p.id);
      if (at !== undefined) expect(at, `${p.id} introduced late`).toBeLessThanOrEqual(p.stage);
    }
  });

  it('avoid characters the course style rules out', () => {
    for (const l of allLessons()) {
      const text = JSON.stringify(l);
      expect(text.includes('—'), `${l.id} has an em dash`).toBe(false);
      expect(text.includes(' -- '), `${l.id} has a double dash`).toBe(false);
    }
  });

  it('unlock in order', () => {
    const order = lessonOrder();
    const done = new Set<string>();
    const isDone = (id: string) => done.has(id);
    expect(nextLesson(isDone)?.id).toBe(order[0]);
    expect(lessonUnlocked(order[0], isDone)).toBe(true);
    expect(lessonUnlocked(order[1], isDone)).toBe(false);
    done.add(order[0]);
    expect(lessonUnlocked(order[1], isDone)).toBe(true);
    expect(nextLesson(isDone)?.id).toBe(order[1]);
    expect(getLesson(order[0]).title.length).toBeGreaterThan(3);
  });
});

describe('the songbook', () => {
  it('gathers every songbook piece into exactly one entry', () => {
    const parts = bookEntries().flatMap((e) => e.parts);
    for (const p of bookPieces()) expect(parts.filter((id) => id === p.id), p.id).toHaveLength(1);
    const ids = bookEntries().map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('leans only on lessons that exist, and gives every piece a shelf and a blurb', () => {
    const lessons = new Set(allLessons().map((l) => l.id));
    for (const p of bookPieces()) {
      for (const id of p.needs ?? []) expect(lessons.has(id), `${p.id} needs ${id}`).toBe(true);
      expect(p.shelf, p.id).toBeTruthy();
    }
    for (const e of bookEntries()) {
      expect(e.blurb, e.id).toBeTruthy();
      expect(e.blurb.includes('—'), e.id).toBe(false);
    }
  });
});
