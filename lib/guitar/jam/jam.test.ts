import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { band, feelsFor, type BandVoice } from '../audio/band';
import { guitar } from '../audio/engine';
import { JAMS } from '../content/shelves/jams';
import { chordPitchClasses, hasShape } from '../music/chords';
import { JamBand, wayIn } from './band';
import { HOMES, barOf, barsIn, chartOfRound, chordsIn, earOf, familyOf, feelOf, isBlues, keyOf, namesOf, chordAt, newIn, roundOf, roundOfSong, rowsOf, saidOnce, sayKey, timeOf, withBar } from './chords';
import { isOwnJam, jamTitle, songOfRound } from './keep';
import { CHORDS, chordSpans, findRound, priorFor, type Struck } from './round';
import { boxAt, boxNotes, fiveNotes, phrase, restOn, safeNotes, turnOf } from './solo';
import { OPEN_MIDI } from '../music/theory';

// ------------------------------------------------------- finding the round

/** A strum that sounds like a chord, a little unsure of itself as real ones are. `as` is what it was misheard for. */
function strum(time: number, chord: string, as?: string): Struck {
  const c = earOf(chord);
  const odds = new Array<number>(CHORDS).fill(-5.5);
  odds[c] = as ? -1.8 : -0.2;
  // The same notes but one: the chords it is most often taken for.
  odds[c < 12 ? ((c + 9) % 12) + 12 : (c + 3) % 12] = -2.6;
  if (as) odds[earOf(as)] = -0.4;
  return { time, odds };
}

interface Play {
  bars: string[];
  times?: number;
  per?: number;
  beat?: number;
  /** Beats of the bar that are strummed. */
  at?: number[];
  /** Seconds lost at each change of chord. */
  late?: number;
  /** Which strums are misheard, and as what. */
  wrong?: Record<number, string>;
  stopAfter?: number;
}

function play({ bars, times = 2, per = 4, beat = 0.6, at = [0, 1, 2, 3], late = 0, wrong = {}, stopAfter }: Play): Struck[] {
  const out: Struck[] = [];
  let t = 2;
  let before = '';
  for (let b = 0; b < bars.length * times; b++) {
    const chord = bars[b % bars.length];
    if (before && chord !== before) t += late;
    for (const x of at) out.push(strum(t + x * beat, chord, wrong[out.length]));
    t += per * beat;
    before = chord;
    if (stopAfter !== undefined && b + 1 >= stopAfter) break;
  }
  return out;
}

/** Strum by strum, as it comes, until the round is believed. */
function listenTo(strums: Struck[], prior?: ArrayLike<number>) {
  for (let i = 1; i <= strums.length; i++) {
    const now = (strums[i]?.time ?? strums[i - 1].time + 0.5) - 0.01;
    const r = findRound(strums.slice(0, i), now, { prior });
    if (r?.sure) return { round: r, after: i, now };
  }
  return null;
}

const bars = (beats: number[], per: number) => {
  const out: string[] = [];
  const names = namesOf(beats);
  for (let i = 0; i < names.length; i += per) out.push(saidOnce(names.slice(i, i + per)).join(' '));
  return out;
};

