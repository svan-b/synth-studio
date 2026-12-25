import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../util/emitter';
import { CLICK_FREQS } from '../audio/click';
import { mayBeOurs } from '../input/whose';
import { ECHO_HOP, EchoCanceller } from './echo';
import { PitchTracker, comesFrom, type Detected } from './tracker';

const SR = 44100;

/** A struck string, near enough: a decaying, slightly stretched harmonic series, let go at the end. */
function tone(midi: number, seconds: number, amp: number, cents = 0): Float32Array {
  const f0 = 440 * Math.pow(2, (midi - 69 + cents / 100) / 12);
  const out = new Float32Array(Math.floor(seconds * SR));
  for (let h = 1; h <= 10; h++) {
    const f = h * f0 * Math.sqrt(1 + 2e-4 * h * h);
    if (f > 9000) break;
    const a = amp / Math.pow(h, 1.1);
    const decay = 1.2 / (1 + 0.25 * h);
    for (let i = 0; i < out.length; i++) {
      const t = i / SR;
      out[i] += a * Math.min(1, t / 0.004) * Math.min(1, (seconds - t) / 0.04) * Math.exp(-t / decay) * Math.sin(2 * Math.PI * f * t);
    }
  }
  return out;
}

function add(to: Float32Array, what: Float32Array, at: number): void {
  const start = Math.round(at * SR);
  for (let i = 0; i < what.length && start + i < to.length; i++) to[start + i] += what[i];
}

/** Out of a speaker, across a room and into a microphone: late, thinner, and with a few reflections. */
function throughTheRoom(own: Float32Array, loud: number): Float32Array {
  const out = new Float32Array(own.length);
  const taps: Array<[number, number]> = [[0.022, 1], [0.029, -0.45], [0.037, 0.3], [0.058, -0.18], [0.09, 0.1]];
  let low = 0;
  const thin = new Float32Array(own.length);
  for (let i = 0; i < own.length; i++) {
    low += 0.03 * (own[i] - low);
    thin[i] = own[i] - low;
  }
  for (const [delay, gain] of taps) {
    const d = Math.round(delay * SR);
    for (let i = d; i < out.length; i++) out[i] += loud * gain * thin[i - d];
  }
  return out;
}

const power = (x: Float32Array, from: number, to: number) => {
  let sum = 0;
  for (let i = from; i < to; i++) sum += x[i] * x[i];
  return sum / (to - from);
};

/** What a microphone hears of the app and the learner together, and what the tracker makes of it. */
function hear(mic: Float32Array, own: Float32Array | null, set: (tr: PitchTracker) => void): { found: Detected[]; tracker: PitchTracker } {
  const tracker = new PitchTracker(SR);
  set(tracker);
  const found: Detected[] = [];
  for (let i = 0; i + 1024 <= mic.length; i += 1024) found.push(...tracker.process(mic.subarray(i, i + 1024), i / SR, own ? own.subarray(i, i + 1024) : null));
  return { found, tracker };
}

/** A soft accompaniment by the app, a chord every second. */
const CHORDS = [
  [48, 55, 64],
  [45, 52, 60],
  [41, 48, 57],
  [43, 50, 59],
];
function accompaniment(seconds: number, amp: number): { own: Float32Array; sent: Array<{ midi: number; at: number }> } {
  const own = new Float32Array(seconds * SR);
  const sent: Array<{ midi: number; at: number }> = [];
  for (let k = 0; 0.5 + k < seconds - 1; k++) {
    for (const midi of CHORDS[k % 4]) {
      add(own, tone(midi, 0.95, amp), 0.5 + k);
      sent.push({ midi, at: 0.5 + k });
    }
  }
  return { own, sent };
}

/** What the app had played by the time a note was made out. */
const soFar = (sent: Array<{ midi: number; at: number }>, d: Detected) => sent.filter((x) => x.at < d.time + 0.09);

