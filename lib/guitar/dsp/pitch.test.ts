import { describe, expect, it } from 'vitest';
import { Biquad, applyBody, pluck, rmsDb } from '../audio/synth';
import { OPEN_MIDI, cents, midiToFreq, type StringNo } from '../music/theory';
import { PitchDetector, TunerEar } from './pitch';

const RATE = 24000;

function tone(freq: number, seconds: number, partials: number[] = [1]): Float32Array {
  const n = Math.round(seconds * RATE);
  const out = new Float32Array(n);
  partials.forEach((amp, h) => {
    for (let i = 0; i < n; i++) out[i] += amp * Math.sin((2 * Math.PI * freq * (h + 1) * i) / RATE);
  });
  return out;
}

/** A stretch of a longer signal, as the tuner reads it. */
function window(buf: Float32Array, at: number, size = 2048): Float32Array {
  const from = Math.round(at * RATE);
  return buf.slice(from, from + size);
}

describe('the tuner pitch estimate', () => {
  const det = new PitchDetector(RATE, 2048);

  it('reads pure tones to within a fraction of a cent', () => {
    for (const f of [73.4, 82.41, 110, 146.83, 196, 246.94, 329.63, 440, 659.25]) {
      const r = det.detect(window(tone(f, 0.3), 0.05));
      expect(r, `${f} Hz`).not.toBeNull();
      expect(Math.abs(cents(r!.freq, f)), `${f} Hz`).toBeLessThan(0.5);
      expect(r!.clarity).toBeGreaterThan(0.95);
    }
  });

  it('is not fooled by a low string whose fundamental is faint', () => {
    // Low E with almost no fundamental and a strong second and third harmonic, as a small microphone hears it.
    const f = 82.41;
    const r = det.detect(window(tone(f, 0.3, [0.05, 1, 0.8, 0.5, 0.3]), 0.05));
    expect(r).not.toBeNull();
    expect(Math.abs(cents(r!.freq, f))).toBeLessThan(2);
  });

  it('hears every open string of the synthesised guitar in tune', () => {
    for (const s of [6, 5, 4, 3, 2, 1] as StringNo[]) {
      const midi = OPEN_MIDI[s];
      const note = pluck(midi, RATE, { seconds: 1.2, velocity: 0.8 });
      applyBody(note, RATE);
      const r = det.detect(window(note, 0.35));
      expect(r, `string ${s}`).not.toBeNull();
      expect(Math.abs(cents(r!.freq, midiToFreq(midi))), `string ${s}`).toBeLessThan(3);
    }
  });

  it('follows a string tuned off pitch', () => {
    const note = pluck(OPEN_MIDI[5], RATE, { seconds: 1, detune: -23 });
    const r = det.detect(window(note, 0.3));
    expect(cents(r!.freq, midiToFreq(OPEN_MIDI[5]))).toBeCloseTo(-23, 0);
  });

  it('says nothing about noise', () => {
    const n = new Float32Array(2048);
    let seed = 7;
    for (let i = 0; i < n.length; i++) {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      n[i] = (seed / 2147483648 - 0.5) * 0.2;
    }
    const r = det.detect(n);
    expect(r === null || r.clarity < 0.85).toBe(true);
  });
});

/**
 * A plucked string as an iPad a metre away hears it: stretched partials that die away at their own
 * rates, little of the fundamental, a quiet signal, and the room's hiss and rumble under it.
 */
function roomString(freq: number, peakDb: number, o: { micCorner?: number; noiseDb?: number; seconds?: number } = {}): Float32Array {
  const SR = 48000;
  const lead = SR;
  const n = Math.round((o.seconds ?? 3) * SR);
  const out = new Float32Array(lead + n);
  let seed = 11;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  let peak = 0;
  for (let h = 1; h <= 40; h++) {
    const fh = freq * h * Math.sqrt(1 + 0.0001 * h * h);
    if (fh > 9000) break;
    const corner = o.micCorner ?? 200;
    const amp = (Math.sin(Math.PI * h * 0.18) / h) / Math.sqrt(1 + Math.pow(corner / fh, 4));
    const decay = 0.35 + 0.25 * h * Math.sqrt(freq / 110);
    const phase = rand() * 2 * Math.PI;
    for (let i = 0; i < n; i++) out[lead + i] += amp * Math.exp((-decay * i) / SR) * Math.sin((2 * Math.PI * fh * i) / SR + phase);
  }
  for (let i = lead; i < out.length; i++) peak = Math.max(peak, Math.abs(out[i]));
  const gain = Math.pow(10, peakDb / 20) / peak;
  const noise = Math.pow(10, (o.noiseDb ?? -62) / 20);
  let low = 0;
  for (let i = 0; i < out.length; i++) {
    const w = (rand() - 0.5) * 2;
    low += 0.02 * (w - low);
    out[i] = out[i] * gain + noise * (0.5 * w + 6 * low);
  }
  return out;
}

