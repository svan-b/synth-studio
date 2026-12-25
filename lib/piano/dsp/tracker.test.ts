import { describe, expect, it } from 'vitest';
import { PitchTracker, type Detected } from './tracker';
import { FFT, hann } from './fft';
import { mulberry32 } from '../util/emitter';
import { CLICK_FREQS, CLICK_HZ } from '../audio/click';

const SR = 44100;

/** A simple piano like tone: a decaying, slightly stretched harmonic series. */
function tone(midi: number, seconds: number, amp = 0.3): Float32Array {
  const f0 = 440 * Math.pow(2, (midi - 69) / 12);
  const out = new Float32Array(Math.floor(seconds * SR));
  const b = 2e-4;
  for (let h = 1; h <= 12; h++) {
    const f = h * f0 * Math.sqrt(1 + b * h * h);
    if (f > 9000) break;
    const a = amp / Math.pow(h, 1.1);
    const decay = 1.2 / (1 + 0.25 * h);
    for (let i = 0; i < out.length; i++) {
      const t = i / SR;
      const attack = Math.min(1, t / 0.004);
      out[i] += a * attack * Math.exp(-t / decay) * Math.sin(2 * Math.PI * f * t);
    }
  }
  return out;
}

/** Two bowed strings on one note, a little apart and both swaying, as the app's own players sound. */
function strings(midi: number, seconds: number, amp: number): Float32Array {
  const out = new Float32Array(Math.floor(seconds * SR));
  [-6, 7].forEach((cents, n) => {
    const f0 = 440 * Math.pow(2, (midi - 69 + cents / 100) / 12);
    let phase = n;
    for (let i = 0; i < out.length; i++) {
      const t = i / SR;
      phase += (2 * Math.PI * f0 * (1 + 0.004 * Math.sin(2 * Math.PI * (5 + n) * t))) / SR;
      for (let h = 1; h <= 12 && h * f0 < 8000; h++) out[i] += (amp * Math.min(1, t / 0.1) * Math.sin(phase * h)) / h;
    }
  });
  return out;
}

/** A tone that is let go, with the short fade a damper gives. */
function played(midi: number, seconds: number, amp = 0.3): Float32Array {
  const out = tone(midi, seconds, amp);
  const fade = Math.floor(0.04 * SR);
  for (let i = 0; i < fade; i++) out[out.length - 1 - i] *= i / fade;
  return out;
}

function place(parts: Array<{ at: number; data: Float32Array }>, seconds: number): Float32Array {
  const out = new Float32Array(Math.floor(seconds * SR));
  for (const p of parts) {
    const start = Math.floor(p.at * SR);
    for (let i = 0; i < p.data.length && start + i < out.length; i++) out[start + i] += p.data[i];
  }
  return out;
}

/** The app's own metronome click, shaped as the sound engine makes it. */
function click(sig: Float32Array, at: number, accent: boolean, amp: number): void {
  const f = accent ? CLICK_HZ.accent : CLICK_HZ.beat;
  const start = Math.round(at * SR);
  for (let i = 0; i < 0.08 * SR && start + i < sig.length; i++) {
    const t = i / SR;
    let g = 0.0001;
    if (t < 0.002) g = 0.0001 * Math.pow(amp / 0.0001, t / 0.002);
    else if (t < 0.055) g = amp * Math.pow(0.0001 / amp, (t - 0.002) / 0.053);
    sig[start + i] += g * Math.sin(2 * Math.PI * f * t);
  }
}

function run(sig: Float32Array, expected?: number[], rate = SR, clicks: number[] | null = null): Detected[] {
  const tr = new PitchTracker(rate);
  tr.clicks = clicks;
  if (expected) tr.expected = new Set(expected);
  const out: Detected[] = [];
  for (let i = 0; i < sig.length; i += 1024) out.push(...tr.process(sig.subarray(i, Math.min(sig.length, i + 1024)), i / rate));
  return out;
}

describe('fft', () => {
  it('finds a sine at the right bin', () => {
    const n = 1024;
    const fft = new FFT(n);
    const w = hann(n);
    const x = new Float32Array(n);
    for (let i = 0; i < n; i++) x[i] = Math.sin((2 * Math.PI * 50 * i) / n) * w[i];
    const mag = new Float32Array(n / 2 + 1);
    fft.magnitudes(x, mag);
    let best = 0;
    for (let k = 1; k < mag.length; k++) if (mag[k] > mag[best]) best = k;
    expect(best).toBe(50);
    expect(mag[50]).toBeCloseTo(n / 4, 0);
  });
});

