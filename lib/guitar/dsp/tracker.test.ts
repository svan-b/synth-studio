/**
 * The listening chain on synthesised guitar: strums and notes made by the
 * app's own string model, with a guitar body, a little room noise, and the
 * metronome. The real test is against recordings (tracker.eval.test.ts).
 * This one keeps the chain from breaking.
 */

import { describe, expect, it } from 'vitest';
import { CLICK_FREQS, CLICK_HZ } from '../audio/click';
import { applyBody, pluck, strumTiming } from '../audio/synth';
import { chordPitchClasses, easyShape, shapeFor, shapeMidis } from '../music/chords';
import { OPEN_MIDI, STRINGS } from '../music/theory';
import { mulberry32 } from '../util/emitter';
import { judgeChord, strummedAcross } from './chordmatch';
import { GuitarTracker, type Detected, type Ringing, type Strike } from './tracker';

const RATE = 44100;

interface Sound {
  at: number;
  midis: number[];
  dir?: 'down' | 'up';
}

interface Room {
  noiseDb?: number;
  clicks?: number[];
  /** The peak of each click. Where the iPad hears it, the click is far louder than the guitar. */
  clickPeak?: number;
  /** How much more quietly than in the studio the guitar is heard, as from an iPad an arm's length away. */
  gainDb?: number;
  /** The small microphone's low cut. */
  lowCutHz?: number;
  velocity?: (i: number) => number;
}

function render(sounds: Sound[], seconds: number, opts: Room = {}): Float32Array {
  const out = new Float32Array(Math.round(seconds * RATE));
  sounds.forEach((s, k) => {
    const v = opts.velocity?.(k) ?? 0.75;
    const timing = s.midis.length > 1 ? strumTiming(s.midis, s.dir ?? 'down', v, 0.012, Math.round(s.at * 100)) : [{ midi: s.midis[0], offset: 0, velocity: v }];
    for (const t of timing) {
      const note = pluck(t.midi, RATE, { velocity: t.velocity, seconds: Math.min(2.5, seconds - s.at - t.offset), seed: t.midi + Math.round(s.at * 1000) });
      const start = Math.round((s.at + t.offset) * RATE);
      for (let i = 0; i < note.length && start + i < out.length; i++) out[start + i] += note[i] * 0.5;
    }
  });
  applyBody(out, RATE);
  if (opts.gainDb) {
    const g = Math.pow(10, opts.gainDb / 20);
    for (let i = 0; i < out.length; i++) out[i] *= g;
  }
  if (opts.lowCutHz) {
    // Two second order high passes.
    for (let pass = 0; pass < 2; pass++) {
      const w = (2 * Math.PI * opts.lowCutHz) / RATE;
      const alpha = Math.sin(w) / Math.SQRT2;
      const cw = Math.cos(w);
      const a0 = 1 + alpha;
      const [b0, b1, b2, a1, a2] = [(1 + cw) / 2 / a0, -(1 + cw) / a0, (1 + cw) / 2 / a0, (-2 * cw) / a0, (1 - alpha) / a0];
      let [x1, x2, y1, y2] = [0, 0, 0, 0];
      for (let i = 0; i < out.length; i++) {
        const x = out[i];
        const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
        x2 = x1;
        x1 = x;
        y2 = y1;
        y1 = y;
        out[i] = y;
      }
    }
  }
  for (const at of opts.clicks ?? []) {
    const start = Math.round(at * RATE);
    for (let i = 0; i < 0.05 * RATE && start + i < out.length; i++) out[start + i] += (opts.clickPeak ?? 0.3) * Math.exp(-i / (0.012 * RATE)) * Math.sin((2 * Math.PI * CLICK_HZ.beat * i) / RATE);
  }
  const rnd = mulberry32(5);
  const noise = Math.pow(10, (opts.noiseDb ?? -50) / 20);
  for (let i = 0; i < out.length; i++) out[i] += (rnd() * 2 - 1) * noise;
  return out;
}

