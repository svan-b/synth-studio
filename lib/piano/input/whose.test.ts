import { afterEach, describe, expect, it, vi } from 'vitest';
import { piano } from '../audio/engine';
import { listener } from './listen';
import { mayBeOurs, type Heard, type Moment } from './whose';

const heard = (midi: number, time: number, assisted = true): Heard => ({ midi, time, assisted });
const moment = (m: Partial<Moment>): Moment => ({ asked: null, waits: false, sent: [], clicks: [], late: 0.03, before: [], ...m });

describe('whether a note is the app’s own', () => {
  it('takes every note where the music asks for nothing', () => {
    expect(mayBeOurs(heard(60, 1), moment({ sent: [{ midi: 60, at: 1 }] }))).toBe(false);
  });

  it('keeps the note that was asked for, whatever the app plays, once the app has played it before', () => {
    const sent = [
      { midi: 48, at: 0 },
      { midi: 48, at: 1 },
    ];
    expect(mayBeOurs(heard(60, 1.03), moment({ asked: new Set([60]), waits: true, sent }))).toBe(false);
    // With a beat the learner and the app strike together all the time, so there it is always kept.
    expect(mayBeOurs(heard(60, 1.03), moment({ asked: new Set([60]), sent: sent.slice(1) }))).toBe(false);
  });

  it('does not let the music go on for an overtone of a note the app plays for the first time', () => {
    const at = moment({ asked: new Set([60]), waits: true, sent: [{ midi: 48, at: 1 }] });
    expect(mayBeOurs(heard(60, 1.03), at)).toBe(true);
    expect(mayBeOurs(heard(60, 1.6), at)).toBe(false);
    expect(mayBeOurs(heard(60, 1.03), { ...at, asked: new Set([60]), sent: [{ midi: 49, at: 1 }] })).toBe(false);
  });

  it('believes a note less when it was only made out late', () => {
    const at = moment({
      asked: new Set([60]),
      waits: true,
      sent: [
        { midi: 60, at: 0 },
        { midi: 60, at: 1 },
      ],
    });
    expect(mayBeOurs(heard(60, 1.02, true), at)).toBe(false);
    expect(mayBeOurs(heard(60, 1.02, false), at)).toBe(true);
  });

  it('tells nobody of a slip that is the app’s own note, or another sound of the strike just heard', () => {
    const at = moment({ asked: new Set([64]), sent: [{ midi: 55, at: 2 }] });
    expect(mayBeOurs(heard(55, 2.04), at)).toBe(true);
    expect(mayBeOurs(heard(67, 2.04), at)).toBe(true);
    expect(mayBeOurs(heard(76, 3), moment({ asked: new Set([64]), before: [heard(64, 3)] }))).toBe(true);
  });

  it('tells nobody of a slip when the app plays or clicks and nothing is due from the learner', () => {
    const nothing = new Set<number>();
    for (const at of [moment({ asked: nothing, sent: [{ midi: 48, at: 2 }] }), moment({ asked: nothing, clicks: [1, 2] })]) {
      expect(mayBeOurs(heard(65, 2.04), at)).toBe(true);
      expect(mayBeOurs(heard(65, 2.5), at)).toBe(false);
    }
    // While something is due, a click hides no slip.
    expect(mayBeOurs(heard(65, 2.04), moment({ asked: new Set([64]), clicks: [1, 2] }))).toBe(false);
  });

  it('takes a note for a slip only near the key that was due, or in another octave of it', () => {
    const at = moment({ asked: new Set([71]) });
    expect([70, 73, 64, 60, 59, 83, 47].map((m) => mayBeOurs(heard(m, 3), at))).toEqual([false, false, false, false, false, false, false]);
    expect([46, 52, 88].map((m) => mayBeOurs(heard(m, 3), at))).toEqual([true, true, true]);
    // Either hand may have slipped when both have a note.
    expect(mayBeOurs(heard(46, 3), moment({ asked: new Set([71, 48]) }))).toBe(false);
    // Music that waits lets the learner look for the key wherever they like.
    expect(mayBeOurs(heard(46, 3), { ...at, waits: true })).toBe(false);
  });

  it('still tells of a slip', () => {
    // On its own, and a moment after the app came in.
    expect(mayBeOurs(heard(65, 3), moment({ asked: new Set([64]) }))).toBe(false);
    expect(mayBeOurs(heard(65, 2.5), moment({ asked: new Set([64]), sent: [{ midi: 48, at: 2 }] }))).toBe(false);
    // Together with the app, on a key that has nothing to do with what it plays.
    expect(mayBeOurs(heard(65, 2.02), moment({ asked: new Set([64]), sent: [{ midi: 48, at: 2 }] }))).toBe(false);
  });
});

describe('the app beside a piano that is heard through the microphone', () => {
  const balance = (over: number | null) => {
    const measureAgain = vi.fn();
    (listener as unknown as { balance(t: { over: number | null; measureAgain(): void }): void }).balance({ over, measureAgain });
    return measureAgain;
  };
  afterEach(() => {
    listener.stop();
    vi.restoreAllMocks();
  });

  it('turns itself down when it is much louder, comes back up, and never goes above its own level', () => {
    const under = vi.spyOn(piano, 'under').mockImplementation(() => undefined);
    expect(balance(null)).not.toHaveBeenCalled();
    // Close enough is left alone.
    balance(5);
    expect(under).not.toHaveBeenCalled();
    expect(balance(9)).toHaveBeenCalled();
    expect(under).toHaveBeenLastCalledWith(-7);
    // Far too loud: no more than twelve decibels down.
    balance(20);
    expect(under).toHaveBeenLastCalledWith(-12);
    balance(-30);
    expect(under).toHaveBeenLastCalledWith(0);
  });
});