describe('pitch tracker on synthetic tones', () => {
  it('hears single notes with the right pitch and time', () => {
    const notes = [48, 55, 60, 64, 67, 72, 76, 81];
    const sig = place(
      notes.map((m, i) => ({ at: 0.5 + i * 0.7, data: tone(m, 0.6) })),
      0.5 + notes.length * 0.7 + 0.5,
    );
    const got = run(sig);
    expect(got.map((d) => d.midi)).toEqual(notes);
    got.forEach((d, i) => expect(Math.abs(d.time - (0.5 + i * 0.7))).toBeLessThan(0.03));
  });

  it('hears the notes of a chord', () => {
    const sig = place(
      [60, 64, 67].map((m) => ({ at: 0.5, data: tone(m, 0.8) })),
      1.6,
    );
    const got = run(sig)
      .map((d) => d.midi)
      .sort((a, b) => a - b);
    expect(got).toEqual([60, 64, 67]);
  });

  it('confirms expected notes quickly and reports others too', () => {
    const sig = place(
      [
        { at: 0.5, data: tone(48, 0.6) },
        { at: 0.5, data: tone(64, 0.6) },
        { at: 1.3, data: tone(65, 0.6) },
      ],
      2.2,
    );
    const got = run(sig, [48, 64]);
    expect(got.filter((d) => d.assisted).map((d) => d.midi).sort()).toEqual([48, 64]);
    // The F was not expected. It is still heard, and flagged as unassisted.
    expect(got.find((d) => d.midi === 65)?.assisted).toBe(false);
  });

  it('does not credit an expected note an octave away from what was played', () => {
    const sig = place([{ at: 0.5, data: tone(60, 0.6) }], 1.5);
    expect(run(sig, [72]).some((d) => d.midi === 72)).toBe(false);
    expect(run(sig, [48]).some((d) => d.midi === 48)).toBe(false);
    const high = place([{ at: 0.5, data: tone(72, 0.6) }], 1.5);
    expect(run(high, [60]).some((d) => d.midi === 60)).toBe(false);
  });

  it('hears the notes of an electric piano, which are little more than one pure tone', () => {
    const pure = (midi: number) => {
      const f = 440 * Math.pow(2, (midi - 69) / 12);
      return Float32Array.from({ length: 0.5 * SR }, (_, i) => {
        const t = i / SR;
        return 0.25 * Math.min(1, t / 0.003) * Math.exp(-t / 1.8) * (Math.sin(2 * Math.PI * f * t) + 0.2 * Math.sin(4 * Math.PI * f * t));
      });
    };
    for (const midi of [50, 57, 60, 62]) {
      const sig = place([{ at: 0.5, data: pure(midi) }], 1.3);
      expect(run(sig, [midi]).map((d) => d.midi)).toEqual([midi]);
      expect(run(sig, [midi + 1]).filter((d) => d.midi === midi + 1)).toEqual([]);
    }
  });

  it('hears a key that is struck again five times a second, with the small noises of the action in between', () => {
    const rnd = mulberry32(5);
    const noise = () => Float32Array.from({ length: Math.round(0.04 * SR) }, (_, i) => 0.05 * (rnd() * 2 - 1) * Math.min(1, i / 60) * Math.exp(-i / (0.006 * SR)));
    const strikes = [0, 1, 2, 3, 4, 5].map((i) => 0.5 + 0.2 * i);
    const sig = place(
      strikes.flatMap((at, i) => [
        { at, data: played(67, 0.17, i % 2 ? 0.26 : 0.3) },
        { at: at + 0.08, data: noise() },
      ]),
      2.4,
    );
    const heard = run(sig, [67]).filter((d) => d.midi === 67);
    expect(heard).toHaveLength(strikes.length);
    heard.forEach((d, i) => expect(Math.abs(d.time - strikes[i])).toBeLessThan(0.03));
  });

  it('does not take the knock of a high key for a low note', () => {
    // As measured on a recording of a grand piano. Frequency, and level beside the note.
    const parts = [[48, 0.32], [82, 0.14], [129, 0.13], [160, 0.09], [196, 0.13], [240, 0.07], [299, 0.18], [351, 0.045], [411, 0.05], [476, 0.056], [541, 0.056], [576, 0.045], [624, 0.035], [753, 0.056], [835, 0.05]];
    const strikes = [0.5, 1, 1.5, 2];
    for (const seed of [1, 2, 3]) {
      const rnd = mulberry32(seed);
      const phases = parts.map(() => rnd() * 2 * Math.PI);
      const knock = Float32Array.from({ length: Math.round(0.5 * SR) }, (_, i) => {
        const t = i / SR;
        return 0.2 * Math.min(1, t / 0.003) * Math.exp(-t / 0.12) * parts.reduce((sum, [f, level], k) => sum + level * Math.sin(2 * Math.PI * f * t + phases[k]), 0);
      });
      const sig = place(strikes.flatMap((at) => [{ at, data: played(86, 0.45, 0.2) }, { at: at + 0.05, data: knock }]), 3);
      expect(run(sig, [86]).map((d) => d.midi), `seed ${seed}`).toEqual(strikes.map(() => 86));
    }
  });

  it('hears a soft key when it was due, under strings that never hold still, and none when nobody plays', () => {
    const due = [0.8, 1.4, 2, 2.6, 3.2, 3.8];
    const chord = [52, 57, 64].map((midi) => ({ at: 0.1, data: strings(midi, 4.4, 0.04) }));
    const hear = (keys: Array<{ at: number; data: Float32Array }>) => {
      const sig = place([...chord, ...keys], 4.6);
      const rnd = mulberry32(5);
      for (let i = 0; i < sig.length; i++) sig[i] += (rnd() - 0.5) * 0.004;
      const tr = new PitchTracker(SR);
      tr.expectedAt = (time) => new Set(due.some((t) => Math.abs(t - time) < 0.25) ? [61] : []);
      const out: Detected[] = [];
      for (let i = 0; i < sig.length; i += 1024) out.push(...tr.process(sig.subarray(i, Math.min(sig.length, i + 1024)), i / SR));
      return out.filter((d) => d.midi === 61).map((d) => d.time);
    };
    const heard = hear(due.map((at) => ({ at, data: tone(61, 0.5, 0.05) })));
    expect(heard).toHaveLength(due.length);
    heard.forEach((time, i) => expect(Math.abs(time - due[i])).toBeLessThan(0.03));
    expect(hear([])).toEqual([]);
  });

  it('follows a piano that is tuned flat', () => {
    const flat = Math.pow(2, -22 / 1200);
    const notes = [60, 62, 64, 65, 67, 69];
    const parts = notes.map((m, i) => {
      const base = tone(m, 0.5);
      // Resample to lower the pitch by 22 cents.
      const data = new Float32Array(Math.floor(base.length / flat));
      for (let j = 0; j < data.length; j++) {
        const pos = j * flat;
        const k = Math.floor(pos);
        data[j] = base[k] * (1 - (pos - k)) + (base[k + 1] ?? 0) * (pos - k);
      }
      return { at: 0.5 + i * 0.6, data };
    });
    const got = run(place(parts, 0.5 + notes.length * 0.6 + 0.5));
    expect(got.map((d) => d.midi)).toEqual(notes);
  });

  it('stays quiet for noise and clicks', () => {
    const rnd = mulberry32(9);
    const sig = new Float32Array(SR * 4);
    for (let k = 0; k < 4; k++) {
      const s = Math.floor((0.5 + k * 0.7) * SR);
      for (let i = 0; i < 5000; i++) sig[s + i] += (rnd() * 2 - 1) * 0.3 * Math.exp(-i / 1000);
    }
    sig[Math.floor(3.4 * SR)] = 0.9;
    expect(run(sig)).toHaveLength(0);
  });

  it('is not fooled by the app counting in', () => {
    const sig = new Float32Array(SR * 4);
    for (let k = 0; k < 6; k++) click(sig, 0.5 + k * 0.5, k % 4 === 0, 0.4);
    expect(run(sig, undefined, SR, CLICK_FREQS)).toHaveLength(0);
    expect(run(sig, [60, 64], SR, CLICK_FREQS)).toHaveLength(0);
    // Even the two keys nearest the click's own pitch are not credited.
    expect(run(sig, [86, 87, 93, 94], SR, CLICK_FREQS)).toHaveLength(0);
  });

  it('hears a note played just after the click, at the time it was played', () => {
    const notes = [60, 62, 64, 65, 67, 69];
    for (const late of [0.035, 0.07]) {
      for (const amp of [0.1, 0.4, 1.2]) {
        const sig = place(
          notes.map((m, i) => ({ at: 0.5 + i * 0.6 + late, data: played(m, 0.5) })),
          0.5 + notes.length * 0.6 + 0.5,
        );
        notes.forEach((_, i) => click(sig, 0.5 + i * 0.6, i % 4 === 0, amp));
        const got = run(sig, notes, SR, CLICK_FREQS);
        expect(got.map((d) => d.midi), `late ${late} click ${amp}`).toEqual(notes);
        got.forEach((d, i) => expect(Math.abs(d.time - (0.5 + i * 0.6 + late)), `late ${late} click ${amp} note ${i}`).toBeLessThan(0.02));
      }
    }
  });

  it('hears a note played together with a loud click', () => {
    const notes = [60, 64, 67, 71];
    const sig = place(
      notes.map((m, i) => ({ at: 0.5 + i * 0.6, data: played(m, 0.5, 0.15) })),
      0.5 + notes.length * 0.6 + 0.5,
    );
    notes.forEach((_, i) => click(sig, 0.5 + i * 0.6, i % 4 === 0, 1.2));
    expect(run(sig, notes, SR, CLICK_FREQS).map((d) => d.midi)).toEqual(notes);
  });

  it('works at 48 kHz, the usual rate on an iPad', () => {
    const rate = 48000;
    const f0 = 440 * Math.pow(2, (64 - 69) / 12);
    const sig = new Float32Array(rate * 2);
    for (let h = 1; h <= 8; h++) {
      for (let i = 0; i < rate; i++) {
        const t = i / rate;
        sig[rate / 2 + i] += (0.3 / h) * Math.min(1, t / 0.004) * Math.exp(-t / 0.8) * Math.sin(2 * Math.PI * h * f0 * t);
      }
    }
    expect(run(sig, undefined, rate).map((d) => d.midi)).toEqual([64]);
  });
});
