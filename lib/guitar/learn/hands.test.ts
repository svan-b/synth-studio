/** How quick the hands are, and the beat that follows from it. */

import { describe, expect, it } from 'vitest';
import { allSongs, songFit, songInfoFor, songScore } from '../content/catalog';
import type { ChangeStat } from '../engine/follow';
import { changeRoom, parseScore } from '../music/score';
import { changeSeconds, fitBeat, fitBpm, fromMinutes, noteChanges, noteMinute, noteRun, pairKey, pairOf, quicker, roomFor, type HandLog } from './hands';

const DAY = '2026-12-10';
const change = (over: Partial<ChangeStat>): ChangeStat => ({ from: 'A', to: 'D', measure: 0, state: 'ok', ...over });
const known = (times: Record<string, number>): HandLog => Object.fromEntries(Object.keys(times).map((k) => [k, { s: times[k], n: 10, on: DAY }]));

describe('how long a change takes these hands', () => {
  it('is guessed from the fingers that move until it has been heard', () => {
    // Em to E7 is close by. G to C moves three fingers.
    expect(changeSeconds({}, 'Em', 'E7')).toBeLessThan(changeSeconds({}, 'G', 'C'));
    // A first try at a three finger change takes five or six seconds: ten or twelve in a minute.
    expect(60 / changeSeconds({}, 'G', 'C')).toBeGreaterThan(9);
    expect(60 / changeSeconds({}, 'G', 'C')).toBeLessThan(13);
    // A chord with no shape to look at is taken to be a slow one, and does not throw.
    expect(changeSeconds({}, 'G', 'H#')).toBeGreaterThan(3);
  });

  it('is the same whichever way round', () => {
    expect(pairKey('D', 'A')).toBe(pairKey('A', 'D'));
    const log = noteChanges({}, [change({ seconds: 3 })], DAY);
    expect(changeSeconds(log, 'D', 'A')).toBe(3);
  });

  it('is taken from the changes that rang at once, where there are any', () => {
    const log = noteChanges({}, [change({ seconds: 2 }), change({ seconds: 2.4 }), change({ seconds: 9, state: 'late' })], DAY);
    expect(changeSeconds(log, 'A', 'D')).toBeCloseTo(2.2);
    expect(log[pairKey('A', 'D')]).toMatchObject({ n: 3, on: DAY });
  });

  it('believes a quicker time sooner than a slower one, and leaves out a pause for something else', () => {
    const start = known({ 'A|D': 4 });
    const quicker = changeSeconds(noteChanges(start, [change({ seconds: 2 })], DAY), 'A', 'D');
    const slower = changeSeconds(noteChanges(start, [change({ seconds: 6 })], DAY), 'A', 'D');
    expect(4 - quicker).toBeGreaterThan(slower - 4);
    expect(noteChanges(start, [change({ seconds: 40 })], DAY)).toEqual(start);
    // The same chord twice is no change at all.
    expect(noteChanges(start, [change({ to: 'A', seconds: 1 })], DAY)).toEqual(start);
  });

  it('gets quicker for a change not heard yet when the others get quicker, but not by as much', () => {
    const fresh = changeSeconds({}, 'G', 'C');
    const quick = known({ 'A|D': 1, 'A|E7': 1 });
    const guess = changeSeconds(quick, 'G', 'C');
    expect(guess).toBeLessThan(fresh);
    expect(guess).toBeGreaterThan(1);
  });

  it('is read from the minute of changes too', () => {
    expect(changeSeconds(noteMinute({}, 'A', 'D', 20, DAY), 'A', 'D')).toBe(3);
    // One or two in a minute was not a real try.
    expect(noteMinute({}, 'A', 'D', 2, DAY)).toEqual({});
    const from = fromMinutes({ 'A|D': { history: [['2026-01-01', 5], ['2026-12-01', 20], ['2026-12-02', 20], ['2026-12-03', 20]] }, broken: {} });
    expect(changeSeconds(from, 'A', 'D')).toBeCloseTo(3, 1);
    expect(Object.keys(from)).toEqual(['A|D']);
  });

  it('is put right by a run with the beat: down when the changes came in time, up when most did not', () => {
    const start = known({ 'A|D': 4 });
    const run = (states: ChangeStat['state'][], room: number) => states.map((state) => change({ state, room }));
    expect(changeSeconds(noteRun(start, run(['ok', 'ok', 'ok', 'late'], 2), DAY), 'A', 'D')).toBe(3);
    expect(changeSeconds(noteRun(start, run(['late', 'wrong', 'late', 'ok'], 5), DAY), 'A', 'D')).toBeGreaterThan(4);
    // Made with time to spare says nothing new. Nor does missing one there was no time for.
    expect(noteRun(start, run(['ok', 'ok'], 6), DAY)).toEqual(start);
    expect(noteRun(start, run(['late', 'late'], 1), DAY)).toEqual(start);
    // Half and half is no evidence either way.
    expect(noteRun(start, run(['ok', 'late'], 2), DAY)).toEqual(start);
  });

  it('never leaves the times a hand can have', () => {
    let log: HandLog = {};
    for (let i = 0; i < 40; i++) log = noteChanges(log, [change({ seconds: 0.01 })], DAY);
    expect(changeSeconds(log, 'A', 'D')).toBeGreaterThanOrEqual(0.3);
    for (let i = 0; i < 40; i++) log = noteRun(log, [change({ state: 'wrong', room: 30 })], DAY);
    expect(changeSeconds(log, 'A', 'D')).toBeLessThanOrEqual(12);
  });
});

