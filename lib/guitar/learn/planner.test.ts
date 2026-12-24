/** The day's session: what comes, in what order, and how it ends. */

import { describe, expect, it } from 'vitest';
import { allSongs, getSong, lessonOrder, songInfo } from '../content/catalog';
import { newSongState, songProgress, type SongState } from './coach';
import { DRILL_LESSON, currentSong, openDrills, pickedSong, planDay, planMinutes, sessionLeft, songsInHand, songsToEndOn, waitingSongs, type Block, type PlanInput } from './planner';
import { newCard, type StoredCard } from './srs';
import type { LessonProgress, PlayRecord, SessionPlace } from './store';

const day = (d: string) => new Date(`${d}T10:00:00`);
const TODAY = '2026-12-10';

const upTo = (n: number, on = '2026-12-01'): Record<string, LessonProgress> => Object.fromEntries(lessonOrder().slice(0, n).map((id) => [id, { done: true, doneOn: on, step: 0 }]));
const played = (...days: string[]): Record<string, unknown> => Object.fromEntries(days.map((d) => [d, { seconds: 900 }]));
const solid = (lastOn = '2026-11-20', over: Partial<PlayRecord> = {}): PlayRecord => ({ times: 4, lastOn, way: 'song', pct: 100, best: 100, good: 2, ...over });
const song = (id: string, over: Partial<SongState> = {}): SongState => ({ ...newSongState(songInfo(id), '2026-12-01'), trial: 'done', ...over });
const learned = (id: string, lastOn: string): SongState => song(id, { learned: true, learnedOn: lastOn, lastOn, held: 85, through: true, wholeRung: 4 });

const plan = (over: Partial<PlanInput>) => planDay({ minutes: 15, lessons: {}, songs: {}, cards: {}, now: day(TODAY), ...over });
const last = (blocks: Block[]) => blocks[blocks.length - 1];
const names = (blocks: Block[]) => blocks.flatMap((b) => (b.kind === 'band' ? (b.set ?? [b.id]) : b.kind === 'song' ? [b.id] : []));

const kinds = (blocks: Block[]) => blocks.map((b) => b.kind);
const four = { 'first-light': solid(), clementine: solid('2026-12-02'), 'skip-to-my-lou': solid('2026-12-03'), 'porch-swing': solid('2026-12-04') };

describe('a day with only five minutes in it', () => {
  it('has the guitar in tune, the chords that are due and a song or two with the band, and nothing new', () => {
    const due: StoredCard = { ...newCard(), due: '2026-12-01T00:00:00.000Z' };
    const { blocks } = plan({ minutes: 30, short: true, lessons: upTo(8), plays: four, cards: { 'chord:Em': due }, days: played('2026-12-09') });
    expect(kinds(blocks)).toEqual(['tune', 'drill', 'band']);
    // The ones left longest, and a song of one chord only where there is nothing else.
    expect(last(blocks)).toMatchObject({ set: ['clementine', 'skip-to-my-lou'] });
    expect(planMinutes(blocks)).toBeLessThanOrEqual(7);
  });

  it('works on the song in hand when there is none to play through yet, and never comes up empty', () => {
    const early = plan({ minutes: 20, short: true, lessons: upTo(3), days: played('2026-12-09') }).blocks;
    expect(kinds(early)).toEqual(['tune', 'song']);
    expect(planMinutes(early)).toBe(5);
    for (let n = 0; n <= lessonOrder().length; n++) for (const plays of [{}, four]) {
      const { blocks } = plan({ short: true, lessons: upTo(n), plays, days: played('2026-12-09') });
      expect(blocks.some((b) => b.kind !== 'tune'), `after ${n} lessons`).toBe(true);
      expect(planMinutes(blocks), `after ${n} lessons`).toBeLessThanOrEqual(7);
    }
  });
});

