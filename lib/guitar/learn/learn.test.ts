import { describe, expect, it } from 'vitest';
import { allSongs, chordsKnown, getSong, lessonOrder, plainStrum, setOwnSongs, shelfOf, songFit, songInfo, songScore } from '../content/catalog';
import type { Shelf, Song } from '../content/types';
import { newSongState } from './coach';
import { changeSeconds } from './hands';
import { milestones } from './milestones';
import { pickedSong } from './planner';
import { BAND_SOLID, BAND_STEPS, bandNext, bandPlace, bandStart, chordNote, chordsToCome, eraDistance, isOpen, ladder, oneChord, readyTonight, setWords, songbook, type BandPlace } from './songbook';
import type { LessonProgress, PlayRecord } from './store';
import { isDue, newCard, review } from './srs';
import { daysAway, daysThisWeek, exportData, readBackup, useGuitar } from './store';

describe('the songbook as the learner meets it', () => {
  const upTo = (n: number): Record<string, LessonProgress> => Object.fromEntries(lessonOrder().slice(0, n).map((id) => [id, { done: true, step: 0 }]));

  it('puts a song one chord away only for a chord a lesson ahead teaches, and only when that chord opens it', () => {
    const taught = new Set(lessonOrder().flatMap((_, i) => Array.from(chordsToCome(upTo(i)).keys())));
    for (let n = 0; n <= lessonOrder().length; n++) {
      const lessons = upTo(n);
      const known = chordsKnown((id) => lessons[id]?.done === true);
      const comes = chordsToCome(lessons);
      const book = songbook({ known, lessons, songs: {}, plays: {}, picked: [] });
      for (const { song, chord } of book.near) {
        expect(taught.has(chord), `${song.id} waits on ${chord}`).toBe(true);
        expect(comes.has(chord), `${song.id} waits on ${chord}`).toBe(true);
        expect(isOpen(song, { known: [...known, chord], lessons }), `${song.id} opens with ${chord}`).toBe(true);
      }
      // Soonest in the course first.
      const at = book.near.map((x) => comes.get(x.chord) ?? 99);
      expect(at).toEqual(at.slice().sort((a, b) => a - b));
    }
    // A picked piece waits on its own lesson, not on a chord.
    const afterG = upTo(lessonOrder().indexOf('g-chord') + 1);
    const book = songbook({ known: chordsKnown((id) => afterG[id]?.done === true), lessons: afterG, songs: {}, plays: {}, picked: [] });
    expect(book.near.some((x) => x.song.id === 'evening-song-picked')).toBe(false);
  });

  it('says plainly when the lessons do not teach a chord', () => {
    const comes = new Map([['F', 20]]);
    expect(chordNote(['F'], comes)).toBe('It uses F, which is still to come in the lessons. You can try it now all the same.');
    expect(chordNote(['B7'], comes)).toBe('It uses B7, which the lessons do not teach. Its shape is drawn above. You can try it now all the same.');
    expect(chordNote(['F', 'B7', 'Dm'], comes)).toMatch(/^It uses F, B7 and Dm\. F is still to come in the lessons\. The lessons do not teach B7 and Dm\. Their shapes/);
  });

  it('keeps his own songs not yet begun in sight, ahead of the few from the book', () => {
    const s = (id: string, shelf: Shelf) => ({ id, shelf, title: id }) as unknown as Song;
    const ready = [s('my-a', 'mine'), s('my-b', 'mine'), s('my-c', 'mine'), s('f1', 'folk'), s('f2', 'folk'), s('s1', 'styles'), s('j1', 'jams')];
    expect(readyTonight({ set: [], learning: [], ready, near: [], later: [] }).map((x) => x.id)).toEqual(['my-a', 'my-b', 'my-c', 'f1']);
    expect(readyTonight({ set: [], learning: [], ready: ready.slice(3), near: [], later: [] }).map((x) => x.id)).toEqual(['f1', 's1', 'j1', 'f2']);
  });

  it('offers three songs on Today from different shelves, each one ready to start, and none once a choice is under way', () => {
    for (const n of [8, 12, 16, lessonOrder().length]) {
      const lessons = upTo(n);
      const known = chordsKnown((id) => lessons[id]?.done === true);
      const three = readyTonight(songbook({ known, lessons, songs: {}, plays: {}, picked: [] }), 3);
      expect(three, `after ${n} lessons`).toHaveLength(3);
      expect(new Set(three.map((s) => shelfOf(s))).size, `after ${n} lessons`).toBe(3);
      for (const s of three) expect(isOpen(s, { known, lessons }), s.id).toBe(true);
      // Choosing one puts it in every session until it is the learner's.
      expect(pickedSong([three[0].id], {}, {})).toBe(three[0].id);
    }
  });

  it('treats a learner who would rather not say when he was twenty as one who has not said', () => {
    const song = getSong('minuet-in-g');
    expect(eraDistance(song, 0)).toBe(eraDistance(song, undefined));
    expect(eraDistance(song, 1960)).toBe(0);
  });

  it('keeps the music of the songbook\'s own my-bonnie when his own songs change', () => {
    const before = songScore('my-bonnie');
    setOwnSongs([]);
    expect(songScore('my-bonnie')).toBe(before);
  });
});

