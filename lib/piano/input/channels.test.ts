import { describe, expect, it } from 'vitest';
import { KeyChannels } from './channels';

/** Notes on these channels, counted from one as the makers do, a third of a second apart. Gives back which were taken for the learner's. */
function play(channels: number[], setUp: number[][] = [], keys = new KeyChannels()): number[] {
  return channels.filter((c, i) => {
    const at = i * 333;
    for (const [status, d1, d2] of setUp) keys.isTheirs(status | (c - 1), d1, d2, at);
    const on = keys.isTheirs(0x90 | (c - 1), 60 + i, 80, at + 2);
    const off = keys.isTheirs(0x80 | (c - 1), 60 + i, 0, at + 200);
    // A key that was heard going down is heard coming up, and one that was not is not.
    expect(off).toBe(on);
    return on;
  });
}

/** All the channels for single notes, one after the other, beginning with this one. */
const round = (first: number) => Array.from({ length: 30 }, (_, i) => 2 + ((first - 2 + i) % 15));

describe('the channels of a keyboard', () => {
  it('leaves out drums and an accompaniment, and hears both hands of a split and a second voice', () => {
    expect(play([10, 1, 2, 3, 9, 10, 11, 12, 13, 14, 15, 16, 1])).toEqual([1, 2, 3, 1]);
  });

  it('hears a piano on whatever single channel it was set to', () => {
    for (let c = 1; c <= 16; c++) if (c !== 10) expect(play([c, c, c])).toEqual([c, c, c]);
  });

  it('hears every note of a keyboard that gives each key a channel of its own', () => {
    // The standard has a channel's bend, timbre and pressure set just before its note. A keyboard may leave out what it does not have.
    const all = [[0xe0, 0, 64], [0xb0, 74, 64], [0xd0, 0, 0]];
    for (const setUp of [all, [all[0]], [all[2]]]) for (let first = 2; first <= 16; first++) expect(play(round(first), setUp)).toEqual(round(first));
    // One that sets nothing up is known by the channels it goes through.
    expect(play(round(2))).toEqual(round(2));
  });

  it('is not misled by an accompaniment that bends its notes while they sound', () => {
    const keys = new KeyChannels();
    keys.isTheirs(0x90, 60, 80, 0);
    keys.isTheirs(0xea, 0, 70, 1000);
    expect(keys.isTheirs(0x9a, 40, 80, 1200)).toBe(false);
  });

  it('takes a pedal from the learner only where the keys are', () => {
    const keys = new KeyChannels();
    expect(keys.isTheirs(0xbb, 64, 127, 0)).toBe(true);
    keys.isTheirs(0x90, 60, 80, 10);
    expect(keys.isTheirs(0xb0, 64, 127, 20)).toBe(true);
    expect(keys.isTheirs(0xbb, 64, 127, 30)).toBe(false);
  });
});