describe('finding the round in somebody strumming', () => {
  it('knows four chords as the fourth comes round again, in time to come in at the top', () => {
    const strums = play({ bars: ['G', 'D', 'Em', 'C'], times: 3 });
    const got = listenTo(strums)!;
    expect(bars(got.round.beats, 4)).toEqual(['G', 'D', 'Em', 'C']);
    expect(got.round.per).toBe(4);
    expect(got.round.bpm).toBe(100);
    // Eight bars in all, and it was known on the last of them.
    expect(got.after).toBeGreaterThan(24);
    expect(got.after).toBeLessThanOrEqual(32);
    expect(got.round.bar.place).toBe(3);
    expect(got.round.bar.time).toBeCloseTo(2 + 7 * 4 * 0.6, 1);
  });

  it('is not thrown by a player who stops to find every chord', () => {
    const got = listenTo(play({ bars: ['G', 'C', 'D', 'G'], times: 4, late: 0.45, beat: 0.75 }))!;
    expect(bars(got.round.beats, 4)).toEqual(['G', 'C', 'D', 'G']);
    expect(got.round.bpm).toBeGreaterThanOrEqual(78);
    expect(got.round.bpm).toBeLessThanOrEqual(82);
  });

  it('puts right a strum that was misheard', () => {
    const got = listenTo(play({ bars: ['Em', 'C', 'G', 'D'], times: 4, wrong: { 5: 'Am', 10: 'Em', 23: 'G' } }))!;
    expect(bars(got.round.beats, 4)).toEqual(['Em', 'C', 'G', 'D']);
  });

  it('knows one strum to a bar, and chords that last for two', () => {
    const got = listenTo(play({ bars: ['Am', 'Am', 'F', 'G'], times: 4, at: [0], beat: 0.65 }))!;
    expect(bars(got.round.beats, 4)).toEqual(['Am', 'Am', 'F', 'G']);
    expect(got.round.bpm).toBeGreaterThan(88);
    expect(got.round.bpm).toBeLessThan(97);
  });

  it('counts in three where the hand does', () => {
    const got = listenTo(play({ bars: ['C', 'Am', 'F', 'G'], times: 4, per: 3, at: [0, 1, 2], beat: 0.55 }))!;
    expect(got.round.per).toBe(3);
    expect(bars(got.round.beats, 3)).toEqual(['C', 'Am', 'F', 'G']);
  });

  it('does not take a song in two halves for its first half', () => {
    const song = ['G', 'D', 'Em', 'C', 'G', 'D', 'C', 'C'];
    const got = listenTo(play({ bars: song, times: 4 }))!;
    expect(bars(got.round.beats, 4)).toEqual(song);
  });

  it('knows a blues before it has gone round once', () => {
    const blues = ['A', 'A', 'A', 'A', 'D', 'D', 'A', 'A', 'E', 'D', 'A', 'A'];
    const got = listenTo(play({ bars: blues, times: 1, at: [0, 1, 2, 3], beat: 0.55 }))!;
    expect(bars(got.round.beats, 4)).toEqual(blues);
    expect(got.round.heard).toBeLessThan(12);
  });

  it('starts the round where the player did, when it ends on the chord it starts on', () => {
    const got = listenTo(play({ bars: ['D', 'C', 'G', 'D'], times: 4 }))!;
    expect(bars(got.round.beats, 4)).toEqual(['D', 'C', 'G', 'D']);
  });

  it('says nothing while it has not gone round, and gives its best guess when told to come in', () => {
    const once = play({ bars: ['G', 'Am', 'C', 'D'], times: 2, stopAfter: 4 });
    const now = once[once.length - 1].time + 0.5;
    expect(findRound(once, now)).toBeNull();
    const r = findRound(once, now, { call: true })!;
    expect(r.sure).toBe(false);
    expect(bars(r.beats, 4)).toEqual(['G', 'Am', 'C', 'D']);
    // With the first chord come back, that one belongs to the next time round.
    const back = play({ bars: ['G', 'Am', 'C', 'D'], times: 2, stopAfter: 5 });
    expect(bars(findRound(back, back[back.length - 1].time + 0.5, { call: true })!.beats, 4)).toEqual(['G', 'Am', 'C', 'D']);
  });

  it('will play on one chord, once it has heard enough of it', () => {
    const got = listenTo(play({ bars: ['E'], times: 14 }))!;
    expect(bars(got.round.beats, 4)).toEqual(['E']);
    expect(got.round.heard).toBeGreaterThanOrEqual(8);
  });

  it('leans towards the chords the player knows, and still hears another', () => {
    const prior = priorFor(['G', 'C', 'D', 'Em'].map(earOf));
    expect(prior[earOf('G')]).toBeGreaterThan(prior[earOf('Bm')]);
    const got = listenTo(play({ bars: ['G', 'Bm', 'C', 'D'], times: 4 }), prior)!;
    expect(bars(got.round.beats, 4)).toEqual(['G', 'Bm', 'C', 'D']);
  });

  it('shows the chords as they come', () => {
    const spans = chordSpans(play({ bars: ['G', 'D', 'Em'], times: 1 }));
    expect(namesOf(spans.map((s) => s.chord))).toEqual(['G', 'D', 'Em']);
    expect(chordSpans([])).toEqual([]);
  });
});

