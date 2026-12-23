/**
 * The tuner's judgement on its own, fed readings by hand: which string it takes a note for,
 * when it follows another string, and when it ticks one off.
 */

import { describe, expect, it } from 'vitest';
import { OPEN_MIDI, midiToFreq, type StringNo } from '../music/theory';
import { TuningSession, type Heard, type TunerEvent } from './follow';

/** Milliseconds between readings, as the ear gives them. */
const STEP = 64;

const open = (s: StringNo) => midiToFreq(OPEN_MIDI[s]);
const off = (hz: number, cents: number) => hz * Math.pow(2, cents / 1200);

/** A clock and a session, so a test reads as what the learner does. */
function bench(target: StringNo | 'any' = 6) {
  const session = new TuningSession(target);
  let now = 1000;
  const events: TunerEvent[] = [];
  /** Hold a note, or silence, for some seconds. The first reading can carry a pluck. */
  const hear = (hz: number | null, seconds: number, pluck = true) => {
    const n = Math.max(1, Math.round((seconds * 1000) / STEP));
    for (let i = 0; i < n; i++) {
      const p: Heard | null = hz === null ? null : { freq: hz, struck: pluck && i === 0 };
      events.push(...session.hear(p, now));
      now += STEP;
    }
  };
  return { session, events, hear };
}

