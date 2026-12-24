import { afterEach, describe, expect, it, vi } from 'vitest';
import { changeSteps, parseScore } from '../music/score';
import { guitar } from './engine';
import { playStep } from './transport';

describe('the app’s own guitar over a capo', () => {
  afterEach(() => vi.restoreAllMocks());

  const strummed = (capo?: number) => {
    const heard: number[][] = [];
    vi.spyOn(guitar, 'strum').mockImplementation((notes) => {
      heard.push(notes.map((n) => n.midi));
      return 0;
    });
    const score = parseScore({ chart: 'G | Em', time: [4, 4], tempo: 90, strum: 'D...U...', capo });
    for (const s of score.steps) playStep(s, 0, 0.5);
    return { heard, score };
  };

  it('strums as much higher as the band plays', () => {
    const open = strummed().heard;
    const up = strummed(3).heard;
    expect(up).toEqual(open.map((notes) => notes.map((m) => m + 3)));
  });

  it('asks for the notes the guitar will give', () => {
    const { score } = strummed(2);
    for (const s of score.steps) expect([...s.strum!.midis].sort((a, b) => a - b)[0]).toBeGreaterThanOrEqual(42);
    const plain = changeSteps(parseScore({ chart: 'G | Em', time: [4, 4], tempo: 90, strum: 'D...U...' }));
    expect(changeSteps(score).map((s) => s.strum!.midis)).toEqual(plain.map((s) => s.strum!.midis.map((m) => m + 2)));
  });
});