// --------------------------------------------------------- names and keys

describe('rounds as a player reads them', () => {
  it('writes a round as a chart and back into bars', () => {
    const r = { chords: ['G', 'G', 'G', 'G', 'C', 'C', 'D', 'D'], per: 4 as const, bpm: 90 };
    expect(chartOfRound(r)).toBe('G | C . D .');
    expect(barsIn(r).map(saidOnce)).toEqual([['G'], ['C', 'D']]);
    expect(chartOfRound(withBar(r, 1, 'Am'))).toBe('G | Am');
    expect(chordsIn(r)).toEqual(['G', 'C', 'D']);
  });

  it('spells chords for their key', () => {
    expect(namesOf([earOf('Bb'), earOf('Eb'), earOf('F')])).toEqual(['Bb', 'Eb', 'F']);
    expect(namesOf([earOf('E'), earOf('B'), earOf('C#m'), earOf('A')])).toEqual(['E', 'B', 'C#m', 'A']);
    expect(namesOf([earOf('Ebm'), earOf('B'), earOf('F#'), earOf('C#')])).toEqual(['Ebm', 'B', 'Gb', 'Db']);
  });

  it('knows where a round lives', () => {
    expect(sayKey(keyOf(['G', 'D', 'Em', 'C']))).toBe('G');
    expect(sayKey(keyOf(['Em', 'C', 'G', 'D']))).toBe('E minor');
    expect(sayKey(keyOf(['G', 'G', 'C', 'C']))).toBe('G');
    expect(sayKey(keyOf(['Am', 'G', 'F', 'E']))).toBe('A minor');
    expect(sayKey(keyOf(['Ebm', 'B', 'Gb', 'Db']))).toBe('Eb minor');
    expect(sayKey(keyOf(['F#', 'B', 'C#', 'F#']))).toBe('F#');
  });

  it('offers the chords that go together, all of them ones that can be held', () => {
    expect(familyOf('G')).toEqual(['G', 'D', 'C', 'Em', 'Am', 'Bm']);
    expect(familyOf('Am')).toEqual(['Am', 'F', 'C', 'G', 'Dm', 'E']);
    for (const home of HOMES) for (const c of familyOf(home)) expect(hasShape(c), c).toBe(true);
    expect(newIn(['G', 'Bm', 'C'], ['G', 'C7'])).toEqual(['Bm']);
  });

  it('lays the second time round under the first', () => {
    expect(rowsOf(['G'])).toEqual({ rows: [['G']], whole: false });
    expect(rowsOf(['G', 'D', 'Em', 'C'])).toEqual({ rows: [['G', 'D', 'Em', 'C']], whole: false });
    expect(rowsOf(['G', 'D', 'Em', 'C', 'G', 'D'])).toEqual({ rows: [['G', 'D', 'Em', 'C'], ['G', 'D']], whole: true });
    expect(rowsOf(['G', 'C', 'G', 'C', 'G', 'C', 'G']).rows).toEqual([['G', 'C'], ['G']]);
    // A song whose first line comes back with another ending is not round yet.
    expect(rowsOf(['G', 'D', 'G', 'C', 'G', 'D', 'A']).whole).toBe(false);
  });

  it('knows the chord at any moment of a round', () => {
    const r = roundOf(['G', 'D'], 4, 90);
    expect([0, 3.9, 4, 7.9, 8].map((q) => chordAt(r, 0, q))).toEqual(['G', 'G', 'D', 'D', 'G']);
    expect(chordAt(roundOf(['C', 'Am'], 6, 90), 1, 2.9)).toBe('Am');
    expect(chordAt(roundOf(['C', 'Am'], 6, 90), 1, 3)).toBe('C');
  });

  it('keeps a round as a song that goes round again when it is opened', () => {
    for (const r of [roundOf(['G', 'D', 'Em', 'C'], 4, 96), roundOf(['C', 'Am', 'F'], 3, 104), roundOf(['C', 'Am', 'F', 'G'], 6, 88), { chords: ['G', 'G', 'G', 'G', 'C', 'C', 'D', 'D'], per: 4 as const, bpm: 90 }]) {
      const song = songOfRound(r, feelOf(r), 'Jam in G', 'my-1');
      expect(isOwnJam(song)).toBe(true);
      expect(roundOfSong(song)).toEqual(r);
      expect(song).toMatchObject({ id: 'my-1', shelf: 'mine', rights: 'own', loop: true, kind: 'strum' });
    }
    expect(jamTitle(roundOf(['Em', 'C'], 4, 90), ['Jam in E minor'])).toBe('Jam in E minor, number 2');
    expect(jamTitle(roundOf(['G', 'C'], 4, 90), [])).toBe('Jam in G');
  });

  it('finds the round in every jam of the songbook, whatever its last bars do', () => {
    const round = (id: string) => barsIn(roundOfSong(JAMS.find((j) => j.id === id)!)!).map((b) => saidOnce(b).join(' '));
    expect(round('four-chords')).toEqual(['G', 'D', 'Em', 'C']);
    expect(round('fifties-loop')).toEqual(['G', 'Em', 'C', 'D']);
    expect(round('two-chord-soul')).toEqual(['E', 'A']);
    expect(round('rolling-rock')).toEqual(['D', 'C', 'G', 'D']);
    expect(round('country-three')).toEqual(['G', 'G', 'C', 'G', 'G', 'G', 'D7', 'D7']);
    expect(round('canon-loop')).toHaveLength(8);
    expect(round('blues-in-e')).toHaveLength(12);
    expect(round('slow-dance')).toEqual(['C', 'Am', 'Fmaj7', 'G']);
    for (const j of JAMS) {
      const r = roundOfSong(j)!;
      expect(r, j.id).not.toBeNull();
      expect(r.chords.length % r.per).toBe(0);
      for (const c of r.chords) expect(hasShape(c), `${c} in ${j.id}`).toBe(true);
      expect(feelOf(r)).toBeTruthy();
    }
    expect(isBlues(roundOfSong(JAMS.find((j) => j.id === 'blues-in-e')!)!)).toBe(true);
    expect(feelOf(roundOf(['C', 'Am', 'F', 'G'], 3, 96))).toBe('waltz');
  });
});