describe('five minutes every day', () => {
  it('takes a lesson a part at a time, in turn with the songs', () => {
    const lessons = { ...upTo(5, '2026-11-01'), [lessonOrder()[5]]: { done: false, step: 4, on: '2026-12-08' } };
    const day1 = plan({ minutes: 5, lessons, plays: four, days: played('2026-12-08', '2026-12-09') }).blocks;
    expect(day1.find((b) => b.kind === 'lesson')).toMatchObject({ id: lessonOrder()[5], minutes: 4, detail: 'It picks up where you left it' });
    expect(planMinutes(day1)).toBeLessThanOrEqual(7);
    // A part of it was taken yesterday, so today is for songs.
    const day2 = plan({ minutes: 5, lessons: { ...lessons, [lessonOrder()[5]]: { done: false, step: 6, on: '2026-12-09' } }, plays: { headlights: solid('2026-12-01') }, songs: { 'first-light': song('first-light', { lastOn: '2026-12-01' }) }, days: played('2026-12-08', '2026-12-09') });
    expect(day2.blocks.some((b) => b.kind === 'lesson')).toBe(false);
    expect(day2.held).toBe('turn');
  });

  it('never runs far over', () => {
    for (let n = 0; n <= lessonOrder().length; n++) for (const plays of [{}, four]) {
      const { blocks } = plan({ minutes: 5, lessons: upTo(n), plays, days: played('2026-12-01', '2026-12-09') });
      expect(planMinutes(blocks), `after ${n} lessons: ${blocks.map((b) => `${b.kind} ${b.minutes}`).join(', ')}`).toBeLessThanOrEqual(8);
    }
  });
});

describe('free play in the plan', () => {
  const lessons = upTo(8, '2026-12-09');
  it('comes once there are chords enough, and then every few days', () => {
    const days = played('2026-12-01', '2026-12-02', '2026-12-03', '2026-12-08', '2026-12-09');
    // Two songs waiting, so there is a day between lessons, and the first jam comes on it.
    const first = plan({ minutes: 20, lessons, plays: four, drills: {}, days }).blocks;
    expect(kinds(first)).toContain('jam');
    expect(last(first).kind).toBe('band');
    expect(kinds(plan({ minutes: 20, lessons, plays: four, drills: { jam: { lastOn: '2026-12-08' } }, days }).blocks)).not.toContain('jam');
    expect(kinds(plan({ minutes: 20, lessons, plays: four, drills: { jam: { lastOn: '2026-12-01' } }, days }).blocks)).toContain('jam');
    // Too few chords to go round.
    expect(kinds(plan({ minutes: 20, lessons: upTo(2, '2026-12-09'), plays: four, drills: {}, days }).blocks)).not.toContain('jam');
  });
});