describe('days played', () => {
  it('counts the days of this week, so one gap is only one gap', () => {
    const days = { '2026-12-01': { seconds: 600, played: 0, activities: 1 }, '2026-12-03': { seconds: 300, played: 0, activities: 1 } };
    expect(daysThisWeek(days, '2026-12-03')).toEqual([false, false, false, false, true, false, true]);
    expect(daysAway(days, '2026-12-05')).toBe(2);
    expect(daysAway({}, '2026-12-05')).toBeNull();
  });

  it('marks firsts and records on the path', () => {
    const ms = milestones('2026-11-30', { 'first-chord': { done: true, doneOn: '2026-11-30', step: 0 } }, {}, { 'A|E7': { best: 31, history: [['2026-12-02', 22], ['2026-12-04', 31]] } });
    const titles = ms.map((m) => m.title);
    expect(titles).toContain('Played a first chord on all six strings');
    expect(titles).toContain('20 clean changes in a minute, A and E7');
    expect(titles).toContain('30 clean changes in a minute, A and E7');
  });
});

describe('spaced review', () => {
  it('counts a card due on its day, whatever the time it was last reviewed', () => {
    // Reviewed in the evening, with its next review two days on at the same hour.
    const card = { ...newCard(), due: new Date(2026, 11, 3, 20, 10).toISOString() };
    expect(isDue(card, new Date(2026, 11, 3, 9, 0))).toBe(true);
    expect(isDue(card, new Date(2026, 11, 2, 23, 0))).toBe(false);
  });
});

describe('reviews by the day', () => {
  it('does not bring a chord back on the day it was checked, however it went', () => {
    const now = new Date(2026, 10, 26, 9, 0);
    for (const outcome of ['again', 'hard', 'good', 'easy'] as const) {
      const card = review(newCard(now), outcome, now);
      expect(isDue(card, new Date(2026, 10, 26, 21, 0))).toBe(false);
      expect(isDue(card, new Date(2026, 10, 27, 8, 0)) || outcome !== 'again').toBe(true);
    }
  });
});

describe('what is kept of a lesson', () => {
  it('keeps a lesson whose playing was all skipped as known, not as taken today', () => {
    const s = useGuitar.getState();
    s.resetAll();
    s.setLessonStep('first-chord', 3);
    s.completeLesson('first-chord', false);
    const kept = useGuitar.getState().lessons['first-chord'];
    expect(kept.done).toBe(true);
    expect(kept.skipped).toBe(true);
    expect(kept.doneOn).toBeUndefined();
  });

  it('counts a lesson as taken once some of it was played, and does not lose that later', () => {
    const s = useGuitar.getState();
    s.resetAll();
    s.passLessonStep('first-chord', 2);
    s.passLessonStep('first-chord', 2);
    expect(useGuitar.getState().lessons['first-chord'].passed).toEqual([2]);
    s.completeLesson('first-chord', true);
    expect(useGuitar.getState().lessons['first-chord'].doneOn).toBeDefined();
    // Gone through again another day with everything skipped: it stays taken.
    s.completeLesson('first-chord', false);
    const kept = useGuitar.getState().lessons['first-chord'];
    expect(kept.skipped).toBeUndefined();
    expect(kept.doneOn).toBeDefined();
  });

  it('keeps the mark on a lesson marked as known when it is opened again', () => {
    const s = useGuitar.getState();
    s.resetAll();
    s.skipLesson('meet-guitar');
    s.setLessonStep('meet-guitar', 1);
    const kept = useGuitar.getState().lessons['meet-guitar'];
    expect(kept.skipped).toBe(true);
    expect(kept.done).toBe(true);
    expect(kept.step).toBe(1);
  });
});