function listen(audio: Float32Array, expected?: (t: number) => number[] | null, clicks = false, gain?: number, clickActive = false): { notes: Detected[]; strikes: Strike[] } {
  const tracker = new GuitarTracker(RATE);
  if (gain !== undefined) tracker.gain = gain;
  if (clicks) tracker.clicks = CLICK_FREQS;
  tracker.clickActive = clickActive;
  const strikes: Strike[] = [];
  tracker.onStrike = (s) => strikes.push(s);
  const notes: Detected[] = [];
  for (let i = 0; i + 1024 <= audio.length; i += 1024) {
    const t = i / RATE;
    if (expected) {
      const e = expected(t);
      tracker.expected = e ? new Set(e) : null;
    }
    notes.push(...tracker.process(audio.subarray(i, i + 1024), t));
  }
  return { notes, strikes };
}

const CHORDS = ['Em', 'G', 'C', 'D', 'A', 'E', 'Am', 'D7', 'A7'];

describe('the listening chain on synthesised guitar', () => {
  it('hears each strum of a chord progression once, on time', () => {
    const seq = ['G', 'C', 'D', 'G', 'Em', 'Am', 'D', 'G'];
    const sounds = seq.map((c, i) => ({ at: 0.5 + i * 0.9, midis: shapeMidis(shapeFor(c)) }));
    const { strikes } = listen(render(sounds, 8.5));
    expect(strikes).toHaveLength(seq.length);
    strikes.forEach((s, i) => expect(Math.abs(s.time - sounds[i].at)).toBeLessThan(0.03));
  });

  it('tells each open chord from the chord before it', () => {
    let right = 0;
    let wrongPassed = 0;
    let n = 0;
    const order = [...CHORDS, ...CHORDS.slice().reverse()];
    const sounds = order.map((c, i) => ({ at: 0.5 + i * 1.1, midis: shapeMidis(shapeFor(c)) }));
    const { strikes } = listen(render(sounds, 0.5 + order.length * 1.1 + 1.5));
    expect(strikes.length).toBe(order.length);
    strikes.forEach((s, i) => {
      if (i === 0) return;
      n++;
      const want = order[i];
      const before = order[i - 1];
      const others = CHORDS.filter((c) => c !== want).map((c) => ({ symbol: c, pcs: chordPitchClasses(c) }));
      if (judgeChord(s.chroma, chordPitchClasses(want), [{ symbol: before, pcs: chordPitchClasses(before) }]).ok) right++;
      // Judged as the chord before it, which is the usual mistake, it should not pass.
      if (judgeChord(s.chroma, chordPitchClasses(before), [{ symbol: want, pcs: chordPitchClasses(want) }, ...others.filter((o) => o.symbol !== before)]).ok) wrongPassed++;
    });
    expect(right / n).toBeGreaterThanOrEqual(0.9);
    expect(wrongPassed / n).toBeLessThanOrEqual(0.1);
  });

  it('does not hear a chord as its seventh', () => {
    const pairs: Array<[string, string]> = [
      ['A', 'A7'],
      ['E', 'E7'],
      ['D', 'D7'],
      ['G', 'G7'],
      ['C', 'C7'],
    ];
    const order = pairs.flatMap(([plain, seventh]) => [plain, seventh]);
    const sounds = order.map((c, i) => ({ at: 0.5 + i * 1.2, midis: shapeMidis(shapeFor(c)) }));
    const { strikes } = listen(render(sounds, 0.5 + order.length * 1.2 + 1.5));
    expect(strikes.length).toBe(order.length);
    pairs.forEach(([plain, seventh], k) => {
      // The plain chord, asked for, with its seventh as the likely mistake, passes.
      expect(judgeChord(strikes[2 * k].chroma, chordPitchClasses(plain), [{ symbol: seventh, pcs: chordPitchClasses(seventh) }]).ok).toBe(true);
      // And the seventh, asked for after the plain chord, passes too.
      expect(judgeChord(strikes[2 * k + 1].chroma, chordPitchClasses(seventh), [{ symbol: plain, pcs: chordPitchClasses(plain) }]).ok).toBe(true);
    });
  });

  it('knows a chord held small when the strum runs across all six strings', () => {
    const order = ['G', 'C', 'Em', 'D', 'G', 'Am', 'E', 'A', 'C', 'G', 'D', 'Em'];
    const small = (c: string) => easyShape(c)!;
    const open = (c: string) => STRINGS.map((s, i) => OPEN_MIDI[s] + (small(c).frets[i] ?? 0));
    const fingers = (c: string) => STRINGS.flatMap((s, i) => ((small(c).frets[i] ?? 0) > 0 ? [OPEN_MIDI[s] + (small(c).frets[i] as number)] : []));
    const leftOut = (c: string) => STRINGS.slice(0, small(c).frets.findIndex((f) => f !== null)).map((s) => OPEN_MIDI[s]);
    const at = (i: number) => 0.6 + i * 1.2;
    const sounds = order.map((c, i) => ({ at: at(i), midis: open(c) }));
    const audio = render(sounds, at(order.length) + 1, { gainDb: -30, lowCutHz: 120, noiseDb: -80 });
    /** Every strum, judged as the chord `want` names, with `before` the one just left. */
    const taken = (want: (i: number) => string, before: (i: number) => string) => {
      const { notes, strikes } = listen(audio, (t) => {
        const i = Math.round((t - 0.9) / 1.2);
        return i >= 0 && i < order.length ? shapeMidis(small(want(i))) : null;
      });
      return order.filter((_, i) => {
        const s = strikes.find((x) => Math.abs(x.time - at(i)) < 0.07);
        if (!s || i === 0) return false;
        const [w, b] = [want(i), before(i)];
        const named = new Set(notes.filter((n) => Math.abs(n.time - s.time) < 0.08).map((n) => n.midi));
        const own = shapeMidis(small(w));
        return judgeChord(s.chroma, chordPitchClasses(w), [{ symbol: b, pcs: chordPitchClasses(b) }]).ok || strummedAcross({ chroma: s.chroma, pcs: chordPitchClasses(w), leftOut: leftOut(w), fingers: fingers(w), before: fingers(b).filter((m) => !own.includes(m)), named });
      }).length;
    };
    const n = order.length - 1;
    expect(taken((i) => order[i], (i) => order[i - 1] ?? 'G') / n).toBeGreaterThanOrEqual(0.9);
    // The next chord asked for while this one is still held.
    expect(taken((i) => order[(i + 1) % order.length], (i) => order[i]) / n).toBeLessThanOrEqual(0.4);
  });

  it('hears a melody note by note when it knows what comes next', () => {
    const tune = [64, 62, 60, 62, 64, 64, 64, 62, 62, 62, 64, 67, 67];
    const sounds = tune.map((m, i) => ({ at: 0.4 + i * 0.5, midis: [m] }));
    const { notes } = listen(render(sounds, 0.4 + tune.length * 0.5 + 1), (t) => {
      const i = Math.round((t - 0.4) / 0.5);
      return tune.slice(Math.max(0, i - 1), i + 2);
    });
    let hit = 0;
    sounds.forEach((s) => {
      if (notes.some((d) => d.midi === s.midis[0] && Math.abs(d.time - s.at) < 0.06)) hit++;
    });
    expect(hit / tune.length).toBeGreaterThanOrEqual(0.9);
  });

  it('does not take the metronome for a strum', () => {
    const clicks = [0.5, 1.2, 1.9, 2.6, 3.3, 4.0];
    const sounds = [{ at: 1.2, midis: shapeMidis(shapeFor('Em')) }];
    const { strikes } = listen(render(sounds, 5, { clicks }), undefined, true);
    expect(strikes).toHaveLength(1);
    // A strum crosses six strings in about a twentieth of a second. Its time is somewhere in that.
    expect(Math.abs(strikes[0].time - 1.2)).toBeLessThan(0.06);
  });

  describe('as an iPad hears it, an arm\'s length away', () => {
    // Thirty decibels quieter than in the studio, through a small microphone with little below 120 Hz, over the hiss of a room.
    const far: Room = { gainDb: -30, lowCutHz: 120, noiseDb: -80 };
    // A beginner strums and plucks unevenly, some softly.
    const uneven = (i: number) => [0.75, 0.45, 0.6, 0.35, 0.8, 0.5][i % 6];

    it('hears soft and firm strums alike, and tells the chords apart', () => {
      const seq = ['G', 'C', 'D', 'G', 'Em', 'C', 'D', 'G', 'Am', 'E', 'A', 'D'];
      const sounds = seq.map((c, i) => ({ at: 0.6 + i * 1.2, midis: shapeMidis(shapeFor(c)) }));
      // He has just sat down: the gain starts where it was left last time, when he played louder.
      const { strikes } = listen(render(sounds, 0.6 + seq.length * 1.2 + 1.5, { ...far, velocity: uneven }), undefined, false, 2);
      const heard = sounds.map((s) => strikes.find((x) => Math.abs(x.time - s.at) < 0.06));
      expect(heard.filter(Boolean).length).toBeGreaterThanOrEqual(seq.length - 1);
      expect(strikes.length).toBeLessThanOrEqual(seq.length + 1);
      let right = 0;
      let wrong = 0;
      heard.forEach((s, i) => {
        if (!s || i === 0) return;
        const want = seq[i];
        const before = seq[i - 1];
        if (judgeChord(s.chroma, chordPitchClasses(want), [{ symbol: before, pcs: chordPitchClasses(before) }]).ok) right++;
        if (judgeChord(s.chroma, chordPitchClasses(before), [{ symbol: want, pcs: chordPitchClasses(want) }]).ok) wrong++;
      });
      expect(right).toBeGreaterThanOrEqual(seq.length - 3);
      expect(wrong).toBeLessThanOrEqual(1);
    });

    it('follows a slow melody note by note', () => {
      const tune = [55, 57, 59, 60, 62, 64, 62, 60, 59, 57, 55, 52, 55, 59, 62, 67];
      const sounds = tune.map((m, i) => ({ at: 0.5 + i * 0.7, midis: [m] }));
      const { notes } = listen(render(sounds, 0.5 + tune.length * 0.7 + 1, { ...far, velocity: uneven }), (t) => {
        const i = Math.round((t - 0.5) / 0.7);
        return tune.slice(Math.max(0, i - 1), i + 2);
      }, false, 2);
      const hit = sounds.filter((s) => notes.some((d) => d.midi === s.midis[0] && Math.abs(d.time - s.at) < 0.08)).length;
      expect(hit).toBeGreaterThanOrEqual(tune.length - 1);
    });

    it('hears strums that land on the click, though the click is far louder', () => {
      // The iPad's speaker sits beside its microphone. Four clicks to count in, then he strums on each click, a little early or late.
      const clicks = Array.from({ length: 13 }, (_, i) => i * 1.0);
      const seq = ['G', 'C', 'D', 'G', 'Em', 'C', 'D', 'G'];
      const off = [-0.03, 0.02, 0, 0.04, -0.01, 0.01, -0.02, 0.03];
      const sounds = seq.map((c, i) => ({ at: 4 + i + off[i], midis: shapeMidis(shapeFor(c)) }));
      const audio = render(sounds, 13, { ...far, velocity: uneven, clicks, clickPeak: 0.1 });
      const { strikes } = listen(audio, undefined, true, 2, true);
      const heard = sounds.filter((s) => strikes.some((x) => Math.abs(x.time - s.at) < 0.06)).length;
      expect(heard).toBeGreaterThanOrEqual(seq.length - 1);
      // The count in, clicks alone, is not taken for playing.
      expect(strikes.filter((x) => x.time < 3.9)).toHaveLength(0);
      expect(strikes.length).toBeLessThanOrEqual(seq.length + 1);
    });

    it('does not take the quiet of the room for playing, even as the gain rises', () => {
      const { notes, strikes } = listen(render([], 12, { noiseDb: -78, lowCutHz: 120 }), () => [52, 55, 59, 64]);
      expect(strikes).toHaveLength(0);
      expect(notes).toHaveLength(0);
    });
  });
});

