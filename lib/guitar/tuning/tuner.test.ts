/**
 * The whole tuner, from the sound at the microphone to what the screen shows, on strings made to
 * behave as recorded guitars do (see stringSound). The same checks run on recordings of real
 * guitars in strings.eval.test.ts, when those are to hand.
 *
 * What the recordings showed, and these hold in place:
 *
 * - A bass string ringing on loses its odd harmonics, and the plain reading of it climbs an
 *   octave. A tuner that believes it shows a flat low E as the D string, in tune.
 * - A pluck sets the body of the guitar thumping near the A string's note for an instant, under
 *   every string. A tuner that believes that shows the high E as the A string.
 * - A guitar an arm's length from an iPad arrives quietly, and a thin string quietest of all.
 */

import { describe, expect, it } from 'vitest';
import { PitchDetector, TunerInput } from '../dsp/pitch';
import { cents, type StringNo } from '../music/theory';
import { ROOMS, detune, listenTo, openHz, resample, scene, stringSound, type Moment, type Pluck, type Room } from './bench';
import { ORDER, TuningSession } from './follow';

const RATE = 48000;

/** One string, off by some cents, plucked a few times with a hand stopping it between. */
function plucks(s: StringNo, off: number, times = 2, o: Parameters<typeof stringSound>[2] = {}): Pluck[] {
  const sound = detune(stringSound(openHz(s), RATE, { seed: s, ...o }), off);
  return Array.from({ length: times }, (_, i) => ({ sound, at: 1 + i * 3.5, seconds: 3 }));
}

function hear(p: Pluck[], room: Room, session = new TuningSession(), rate = RATE): Moment[] {
  const last = p[p.length - 1];
  const seconds = last.at + (last.seconds ?? 3) + 0.6;
  const sig = scene(p, RATE, room, seconds);
  return listenTo(rate === RATE ? sig : resample(sig, RATE / rate), rate, session);
}

/** What the screen showed: the strings it named, and how far off it said they were. */
function shown(trace: Moment[]) {
  const readings = trace.filter((m) => m.reading).map((m) => m.reading!);
  return {
    count: readings.length,
    strings: new Set(readings.map((r) => r.string)),
    offs: readings.map((r) => r.off),
    ticked: trace.flatMap((m) => m.events.filter((e) => e.kind === 'tuned').map((e) => (e as { string: StringNo }).string)),
    followed: trace.flatMap((m) => m.events.filter((e) => e.kind === 'followed').map((e) => (e as { string: StringNo }).string)),
    finished: trace.some((m) => m.events.some((e) => e.kind === 'finished')),
  };
}

const EVERYWHERE: Array<[string, Room]> = Object.entries(ROOMS);

describe('a bass string ringing on', () => {
  it('reads an octave high on the face of it, with its true note offered beside', () => {
    // The fact the rest of this file is about. If the model string stops doing this, the tests below prove nothing.
    const sig = stringSound(openHz(6), 24000, { thump: 0 });
    const det = new PitchDetector(24000, 4096);
    const at = Math.round(1.4 * 24000);
    const r = det.detect(sig.subarray(at, at + 4096), { minHz: 52, maxHz: 1100 });
    expect(r).not.toBeNull();
    expect(Math.abs(cents(r!.freq, 2 * openHz(6)))).toBeLessThan(20);
    expect(r!.under).toBeDefined();
    expect(Math.abs(cents(r!.under!, openHz(6)))).toBeLessThan(10);
    expect(r!.gap).toBeGreaterThan(0.01);
    expect(r!.gap).toBeLessThan(0.12);
  });

  it('reads at its own octave in the first instant', () => {
    const sig = stringSound(openHz(6), 24000, { thump: 0 });
    const det = new PitchDetector(24000, 4096);
    const r = det.detect(sig.subarray(1200, 1200 + 4096), { minHz: 52, maxHz: 1100 });
    expect(Math.abs(cents(r!.freq, openHz(6)))).toBeLessThan(10);
    expect(r!.under).toBeUndefined();
  });

  it('is held at its own octave by the ear to the end of the note', () => {
    for (const s of [6, 5, 4] as StringNo[])
      for (const [name, room] of EVERYWHERE) {
        const input = new TunerInput(RATE);
        const sig = scene(plucks(s, 0, 1), RATE, room, 4.6);
        const heard: number[] = [];
        for (let p = 0; p + 1024 <= sig.length; p += 1024) {
          const r = input.feed(sig.subarray(p, p + 1024));
          if (r) heard.push(cents(r.freq, openHz(s)));
        }
        expect(heard.length, `string ${s}, ${name}`).toBeGreaterThan(name === 'far' ? 5 : 20);
        expect(Math.max(...heard.map(Math.abs)), `string ${s}, ${name}`).toBeLessThan(40);
      }
  });

  it('is held even when its odd harmonics vanish altogether', () => {
    const trace = hear(plucks(6, -40, 2, { oddFloor: 0 }), ROOMS.armsLength);
    const v = shown(trace);
    expect(Array.from(v.strings)).toEqual([6]);
    expect(v.count).toBeGreaterThan(60);
    for (const o of v.offs) expect(Math.abs(o + 40)).toBeLessThan(15);
  });
});