describe('taking the app’s own sound out', () => {
  it('learns how it comes back and takes nearly all of it away', () => {
    const rate = 24000;
    const random = mulberry32(3);
    const seconds = 6;
    const own = new Float32Array(rate * seconds);
    let held = 0;
    for (let i = 0; i < own.length; i++) {
      if (i % 2400 === 0) held = random();
      own[i] = held * (random() * 2 - 1) * 0.3;
    }
    const mic = new Float32Array(own.length);
    for (let i = 0; i < mic.length; i++) mic[i] = 0.8 * (own[i - 700] ?? 0) - 0.3 * (own[i - 900] ?? 0);
    const canceller = new EchoCanceller(rate);
    const clean = new Float32Array(own.length);
    const taken = new Float32Array(own.length);
    for (let i = 0; i + ECHO_HOP <= own.length; i += ECHO_HOP) canceller.process(mic.subarray(i, i + ECHO_HOP), own.subarray(i, i + ECHO_HOP), clean.subarray(i, i + ECHO_HOP), taken.subarray(i, i + ECHO_HOP));
    const last = [4 * rate, own.length - 2 * ECHO_HOP] as const;
    expect(10 * Math.log10(power(mic, ...last) / power(clean, ...last))).toBeGreaterThan(25);
  });

  it('leaves the microphone alone while the app is silent', () => {
    const mic = Float32Array.from({ length: ECHO_HOP }, (_, i) => Math.sin(i / 9));
    const clean = new Float32Array(ECHO_HOP);
    const taken = new Float32Array(ECHO_HOP).fill(1);
    new EchoCanceller(24000).process(mic, new Float32Array(ECHO_HOP), clean, taken);
    expect(Array.from(clean)).toEqual(Array.from(mic));
    expect(taken.every((x) => x === 0)).toBe(true);
  });

  it('hears a melody over an accompaniment that is as loud, and none of the accompaniment', () => {
    const { own, sent } = accompaniment(14, 0.16);
    const mic = throughTheRoom(own, 0.8);
    const tune = [72, 71, 69, 67, 69, 71, 72, 74, 76, 74, 72, 71];
    tune.forEach((m, i) => add(mic, tone(m, 0.8, 0.22), 1.27 + i));
    const asked = (t: number) => new Set([tune[Math.round(t - 1.27)] ?? 60]);
    const { found } = hear(mic, own, (tr) => (tr.expectedAt = asked));
    const right = tune.filter((m, i) => found.some((d) => d.midi === m && Math.abs(d.time - (1.27 + i)) < 0.05));
    expect(right.length).toBe(tune.length);
    const told = found.filter((d) => !mayBeOurs(d, { asked: asked(d.time), waits: false, sent: soFar(sent, d), clicks: [], late: 0.02, before: found.filter((x) => x.time < d.time) }));
    // Each chord is new to it the first time. After that nothing the app plays is taken for the learner.
    expect(told.filter((d) => d.time > 4.4 && !tune.some((_, i) => Math.abs(d.time - (1.27 + i)) < 0.05)).length).toBeLessThanOrEqual(1);
  });

  it('does not take the app for the learner where the music waits for the same note', () => {
    const { own, sent } = accompaniment(9, 0.2);
    const asked = new Set([60, 64, 57]);
    // The learner is asked for the very notes the app is playing, and does nothing.
    const { found } = hear(throughTheRoom(own, 1), own, (tr) => (tr.expected = asked));
    expect(found.filter((d) => !mayBeOurs(d, { asked, waits: true, sent: soFar(sent, d), clicks: [], late: 0.02, before: [] }))).toEqual([]);
  });

  it('hears a key that was struck together with a loud click, and at that moment', () => {
    const notes = [76, 71, 72, 69, 64, 67, 76, 74, 72, 71];
    const at = (i: number) => 1 + i * 0.6;
    const own = new Float32Array(8 * SR);
    for (let beat = 0; beat < 11; beat++) {
      for (let i = 0; i < 0.055 * SR; i++) {
        const t = i / SR;
        own[Math.round(at(beat) * SR) + i] += 0.5 * Math.min(1, t / 0.002) * Math.exp(-t / 0.0065) * Math.sin(2 * Math.PI * CLICK_FREQS[beat % 4 === 0 ? 1 : 0] * t);
      }
    }
    const mic = throughTheRoom(own, 1);
    const rnd = mulberry32(7);
    // The key reaches its bed with a soft knock, a moment after the hammer has struck the string.
    const knock = () => Float32Array.from({ length: Math.round(0.05 * SR) }, (_, i) => 0.05 * (rnd() * 2 - 1) * Math.exp(-i / (0.008 * SR)));
    notes.forEach((midi, i) => {
      add(mic, tone(midi, 0.45, 0.12), at(i) + 0.022);
      add(mic, knock(), at(i) + 0.022 + 0.05);
    });
    const { found } = hear(mic, own, (tr) => {
      tr.clicks = CLICK_FREQS;
      tr.expectedAt = (time) => new Set(notes.filter((_, i) => Math.abs(time - at(i) - 0.022) < 0.25));
    });
    expect(found.map((d) => d.midi)).toEqual(notes);
    found.forEach((d, i) => expect(Math.abs(d.time - at(i) - 0.022), `note ${i}`).toBeLessThan(0.03));
  });

  it('says how much louder the app is than the learner', () => {
    const measure = (loud: number) => {
      const { own } = accompaniment(14, 0.16);
      const mic = throughTheRoom(own, loud);
      for (let i = 0; i < 12; i++) add(mic, tone(72 + (i % 3) * 2, 0.8, 0.2), 1.27 + i);
      return hear(mic, own, (tr) => (tr.expected = new Set([72, 74, 76]))).tracker.over;
    };
    const soft = measure(0.4);
    const loud = measure(1.6);
    expect(soft).not.toBeNull();
    // Four times the level is twelve decibels more.
    expect((loud as number) - (soft as number)).toBeGreaterThan(8);
    expect((loud as number) - (soft as number)).toBeLessThan(16);
  });
});