describe('a chord held in a shape asked for by name', () => {
  const barre = { G: 'barre6', A: 'barre6', D: 'barre5' };
  const high = parseScore({ chart: 'G | A | D | A', strum: 'D.D.D.D.', variants: barre });
  const open = parseScore({ chart: 'G | A | D | A', strum: 'D.D.D.D.' });

  it('is another chord to the hands, with times of its own', () => {
    const log = known({ 'A|D': 0.6, 'A|G': 0.6 });
    expect(changeRoom(high).map((c) => pairKey(c.from, c.to, c.held))).toEqual(['A^6|G^6', 'A^6|D^5', 'A^6|D^5']);
    expect(changeRoom(open).every((c) => c.held === undefined)).toBe(true);
    // Quick open chords do not make quick barre chords, so the beat is not set by them.
    expect(fitBpm(high, log)).toBeLessThan(fitBpm(open, log) * 0.75);
    const after = noteChanges(log, changeRoom(high).map((c) => ({ from: c.from, to: c.to, held: c.held, measure: 0, state: 'ok' as const, seconds: 2 })), DAY);
    expect(after[pairKey('A', 'D')].s).toBe(0.6);
    expect(after['A^6|D^5'].s).toBe(2);
    expect(pairOf('A^6|D^5')).toEqual({ chords: ['A', 'D'], small: [false, false], shape: ['barre6', 'barre5'] });
  });

  it('is quick to reach where the whole hand only slides', () => {
    expect(changeSeconds({}, 'G', 'A', ['^6', '^6'])).toBeLessThan(3);
    expect(changeSeconds({}, 'A', 'D', ['^6', '^5'])).toBeGreaterThan(changeSeconds({}, 'G', 'A', ['^6', '^6']));
  });
});

describe('the beat these hands can keep', () => {
  const chart = 'A | D | A | D | A | D | A | D';
  const bar = parseScore({ chart, strum: 'bar', tempo: 100 });
  const beat = parseScore({ chart, strum: 'D.D.D.D.', tempo: 100 });

  it('gives each change the time it takes, however the song is strummed', () => {
    const log = known({ 'A|D': 2 });
    // One strum a bar leaves four beats for the change: two seconds is half a second a beat.
    expect(fitBpm(bar, log)).toBeCloseTo(120);
    // A strum on every beat leaves two at the most, with the strum before the change left out.
    expect(fitBpm(beat, log)).toBeCloseTo(60);
  });

  it('is set by the changes that come round and round, not by one that comes once', () => {
    const mostly = parseScore({ chart: 'A | D | A | D | A | D | A | D | A | G | D | A | D | A | D | A', strum: 'bar', tempo: 100 });
    const log = known({ 'A|D': 1, 'A|G': 8, 'D|G': 1 });
    expect(fitBeat(mostly, log).hard).toMatchObject({ seconds: 1 });
    const often = parseScore({ chart: 'A | G | A | G | A | D', strum: 'bar', tempo: 100 });
    expect(fitBeat(often, log).hard).toMatchObject({ seconds: 8 });
  });

  it('has nothing to say about music with no change in it', () => {
    const still = parseScore({ chart: 'Em | Em | Em', strum: 'D.D.D.D.' });
    expect(fitBeat(still, {})).toEqual({ bpm: Infinity, hard: null });
  });

  it('is always easier with less of the strum, in every song', () => {
    const slow = known({ 'A|E7': 3 });
    for (const s of allSongs().filter((x) => x.kind === 'strum')) {
      const fit = songFit(s.id, slow)!;
      expect(fit.bar, s.id).toBeGreaterThanOrEqual(fit.beat - 0.01);
      expect(fit.bar, s.id).toBeGreaterThan(0);
    }
    // A tune is not strummed, so there is no strum to take out of it.
    expect(songFit('aura-lee', slow)).toBeUndefined();
    expect(songInfoFor('aura-lee', slow).fit).toBeUndefined();
    expect(songInfoFor('porch-swing', slow).hard).toBeTruthy();
  });
});