describe('how much to play with the band', () => {
  const fit = (bar: number, beat: number, song = beat) => ({ bar, beat, song });

  it('starts at as much of the strum as the hands keep up with, and gives up strums before it gives up speed', () => {
    expect(bandStart({ fit: fit(150, 80) })).toEqual({ way: 'beat', pct: 75 });
    expect(bandStart({ plain: true, fit: fit(150, 80) })).toEqual({ way: 'song', pct: 75 });
    expect(bandStart({ fit: fit(95, 50) })).toEqual({ way: 'bar', pct: 90 });
    expect(bandStart({ fit: fit(80, 40) })).toEqual({ way: 'bar', pct: 75 });
    expect(bandStart({ fit: fit(40, 20) })).toEqual({ way: 'bar', pct: 60 });
    // Fresh from the lesson that taught it, the song's own strum is kept, and slowed for hands that need it.
    expect(bandStart({ fit: { ...fit(150, 80), song: 120 }, way: 'song' })).toEqual({ way: 'song', pct: 75 });
    expect(bandStart({ fit: { ...fit(80, 40), song: 45 }, way: 'song' })).toEqual({ way: 'song', pct: 60 });
  });

  it('goes from one strum a bar to every beat to the song as it is strummed, and only then up in speed', () => {
    const hints = { fit: fit(120, 80) };
    let at: BandPlace = { way: 'bar', pct: 75 };
    const seen = [at];
    let good = 0;
    for (let i = 0; i < 20; i++) {
      good++;
      const next = bandNext(at, 'good', good, hints);
      if (next.way !== at.way || next.pct !== at.pct) {
        seen.push(next);
        good = 0;
      }
      at = next;
    }
    expect(seen).toEqual([
      { way: 'bar', pct: 75 },
      { way: 'beat', pct: 75 },
      { way: 'song', pct: 75 },
      { way: 'song', pct: 90 },
      { way: 'song', pct: 100 },
    ]);
  });

  it('keeps slow hands at one strum a bar until every beat is within reach, but not for ever', () => {
    const hints = { fit: fit(70, 35) };
    expect(bandNext({ way: 'bar', pct: 60 }, 'good', 1, hints)).toEqual({ way: 'bar', pct: 75 });
    expect(bandNext({ way: 'bar', pct: 75 }, 'good', 1, hints)).toEqual({ way: 'bar', pct: 90 });
    expect(bandNext({ way: 'bar', pct: 90 }, 'good', 1, hints)).toEqual({ way: 'beat', pct: 60 });
  });

  it('takes strums away first when the place is lost, and leaves things alone after a run that hung on', () => {
    expect(bandNext({ way: 'song', pct: 90 }, 'rough', 0)).toEqual({ way: 'beat', pct: 90 });
    expect(bandNext({ way: 'beat', pct: 90 }, 'rough', 0)).toEqual({ way: 'beat', pct: 75 });
    expect(bandNext({ way: 'beat', pct: 75 }, 'rough', 0)).toEqual({ way: 'bar', pct: 75 });
    expect(bandNext({ way: 'bar', pct: 75 }, 'rough', 0)).toEqual({ way: 'bar', pct: 60 });
    expect(bandNext({ way: 'bar', pct: 60 }, 'rough', 0)).toEqual({ way: 'bar', pct: 60 });
    for (const way of ['bar', 'beat', 'song'] as const) for (const pct of BAND_STEPS) expect(bandNext({ way, pct }, 'nearly', 0)).toEqual({ way, pct });
  });

  it('never leaves the steps it offers, whatever is said', () => {
    for (const s of allSongs().filter((x) => x.kind === 'strum').slice(0, 12)) {
      const hints = { plain: plainStrum(s), fit: songFit(s.id, {}) };
      let at = bandStart(hints);
      for (let i = 0; i < 60; i++) {
        expect(BAND_STEPS).toContain(at.pct);
        at = bandNext(at, (['good', 'good', 'nearly', 'good', 'rough'] as const)[(i * 7 + s.id.length) % 5], (i % 3) + 1, hints);
      }
    }
  });

  it('takes a song up where the band left it, or where the coach has brought it since', () => {
    const song = getSong('porch-swing');
    const play: PlayRecord = { times: 2, lastOn: '2026-12-03', way: 'bar', pct: 75, best: 0, bar: 60, good: 0 };
    const learned = (on: string, held: number) => ({ ...newSongState(songInfo('porch-swing'), '2026-12-01'), learned: true, learnedOn: on, held });
    expect(bandPlace(song, { play }, undefined)).toEqual({ way: 'bar', pct: 75 });
    expect(bandPlace(song, { play, state: learned('2026-12-05', 65), mine: true }, undefined)).toEqual({ way: 'song', pct: 60 });
    // Played with the band again since: the band's own place stands.
    expect(bandPlace(song, { play: { ...play, lastOn: '2026-12-06' }, state: learned('2026-12-05', 65), mine: true }, undefined)).toEqual({ way: 'bar', pct: 75 });
    // Learned with the coach, but the band had it further on already.
    expect(bandPlace(song, { play: { ...play, way: 'song', pct: 90 }, state: learned('2026-12-05', 65), mine: true }, undefined)).toEqual({ way: 'song', pct: 90 });
    // A record from before the strum was kept: the pattern only once it has been taught.
    const older = { ...play, way: undefined, pct: 85 };
    expect(bandPlace(song, { play: older }, undefined)).toEqual({ way: 'beat', pct: 90 });
    expect(bandPlace(song, { play: older, pattern: true }, undefined)).toEqual({ way: 'song', pct: 90 });
  });

  it('moves a tune up and down in speed, and never asks for a strum', () => {
    const tune = getSong('aura-lee');
    const play: PlayRecord = { times: 2, lastOn: '2026-12-03', way: 'song', pct: 60, best: 0, good: 0 };
    const learned = (on: string, held?: number) => ({ ...newSongState(songInfo('aura-lee'), '2026-12-01'), learned: true, learnedOn: on, held });
    expect(bandPlace(tune, {}, undefined)).toEqual({ way: 'song', pct: 75 });
    expect(bandPlace(tune, { play: { ...play, pct: 65 } }, undefined)).toEqual({ way: 'song', pct: 60 });
    // Learned at an easy pace, it meets the band at that pace.
    expect(bandPlace(tune, { state: learned('2026-12-05', 60), mine: true }, undefined)).toEqual({ way: 'song', pct: 60 });
    expect(bandPlace(tune, { state: learned('2026-12-05', 85), mine: true }, undefined)).toEqual({ way: 'song', pct: 75 });
    // One learned before that was kept was learned at full speed.
    expect(bandPlace(tune, { state: learned('2026-12-05'), mine: true }, undefined)).toEqual({ way: 'song', pct: 100 });
    // Played with the band already: where it was left, or where the coach has brought it since.
    expect(bandPlace(tune, { play, state: learned('2026-12-02', 85), mine: true }, undefined)).toEqual({ way: 'song', pct: 60 });
    expect(bandPlace(tune, { play, state: learned('2026-12-05', 100), mine: true }, undefined)).toEqual({ way: 'song', pct: 100 });
    expect(bandPlace(tune, { play: { ...play, pct: 90 }, state: learned('2026-12-05', 85), mine: true }, undefined)).toEqual({ way: 'song', pct: 90 });

    const s = useGuitar.getState();
    s.resetAll();
    for (const id of ['aura-lee', 'minuet-in-g']) {
      expect(s.recordPlay(id, 75, 'rough')).toMatchObject({ way: 'song', pct: 60 });
      expect(s.recordPlay(id, 60, 'rough')).toMatchObject({ way: 'song', pct: 60 });
      expect(s.recordPlay(id, 60, 'good')).toMatchObject({ way: 'song', pct: 60 });
      expect(s.recordPlay(id, 60, 'good')).toMatchObject({ way: 'song', pct: 75 });
      expect(s.recordPlay(id, 100, 'good')).toMatchObject({ way: 'song', pct: 100, best: 100 });
    }
  });

  it('names a set in words, and knows a song of one chord', () => {
    expect(setWords(['clementine'])).toBe('Clementine');
    expect(setWords(['clementine', 'porch-swing'])).toBe('Clementine, then Porch Swing');
    expect(setWords(['clementine', 'porch-swing', 'amazing-grace'])).toBe('Clementine, Porch Swing and Amazing Grace');
    expect(oneChord('first-light')).toBe(true);
    expect(oneChord('clementine')).toBe(false);
    expect(oneChord('minuet-in-g')).toBe(false);
  });
});

