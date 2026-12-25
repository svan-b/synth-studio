import { describe, expect, it } from 'vitest';
import { allPieces, pieceInfo, pieceScore } from '../content/catalog';
import type { FlowResult, NoteOutcome } from '../engine/flow';
import type { NoteEvent } from '../music/score';
import { newPieceState, type PieceState } from './coach';
import { aimCopy, aimsOf, applyAim, balanceOf, judgeAim, modelStrength, musicDone, oneStrength, openAims, shapesOf, type Aim } from './music';

/** Numbers that look random and are the same every time. */
function dice(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
/** Uneven fingers: a bell curve of the given width. */
const spread = (roll: () => number, sd: number) => (roll() + roll() + roll() + roll() - 2) * Math.sqrt(3) * sd;

function played(id: string, strength: (n: NoteEvent) => number | undefined): NoteOutcome[] {
  return pieceScore(id)
    .notes.filter((n) => !n.tied)
    .map((n) => {
      const v = strength(n);
      return { id: n.id, hand: n.hand, ...(n.voice === 2 ? { voice: 2 } : {}), measure: n.measure, start: n.start, dur: n.dur, midi: n.midi, state: 'ok', ...(v === undefined ? {} : { vel: Math.max(0.02, Math.min(1, v)) }) } as NoteOutcome;
    });
}

function run(detail: NoteOutcome[], over: Partial<FlowResult> = {}): FlowResult {
  const steps = new Set(detail.map((d) => d.start)).size;
  return {
    mode: 'wait', hands: ['R', 'L'], bpm: 0, totalNotes: detail.length, correctNotes: detail.length, wrongNotes: 0, missedNotes: 0, hintedSteps: 0, pausedSteps: 0,
    totalSteps: steps, accuracy: 1, onTime: 1, meanAbsMs: 0, biasMs: 0, fluency: 1, perMeasure: [], seconds: 30, clean: true, velocity: 0.6, byEar: false, detail, wrong: [],
    held: null, pace: 1, cutShort: false, octaveShift: 0, earlyKeys: 0, take: null, ...over,
  };
}

const two = allPieces().filter((p) => aimsOf(pieceInfo(p.id)).includes('voice')).map((p) => p.id);
const tuned = allPieces().filter((p) => aimsOf(pieceInfo(p.id)).includes('shape')).map((p) => p.id);

describe('bringing out the tune', () => {
  it('hears it when the tune is played over the other hand, whatever the loudness of the whole', () => {
    for (const id of two) {
      const roll = dice(7);
      for (const level of [0.3, 0.5, 0.7]) {
        const out = judgeAim('voice', pieceInfo(id), run(played(id, (n) => level + (n.hand === 'R' && n.voice === 1 ? 0.16 : 0) + spread(roll, 0.04))));
        expect(out.passed, `${id} at ${level}: ${out.message}`).toBe(true);
        expect(out.picture?.kind).toBe('balance');
      }
    }
  });

  it('is hardly ever reached by chance, with both hands meant the same', () => {
    let passed = 0;
    let tries = 0;
    for (const id of two) {
      for (let s = 0; s < 40; s++) {
        const roll = dice(s * 31 + 5);
        tries++;
        if (judgeAim('voice', pieceInfo(id), run(played(id, () => 0.55 + spread(roll, 0.06)))).passed) passed++;
      }
    }
    expect(passed / tries).toBeLessThan(0.02);
  });

  it('says which hand was in the way, and where', () => {
    const id = 'largo';
    const info = pieceInfo(id);
    const wrongWay = judgeAim('voice', info, run(played(id, (n) => (n.hand === 'R' ? 0.45 : 0.65))));
    expect(wrongWay.passed).toBe(false);
    expect(wrongWay.message).toContain('left hand was the stronger');
    const even = judgeAim('voice', info, run(played(id, (n) => (n.hand === 'R' ? 0.6 : 0.56))));
    expect(even.message).toContain('close to the same strength');
    const once = judgeAim('voice', info, run(played(id, (n) => (n.hand === 'R' ? 0.7 : n.measure === 2 ? 0.8 : 0.45))));
    expect(once.passed).toBe(true);
    expect(once.message).toContain('measure 3');
  });

  it('hears a tune over the other notes of its own hand', () => {
    const info = pieceInfo('moonlight');
    expect(info).toMatchObject({ tune: 'R', topLine: true });
    expect(aimCopy('voice', info).prompt).toContain('top line of the right hand');
    // The whole right hand full and the left hand light is not enough: the triplets cover the tune.
    const hands = judgeAim('voice', info, run(played('moonlight', (n) => (n.hand === 'R' ? 0.7 : 0.4))));
    expect(hands.passed).toBe(false);
    const wrongWay = judgeAim('voice', info, run(played('moonlight', (n) => (n.hand === 'R' && n.voice === 1 ? 0.4 : 0.6))));
    expect(wrongWay.message).toContain('under the tune was the stronger');
    const out = judgeAim('voice', info, run(played('moonlight', (n) => (n.hand === 'R' && n.voice === 1 ? 0.65 : 0.4))));
    expect(out).toMatchObject({ passed: true, message: 'The tune sat on top all the way through.' });
    expect(out.picture?.kind === 'balance' && out.picture.tune.length).toBe(24);
  });

  it('follows the top note of a chord in the tune', () => {
    const detail: NoteOutcome[] = [0, 1, 2, 3].flatMap((i) => [
      { id: `a${i}`, hand: 'R', measure: 0, start: i, dur: 1, midi: 72, state: 'ok', vel: 0.8 } as NoteOutcome,
      { id: `b${i}`, hand: 'R', measure: 0, start: i, dur: 1, midi: 67, state: 'ok', vel: 0.4 } as NoteOutcome,
      { id: `c${i}`, hand: 'L', measure: 0, start: i, dur: 1, midi: 48, state: 'ok', vel: 0.4 } as NoteOutcome,
    ]);
    expect(balanceOf(detail, 'R')!.gap).toBeCloseTo(0.4, 5);
  });
});

describe('shaping the phrases', () => {
  const shape = (id: string) => {
    const s = pieceScore(id);
    return modelStrength('shape', pieceInfo(id).tune!, pieceInfo(id).sections, s.measureStarts, s.totalBeats)!;
  };

  it('hears its own demonstration as shaped, in every piece', () => {
    for (const id of tuned) {
      const out = judgeAim('shape', pieceInfo(id), run(played(id, shape(id))));
      expect(out.passed, `${id}: ${out.message}`).toBe(true);
    }
  });

  it('hears a learner who does about half as much, with uneven fingers', () => {
    let passed = 0;
    let tries = 0;
    for (const id of tuned) {
      const model = shape(id);
      for (let s = 0; s < 10; s++) {
        const roll = dice(s * 17 + 3);
        tries++;
        if (judgeAim('shape', pieceInfo(id), run(played(id, (n) => 0.3 + model(n) * 0.55 + spread(roll, 0.035)))).passed) passed++;
      }
    }
    expect(passed / tries).toBeGreaterThan(0.85);
  });

  it('is seldom reached by chance', () => {
    let passed = 0;
    let tries = 0;
    for (const id of tuned) {
      for (let s = 0; s < 40; s++) {
        const roll = dice(s * 13 + 11);
        tries++;
        if (judgeAim('shape', pieceInfo(id), run(played(id, () => 0.55 + spread(roll, 0.05)))).passed) passed++;
      }
    }
    expect(passed / tries).toBeLessThan(0.05);
  });

  it('says what stood in the way', () => {
    const id = 'ode-to-joy';
    const info = pieceInfo(id);
    const s = pieceScore(id);
    const along = (n: NoteEvent) => {
      const [from, to] = info.sections.find(([a, b]) => n.measure >= a && n.measure <= b)!;
      const a = s.measureStarts[from];
      return (n.start - a) / ((s.measureStarts[to + 1] ?? s.totalBeats) - a);
    };
    const roll = dice(2);
    expect(judgeAim('shape', info, run(played(id, () => 0.6 + spread(roll, 0.01)))).message).toContain('one level');
    expect(judgeAim('shape', info, run(played(id, (n) => 0.4 + along(n) * 0.4))).message).toContain('never came down');
    expect(judgeAim('shape', info, run(played(id, (n) => 0.8 - along(n) * 0.4))).message).toContain('full strength');
  });

  it('leaves out phrases with too little in them to follow', () => {
    const detail = played('hot-cross-buns', () => 0.5).slice(0, 4);
    expect(shapesOf(detail, 'R', [[0, 3]])).toEqual([]);
  });
});

describe('fair to the learner', () => {
  it('does not judge a keyboard that sends one strength', () => {
    const detail = played('largo', () => 0.5);
    expect(oneStrength(detail)).toBe(true);
    for (const aim of ['voice', 'shape'] as Aim[]) {
      const out = judgeAim(aim, pieceInfo('largo'), run(detail));
      expect(out).toMatchObject({ passed: false, void: true });
      expect(out.message).toContain('touch response');
    }
  });

  it('does not judge the sound while the notes are unsafe, or when no strengths were heard', () => {
    const detail = played('largo', (n) => (n.hand === 'R' ? 0.8 : 0.4));
    expect(judgeAim('voice', pieceInfo('largo'), run(detail, { accuracy: 0.5 })).message).toContain('notes');
    expect(judgeAim('voice', pieceInfo('largo'), run(played('largo', () => undefined))).void).toBe(true);
  });

  it('takes a piece as known by heart with a key or two shown, and not with many', () => {
    const detail = played('ode-to-joy', () => 0.5);
    const info = pieceInfo('ode-to-joy');
    expect(judgeAim('heart', info, run(detail)).message).toBe('Every note, with nothing to look at.');
    expect(judgeAim('heart', info, run(detail, { clean: false, hintedSteps: 1, accuracy: 0.97 }))).toMatchObject({ passed: true, message: 'By heart, with one key shown.' });
    const lost = judgeAim('heart', info, run(detail, { clean: false, hintedSteps: 20, accuracy: 0.9, perMeasure: [{ measure: 4, notes: 4, errors: 2, hesitations: 1 }] as FlowResult['perMeasure'] }));
    expect(lost.passed).toBe(false);
    expect(lost.message).toContain('measure 5');
    expect(judgeAim('heart', info, run(detail, { cutShort: true })).passed).toBe(false);
  });
});

describe('what is offered', () => {
  const lessons = { touch: { done: true } };
  const learned = (id: string): PieceState => ({ ...newPieceState(pieceInfo(id)), learned: true, wholeRung: 3, trial: 'done' });

  it('asks for touch only after the lesson on it, and only of a piano that reports it', () => {
    const info = pieceInfo('largo');
    expect(openAims(info, learned('largo'), { lessons, midi: true })).toEqual(['voice', 'shape', 'heart']);
    expect(openAims(info, learned('largo'), { lessons: {}, midi: true })).toEqual(['heart']);
    expect(openAims(info, learned('largo'), { lessons, midi: false })).toEqual(['heart']);
  });

  it('asks nothing of a piece that it does not have', () => {
    expect(aimsOf(pieceInfo('hot-cross-buns'))).toEqual(['shape', 'heart']);
    expect(aimsOf(pieceInfo('minuet'))).toEqual(['heart']);
    expect(aimsOf(pieceInfo('fur-elise-all'))).toEqual(['heart']);
  });

  it('keeps the first day each was done, and lists them', () => {
    const info = pieceInfo('largo');
    let s = applyAim(learned('largo'), 'voice', true, '2026-12-01');
    s = applyAim(s, 'voice', true, '2026-12-09');
    s = applyAim(s, 'heart', false, '2026-12-09');
    expect(s.music).toEqual({ voice: '2026-12-01' });
    expect(musicDone(info, s)).toEqual(['The tune brought out']);
    expect(openAims(info, s, { lessons, midi: true })).toEqual(['shape', 'heart']);
  });

  it('names the hands the right way round where the left has the tune', () => {
    const info = { ...pieceInfo('largo'), tune: 'L' as const };
    expect(aimCopy('voice', info).prompt).toContain('Lean into the left hand and keep the right hand light');
  });
});
