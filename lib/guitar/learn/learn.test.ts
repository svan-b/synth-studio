import { describe, expect, it } from 'vitest';
import { chordsKnown, getSong, lessonOrder, setOwnSongs, shelfOf, songInfo, songScore } from '../content/catalog';
import type { Shelf, Song } from '../content/types';
import type { FollowResult } from '../engine/follow';
import { applyResult, isKept, jumpTo, newSongState, nextTask, planOutline, skipTask, songProgress, type SongState } from './coach';
import { milestones } from './milestones';
import { DRILL_LESSON, currentSong, openDrills, pickedSong, planDay, waitingSongs } from './planner';
import { chordNote, chordsToCome, eraDistance, isOpen, readyTonight, songbook } from './songbook';
import type { LessonProgress, PlayRecord } from './store';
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
    stoodIn: 0,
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

  const firstFive = () => Object.fromEntries(lessonOrder().slice(0, 5).map((id) => [id, { done: true, doneOn: '2026-12-01', step: 0 }]));
  const solid = (): PlayRecord => ({ times: 4, lastOn: '2026-11-20', pct: 100, best: 100, good: 2 });

  it('lets a picked riff played round at its written speed give way to the pick before it', () => {
    const speeds = { 'minuet-in-g': { best: getSong('minuet-in-g').tempo, lastOn: '2026-12-01', history: [] } };
    expect(pickedSong(['shenandoah', 'minuet-in-g'], {}, {}, speeds)).toBe('shenandoah');
    const plan = planDay({ minutes: 20, lessons: firstFive(), songs: {}, cards: {}, days: { '2026-12-01': {} }, picked: ['shenandoah', 'minuet-in-g'], speeds, now: day('2026-12-02') });
    expect(plan.blocks.some((b) => b.id === 'minuet-in-g')).toBe(false);
    expect(plan.blocks.find((b) => b.id === 'shenandoah')?.detail).toMatch(/^Your choice/);
  });

  it('counts a course song made his with the band as learned, so it neither waits nor holds back a lesson', () => {
    const lessons = firstFive();
    expect(waitingSongs(lessons, {}).length).toBeGreaterThanOrEqual(4);
    const plays = Object.fromEntries(waitingSongs(lessons, {}).map((id) => [id, solid()]));
    expect(waitingSongs(lessons, {}, plays)).toEqual([]);
    expect(currentSong(lessons, {}, plays)).toBeNull();
    const plan = planDay({ minutes: 20, lessons, songs: {}, cards: {}, days: { '2026-12-01': {} }, plays, now: day('2026-12-02') });
    expect(plan.held).toBeNull();
    expect(plan.blocks.some((b) => b.kind === 'lesson')).toBe(true);
    expect(plan.blocks.some((b) => b.detail === 'Start learning this song')).toBe(false);
  });

  it('never brings the same song twice into one session', () => {
    const lessons = firstFive();
    const own = waitingSongs(lessons, {})[1];
    const plan = planDay({ minutes: 30, lessons, songs: {}, cards: {}, days: { '2026-12-01': {} }, picked: [own], now: day('2026-12-02') });
    expect(plan.blocks.filter((b) => b.id === own)).toHaveLength(1);
    const ids = plan.blocks.filter((b) => b.kind === 'song' || b.kind === 'band').map((b) => b.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('ends on a tune made his with the band by playing it with the band again', () => {
    const plan = planDay({ minutes: 30, lessons: firstFive(), songs: {}, cards: {}, days: { '2026-12-01': {} }, plays: { 'aura-lee': solid() }, now: day('2026-12-02') });
    const last = plan.blocks[plan.blocks.length - 1];
    expect(last).toMatchObject({ kind: 'band', id: 'aura-lee' });
  });
});

describe('the songbook as the learner meets it', () => {
  const upTo = (n: number): Record<string, LessonProgress> => Object.fromEntries(lessonOrder().slice(0, n).map((id) => [id, { done: true, step: 0 }]));

  it('puts a song one chord away only for a chord a lesson ahead teaches, and only when that chord opens it', () => {
    const taught = new Set(lessonOrder().flatMap((_, i) => Array.from(chordsToCome(upTo(i)).keys())));
    for (let n = 0; n <= lessonOrder().length; n++) {
      const lessons = upTo(n);
      const known = chordsKnown((id) => lessons[id]?.done === true);
      const comes = chordsToCome(lessons);
      const book = songbook({ known, lessons, songs: {}, plays: {}, picked: [] });
      for (const { song, chord } of book.near) {
        expect(taught.has(chord), `${song.id} waits on ${chord}`).toBe(true);
        expect(comes.has(chord), `${song.id} waits on ${chord}`).toBe(true);
        expect(isOpen(song, { known: [...known, chord], lessons }), `${song.id} opens with ${chord}`).toBe(true);
      }
      // Soonest in the course first.
      const at = book.near.map((x) => comes.get(x.chord) ?? 99);
      expect(at).toEqual(at.slice().sort((a, b) => a - b));
    }
    // A picked piece waits on its own lesson, not on a chord.
    const afterG = upTo(lessonOrder().indexOf('g-chord') + 1);
    const book = songbook({ known: chordsKnown((id) => afterG[id]?.done === true), lessons: afterG, songs: {}, plays: {}, picked: [] });
    expect(book.near.some((x) => x.song.id === 'evening-song-picked')).toBe(false);
  });

  it('says plainly when the lessons do not teach a chord', () => {
    const comes = new Map([['F', 20]]);
    expect(chordNote(['F'], comes)).toBe('It uses F, which is still to come in the lessons. You can try it now all the same.');
    expect(chordNote(['B7'], comes)).toBe('It uses B7, which the lessons do not teach. Its shape is drawn above. You can try it now all the same.');
    expect(chordNote(['F', 'B7', 'Dm'], comes)).toMatch(/^It uses F, B7 and Dm\. F is still to come in the lessons\. The lessons do not teach B7 and Dm\. Their shapes/);
  });

  it('keeps his own songs not yet begun in sight, ahead of the few from the book', () => {
    const s = (id: string, shelf: Shelf) => ({ id, shelf, title: id }) as unknown as Song;
    const ready = [s('my-a', 'mine'), s('my-b', 'mine'), s('my-c', 'mine'), s('f1', 'folk'), s('f2', 'folk'), s('s1', 'styles'), s('j1', 'jams')];
    expect(readyTonight({ set: [], learning: [], ready, near: [], later: [] }).map((x) => x.id)).toEqual(['my-a', 'my-b', 'my-c', 'f1']);
    expect(readyTonight({ set: [], learning: [], ready: ready.slice(3), near: [], later: [] }).map((x) => x.id)).toEqual(['f1', 's1', 'j1', 'f2']);
  });

  it('offers three songs on Today from different shelves, each one ready to start, and none once a choice is under way', () => {
    for (const n of [8, 12, 16, lessonOrder().length]) {
      const lessons = upTo(n);
      const known = chordsKnown((id) => lessons[id]?.done === true);
      const three = readyTonight(songbook({ known, lessons, songs: {}, plays: {}, picked: [] }), 3);
      expect(three, `after ${n} lessons`).toHaveLength(3);
      expect(new Set(three.map((s) => shelfOf(s))).size, `after ${n} lessons`).toBe(3);
      for (const s of three) expect(isOpen(s, { known, lessons }), s.id).toBe(true);
      // Choosing one puts it in every session until it is the learner's.
      expect(pickedSong([three[0].id], {}, {})).toBe(three[0].id);
    }
  });

  it('treats a learner who would rather not say when he was twenty as one who has not said', () => {
    const song = getSong('minuet-in-g');
    expect(eraDistance(song, 0)).toBe(eraDistance(song, undefined));
    expect(eraDistance(song, 1960)).toBe(0);
  });

  it('keeps the music of the songbook\'s own my-bonnie when his own songs change', () => {
    const before = songScore('my-bonnie');
    setOwnSongs([]);
    expect(songScore('my-bonnie')).toBe(before);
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

describe('playing with the band', () => {
  it('moves the speed along the steps the band offers, and never off them', () => {
    const s = useGuitar.getState();
    s.resetAll();
    const id = 'band-steps';
    expect(s.recordPlay(id, 75, 'rough').pct).toBe(60);
    // Nothing below the slowest step.
    expect(s.recordPlay(id, 60, 'rough').pct).toBe(60);
    expect(s.recordPlay(id, 60, 'good').pct).toBe(60);
    expect(s.recordPlay(id, 60, 'good').pct).toBe(75);
    expect(s.recordPlay(id, 75, 'good').pct).toBe(75);
    expect(s.recordPlay(id, 75, 'good').pct).toBe(90);
    expect(s.recordPlay(id, 90, 'nearly').pct).toBe(90);
    expect(s.recordPlay(id, 90, 'good').pct).toBe(90);
    expect(s.recordPlay(id, 90, 'good').pct).toBe(100);
    expect(s.recordPlay(id, 100, 'good').pct).toBe(100);
    expect(s.recordPlay(id, 100, 'good').pct).toBe(100);
    expect(useGuitar.getState().plays[id].best).toBe(100);
  });

  it('brings a speed kept from before the steps back onto them', () => {
    const s = useGuitar.getState();
    s.resetAll();
    useGuitar.setState({ plays: { a: { times: 3, lastOn: '2026-11-01', pct: 65, best: 0, good: 0 }, b: { times: 3, lastOn: '2026-11-01', pct: 85, best: 85, good: 0 } } });
    expect(s.recordPlay('a', 65, 'rough').pct).toBe(60);
    s.recordPlay('b', 85, 'good');
    expect(s.recordPlay('b', 85, 'good').pct).toBe(90);
  });

  it('does not count one part played as the whole song', () => {
    const s = useGuitar.getState();
    s.resetAll();
    const rec = s.recordPlay('band-part', 90, 'good', false);
    expect(rec.best).toBe(0);
    expect(rec.times).toBe(1);
    expect(s.recordPlay('band-part', 90, 'good').best).toBe(90);
  });
});

describe('a song of his own taken out', () => {
  const own = (id: string) => ({ id, title: 'Annie', origin: 'mine', stage: 1, kind: 'strum' as const, key: 'G', time: [4, 4] as [number, number], tempo: 90, chart: 'G | C | G | D', strum: 'D.D.D.D.', shelf: 'mine' as const });
  const block = (kind: 'song' | 'band' | 'lesson', id: string) => ({ kind, id, minutes: 5, title: id, detail: '' });

  it("leaves today's session too, and the place moves back with it", () => {
    const s = useGuitar.getState();
    s.resetAll();
    useGuitar.setState({ mySongs: {} });
    s.saveMySong(own('my-annie'));
    s.saveMySong(own('my-kept'));
    s.setSessionAt({ day: '2026-12-10', blocks: [block('lesson', 'first-chord'), block('band', 'my-annie'), block('song', 'my-kept'), block('song', 'my-annie')], index: 2, opened: 2 });
    s.deleteMySong('my-annie');
    const at = useGuitar.getState().sessionAt!;
    expect(at.blocks.map((b) => b.id)).toEqual(['first-chord', 'my-kept']);
    expect(at.index).toBe(1);
    useGuitar.setState({ mySongs: {} });
  });

  it('is kept through restoring a backup made before it was written', () => {
    const s = useGuitar.getState();
    s.resetAll();
    useGuitar.setState({ mySongs: {} });
    const backup = exportData();
    s.saveMySong(own('my-later'));
    expect(s.importData(backup)).toBe(true);
    expect(useGuitar.getState().mySongs['my-later']?.title).toBe('Annie');
    useGuitar.setState({ mySongs: {} });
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
