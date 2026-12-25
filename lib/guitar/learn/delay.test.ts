/** A delay in the sound, told apart from hands that are late. */

import { describe, expect, it } from 'vitest';
import { songInfo, songScore } from '../content/catalog';
import { result } from '../dev/runs';
import type { ChangeStat, FollowResult, StepOutcome } from '../engine/follow';
import { mulberry32 } from '../util/emitter';
import { applyResult, newSongState, nextTask, type SongState } from './coach';
import { clearedBy, evened, steadyDelay, weighDelay } from './delay';
import { noteRun } from './hands';

/** A run of one strum on each chord as it comes, each off the beat by what `err` says, in milliseconds. */
function run(err: (i: number) => number, over: Partial<FollowResult> = {}, bpm = 60): FollowResult {
  const window = Math.min(120, Math.max(70, 10800 / bpm));
  const steps = songScore('porch-swing', 'bar').steps;
  const detail: StepOutcome[] = steps.map((s, i) => {
    const errMs = err(i);
    return { index: i, measure: s.measure, start: s.start, kind: 'strum', chord: s.strum?.chord ?? null, state: Math.abs(errMs) <= window ? 'ok' : 'off', errMs };
  });
  const changes: ChangeStat[] = [];
  detail.forEach((d, i) => {
    if (i > 0 && d.chord && detail[i - 1].chord && d.chord !== detail[i - 1].chord) changes.push({ from: detail[i - 1].chord as string, to: d.chord, measure: d.measure, state: d.state === 'ok' ? 'ok' : 'late', room: 4 });
  });
  const errs = detail.map((d) => d.errMs as number);
  const mean = (xs: number[]) => xs.reduce((a, x) => a + x, 0) / xs.length;
  return result({ mode: 'tempo', bpm, totalSteps: steps.length, rightSteps: steps.length, detail, changes, onTime: detail.filter((d) => d.state === 'ok').length / detail.length, meanAbsMs: mean(errs.map(Math.abs)), biasMs: mean(errs), ...over });
}

/** Strums that waver about the beat, as anyone's do, and a delay on top. */
const wavering = (lag: number, seed = 5, by = 45) => {
  const rnd = mulberry32(seed);
  return () => lag + (rnd() + rnd() - 1) * by * 1.8;
};