describe('what is kept of playing with the band', () => {
  const fresh = () => {
    const s = useGuitar.getState();
    s.resetAll();
    return s;
  };

  it('moves along what the band offers, and keeps the best of each kind apart', () => {
    const s = fresh();
    const id = 'porch-swing';
    // One strum a bar, felt good: through it, but not yet one of their songs.
    s.recordPlay(id, 90, 'good', true, 'bar');
    expect(useGuitar.getState().plays[id]).toMatchObject({ times: 1, best: 0, bar: 90 });
    expect(songbook({ known: [], lessons: {}, songs: {}, plays: useGuitar.getState().plays, picked: [] }).set).toEqual([]);
    // Every beat at three quarters speed, felt good: it is on the set list.
    s.recordPlay(id, BAND_SOLID, 'good', true, 'beat');
    expect(useGuitar.getState().plays[id]).toMatchObject({ times: 2, best: BAND_SOLID, bar: 90 });
    expect(songbook({ known: [], lessons: {}, songs: {}, plays: useGuitar.getState().plays, picked: [] }).set.map((x) => x.id)).toEqual([id]);
  });

  it('brings a speed kept from before the steps back onto them', () => {
    const s = fresh();
    useGuitar.setState({ plays: { a: { times: 3, lastOn: '2026-11-01', pct: 65, best: 0, good: 0 }, b: { times: 3, lastOn: '2026-11-01', pct: 85, best: 85, good: 0 } } });
    expect(s.recordPlay('a', 65, 'rough').pct).toBe(60);
    s.recordPlay('b', 85, 'good');
    expect(s.recordPlay('b', 85, 'good').pct).toBe(90);
  });

  it('does not count one part played as the whole song', () => {
    const s = fresh();
    const rec = s.recordPlay('band-part', 90, 'good', false);
    expect(rec.best).toBe(0);
    expect(rec.times).toBe(1);
    expect(s.recordPlay('band-part', 90, 'good').best).toBe(90);
  });

  it('learns from a run that felt good how quick the changes in it are', () => {
    const s = fresh();
    s.setSettings({ chordShapes: 'full' });
    useGuitar.setState({ hands: { 'A|D': { s: 6, n: 4, on: '2026-12-01' } } });
    s.recordPlay('porch-swing', 90, 'good', true, 'bar');
    const after = useGuitar.getState().hands['A|D'].s;
    expect(after).toBeLessThan(6);
    // Losing the place says nothing about any one change.
    s.recordPlay('porch-swing', 90, 'rough', true, 'bar');
    expect(useGuitar.getState().hands['A|D'].s).toBe(after);
    // Nor does one part of it say anything about the changes in the rest.
    s.recordPlay('porch-swing', 100, 'good', false, 'bar');
    expect(useGuitar.getState().hands['A|D'].s).toBe(after);
    s.setSettings({ chordShapes: undefined });
  });
});

