import { afterEach, describe, expect, it } from 'vitest';
import { getSong, songFit, songScore } from '../content/catalog';
import { isSmall, setHeld, shapeFor } from '../music/chords';
import { lessonsBefore, shapeNow, shapeWay, shapesBefore, type ShapesAt } from './shapes';
import { bandPlace, grownIn } from './songbook';
import { exportData, setTeaching, useGuitar } from './store';

const done = { done: true, step: 0 };
const at = (over: Partial<ShapesAt> = {}): ShapesAt => ({ lessons: {}, shapes: {}, way: 'grow', ...over });

describe('how a chord is held', () => {
  it('is small until the lesson that teaches the whole of it', () => {
    expect(shapeNow('G', at())).toBe('small');
    expect(shapeNow('G', at({ lessons: { 'one-finger': done } }))).toBe('small');
    expect(shapeNow('G', at({ lessons: { 'g-chord': done } }))).toBe('full');
    // No lesson teaches B7. It is drawn small while the learner is new, and whole once they have the open chords.
    expect(shapeNow('B7', at())).toBe('small');
    expect(shapeNow('B7', at({ lessons: { 'four-chords': done } }))).toBe('full');
  });

  it('goes by the learner’s own choice before anything else', () => {
    expect(shapeNow('A', at({ shapes: { A: 'small' }, lessons: { 'a-chord': done } }))).toBe('small');
    expect(shapeNow('G', at({ shapes: { G: 'full' } }))).toBe('full');
    expect(shapeNow('D', at({ way: 'small', lessons: { 'd-chord': done } }))).toBe('small');
    expect(shapeNow('G', at({ way: 'full' }))).toBe('full');
  });

  it('is what the lesson teaches while a lesson is open', () => {
    expect(shapeNow('Em', at({ teaching: 'first-chord' }))).toBe('full');
    expect(shapeNow('G', at({ teaching: 'first-chord' }))).toBe('small');
    // A lesson on the small chord shows the small one, even to someone who holds it whole.
    expect(shapeNow('G', at({ teaching: 'one-finger', way: 'full' }))).toBe('small');
    // Too much for tonight: the choice counts inside the lesson as well.
    expect(shapeNow('A', at({ teaching: 'a-chord', shapes: { A: 'small' } }))).toBe('small');
  });

  it('starts whole for someone who has played before', () => {
    expect(shapeWay('new', undefined)).toBe('grow');
    expect(shapeWay('some', undefined)).toBe('full');
    expect(shapeWay('some', 'small')).toBe('small');
  });
});

describe('a learner who began before there were small chords', () => {
  it('keeps the chords they played ahead of the lessons as they played them', () => {
    const lessons = { 'meet-guitar': done, 'first-chord': done, 'e-and-e7': done, 'a-chord': done };
    expect(shapesBefore({ 'chord:Em': {}, 'song:porch-swing': {} }, { 'D|G': {}, 'A|E7': {} }, lessons)).toEqual({ G: 'full', D: 'full' });
  });

  it('is brought the new lessons if they help, and is not if they are past them', () => {
    const early = { 'meet-guitar': done, 'first-chord': done };
    expect(lessonsBefore(early)).toBe(early);
    const late = { ...early, 'g-chord': done, 'c-chord': done };
    expect(lessonsBefore(late)).toMatchObject({ 'one-finger': { done: true, skipped: true }, 'fourth-chord': { done: true, skipped: true } });
    // One they took is left as they took it.
    expect(lessonsBefore({ ...late, 'one-finger': { done: true, doneOn: '2026-12-24', step: 0 } })['one-finger'].doneOn).toBe('2026-12-24');
  });
});

describe('what the rest of the app sees', () => {
  afterEach(() => {
    setTeaching(null);
    useGuitar.getState().resetAll();
    useGuitar.getState().setSettings({ chordShapes: undefined });
  });

  it('follows the lessons, the choices and the setting, in pictures and in songs', () => {
    const s = useGuitar.getState();
    s.resetAll();
    expect(isSmall('G')).toBe(true);
    const strings = () => songScore('slow-train-home').steps[0].strum!.strings.length;
    expect(strings()).toBe(4);
    s.chooseShape('G', 'full');
    expect(isSmall('G')).toBe(false);
    expect(strings()).toBe(6);
    s.chooseShape('G', 'small');
    expect(strings()).toBe(4);
    s.completeLesson('g-chord');
    // The choice stands, whatever the lessons say.
    expect(strings()).toBe(4);
    s.setSettings({ chordShapes: 'full' });
    expect(shapeFor('C').variant).toBeUndefined();
  });

  it('is saved and read back, and a save from before is read for what it says', () => {
    const s = useGuitar.getState();
    s.resetAll();
    s.chooseShape('D', 'small');
    const saved = JSON.parse(exportData());
    expect(saved.shapes).toEqual({ D: 'small' });
    s.resetAll();
    expect(useGuitar.getState().shapes).toEqual({});
    s.importData(JSON.stringify(saved));
    expect(useGuitar.getState().shapes).toEqual({ D: 'small' });
    delete saved.shapes;
    saved.lessons = { 'meet-guitar': done, 'first-chord': done };
    saved.hands = { 'C|G': { s: 2, n: 9, on: '2026-12-01' } };
    s.importData(JSON.stringify(saved));
    expect(useGuitar.getState().shapes).toEqual({ G: 'full', C: 'full' });
    expect(isSmall('Am')).toBe(true);
  });

  it('takes a song up more gently when a chord of it has grown since the band last played it', () => {
    const s = useGuitar.getState();
    s.resetAll();
    const song = getSong('slow-train-home');
    s.recordPlay('slow-train-home', 90, 'good', true, 'song');
    s.recordPlay('slow-train-home', 90, 'good', true, 'song');
    const before = useGuitar.getState().plays['slow-train-home'];
    expect(before.small).toEqual(['G', 'C', 'Em'].filter((c) => isSmall(c)));
    const place = () => bandPlace(song, { play: useGuitar.getState().plays['slow-train-home'], mine: true }, songFit('slow-train-home', useGuitar.getState().hands));
    expect(place()).toEqual({ way: before.way, pct: before.pct });
    expect(grownIn(before)).toEqual([]);
    s.completeLesson('g-chord');
    s.completeLesson('c-chord');
    expect(grownIn(before)).toEqual(expect.arrayContaining(['G', 'C']));
    const now = place();
    const rank = ['bar', 'beat', 'song'];
    expect(rank.indexOf(now.way) * 1000 + now.pct).toBeLessThan(rank.indexOf(before.way!) * 1000 + before.pct);
    // Played once with the whole chords, it goes on from there.
    s.recordPlay('slow-train-home', now.pct, 'nearly', true, now.way);
    expect(useGuitar.getState().plays['slow-train-home'].small ?? []).not.toContain('G');
    expect(place()).toEqual(now);
  });

  it('can be left out altogether', () => {
    setHeld(null);
    expect(isSmall('G')).toBe(false);
  });
});
