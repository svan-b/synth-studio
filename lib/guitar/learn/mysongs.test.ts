import { describe, expect, it } from 'vitest';
import { getSong, hasSong, isBuiltIn, setOwnSongs, songScore } from '../content/catalog';
import { parseScore } from '../music/score';
import { barsOf, chartOf, closeTune, draftProblem, draftToSong, emptyDraft, readSongFile, songFile, songToDraft, tuneLine, type TuneNote } from './mysongs';

const note = (string: 1 | 2 | 3 | 4 | 5 | 6, fret: number, dur: TuneNote['dur'] = 'q', dotted = false): TuneNote => ({ string, fret, dur, dotted });

describe("a learner's own song: chords", () => {
  it('writes bars as a chart, a whole bar or beat by beat', () => {
    const d = emptyDraft('strum');
    d.bars = [
      ['G', '.', '.', '.'],
      ['C', '.', 'G', '.'],
      ['D', '.', '.', '.'],
    ];
    expect(chartOf(d)).toBe('G | C . G . | D');
    expect(barsOf(chartOf(d), [4, 4])).toEqual(d.bars);
  });

  it('becomes a song the app can play, with its parts and words', () => {
    const d = emptyDraft('strum');
    d.title = 'A song of mine';
    d.artist = 'Somebody';
    d.bars = Array.from({ length: 8 }, (_, i) => [i % 2 ? 'C' : 'G', '.', '.', '.']);
    d.parts = { 0: 'Verse', 4: 'Chorus' };
    d.words = ['first line', 'second line'];
    expect(draftProblem(d)).toBeNull();
    const song = draftToSong(d, 'my-test1');
    expect(song.shelf).toBe('mine');
    expect(song.parts).toEqual([
      { name: 'Verse', from: 1, to: 4 },
      { name: 'Chorus', from: 5, to: 8 },
    ]);
    expect(song.lyrics).toEqual([
      [4, 'first line'],
      [4, 'second line'],
    ]);
    setOwnSongs([song]);
    expect(hasSong('my-test1')).toBe(true);
    expect(isBuiltIn('my-test1')).toBe(false);
    expect(songScore('my-test1').measureCount).toBe(8);
    expect(getSong('my-test1').title).toBe('A song of mine');
    // Opened again, it is the same draft.
    const again = songToDraft(song);
    expect(again.bars).toEqual(d.bars);
    expect(again.parts).toEqual(d.parts);
    expect(again.words).toEqual(d.words);
    setOwnSongs([]);
    expect(hasSong('my-test1')).toBe(false);
  });

  it('says plainly what is missing', () => {
    const d = emptyDraft('strum');
    expect(draftProblem(d)).toMatch(/name/);
    d.title = 'x';
    d.bars = [['.', '.', '.', '.']];
    expect(draftProblem(d)).toMatch(/first beat/);
    d.bars = [['Zz', '.', '.', '.']];
    expect(draftProblem(d)).toMatch(/not a chord/);
  });

  it('works in three and in six eight', () => {
    const d = emptyDraft('strum');
    d.title = 'Waltz';
    d.time = [3, 4];
    d.strum = 'D.D.D.';
    d.bars = [
      ['Am', '.', '.'],
      ['E7', '.', 'Am'],
    ];
    expect(draftProblem(d)).toBeNull();
    expect(chartOf(d)).toBe('Am | E7 . Am');
    const e = emptyDraft('strum');
    e.title = 'Six';
    e.time = [6, 8];
    e.strum = 'D..D..';
    e.bars = [['G', 'D']];
    expect(draftProblem(e)).toBeNull();
  });
});

describe("a learner's own song: a tune", () => {
  it('writes notes with their strings, a measure at a time', () => {
    const notes = [note(1, 0), note(1, 3), note(2, 1, 'h'), note(3, 2, 'q', true), note(3, 0, 'e')];
    const t = tuneLine(notes, [4, 4], 0);
    expect(t.line).toBe('E4q@1 G4q@1 C4h@2 | A3q.@3 G3e@3');
    expect(t.measures).toBe(2);
    expect(t.left).toBe(2);
    const closed = closeTune(notes, [4, 4], 0);
    const line = tuneLine(closed, [4, 4], 0).line;
    expect(() => parseScore({ line, time: [4, 4] })).not.toThrow();
    expect(parseScore({ line, time: [4, 4] }).measureCount).toBe(2);
  });

  it('never lets a note run over the bar line', () => {
    const t = tuneLine([note(1, 0, 'h', true), note(1, 1, 'h')], [4, 4], 0);
    expect(t.line).toBe('E4h.@1');
    expect(t.left).toBe(1);
  });

  it('takes a pickup, and frets high on the neck', () => {
    const d = emptyDraft('melody');
    d.title = 'Tune';
    d.time = [3, 4];
    d.pickup = 1;
    d.notes = [note(1, 0), note(1, 7, 'h'), note(1, 12), note(2, 0, 'h', true)];
    expect(draftProblem(d)).toBeNull();
    const song = draftToSong(d, 'my-tune1');
    expect(song.pickup).toBe(1);
    const score = parseScore({ line: song.line, time: song.time, pickup: song.pickup });
    expect(score.measureCount).toBe(3);
    const back = songToDraft(song);
    expect(back.notes.slice(0, 4)).toEqual(d.notes);
  });
});

describe('a song as a file', () => {
  it('goes to a file and comes back under a new id', () => {
    const d = emptyDraft('strum');
    d.title = 'Shared';
    d.bars = [
      ['G', '.', '.', '.'],
      ['D', '.', '.', '.'],
    ];
    const song = draftToSong(d, 'my-a');
    const back = readSongFile(songFile(song), 'my-b');
    expect(back?.id).toBe('my-b');
    expect(back?.chart).toBe('G | D');
    expect(back?.shelf).toBe('mine');
  });

  it('turns away a file that is not a song, or holds music that cannot be read', () => {
    expect(readSongFile('nonsense')).toBeNull();
    expect(readSongFile(JSON.stringify({ app: 'open-string', profile: {} }))).toBeNull();
    expect(readSongFile(JSON.stringify({ app: 'open-string-song', song: { title: 'x', kind: 'strum', time: [4, 4], tempo: 90, chart: 'Qq | G' } }))).toBeNull();
  });
});