describe('a concert ahead', () => {
  const days = played('2026-12-01', '2026-12-08', '2026-12-09');
  const concert = (on: string, songs = ['clementine', 'skip-to-my-lou', 'porch-swing']) => ({ on, at: '19:00', songs, name: '' });

  it('ends the days of the last week on a rehearsal, in the order of the night', () => {
    const { blocks } = plan({ minutes: 20, lessons: upTo(8, '2026-12-09'), plays: four, days, concert: concert('2026-12-15') });
    expect(last(blocks)).toMatchObject({ kind: 'band', title: 'Rehearsal', set: ['clementine', 'skip-to-my-lou', 'porch-swing'] });
    expect(last(blocks).detail).toContain('Five days to your concert');
  });

  it('still rehearses, a part of it at a time, where there is less time', () => {
    for (const minutes of [5, 10, 15]) {
      const { blocks } = plan({ minutes, lessons: upTo(8, '2026-12-09'), plays: four, days, concert: concert('2026-12-15') });
      expect(last(blocks).title, `${minutes} minutes`).toBe('Rehearsal');
      expect(planMinutes(blocks)).toBeLessThanOrEqual(minutes + 3);
    }
  });

  it('puts a song on the bill that is not yet theirs before everything else they have chosen', () => {
    const { blocks } = plan({ minutes: 20, lessons: upTo(8, '2026-12-09'), plays: four, days, picked: ['shenandoah'], concert: concert('2026-12-24', ['clementine', 'amazing-grace', 'porch-swing']) });
    const own = blocks.find((b) => b.id === 'amazing-grace');
    expect(own?.detail).toContain('For your concert');
    expect(blocks.some((b) => b.id === 'shenandoah')).toBe(false);
  });

  it('has nothing new the day before, and is the whole of its own day', () => {
    const eve = plan({ minutes: 20, lessons: upTo(8, '2026-12-01'), plays: { ...four, headlights: solid() }, songs: {}, days, concert: concert('2026-12-11') });
    expect(kinds(eve.blocks)).not.toContain('lesson');
    expect(last(eve.blocks).detail).toContain('Your concert is tomorrow');
    const night = plan({ minutes: 20, lessons: upTo(8), plays: four, days, concert: concert('2026-12-10') });
    expect(kinds(night.blocks)).toEqual(['tune', 'concert']);
    expect(night.held).toBe('concert');
    // Played already, or a day gone by: the usual day.
    expect(kinds(plan({ minutes: 20, lessons: upTo(8), plays: four, days, concert: concert('2026-12-10'), again: true }).blocks)).not.toContain('concert');
    expect(kinds(plan({ minutes: 20, lessons: upTo(8), plays: four, days, concert: concert('2026-12-09') }).blocks)).not.toContain('concert');
  });

  it('is not upset by a song that has gone', () => {
    const { blocks } = plan({ minutes: 20, lessons: upTo(8, '2026-12-09'), plays: four, days, concert: concert('2026-12-10', ['my-gone', 'clementine']) });
    expect(last(blocks)).toMatchObject({ kind: 'concert', set: ['clementine'] });
    expect(kinds(plan({ minutes: 20, lessons: upTo(8), plays: four, days, concert: concert('2026-12-10', ['my-gone']) }).blocks)).not.toContain('concert');
  });
});

describe('the daily plan', () => {
  const some: Array<Record<string, PlayRecord>> = [{}, { 'first-light': solid(), clementine: solid('2026-12-02'), 'skip-to-my-lou': solid('2026-12-03'), 'porch-swing': solid('2026-12-04') }];

  it('gives the first day two lessons so it ends with a chord, and tunes first every day after', () => {
    const first = plan({ now: day('2026-12-01') });
    // The first lesson teaches tuning, so the first day has no separate tune up.
    expect(first.blocks.some((b) => b.kind === 'tune')).toBe(false);
    expect(first.blocks.filter((b) => b.kind === 'lesson').map((b) => b.id)).toEqual(lessonOrder().slice(0, 2));
    const next = plan({ lessons: upTo(1), days: played('2026-12-01'), now: day('2026-12-02') });
    expect(next.blocks[0].kind).toBe('tune');
  });

  it('opens each exercise only after the lesson that prepares it', () => {
    expect(openDrills({})).toEqual([]);
    const after = Object.fromEntries(Object.values(DRILL_LESSON).map((id) => [id, { done: true, step: 0 }]));
    expect(openDrills(after).sort()).toEqual(['changes', 'ear', 'recall', 'rhythm']);
  });

  it('keeps to the time the learner has', () => {
    for (const minutes of [10, 15, 20, 30, 45]) {
      for (const n of [2, 5, 9, 14, 20]) {
        for (const plays of some) {
          const { blocks } = plan({ minutes, lessons: upTo(n), plays, days: played('2026-12-01', '2026-12-09') });
          const lesson = blocks.filter((b) => b.kind === 'lesson').reduce((a, b) => a + b.minutes, 0);
          expect(planMinutes(blocks), `${minutes} minutes after ${n} lessons`).toBeLessThanOrEqual(Math.max(minutes + 2, lesson + 5));
        }
      }
    }
  });
});

