import { describe, expect, it } from 'vitest';
import { Stretcher, strikes, type Sound } from './stretch';

const RATE = 44100;

function sound(seconds: number, fn: (t: number) => number, channels = 1): Sound {
  const n = Math.round(seconds * RATE);
  const one = new Int16Array(n);
  for (let i = 0; i < n; i++) one[i] = Math.round(32767 * Math.max(-1, Math.min(1, fn(i / RATE))));
  return { rate: RATE, channels: Array.from({ length: channels }, () => one) };
}

function run(s: Sound, speed: number, seconds: number, pitch = 1, from = 0): Float32Array {
  const st = new Stretcher(s, pitch);
  st.seek(from, speed);
  const out = new Float32Array(Math.round(seconds * RATE));
  // Read in uneven helpings, as the player does.
  let at = 0;
  let k = 0;
  while (at < out.length) {
    const part = out.subarray(at, Math.min(out.length, at + 7000 + (k++ % 3) * 501));
    st.read([part]);
    at += part.length;
  }
  return out;
}

/** The level of one frequency over a stretch of sound. */
function tone(x: Float32Array, hz: number, from = 0, to = x.length): number {
  let re = 0;
  let im = 0;
  let w = 0;
  for (let i = from; i < to; i++) {
    const h = 0.5 - 0.5 * Math.cos((2 * Math.PI * (i - from)) / (to - from));
    re += h * x[i] * Math.cos((2 * Math.PI * hz * i) / RATE);
    im += h * x[i] * Math.sin((2 * Math.PI * hz * i) / RATE);
    w += h;
  }
  return (2 * Math.hypot(re, im)) / w;
}

/** The same, heard an eighth of a second at a time, as an ear hears it. */
function heard(x: Float32Array, hz: number, from: number, to: number): number {
  const w = 5512;
  let sum = 0;
  let n = 0;
  for (let a = from; a + w <= to; a += w / 2) {
    sum += tone(x, hz, a, a + w);
    n++;
  }
  return sum / n;
}

const rms = (x: Float32Array, a = 0, b = x.length): number => {
  let s = 0;
  for (let i = a; i < b; i++) s += x[i] * x[i];
  return Math.sqrt(s / (b - a));
};

describe('playing a record slower', () => {
  it('leaves the sound untouched at its own speed', () => {
    const s = sound(1, (t) => 0.5 * Math.sin(2 * Math.PI * 220 * t) + 0.2 * Math.sin(2 * Math.PI * 1310 * t));
    const out = run(s, 1, 0.9);
    for (let i = 0; i < out.length; i += 97) expect(out[i]).toBeCloseTo(s.channels[0][i] / 32768, 6);
  });

  it('keeps the notes where they are, at every speed', () => {
    // A chord: C, E, G, C with a bass note.
    const hz = [65.4, 261.6, 329.6, 392, 523.3];
    const s = sound(6, (t) => hz.reduce((a, f, i) => a + 0.13 * Math.sin(2 * Math.PI * f * t + i), 0));
    for (const speed of [0.5, 0.6, 0.75, 0.9]) {
      const out = run(s, speed, 4);
      for (const f of hz) {
        expect(heard(out, f, 20000, 160000), `${f} Hz at ${speed}`).toBeGreaterThan(0.1);
        expect(heard(out, f, 20000, 160000), `${f} Hz at ${speed}`).toBeLessThan(0.15);
        // Next to nothing halfway to the next note of the chord.
        expect(heard(out, f * 1.125, 20000, 160000), `beside ${f} Hz at ${speed}`).toBeLessThan(f < 100 ? 0.12 : 0.03);
      }
      // As loud as it was, with no dips at the joins.
      const level = rms(s.channels[0].map((v) => v / 1) as unknown as Float32Array) / 32768;
      for (let a = 10000; a < 160000; a += 4410) expect(rms(out, a, a + 4410) / level, `${speed} at ${a}`).toBeGreaterThan(0.72);
    }
  });

  it('plays every hit once, and exactly in its place', () => {
    // A drum on every half second over a held note, and off beats in between.
    const at = [0.5, 1, 1.25, 1.5, 2, 2.375, 2.5, 3, 3.5, 3.625, 3.75, 4, 4.5, 5, 5.25, 5.5, 6, 6.5];
    const s = sound(8, (t) => {
      let v = 0.12 * Math.sin(2 * Math.PI * 110 * t);
      for (const a of at) {
        const u = t - a;
        if (u >= 0 && u < 0.06) v += 0.8 * Math.sin(t * 91234.7) * Math.sin(t * 41233.1) * Math.exp(-u * 90);
      }
      return v;
    });
    expect(strikes(s).map((x) => Math.round((x / RATE) * 1000) / 1000)).toEqual(at);
    for (const speed of [0.5, 0.65, 0.75, 0.9, 1.1]) {
      const out = run(s, speed, Math.min(12, 6.4 / speed));
      // Where the sound jumps up: two milliseconds against the ten before.
      const w = 88;
      const e: number[] = [];
      for (let a = 0; a + w < out.length; a += w) {
        let v = 0;
        for (let i = a + 1; i < a + w; i++) v += (out[i] - out[i - 1]) ** 2;
        e.push(v);
      }
      const hits: number[] = [];
      for (let i = 6; i < e.length; i++) {
        const before = Math.max(e[i - 1], e[i - 2], e[i - 3], e[i - 4], e[i - 5]);
        if (e[i] > 0.5 && e[i] > before * 6 && (hits.length === 0 || (i * w) / RATE - hits[hits.length - 1] > 0.004)) hits.push((i * w) / RATE);
      }
      const want = at.map((t) => t / speed).filter((t) => t < out.length / RATE - 0.02);
      expect(hits.length, `hits at ${speed}: ${hits.map((h) => h.toFixed(3)).join(' ')}`).toBe(want.length);
      want.forEach((t, i) => expect(Math.abs(hits[i] - t), `hit ${i} at ${speed}, ${hits[i]} for ${t}`).toBeLessThan(0.009));
    }
  });

  it('knows where it is in the record', () => {
    const s = sound(5, (t) => 0.3 * Math.sin(2 * Math.PI * 200 * t));
    const st = new Stretcher(s);
    st.seek(1, 0.5);
    const out = new Float32Array(RATE);
    st.read([out]);
    expect(st.place).toBeCloseTo(1.5, 2);
    st.read([out]);
    expect(st.place).toBeCloseTo(2, 2);
    st.seek(0.25, 1);
    st.read([out]);
    expect(st.place).toBeCloseTo(1.25, 2);
  });

  it('moves the pitch by a hair for a record out of tune with the guitar', () => {
    const s = sound(4, (t) => 0.4 * Math.sin(2 * Math.PI * 445 * t));
    for (const speed of [1, 0.7]) {
      const out = run(s, speed, 3, 440 / 445);
      expect(tone(out, 440, 10000, 120000), `at ${speed}`).toBeGreaterThan(0.36);
      expect(tone(out, 445, 10000, 120000)).toBeLessThan(0.05);
    }
  });

  it('gives silence past the end, and fills two channels from one', () => {
    const s = sound(0.5, () => 0.5);
    const st = new Stretcher(s);
    st.seek(0.4, 1);
    const a = new Float32Array(RATE / 2);
    const b = new Float32Array(RATE / 2);
    st.read([a, b]);
    expect(a[100]).toBeCloseTo(0.5, 3);
    expect(b[100]).toBeCloseTo(0.5, 3);
    expect(a[a.length - 1]).toBe(0);
  });
});
