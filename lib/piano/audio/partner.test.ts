import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseScore, type Score } from '../music/score';
import type { Hand } from '../music/theory';
import { Partner, Touch, easyBeat, partnersNotes, type PartnerOptions } from './partner';

/** Everything the partner did, on a clock that the test moves. */
function sit(score: Score, mine: Set<string>, more: Partial<PartnerOptions> = {}) {
  let at = 0;
  const log: Array<{ midi: number; on: number; off: number | null; velocity: number }> = [];
  const partner = new Partner(score, {
    mine,
    tune: 'R',
    beatSeconds: 1,
    touch: new Touch(() => null),
    now: () => at,
    sound: {
      press(midi, velocity, when) {
        const entry = { midi, on: Math.round(when * 100) / 100, off: null as number | null, velocity };
        log.push(entry);
        return (off) => {
          entry.off = Math.round((off ?? at) * 100) / 100;
        };
      },
    },
    ...more,
  });
  /** Let time pass, a hundredth of a second at a time, as the clock and the timers do together. */
  const wait = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds * 100); i++) {
      at = Math.round((at + 0.01) * 100) / 100;
      vi.advanceTimersByTime(10);
    }
  };
  const play = (beat: number, velocity: number | null = null) => {
    partner.reach(beat, velocity);
    partner.goOn();
  };
  return { partner, log, wait, play, now: () => at, struck: () => log.map((n) => n.midi) };
}

const byHand = (score: Score, hand: Hand) => new Set(score.notes.filter((n) => n.hand === hand).map((n) => n.id));

/** A bass note a measure for the left hand, and four quarter notes for the right. */
const SONG = parseScore({ rh: 'C5q D5q E5q F5q | G5q F5q E5q D5q | C5w', lh: 'C3w | G2w | C3w' });