describe('new lessons', () => {
  it('leave room for the songs that are waiting, a day or two, and say when the next one comes', () => {
    const lessons = upTo(5, '2026-12-01');
    expect(waitingSongs(lessons, {}).length).toBeGreaterThanOrEqual(2);
    const at = (...days: string[]) => plan({ minutes: 20, lessons, days: played('2026-12-01', ...days) });
    const held = at();
    expect(held.held).toBe('songs');
    expect(held.comesIn).toBe(1);
    expect(held.blocks.some((b) => b.kind === 'lesson')).toBe(false);
    expect(held.blocks.some((b) => b.kind === 'song')).toBe(true);
    // One day of practice with them, and the lesson is there.
    const then = at('2026-12-02');
    expect(then.held).toBeNull();
    expect(then.comesIn).toBeNull();
    expect(then.blocks.some((b) => b.kind === 'lesson')).toBe(true);
  });

  it('never keep anyone waiting more than three days of practice, however many songs pile up', () => {
    for (let n = 2; n < lessonOrder().length; n++) {
      const lessons = upTo(n, '2026-12-01');
      const { held, comesIn } = plan({ minutes: 20, lessons, days: played('2026-12-01') });
      if (held === 'songs') expect(comesIn).toBeLessThanOrEqual(3);
      const later = plan({ minutes: 20, lessons, days: played('2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04') });
      expect(later.held, `after ${n} lessons`).not.toBe('songs');
    }
  });

  it('come at once when no songs are waiting, and never two in a day', () => {
    const lessons = upTo(5, '2026-12-01');
    const plays = Object.fromEntries(waitingSongs(lessons, {}).map((id) => [id, solid()]));
    expect(waitingSongs(lessons, {}, plays)).toEqual([]);
    expect(currentSong(lessons, {}, plays)).toBeNull();
    const free = plan({ minutes: 20, lessons, plays, days: played('2026-12-01') });
    expect(free.held).toBeNull();
    expect(free.blocks.some((b) => b.kind === 'lesson')).toBe(true);
    expect(free.blocks.some((b) => b.detail === 'Start learning this song')).toBe(false);
    const again = plan({ minutes: 20, lessons: upTo(5, TODAY), plays, days: played('2026-12-01') });
    expect(again.blocks.some((b) => b.kind === 'lesson')).toBe(false);
  });
});

describe('the songs in hand', () => {
  it('are two, the one nearest to being theirs and the newest, and they take turns', () => {
    const lessons = upTo(9);
    const waiting = waitingSongs(lessons, {});
    expect(waiting.length).toBeGreaterThan(3);
    const near = waiting[1];
    const songs = { [near]: song(near, { through: true, wholeRung: 2, sections: songInfo(near).sections.map(() => ({ rung: 2, streak: 0, fails: 0 })), lastOn: '2026-12-09' }) };
    const [a, b] = songsInHand(lessons, songs);
    expect(a).toBe(near);
    expect(songProgress(songInfo(a), songs[a])).toBeGreaterThan(songProgress(songInfo(b), undefined));
    // The newest is the one the latest lesson brought.
    expect(waiting.indexOf(b)).toBeGreaterThan(waiting.indexOf(a));
    // Yesterday was the one's turn, so today is the other's, and then back again.
    expect(currentSong(lessons, songs)).toBe(b);
    expect(currentSong(lessons, { ...songs, [b]: song(b, { lastOn: '2026-12-10' }) })).toBe(a);
  });

  it('are made theirs with the band as well as with the coach, and then no longer wait', () => {
    const lessons = upTo(6);
    const id = waitingSongs(lessons, {})[1];
    expect(waitingSongs(lessons, {}, { [id]: solid() })).not.toContain(id);
    expect(waitingSongs(lessons, { [id]: learned(id, '2026-12-05') })).not.toContain(id);
    // Through it at one strum a bar is on the way, not there.
    expect(waitingSongs(lessons, {}, { [id]: solid('2026-12-05', { way: 'bar', pct: 90, best: 0, bar: 90 }) })).toContain(id);
  });

  it('give way to a song of their own choosing, until that one is theirs', () => {
    const speeds = { 'minuet-in-g': { best: getSong('minuet-in-g').tempo, lastOn: '2026-12-01', history: [] } };
    expect(pickedSong(['shenandoah', 'minuet-in-g'], {}, {}, speeds)).toBe('shenandoah');
    const { blocks } = plan({ minutes: 20, lessons: upTo(5), days: played('2026-12-01'), picked: ['shenandoah', 'minuet-in-g'], speeds });
    expect(blocks.some((b) => b.id === 'minuet-in-g')).toBe(false);
    expect(blocks.find((b) => b.id === 'shenandoah')?.detail).toMatch(/^Your choice/);
  });
});

