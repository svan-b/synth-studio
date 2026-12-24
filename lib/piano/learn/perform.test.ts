import { describe, expect, it } from 'vitest';
import { allPieces, infoOf, pieceInfo, pieceScore, readPiece } from '../content/catalog';
import type { Piece } from '../content/types';
import { parseScore } from '../music/score';
import { performing } from './perform';
import { phrasesOf } from './phrases';

describe('how the app plays a piece to be listened to', () => {
  it('lets the tune stand above the rest, and each phrase rise and settle', () => {
    const score = pieceScore('ode-to-joy');
    const info = pieceInfo('ode-to-joy');
    const strength = performing(score, info);
    const at = (hand: 'R' | 'L') => score.notes.filter((n) => n.hand === hand).map(strength);
    expect(info.tune).toBe('R');
    expect(Math.min(...at('R'))).toBeGreaterThan(Math.max(...at('L')));
    const [from, to] = info.sections[0];
    const phrase = score.notes.filter((n) => n.hand === 'R' && n.measure >= from && n.measure <= to).map(strength);
    const top = phrase.indexOf(Math.max(...phrase));
    expect(top).toBeGreaterThan(0);
    expect(top).toBeLessThan(phrase.length - 1);
    expect(phrase[phrase.length - 1]).toBeLessThan(phrase[top]);
  });

  it('plays every piece at a strength that can be heard and does not shout', () => {
    for (const p of allPieces()) {
      const strength = performing(pieceScore(p.id), pieceInfo(p.id));
      for (const n of pieceScore(p.id).notes) {
        expect(strength(n), p.id).toBeGreaterThan(0.3);
        expect(strength(n), p.id).toBeLessThan(0.85);
      }
    }
  });

  it('finds the tune where it lies over other notes of the same hand', () => {
    const piece = { id: 'x', title: 'X', stage: 6, key: 'C', time: [4, 4], tempo: 60, rh: 'E5h:5 D5h | C5w', rh2: 'C4e E4e G4e E4e B3e D4e G4e D4e | C4e E4e G4e E4e C4h', lh: 'C3w | C3w' } as unknown as Piece;
    const score = readPiece(piece);
    const strength = performing(score, infoOf(piece, score));
    const sung = score.notes.filter((n) => n.hand === 'R' && n.midi >= 72).map(strength);
    const under = score.notes.filter((n) => n.hand === 'R' && n.midi < 70).map(strength);
    expect(Math.min(...sung)).toBeGreaterThan(Math.max(...under));
  });
});

describe('cutting a piece into phrases', () => {
  const cut = (rh: string, more: Partial<Parameters<typeof parseScore>[0]> = {}) => phrasesOf(parseScore({ rh, ...more }));
  const bar = 'C4q D4q E4q F4q';
  const end = 'G4w';

  it('cuts by four where nothing says otherwise', () => {
    expect(cut([bar, bar, bar, end, bar, bar, bar, end].join(' | '))).toEqual([
      [0, 3],
      [4, 7],
    ]);
  });

  it('cuts where the tune takes a breath, even if that is not after four', () => {
    const phrases = cut([bar, bar, end, bar, bar, end].join(' | '));
    expect(phrases).toEqual([
      [0, 2],
      [3, 5],
    ]);
  });

  it('keeps a pickup with the phrase it leads into', () => {
    const phrases = cut(['G4q', bar, bar, bar, 'G4h.', ].join(' | '), { pickup: 1 });
    expect(phrases[0][0]).toBe(0);
    expect(phrases[phrases.length - 1][1]).toBe(4);
  });

  it('covers every measure once, in order, in every piece the app has', () => {
    for (const p of allPieces()) {
      const score = pieceScore(p.id);
      const phrases = phrasesOf(score);
      let next = 0;
      for (const [from, to] of phrases) {
        expect(from, p.id).toBe(next);
        expect(to, p.id).toBeGreaterThanOrEqual(from);
        next = to + 1;
      }
      expect(next, p.id).toBe(score.measureCount);
    }
  });
});
