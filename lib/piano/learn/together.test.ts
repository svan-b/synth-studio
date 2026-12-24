import { describe, expect, it } from 'vitest';
import { partnersNotes } from '../audio/partner';
import { allPieces, infoOf, pieceInfo, pieceScore, readPiece } from '../content/catalog';
import type { FlowResult } from '../engine/flow';
import { sliceScore, stepsFor } from '../music/score';
import { newPieceState, type PieceInfo, type PieceState } from './coach';
import { partFor, partsOf } from './parts';
import { applyTogether, phrasesAre, sharedParts, takePart, togetherCopy, togetherOf } from './together';

const SECURE = 6;
/** The day all of this is played on. */
const DAY = '2026-11-01';

/** A piece with some of its phrases secure. */
function at(info: PieceInfo, secure: number[], more: Partial<PieceState> = {}): PieceState {
  const s = newPieceState(info, DAY);
  return { ...s, sections: s.sections.map((x, i) => (secure.includes(i) ? { ...x, rung: SECURE } : x)), ...more };
}

function result(over: Partial<FlowResult> = {}): FlowResult {
  return {
    mode: 'wait', hands: ['R', 'L'], bpm: 54, totalNotes: 20, correctNotes: 20, wrongNotes: 0, missedNotes: 0, hintedSteps: 0, pausedSteps: 0,
    totalSteps: 20, accuracy: 1, onTime: 1, meanAbsMs: 0, biasMs: 0, fluency: 1, perMeasure: [], seconds: 60, clean: true, velocity: 0.5, byEar: false,
    detail: [], wrong: [], held: null, pace: 0.72, cutShort: false, octaveShift: 0, earlyKeys: 0, take: null, ...over,
  };
}

describe('the parts of a piece', () => {
  it('finds the bass, the tune and each hand, and nothing in a part that is not in the piece', () => {
    for (const p of allPieces()) {
      const score = pieceScore(p.id);
      const info = pieceInfo(p.id);
      const ids = new Set(score.notes.filter((n) => !n.tied).map((n) => n.id));
      for (const part of partsOf(score, info.tune ?? null)) {
        expect(part.notes.size, `${p.id} ${part.id}`).toBeGreaterThan(0);
        for (const id of Array.from(part.notes)) expect(ids.has(id), `${p.id} ${part.id} ${id}`).toBe(true);
      }
    }
  });

  it('takes one low note at a time for the bass, from the left hand', () => {
    const score = pieceScore('moonlight');
    const bass = partsOf(score, 'R').find((p) => p.id === 'bass')!;
    const steps = stepsFor(score, ['R', 'L'], bass.notes);
    expect(steps.every((s) => s.notes.length === 1 && s.notes[0].hand === 'L')).toBe(true);
    // At the most two to a measure.
    expect(steps.length).toBeLessThanOrEqual(score.measureCount * 2);
  });

  it('keeps every note of the tune in its own time, so that nothing has to be learned again', () => {
    let seen = 0;
    for (const p of allPieces()) {
      const score = pieceScore(p.id);
      const tune = partsOf(score, pieceInfo(p.id).tune ?? null).find((x) => x.id === 'tune');
      if (!tune) continue;
      seen++;
      const line = score.notes.filter((n) => tune.notes.has(n.id));
      // One note at each moment, and never a note under one that is still sounding above it.
      expect(new Set(line.map((n) => n.start)).size, p.id).toBe(line.length);
    }
    expect(seen).toBeGreaterThan(3);
  });

  it('chooses the most that a learner can take in their stride', () => {
    const one = { span: 0, rests: 0 };
    const parts = [
      { id: 'bass' as const, hands: ['L' as const], notes: new Set(['a']), level: 1.4, ...one },
      { id: 'R' as const, hands: ['R' as const], notes: new Set(['b']), level: 3.2, ...one },
      { id: 'L' as const, hands: ['L' as const], notes: new Set(['c']), level: 4.4, ...one },
    ];
    expect(partFor(parts, 1).id).toBe('bass');
    expect(partFor(parts, 3).id).toBe('R');
    expect(partFor(parts, 5).id).toBe('L');
    // Where nothing is within reach, the least there is.
    expect(partFor(parts.slice(1), 1).id).toBe('R');
  });

  it('gives nobody octaves before a hand has been opened that far, nor a tune that comes in late', () => {
    const given = (id: string) => [1, 2, 3, 4, 5, 6].map((stage) => partFor(partsOf(pieceScore(id), pieceInfo(id).tune ?? null), stage).id);
    // The left hand of the Moonlight is octaves, and its tune is silent for four measures.
    expect(given('moonlight-1')).toEqual(['bass', 'bass', 'bass', 'bass', 'R', 'all']);
    expect(given('moonlight')).toEqual(['bass', 'bass', 'bass', 'bass', 'L', 'R']);
    // Thirds in the right hand wait for the end of stage three.
    expect(given('clair-de-lune').slice(0, 4)).toEqual(['bass', 'bass', 'tune', 'R']);
    for (const p of allPieces()) {
      const parts = partsOf(pieceScore(p.id), pieceInfo(p.id).tune ?? null);
      if (parts.length < 2) continue;
      for (const stage of [1, 2, 3]) {
        const part = partFor(parts, stage);
        const least = parts.reduce((a, x) => (x.level < a.level ? x : a), parts[0]);
        expect(part === least || part.span === 0, `${p.id} in stage ${stage}`).toBe(true);
      }
    }
  });
});