describe('the end of the day', () => {
  const four = { clementine: solid('2026-12-04'), 'skip-to-my-lou': solid('2026-12-02'), 'porch-swing': solid('2026-12-06'), 'amazing-grace': solid('2026-12-03') };

  it('is a set of the songs left longest, each of them once, with the band', () => {
    const { blocks } = plan({ minutes: 15, lessons: upTo(8), plays: four, days: played('2026-12-01') });
    expect(last(blocks)).toMatchObject({ kind: 'band', id: 'skip-to-my-lou', set: ['skip-to-my-lou', 'amazing-grace'], title: 'Your set', detail: 'Skip to My Lou, then Amazing Grace, with the band' });
    // More of them where there is more time.
    const long = last(plan({ minutes: 30, lessons: upTo(8), plays: four, days: played('2026-12-01') }).blocks);
    expect(long).toMatchObject({ set: ['skip-to-my-lou', 'amazing-grace', 'clementine', 'porch-swing'] });
    const mid = last(plan({ minutes: 20, lessons: upTo(8), plays: four, days: played('2026-12-01') }).blocks);
    expect(mid).toMatchObject({ set: ['skip-to-my-lou', 'amazing-grace', 'clementine'] });
  });

  it('is with the band every day there is a song to play and a lesson leaves the time for it', () => {
    const lessonMinutes = (blocks: Block[]) => blocks.filter((b) => b.kind === 'lesson').reduce((a, b) => a + b.minutes, 0);
    const due = newCard(day('2026-11-20'));
    let days = 0;
    let shortened = 0;
    for (const minutes of [10, 15, 20, 30, 45]) {
      for (const n of [4, 6, 9, 12, 16, 24]) {
        for (const again of [false, true]) {
          for (const picked of [[], ['drunken-sailor']]) {
            for (const songs of [{}, { 'happy-birthday': learned('happy-birthday', '2026-12-03') }, { 'happy-birthday': learned('happy-birthday', '2026-12-03'), 'evening-song': learned('evening-song', '2026-12-02') }] as Array<Record<string, SongState>>) {
              for (const cards of [{}, { 'chord:Em': due, 'chord:A': due }, { 'chord:Em': due, 'song:happy-birthday': due, 'song:evening-song': due }] as Array<Record<string, StoredCard>>) {
                const { blocks } = plan({ minutes, lessons: upTo(n), plays: four, songs, cards, picked, again, days: played('2026-12-01', '2026-12-09') });
                const said = `${minutes} minutes, ${n} lessons, ${blocks.map((b) => `${b.kind} ${b.id} ${b.minutes}`).join(', ')}`;
                expect(planMinutes(blocks), said).toBeLessThanOrEqual(Math.max(minutes + 2, lessonMinutes(blocks) + 5));
                if (lessonMinutes(blocks) + 3 > minutes + 2) continue;
                days++;
                expect(last(blocks).kind, said).toBe('band');
                const set = last(blocks) as Extract<Block, { kind: 'band' }>;
                if ((set.set?.length ?? 1) < (minutes >= 30 ? 4 : minutes >= 20 ? 3 : 2)) shortened++;
              }
            }
          }
        }
      }
    }
    expect(days).toBeGreaterThan(500);
    // A shorter set where time is short, and not where it is not.
    expect(shortened).toBeGreaterThan(0);
    expect(shortened).toBeLessThan(days / 2);
  });

  it('is two songs where three would run over', () => {
    const due = newCard(day('2026-11-20'));
    const { blocks } = plan({ minutes: 20, lessons: upTo(12), again: true, plays: four, songs: { 'happy-birthday': learned('happy-birthday', '2026-12-03') }, cards: { 'chord:Em': due, 'song:happy-birthday': due }, days: played('2026-12-01', '2026-12-09') });
    expect(blocks.map((b) => b.kind)).toEqual(['tune', 'drill', 'song', 'song', 'song', 'band']);
    expect(planMinutes(blocks)).toBeLessThanOrEqual(22);
  });

  it('never brings the same song twice into one session', () => {
    for (const minutes of [15, 20, 30, 45]) {
      for (const n of [5, 8, 12, 16]) {
        const lessons = upTo(n);
        const own = waitingSongs(lessons, {}, four)[0];
        for (const picked of [[], own ? [own] : []]) {
          const { blocks } = plan({ minutes, lessons, plays: four, picked, days: played('2026-12-01') });
          const ids = names(blocks);
          // The one just worked on may come back at the very end, with everyone behind it. No other does.
          const worked = blocks.find((b) => b.kind === 'song')?.id;
          const rest = ids.filter((id) => id !== worked);
          expect(new Set(rest).size, ids.join(' ')).toBe(rest.length);
          expect(ids.filter((id) => id === worked).length).toBeLessThanOrEqual(2);
        }
      }
    }
  });

  it('keeps a song of one chord for when there is nothing else', () => {
    const plays = { 'first-light': solid('2026-12-01'), clementine: solid('2026-12-05'), 'skip-to-my-lou': solid('2026-12-06') };
    expect(last(plan({ lessons: upTo(8), plays, days: played('2026-12-01') }).blocks)).toMatchObject({ set: ['clementine', 'skip-to-my-lou'] });
    expect(last(plan({ lessons: upTo(3), plays: { 'first-light': solid('2026-12-01') }, days: played('2026-12-01') }).blocks)).toMatchObject({ kind: 'band', id: 'first-light' });
  });

  it('keeps the only song they have for the end, and its review for a day when there is another', () => {
    const songs = { 'first-light': learned('first-light', '2026-12-08') };
    const cards = { 'song:first-light': newCard(day('2026-11-20')) };
    const days = played('2026-12-07', '2026-12-08', '2026-12-09');
    for (const minutes of [10, 15, 20, 30]) {
      const few = plan({ minutes, lessons: upTo(4, '2026-12-09'), songs, cards, days }).blocks;
      expect(last(few), `${minutes} minutes`).toMatchObject({ kind: 'band', id: 'first-light' });
      expect(names(few).filter((id) => id === 'first-light')).toHaveLength(1);
      expect(planMinutes(few)).toBeLessThanOrEqual(minutes + 2);
    }
    const more = plan({ minutes: 20, lessons: upTo(4, '2026-12-09'), songs: { ...songs, 'skip-to-my-lou': learned('skip-to-my-lou', '2026-12-07') }, cards, days }).blocks;
    expect(more.some((b) => b.kind === 'song' && b.id === 'first-light')).toBe(true);
    expect(last(more)).toMatchObject({ kind: 'band', id: 'skip-to-my-lou' });
  });

  it('puts the song just worked on last, once it has been played through', () => {
    const lessons = upTo(6);
    const now = currentSong(lessons, {}, { 'skip-to-my-lou': solid('2026-12-02') }) as string;
    const songs = { [now]: song(now, { through: true, lastOn: '2026-12-08' }) };
    const { blocks } = plan({ lessons, songs, plays: { 'skip-to-my-lou': solid('2026-12-02') }, days: played('2026-12-01', '2026-12-02', '2026-12-08'), again: true });
    const worked = blocks.find((b) => b.kind === 'song')!.id;
    const end = last(blocks);
    expect(end.kind).toBe('band');
    if (songs[worked]?.through) expect(names([end])).toEqual(['skip-to-my-lou', worked]);
  });

  it('offers songs that can be got through in time and were not played today, longest rested first', () => {
    const songs = { 'porch-swing': learned('porch-swing', '2026-12-07'), clementine: song('clementine', { lastOn: '2026-12-01' }), 'amazing-grace': song('amazing-grace', { through: true, lastOn: '2026-12-05' }) };
    const plays = { 'skip-to-my-lou': solid(TODAY), 'happy-birthday': solid('2026-12-06', { way: 'bar', pct: 75, best: 0, bar: 75 }) };
    // Clementine has been begun, but not got through. Skip to My Lou was played today.
    expect(songsToEndOn(songs, TODAY, plays)).toEqual(['amazing-grace', 'happy-birthday', 'porch-swing']);
  });

  it('ends on a tune made theirs with the band by playing it with the band again', () => {
    const { blocks } = plan({ minutes: 30, lessons: upTo(5), plays: { 'aura-lee': solid() }, days: played('2026-12-01') });
    expect(last(blocks)).toMatchObject({ kind: 'band', id: 'aura-lee' });
  });

  it('ends on a tune with no chords under it by playing it to the coach', () => {
    const bare = allSongs().find((s) => s.kind !== 'strum' && !s.backing && !s.chart);
    if (!bare) return;
    const { blocks } = plan({ minutes: 30, lessons: upTo(5), songs: { [bare.id]: learned(bare.id, '2026-12-03') }, days: played('2026-12-01') });
    expect(last(blocks)).toMatchObject({ kind: 'song', id: bare.id });
  });
});