// ------------------------------------------------------------------- solo

describe('five notes for a solo', () => {
  it('finds them under the hand in every key a round can be in', () => {
    for (const home of ['C', 'G', 'D', 'A', 'E', 'F', 'Bb', 'Eb', 'Am', 'Em', 'Bm', 'F#m', 'Dm', 'Gm', 'Cm']) {
      const key = keyOf(familyOf(home));
      const own = new Set(fiveNotes(key));
      expect(own.size).toBe(5);
      const notes = safeNotes(key);
      expect(notes.length, home).toBeGreaterThanOrEqual(5);
      expect(notes.length, home).toBeLessThanOrEqual(8);
      for (const n of notes) {
        expect(own.has(n.midi % 12)).toBe(true);
        expect(n.fret).toBeLessThanOrEqual(4);
      }
      // Whatever chord of the key comes, there is a note to rest on.
      for (const c of familyOf(home)) expect(restOn(notes, c).length, `${c} in ${home}`).toBeGreaterThan(0);
    }
  });

  it('has the blues as well', () => {
    const key = keyOf(['E', 'A', 'B']);
    expect(fiveNotes(key, 'blue')).toEqual([4, 7, 9, 11, 2]);
    expect(safeNotes(key, 'blue').map((n) => `${n.string}:${n.fret}`)).toEqual(['3:0', '3:2', '2:0', '2:3', '1:0', '1:3']);
  });

  it('has the same five up the neck, in one place for the hand, and nothing where there is no good place', () => {
    const keyAt = (tonic: number, minor: boolean) => ({ tonic, minor, place: 0 });
    const am = keyOf(['Am', 'F', 'C', 'G']);
    for (const key of [am, keyAt(0, false), keyAt(9, true)]) {
      expect(boxAt(key)).toBe(5);
      expect(boxNotes(key).map((n) => `${n.string}:${n.fret}`)).toEqual(['3:5', '3:7', '2:5', '2:8', '1:5', '1:8']);
    }
    // The blues of a major key hangs from the key itself.
    expect(boxAt(keyAt(9, false), 'blue')).toBe(5);
    expect(boxAt(keyAt(9, false), 'sweet')).toBeNull();
    // By the nut there are open strings, so G and E minor stay there.
    expect(boxAt(keyAt(7, false))).toBeNull();
    expect(boxNotes(keyAt(4, true))).toEqual([]);
    for (let tonic = 0; tonic < 12; tonic++)
      for (const minor of [false, true])
        for (const flavour of ['sweet', 'blue'] as const) {
          const key = keyAt(tonic, minor);
          const at = boxAt(key, flavour);
          const notes = boxNotes(key, flavour);
          expect(notes.length).toBe(at === null ? 0 : 6);
          const five = fiveNotes(key, flavour);
          for (const n of notes) {
            expect(five).toContain(n.midi % 12);
            expect(n.midi).toBe(OPEN_MIDI[n.string] + n.fret);
            expect(n.fret).toBeGreaterThanOrEqual(at as number);
            expect(n.fret).toBeLessThanOrEqual((at as number) + 3);
          }
          if (notes.length > 0) expect(new Set(notes.map((n) => n.midi % 12)).size).toBe(5);
        }
  });

  it('makes phrases that go somewhere, and leaves room to breathe', () => {
    const round = ['G', 'D', 'Em', 'C'];
    const notes = safeNotes(keyOf(round));
    const chordAt = (b: number) => round[Math.floor(b / 4)];
    const seen = new Set<string>();
    for (let seed = 0; seed < 60; seed++) {
      const p = phrase(seed, notes, 4, chordAt);
      expect(phrase(seed, notes, 4, chordAt)).toEqual(p);
      seen.add(JSON.stringify(p));
      expect(p.length).toBeGreaterThanOrEqual(3);
      for (const n of p) expect(notes.some((x) => x.string === n.string && x.fret === n.fret)).toBe(true);
      const last = p[p.length - 1];
      expect(last.beat + last.beats).toBeLessThanOrEqual(8);
      expect(chordPitchClasses(chordAt(last.beat))).toContain(last.midi % 12);
      expect(new Set(p.map((n) => n.midi)).size).toBeGreaterThanOrEqual(2);
      for (let i = 1; i < p.length; i++) expect(p[i].beat).toBeGreaterThanOrEqual(p[i - 1].beat + p[i - 1].beats - 1e-9);
    }
    expect(seen.size).toBeGreaterThan(40);
    expect([0, 1, 2, 3, 4].map(turnOf)).toEqual(['lead', 'lead', 'you', 'you', 'lead']);
  });
});

