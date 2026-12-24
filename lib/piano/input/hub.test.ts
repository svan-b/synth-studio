import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FULL_PIANO, input, isRemoteKey, type RemoteAction } from './hub';
import { emitNoteOff, emitNoteOn } from './bus';

describe('the two end keys of a small piano', () => {
  let heard: RemoteAction[] = [];
  let ends: Array<{ highKey: number; lowKey: number }> = [];
  let offs: Array<() => void> = [];
  let clock = 0;
  /** One press of a key on the piano, long enough after the last to count as a wish of its own. */
  const press = (key: number) => {
    vi.advanceTimersByTime(500);
    emitNoteOn(key, 0.6, performance.now() / 1000, 'midi');
    emitNoteOff(key, performance.now() / 1000, 'midi');
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
    // The pretended clock begins again with each test, and the app remembers when it last turned a page.
    vi.advanceTimersByTime((clock += 60_000));
    // A keyboard of 61 keys, two octaves short at the bottom and one at the top.
    input.highKey = 96;
    input.lowKey = 36;
    heard = [];
    ends = [];
    offs = [input.remote.subscribe((a) => heard.push(a)), input.ends.subscribe((e) => ends.push(e))];
  });
  afterEach(() => {
    offs.forEach((off) => off());
    input.playing(null);
    input.expect(null);
    input.remoteKeys = true;
    input.highKey = FULL_PIANO.high;
    input.lowKey = FULL_PIANO.low;
    vi.useRealTimers();
  });

  it('turn the pages, and the keys between them do not', () => {
    press(96);
    press(36);
    press(60);
    expect(heard).toEqual(['primary', 'secondary']);
    expect(isRemoteKey(108)).toBe(false);
  });

  it('are notes like any other in music that has them', () => {
    input.playing(new Set([36, 43, 60]));
    press(36);
    expect(heard).toEqual([]);
    // The other end is not in this music, so it is still there to go on with.
    press(96);
    expect(heard).toEqual(['primary']);
    input.playing(null);
    input.expect([36]);
    press(36);
    expect(heard).toEqual(['primary']);
    input.expect(null);
    press(36);
    expect(heard).toEqual(['primary', 'secondary']);
  });

  it('move outwards when a key beyond them is played, which turns no page by itself', () => {
    press(108);
    expect(heard).toEqual([]);
    expect(ends).toEqual([{ highKey: 108, lowKey: 36 }]);
    press(96);
    expect(heard).toEqual([]);
    press(108);
    expect(heard).toEqual(['primary']);
  });

  it('do nothing when they are switched off, or on the picture of the piano', () => {
    input.remoteKeys = false;
    press(96);
    input.remoteKeys = true;
    vi.advanceTimersByTime(500);
    emitNoteOn(96, 0.6, performance.now() / 1000, 'touch');
    expect(heard).toEqual([]);
  });
});