/**
 * On an iPad the microphone is away while the app speaks, and needs a moment
 * to come back. Here one ear hears four strums and closes, and the next one
 * opens a while later.
 */
describe('a chord that is ringing as the ear opens', () => {
  const FAR: Room = { gainDb: -30, lowCutHz: 120, noiseDb: -80 };

  /** `fade` is how long the microphone takes to come up to its full level, in seconds. Before it opens it gives nothing whatever. */
  function across(chord: string, opts: { shut?: number; opens?: number; at?: number[]; room?: Room; fade?: number; openings?: Array<[number, number]> } = {}) {
    const { shut = 4, opens = 7, at = [], room = {}, fade = 0 } = opts;
    const midis = shapeMidis(shapeFor(chord));
    const sounds = [0.5, 1.4, 2.3, 3.2, ...at].map((t) => ({ at: t, midis }));
    const audio = render(sounds, opens + 1.5, room);
    const ringing: Ringing[] = [];
    const strikes: Strike[] = [];
    let before: GuitarTracker | null = null;
    for (const [from, to] of [[0, shut], ...(opts.openings ?? []), [opens, opens + 1]] as Array<[number, number]>) {
      const ear = new GuitarTracker(RATE);
      if (before) {
        ear.gain = before.gain;
        ear.arrive(before.leave());
      }
      ear.expected = new Set(midis);
      ear.onRinging = (x) => ringing.push(x);
      ear.onStrike = (x) => strikes.push(x);
      const open = Math.round(from * RATE);
      const heard = audio.slice(0, Math.round(to * RATE));
      heard.fill(0, 0, open);
      for (let i = 0; i < fade * RATE; i++) heard[open + i] *= i / (fade * RATE);
      for (let i = Math.max(0, open - 2500); i + 1024 <= heard.length; i += 1024) ear.process(heard.subarray(i, i + 1024), i / RATE);
      before = ear;
    }
    return { ringing, strikes: strikes.filter((x) => x.time > opens - 0.1) };
  }

  it('is told from what it sounds, when it was struck a moment before', () => {
    for (const room of [{}, FAR]) {
      for (const chord of CHORDS) {
        const { ringing, strikes } = across(chord, { at: [6.6], room });
        expect([chord, ringing.length, strikes.length]).toEqual([chord, 1, 0]);
        const others = CHORDS.filter((c) => c !== chord).map((c) => ({ symbol: c, pcs: chordPitchClasses(c), margin: 0.1 }));
        expect([chord, judgeChord(ringing[0].chroma, chordPitchClasses(chord), others).ok]).toEqual([chord, true]);
      }
    }
  });

  it('is let be when it has been ringing since before the ear closed', () => {
    for (const room of [{}, FAR])
      for (const chord of CHORDS)
        for (const [shut, opens] of [
          [3.3, 4],
          [3.4, 5],
          [4, 6],
          [3.4, 8],
        ]) {
          // The opening itself is no strum either, though all of it is there at once.
          const { ringing, strikes } = across(chord, { shut, opens, room, fade: opens % 2 ? 0 : 0.06 });
          expect([chord, shut, opens, ringing.length, strikes.length]).toEqual([chord, shut, opens, 0, 0]);
        }
  });

  it('is left to the ordinary way of hearing when it is struck again at once', () => {
    const { ringing, strikes } = across('G', { at: [6.7, 7.13] });
    expect(ringing).toHaveLength(0);
    expect(strikes).toHaveLength(1);
  });

  it('is nothing to an ear that has never heard this player', () => {
    const midis = shapeMidis(shapeFor('G'));
    const audio = render([{ at: 0.3, midis }], 2);
    const ear = new GuitarTracker(RATE);
    let told = 0;
    ear.onRinging = () => told++;
    ear.arrive(null);
    for (let i = Math.round(0.6 * RATE); i + 1024 <= audio.length; i += 1024) ear.process(audio.subarray(i, i + 1024), i / RATE);
    expect(told).toBe(0);
  });

  it('is still known for one after the ear has opened to somebody who did not play', () => {
    const { ringing } = across('D', { shut: 4, openings: [[7, 9]], opens: 12, at: [11.7] });
    expect(ringing).toHaveLength(1);
  });
});
