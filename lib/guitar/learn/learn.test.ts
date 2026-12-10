import { describe, expect, it } from 'vitest';
import { allStages, chordsKnown, lessonOrder, songChords, songInfo } from '../content/catalog';
import type { FollowResult } from '../engine/follow';
import { applyResult, isKept, jumpTo, newSongState, nextTask, planOutline, skipTask, songProgress, type SongState } from './coach';
import { milestones } from './milestones';
import { DRILL_LESSON, chosenSong, openDrills, planDay, songChoices } from './planner';
import { isDue, newCard, review } from './srs';
import { daysAway, daysThisWeek, exportData, readBackup, useGuitar } from './store';

function result(over: Partial<FollowResult> = {}): FollowResult {
  return {
    mode: 'wait',
    kind: 'strum',
    bpm: 80,
    totalSteps: 8,
    rightSteps: 8,
    wrongTries: 0,
    unclearTries: 0,
    hintedSteps: 0,
    pausedSteps: 0,
    missedSteps: 0,
    accuracy: 1,
    onTime: 1,
    meanAbsMs: 20,
    biasMs: 0,
    chordsRight: 1,
    extraStrikes: 0,
    deadStrikes: 0,
    fluency: 1,
    pace: 0.8,
    perMeasure: Array.from({ length: 8 }, (_, i) => ({ measure: i, steps: 1, errors: 0, hesitations: 0, hints: 0, played: 1 })),
    changes: [],
    detail: [],
    seconds: 20,
    clean: true,
    cutShort: false,
    earlyStrikes: 0,
    quietNotes: [],
    ...over,
  };
}

describe('the coach', () => {
  const info = songInfo('skip-to-my-lou');

  it('starts a new song with a play through, and skips what is already known', () => {
    const state = newSongState(info);
    expect(nextTask(info, state)?.scope.type).toBe('trial');
    const out = applyResult(info, state, nextTask(info, state)!, result({ perMeasure: Array.from({ length: 16 }, (_, i) => ({ measure: i, steps: 1, errors: 0, hesitations: 0, hints: 0, played: 1 })) }));
    expect(out.verdict.message).toMatch(/already/);
    // Every line known: the next thing is the whole song with a slow beat.
    expect(nextTask(info, out.state)?.scope.type).toBe('whole');
  });

  it('climbs a strummed song from the changes to the slow beat to its own strum', () => {
    let state: SongState = { ...newSongState(info), trial: 'done' };
    const seen: string[] = [];
    for (let i = 0; i < 12; i++) {
      const task = nextTask(info, state)!;
      if (task.scope.type !== 'section' || task.scope.index !== 0) break;
      seen.push(`${task.mode}${task.simple ? ' simple' : ''}`);
      const r = task.mode === 'listen' ? null : result({ mode: task.mode === 'tempo' ? 'tempo' : 'wait', clean: false, accuracy: 0.95, onTime: 0.9 });
      state = applyResult(info, state, task, r).state;
    }
    expect(seen).toEqual(['listen', 'wait', 'wait', 'tempo simple', 'tempo simple', 'tempo', 'tempo']);
  });

  it('takes out a change that keeps coming late, drills it, and puts it back', () => {
    let state: SongState = { ...newSongState(info), trial: 'done', sections: info.sections.map(() => ({ rung: 3, streak: 0, fails: 0 })) };
    const late = result({
      mode: 'tempo',
      accuracy: 0.7,
      onTime: 0.5,
      clean: false,
      changes: [
        { from: 'A', to: 'E7', measure: 2, state: 'late' },
        { from: 'E7', to: 'A', measure: 4, state: 'ok' },
        { from: 'A', to: 'E7', measure: 6, state: 'late' },
      ],
    });
    let task = nextTask(info, state)!;
    state = applyResult(info, state, task, late).state;
    task = nextTask(info, state)!;
    const out = applyResult(info, state, task, late);
    expect(out.verdict.message).toMatch(/A to E7/);
    state = out.state;
    task = nextTask(info, state)!;
    expect(task.scope.type).toBe('focus');
    expect(task.change).toEqual({ from: 'A', to: 'E7' });
    for (let i = 0; i < 2; i++) state = applyResult(info, state, nextTask(info, state)!, result({ clean: false, accuracy: 0.9 })).state;
    expect(state.focus).toBeNull();
  });

  it('learns a song at full speed only after two good runs, then keeps it', () => {
    let state: SongState = { ...newSongState(info), trial: 'done', sections: info.sections.map(() => ({ rung: 4, streak: 0, fails: 0 })), joined: info.sections.length - 1 };
    let learned = false;
    for (let i = 0; i < 10 && !learned; i++) {
      const task = nextTask(info, state)!;
      expect(task.scope.type).toBe('whole');
      const out = applyResult(info, state, task, result({ mode: 'tempo', accuracy: 0.95, onTime: 0.85, clean: false }));
      state = out.state;
      learned = out.verdict.learned;
    }
    expect(learned).toBe(true);
    expect(isKept(state)).toBe(true);
    expect(songProgress(info, state)).toBe(1);
    expect(nextTask(info, state)?.title).toBe('Play it through');
  });

  it('lays out the plan with where the learner is', () => {
    const rows = planOutline(info, { ...newSongState(info), trial: 'done' });
    expect(rows[0].steps.map((s) => s.label)).toEqual(['Listen', 'Chord changes', 'One strum a beat', 'The strum']);
    expect(rows[0].steps[0].state).toBe('now');
  });
});

