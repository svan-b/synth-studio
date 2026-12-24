import { describe, expect, it } from 'vitest';
import type { Take } from '../engine/flow';
import { parseScore } from '../music/score';
import { playbackSeconds, playbackTimes, stepsReached } from './replay';

const take = (bpm: number, notes: Array<[number, number, number, number]>): Take => ({ bpm, lead: 0.3, notes, pedal: [], seconds: 10 });

describe('playing a take back', () => {
  it('keeps the timing of a take made with a beat exactly', () => {
    const t = take(80, [
      [60, 0.3, 0.5, 0.6],
      [62, 4.3, 0.5, 0.6],
      [64, 4.8, 0.5, 0.6],
    ]);
    expect(playbackTimes(t)).toEqual([0.3, 4.3, 4.8]);
    expect(playbackSeconds(t)).toBeCloseTo(5.3, 5);
  });

  it('shortens long pauses when the music waited, and keeps the rest', () => {
    // A note, a quick second note, then five seconds of searching, then two more.
    const t = take(0, [
      [60, 0, 0.4, 0.6],
      [62, 0.5, 0.4, 0.6],
      [64, 5.5, 0.4, 0.6],
      [65, 6.1, 0.4, 0.6],
    ]);
    const times = playbackTimes(t);
    expect(times[0]).toBe(0);
    expect(times[1]).toBe(0.5);
    expect(times[2]).toBeCloseTo(1.9, 5);
    expect(times[3] - times[2]).toBeCloseTo(0.6, 5);
  });

  it('counts the notes the app played with the learner, so that a rest filled by them is not cut short', () => {
    const alone = take(0, [
      [48, 0, 0.9, 0.6],
      [55, 4, 0.9, 0.6],
    ]);
    expect(playbackTimes(alone)[1]).toBeCloseTo(1.4, 5);
    const together: Take = {
      ...alone,
      with: [
        [64, 1, 0.9, 0.5],
        [67, 2, 0.9, 0.5],
        [72, 3, 0.9, 0.5],
        [76, 5, 2, 0.5],
      ],
    };
    expect(playbackTimes(together)).toEqual([0, 4]);
    // It lasts until the last of them has sounded.
    expect(playbackSeconds(together)).toBeCloseTo(7, 5);
  });

  it('copes with keys recorded out of order, as when a chord is rolled', () => {
    const t = take(0, [
      [64, 0.02, 0.5, 0.6],
      [60, 0, 0.5, 0.6],
      [67, 0.04, 0.5, 0.6],
    ]);
    expect(playbackTimes(t)).toEqual([0.02, 0, 0.04]);
  });
});

describe('the players under a take without a beat', () => {
  const score = parseScore({ rh: 'E4q D4q C4h | C4+E4h D4h' });

  it('finds where the learner reached each step, past wrong keys and rolled chords', () => {
    const t = take(0, [
      [64, 0, 0.4, 0.6],
      [65, 0.9, 0.2, 0.6], // a slip
      [62, 1.2, 0.4, 0.6],
      [60, 2.5, 0.8, 0.6],
      [64, 4.03, 0.8, 0.6],
      [60, 4, 0.8, 0.6],
      [62, 6, 0.8, 0.6],
    ]);
    expect(stepsReached(t, score.steps)).toEqual([
      { note: 0, beat: 0 },
      { note: 2, beat: 1 },
      { note: 3, beat: 2 },
      { note: 5, beat: 4 },
      { note: 6, beat: 6 },
    ]);
  });
});