describe('the tuner, string by string', () => {
  it('ticks a string that holds in tune and asks for the next one', () => {
    const b = bench();
    b.hear(open(6), 1);
    expect(b.events).toEqual([{ kind: 'tuned', string: 6 }]);
    expect(b.session.target).toBe(5);
    expect(b.session.reading).toBeNull();
  });

  it('shows how far off a string is, and does not tick it', () => {
    const b = bench();
    b.hear(off(open(6), -22), 2);
    expect(b.events).toEqual([]);
    expect(b.session.reading?.string).toBe(6);
    expect(b.session.reading?.off).toBeCloseTo(-22, 0);
  });

  it('needs the string to hold in tune, not pass through', () => {
    const b = bench();
    // A peg turned straight through the note: in tune for a fifth of a second on the way.
    for (const c of [-30, -20, -10, 0, 0, 0, 10, 20, 30]) b.hear(off(open(6), c), STEP / 1000, false);
    expect(b.events).toEqual([]);
  });

  it('keeps a slack string as the string asked for, however flat', () => {
    for (const flat of [-100, -200, -300]) {
      const b = bench();
      b.hear(off(open(6), flat), 2);
      expect(b.session.target, `${flat} cents`).toBe(6);
      expect(b.session.reading?.string, `${flat} cents`).toBe(6);
      expect(b.session.reading?.off, `${flat} cents`).toBeCloseTo(flat, 0);
      expect(b.events, `${flat} cents`).toEqual([]);
    }
  });

  it("takes the string's own octave harmonic for the string", () => {
    const b = bench();
    b.hear(off(open(6) * 2, 8), 0.5);
    expect(b.session.reading?.string).toBe(6);
    expect(b.session.reading?.off).toBeCloseTo(8, 0);
  });

  it('follows another string once it is plainly that one, and not before', () => {
    const b = bench();
    b.hear(open(5), (3 * STEP) / 1000);
    expect(b.session.target).toBe(6);
    expect(b.session.reading).toBeNull();
    b.hear(open(5), (2 * STEP) / 1000, false);
    expect(b.events).toEqual([{ kind: 'followed', string: 5 }]);
    expect(b.session.reading?.string).toBe(5);
  });

  it('follows each of the other strings from each string', () => {
    for (const from of [6, 5, 4, 3, 2, 1] as StringNo[])
      for (const to of [6, 5, 4, 3, 2, 1] as StringNo[]) {
        if (from === to) continue;
        const b = bench(from);
        b.hear(off(open(to), 12), 0.4);
        expect(b.session.target, `${from} to ${to}`).toBe(to);
        expect(b.session.reading?.off, `${from} to ${to}`).toBeCloseTo(12, 0);
      }
  });

  it('is not turned by a stray reading or two from another string', () => {
    const b = bench();
    b.hear(off(open(6), -15), 0.5);
    b.hear(open(2), (2 * STEP) / 1000, false);
    b.hear(off(open(6), -15), 0.5, false);
    expect(b.session.target).toBe(6);
    expect(b.events).toEqual([]);
    expect(b.session.reading?.off).toBeCloseTo(-15, 0);
  });

  it('holds back a reading far from every string until it has lasted', () => {
    const b = bench();
    // Between the A and D strings: no string's own note, and nowhere near the low E asked for or its octave.
    const stray = off(open(4), -250);
    b.hear(stray, (3 * STEP) / 1000);
    expect(b.session.reading).toBeNull();
    b.hear(stray, (2 * STEP) / 1000, false);
    expect(b.session.reading?.string).toBe(6);
    expect(b.session.reading?.off).toBeGreaterThan(600);
  });

  it('does not take the string just ticked, still ringing, for the next one', () => {
    const b = bench();
    b.hear(open(6), 1);
    expect(b.session.target).toBe(5);
    // The low E rings on for three more seconds.
    b.hear(open(6), 3, false);
    expect(b.session.target).toBe(5);
    expect(b.session.reading).toBeNull();
    expect(b.events).toEqual([{ kind: 'tuned', string: 6 }]);
  });

  it('goes back to a ticked string when it is plucked again', () => {
    const b = bench();
    b.hear(open(6), 1);
    b.hear(open(6), 1, false);
    b.hear(off(open(6), 3), 0.5, true);
    expect(b.session.target).toBe(6);
    expect(b.session.reading?.string).toBe(6);
    // It is not ticked a second time.
    expect(b.events.filter((e) => e.kind === 'tuned')).toHaveLength(1);
  });

  it('moves on from a ticked string to the next pluck, whichever string that is', () => {
    const b = bench();
    b.hear(open(6), 1);
    b.hear(null, 0.3);
    b.hear(off(open(4), -40), 0.6);
    expect(b.session.target).toBe(4);
    expect(b.session.reading?.off).toBeCloseTo(-40, 0);
  });

  it('rests the needle when the note has gone', () => {
    const b = bench();
    b.hear(off(open(6), 20), 0.5);
    b.hear(null, 0.4);
    expect(b.session.reading).not.toBeNull();
    b.hear(null, 0.4);
    expect(b.session.reading).toBeNull();
  });

  it('ticks all six in order and says so once', () => {
    const b = bench();
    for (const s of [6, 5, 4, 3, 2, 1] as StringNo[]) {
      b.hear(off(open(s), 2), 1.2);
      b.hear(null, 0.8);
    }
    expect(b.events.filter((e) => e.kind === 'tuned').map((e) => (e as { string: StringNo }).string)).toEqual([6, 5, 4, 3, 2, 1]);
    expect(b.events.filter((e) => e.kind === 'finished')).toHaveLength(1);
    expect(b.session.done.size).toBe(6);
    // Checking a string again afterwards does not finish twice.
    b.hear(open(3), 1.2);
    expect(b.events.filter((e) => e.kind === 'finished')).toHaveLength(1);
  });

  it('can be tuned in any order', () => {
    const b = bench();
    for (const s of [1, 3, 6, 2, 5, 4] as StringNo[]) {
      b.hear(open(s), 1.4);
      b.hear(null, 0.8);
    }
    expect(b.session.done.size).toBe(6);
    expect(b.events.filter((e) => e.kind === 'finished')).toHaveLength(1);
  });

  it('starts afresh on the string the learner chooses', () => {
    const b = bench();
    b.hear(off(open(6), -30), 0.5);
    b.session.choose(2);
    expect(b.session.target).toBe(2);
    b.hear(off(open(2), 10), 0.5);
    expect(b.session.reading?.string).toBe(2);
    expect(b.session.reading?.off).toBeCloseTo(10, 0);
  });

  it('names whichever string is plucked when set to listen for any', () => {
    const b = bench('any');
    for (const s of [4, 1, 6] as StringNo[]) {
      b.hear(off(open(s), -9), 0.4);
      expect(b.session.reading?.string).toBe(s);
      expect(b.session.reading?.off).toBeCloseTo(-9, 0);
      b.hear(null, 0.8);
    }
    expect(b.session.target).toBe('any');
  });
});
