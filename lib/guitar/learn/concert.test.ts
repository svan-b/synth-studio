/** A concert: what may be on the bill, in what order, and when. */

import { describe, expect, it } from 'vitest';
import { allSongs, getSong, songInfo } from '../content/catalog';
import { newSongState } from './coach';
import { billChoices, billOf, canGoOn, dayAfter, daysTo, eveningsFrom, inOrder, readyFor, toGoWords } from './concert';
import type { PlayRecord } from './store';

const play = (best: number, times: number): PlayRecord => ({ times, lastOn: '2026-12-01', way: 'song', pct: Math.max(60, best), best, good: 0 });

describe('the bill', () => {
  it('has only songs with an end and a part for the band', () => {
    const could = allSongs().filter(canGoOn);
    expect(could.length).toBeGreaterThan(30);
    expect(could.some((s) => s.loop || s.shelf === 'jams')).toBe(false);
    expect(canGoOn(getSong('first-light'))).toBe(false);
  });

  it('is chosen from the songs they can play, the surest first, and then the ones begun', () => {
    const kept = { songs: { 'amazing-grace': newSongState(songInfo('amazing-grace'), '2026-12-01') }, plays: { clementine: play(90, 6), 'porch-swing': play(75, 2) } };
    expect(billChoices(kept).map((s) => s.id)).toEqual(['clementine', 'porch-swing', 'amazing-grace']);
    expect(readyFor('clementine', kept)).toBe('yours');
    expect(readyFor('amazing-grace', kept)).toBe('close');
    expect(readyFor('shenandoah', kept)).toBe('new');
  });

  it('opens with a safe one, has the least sure in the middle, and ends on the surest', () => {
    const kept = { songs: {}, plays: { clementine: play(100, 9), 'porch-swing': play(90, 4), 'skip-to-my-lou': play(75, 2) } };
    expect(inOrder(['clementine', 'skip-to-my-lou', 'porch-swing'], kept)).toEqual(['porch-swing', 'skip-to-my-lou', 'clementine']);
    expect(inOrder(['clementine', 'skip-to-my-lou'], kept)).toEqual(['skip-to-my-lou', 'clementine']);
    expect(inOrder(['clementine'], kept)).toEqual(['clementine']);
  });

  it('leaves out a song that has gone', () => {
    expect(billOf({ on: '2026-12-10', at: null, songs: ['my-gone', 'clementine', 'first-light'], name: '' })).toEqual(['clementine']);
    expect(billOf(null)).toEqual([]);
  });
});

describe('the evening', () => {
  it('is a Saturday, far enough off to rehearse for, and further with songs to learn', () => {
    for (let i = 0; i < 7; i++) {
      const today = dayAfter('2026-12-20', i);
      for (const [toLearn, least] of [[0, 5], [1, 12], [2, 19]]) {
        const evenings = eveningsFrom(today, toLearn);
        for (const d of evenings) expect(new Date(d + 'T12:00:00').getDay()).toBe(6);
        const first = daysTo({ on: evenings[0], at: null, songs: [], name: '' }, today);
        expect(first).toBeGreaterThanOrEqual(least);
        expect(first).toBeLessThan(least + 7);
        expect(evenings.slice().sort()).toEqual(evenings);
      }
    }
  });

  it('is said the way someone would say it', () => {
    expect([0, 1, 2, 12, 30].map(toGoWords)).toEqual(['Tonight', 'Tomorrow', 'Two days to go', 'Twelve days to go', '30 days to go']);
    // Over the end of a month and of a year, and over a change of the clocks.
    expect(dayAfter('2026-12-31', 1)).toBe('2027-01-01');
    expect(daysTo({ on: '2027-04-04', at: null, songs: [], name: '' }, '2027-03-07')).toBe(28);
  });
});