describe('a partner at the piano', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('comes in with the learner and never before them', () => {
    const s = sit(SONG, byHand(SONG, 'L'));
    s.partner.open();
    s.wait(5);
    expect(s.struck()).toEqual([]);
    s.play(0);
    expect(s.log).toMatchObject([{ midi: 72, on: 5 }]);
  });

  it('goes on to the next note of the learner, and waits there with its last note ringing', () => {
    const s = sit(SONG, byHand(SONG, 'L'));
    s.play(0);
    s.wait(8);
    expect(s.log.map((n) => [n.midi, n.on])).toEqual([[72, 0], [74, 1], [76, 2], [77, 3]]);
    expect(s.log.map((n) => n.off !== null)).toEqual([true, true, true, false]);
    s.play(4);
    s.wait(0.1);
    expect(s.log[3].off).toBeCloseTo(8.05);
    expect(s.log[4]).toMatchObject({ midi: 79, on: 8 });
  });

  it('drops what it had left when the learner comes sooner', () => {
    const s = sit(SONG, byHand(SONG, 'L'));
    s.play(0);
    s.wait(2.5);
    s.play(4);
    s.wait(0.5);
    expect(s.struck()).toEqual([72, 74, 76, 79]);
  });

  it('is not slowed down by one hesitation, and is by playing that is slower', () => {
    const quarters = parseScore({ rh: 'C5q D5q E5q F5q | G5q F5q E5q D5q | C5w', lh: 'C3e G3e C3e G3e C3e G3e C3e G3e | C3e G3e C3e G3e C3e G3e C3e G3e | C3w' });
    const s = sit(quarters, byHand(quarters, 'R'));
    s.play(0);
    for (const [beat, gap] of [[1, 1], [2, 1.7], [3, 1]] as const) {
      s.wait(gap);
      s.play(beat);
    }
    expect(s.partner.beatSeconds).toBeCloseTo(1);
    for (const beat of [4, 5, 6, 7]) {
      s.wait(1.6);
      s.play(beat);
    }
    expect(s.partner.beatSeconds).toBeGreaterThan(1.25);
    expect(s.partner.beatSeconds).toBeLessThan(1.6);
  });

  it('does not sink when the learner answers a moment after each note is due', () => {
    const long = parseScore({ rh: Array.from({ length: 16 }, () => 'C5q D5q E5q F5q').join(' | '), lh: Array.from({ length: 16 }, () => 'C3q G2q C3q G2q').join(' | ') });
    const s = sit(long, byHand(long, 'L'));
    s.play(0);
    for (let beat = 1; beat < 60; beat++) {
      s.wait(s.partner.dueIn() + 0.2);
      s.play(beat);
    }
    expect(s.partner.beatSeconds).toBeLessThan(1.35);
  });

  it('follows a learner who plays faster', () => {
    const s = sit(SONG, byHand(SONG, 'R'), { beatSeconds: 1 });
    s.play(0);
    for (let beat = 1; beat < 8; beat++) {
      s.wait(0.6);
      s.play(beat);
    }
    expect(s.partner.beatSeconds).toBeLessThan(0.75);
  });

  it('goes on as it was after the learner has stopped to look for a key', () => {
    const s = sit(SONG, byHand(SONG, 'L'));
    s.play(0);
    s.wait(25);
    // Nothing is left sounding for someone who has walked away.
    expect(s.log.every((n) => n.off !== null)).toBe(true);
    s.play(4);
    expect(s.partner.beatSeconds).toBe(1);
  });

  it('plays an opening that comes before the learner, and the ending after them', () => {
    const music = parseScore({ rh: 'C5q D5q E5q F5q | G5h E5h | C5q D5q E5h', lh: 'r w | C3w | G2w'.replace('r w', 'rw') });
    const s = sit(music, new Set(music.notes.filter((n) => n.hand === 'L').map((n) => n.id)));
    s.partner.open();
    expect(s.partner.dueIn()).toBeCloseTo(4.5, 1);
    s.wait(6);
    expect(s.struck()).toEqual([72, 74, 76, 77]);
    s.play(4);
    s.wait(4);
    s.play(8);
    expect(s.partner.tail()).toBeCloseTo(4);
    s.wait(4.5);
    expect(s.struck().slice(-3)).toEqual([72, 74, 76]);
    expect(s.log.every((n) => n.off !== null)).toBe(true);
  });

  it('waits while the keys of a chord are found one by one', () => {
    const music = parseScore({ rh: 'C5e D5e E5e F5e G5h | C5w', lh: 'C3+E3+G3w | C3w' });
    const s = sit(music, byHand(music, 'L'));
    s.partner.reach(0);
    s.wait(3);
    expect(s.struck()).toEqual([72]);
    s.partner.goOn();
    s.wait(0.6);
    expect(s.log[1]).toMatchObject({ midi: 74, on: 3.5 });
  });

  it('lets go of a key the learner has taken over only when they do', () => {
    const music = parseScore({ rh: 'C4h E4h | C4w', lh: 'C4+G3q G3q G3q G3q | C4w' });
    const s = sit(music, new Set(music.notes.filter((n) => n.hand === 'R' && n.start === 2).map((n) => n.id)));
    s.partner.open();
    s.wait(1);
    s.partner.key(60, true);
    s.wait(2.4);
    expect(s.log.find((n) => n.midi === 60)?.off).toBeNull();
    s.partner.key(60, false);
    expect(s.log.find((n) => n.midi === 60)?.off).toBeCloseTo(3.4);
  });

  it('plays louder and softer with the learner, and stays under them when they have the tune', () => {
    const s = sit(SONG, byHand(SONG, 'R'));
    s.play(0, 0.5);
    const before = s.log[0].velocity;
    for (let beat = 1; beat < 4; beat++) {
      s.wait(1);
      s.play(beat, 0.5);
    }
    // One key struck hard hardly moves it. When the learner means it, the music grows with them.
    s.wait(1);
    s.play(4, 0.8);
    expect(s.log[1].velocity).toBeGreaterThan(before);
    expect(s.log[1].velocity).toBeLessThan(before * 1.15);
    for (const beat of [5, 6, 7]) {
      s.wait(1);
      s.play(beat, 0.8);
    }
    s.wait(1);
    s.play(8, 0.8);
    expect(s.log[2].velocity).toBeGreaterThan(before * 1.15);
    const tune = sit(SONG, byHand(SONG, 'L'));
    tune.play(0);
    expect(tune.log[0].velocity).toBeGreaterThan(before);
  });

  it('plays as firmly as the piece asks, against how the learner usually plays', () => {
    const strength = (n: { start: number }) => (n.start < 4 ? 0.4 : 0.6);
    const s = sit(SONG, byHand(SONG, 'R'), { strength, touch: new Touch(() => 0.5) });
    s.play(0, 0.4);
    expect(s.log[0].velocity).toBeCloseTo(0.4 * 0.8);
    for (let beat = 1; beat <= 4; beat++) {
      s.wait(1);
      s.play(beat, 0.5);
    }
    expect(s.log[1].velocity).toBeCloseTo(0.6);
  });

  it('leaves alone a key the learner is about to strike themselves', () => {
    const music = parseScore({ rh: 'C4q E4q G4h', lh: 'C4+C3w' });
    expect(partnersNotes(music, byHand(music, 'R')).map((n) => n.midi)).toEqual([48]);
  });

  it('sets out at a pace at which the learner can find their keys', () => {
    const quick = parseScore({ tempo: 120, rh: 'C5e D5e E5e F5e G5e A5e B5e C6e', lh: 'C3w' });
    expect(easyBeat(quick, byHand(quick, 'R'))).toBeCloseTo(1.3);
    expect(easyBeat(quick, byHand(quick, 'L'))).toBeCloseTo(0.65);
  });

  it('stops at once with nothing left sounding', () => {
    const s = sit(SONG, byHand(SONG, 'L'));
    s.play(0);
    s.wait(1.5);
    s.partner.stop();
    s.wait(5);
    expect(s.struck()).toEqual([72, 74]);
    expect(s.log.every((n) => n.off !== null)).toBe(true);
  });
});