describe('the whole piece with the app', () => {
  const id = 'moonlight';
  const info = pieceInfo(id);
  const score = pieceScore(id);

  it('gives a beginner the bass, with the keys shown and no beat', () => {
    const t = togetherOf(info, at(info, []), score, 1, DAY)!;
    expect(t).toMatchObject({ part: 'bass', tempoPct: 0, keys: true, theirs: [], from: 0, to: info.measures - 1, whole: true });
    const mine = score.notes.filter((n) => t.mine.has(n.id) && !n.tied);
    expect(mine.every((n) => n.hand === 'L')).toBe(true);
    // Everything else is the app's, and nothing is lost or played twice.
    const others = partnersNotes(score, t.mine);
    expect(others.length).toBeGreaterThan(mine.length);
    expect(others.some((n) => t.mine.has(n.id))).toBe(false);
  });

  it('makes a phrase the learner has secured wholly theirs, and leaves the part in the rest', () => {
    const t = togetherOf(info, at(info, [0]), score, 1, DAY)!;
    expect(t.theirs).toEqual([0]);
    const [from, to] = info.sections[0];
    for (const n of score.notes.filter((x) => !x.tied)) {
      const inside = n.measure >= from && n.measure <= to;
      if (inside) expect(t.mine.has(n.id)).toBe(true);
      else if (n.hand === 'R') expect(t.mine.has(n.id)).toBe(false);
    }
    expect(t.hands).toEqual(['R', 'L']);
    // A phrase they know is not lit up key by key.
    expect(t.keys).toBe(false);
  });

  it('has nothing to do once every phrase is theirs, or the piece is learned, or it is for one hand', () => {
    expect(togetherOf(info, at(info, info.sections.map((_, i) => i)), score, 1, DAY)).toBeNull();
    expect(togetherOf(info, at(info, [], { learned: true }), score, 1, DAY)).toBeNull();
    const solo = allPieces().find((p) => pieceScore(p.id).hands.length === 1)!;
    expect(togetherOf(pieceInfo(solo.id), newPieceState(pieceInfo(solo.id)), pieceScore(solo.id), 1, DAY)).toBeNull();
    expect(sharedParts(pieceInfo(solo.id), pieceScore(solo.id))).toEqual([]);
  });

  it('goes from their own time to a beat at the pace they kept, and back when the beat runs away', () => {
    let state = at(info, []);
    const first = togetherOf(info, state, score, 1, DAY)!;
    const one = applyTogether(state, first, result({ pace: 0.72 }), { closing: false, more: true }, DAY);
    expect(one.went).toBe(true);
    expect(one.state.part).toEqual({ id: 'bass', pct: 70 });
    expect(one.state.trial).toBe('done');
    state = one.state;

    const second = togetherOf(info, state, score, 1, DAY)!;
    expect(second).toMatchObject({ part: 'bass', tempoPct: 70, keys: false });
    const held = applyTogether(state, second, result({ mode: 'tempo', accuracy: 0.9, onTime: 0.7 }), { closing: false, more: false }, DAY);
    expect(held.state.part).toEqual({ id: 'bass', pct: 75 });
    const lost = applyTogether(state, second, result({ mode: 'tempo', accuracy: 0.5, onTime: 0.2 }), { closing: false, more: false }, DAY);
    expect(lost.went).toBe(false);
    expect(lost.state.part).toEqual({ id: 'bass', pct: 0 });
  });

  it('opens without a beat again after a week away, and keeps the part', () => {
    const state = at(info, [], { part: { id: 'bass', pct: 75 }, lastOn: '2026-11-01' });
    expect(togetherOf(info, state, score, 1, '2026-11-07')).toMatchObject({ part: 'bass', tempoPct: 75 });
    expect(togetherOf(info, state, score, 1, '2026-11-08')).toMatchObject({ part: 'bass', tempoPct: 0, keys: true });
  });

  it('counts a hand as known once it has been played through to a beat, from the page', () => {
    const well = result({ mode: 'tempo', accuracy: 0.95, onTime: 0.8 });
    const play = (part: 'L' | 'bass', pct: number, r = well) => {
      const state = at(info, [], { part: { id: part, pct } });
      return applyTogether(state, togetherOf(info, state, score, 1, DAY)!, r, { closing: false, more: false }, DAY).state;
    };
    expect(play('L', 70).sections.map((s) => s.knows)).toEqual(info.sections.map(() => 'L'));
    // Not with the keys shown as they come, not where it fell apart, and not for part of a hand.
    expect(play('L', 0, result()).sections.some((s) => s.knows)).toBe(false);
    expect(play('L', 70, result({ mode: 'tempo', accuracy: 0.5, onTime: 0.2 })).sections.some((s) => s.knows)).toBe(false);
    expect(play('bass', 70).sections.some((s) => s.knows)).toBe(false);
  });

  it('is gentle on the first day back: keys lit for the first run, and no beat all day', () => {
    const state = at(info, [0], { part: { id: 'bass', pct: 75 }, lastOn: DAY });
    expect(togetherOf(info, state, score, 1, DAY)).toMatchObject({ tempoPct: 75 });
    // The phrase that is theirs is lit too, since a week has gone by.
    expect(togetherOf(info, state, score, 1, DAY, 'first')).toMatchObject({ tempoPct: 0, keys: true, theirs: [0] });
    const first = togetherOf(info, state, score, 1, DAY, 'first')!;
    const out = applyTogether(state, first, result({ pace: 0.8 }), { closing: false, more: true, beat: false }, DAY);
    expect(togetherOf(info, out.state, score, 1, DAY, 'later')).toMatchObject({ tempoPct: 0, keys: false });
    expect(out.message).not.toMatch(/beat/);
    // The pace they kept is the beat for the day after.
    expect(togetherOf(info, out.state, score, 1, '2026-11-02')).toMatchObject({ tempoPct: 80 });
    expect(togetherCopy(first, 'back')).toEqual({ title: 'First, the whole piece with the app', prompt: 'You play what is yours, and the bass in the rest. The app waits where you wait, and nothing is counted.' });
  });

  it('never plays it quicker than the last steps, which are made alone, nor slower than a tune can bear', () => {
    const state = at(info, []);
    const t = togetherOf(info, state, score, 1, DAY)!;
    const pct = (pace: number | null) => applyTogether(state, t, result({ pace }), { closing: false, more: true }).state.part!.pct;
    expect([pct(null), pct(0.52), pct(0.68), pct(1.4)]).toEqual([60, 60, 70, 85]);
    // Under half the tempo they are still finding the keys, and a beat would only run ahead of them.
    expect(pct(0.3)).toBe(0);
    expect(applyTogether(state, t, result({ pace: 0.3 }), { closing: false, more: true }).message).not.toMatch(/beat/);
  });

  it('keeps the part the learner chose, and begins a new one without a beat', () => {
    const chosen = takePart(at(info, [], { part: { id: 'bass', pct: 75 } }), 'L');
    expect(chosen.part).toEqual({ id: 'L', pct: 0 });
    expect(togetherOf(info, chosen, score, 1, DAY)).toMatchObject({ part: 'L', tempoPct: 0 });
    // Choosing the one they have changes nothing.
    expect(takePart(chosen, 'L')).toBe(chosen);
  });

  it('plays a stretch of a long piece, around the phrase being learned', () => {
    // Forty eight measures, slowly: more than there is time for in one visit.
    const rh = Array.from({ length: 48 }, (_, i) => (i % 2 ? 'C5h E5h' : 'G4q A4q B4q D5q')).join(' | ');
    const lh = Array.from({ length: 48 }, () => 'C3q G3q E3q G3q').join(' | ');
    const piece = { id: 'own-long', title: 'Long', stage: 3, key: 'C', time: [4, 4] as [number, number], tempo: 60, rh, lh };
    const long = readPiece(piece as never);
    const about = infoOf(piece as never, long);
    expect(about.sections.length).toBe(12);
    const fresh = togetherOf(about, at(about, []), long, 2, DAY)!;
    expect(fresh.from).toBe(0);
    expect(fresh.whole).toBe(false);
    expect(fresh.seconds).toBeLessThanOrEqual(150);
    const later = togetherOf(about, at(about, [0, 1, 2, 3, 4, 5]), long, 2, DAY)!;
    // What they have, the phrase they are at, and some of what is to come.
    expect(later.theirs.length).toBeGreaterThan(0);
    expect(later.from).toBeGreaterThan(0);
    expect(later.from).toBeLessThanOrEqual(about.sections[6][0]);
    expect(later.to).toBeGreaterThanOrEqual(about.sections[6][1]);
    // The same notes are the learner's on the stretch cut out for the stand.
    const cut = sliceScore(long, later.from, later.to);
    const steps = stepsFor(cut, later.hands, later.mine);
    expect(steps.length).toBeGreaterThan(0);
    expect(steps.flatMap((s) => s.notes).every((n) => later.mine.has(n.id))).toBe(true);
  });

  it('says whose music it is in plain words', () => {
    expect(phrasesAre([0])).toBe('Phrase 1 is');
    expect(phrasesAre([0, 1])).toBe('Phrases 1 and 2 are');
    expect(phrasesAre([0, 1, 2])).toBe('Phrases 1, 2 and 3 are');
    const first = togetherCopy(togetherOf(info, at(info, []), score, 1, DAY)!, 'open');
    expect(first).toEqual({ title: 'You play the bass', prompt: 'The app plays the rest, and waits where you wait. Let each low note ring until the next.' });
    // Where the app is told to keep quiet while it listens, it does not promise to play.
    const alone = togetherCopy(togetherOf(info, at(info, []), score, 1, DAY)!, 'open', { alone: true });
    expect(alone.prompt).toBe('Take your time, and hear the rest in your head. Let each low note ring until the next.');
    const closing = togetherCopy(togetherOf(info, at(info, [0]), score, 1, DAY)!, 'close');
    expect(closing.prompt).toContain('Phrase 1 is all yours. In the rest you play the bass.');
    const said = applyTogether(at(info, [0]), togetherOf(info, at(info, [0]), score, 1, DAY)!, result(), { closing: true, more: false }).message;
    expect(said).toBe('From the first note to the last. Phrase 1 is all yours now.');
  });
});