describe('how far a song has come, on its page', () => {
  it('shows each thing done, and never takes one away', () => {
    const song = getSong('porch-swing');
    const done = (play?: Partial<PlayRecord>, state?: Parameters<typeof ladder>[1]) => ladder(song, state, play ? { times: 1, lastOn: '2026-12-01', pct: 75, best: 0, good: 0, ...play } : undefined, undefined).filter((x) => x.done).map((x) => x.name);
    expect(done()).toEqual([]);
    expect(done({ bar: 75 })).toEqual(['Begun', 'Through it, in time']);
    expect(done({ bar: 75, best: 60 })).toEqual(['Begun', 'Through it, in time', 'A strum on every beat']);
    expect(done({ best: BAND_SOLID })).toEqual(['Begun', 'Through it, in time', 'A strum on every beat', 'Learned']);
    const learned = { ...newSongState(songInfo('porch-swing')), learned: true, held: 60 };
    expect(done(undefined, learned)).toEqual(['Begun', 'Through it, in time', 'A strum on every beat', 'Learned']);
    expect(done(undefined, { ...learned, held: 100 })).toEqual(['Begun', 'Through it, in time', 'A strum on every beat', 'Learned', 'Full speed']);
  });
});

describe('a song of his own taken out', () => {
  const own = (id: string) => ({ id, title: 'Annie', origin: 'mine', stage: 1, kind: 'strum' as const, key: 'G', time: [4, 4] as [number, number], tempo: 90, chart: 'G | C | G | D', strum: 'D.D.D.D.', shelf: 'mine' as const });
  const block = (kind: 'song' | 'band' | 'lesson', id: string) => ({ kind, id, minutes: 5, title: id, detail: '' });

  it("leaves today's session too, and the place moves back with it", () => {
    const s = useGuitar.getState();
    s.resetAll();
    useGuitar.setState({ mySongs: {} });
    s.saveMySong(own('my-annie'));
    s.saveMySong(own('my-kept'));
    s.setSessionAt({ day: '2026-12-10', blocks: [block('lesson', 'first-chord'), block('band', 'my-annie'), block('song', 'my-kept'), block('song', 'my-annie')], index: 2, opened: 2 });
    s.deleteMySong('my-annie');
    const at = useGuitar.getState().sessionAt!;
    expect(at.blocks.map((b) => b.id)).toEqual(['first-chord', 'my-kept']);
    expect(at.index).toBe(1);
    useGuitar.setState({ mySongs: {} });
  });

  it('leaves a set as well, and the rest of the set is still played', () => {
    const s = useGuitar.getState();
    s.resetAll();
    useGuitar.setState({ mySongs: {} });
    s.saveMySong(own('my-annie'));
    const set = (...ids: string[]) => ({ ...block('band', ids[0]), set: ids, title: 'Your set', detail: `${setWords(ids)}, with the band` });
    s.setSessionAt({ day: '2026-12-10', blocks: [set('my-annie'), block('lesson', 'first-chord'), set('my-annie', 'clementine', 'porch-swing')], index: 2, opened: 2 });
    s.deleteMySong('my-annie');
    const at = useGuitar.getState().sessionAt!;
    expect(at.index).toBe(1);
    expect(at.blocks).toHaveLength(2);
    expect(at.blocks[1]).toMatchObject({ kind: 'band', id: 'clementine', set: ['clementine', 'porch-swing'], detail: 'Clementine, then Porch Swing, with the band' });
    s.setSessionAt(null);
    useGuitar.setState({ mySongs: {} });
  });

  it('is kept through restoring a backup made before it was written', () => {
    const s = useGuitar.getState();
    s.resetAll();
    useGuitar.setState({ mySongs: {} });
    const backup = exportData();
    s.saveMySong(own('my-later'));
    expect(s.importData(backup)).toBe(true);
    expect(useGuitar.getState().mySongs['my-later']?.title).toBe('Annie');
    useGuitar.setState({ mySongs: {} });
  });
});

