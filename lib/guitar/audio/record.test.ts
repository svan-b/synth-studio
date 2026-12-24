import { describe, expect, it } from 'vitest';
import type { RecordMap } from '../content/types';
import { Ending, LONGEST_S } from '../ear/ending';
import { parseScore, sliceScore } from '../music/score';
import { Reel, loudness, pitchTo440, spanOf, stepAt, wavOf } from './record';
import { Stretcher, type Sound } from './stretch';

const RATE = 24000;

/** A tone with a click every half second. */
function tone(seconds: number, hz = 220): Sound {
  const n = Math.round(seconds * RATE);
  const ch = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    const since = t % 0.5;
    ch[i] = Math.round(6000 * Math.sin(2 * Math.PI * hz * t) + (since < 0.02 ? 14000 * Math.exp(-since * 300) * Math.sin(2 * Math.PI * 2400 * since) : 0));
  }
  return { rate: RATE, channels: [ch] };
}

/** Eight bars of four at 120, starting one second in. */
const map: RecordMap = { beats: Array.from({ length: 32 }, (_, i) => 1000 + i * 500), end: 17000, tuning: 440, key: 0, kept: true };

describe('a record, helping by helping', () => {
  const lay = (speed: number, loop = false, helpings = 1000) => {
    const reel = new Reel(new Stretcher(tone(6)), { from: 1, to: 4, speed, loop });
    const out: { place: number; n: number; last: boolean }[] = [];
    for (let i = 0; i < helpings; i++) {
      const h = reel.next(4800);
      if (!h) break;
      out.push({ place: h.place, n: h.sound[0].length, last: h.last });
    }
    return out;
  };

  it('runs from one place to the other, and lasts as long as its speed says', () => {
    for (const speed of [1, 0.75, 0.6]) {
      const all = lay(speed);
      expect(all[0].place).toBe(1);
      expect(all[all.length - 1].last).toBe(true);
      expect(all.reduce((a, h) => a + h.n, 0) / RATE).toBeCloseTo(3 / speed, 2);
    }
  });

  it('comes round again when it is asked to, with nothing lost at the join', () => {
    const all = lay(1, true, 40);
    expect(all).toHaveLength(40);
    expect(all.some((h) => h.last)).toBe(false);
    expect(all.filter((h) => h.place === 1).length).toBeGreaterThan(1);
  });
});

describe('a record against the guitar', () => {
  it('is brought to concert pitch when it is a little out, and left alone when it is not', () => {
    expect(pitchTo440(440)).toBe(1);
    expect(pitchTo440(440.3)).toBe(1);
    expect(pitchTo440(434)).toBeCloseTo(440 / 434, 6);
    expect(pitchTo440(446)).toBeCloseTo(440 / 446, 6);
  });

  it('knows how loud it is', () => {
    expect(loudness(tone(4))).toBeGreaterThan(0.1);
    expect(loudness(tone(4))).toBeLessThan(0.2);
    expect(loudness({ rate: RATE, channels: [new Int16Array(RATE)] })).toBe(0);
  });

  it('is written as a sound file that says what is in it', async () => {
    const blob = wavOf(new Float32Array([0, 0.5, -0.5, 2]), 24000);
    const view = new DataView(await blob.arrayBuffer());
    expect(blob.type).toBe('audio/wav');
    expect(view.byteLength).toBe(52);
    expect(view.getUint32(24, true)).toBe(24000);
    expect([0, 1, 2, 3].map((i) => view.getInt16(44 + i * 2, true))).toEqual([0, 16384, -16383, 32767]);
  });
});

describe('a chart following a record', () => {
  const score = parseScore({ chart: 'G | C | D | G | G | C | D | G', time: [4, 4], tempo: 120, strum: 'D.D.D.D.' });

  it('begins on the first bar and lets the last chord ring', () => {
    const s = spanOf(map, score, 30);
    expect(s.from).toBeCloseTo(1, 6);
    expect(s.whole).toBe(true);
    expect(s.to).toBeCloseTo(23, 6);
    expect(s.beat).toBeCloseTo(0.5, 6);
    // Never past the end of the recording.
    expect(spanOf(map, score, 18.5).to).toBeCloseTo(18.5, 6);
  });

  it('finds a part in the middle of the song', () => {
    const s = spanOf(map, sliceScore(score, 2, 3), 30);
    expect(s.first).toBe(8);
    expect(s.from).toBeCloseTo(5, 6);
    expect(s.whole).toBe(false);
    // One beat more than the two bars, to die away in.
    expect(s.to).toBeCloseTo(9.5, 6);
  });

  it('knows which strum is due', () => {
    const starts = [0, 1, 2, 3];
    expect(stepAt(starts, -0.1)).toBe(-1);
    expect(stepAt(starts, 0)).toBe(0);
    expect(stepAt(starts, 2.9)).toBe(2);
    expect(stepAt(starts, 50)).toBe(3);
  });
});

describe('knowing when a song in the room is over', () => {
  const play = (level: (s: number) => number, until: number): number | null => {
    const e = new Ending();
    for (let i = 0; i < until * 10; i++) if (e.feed(level(i / 10), i / 10)) return i / 10;
    return null;
  };

  it('stops some seconds after the music does', () => {
    const at = play((s) => (s < 90 ? -22 + 3 * Math.sin(s) : -68), 200);
    expect(at).toBeGreaterThan(93);
    expect(at).toBeLessThan(95);
  });

  it('stops in a room with a hum of its own', () => {
    const at = play((s) => (s < 90 ? -30 + 3 * Math.sin(s) : -46 + 2 * Math.sin(s * 9)), 200);
    expect(at).toBeGreaterThan(93);
    expect(at).toBeLessThan(97);
  });

  it('waits through a quiet verse and a short stop', () => {
    expect(play((s) => (s > 40 && s < 60 ? -40 + 4 * Math.sin(s * 7) : s > 70 && s < 72.5 ? -75 : -22 + 3 * Math.sin(s * 5)), 120)).toBeNull();
  });

  it('does not wait for ever', () => {
    expect(play(() => -20, LONGEST_S + 10)).toBe(LONGEST_S);
  });
});
