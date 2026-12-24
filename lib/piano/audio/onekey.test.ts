import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pitchClass } from '../music/theory';
import { OneKey } from './onekey';

interface Struck {
  midi: number;
  velocity: number;
  when: number;
  up: number | null;
}

/** Someone at the piano, with the clock in our hands. */
function sit() {
  const t0 = Date.now();
  const now = () => (Date.now() - t0) / 1000;
  const struck: Struck[] = [];
  const bowed: Array<{ notes: number[]; velocity: number }> = [];
  const seen: Array<{ midi: number; chord: number; theirs: boolean }> = [];
  let ended = 0;
  let settled = 0;
  const music = new OneKey({
    now,
    onNote: (midi, chord, theirs) => seen.push({ midi, chord, theirs }),
    onEnd: () => (ended += 1),
    sound: {
      press: (midi, velocity, when) => {
        const s: Struck = { midi, velocity, when, up: null };
        struck.push(s);
        return (at) => (s.up = at ?? now());
      },
      strings: (notes, velocity) => bowed.push({ notes, velocity }),
      settle: () => (settled += 1),
    },
  });
  const press = (midi: number, wait = 1200, velocity = 0.6) => {
    music.key(midi, velocity);
    vi.advanceTimersByTime(wait);
  };
  return { music, struck, bowed, seen, press, ended: () => ended, settled: () => settled };
}

describe('a piece for one key', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('goes from beginning to end on any key of the piano', () => {
    for (let key = 21; key <= 108; key++) {
      const s = sit();
      for (let i = 0; i < OneKey.chords; i++) {
        expect(s.music.done).toBe(false);
        s.press(key);
      }
      expect(s.music.done).toBe(true);
      vi.advanceTimersByTime(12_000);
      expect(s.ended()).toBe(1);
      // Every chord spoke, on keys the piano has, and never on the learner's own key or right beside it.
      expect(new Set(s.seen.filter((n) => !n.theirs).map((n) => n.chord)).size).toBe(OneKey.chords);
      for (const n of s.struck) {
        expect(n.midi).toBeGreaterThanOrEqual(21);
        expect(n.midi).toBeLessThanOrEqual(108);
        expect(Math.abs(n.midi - key)).toBeGreaterThan(1);
        expect(n.velocity).toBeLessThanOrEqual(0.9);
      }
      // Nothing is left sounding.
      expect(s.struck.every((n) => n.up !== null)).toBe(true);
    }
  });

  it('is the same piece in every key, a step higher or lower', () => {
    const shapes = [60, 62, 67, 70].map((key) => {
      const s = sit();
      for (let i = 0; i < OneKey.chords; i++) s.press(key);
      vi.advanceTimersByTime(3000);
      // The bass, measured from the learner's own note.
      return Array.from({ length: OneKey.chords }, (_, i) => pitchClass((s.seen.find((n) => !n.theirs && n.chord === i)?.midi ?? 0) - key)).join(' ');
    });
    expect(new Set(shapes).size).toBe(1);
  });

  it('answers a different key with a chord that it belongs to', () => {
    for (let other = 55; other < 67; other++) {
      const s = sit();
      s.press(67);
      for (let i = 0; i < 5; i++) {
        s.press(other);
        s.press(67);
      }
      for (let i = 1; i <= 9; i += 2) {
        const theirs = s.seen.find((n) => n.theirs && n.chord === i)?.midi;
        expect(theirs).toBe(other);
        const chord = s.seen.filter((n) => !n.theirs && n.chord === i).map((n) => pitchClass(n.midi));
        // Their note is in it, or it was left to them because the app would have had the same key.
        const near = s.seen.filter((n) => !n.theirs && n.chord === i).length;
        expect(near).toBeGreaterThan(0);
        expect(chord.includes(pitchClass(other)) || near < 6).toBe(true);
      }
    }
  });

  it('lets quick notes sing over the chord, and moves on when there has been time to hear it', () => {
    const s = sit();
    for (let i = 0; i < 12; i++) s.press(67, 150);
    // Twelve notes in under two seconds bring three or four chords and not twelve.
    expect(s.music.heard).toBeGreaterThanOrEqual(3);
    expect(s.music.heard).toBeLessThanOrEqual(4);
    // All twelve are the learner's, and are shown.
    expect(s.seen.filter((n) => n.theirs)).toHaveLength(12);
  });

  it('is as soft as they are', () => {
    const level = (velocity: number) => {
      const s = sit();
      for (let i = 0; i < 6; i++) s.press(67, 1200, 0.6);
      const before = s.struck.length;
      s.press(67, 1200, velocity);
      const those = s.struck.slice(before);
      return those.reduce((a, n) => a + n.velocity, 0) / those.length;
    };
    expect(level(0.3)).toBeLessThan(level(0.6) * 0.9);
    expect(level(0.9)).toBeGreaterThan(level(0.6) * 1.05);
  });

  it('rolls each chord from the bottom up, after their note and before their next', () => {
    const s = sit();
    for (let i = 0; i < 11; i++) s.press(67, 1000);
    const at = 10 * 1.0;
    const full = s.struck.filter((n) => n.when >= at);
    expect(full.length).toBeGreaterThanOrEqual(5);
    expect(full.map((n) => n.midi)).toEqual(full.map((n) => n.midi).sort((a, b) => a - b));
    expect(full[0].when).toBeGreaterThan(at + 0.03);
    expect(full[full.length - 1].when).toBeLessThan(at + 1);
  });

  it('brings the strings in, and lets them go at the end', () => {
    const s = sit();
    for (let i = 0; i < 4; i++) s.press(67);
    expect(s.bowed).toHaveLength(0);
    for (let i = 4; i < OneKey.chords; i++) s.press(67);
    expect(s.bowed).toHaveLength(OneKey.chords - 4);
    expect(s.bowed.every((b) => b.notes.length === 3)).toBe(true);
    // Loudest where the piece opens out, and quiet again when it ends.
    const loudest = s.bowed.findIndex((b) => b.velocity === Math.max(...s.bowed.map((x) => x.velocity)));
    expect(loudest).toBe(6);
    expect(s.settled()).toBe(1);
  });
});
