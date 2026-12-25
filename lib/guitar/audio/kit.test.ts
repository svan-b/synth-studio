import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { midiToFreq } from '../music/theory';
import { arrange, bassSound, drumSound, levelled, type BandVoice, type Feel, FEEL_LABEL } from './band';
import { bassFor, layerFor, readKit } from './kit';
import { parseScore } from '../music/score';
import { Biquad } from './synth';

/** The file the app ships. */
const file = fs.readFileSync(path.resolve(__dirname, '../../../public/guitar/band.bin'));
const kit = readKit(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);

const peak = (x: Float32Array) => x.reduce((a, v) => Math.max(a, Math.abs(v)), 0);

/** The loudest tenth of a second as a small speaker gives it, in decibels. */
function loud(x: Float32Array, rate: number): number {
  const y = x.slice();
  Biquad.highpass(rate, 190, 0.6).process(y);
  const span = Math.min(y.length, Math.round(0.1 * rate));
  let best = 0;
  for (let at = 0; at + span <= y.length; at += Math.round(0.01 * rate)) {
    let s = 0;
    for (let i = at; i < at + span; i++) s += y[i] * y[i];
    best = Math.max(best, s / span);
  }
  return 10 * Math.log10(best + 1e-12);
}

/** How much of a frequency there is, by Goertzel. */
function tone(x: Float32Array, rate: number, hz: number): number {
  const w = (2 * Math.PI * hz) / rate;
  let a = 0;
  let b = 0;
  for (let i = 0; i < x.length; i++) {
    a += x[i] * Math.cos(w * i);
    b += x[i] * Math.sin(w * i);
  }
  return Math.hypot(a, b) / x.length;
}

describe('the recorded band', () => {
  it('comes with every sound it can be asked for', () => {
    for (const voice of ['kick', 'snare', 'rim', 'brush', 'hat', 'openhat', 'ride', 'crash', 'tom']) {
      for (let v = 0.05; v <= 1; v += 0.05) {
        for (let turn = 0; turn < 6; turn++) {
          const name = layerFor(voice, v, turn);
          expect(name, voice).not.toBeNull();
          expect(kit.has(name as string), `${name}`).toBe(true);
        }
      }
    }
    // What was never recorded is made by the app.
    expect(layerFor('stick', 0.8, 0)).toBeNull();
    expect(layerFor('shaker', 0.8, 0)).toBeNull();
  });

  it('is small enough to carry', () => {
    expect(file.byteLength).toBeLessThan(4_000_000);
  });

  it('plays a harder hit from a harder recording, and does not repeat one recording in a row of hats', () => {
    expect(layerFor('kick', 0.5, 0)).not.toBe(layerFor('kick', 0.95, 0));
    expect(layerFor('hat', 0.6, 0)).not.toBe(layerFor('hat', 0.6, 1));
  });

  it('takes a fill down the drums', () => {
    expect([0, 1, 2].map((turn) => layerFor('tom', 0.8, turn))).toEqual(['tom1:1', 'tom2:1', 'tom3:1']);
  });

  it('finds a bass note close by for every note the band plays', () => {
    const wanted = new Set<number>();
    for (const feel of Object.keys(FEEL_LABEL) as Feel[]) {
      const score = parseScore({ chart: 'G | C | D | Em | Am | F | Bm | E | A | B7 | G/B | C7', strum: 'D.D.D.D.', tempo: 100, time: [4, 4] });
      for (const h of arrange(score, { feel }).hits) if (h.voice === 'bass') wanted.add(h.midi as number);
    }
    expect(wanted.size).toBeGreaterThan(8);
    for (const midi of Array.from(wanted)) {
      const found = bassFor(kit, midi);
      expect(found).not.toBeNull();
      expect(kit.has(found!.name)).toBe(true);
      expect(found!.speed).toBeGreaterThan(0.84);
      expect(found!.speed).toBeLessThan(1.27);
      const root = Number(found!.name.slice(5));
      expect(root + 12 * Math.log2(found!.speed)).toBeCloseTo(midi, 6);
    }
  });

  it('plays its bass notes in tune', () => {
    kit.forEach((s, name) => {
      if (!name.startsWith('bass:')) return;
      const hz = midiToFreq(Number(name.slice(5)));
      const cut = s.data.subarray(Math.round(0.15 * s.rate), Math.round(1.6 * s.rate));
      let best = 0;
      let at = 0;
      for (let cents = -60; cents <= 60; cents += 5) {
        // The second harmonic, which a bass gives most of.
        const t = tone(cut, s.rate, 2 * hz * Math.pow(2, cents / 1200));
        if (t > best) {
          best = t;
          at = cents;
        }
      }
      expect(Math.abs(at), name).toBeLessThanOrEqual(15);
    });
  });

  it('starts and ends in silence, and never comes near the top of the scale', () => {
    kit.forEach((s, name) => {
      const x = levelled(name, s.data, s.rate);
      expect(Math.abs(x[0]), name).toBeLessThan(1e-3);
      expect(Math.abs(x[x.length - 1]), name).toBeLessThan(1e-3);
      expect(peak(x), name).toBeLessThanOrEqual(0.5);
      expect(peak(x), name).toBeGreaterThan(0.02);
    });
  });

  it('sounds as loud as the made up sounds it stands in for', () => {
    const made = (voice: Exclude<BandVoice, 'bass' | 'tune'>) => loud(drumSound(voice, 44100), 44100);
    const real = (name: string) => {
      const s = kit.get(name)!;
      return loud(levelled(name, s.data, s.rate), s.rate);
    };
    for (const [voice, name] of [
      ['kick', 'kick:2'],
      ['snare', 'snare:4'],
      ['rim', 'rim:2'],
      ['tom', 'tom2:1'],
    ] as const) {
      expect(Math.abs(real(name) - made(voice)), name).toBeLessThan(3.5);
    }
    const s = kit.get('bass:36')!;
    expect(Math.abs(loud(levelled('bass:36', s.data, s.rate), s.rate) - loud(bassSound(36, 44100), 44100))).toBeLessThan(4);
  });

  it('leaves the recording itself as it was', () => {
    const s = kit.get('snare:2')!;
    const before = s.data.slice(0, 200);
    levelled('snare:2', s.data, s.rate);
    expect(Array.from(s.data.slice(0, 200))).toEqual(Array.from(before));
  });
});
