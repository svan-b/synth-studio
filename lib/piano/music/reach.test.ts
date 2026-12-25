import { afterEach, describe, expect, it } from 'vitest';
import { allPieces, isFitted, pieceScore, resolveMusic, setReach } from '../content/catalog';
import { parseScore, scoreRange, type Score } from './score';
import { pitchName } from './theory';

const SMALL = { low: 36, high: 96 };
const written = (s: Score, hand: 'R' | 'L') => s.staff[hand].map((e) => e.pitches.map(pitchName).join('+') || 'rest').join(' ');

describe('music on a keyboard that is too short for it', () => {
  afterEach(() => setReach(21, 108));

  it('leaves out the low note of an octave, as a player does, and the finger that was on it', () => {
    const s = parseScore({ lh: 'C#2+C#3h:51 B1+B2h:51 | A1+A2h:51 F#1+F#2h:51' }, SMALL);
    expect(written(s, 'L')).toBe('C#2+C#3 B2 A2 F#2');
    expect(s.staff.L[1].fingers).toBeUndefined();
    expect(s.staff.L[0].fingers).toEqual([5, 1]);
    expect(s.steps.map((x) => x.notes.map((n) => n.midi))).toEqual([[37, 49], [47], [45], [42]]);
  });

  it('moves a note by octaves where nothing else would sound it, and keeps its name', () => {
    const s = parseScore({ rh: 'Bb7q C8q E7h', lh: 'Cb1q D2q E0h', key: 'Bb' }, SMALL);
    expect(written(s, 'R')).toBe('Bb6 C7 E6');
    expect(written(s, 'L')).toBe('Cb3 D2 E2');
    expect(scoreRange(s).low).toBeGreaterThanOrEqual(SMALL.low);
    expect(scoreRange(s).high).toBeLessThanOrEqual(SMALL.high);
  });

  it('keeps a held note held', () => {
    const s = parseScore({ lh: 'A1w~ | A1h A1+E2h' }, SMALL);
    expect(s.steps.map((x) => [x.start, x.notes.map((n) => [n.midi, n.dur])])).toEqual([
      [0, [[45, 6]]],
      [6, [[40, 2], [45, 2]]],
    ]);
  });

  it('changes nothing on a full piano, nor in music that fits', () => {
    const music = { rh: 'C4q D4q E4h', lh: 'A0+A1w:51' };
    expect(parseScore(music, { low: 21, high: 108 })).toEqual(parseScore(music));
    const fits = { rh: 'C4q:1 D4q E4h~ | E4w', lh: 'C3w:5 | G2w' };
    expect(parseScore(fits, SMALL)).toEqual(parseScore(fits));
  });

  it('fits every piece of the book on 61 and on 49 keys, with as much to play at every moment', () => {
    const before = new Map(allPieces().map((p) => [p.id, pieceScore(p.id)]));
    for (const [low, high] of [[36, 96], [36, 84]]) {
      setReach(low, high);
      let changed = 0;
      for (const p of allPieces()) {
        const now = pieceScore(p.id);
        const was = before.get(p.id)!;
        const range = scoreRange(now);
        expect(range.low, p.id).toBeGreaterThanOrEqual(low);
        expect(range.high, p.id).toBeLessThanOrEqual(high);
        expect(now.steps.map((s) => s.start), p.id).toEqual(was.steps.map((s) => s.start));
        const other = JSON.stringify(now.notes) !== JSON.stringify(was.notes);
        expect(isFitted(p.id), p.id).toBe(other);
        if (other) changed++;
      }
      expect(changed).toBe(low === 36 && high === 96 ? 6 : 9);
    }
    // And it is as it was once the piano is a full one again.
    setReach(21, 108);
    expect(pieceScore('moonlight-1')).toEqual(before.get('moonlight-1'));
  });

  it('serves the music of the lessons the same way', () => {
    setReach(48, 72);
    expect(written(resolveMusic({ lh: 'C2w' }), 'L')).toBe('C3');
    setReach(21, 108);
    expect(written(resolveMusic({ lh: 'C2w' }), 'L')).toBe('C2');
  });
});