describe('the daily plan', () => {
  const day = (d: string) => new Date(`${d}T10:00:00`);

  it('gives the first day two lessons so it ends with a chord, and tunes first every day after', () => {
    const plan = planDay({ minutes: 15, lessons: {}, songs: {}, cards: {}, now: day('2026-12-01') });
    // The first lesson teaches tuning, so the first day has no separate tune up.
    expect(plan.blocks.some((b) => b.kind === 'tune')).toBe(false);
    expect(plan.blocks.filter((b) => b.kind === 'lesson').map((b) => b.id)).toEqual(lessonOrder().slice(0, 2));
    const first = lessonOrder()[0];
    const next = planDay({ minutes: 15, lessons: { [first]: { done: true, doneOn: '2026-12-01', step: 0 } }, songs: {}, cards: {}, days: { '2026-12-01': {} }, now: day('2026-12-02') });
    expect(next.blocks[0].kind).toBe('tune');
  });

  it('holds the next lesson while two songs are still being learned', () => {
    const lessons = Object.fromEntries(lessonOrder().slice(0, 5).map((id) => [id, { done: true, doneOn: '2026-12-01', step: 0 }]));
    const plan = planDay({ minutes: 20, lessons, songs: {}, cards: {}, days: { '2026-12-01': {} }, now: day('2026-12-02') });
    expect(plan.held).toBe('songs');
    expect(plan.blocks.some((b) => b.kind === 'lesson')).toBe(false);
    expect(plan.blocks.some((b) => b.kind === 'song')).toBe(true);
  });

  it('opens each exercise only after the lesson that prepares it', () => {
    expect(openDrills({})).toEqual([]);
    const after = Object.fromEntries(Object.values(DRILL_LESSON).map((id) => [id, { done: true, step: 0 }]));
    expect(openDrills(after).sort()).toEqual(['changes', 'ear', 'recall', 'rhythm']);
  });
});

describe('days played', () => {
  it('counts the days of this week, so one gap is only one gap', () => {
    const days = { '2026-12-01': { seconds: 600, played: 0, activities: 1 }, '2026-12-03': { seconds: 300, played: 0, activities: 1 } };
    expect(daysThisWeek(days, '2026-12-03')).toEqual([false, false, false, false, true, false, true]);
    expect(daysAway(days, '2026-12-05')).toBe(2);
    expect(daysAway({}, '2026-12-05')).toBeNull();
  });

  it('marks firsts and records on the path', () => {
    const ms = milestones('2026-11-30', { 'first-chord': { done: true, doneOn: '2026-11-30', step: 0 } }, {}, { 'A|E7': { best: 31, history: [['2026-12-02', 22], ['2026-12-04', 31]] } });
    const titles = ms.map((m) => m.title);
    expect(titles).toContain('Played a first chord');
    expect(titles).toContain('20 clean changes in a minute, A and E7');
    expect(titles).toContain('30 clean changes in a minute, A and E7');
  });
});