describe('a session left part way', () => {
  const part = (kind: 'tune' | 'lesson' | 'song' | 'band', id: string, over: Partial<Block> = {}) => ({ kind, id, minutes: 3, title: id, detail: '', ...over }) as Block;
  const at = (index: number, over: Partial<SessionPlace> = {}): SessionPlace => ({
    day: TODAY,
    blocks: [part('tune', 'tune'), part('song', 'porch-swing', { skipped: true }), part('lesson', 'sevens'), part('band', 'first-light')],
    index,
    opened: 1,
    ...over,
  });
  const none = () => false;

  it('is there to carry on the same day, at the part it had come to', () => {
    expect(sessionLeft(at(2), TODAY, none)).toEqual(at(2));
  });

  it('is not, before its first part is done, once it is over, or the day after', () => {
    expect(sessionLeft(null, TODAY, none)).toBeNull();
    expect(sessionLeft(at(0), TODAY, none)).toBeNull();
    expect(sessionLeft(at(4), TODAY, none)).toBeNull();
    expect(sessionLeft(at(2), '2026-12-11', none)).toBeNull();
  });

  it('does not ask again for a lesson taken on its own since', () => {
    const left = sessionLeft(at(2), TODAY, (id) => id === 'sevens')!;
    expect(left.blocks.map((b) => b.id)).toEqual(['tune', 'porch-swing', 'first-light']);
    expect(left.blocks[left.index].id).toBe('first-light');
    // One that was done as part of the session stays, as something done.
    expect(sessionLeft(at(3), TODAY, (id) => id === 'sevens')!.blocks).toHaveLength(4);
    // And when it was all that was left, the session is over.
    expect(sessionLeft(at(2, { blocks: at(2).blocks.slice(0, 3) }), TODAY, (id) => id === 'sevens')).toBeNull();
  });
});