describe('a low E string out of tune', () => {
  it('is shown as the low E, flat by what it is flat by, and never as another string', () => {
    for (const flat of [-300, -200, -100, -50])
      for (const [name, room] of EVERYWHERE) {
        const v = shown(hear(plucks(6, flat), room));
        const where = `${flat} cents, ${name}`;
        expect(Array.from(v.strings), where).toEqual([6]);
        expect(v.followed, where).toEqual([]);
        expect(v.ticked, where).toEqual([]);
        expect(v.count, where).toBeGreaterThan(name === 'far' ? 10 : 50);
        for (const o of v.offs) expect(Math.abs(o - flat), where).toBeLessThan(15);
      }
  });

  it('is shown sharp when it is sharp', () => {
    const v = shown(hear(plucks(6, 70), ROOMS.armsLength));
    expect(Array.from(v.strings)).toEqual([6]);
    for (const o of v.offs) expect(Math.abs(o - 70)).toBeLessThan(15);
  });
});

describe('every string', () => {
  it('is read right, in tune and out, in every room', () => {
    for (const s of ORDER)
      for (const off of [-150, -30, 30, 110])
        for (const [name, room] of EVERYWHERE) {
          const session = new TuningSession(s);
          const v = shown(hear(plucks(s, off, 1), room, session));
          const where = `string ${s}, ${off} cents, ${name}`;
          expect(Array.from(v.strings), where).toEqual([s]);
          expect(v.ticked, where).toEqual([]);
          expect(v.count, where).toBeGreaterThan(name === 'far' ? 5 : 25);
          // The first readings of a pluck run a few cents sharp, as a plucked string does.
          const settled = v.offs.slice(3);
          for (const o of settled) expect(Math.abs(o - off), where).toBeLessThan(15);
        }
  });

  it('is not taken for the A string when the body thumps under it', () => {
    // The thump sits at the A string's note. Close to a full range microphone it is at its strongest.
    for (const s of [3, 2, 1] as StringNo[]) {
      const session = new TuningSession(s);
      const v = shown(hear(plucks(s, 20, 3, { thump: 0.5 }), ROOMS.close, session));
      expect(Array.from(v.strings), `string ${s}`).toEqual([s]);
      expect(v.followed, `string ${s}`).toEqual([]);
    }
  });

  it('is followed when another string was asked for', () => {
    for (const s of ORDER) {
      const asked: StringNo = s === 6 ? 5 : ((s + 1) as StringNo);
      for (const [name, room] of EVERYWHERE) {
        if (name === 'far') continue;
        const session = new TuningSession(asked);
        const trace = hear(plucks(s, -25, 1), room, session);
        const v = shown(trace);
        const where = `string ${s} when ${asked} was asked for, ${name}`;
        expect(v.followed, where).toEqual([s]);
        expect(Array.from(v.strings), where).toEqual([s]);
        // And promptly: within half a second of the pluck.
        const first = trace.find((m) => m.reading);
        expect(first!.t - 1, where).toBeLessThan(0.6);
      }
    }
  });
});

