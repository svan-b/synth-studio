import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { songProblem } from '../content/catalog';
import type { Song } from '../content/types';
import { barsOf, canEdit, keepSong, readSongFile, songFile, songToDraft } from '../learn/mysongs';
import { shapeFor, shapeMidis } from '../music/chords';
import { pluck } from '../audio/synth';
import { barChoices, barChords, beatAt, canCount, countSong, isRecorded, likeBar, moveCapo, setBar, shiftBars, timeOfBeat } from './edit';
import { capoChoices, chartBars, chordName, feelFor, findParts, heardSong, keyName, titleFrom } from './chart';
import { readWeights } from './net';
import { NothingHeard, hearSong, type HeardSong } from './song';

const RATE = 22050;
const weights = () => {
  const b = readFileSync(join(__dirname, '../../../public/guitar/ear.bin'));
  return readWeights(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
};

/** A small band playing a chart: a strummed guitar, a bass note on the first beat, a drum on every beat. `up` moves it all by semitones. */
function band(chart: string[], opts: { bpm: number; per: 3 | 4; up?: number; lead?: number; cents?: number }): Float32Array {
  const beat = 60 / opts.bpm;
  const lead = opts.lead ?? 0.7;
  const bend = Math.pow(2, (opts.cents ?? 0) / 1200);
  const out = new Float32Array(Math.ceil((lead + chart.length * opts.per * beat + 1.5) * RATE));
  const kept = new Map<number, Float32Array>();
  const note = (midi: number, at: number, level: number, seconds: number) => {
    let s = kept.get(midi);
    if (!s) kept.set(midi, (s = pluck(midi, RATE, { velocity: 0.7, position: 0.18, seconds: 1.6, seed: midi })));
    const a = Math.round(at * RATE);
    const n = Math.min(s.length / bend, seconds * RATE);
    for (let i = 0; i < n && a + i < out.length; i++) {
      const x = i * bend;
      const k = Math.floor(x);
      out[a + i] += level * (s[k] + ((s[k + 1] ?? 0) - s[k]) * (x - k)) * Math.min(1, (n - i) / 200);
    }
  };
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const drum = (at: number, low: boolean) => {
    const a = Math.round(at * RATE);
    for (let i = 0; i < 0.14 * RATE; i++) {
      const t = i / RATE;
      out[a + i] += low ? 0.55 * Math.sin(2 * Math.PI * (52 * t + 1.6 * (1 - Math.exp(-t * 40)))) * Math.exp(-t * 26) : 0.3 * rand() * Math.exp(-t * 34);
    }
  };
  chart.forEach((c, b) => {
    const midis = shapeMidis(shapeFor(c, 'x')).map((m) => m + (opts.up ?? 0));
    for (let k = 0; k < opts.per; k++) {
      const at = lead + (b * opts.per + k) * beat;
      midis.forEach((m, i) => note(m, at + i * 0.008, k === 0 ? 0.32 : 0.2, beat * 1.05));
      if (k === 0) note(midis[0] - 12, at, 0.5, beat * opts.per * 0.9);
      drum(at, k === 0 || (opts.per === 4 && k === 2));
    }
  });
  return out;
}

describe('listening to a whole song', () => {
  const chart = 'G D Em C G D C C'.split(' ');
  const song = [...chart, ...chart, 'Am', 'C', 'G', 'D', 'Am', 'C', 'D', 'D', ...chart];

  it('writes out the bars, the beat, the key and the chords of a small band', async () => {
    const heard = await hearSong(band(song, { bpm: 104, per: 4 }), RATE, weights());
    expect(heard.per).toBe(4);
    expect(Math.abs(heard.tempo - 104)).toBeLessThan(1.5);
    expect(keyName(heard.key)).toBe('G');
    expect(Math.abs(heard.tuning - 440)).toBeLessThan(2);
    // Every bar where it begins, and nearly every one with its chord.
    const beat = 60 / 104;
    const first = Math.round((heard.bars[0].beats[0] - 0.7) / (4 * beat));
    expect(Math.abs(heard.bars[0].beats[0] - 0.7 - first * 4 * beat)).toBeLessThan(0.06);
    const bars = chartBars(heard, 0, 'simple').map((b) => b[0]);
    const right = bars.filter((c, i) => c === song[i + first]).length;
    expect(right, bars.join(' ')).toBeGreaterThanOrEqual(song.length - 3);
    expect(heard.sure).toBeGreaterThan(0.7);
  }, 30000);

  it('hears a waltz as one, two, three, in another key and a little flat', async () => {
    const waltz = 'C C F C C Am D G C C F C Am G C C'.split(' ');
    const heard = await hearSong(band([...waltz, ...waltz], { bpm: 126, per: 3, up: 2, cents: -22 }), RATE, weights());
    expect(heard.per).toBe(3);
    expect(keyName(heard.key)).toBe('D');
    expect(1200 * Math.log2(heard.tuning / 440)).toBeLessThan(-14);
    expect(1200 * Math.log2(heard.tuning / 440)).toBeGreaterThan(-30);
    // With the capo at the second fret it is the chart the band was given.
    const bars = chartBars(heard, 2, 'simple').map((b) => b[0]);
    const all = [...waltz, ...waltz];
    const best = Math.max(...[0, 1, 2].map((off) => bars.filter((c, i) => c === all[i + off]).length));
    expect(best, bars.join(' ')).toBeGreaterThanOrEqual(all.length - 5);
  }, 30000);

  it('says so when there is nothing to hear', async () => {
    const w = weights();
    await expect(hearSong(new Float32Array(RATE * 3), RATE, w)).rejects.toBeInstanceOf(NothingHeard);
    await expect(hearSong(new Float32Array(RATE * 20), RATE, w)).rejects.toBeInstanceOf(NothingHeard);
  });
});

/** Chord classes as the ear counts them: major from A, then minor from A. */
const C = { A: 0, B: 2, C: 3, D: 5, E: 7, F: 8, 'F#': 9, G: 10, Am: 12, Bm: 14, 'C#m': 16, Dm: 17, Em: 19, 'F#m': 21 };

function heardAs(bars: number[][], key: HeardSong['key'], per: 3 | 4 = 4, tempo = 100): HeardSong {
  const beat = 60 / tempo;
  return {
    seconds: bars.length * per * beat + 2,
    tuning: 441.2,
    per,
    tempo,
    key,
    bars: bars.map((b, i) => ({
      beats: Array.from({ length: per }, (_, k) => 1 + (i * per + k) * beat),
      chords: Array.from({ length: per }, (_, k) => b[Math.floor((k * b.length) / per)]),
      others: [C.Bm, C.C],
      sure: i === 2 ? 0.3 : 0.9,
    })),
    end: 1 + bars.length * per * beat,
    sure: 0.88,
  };
}

describe('writing a song out for a beginner', () => {
  const inA = heardAs([[C.A], [C.E], [C['F#m']], [C.D], [C.A], [C.E], [C.D], [C.A]], { tonic: 0, minor: false });

  it('puts the capo where the hands have least to do', () => {
    const [best] = capoChoices(inA, ['Em', 'G', 'C', 'D']);
    expect(best.capo).toBe(2);
    expect(best.chords.slice().sort()).toEqual(['C', 'D', 'Em', 'G']);
    expect(best.fresh).toEqual([]);
    // For someone who knows only A, D, E, a song of just those stays where it is.
    const easy = heardAs([[C.A], [C.D], [C.E], [C.A]], { tonic: 0, minor: false });
    expect(capoChoices(easy, ['A', 'D', 'E'])[0].capo).toBe(0);
  });

  it('spells chords for the key they are played in', () => {
    const inF = { tonic: 8, minor: false };
    expect(chordName(1, 0, inF)).toBe('Bb');
    expect(chordName(1, 3, inF)).toBe('G');
    expect(chordName(C['F#m'], 0, { tonic: 0, minor: false })).toBe('F#m');
    expect(keyName({ tonic: 7, minor: true })).toBe('E minor');
    expect(keyName({ tonic: 1, minor: false })).toBe('Bb');
  });

  it('gives the key and its home chord the same name, whatever the key', () => {
    for (let tonic = 0; tonic < 12; tonic++) {
      expect(keyName({ tonic, minor: false })).toBe(chordName(tonic, 0, { tonic, minor: false }));
      expect(keyName({ tonic, minor: true }).replace(' minor', 'm')).toBe(chordName(tonic + 12, 0, { tonic, minor: true }));
    }
    const low = { tonic: 6, minor: true };
    expect(keyName(low)).toBe('Eb minor');
    expect([18, 23, 9, 4, 13, 2].map((c) => chordName(c, 0, low))).toEqual(['Ebm', 'Abm', 'Gb', 'Db', 'Bbm', 'B']);
  });

  it('makes a song the app can play, tied to its recording', () => {
    const split = heardAs([[C.G], [C.D, C.C], [C.Em], [C.C], [C.G], [C.D], [C.C], [C.G]], { tonic: 10, minor: false });
    const song = heardSong(split, { id: 'my-test', title: 'The Porch', artist: 'A Band', capo: 0, detail: 'full', kept: true });
    expect(songProblem(song)).toBeNull();
    expect(song.chart).toBe('G | D . C . | Em | C | G | D | C | G');
    expect(song.record.beats).toHaveLength(32);
    expect(song.record.unsure).toEqual([2]);
    expect(song.record.others![0]).toEqual(['Bm', 'C']);
    const plain = heardSong(split, { id: 'my-test', title: '', capo: 0, detail: 'simple', kept: false });
    expect(plain.chart).toBe('G | D | Em | C | G | D | C | G');
    expect(plain.title).toBe('My song');
    expect(feelFor({ per: 3, tempo: 100 })).toBe('waltz');
  });

  it('finds the parts that come round again', () => {
    const bars = 'G D Em C G D C C G D Em C G D C C Am C G D Am C D D G D Em C G D C C'.split(' ').map((c) => [c, '.', '.', '.']);
    expect(findParts(bars).map((p) => [p.name, p.from, p.to])).toEqual([
      ['Part A', 1, 8],
      ['Part A', 9, 16],
      ['Part B', 17, 24],
      ['Part A', 25, 32],
    ]);
  });

  it('takes a name from the name of a file', () => {
    expect(titleFrom('03 - The Porch Song (Remastered 2009).mp3')).toEqual({ title: 'The Porch Song', artist: '' });
    expect(titleFrom('Some Band - Down the Road.m4a')).toEqual({ title: 'Down the Road', artist: 'Some Band' });
    expect(titleFrom('.wav')).toEqual({ title: 'My song', artist: '' });
  });
});

describe('putting a heard song right', () => {
  const verse = [[C.G], [C.D], [C.Em], [C.C]];
  const heard = heardAs([...verse, ...verse, ...verse, [C.G], [C.G]], { tonic: 10, minor: false });
  const song = heardSong(heard, { id: 'my-test', title: 'Mended', capo: 0, detail: 'full', kept: true });
  const bars = (s: Song) => barsOf(s.chart!, s.time).map((b) => b.join(' '));

  it('changes one bar, or that bar of every verse', () => {
    expect(likeBar(song, 5)).toEqual([1, 9]);
    const one = setBar(song, 5, 'D7');
    expect(barChords(one, 5)).toEqual(['D7']);
    expect(barChords(one, 1)).toEqual(['D']);
    const all = setBar(song, 5, 'D7', likeBar(song, 5));
    expect([1, 5, 9].map((b) => barChords(all, b)[0])).toEqual(['D7', 'D7', 'D7']);
    expect(all.record!.beats).toEqual(song.record.beats);
    expect(all.parts).toEqual(song.parts);
    // A bar put right is no longer one to be unsure of.
    expect(setBar(song, 2, 'Em').record!.unsure).toBeUndefined();
    expect(songProblem(all)).toBeNull();
  });

  it('offers what else a bar might be, as it is held with the capo where it is', () => {
    const map = { ...song.record, others: song.record.beats.filter((_, i) => i % 4 === 0).map(() => ['Em', 'C', 'Bm']) };
    const plain: Song = { ...song, record: map };
    expect(barChoices(plain, 0)).toEqual(['G', 'Em', 'C', 'Bm']);
    // Five frets up, G is held as D, and everything else goes with it.
    expect(barChoices(moveCapo(plain, 5), 0)).toEqual(['D', 'Bm', 'G', 'F#m']);
    // Written in flats or in sharps, whichever the chart has taken.
    const dark = heardAs([[C.Am], [C.Dm], [C.C], [C.G], [C.Am], [C.Dm], [C.C], [C.Am]], { tonic: 0, minor: true });
    const minor = heardSong(dark, { id: 'my-dark', title: 'Dark', capo: 0, detail: 'full', kept: true });
    const marked: Song = { ...minor, record: { ...minor.record, others: minor.record.beats.filter((_, i) => i % 4 === 0).map(() => ['F', 'Em']) } };
    expect(barChoices(moveCapo(marked, 6), 0)).toEqual(['Ebm', 'B', 'Bbm']);
  });

  it('starts the bars on another beat', () => {
    const s = shiftBars(song, 1);
    expect(bars(s)[0]).toBe('G . . D');
    expect(s.record!.beats[0]).toBe(song.record.beats[1]);
    expect(s.record!.beats.length).toBe(bars(s).length * 4);
    expect(songProblem(s)).toBeNull();
    // Two beats short of a bar in front: the music begins at the next one.
    expect(bars(shiftBars(s, 1)).slice(0, 2)).toEqual(['G . D .', 'D . Em .']);
    // One beat short: the first bar is made whole with a beat before the first that was heard.
    const early = shiftBars(song, -1);
    expect(bars(early).slice(0, 2)).toEqual(['G . . .', 'G D . .']);
    expect(early.record!.beats[1]).toBe(song.record.beats[0]);
    expect(early.record!.fill).toEqual([1, 3]);
    expect(songProblem(early)).toBeNull();
  });

  it('moves the bars along and back as often as it takes, and loses nothing', () => {
    let s: Song = song;
    for (const by of [1, 1, 1, 1]) s = shiftBars(s, by);
    expect(s.chart).toBe(song.chart);
    expect(s.record).toEqual({ ...song.record, lead: undefined, fill: undefined });
    for (const by of [-1, -1, 1, -1, 1, 1, 1, -1, -1, 1]) {
      s = shiftBars(s, by);
      // Every beat that was heard is in the chart or kept in mind, and the last bar is there to the end of the song.
      const heardThere = [...(s.record!.lead ?? []), ...s.record!.beats.slice(s.record!.fill?.[0] ?? 0, s.record!.beats.length - (s.record!.fill?.[1] ?? 0))];
      expect(heardThere).toEqual(song.record.beats);
      expect(bars(s).length).toBeGreaterThanOrEqual(bars(song).length);
    }
    expect(s.chart).toBe(song.chart);
    expect(s.parts).toEqual(song.parts);
  });

  it('starts at the next bar where the recording has no room for a beat in front', () => {
    const tight: Song = { ...song, record: { ...song.record, beats: song.record.beats.map((t) => t - song.record.beats[0] + 40), end: song.record.end - song.record.beats[0] + 40 } };
    const early = shiftBars(tight, -1);
    expect(bars(early)[0]).toBe('G D . .');
    expect(early.record!.lead).toHaveLength(3);
    expect(shiftBars(early, 1).chart).toBe(song.chart);
  });

  it('counts half as fast and back', () => {
    expect(canCount(song, 'half')).toBe(true);
    const half = countSong(song, 'half');
    expect(half.tempo).toBe(50);
    expect(bars(half).slice(0, 2)).toEqual(['G . D .', 'Em . C .']);
    expect(half.record!.beats.slice(0, 4)).toEqual([0, 2, 4, 6].map((i) => song.record.beats[i]));
    const back = countSong(half, 'double');
    expect(back.tempo).toBe(100);
    expect(bars(back).slice(0, 4)).toEqual(bars(song).slice(0, 4));
    expect(Math.abs(back.record!.beats[1] - song.record.beats[1])).toBeLessThanOrEqual(1);
  });

  it('takes words and named parts along when it is counted another way', () => {
    const d = songToDraft(song);
    d.words = ['one two three four', 'five six seven eight', 'nine ten', 'the end'];
    d.parts = { 0: 'Verse', 8: 'Chorus' };
    const sung = keepSong(d, song);
    const words = (s: Song) => (s.lyrics ?? []).map(([, t]) => t);
    const half = countSong(sung, 'half');
    expect(bars(half)).toHaveLength(7);
    expect(words(half)).toEqual(['one two three four five six seven eight', 'nine ten the end']);
    expect(half.parts).toEqual([
      { name: 'Verse', from: 1, to: 4 },
      { name: 'Chorus', from: 5, to: 7 },
    ]);
    const back = countSong(half, 'double');
    expect(words(back).slice(0, 3)).toEqual(['one two three four', 'five six seven eight', 'nine ten']);
    expect(back.parts![1]).toMatchObject({ name: 'Chorus', from: 9 });
    // Bars moved along keep them too, and the song can still be opened in the editor.
    const moved = shiftBars(sung, 1);
    expect(words(moved)).toEqual(words(sung));
    expect(moved.parts!.map((p) => p.name)).toEqual(['Verse', 'Chorus']);
    for (const s of [half, back, moved, shiftBars(sung, -1)]) expect(canEdit(s)).toBe(true);
  });

  it('moves the capo and keeps the sound', () => {
    const up = moveCapo(song, 5);
    expect(up.capo).toBe(5);
    expect(bars(up).slice(0, 4).map((b) => b[0])).toEqual(['D', 'A', 'B', 'G']);
    expect(moveCapo(up, 0).chart).toBe(song.chart);
    expect(moveCapo(up, 0).capo).toBeUndefined();
  });

  it('goes between the chart and the recording', () => {
    const map = song.record;
    expect(timeOfBeat(map, 0)).toBeCloseTo(1, 3);
    expect(beatAt(map, 1)).toBeCloseTo(0, 3);
    for (let b = 0; b < map.beats.length; b += 0.37) expect(beatAt(map, timeOfBeat(map, b))).toBeCloseTo(b, 1);
    expect(beatAt(map, 0)).toBeLessThan(0);
    expect(timeOfBeat(map, 1000)).toBeCloseTo(map.end / 1000, 3);
  });

  it('keeps its recording through the editor while its bars stay the same', () => {
    const d = songToDraft(song);
    d.title = 'Another name';
    d.bars[0][0] = 'G7';
    const kept = keepSong(d, song);
    expect(isRecorded(kept)).toBe(true);
    // A bar out of the middle, and nothing after it lines up any more.
    d.bars.splice(5, 1);
    expect(isRecorded(keepSong(d, song))).toBe(false);
  });

  it('keeps its recording when bars come off the end, or are added there', () => {
    const n = bars(song).length;
    const short = songToDraft(song);
    short.bars = short.bars.slice(0, n - 2);
    const cut = keepSong(short, song);
    expect(cut.record!.beats).toEqual(song.record.beats.slice(0, (n - 2) * 4));
    expect(cut.record!.end).toBe(song.record.beats[(n - 2) * 4]);
    const long = songToDraft(cut);
    long.bars.push(['Em', '.', '.', '.']);
    const more = keepSong(long, cut);
    expect(more.record!.beats).toHaveLength((n - 1) * 4);
    expect(more.record!.beats.every((t, i, all) => i === 0 || t > all[i - 1])).toBe(true);
    expect(more.record!.end).toBeGreaterThan(more.record!.beats[(n - 1) * 4 - 1]);
    // A bar they wrote in stays, whatever is put right afterwards.
    expect(bars(setBar(more, 0, 'G7'))).toHaveLength(n - 1);
    expect(songProblem(more)).toBeNull();
  });

  it('goes to another iPad with what was put right', () => {
    const s = shiftBars(song, 1);
    const read = readSongFile(songFile(s), 'my-other')!;
    expect(read.record!.lead).toEqual(s.record!.lead);
    expect(read.record!.fill).toEqual(s.record!.fill);
    expect(shiftBars(read, -1).chart).toBe(song.chart);
  });
});