describe('spaced review', () => {
  it('counts a card due on its day, whatever the time it was last reviewed', () => {
    // Reviewed in the evening, with its next review two days on at the same hour.
    const card = { ...newCard(), due: new Date(2026, 11, 3, 20, 10).toISOString() };
    expect(isDue(card, new Date(2026, 11, 3, 9, 0))).toBe(true);
    expect(isDue(card, new Date(2026, 11, 2, 23, 0))).toBe(false);
  });
});

describe('going through a song at the learner\'s own pace', () => {
  const info = songInfo('skip-to-my-lou');

  it('skips a step with no credit, down to the last run of the whole song, which must be played', () => {
    let state = newSongState(info);
    const seen: string[] = [];
    for (let i = 0; i < 60; i++) {
      const task = nextTask(info, state)!;
      seen.push(`${task.scope.type}:${task.mode}:${task.tempoPct}`);
      const next = skipTask(info, state);
      if (!next) break;
      state = next;
    }
    const last = nextTask(info, state)!;
    expect(last.scope.type).toBe('whole');
    expect(last.tempoPct).toBe(100);
    expect(state.learned).toBe(false);
    expect(skipTask(info, state)).toBeNull();
    expect(seen[0].startsWith('trial')).toBe(true);
  });

  it('goes straight to any place on the plan, taking what comes before as known', () => {
    const state = newSongState(info);
    const rows = planOutline(info, { ...state, trial: 'done' });
    const whole = rows[rows.length - 1].steps[1].place!;
    const jumped = jumpTo(info, state, whole);
    const task = nextTask(info, jumped)!;
    expect(task.scope.type).toBe('whole');
    expect(task.tempoPct).toBe(85);
    // And back again, to the first line's chord changes.
    const first = rows.find((r) => r.steps.some((st) => st.place?.type === 'section'))!.steps[1].place!;
    const back = jumpTo(info, jumped, first);
    const again = nextTask(info, back)!;
    expect(again.scope).toEqual({ type: 'section', index: 0 });
    expect(again.mode).toBe('wait');
  });
});

describe('reviews by the day', () => {
  it('does not bring a chord back on the day it was checked, however it went', () => {
    const now = new Date(2026, 10, 26, 9, 0);
    for (const outcome of ['again', 'hard', 'good', 'easy'] as const) {
      const card = review(newCard(now), outcome, now);
      expect(isDue(card, new Date(2026, 10, 26, 21, 0))).toBe(false);
      expect(isDue(card, new Date(2026, 10, 27, 8, 0)) || outcome !== 'again').toBe(true);
    }
  });
});

describe('what is kept of a lesson', () => {
  it('keeps a lesson whose playing was all skipped as known, not as taken today', () => {
    const s = useGuitar.getState();
    s.resetAll();
    s.setLessonStep('first-chord', 3);
    s.completeLesson('first-chord', false);
    const kept = useGuitar.getState().lessons['first-chord'];
    expect(kept.done).toBe(true);
    expect(kept.skipped).toBe(true);
    expect(kept.doneOn).toBeUndefined();
  });

  it('counts a lesson as taken once some of it was played, and does not lose that later', () => {
    const s = useGuitar.getState();
    s.resetAll();
    s.passLessonStep('first-chord', 2);
    s.passLessonStep('first-chord', 2);
    expect(useGuitar.getState().lessons['first-chord'].passed).toEqual([2]);
    s.completeLesson('first-chord', true);
    expect(useGuitar.getState().lessons['first-chord'].doneOn).toBeDefined();
    // Gone through again another day with everything skipped: it stays taken.
    s.completeLesson('first-chord', false);
    const kept = useGuitar.getState().lessons['first-chord'];
    expect(kept.skipped).toBeUndefined();
    expect(kept.doneOn).toBeDefined();
  });

  it('keeps the mark on a lesson marked as known when it is opened again', () => {
    const s = useGuitar.getState();
    s.resetAll();
    s.skipLesson('meet-guitar');
    s.setLessonStep('meet-guitar', 1);
    const kept = useGuitar.getState().lessons['meet-guitar'];
    expect(kept.skipped).toBe(true);
    expect(kept.done).toBe(true);
    expect(kept.step).toBe(1);
  });
});

