/**
 * What the ear makes of a chord that is strummed again while it still rings,
 * of a strum so slow that its strings can be told apart, and of a knock on the
 * guitar. Played in the pretend room of `player.ts`, where a string that is
 * struck again stops what was still ringing on it.
 */

import { describe, expect, it } from 'vitest';
import { strumTiming } from '../audio/synth';
import { MARGIN, OTHER_MARGIN, judgeStrike, strummedAcross, type ChordVerdict } from '../dsp/chordmatch';
import { GuitarTracker, type Strike } from '../dsp/tracker';
import { chordPitchClasses, easyShape, playedStrings, shapeFor, shapeMidis } from '../music/chords';
import { OPEN_MIDI, STRINGS } from '../music/theory';
import { BLOCK, RATE, Room } from './player';

const CHORDS = ['Em', 'G', 'C', 'D', 'A', 'E', 'Am', 'D7', 'A7'];

interface Strum {
  at: number;
  chord: string;
  /** Midi numbers with the string each is on. */
  strings: Array<[number, number]>;
  up?: boolean;
  /** Seconds from one string to the next. */
  spread?: number;
  velocity?: number;
}

interface Heard {
  strikes: Strike[];
  /** The notes named by themselves within a moment of this time. */
  named: (time: number) => Set<number>;
}

const whole = (chord: string): Array<[number, number]> => {
  const shape = shapeFor(chord);
  const strings = playedStrings(shape);
  return shapeMidis(shape).map((m, i) => [m, strings[i]]);
};

/** The strums as the ear hears them. `noise` adds some other sound to a block that begins at this sample. */
function hear(strums: Strum[], far: boolean, asked: (s: Strum) => number[], room: number, noise?: (buf: Float32Array, from: number) => void): Heard {
  const air = new Room(3, far);
  const tracker = new GuitarTracker(RATE);
  tracker.room = room;
  const strikes: Strike[] = [];
  tracker.onStrike = (s) => strikes.push(s);
  const notes: Array<{ midi: number; time: number }> = [];
  const until = strums[strums.length - 1].at + 1.5;
  let next = 0;
  for (let from = 0; from < until * RATE; from += BLOCK) {
    while (next < strums.length && strums[next].at <= from / RATE + 0.1) {
      const s = strums[next];
      const on = new Map(s.strings);
      const midis = s.strings.map(([m]) => m).sort((a, b) => a - b);
      for (const x of strumTiming(midis, s.up ? 'up' : 'down', s.velocity ?? 0.75, s.spread ?? 0.007, next + 1)) air.play(x.midi, on.get(x.midi)!, s.at + x.offset, x.velocity);
      tracker.expected = new Set(asked(s));
      next++;
    }
    const buf = air.read(from);
    noise?.(buf, from);
    for (const d of tracker.process(buf, from / RATE)) notes.push({ midi: d.midi, time: d.time });
  }
  return { strikes, named: (time) => new Set(notes.filter((n) => Math.abs(n.time - time) < 0.08).map((n) => n.midi)) };
}

const pcsOf = (chord: string, margin?: number) => ({ symbol: chord, pcs: chordPitchClasses(chord), margin });

/** Every other chord there is, one of them as the chord just left. */
const around = (chord: string, left = 0) => {
  const others = CHORDS.filter((c) => c !== chord);
  return others.map((c, i) => pcsOf(c, i === left % others.length ? MARGIN : OTHER_MARGIN));
};

