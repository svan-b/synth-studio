import { describe, expect, it } from 'vitest';
import { arrange } from '../audio/band';
import { getSong, hasSong, isBuiltIn, setOwnSongs, songInfo, songScore } from '../content/catalog';
import { parseScore } from '../music/score';
import type { Song } from '../content/types';
import { barsOf, canEdit, chartOf, closeTune, draftProblem, draftToSong, emptyDraft, keepSong, readSongFile, readSongs, songFile, songToDraft, tuneLine, type TuneNote } from './mysongs';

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
    expect(back.notes).toEqual(d.notes);
  });

  it('comes back where it stopped, without the rests that filled out its last bar', () => {
    const d = emptyDraft('melody');
    d.title = 'Half done';
    d.notes = [note(1, 0), note(1, 1), note(1, 3), note(1, 5), note(3, 2)];
    const song = draftToSong(d, 'my-half');
    expect(song.line).toBe('E4q@1 F4q@1 G4q@1 A4q@1 | A3q@3 rh.');
    const back = songToDraft(song);
    expect(back.notes).toEqual(d.notes);
    expect(tuneLine(back.notes, back.time, back.pickup).left).toBe(3);
    // A bar he wrote as nothing but rest is his, and stays.
    const e = { ...d, notes: [...d.notes.slice(0, 4), { ...note(1, 0, 'w'), rest: true }] };
    expect(songToDraft(draftToSong(e, 'my-rest')).notes).toHaveLength(5);
  });

  it('counts frets from the capo, and writes each note as it sounds', () => {
    const d = emptyDraft('melody');
    d.title = 'With a capo';
    d.capo = 2;
    d.notes = [note(1, 0), note(2, 1, 'h'), note(3, 2)];
    const song = draftToSong(d, 'my-capo');
    expect(song.capo).toBe(2);
    expect(song.line).toBe('F#4q@1 D4h@2 B3q@3');
    const score = parseScore({ line: song.line, time: song.time, capo: song.capo });
    expect(score.events.map((e) => (e.kind === 'note' ? e.place.fret : -1))).toEqual([0, 1, 2]);
    expect(songToDraft(song).notes).toEqual(d.notes);
    expect(draftProblem(d)).toBeNull();
  });
});

describe('a capo of his own', () => {
  it('is on the guitar for the coach and the app, and the band plays above it', () => {
    const d = emptyDraft('strum');
    d.title = 'Capo two';
    d.bars = [['G', '.', '.', '.'], ['C', '.', '.', '.'], ['D', '.', '.', '.'], ['G', '.', '.', '.']];
    const plain = draftToSong(d, 'my-nocapo');
    d.capo = 2;
    const capo = draftToSong(d, 'my-capo2');
    setOwnSongs([plain, capo]);
    const a = songScore('my-nocapo');
    const b = songScore('my-capo2');
    expect(b.capo).toBe(2);
    const strum = (s: typeof a) => s.steps.find((st) => st.strum)!.strum!;
    // The same shapes, sounding a whole tone higher.
    expect(strum(b).chord).toBe('G');
    expect(strum(b).midis).toEqual(strum(a).midis.map((m) => m + 2));
    const bass = (s: typeof a) => arrange(s, { feel: 'rock' }).hits.filter((h) => h.voice === 'bass').map((h) => h.midi!);
    const low = bass(a);
    const high = bass(b);
    expect(high).toHaveLength(low.length);
    high.forEach((m, i) => expect([2, -10]).toContain(m - low[i]));
    setOwnSongs([]);
  });

  it('is only a note on a songbook song, which is played without one', () => {
    const d = emptyDraft('strum');
    d.title = 'Record';
    d.capo = 3;
    const song = { ...draftToSong(d, 'my-record'), shelf: 'records' as const, rights: 'chords-only' as const };
    setOwnSongs([song]);
    expect(songScore('my-record').capo).toBe(0);
    setOwnSongs([]);
  });
});