describe('restoring from a backup', () => {
  it("reads the app's own backups, and its dated copies", () => {
    useGuitar.getState().resetAll();
    expect(readBackup(exportData())).not.toBeNull();
    const dated = JSON.stringify({ state: { profile: { onboarded: true }, lessons: {}, changes: {}, tunedOn: null }, version: 1 });
    expect(readBackup(dated)).not.toBeNull();
  });

  it('turns away a file that is not one, such as the piano teacher\'s backup', () => {
    expect(readBackup('not json')).toBeNull();
    expect(readBackup(JSON.stringify({ app: 'middle-c', profile: { onboarded: true }, lessons: {} }))).toBeNull();
    expect(readBackup(JSON.stringify({ profile: { onboarded: true }, lessons: {} }))).toBeNull();
    expect(readBackup(JSON.stringify({ state: { profile: { onboarded: true }, lessons: {} }, version: 3 }))).toBeNull();
  });

  it('keeps how this iPad hears, and drops songs it does not have', () => {
    const s = useGuitar.getState();
    s.resetAll();
    s.setSettings({ latencyMs: 85 });
    const backup = JSON.parse(exportData());
    backup.settings.latencyMs = -40;
    backup.recordings = { 'no-such-song': { first: { on: '2026-11-01', key: 'k', seconds: 30 } } };
    backup.lessons = { 'meet-guitar': { done: true, step: 0, doneOn: '2026-11-01' } };
    expect(s.importData(JSON.stringify(backup))).toBe(true);
    const now = useGuitar.getState();
    expect(now.settings.latencyMs).toBe(85);
    expect(Object.keys(now.recordings)).toEqual([]);
    expect(now.lessons['meet-guitar'].done).toBe(true);
  });
});

describe('the songbook', () => {
  const day = (d: string) => new Date(`${d}T10:00:00`);
  const through = (stage: number) =>
    Object.fromEntries(
      allStages()
        .filter((s) => s.id <= stage)
        .flatMap((s) => s.lessons)
        .map((id) => [id, { done: true, doneOn: '2026-11-20', step: 0 }]),
    );

  it('offers nothing before its chords are taught, then three songs from different shelves', () => {
    expect(songChoices(through(1), {})).toEqual([]);
    const lessons = through(3);
    const choices = songChoices(lessons, {});
    expect(choices).toHaveLength(3);
    expect(new Set(choices.map((s) => s.shelf)).size).toBe(3);
    const known = chordsKnown((id) => lessons[id]?.done === true);
    for (const s of choices) {
      // Through stage 3, the next lesson is in stage 4: nothing further on than that is offered.
      expect(s.stage, s.id).toBeLessThanOrEqual(4);
      for (const c of songChords(s.id)) expect(known, `${s.id} needs ${c}`).toContain(c);
    }
  });

  it('puts a song already begun first, and keeps a choice only while it is a songbook song still to learn', () => {
    const begun = { 'spanish-ladies': newSongState(songInfo('spanish-ladies')) };
    expect(songChoices(through(3), begun)[0].id).toBe('spanish-ladies');
    expect(chosenSong('spanish-ladies', {})).toBe('spanish-ladies');
    expect(chosenSong(undefined, {})).toBeNull();
    expect(chosenSong('none', {})).toBeNull();
    expect(chosenSong('jingle-bells', {})).toBeNull();
    expect(chosenSong('no-such-song', {})).toBeNull();
    expect(chosenSong('spanish-ladies', { 'spanish-ladies': { ...begun['spanish-ladies'], learned: true } })).toBeNull();
  });

  it('gives the chosen song a place beside the course song, and on a short day they take turns', () => {
    const lessons = through(3);
    const plan = planDay({ minutes: 20, lessons, songs: {}, cards: {}, days: { '2026-12-01': {} }, song: 'drunken-sailor', now: day('2026-12-02') });
    const songIds = plan.blocks.filter((b) => b.kind === 'song').map((b) => b.id);
    expect(songIds).toContain('drunken-sailor');
    expect(songIds.length).toBeGreaterThanOrEqual(2);
    const short = ['2026-12-02', '2026-12-03'].map((d) =>
      planDay({ minutes: 5, lessons, songs: {}, cards: {}, days: { '2026-12-01': {} }, song: 'drunken-sailor', now: day(d) })
        .blocks.filter((b) => b.kind === 'song')
        .map((b) => b.id),
    );
    expect(short.filter((ids) => ids.includes('drunken-sailor'))).toHaveLength(1);
    for (const ids of short) expect(ids.length).toBe(1);
  });
});