describe('room made for the changes', () => {
  const beat = parseScore({ chart: 'A | D | A | D', strum: 'D.D.D.D.', tempo: 60 });

  it('is as wide as these hands need, and closes as they get quicker', () => {
    const strums = (seconds: number) => roomFor(beat, known({ 'A|D': seconds }), 60).steps.length;
    // Sixteen strums as written. At sixty a minute, a beat is a second.
    expect(beat.steps).toHaveLength(16);
    expect(strums(0.5)).toBe(16);
    expect(strums(0.9)).toBe(13);
    // Two beats is the widest it goes: any wider and it is no longer strumming.
    expect(strums(1.8)).toBe(13);
    expect(strums(8)).toBe(13);
  });

  it('gives every change of every song its two beats when the hands need them, and never takes a first strum away', () => {
    const slow: HandLog = {};
    for (const s of allSongs().filter((x) => x.kind === 'strum')) {
      const written = songScore(s.id, 'beat');
      const eased = roomFor(written, slow, s.tempo);
      const chords = (x: typeof written) => x.chords.map((c) => c.symbol).join(' ');
      expect(chords(eased), s.id).toBe(chords(written));
      expect(eased.totalBeats, s.id).toBe(written.totalBeats);
      const before = changeRoom(written);
      const after = changeRoom(eased);
      expect(after.map((c) => `${c.from} ${c.to}`), s.id).toEqual(before.map((c) => `${c.from} ${c.to}`));
      after.forEach((c, i) => expect(c.beats, `${s.id}, ${c.from} to ${c.to}`).toBeGreaterThanOrEqual(before[i].beats));
    }
  });
});

describe('hands getting quicker, for the learner to see', () => {
  const on = (n: number) => `2026-${String(1 + Math.floor(n / 28)).padStart(2, '0')}-${String(1 + (n % 28)).padStart(2, '0')}`;

  it('keeps the first time ever heard and one for each day, and draws the line from the first to now', () => {
    let log: HandLog = noteChanges({}, [change({ seconds: 6 })], on(0));
    log = noteChanges(log, [change({ seconds: 5.8 })], on(0));
    log = noteChanges(log, [change({ seconds: 5.4 })], on(0));
    log = noteChanges(log, [change({ seconds: 2 })], on(3));
    const [q] = quicker(log);
    expect(q.line.map((p) => p[0])).toEqual([on(0), on(0), on(3)]);
    expect(q.was).toBe(6);
    expect(q.now).toBeLessThan(q.was);
    expect(q.now).toBe(log[pairKey('A', 'D')].s);
    expect([q.from, q.to].sort()).toEqual(['A', 'D']);
  });

  it('says nothing of a change heard on one day only, or one that has not got quicker', () => {
    expect(quicker(noteChanges({}, [change({ seconds: 4 })], on(0)))).toEqual([]);
    const slower = noteChanges(noteChanges({}, [change({ seconds: 2 })], on(0)), [change({ seconds: 5 })], on(1));
    expect(quicker(slower)).toEqual([]);
  });

  it('does not grow without end, and never forgets where they began', () => {
    let log: HandLog = {};
    for (let i = 0; i < 120; i++) log = noteChanges(log, [change({ seconds: Math.max(1, 8 - i * 0.05) })], on(i));
    const h = log[pairKey('A', 'D')].h ?? [];
    expect(h.length).toBeLessThanOrEqual(41);
    expect(h[0][0]).toBe(on(0));
    expect(h[h.length - 1][0]).toBe(on(119));
  });
});