/** Feed a 48 kHz signal to the ear as the listener does, and collect what it reports. */
function hear(sig: Float32Array): Array<{ t: number; freq: number }> {
  const ear = new TunerEar(RATE, 4096);
  const block = new Float32Array(512);
  const got: Array<{ t: number; freq: number }> = [];
  let since = 0;
  for (let p = 0; p + 1024 <= sig.length; p += 1024) {
    for (let i = 0; i < 512; i++) block[i] = 0.5 * (sig[p + 2 * i] + sig[p + 2 * i + 1]);
    ear.push(block);
    since += 512;
    if (!ear.ready || since < RATE * 0.045) continue;
    since = 0;
    const r = ear.read({ minHz: 52, maxHz: 1100 });
    if (r) got.push({ t: p / 48000, freq: r.freq });
  }
  return got;
}

describe('the tuner in a real room', () => {
  it('follows every string when the guitar arrives quietly through a small microphone', () => {
    for (const s of [6, 5, 4, 3, 2, 1] as StringNo[]) {
      const f = midiToFreq(OPEN_MIDI[s]);
      for (const peakDb of [-18, -36, -46]) {
        const got = hear(roomString(f, peakDb));
        // Most of a second of readings at the least, which is what it takes to bring a string in.
        expect(got.length, `string ${s} at ${peakDb} dB`).toBeGreaterThanOrEqual(12);
        const wrong = got.filter((g) => Math.abs(cents(g.freq, f)) > 30);
        expect(wrong.length, `string ${s} at ${peakDb} dB`).toBe(0);
      }
    }
  });

  it('hears a bass string that has gone slack by a fourth', () => {
    const f = midiToFreq(OPEN_MIDI[6] - 5);
    const got = hear(roomString(f, -30, { micCorner: 100 }));
    expect(got.length).toBeGreaterThan(8);
    expect(got.every((g) => Math.abs(cents(g.freq, f)) < 30)).toBe(true);
  });

  it('says nothing about hum, hiss, rumble or a fan', () => {
    const SR = 48000;
    const n = SR * 6;
    let seed = 3;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296 - 0.5;
    };
    const make = (fn: (i: number) => number) => {
      const b = new Float32Array(n);
      for (let i = 0; i < n; i++) b[i] = fn(i);
      return b;
    };
    let low = 0;
    const sounds: Record<string, Float32Array> = {
      hiss: make(() => rand() * 0.02),
      rumble: make(() => {
        low += 0.01 * (rand() - low);
        return low * 0.5;
      }),
      hum: make((i) => 0.01 * Math.sin((2 * Math.PI * 60 * i) / SR) + 0.006 * Math.sin((2 * Math.PI * 120 * i) / SR) + 0.004 * Math.sin((2 * Math.PI * 180 * i) / SR) + rand() * 0.001),
      fan: make((i) => 0.01 * (1 + 0.3 * Math.sin((2 * Math.PI * 0.7 * i) / SR)) * Math.sin((2 * Math.PI * 97 * i) / SR) + rand() * 0.002),
      bursts: make((i) => (Math.floor(i / (SR * 0.4)) % 2 ? 0.05 : 0.002) * rand()),
    };
    for (const [name, sig] of Object.entries(sounds)) expect(hear(sig).length, name).toBe(0);
  });
});

describe('the synthesised string', () => {
  it('rings longer on the bass strings and dies away', () => {
    const low = pluck(40, RATE, { seconds: 3 });
    const high = pluck(64, RATE, { seconds: 3 });
    const fall = (b: Float32Array) => rmsDb(b, 0, RATE * 0.2) - rmsDb(b, RATE * 2.5, RATE * 2.8);
    expect(fall(low)).toBeGreaterThan(5);
    expect(fall(high)).toBeGreaterThan(fall(low));
  });

  it('is brighter when plucked harder', () => {
    const bright = (b: Float32Array) => {
      const hp = b.slice(0, RATE * 0.3);
      Biquad.highpass(RATE, 2000).process(hp);
      return rmsDb(hp) - rmsDb(b, 0, RATE * 0.3);
    };
    expect(bright(pluck(52, RATE, { velocity: 1, seconds: 0.5 }))).toBeGreaterThan(bright(pluck(52, RATE, { velocity: 0.2, seconds: 0.5 })));
  });
});