describe('a song opened again and kept', () => {
  const fromFile = (over: Partial<Song>): Song => ({
    id: 'my-x',
    title: 'From a file',
    origin: 'Traditional',
    stage: 1,
    kind: 'strum',
    key: 'G',
    time: [4, 4],
    tempo: 96,
    chart: 'G | C | D | G',
    strum: 'D.D.D.D.',
    shelf: 'mine',
    rights: 'own',
    ...over,
  });

  it('keeps what the editor does not show', () => {
    const old = fromFile({ melody: 'G4w | E4w | F#4w | G4w', year: 1962, note: 'Slow and warm.', variants: { F: 'small' }, sections: [[1, 4]] });
    expect(canEdit(old)).toBe(true);
    const d = songToDraft(old);
    d.title = 'Its right name';
    const kept = keepSong(d, old);
    expect(kept.title).toBe('Its right name');
    expect(kept.melody).toBe(old.melody);
    expect(kept.year).toBe(1962);
    expect(kept.note).toBe('Slow and warm.');
    expect(kept.variants).toEqual({ F: 'small' });
    expect(kept.origin).toBe('Traditional');
    expect(kept.key).toBe('G');
    // The editor's parts take the place of phrases from a file.
    expect(kept.sections).toBeUndefined();
    // A tune written against the old bars is let go once the bars change.
    d.bars.push(['G', '.', '.', '.']);
    expect(keepSong(d, old).melody).toBeUndefined();
  });

  it('lets go of what is cleared in the editor', () => {
    const d = emptyDraft('strum');
    d.title = 'Mine';
    d.capo = 3;
    d.words = ['some words'];
    const old = draftToSong(d, 'my-mine');
    const again = songToDraft(old);
    again.capo = 0;
    again.words = [''];
    const kept = keepSong(again, old);
    expect(kept.capo).toBeUndefined();
    expect(kept.lyrics).toBeUndefined();
    expect('capo' in kept).toBe(false);
  });

  it('is not opened when it holds more than the editor can show', () => {
    const d = emptyDraft('strum');
    d.title = 'Made here';
    d.bars = Array.from({ length: 6 }, (_, i) => [i % 2 ? 'C' : 'G', '.', i === 2 ? 'D' : '.', '.']);
    d.words = ['one', 'two'];
    d.parts = { 0: 'Verse', 4: 'Chorus' };
    expect(canEdit(draftToSong(d, 'my-made'))).toBe(true);
    const t = emptyDraft('melody');
    t.title = 'Tune made here';
    t.pickup = 1;
    t.notes = [note(1, 0), note(1, 1, 'h', true), note(2, 3)];
    expect(canEdit(draftToSong(t, 'my-tune'))).toBe(true);
    expect(canEdit(fromFile({}))).toBe(true);
    expect(canEdit(fromFile({ shelf: 'records', rights: 'chords-only' }))).toBe(false);
    expect(canEdit(fromFile({ kind: 'pick', pick: 'p 3 2 1 2 3 2 1' }))).toBe(false);
    expect(canEdit(fromFile({ lyrics: [[2, 'one'], [2, 'two']] }))).toBe(false);
    expect(canEdit(fromFile({ time: [2, 4], strum: 'D.D.' }))).toBe(false);
    expect(canEdit(fromFile({ parts: [{ name: 'Verse', from: 1, to: 2 }] }))).toBe(false);
    expect(canEdit(fromFile({ kind: 'melody', chart: undefined, line: 'E4q@1 G4q@1 C4h@2~ | C4h@2 rh' }))).toBe(false);
    expect(canEdit(fromFile({ kind: 'melody', chart: undefined, line: 'E4q G4q C4h | C4w' }))).toBe(false);
    // The same tune with its last bar left short is still the same tune.
    expect(canEdit(fromFile({ kind: 'melody', chart: undefined, line: 'E4q@1 G4q@1 C4h@2 | C4h@2' }))).toBe(true);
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

  it('takes the places of the beats in a recording along, but not the recording', () => {
    const record = { beats: Array.from({ length: 16 }, (_, i) => 500 + i * 600), end: 10400, tuning: 441, key: 1, others: [['Em'], ['Am'], ['Bm'], ['Em']], unsure: [2], kept: true };
    const back = (r: unknown) => readSongFile(JSON.stringify({ app: 'open-string-song', song: { title: 'A song', kind: 'strum', time: [4, 4], tempo: 100, chart: 'G | C | D | G', record: r } }), 'my-r');
    expect(back(record)!.record).toEqual({ ...record, kept: false });
    // One that does not fit the song is left behind, and the song is kept.
    for (const bad of [{ ...record, beats: record.beats.slice(1) }, { ...record, beats: [...record.beats].reverse() }, { ...record, end: 100 }, { ...record, tuning: 0 }, 'x', null]) {
      expect(back(bad)!.title).toBe('A song');
      expect(back(bad)!.record).toBeUndefined();
    }
  });

  const one = (song: Record<string, unknown>) => readSongFile(JSON.stringify({ app: 'open-string-song', song: { title: 'A song', kind: 'strum', time: [4, 4], tempo: 90, chart: 'G | C | D | G', ...song } }), 'my-one');
  const pack = (songs: Array<Record<string, unknown>>) => readSongs(JSON.stringify({ app: 'open-string-songs', songs: songs.map((s) => ({ kind: 'strum', time: [4, 4], tempo: 90, chart: 'G | D', ...s })) }));

  it('takes from a file only what has the shape the app expects', () => {
    expect(one({ tempo: undefined })?.tempo).toBe(90);
    expect(one({ tempo: 'fast' })?.tempo).toBe(90);
    expect(one({ tempo: 400 })?.tempo).toBe(200);
    const odd = one({ parts: 'bad', sections: 'bad', lyrics: ['line one', 'line two'], artist: {}, feel: 'polka', capo: -1, year: 'then', loop: true })!;
    expect(odd).not.toBeNull();
    for (const key of ['parts', 'sections', 'lyrics', 'artist', 'feel', 'capo', 'year', 'loop']) expect(key in odd).toBe(false);
    // Parts and phrases that run past the end of the song are not kept.
    expect(one({ parts: [{ name: 'Verse', from: 1, to: 9 }] })?.parts).toBeUndefined();
    expect(one({ parts: [{ name: 'Verse', from: 1, to: 2 }, { name: 'Chorus', from: 3, to: 4 }] })?.parts).toHaveLength(2);
    expect(one({ title: '' })).toBeNull();
    expect(one({ title: '   ' })).toBeNull();
    expect(one({ time: [0, 4] })).toBeNull();
    expect(one({ time: [4] })).toBeNull();
    // Every song kept can be shown on the Songs screen.
    const song = one({ parts: [{ name: 'Verse', from: 1, to: 4 }], lyrics: [[4, 'words']] })!;
    setOwnSongs([song]);
    expect(() => songInfo('my-one')).not.toThrow();
    setOwnSongs([]);
  });

  it('keeps a song known from a record to its chords, however the file marks it', () => {
    expect(one({ shelf: 'records', rights: 'chords-only', kind: 'melody', chart: undefined, line: 'E4q@1 G4q@1 C4h@2' })).toBeNull();
    expect(one({ shelf: 'records', kind: 'pick', pick: 'p 3 2 1 2 3 2 1' })).toBeNull();
    const words = one({ rights: 'chords-only', lyrics: [[4, 'words']], melody: 'G4w | E4w | F#4w | G4w' })!;
    expect(words.shelf).toBe('records');
    expect(words.rights).toBe('chords-only');
    expect(words.lyrics).toBeUndefined();
    expect(words.melody).toBeUndefined();
    expect(one({ lyrics: [[4, 'words']] })?.lyrics).toEqual([[4, 'words']]);
  });

  it('gives each song in a file an id of its own, the same each time, and never one the songbook uses', () => {
    const file = [
      { title: 'Gloria', artist: 'Them' },
      { title: 'Gloria', artist: 'Laura Branigan' },
      { title: 'Gloria' },
      { title: 'Bonnie' },
      { title: 'Two', kind: 'melody', chart: undefined, line: 'E4w | G4w' },
      { title: 'Broken', chart: 'Qq' },
    ];
    const a = pack(file)!;
    expect(a.skipped).toBe(1);
    const ids = a.songs.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(['my-gloria', 'my-gloria-laura-branigan', 'my-gloria-2', 'my-bonnie-2', 'my-two-tune']);
    expect(ids.some(isBuiltIn)).toBe(false);
    expect(pack(file)!.songs.map((s) => s.id)).toEqual(ids);
  });
});
