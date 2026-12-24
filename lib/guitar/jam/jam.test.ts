import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { band, type BandVoice } from '../audio/band';
import { guitar } from '../audio/engine';
import { chordPitchClasses, hasShape } from '../music/chords';
import { JamBand } from './band';
import { HOMES, READY, barsIn, chartOfRound, chordsIn, earOf, familyOf, feelOf, isBlues, keyOf, namesOf, newIn, roundOf, saidOnce, sayKey, withBar } from './chords';
import { CHORDS, chordSpans, findRound, priorFor, type Struck } from './round';
import { fiveNotes, phrase, restOn, safeNotes, turnOf } from './solo';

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
  });

  it('knows where a round lives', () => {
    expect(sayKey(keyOf(['G', 'D', 'Em', 'C']))).toBe('G');
    expect(sayKey(keyOf(['Em', 'C', 'G', 'D']))).toBe('E minor');
    expect(sayKey(keyOf(['G', 'G', 'C', 'C']))).toBe('G');
    expect(sayKey(keyOf(['Am', 'G', 'F', 'E']))).toBe('A minor');
  });

  it('offers the chords that go together, all of them ones that can be held', () => {
    expect(familyOf('G')).toEqual(['G', 'D', 'C', 'Em', 'Am', 'Bm']);
    expect(familyOf('Am')).toEqual(['Am', 'F', 'C', 'G', 'Dm', 'E']);
    for (const home of HOMES) for (const c of familyOf(home)) expect(hasShape(c), c).toBe(true);
    expect(newIn(['G', 'Bm', 'C'], ['G', 'C7'])).toEqual(['Bm']);
  });

  it('has ready made rounds that can be played', () => {
    for (const r of READY) {
      const round = roundOf(r.bars, r.per, r.bpm);
      expect(round.chords.length).toBe(r.bars.length * r.per);
      for (const c of r.bars) expect(hasShape(c), c).toBe(true);
    }
    expect(new Set(READY.map((r) => r.id)).size).toBe(READY.length);
    expect(isBlues(roundOf(READY.find((r) => r.id === 'blues-a')!.bars, 4, 92))).toBe(true);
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