// ------------------------------------------------------------------- band

describe('a band that goes round and round', () => {
  let clock = 100;
  let hits: Array<{ voice: BandVoice; when: number; midi?: number }> = [];

  beforeEach(() => {
    vi.useFakeTimers();
    clock = 100;
    hits = [];
    vi.spyOn(guitar, 'now').mockImplementation(() => clock);
    vi.spyOn(band, 'play').mockImplementation((voice, when, _v, midi) => void hits.push({ voice, when, midi }));
    vi.spyOn(band, 'stop').mockImplementation(() => undefined);
    vi.spyOn(guitar, 'stopAll').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const run = (seconds: number) => {
    for (let t = 0; t < seconds; t += 0.025) {
      clock += 0.025;
      vi.advanceTimersByTime(25);
    }
  };
  const round = roundOf(['G', 'D', 'Em', 'C'], 4, 120);

  it('counts one bar and comes in at the top', () => {
    const jam = new JamBand(round, { feel: 'rock' });
    const barsSeen: Array<[number, number]> = [];
    jam.ask({});
    const b = new JamBand(round, { feel: 'rock', onBar: (bar, place) => barsSeen.push([bar, place]) });
    b.start();
    expect(b.where()!.bar).toBeLessThan(0);
    run(2 + 8 * 2 + 1);
    const sticks = hits.filter((h) => h.voice === 'stick');
    expect(sticks.length).toBe(4);
    const kick = hits.find((h) => h.voice === 'kick')!;
    expect(kick.when - sticks[3].when).toBeCloseTo(0.5, 2);
    expect(barsSeen.slice(0, 6)).toEqual([[0, 0], [1, 1], [2, 2], [3, 3], [4, 0], [5, 1]]);
    b.stop();
  });

  it('comes in on the bar the player is on, clicking along until then', () => {
    const b = new JamBand(round, { feel: 'folk' });
    b.start({ at: 103, place: 2, sticks: 100.6 });
    run(2);
    expect(b.where()!).toMatchObject({ place: 2, chord: 'Em' });
    run(1.5);
    expect(b.where()!).toMatchObject({ bar: 0, place: 2, chord: 'Em', next: { chord: 'C' } });
    expect(hits.filter((h) => h.voice === 'stick').map((h) => +h.when.toFixed(1))).toEqual([101, 101.5, 102, 102.5]);
    // The bass starts on the chord of that bar.
    const bass = hits.find((h) => h.voice === 'bass')!;
    expect(bass.when).toBeCloseTo(103, 2);
    expect(bass.midi! % 12).toBe(4);
    b.stop();
  });

  it('finds its way in on somebody who is already playing', () => {
    // Two seconds a bar. The player is in the last bar of four, begun at 100.
    const at = (now: number, bars = ['G', 'D', 'Em', 'C'], place = 3) => wayIn(roundOf(bars, 4, 120), { time: 100, place }, now);
    // Free in good time: straight in at the top.
    expect(at(100.9)).toEqual({ at: 102, place: 0, sticks: 100.9, full: 0 });
    // A little late: the drummer starts at the second bar, and the rest wait for the top.
    expect(at(101.4)).toEqual({ at: 104, place: 1, sticks: 101.4, full: 3 });
    // In a blues nobody waits a whole time round.
    const blues = ['A', 'A', 'A', 'A', 'D', 'D', 'A', 'A', 'E', 'D', 'A', 'A'];
    expect(at(102.6, blues, 8)).toEqual({ at: 104, place: 10, sticks: 102.6, full: 2 });
    // One chord has no top but the next bar.
    expect(at(105.2, ['E'], 0)).toMatchObject({ at: 108, place: 0, full: 0 });
  });

  it('has the drummer keep time alone until they all come in at the top', () => {
    const b = new JamBand(round, { feel: 'rock' });
    // Two bars of the round are left when the band is ready, at two seconds a bar.
    b.start({ at: 101, place: 2, sticks: 100, full: 2 });
    run(7);
    const before = hits.filter((h) => h.when < 104.99);
    expect(before.some((h) => h.voice === 'hat')).toBe(true);
    expect(before.some((h) => h.voice === 'bass' || h.voice === 'crash')).toBe(false);
    // Something low and something on the backbeat, whatever the style: a shaker alone is lost on an iPad, and on older ears.
    expect(before.some((h) => h.voice === 'kick')).toBe(true);
    // A fill leads in, and then everybody at once.
    expect(before.filter((h) => h.voice === 'tom').map((h) => +h.when.toFixed(2))).toEqual([104.5, 104.75]);
    const top = hits.filter((h) => Math.abs(h.when - 105) < 0.02).map((h) => h.voice);
    expect(top).toEqual(expect.arrayContaining(['crash', 'kick', 'bass']));
    expect(b.where(105.1)).toMatchObject({ bar: 2, place: 0, chord: 'G' });
    b.stop();
  });

  it('can be heard while it is only the drummer, in every style', () => {
    for (const [chords, per] of [[['G', 'D', 'Em', 'C'], 4], [['G', 'C', 'D', 'G'], 3], [['Am', 'G', 'F', 'E'], 6]] as Array<[string[], 3 | 4 | 6]>) {
      const r = roundOf(chords, per, 120);
      for (const feel of feelsFor(timeOf(r))) {
        hits = [];
        const from = clock;
        const b = new JamBand(r, { feel });
        b.start({ at: from + 1, place: 1, sticks: from, full: 3 });
        run(5);
        const bar = barOf(r) * 0.5;
        const first = hits.filter((h) => h.when > from + 0.99 && h.when < from + 1 + bar - 0.01);
        expect(first.some((h) => h.voice === 'kick'), `${feel} in ${per}`).toBe(true);
        expect(first.some((h) => h.voice === 'rim'), `${feel} in ${per}`).toBe(true);
        expect(first.some((h) => h.voice === 'bass' || h.voice === 'snare'), `${feel} in ${per}`).toBe(false);
        b.stop();
      }
    }
  });

  it('keeps on for as long as it is wanted, and never misses a bar', () => {
    const b = new JamBand(roundOf(['A', 'D', 'E'], 4, 140), { feel: 'rocknroll' });
    b.start({ at: 100.5 });
    run(120);
    const spb = 60 / 140;
    for (let bar = 0; bar < 60; bar++) {
      const from = 100.5 + bar * 4 * spb;
      expect(hits.some((h) => h.voice === 'bass' && h.when >= from - 0.01 && h.when < from + 4 * spb - 0.01), `bar ${bar}`).toBe(true);
    }
    expect(b.running).toBe(true);
    b.stop();
    const n = hits.length;
    run(2);
    expect(hits.length).toBe(n);
  });

  it('takes a new style, a new speed and another chord from the next bar', () => {
    const b = new JamBand(round, { feel: 'folk' });
    b.start({ at: 101 });
    run(3);
    hits = [];
    b.ask({ bpm: 60, feel: 'reggae', round: withBar(round, 2, 'Am') });
    run(10);
    expect(b.tempo).toBe(60);
    expect(b.feel).toBe('reggae');
    // Bar two of the round, now an A minor and twice as long.
    const now = b.where(105 + 1.5)!;
    expect(now.chord).toBe('Am');
    expect(hits.some((h) => h.voice === 'rim')).toBe(true);
    b.stop();
  });

  it('plays a slow dance in six eight', () => {
    const dance = roundOfSong(JAMS.find((j) => j.id === 'slow-dance')!)!;
    expect(dance.per).toBe(6);
    const b = new JamBand({ ...dance, bpm: 90 }, { feel: 'sixeight' });
    // Three quarter notes to a bar, two seconds.
    b.start();
    run(2.2 + 8 * 2 + 1);
    expect(hits.filter((h) => h.voice === 'stick')).toHaveLength(2);
    const first = hits.find((h) => h.voice === 'kick')!.when;
    for (let bar = 0; bar < 8; bar++) expect(hits.some((h) => h.voice === 'bass' && Math.abs(h.when - first - bar * 2) < 0.02), `bar ${bar}`).toBe(true);
    expect(b.where(first + 2 + 1)).toMatchObject({ bar: 1, place: 1, chord: 'Am', next: { chord: 'Fmaj7' } });
    expect(Math.floor(b.where(first + 2 + 1.05)!.beat)).toBe(3);
    b.stop();
  });

  it('lands together on the first chord when told to finish', () => {
    const done = vi.fn();
    const b = new JamBand(round, { feel: 'rock', onDone: done });
    b.start({ at: 100.5 });
    run(1.5);
    b.finish();
    run(8);
    const last = hits[hits.length - 1];
    // Four bars of two seconds, and then the landing.
    expect(last.when).toBeCloseTo(108.5, 2);
    expect(hits.filter((h) => Math.abs(h.when - 108.5) < 0.01).map((h) => h.voice).sort()).toEqual(['bass', 'crash', 'kick']);
    expect(hits.find((h) => Math.abs(h.when - 108.5) < 0.01 && h.voice === 'bass')!.midi! % 12).toBe(7);
    run(4);
    expect(done).toHaveBeenCalledTimes(1);
    expect(b.running).toBe(false);
  });

  it('plays a lead guitar where it is asked to', () => {
    const pluck = vi.spyOn(guitar, 'pluck').mockImplementation((_m, when) => (when ?? 0) + 1);
    const notes = safeNotes(keyOf(['G', 'D', 'Em', 'C']));
    const heard: number[] = [];
    const b = new JamBand(round, { feel: 'folk', lead: (bar) => (bar % 4 === 0 ? [{ beat: 0, beats: 1, ...notes[2] }, { beat: 1.5, beats: 1, ...notes[1] }] : []), onLead: (n) => heard.push(n.midi) });
    b.start({ at: 100.5 });
    run(9);
    expect(pluck.mock.calls.map((c) => c[0])).toEqual([notes[2].midi, notes[1].midi, notes[2].midi]);
    expect(heard.slice(0, 2)).toEqual([notes[2].midi, notes[1].midi]);
    b.stop();
  });
});