describe('a chord strummed again while it rings', () => {
  /** Each chord a dozen times, down and up, now firmer and now softer. */
  const over = (gap: number): Strum[] =>
    CHORDS.flatMap((chord, i) => Array.from({ length: 12 }, (_, k) => ({ at: 0.5 + (12 * i + k) * gap, chord, strings: whole(chord), up: k % 2 === 1, velocity: 0.55 + 0.06 * (k % 6) })));

  it.each([
    [0.45, false],
    [0.75, false],
    [0.75, true],
  ])('is known for what it is, and never called another (every %f s, far away: %s)', (gap, far) => {
    const strums = over(gap);
    const { strikes } = hear(strums, far, (s) => s.strings.map(([m]) => m), gap);
    let right = 0;
    let heard = 0;
    const called: string[] = [];
    strums.forEach((s, i) => {
      const hit = strikes.find((x) => Math.abs(x.time - s.at) < 0.08);
      if (!hit) return;
      heard++;
      const v = judgeStrike(hit, chordPitchClasses(s.chord), around(s.chord, i));
      if (v.ok) right++;
      if (v.heard) called.push(`${s.chord} as ${v.heard}`);
    });
    expect(heard).toBeGreaterThanOrEqual(strums.length - 1);
    expect(called).toEqual([]);
    expect(right / heard).toBeGreaterThanOrEqual(0.98);
  });

  it.each([false, true])('does not pass for the next one (far away: %s)', (far) => {
    const after = (chord: string) => CHORDS[(CHORDS.indexOf(chord) + 1) % 9];
    const strums = over(0.75);
    const { strikes } = hear(strums, far, (s) => whole(after(s.chord)).map(([m]) => m), 0.75);
    let passed = 0;
    for (const s of strums) {
      const hit = strikes.find((x) => Math.abs(x.time - s.at) < 0.07);
      if (hit && judgeStrike(hit, chordPitchClasses(after(s.chord)), [pcsOf(s.chord, MARGIN)]).ok) passed++;
    }
    expect(passed / strums.length).toBeLessThanOrEqual(0.06);
  });

  it.each([
    ['soft', 0.2],
    ['firm', 0.3],
  ])('is not what a %s knock on the guitar is, and nor is another chord', (_, level) => {
    const order = [...CHORDS, ...CHORDS];
    const once: Strum[] = order.map((chord, i) => ({ at: 1 + i * 2.2, chord, strings: whole(chord) }));
    const knocks = once.map((s, i) => s.at + 0.6 + 0.05 * i);
    const { strikes } = hear(once, false, (s) => s.strings.map(([m]) => m), Infinity, (buf, from) => {
      for (let i = 0; i < buf.length; i++)
        for (const t of knocks) {
          const u = (from + i) / RATE - t;
          if (u < 0 || u > 0.4) continue;
          const body = 0.8 * Math.exp(-u / 0.05) * Math.sin(2 * Math.PI * 108 * u) + 0.6 * Math.exp(-u / 0.035) * Math.sin(2 * Math.PI * 203 * u) + 0.4 * Math.exp(-u / 0.02) * Math.sin(2 * Math.PI * 395 * u);
          buf[i] += level * body * Math.min(1, u / 0.0007);
        }
    });
    const verdicts: ChordVerdict[] = [];
    knocks.forEach((t, i) => {
      const hit = strikes.find((x) => Math.abs(x.time - t) < 0.07);
      if (hit) verdicts.push(judgeStrike(hit, chordPitchClasses(order[i]), around(order[i], i)));
    });
    expect(verdicts.length).toBeGreaterThan(9);
    expect(verdicts.filter((v) => v.heard)).toHaveLength(0);
    expect(verdicts.filter((v) => v.ok).length).toBeLessThanOrEqual(2);
    expect(verdicts.some((v) => v.noise)).toBe(true);
  });
});

describe('a small chord strummed slowly across all six strings', () => {
  const small = (chord: string) => easyShape(chord)!;
  const open = (chord: string): Array<[number, number]> => STRINGS.map((s, i) => [OPEN_MIDI[s] + (small(chord).frets[i] ?? 0), s]);
  const fingers = (chord: string) => STRINGS.flatMap((s, i) => ((small(chord).frets[i] ?? 0) > 0 ? [OPEN_MIDI[s] + (small(chord).frets[i] as number)] : []));
  const leftOut = (chord: string) => STRINGS.slice(0, small(chord).frets.findIndex((f) => f !== null)).map((s) => OPEN_MIDI[s]);
  const order = ['G', 'C', 'Em', 'D', 'G', 'Am', 'E', 'A', 'C', 'G', 'D', 'Em'];
  const strums: Strum[] = order.flatMap((chord, i) => [0, 1, 2].map((k) => ({ at: 0.5 + (3 * i + k) * 1.3, chord, strings: open(chord), spread: 0.026 })));

  const taken = (room: number, far: boolean) => {
    const { strikes, named } = hear(strums, far, (s) => shapeMidis(small(s.chord)), room);
    let ok = 0;
    strums.forEach((s, i) => {
      const hit = strikes.find((x) => Math.abs(x.time - s.at) < 0.09);
      if (!hit) return;
      const before = order[Math.floor(i / 3) - 1];
      const pcs = chordPitchClasses(s.chord);
      const own = shapeMidis(small(s.chord));
      const v = judgeStrike(hit, pcs, before ? [pcsOf(before, MARGIN)] : []);
      if (v.ok || strummedAcross({ chroma: hit.chroma, pcs, leftOut: leftOut(s.chord), fingers: fingers(s.chord), before: before ? fingers(before).filter((m) => !own.includes(m)) : [], named: named(hit.time) })) ok++;
    });
    return ok / strums.length;
  };

  it.each([false, true])('is looked at once the last string has sounded, where the music leaves room (far away: %s)', (far) => {
    const waited = taken(Infinity, far);
    expect(waited).toBeGreaterThanOrEqual(0.94);
    expect(waited).toBeGreaterThan(taken(0, far));
  });
});