describe('a piano that is not at concert pitch', () => {
  const scale = [60, 62, 64, 65, 67, 69, 71, 72];
  const play = (cents: number, set?: (tr: PitchTracker) => void) => {
    const mic = new Float32Array(10 * SR);
    scale.forEach((m, i) => add(mic, tone(m, 0.85, 0.3, cents), 0.5 + i));
    let at = 0;
    const tracker = new PitchTracker(SR);
    set?.(tracker);
    const found: Detected[] = [];
    for (let i = 0; i + 1024 <= mic.length; i += 1024) {
      tracker.expected = new Set([scale[Math.min(at, scale.length - 1)]]);
      for (const d of tracker.process(mic.subarray(i, i + 1024), i / SR)) {
        found.push(d);
        if (d.midi === scale[at]) at += 1;
      }
    }
    return { found, at, tracker };
  };

  it.each([-60, -45, -20, 0, 20])('hears every note of a piano %i cents off, from the first', (cents) => {
    const { found, at, tracker } = play(cents);
    expect(at).toBe(scale.length);
    expect(found.length).toBe(scale.length);
    expect(tracker.tuned).toBe(true);
    expect(Math.abs(tracker.tuningCents - cents)).toBeLessThan(8);
  });

  it('follows a piano a whole key flat once it has been told of it', () => {
    const { at } = play(-100, (tr) => tr.setTuning(-100));
    expect(at).toBe(scale.length);
  });
});

describe('what the music asks for', () => {
  it('goes by the moment of the strike and not by the moment it is made out', () => {
    const mic = new Float32Array(3 * SR);
    add(mic, tone(64, 0.9, 0.3), 1);
    const asked: number[] = [];
    const { found } = hear(mic, null, (tr) => {
      // By the time the strike is judged the music has moved on to another note.
      tr.expected = new Set([67]);
      tr.expectedAt = (t) => {
        asked.push(t);
        return new Set([Math.abs(t - 1) < 0.05 ? 64 : 67]);
      };
    });
    expect(found.map((d) => [d.midi, d.assisted])).toEqual([[64, true]]);
    expect(asked.length).toBeGreaterThan(0);
  });

  it('knows an overtone and a shadow of a note from another key', () => {
    expect(comesFrom(72, [60])).toBe(true);
    expect(comesFrom(79, [60])).toBe(true);
    expect(comesFrom(48, [60])).toBe(true);
    expect(comesFrom(61, [60])).toBe(false);
    expect(comesFrom(60, [])).toBe(false);
  });

  it('knows the app’s click, also when it is played in tune with a flat piano', () => {
    const bend = Math.pow(2, -50 / 1200);
    const mic = new Float32Array(4 * SR);
    for (let k = 0; k < 6; k++) {
      const start = Math.round((0.4 + k * 0.5) * SR);
      for (let i = 0; i < 0.055 * SR; i++) mic[start + i] += 0.4 * Math.exp(-i / (0.012 * SR)) * Math.sin((2 * Math.PI * CLICK_FREQS[1] * bend * i) / SR);
    }
    const { found } = hear(mic, null, (tr) => {
      tr.setTuning(-50);
      tr.clicks = CLICK_FREQS.map((f) => f * bend);
    });
    expect(found).toEqual([]);
  });
});