describe('how quick the hands are, kept with the rest', () => {
  const minutes = { 'A|E7': { best: 30, history: [['2026-11-28', 20], ['2026-11-30', 30]] as Array<[string, number]> } };

  it('is read from the minutes of changes when progress comes from a version that did not keep it', () => {
    const s = useGuitar.getState();
    s.resetAll();
    const backup = JSON.parse(exportData());
    delete backup.hands;
    backup.changes = minutes;
    expect(s.importData(JSON.stringify(backup))).toBe(true);
    const hands = useGuitar.getState().hands;
    // Thirty in a minute lately, twenty before that: a little over two seconds each.
    expect(hands['A|E7'].s).toBeGreaterThan(2);
    expect(hands['A|E7'].s).toBeLessThan(3);
    // Kept as it is from then on.
    backup.hands = { 'A|E7': { s: 1.4, n: 40, on: '2026-12-01' } };
    s.importData(JSON.stringify(backup));
    expect(useGuitar.getState().hands['A|E7'].s).toBe(1.4);
    s.resetAll();
    expect(useGuitar.getState().hands).toEqual({});
  });

  it('is kept from every change heard, and changes nothing when none was', () => {
    const s = useGuitar.getState();
    s.resetAll();
    s.setSettings({ chordShapes: 'full' });
    s.noteHands([]);
    const empty = useGuitar.getState().hands;
    expect(empty).toEqual({});
    s.noteHands([{ from: 'A', to: 'D', measure: 0, state: 'ok', seconds: 3 }]);
    expect(useGuitar.getState().hands['A|D'].s).toBe(3);
    expect(JSON.parse(exportData()).hands['A|D'].s).toBe(3);
    s.recordChanges('A', 'D', 40);
    expect(useGuitar.getState().hands['A|D'].s).toBeLessThan(3);
    s.setSettings({ chordShapes: undefined });
    s.resetAll();
  });

  it('is kept apart for small chords and full ones', () => {
    const s = useGuitar.getState();
    s.resetAll();
    s.noteHands([{ from: 'G', to: 'C', measure: 0, state: 'ok', seconds: 1.5 }]);
    expect(Object.keys(useGuitar.getState().hands)).toEqual(['C*|G*']);
    // With G grown and C still small, the quick time between the small ones is not taken for the time of this change.
    s.chooseShape('G', 'full');
    expect(changeSeconds(useGuitar.getState().hands, 'G', 'C')).toBeGreaterThan(1.5);
    s.chooseShape('G', 'small');
    expect(changeSeconds(useGuitar.getState().hands, 'G', 'C')).toBe(1.5);
    s.resetAll();
  });

  it('brings songs under way onto the new ladder as they are read back', () => {
    const s = useGuitar.getState();
    s.resetAll();
    const { v, ...old } = newSongState(songInfo('porch-swing'), '2026-11-01');
    void v;
    const backup = JSON.parse(exportData());
    backup.songs = { 'porch-swing': { ...old, trial: 'done', learned: true, learnedOn: '2026-11-20', wholeRung: 3 } };
    s.importData(JSON.stringify(backup));
    expect(useGuitar.getState().songs['porch-swing']).toMatchObject({ v: 2, learned: true, held: 100 });
    s.resetAll();
  });
});