describe('tuning a whole guitar', () => {
  /** Each string plucked twice, in tune, thickest first. */
  function allSix(): Pluck[] {
    const out: Pluck[] = [];
    ORDER.forEach((s, i) => {
      const sound = stringSound(openHz(s), RATE, { seed: s });
      out.push({ sound, at: 1 + i * 6, seconds: 2.6 }, { sound, at: 4 + i * 6, seconds: 2.6 });
    });
    return out;
  }

  it('ticks all six in order and finishes', () => {
    for (const [name, room] of EVERYWHERE) {
      if (name === 'far') continue;
      const v = shown(hear(allSix(), room));
      expect(v.ticked, name).toEqual([6, 5, 4, 3, 2, 1]);
      expect(v.finished, name).toBe(true);
    }
  });

  it('never shows a string other than the one sounding', () => {
    const p = allSix();
    const trace = hear(p, ROOMS.armsLength);
    for (const m of trace) {
      if (!m.reading) continue;
      // The string sounding at this moment: the latest pluck begun. For a third of a second after a pluck the needle may still be resting on the note before.
      if (p.some((x) => m.t >= x.at && m.t < x.at + 0.35)) continue;
      const i = p.filter((x) => x.at <= m.t).length - 1;
      expect(m.reading.string, `at ${m.t.toFixed(2)} s`).toBe(ORDER[Math.floor(i / 2)]);
      expect(Math.abs(m.reading.off), `at ${m.t.toFixed(2)} s`).toBeLessThan(20);
    }
  });

  it('does the same on a device that runs at 44.1 kHz', () => {
    const v = shown(hear(allSix(), ROOMS.armsLength, new TuningSession(), 44100));
    expect(v.ticked).toEqual([6, 5, 4, 3, 2, 1]);
    expect(v.finished).toBe(true);
  });

  it('brings a string up to pitch as its peg is turned', () => {
    // Plucked four times, a little higher each time, as a learner tunes: the reading follows, and the last one is ticked.
    const sound = stringSound(openHz(5), RATE, { seed: 5 });
    const steps = [-60, -35, -15, 0];
    const p = steps.map((off, i) => ({ sound: detune(sound, off), at: 1 + i * 3, seconds: 2.6 }));
    const session = new TuningSession(5);
    const trace = hear(p, ROOMS.armsLength, session);
    steps.forEach((off, i) => {
      const during = trace.filter((m) => m.reading && m.t > 1.6 + i * 3 && m.t < 3.4 + i * 3);
      // The last pluck is in tune: it is ticked within a second, and the tuner moves on.
      if (off !== 0) expect(during.length, `${off} cents`).toBeGreaterThan(10);
      for (const m of during) expect(Math.abs(m.reading!.off - off), `${off} cents`).toBeLessThan(12);
    });
    expect(shown(trace).ticked).toEqual([5]);
  });
});

describe('a room with no guitar in it', () => {
  it('shows nothing', () => {
    for (const [name, room] of EVERYWHERE) {
      const sig = scene([], RATE, { ...room, noiseDb: -50 }, 6);
      const trace = listenTo(sig, RATE, new TuningSession());
      expect(trace.filter((m) => m.heard).length, name).toBe(0);
      expect(trace.filter((m) => m.reading).length, name).toBe(0);
    }
  });
});

describe('the ear on its own', () => {
  it('reports each pluck once, with the first reading after it', () => {
    const input = new TunerInput(RATE);
    const sig = scene(plucks(4, 0, 3), RATE, ROOMS.armsLength, 12);
    let struck = 0;
    let readings = 0;
    for (let p = 0; p + 1024 <= sig.length; p += 1024) {
      const r = input.feed(sig.subarray(p, p + 1024));
      if (r) readings++;
      if (r?.struck) struck++;
    }
    expect(readings).toBeGreaterThan(60);
    expect(struck).toBe(3);
  });

  it('gives the same answers whatever size of block the sound arrives in', () => {
    const sig = scene(plucks(3, -20, 1), RATE, ROOMS.armsLength, 4.6);
    for (const block of [128, 512, 1024, 4096]) {
      const trace = listenTo(sig, RATE, new TuningSession(3), block);
      const v = shown(trace);
      expect(Array.from(v.strings), `${block}`).toEqual([3]);
      expect(v.count, `${block}`).toBeGreaterThan(block === 4096 ? 15 : 30);
      for (const o of v.offs.slice(3)) expect(Math.abs(o + 20), `${block}`).toBeLessThan(15);
    }
  });

  it('forgets the note when told the app itself is playing, and finds its octave again part way through its ring', () => {
    const input = new TunerInput(RATE);
    const sig = scene(plucks(6, 0, 1), RATE, ROOMS.close, 4.6);
    let after = 0;
    for (let p = 0; p + 1024 <= sig.length; p += 1024) {
      const quiet = p / RATE > 1.5 && p / RATE < 2.5;
      const r = input.feed(sig.subarray(p, p + 1024), quiet);
      if (quiet) expect(r ?? null).toBeNull();
      else if (r && p / RATE >= 2.5) {
        after++;
        // By now the plain reading of this string is an octave up. The ear weighs it and is not taken in.
        expect(Math.abs(cents(r.freq, openHz(6)))).toBeLessThan(25);
      }
    }
    expect(after).toBeGreaterThan(5);
  });
});