describe('a delay in the sound', () => {
  it('is told from strums that are all late, or all early, by the same amount', () => {
    for (let seed = 1; seed < 40; seed++) {
      expect(Math.abs((steadyDelay(run(wavering(190, seed))) ?? 0) - 190)).toBeLessThan(35);
      expect(Math.abs((steadyDelay(run(wavering(-190, seed))) ?? 0) + 190)).toBeLessThan(35);
      // On the beat, or a little behind it as beginners often are, there is nothing to find.
      expect(steadyDelay(run(wavering(0, seed)))).toBeNull();
      expect(steadyDelay(run(wavering(50, seed)))).toBeNull();
    }
  });

  it('is not hands that are late by more here and less there', () => {
    // Late at the changes, and on the beat where the chord stays.
    expect(steadyDelay(run((i) => (i % 2 === 0 ? 0 : 180)))).toBeNull();
    // Every strum late, by anything from a tenth of a second to a third. Now and then a run like that looks steady. Two in a row hardly ever do.
    const rnd = mulberry32(3);
    let before: number | null = null;
    let taken = 0;
    for (let n = 0; n < 1000; n++) {
      const w = weighDelay(run(() => 100 + 230 * rnd()), before, 0);
      before = w.before;
      if (w.found) taken++;
    }
    expect(taken).toBeLessThan(30);
  });

  it('is not looked for in a run that fell apart, or was too short to say', () => {
    expect(steadyDelay(run(() => 180, { accuracy: 0.7 }))).toBeNull();
    const short = run(() => 180);
    expect(steadyDelay({ ...short, detail: short.detail.slice(0, 5) })).toBeNull();
    expect(steadyDelay(result())).toBeNull();
  });

  it('is told to the learner once, and allowed for when it comes again', () => {
    const first = weighDelay(run(wavering(180, 1)), null, 0);
    expect(first.lag).not.toBeNull();
    expect(first.found).toBeUndefined();
    // A run that fell apart, or had no beat, in between says nothing either way.
    const between = weighDelay(result({ mode: 'tempo', accuracy: 0.4, onTime: 0.2 }), first.before, 0);
    expect(between.before).toBe(first.before);
    expect(weighDelay(result(), first.before, 0).before).toBe(first.before);
    const second = weighDelay(run(wavering(180, 2)), between.before, 0);
    expect(second.lag).toBeNull();
    expect(second.before).toBeNull();
    expect(Math.abs((second.found?.latencyMs ?? 0) - 180)).toBeLessThan(35);
    expect(second.found?.words).toMatch(/hearing you late/);
    // Two that are off by different amounts are not one delay. The later one is held against the next.
    const less = weighDelay(run(wavering(100, 2, 20)), 200, 0);
    expect(less.found).toBeUndefined();
    expect(less.before).toBe(less.lag);
    // The run counts as it was played.
    expect(second.result.onTime).toBeGreaterThan(0.9);
    expect(second.result.changes.every((c) => c.state === 'ok')).toBe(true);
  });

  it('is let go when a run keeps to the beat, or is off the other way', () => {
    const first = weighDelay(run(wavering(180)), null, 0);
    expect(weighDelay(run(wavering(0)), first.before, 0)).toMatchObject({ lag: null, before: null });
    const other = weighDelay(run(wavering(-180)), first.before, 0);
    expect(other.found).toBeUndefined();
    expect(other.before).toBeLessThan(0);
    // Back on the iPad's own speaker, everything comes early, and the allowance goes the way it came.
    const back = weighDelay(run(wavering(-180, 3)), other.before, 180);
    expect(Math.abs(back.found?.latencyMs ?? 99)).toBeLessThan(35);
    expect(back.found?.words).toMatch(/hearing you early/);
    // Never further than the timing check itself would go.
    expect(weighDelay(run(() => 280), 280, 100).found?.latencyMs).toBe(250);
    expect(weighDelay(run(() => -280), -280, 0).found?.latencyMs).toBe(-150);
  });

  it('leaves alone what was wrong for another reason', () => {
    const late = run(() => 180);
    const spoilt: FollowResult = {
      ...late,
      detail: late.detail.map((d, i) => (i === 1 ? { ...d, state: 'wrong' as const } : i === 3 ? { ...d, errMs: undefined, state: 'missed' as const } : d)),
    };
    const even = evened(spoilt, 180);
    expect(even.detail[1].state).toBe('wrong');
    expect(even.detail[3]).toMatchObject({ state: 'missed', errMs: undefined });
    expect(even.detail[2].state).toBe('ok');
    expect(even.changes).toHaveLength(late.changes.length);
    expect(even.changes.filter((c) => c.state === 'late').length).toBeGreaterThan(0);
    expect(even.changes.filter((c) => c.state === 'ok').length).toBeGreaterThan(0);
  });

  it('clears the marks of the strums that were only late, once it is allowed for', () => {
    const late = run(() => 180);
    const all = late.detail.map((d) => d.index);
    expect(clearedBy(late, 180)).toEqual(all);
    // Not enough allowed for, or no beat to be late for, and the marks stay as they are.
    expect(clearedBy(late, 0)).toEqual([]);
    expect(clearedBy({ ...late, mode: 'wait' }, 180)).toEqual([]);
    // Another chord, a strum left out and one that did not ring were not a matter of time.
    const spoilt: FollowResult = {
      ...late,
      detail: late.detail.map((d, i) => (i === 1 ? { ...d, state: 'wrong' as const } : i === 3 ? { ...d, errMs: undefined, state: 'missed' as const } : i === 5 ? { ...d, unclear: true as const } : d)),
    };
    expect(clearedBy(spoilt, 180)).toEqual(all.filter((i) => ![1, 3, 5].includes(i)));
  });

  it('does not teach the app that the hands are slow', () => {
    const log = { 'A|D': { s: 2, n: 9, on: '2026-12-01' }, 'A|E7': { s: 2, n: 9, on: '2026-12-01' }, 'D|E7': { s: 2, n: 9, on: '2026-12-01' } };
    const raw = run(wavering(180));
    // Taken at its word, the run says every change was late.
    expect(noteRun(log, raw.changes, '2026-12-02')['A|D'].s).toBeGreaterThan(3);
    const second = weighDelay(raw, 180, 0);
    expect(noteRun(log, second.result.changes, '2026-12-02')['A|D'].s).toBeLessThanOrEqual(2);
  });
});

describe('the coach, when the sound is late', () => {
  it('counts nothing against the learner, and goes on once it is allowed for', () => {
    const DAY = '2026-12-01';
    const info = songInfo('porch-swing');
    let state: SongState = { ...newSongState(info, DAY), trial: 'done', sections: info.sections.map(() => ({ rung: 2, streak: 0, fails: 0 })) };
    const task = nextTask(info, state, DAY)!;
    expect(task.scope.type).toBe('whole');
    const first = weighDelay(run(wavering(180, 1)), null, 0);
    const told = applyResult(info, state, task, first.result, DAY);
    expect(told.verdict).toMatchObject({ passed: false, plain: true });
    expect(told.verdict.message).toMatch(/late by about the same amount/);
    expect(told.state.short).toBeUndefined();
    expect(told.state.wholeRung).toBe(state.wholeRung);
    state = told.state;
    const second = weighDelay(run(wavering(180, 2)), first.before, 0);
    const then = applyResult(info, state, nextTask(info, state, DAY)!, second.result, DAY);
    expect(then.verdict.passed).toBe(true);
    expect(then.state.through).toBe(true);
  });
});