describe('restoring from a backup', () => {
  it("reads the app's own backups, and its dated copies", () => {
    useGuitar.getState().resetAll();
    expect(readBackup(exportData())).not.toBeNull();
    const dated = JSON.stringify({ state: { profile: { onboarded: true }, lessons: {}, changes: {}, tunedOn: null }, version: 1 });
    expect(readBackup(dated)).not.toBeNull();
  });

  it('reads a dated copy as the iPad writes it, which is the progress by itself', () => {
    const s = useGuitar.getState();
    s.resetAll();
    s.completeLesson('meet-guitar');
    const { app, exportedAt, ...rest } = JSON.parse(exportData()) as Record<string, unknown>;
    void exportedAt;
    expect(app).toBe('open-string');
    // As in ProgressFile.swift: the inner state, set out over lines, its keys in order.
    const copy = JSON.stringify(Object.fromEntries(Object.entries(rest).sort(([a], [b]) => (a < b ? -1 : 1))), null, 2);
    expect(readBackup(copy)).not.toBeNull();
    s.resetAll();
    expect(useGuitar.getState().lessons['meet-guitar']?.done).toBeFalsy();
    expect(s.importData(copy)).toBe(true);
    expect(useGuitar.getState().lessons['meet-guitar'].done).toBe(true);
    s.resetAll();
  });

  it('turns away a file that is not one, such as the piano teacher\'s backup', () => {
    expect(readBackup('not json')).toBeNull();
    expect(readBackup(JSON.stringify({ app: 'middle-c', profile: { onboarded: true }, lessons: {} }))).toBeNull();
    expect(readBackup(JSON.stringify({ profile: { onboarded: true }, lessons: {} }))).toBeNull();
    expect(readBackup(JSON.stringify({ state: { profile: { onboarded: true }, lessons: {} }, version: 3 }))).toBeNull();
  });

  it('keeps how this iPad hears, and drops songs it does not have', () => {
    const s = useGuitar.getState();
    s.resetAll();
    s.setSettings({ latencyMs: 85 });
    const backup = JSON.parse(exportData());
    backup.settings.latencyMs = -40;
    backup.recordings = { 'no-such-song': { first: { on: '2026-11-01', key: 'k', seconds: 30 } } };
    backup.lessons = { 'meet-guitar': { done: true, step: 0, doneOn: '2026-11-01' } };
    expect(s.importData(JSON.stringify(backup))).toBe(true);
    const now = useGuitar.getState();
    expect(now.settings.latencyMs).toBe(85);
    expect(Object.keys(now.recordings)).toEqual([]);
    expect(now.lessons['meet-guitar'].done).toBe(true);
  });
});
