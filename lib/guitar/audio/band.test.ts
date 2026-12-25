import { describe, expect, it } from 'vitest';
import { FFT } from '../dsp/fft';
import { parseChord } from '../music/chords';
import { parseScore, type Score } from '../music/score';
import { measureBeats, pitchClass, type TimeSig } from '../music/theory';
import { FEEL_LABEL, arrange, band, bandEvents, bassSound, drumSound, feelsFor, swung, tuneEvents, tuneSound, type Arrangement, type BandHit, type BandVoice, type Feel } from './band';
import { Biquad } from './synth';

const FEELS = Object.keys(FEEL_LABEL) as Feel[];
const TIMES: TimeSig[] = [
  [4, 4],
  [3, 4],
  [2, 4],
  [6, 8],
];
const DRUMS: Array<Exclude<BandVoice, 'bass' | 'tune'>> = ['kick', 'snare', 'rim', 'hat', 'openhat', 'ride', 'crash', 'tom', 'shaker', 'stick'];

/** A strummed chart in any of the app's time signatures. */
function chart(text: string, time: TimeSig = [4, 4]): Score {
  return parseScore({ chart: text, strum: 'D.D.D.D.'.slice(0, Math.round(measureBeats(time) * 2)), time, tempo: 100 });
}

/** One bar that holds two chords, as a chart writes it in each time signature. */
function twoChords(a: string, b: string, time: TimeSig): string {
  return time[0] === 3 ? `${a} . ${b}` : `${a} ${b}`;
}

const FOUR_BARS = chart('G | C | D | G');
/** Sixteen bars, long enough for a fill on the eighth bar and for parts. */
const SIXTEEN = chart('G | G | C | G | D | D | G | G | C | C | G | Em | Am | D | G | G');

/** A snare this quiet is a ghost note, which a seed may add or leave out. Every other hit is louder. */
const isGhost = (h: BandHit) => h.voice === 'snare' && h.velocity < 0.3;

function of(arr: Arrangement, voice: BandVoice): BandHit[] {
  return arr.hits.filter((h) => h.voice === voice && !isGhost(h));
}

/** Where the hits of one drum fall inside a bar, in beats from the bar line. */
function inBar(arr: Arrangement, voice: BandVoice, start: number, length: number): number[] {
  return of(arr, voice)
    .filter((h) => h.beat >= start - 1e-6 && h.beat < start + length - 1e-6)
    .map((h) => Math.round((h.beat - start) * 1000) / 1000);
}

/** The bass note struck on a beat, or undefined. */
function bassAt(arr: Arrangement, beat: number): BandHit | undefined {
  return arr.hits.find((h) => h.voice === 'bass' && Math.abs(h.beat - beat) < 1e-6);
}

/** The note the bass owes a chord: its root, or the bass of a slash chord. */
function rootOf(symbol: string): number {
  const c = parseChord(symbol);
  return c.bass ?? c.root;
}

describe('feels', () => {
  it('names every feel', () => {
    expect(FEELS).toHaveLength(11);
    expect(FEEL_LABEL.sixeight).toBe('Six eight');
    expect(FEEL_LABEL.rocknroll).toBe('Rock and roll');
    expect(FEEL_LABEL.motown).toBe('Sixties pop');
    for (const f of FEELS) expect(FEEL_LABEL[f].length).toBeGreaterThan(0);
  });

  it('offers at least one feel for every time signature, the best first', () => {
    for (const time of TIMES) expect(feelsFor(time).length).toBeGreaterThan(0);
    expect(feelsFor([4, 4])[0]).toBe('rock');
    expect(feelsFor([4, 4])).toHaveLength(9);
    expect(feelsFor([3, 4])).toEqual(['waltz']);
    expect(feelsFor([6, 8])).toEqual(['sixeight']);
    expect(feelsFor([2, 4])).toContain('folk');
    // Signatures the course does not use still get something to play.
    for (const time of [[5, 4], [12, 8], [2, 2], [6, 4], [9, 8], [3, 8]] as TimeSig[]) expect(feelsFor(time).length).toBeGreaterThan(0);
  });

  it('gives back a list of its own, so a caller can change it', () => {
    feelsFor([4, 4]).pop();
    expect(feelsFor([4, 4])).toHaveLength(9);
  });

  it('falls back to a feel that fits when the one asked for does not', () => {
    expect(arrange(chart('G | C | D | G', [3, 4]), { feel: 'rock' }).feel).toBe('waltz');
    expect(arrange(chart('Am | C', [6, 8]), { feel: 'shuffle' }).feel).toBe('sixeight');
    expect(arrange(FOUR_BARS, { feel: 'waltz' }).feel).toBe('rock');
    expect(arrange(FOUR_BARS, { feel: 'reggae' }).feel).toBe('reggae');
  });
});

describe('swing', () => {
  it('leaves straight time alone', () => {
    for (const b of [-2.5, 0, 0.25, 0.5, 3.75]) expect(swung(b, 0)).toBe(b);
  });

  it('puts the off beat two thirds of the way through the beat', () => {
    expect(swung(0.5, 1 / 6)).toBeCloseTo(2 / 3, 9);
    expect(swung(7.5, 1 / 6)).toBeCloseTo(7 + 2 / 3, 9);
    expect(swung(-0.5, 1 / 6)).toBeCloseTo(-1 / 3, 9);
    expect(swung(0.25, 1 / 6)).toBeCloseTo(1 / 3, 9);
  });

  it('keeps the beats where they are and everything in order', () => {
    for (const b of [-4, -1, 0, 1, 2, 17]) expect(swung(b, 0.17)).toBeCloseTo(b, 9);
    let last = -Infinity;
    for (let b = -4; b <= 4; b += 0.05) {
      const at = swung(b, 0.17);
      expect(at).toBeGreaterThan(last);
      last = at;
    }
  });

  it('moves the off beats of a shuffle and nothing else', () => {
    const arr = arrange(SIXTEEN, { feel: 'shuffle' });
    expect(arr.swing).toBeCloseTo(1 / 6, 9);
    const hats = of(arr, 'hat');
    expect(hats.length).toBeGreaterThan(100);
    for (const h of hats) {
      const part = h.beat - Math.floor(h.beat + 1e-9);
      expect(part < 1e-6 || Math.abs(part - 2 / 3) < 1e-6).toBe(true);
    }
    expect(hats.some((h) => Math.abs(h.beat - Math.floor(h.beat) - 2 / 3) < 1e-6)).toBe(true);
    // The backbeat does not move.
    expect(inBar(arr, 'snare', 4, 4)).toEqual([1, 3]);
    // Every position is where `swung` puts a sixteenth note, so a caller moving the guitar's strums the same way stays with the band.
    for (const h of arr.hits) {
      let near = Infinity;
      for (let s = Math.floor(h.beat) * 4; s <= Math.floor(h.beat) * 4 + 4; s++) near = Math.min(near, Math.abs(swung(s / 4, arr.swing) - h.beat));
      expect(near).toBeLessThan(1e-6);
    }
  });

  it('plays every other feel straight', () => {
    for (const feel of FEELS.filter((f) => f !== 'shuffle')) {
      const arr = arrange(FOUR_BARS, { feel });
      expect(arr.swing).toBe(0);
      for (const h of arr.hits) expect(Math.abs(h.beat * 4 - Math.round(h.beat * 4))).toBeLessThan(1e-6);
    }
  });
});

describe('drums', () => {
  it('plays rock with the kick on one and three and the snare on two and four', () => {
    const arr = arrange(FOUR_BARS, { feel: 'rock' });
    for (const start of [0, 4, 8]) {
      expect(inBar(arr, 'snare', start, 4)).toEqual([1, 3]);
      // One, a push on the and of two, and three.
      expect(inBar(arr, 'kick', start, 4)).toEqual([0, 1.5, 2]);
    }
    // Straight eighths on the hat. In the first bar the crash takes the place of the first one.
    expect(inBar(arr, 'hat', 4, 4)).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]);
    expect(inBar(arr, 'hat', 0, 4)).toEqual([0.5, 1, 1.5, 2, 2.5, 3, 3.5]);
    expect(inBar(arr, 'crash', 0, 4)).toEqual([0]);
    // The backbeat is the loudest thing the snare does.
    for (const h of of(arr, 'snare')) expect(h.velocity).toBeGreaterThan(0.8);
  });

  it('keeps a waltz inside three beats', () => {
    const score = chart('G | C | D | G', [3, 4]);
    const arr = arrange(score, { feel: 'waltz' });
    expect(arr.endBeat).toBe(12);
    for (const start of [0, 3, 6, 9]) {
      expect(inBar(arr, 'kick', start, 3)).toEqual([0]);
      expect(inBar(arr, 'snare', start, 3)).toEqual([1, 2]);
    }
    // Nothing falls on a fourth beat, because there is none: every hit sits on one of the three.
    for (const h of arr.hits.filter((x) => x.voice !== 'bass')) expect([0, 1, 2]).toContain(Math.round((h.beat % 3) * 1000) / 1000);
    expect(arr.hits.every((h) => h.beat < 12)).toBe(true);
  });

  it('feels six eight as two', () => {
    const arr = arrange(chart('Am | C | D | Am', [6, 8]), { feel: 'sixeight' });
    for (const start of [3, 6]) {
      expect(inBar(arr, 'kick', start, 3)).toEqual([0]);
      expect(inBar(arr, 'snare', start, 3)).toEqual([1.5]);
      expect(inBar(arr, 'hat', start, 3)).toEqual([0, 0.5, 1, 1.5, 2, 2.5]);
      // The bass takes the root on the first pulse and the fifth on the second.
      const chord = start === 3 ? 'C' : 'D';
      expect(pitchClass(bassAt(arr, start)!.midi!)).toBe(rootOf(chord));
      expect(pitchClass(bassAt(arr, start + 1.5)!.midi!)).toBe((rootOf(chord) + 7) % 12);
    }
    // The hat leans on the two pulses.
    const hats = of(arr, 'hat').filter((h) => h.beat >= 3 && h.beat < 6);
    expect(hats[0].velocity).toBeGreaterThan(hats[1].velocity);
    expect(hats[3].velocity).toBeGreaterThan(hats[4].velocity);
  });

  it('drops the one in reggae', () => {
    const arr = arrange(FOUR_BARS, { feel: 'reggae' });
    for (const start of [4, 8]) {
      expect(inBar(arr, 'kick', start, 4)).toEqual([2]);
      expect(inBar(arr, 'rim', start, 4)).toEqual([2]);
    }
  });

  it('plays the train beat in country, leaning on two and four', () => {
    const arr = arrange(FOUR_BARS, { feel: 'country' });
    const bar = of(arr, 'snare').filter((h) => h.beat >= 4 && h.beat < 8);
    expect(bar.map((h) => h.beat - 4)).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]);
    bar.forEach((h, i) => {
      if (i === 2 || i === 6) expect(h.velocity).toBeGreaterThan(0.8);
      else expect(h.velocity).toBeLessThan(0.6);
    });
  });

  it('carries a pattern across two bars of two four', () => {
    const arr = arrange(chart('G | G | C | G', [2, 4]), { feel: 'rock' });
    expect(arr.feel).toBe('rock');
    // Each bar is half of the four beat pattern: kick on one, snare on two.
    for (const start of [0, 2, 4]) {
      expect(inBar(arr, 'kick', start, 2)[0]).toBe(0);
      expect(inBar(arr, 'snare', start, 2)).toEqual([1]);
    }
    // The push into the second half only comes in the first of each pair.
    expect(inBar(arr, 'kick', 0, 2)).toEqual([0, 1.5]);
    expect(inBar(arr, 'kick', 2, 2)).toEqual([0]);
  });
});

describe('bass', () => {
  it('plays the root of each chord on the first beat of the bar', () => {
    const arr = arrange(FOUR_BARS, { feel: 'rock' });
    expect([0, 4, 8, 12].map((b) => pitchClass(bassAt(arr, b)!.midi!))).toEqual([7, 0, 2, 7]);
  });

  it('plays the bass note of a slash chord', () => {
    const arr = arrange(chart('C | G/B | Am | G'), { feel: 'ballad' });
    expect([0, 4, 8, 12].map((b) => pitchClass(bassAt(arr, b)!.midi!))).toEqual([0, 11, 9, 7]);
    // And stays on it: the fifth above B would be a wrong note under a G chord.
    for (const h of arr.hits) if (h.voice === 'bass' && h.beat >= 4 && h.beat < 8) expect(pitchClass(h.midi!)).toBe(11);
  });

  it('opens every bar on the root in every feel', () => {
    const song = 'G | C | G/B | Am | D | D7 | Em | G';
    for (const feel of FEELS) {
      for (const time of TIMES) {
        if (!feelsFor(time).includes(feel)) continue;
        const score = chart(song, time);
        const arr = arrange(score, { feel });
        score.measureStarts.forEach((start, i) => {
          const bar = arr.hits.filter((h) => h.voice === 'bass' && h.beat >= start - 1e-6 && h.beat < start + score.measureLengths[i] - 1e-6);
          expect(bar.length, `${feel} ${time} bar ${i + 1}`).toBeGreaterThan(0);
          // The first note of the bar is the root. Reggae rests on beat one, so its first note comes later.
          expect(pitchClass(bar[0].midi!), `${feel} ${time} bar ${i + 1}`).toBe(rootOf(score.chords[i].symbol));
          if (feel === 'reggae') expect(bar[0].beat).toBeGreaterThan(start + 0.5);
          else expect(bar[0].beat).toBeCloseTo(start, 9);
        });
      }
    }
  });

  it('sounds the root whenever the chord changes inside a bar', () => {
    const score = chart('G C | D . . G | Em');
    for (const feel of feelsFor([4, 4])) {
      const arr = arrange(score, { feel });
      for (const mark of score.chords) {
        // Reggae leaves beat one of the bar empty, whatever the chord does.
        if (feel === 'reggae' && mark.start % 4 === 0) continue;
        const hit = bassAt(arr, swung(mark.start, arr.swing));
        expect(hit, `${feel} at ${mark.start}`).toBeDefined();
        expect(pitchClass(hit!.midi!), `${feel} at ${mark.start}`).toBe(rootOf(mark.symbol));
      }
    }
  });

  it('answers a waltz bar with the fifth when the chord stays', () => {
    const arr = arrange(chart('G | G | G | C | C | D', [3, 4]), { feel: 'waltz' });
    expect([0, 3, 6, 9, 12, 15].map((b) => pitchClass(bassAt(arr, b)!.midi!))).toEqual([7, 2, 7, 0, 7, 2]);
  });

  it('walks in a shuffle, on notes that fit the chord', () => {
    const arr = arrange(chart('A | A | Am | Am'), { feel: 'shuffle' });
    const steps = (start: number) => [0, 1, 2, 3].map((b) => (pitchClass(bassAt(arr, start + b)!.midi!) - 9 + 12) % 12);
    // Root, third, fifth and sixth going up, and the same notes coming back down in the bar that answers it.
    expect(steps(0)).toEqual([0, 4, 7, 9]);
    expect(steps(4)).toEqual([0, 9, 7, 4]);
    // A minor chord takes its own third, and its seventh in place of the sixth.
    expect(steps(8)).toEqual([0, 3, 7, 10]);
    expect(steps(12)).toEqual([0, 10, 7, 3]);
  });

  it('steps into a new chord from a note next to its root', () => {
    for (const feel of ['shuffle', 'rocknroll', 'country', 'rock'] as Feel[]) {
      const score = chart('G | C | F | Am | D | G | Em | C');
      const arr = arrange(score, { feel });
      const bass = arr.hits.filter((h) => h.voice === 'bass');
      let stepped = 0;
      for (let i = 1; i < bass.length; i++) {
        const onOne = Math.abs(bass[i].beat % 4) < 1e-6;
        if (!onOne) continue;
        const move = Math.abs(bass[i].midi! - bass[i - 1].midi!);
        if (move >= 1 && move <= 2) stepped++;
      }
      // Seven changes of chord, and most are reached by a step.
      expect(stepped, feel).toBeGreaterThanOrEqual(4);
    }
  });

  it('comes in early on the next root in the latin feel', () => {
    const arr = arrange(FOUR_BARS, { feel: 'latin' });
    expect(pitchClass(bassAt(arr, 3.5)!.midi!)).toBe(0);
    expect(pitchClass(bassAt(arr, 7.5)!.midi!)).toBe(2);
    expect(pitchClass(bassAt(arr, 11.5)!.midi!)).toBe(7);
    // With no ending, nothing is known to follow the last bar.
    expect(bassAt(arr, 15.5)).toBeUndefined();
  });

  it('plays one note at a time and never holds one over the bar line', () => {
    for (const feel of FEELS) {
      for (const time of TIMES) {
        const score = chart(`G | C | ${twoChords('D', 'G', time)} | Em`, time);
        const arr = arrange(score, { feel });
        const bass = arr.hits.filter((h) => h.voice === 'bass');
        const full = measureBeats(time);
        bass.forEach((h, i) => {
          expect(h.beats!).toBeGreaterThan(0);
          if (i + 1 < bass.length) expect(h.beat + h.beats!).toBeLessThanOrEqual(bass[i + 1].beat + 1e-6);
          expect(h.beat + h.beats!).toBeLessThanOrEqual((Math.floor(h.beat / full + 1e-9) + 1) * full + 1e-6);
        });
      }
    }
  });

  it('stays out when the score has no chords', () => {
    const tune = parseScore({ line: 'E4q E4q E4q E4q | G4q G4q G4q G4q', time: [4, 4] });
    const arr = arrange(tune, { feel: 'rock', ending: true });
    expect(of(arr, 'bass')).toHaveLength(0);
    expect(of(arr, 'kick').length).toBeGreaterThan(0);
    // There is no chord for the guitar to land on, but the drums still end the song.
    expect(arr.final).toBeNull();
    expect(arr.endBeat).toBe(10);
  });
});

describe('the count in', () => {
  it('counts one full bar on the sticks', () => {
    const arr = arrange(FOUR_BARS, { feel: 'rock', countIn: true });
    expect(arr.startBeat).toBe(-4);
    expect(of(arr, 'stick').map((h) => h.beat)).toEqual([-4, -3, -2, -1]);
    // Nothing else plays before the music.
    expect(arr.hits.filter((h) => h.beat < 0).every((h) => h.voice === 'stick')).toBe(true);
    // The first count is the firmest.
    expect(arr.hits[0].velocity).toBeGreaterThan(arr.hits[1].velocity);
  });

  it('counts the beats that are counted in each time signature', () => {
    expect(of(arrange(chart('G | C', [3, 4]), { feel: 'waltz', countIn: true }), 'stick').map((h) => h.beat)).toEqual([-3, -2, -1]);
    expect(of(arrange(chart('G | C', [2, 4]), { feel: 'folk', countIn: true }), 'stick').map((h) => h.beat)).toEqual([-2, -1]);
    const six = arrange(chart('Am | C', [6, 8]), { feel: 'sixeight', countIn: true });
    expect(of(six, 'stick').map((h) => h.beat)).toEqual([-3, -1.5]);
    expect(six.startBeat).toBe(-3);
  });

  it('starts at beat 0 without one', () => {
    const arr = arrange(FOUR_BARS, { feel: 'rock' });
    expect(arr.startBeat).toBe(0);
    expect(of(arr, 'stick')).toHaveLength(0);
    expect(arr.hits[0].beat).toBe(0);
  });

  it('counts a full bar and then up to a pickup, and stays out until the first full bar', () => {
    const score = parseScore({ line: 'D4q | [G]q [G]q [G]q [G]q | [C]q [C]q [C]q [C]q | [G]q [G]q [G]q [G]q', pickup: 1, time: [4, 4] });
    expect(score.pickup).toBe(1);
    const arr = arrange(score, { feel: 'rock', countIn: true });
    // One full bar, then the three beats before the pickup note, which is the fourth beat of its bar.
    expect(arr.startBeat).toBe(-7);
    expect(of(arr, 'stick').map((h) => h.beat)).toEqual([-7, -6, -5, -4, -3, -2, -1]);
    // The bar line inside the count is marked.
    const sticks = of(arr, 'stick');
    expect(sticks[4].velocity).toBeGreaterThan(sticks[3].velocity);
    // The pickup beat belongs to the tune. The band comes in on beat 1, the first full bar.
    const band = arr.hits.filter((h) => h.voice !== 'stick');
    expect(band[0].beat).toBe(1);
    expect(inBar(arr, 'crash', 1, 4)).toEqual([0]);
    expect(inBar(arr, 'kick', 1, 4)).toEqual([0, 1.5, 2]);
    expect(inBar(arr, 'snare', 5, 4)).toEqual([1, 3]);
    expect(pitchClass(bassAt(arr, 1)!.midi!)).toBe(7);
    expect(pitchClass(bassAt(arr, 5)!.midi!)).toBe(0);
  });

  it('stays out of a pickup with no count in as well', () => {
    const score = parseScore({ line: 'D4e E4e | [G]q [G]q [G]q [G]q | [C]q [C]q [C]q [C]q', pickup: 1, time: [4, 4] });
    const arr = arrange(score, { feel: 'folk' });
    expect(arr.startBeat).toBe(0);
    expect(arr.hits[0].beat).toBe(1);
  });

  it('counts to a pickup of half a beat, and swings from the bar lines', () => {
    const score = parseScore({ line: 'D4e | [G]q [G]q [G]q [G]q | [C]q [C]q [C]q [C]q', pickup: 0.5, time: [4, 4] });
    const arr = arrange(score, { feel: 'shuffle', countIn: true });
    expect(arr.startBeat).toBe(-7.5);
    expect(of(arr, 'stick').map((h) => h.beat)).toEqual([-7.5, -6.5, -5.5, -4.5, -3.5, -2.5, -1.5, -0.5]);
    // The first full bar starts at 0.5, so its backbeat is at 1.5 and 3.5, and its off beats are late.
    expect(inBar(arr, 'snare', 0.5, 4)).toEqual([1, 3]);
    expect(inBar(arr, 'hat', 4.5, 4)).toEqual([0, 0.667, 1, 1.667, 2, 2.667, 3, 3.667]);
  });

  it('lands a shuffle with a pickup of half a beat on the bar line it names, with the sticks on the beat', () => {
    for (const pickup of [0.5, 1.5]) {
      const head = pickup === 0.5 ? 'D4e' : 'D4q E4e';
      const score = parseScore({ line: `${head} | [G]q [G]q [G]q [G]q | [C]q [C]q [C]q [C]q`, pickup, time: [4, 4] });
      const arr = arrange(score, { feel: 'shuffle', countIn: true, ending: true });
      expect(arr.final).toEqual({ beat: score.totalBeats, chord: 'C' });
      const landing = arr.hits.filter((h) => h.beat >= score.totalBeats - 1e-6);
      expect(landing.map((h) => h.voice).sort()).toEqual(['bass', 'crash', 'kick']);
      for (const h of landing) expect(h.beat).toBeCloseTo(arr.final!.beat, 9);
      const sticks = of(arr, 'stick').map((h) => h.beat);
      expect(sticks[0]).toBe(arr.startBeat);
      for (const b of sticks) expect(b - pickup - Math.round(b - pickup)).toBeCloseTo(0, 9);
    }
  });
});

describe('the ending', () => {
  it('lands everyone on the first beat of one more bar', () => {
    const arr = arrange(FOUR_BARS, { feel: 'rock', ending: true });
    expect(arr.final).toEqual({ beat: 16, chord: 'G' });
    expect(arr.endBeat).toBe(18);
    const last = arr.hits.filter((h) => h.beat >= 16).map((h) => h.voice);
    expect(last.sort()).toEqual(['bass', 'crash', 'kick']);
    const bass = bassAt(arr, 16)!;
    expect(pitchClass(bass.midi!)).toBe(7);
    // The last note is held.
    expect(bass.beats!).toBeGreaterThanOrEqual(2);
    expect(arr.hits.find((h) => h.beat === 16 && h.voice === 'kick')!.velocity).toBeGreaterThan(0.9);
  });

  it('lands on the chord the song ends on, with the bass of a slash chord', () => {
    const arr = arrange(chart('C | F | G | G/B'), { feel: 'ballad', ending: true });
    expect(arr.final).toEqual({ beat: 16, chord: 'G/B' });
    expect(pitchClass(bassAt(arr, 16)!.midi!)).toBe(11);
  });

  it('leads into the last hit with a fill', () => {
    const plain = arrange(FOUR_BARS, { feel: 'rock' });
    const ended = arrange(FOUR_BARS, { feel: 'rock', ending: true });
    expect(of(plain, 'tom')).toHaveLength(0);
    expect(inBar(ended, 'tom', 12, 4)).toEqual([3.5]);
    // A two bar exercise is too short for one.
    expect(of(arrange(chart('G | C'), { feel: 'rock', ending: true }), 'tom')).toHaveLength(0);
  });

  it('does not lead away from the last chord', () => {
    // The latin bass comes in early on the next root, and at the end the next root is the last chord's own.
    const arr = arrange(chart('C | F | G | C'), { feel: 'latin', ending: true });
    expect(pitchClass(bassAt(arr, 15.5)!.midi!)).toBe(0);
  });

  it('ends where the score ends when no ending is asked for', () => {
    for (const time of TIMES) {
      const score = chart('G | C | D | G', time);
      const arr = arrange(score, { feel: feelsFor(time)[0] });
      expect(arr.final).toBeNull();
      expect(arr.endBeat).toBe(score.totalBeats);
    }
  });
});

describe('parts', () => {
  const parts = [
    { name: 'Verse', from: 1, to: 8 },
    { name: 'Chorus', from: 9, to: 16 },
  ];

  it('opens each part with a crash and closes it with a fill', () => {
    const arr = arrange(SIXTEEN, { feel: 'rock', parts });
    expect(of(arr, 'crash').map((h) => h.beat)).toEqual([0, 32]);
    // The fill is the tom on the last off beat of bars 8 and 16, and nowhere else.
    expect(of(arr, 'tom').map((h) => h.beat)).toEqual([31.5, 63.5]);
    // The backbeat on four is kept inside the fill, so the bar can still be counted.
    expect(inBar(arr, 'kick', 28, 4)).toEqual([0, 2]);
    expect(arr.hits.some((h) => h.beat === 31 && (h.voice === 'snare' || h.voice === 'rim'))).toBe(true);
  });

  it('plays a verse down when there is a chorus to build to', () => {
    const arr = arrange(SIXTEEN, { feel: 'rock', parts });
    // The verse has the cross stick where the chorus has the snare.
    expect(inBar(arr, 'rim', 4, 4)).toEqual([1, 3]);
    expect(inBar(arr, 'snare', 4, 4)).toEqual([]);
    expect(inBar(arr, 'snare', 36, 4)).toEqual([1, 3]);
    expect(inBar(arr, 'rim', 36, 4)).toEqual([]);
    // The verse bass walks in quarters and the chorus bass drives in eighths.
    expect(arr.hits.filter((h) => h.voice === 'bass' && h.beat >= 4 && h.beat < 8)).toHaveLength(4);
    expect(arr.hits.filter((h) => h.voice === 'bass' && h.beat >= 36 && h.beat < 40)).toHaveLength(8);
    // The crash that opens a quiet part is quieter.
    const crashes = of(arr, 'crash');
    expect(crashes[0].velocity).toBeLessThan(crashes[1].velocity);
  });

  it('plays a song of verses only at full strength', () => {
    const arr = arrange(SIXTEEN, {
      feel: 'rock',
      parts: [
        { name: 'Verse 1', from: 1, to: 8 },
        { name: 'Verse 2', from: 9, to: 16 },
      ],
    });
    expect(inBar(arr, 'snare', 4, 4)).toEqual([1, 3]);
    expect(of(arr, 'rim')).toHaveLength(0);
  });

  it('always plays an intro down', () => {
    const arr = arrange(SIXTEEN, {
      feel: 'rock',
      parts: [
        { name: 'Intro', from: 1, to: 4 },
        { name: 'Verse', from: 5, to: 16 },
      ],
    });
    expect(inBar(arr, 'rim', 4, 4)).toEqual([1, 3]);
    expect(inBar(arr, 'snare', 20, 4)).toEqual([1, 3]);
    expect(of(arr, 'crash').map((h) => h.beat)).toEqual([0, 16]);
  });

  it('fills every eighth bar and crashes once when no parts are given', () => {
    const arr = arrange(SIXTEEN, { feel: 'rock' });
    expect(of(arr, 'crash').map((h) => h.beat)).toEqual([0]);
    expect(of(arr, 'tom').map((h) => h.beat)).toEqual([31.5, 63.5]);
  });

  it('marks the middle of a phrase with an open hat', () => {
    const arr = arrange(SIXTEEN, { feel: 'rock' });
    // The last off beat of bars 4 and 12. Bars 8 and 16 have the fill there.
    expect(of(arr, 'openhat').map((h) => h.beat)).toEqual([15.5, 47.5]);
    expect(inBar(arr, 'hat', 12, 4)).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3]);
  });

  it('puts the crash of a part that opens on a pickup on the first full bar', () => {
    const score = parseScore({ line: 'D4q | [G]q [G]q [G]q [G]q | [C]q [C]q [C]q [C]q | [G]q [G]q [G]q [G]q', pickup: 1, time: [4, 4] });
    const arr = arrange(score, { feel: 'rock', parts: [{ name: 'Tune', from: 1, to: 4 }] });
    expect(of(arr, 'crash').map((h) => h.beat)).toEqual([1]);
  });

  it('puts up with parts that make no sense', () => {
    const odd = [
      { name: 'Back to front', from: 9, to: 2 },
      { name: 'Off the end', from: 12, to: 99 },
      { name: 'Before the start', from: -3, to: 2 },
      { name: 'Over another', from: 1, to: 6 },
      { name: 'Not a number', from: NaN, to: 4 },
    ];
    const arr = arrange(SIXTEEN, { feel: 'rock', parts: odd });
    expect(arr.hits.length).toBeGreaterThan(100);
    // Bars 1 and 2, then what is left of the part laid over them, then the one that runs off the end.
    expect(of(arr, 'crash').map((h) => h.beat)).toEqual([0, 8, 44]);
  });
});

describe('a little life', () => {
  const key = (h: BandHit) => `${h.beat.toFixed(6)} ${h.voice} ${h.midi ?? ''} ${h.beats === undefined ? '' : h.beats.toFixed(6)}`;

  it('gives the same arrangement for the same seed', () => {
    for (const feel of FEELS) {
      expect(arrange(SIXTEEN, { feel, seed: 7, countIn: true, ending: true })).toEqual(arrange(SIXTEEN, { feel, seed: 7, countIn: true, ending: true }));
    }
    // With no seed given there is still nothing left to chance.
    expect(arrange(SIXTEEN, { feel: 'rock' })).toEqual(arrange(SIXTEEN, { feel: 'rock' }));
  });

  it('changes only velocities and ghost notes with the seed', () => {
    for (const feel of FEELS) {
      const a = arrange(SIXTEEN, { feel, seed: 1, countIn: true, ending: true });
      const b = arrange(SIXTEEN, { feel, seed: 2, countIn: true, ending: true });
      expect(a.hits.filter((h) => !isGhost(h)).map(key), feel).toEqual(b.hits.filter((h) => !isGhost(h)).map(key));
      expect(a.hits.map((h) => h.velocity), feel).not.toEqual(b.hits.map((h) => h.velocity));
      expect({ ...a, hits: [] }).toEqual({ ...b, hits: [] });
    }
  });

  it('moves each velocity by a few percent and no more', () => {
    const a = arrange(SIXTEEN, { feel: 'ballad', seed: 1 });
    const b = arrange(SIXTEEN, { feel: 'ballad', seed: 99 });
    expect(a.hits).toHaveLength(b.hits.length);
    a.hits.forEach((h, i) => {
      expect(Math.abs(h.velocity / b.hits[i].velocity - 1)).toBeLessThan(0.09);
    });
  });

  it('adds a few ghost notes to the feels that have them, and keeps them quiet', () => {
    const ghosts = (feel: Feel, seed: number) => arrange(SIXTEEN, { feel, seed }).hits.filter(isGhost);
    for (const feel of ['rock', 'shuffle', 'rocknroll'] as Feel[]) {
      const one = ghosts(feel, 1);
      expect(one.length, feel).toBeGreaterThan(0);
      // A few: fewer than one bar in two has one on average.
      expect(one.length, feel).toBeLessThan(16);
      for (const g of one) expect(g.velocity).toBeLessThan(0.25);
      expect(one.map((g) => g.beat)).not.toEqual(ghosts(feel, 2).map((g) => g.beat));
    }
    // The quiet feels have none.
    for (const feel of ['ballad', 'folk', 'country', 'motown'] as Feel[]) expect(ghosts(feel, 1)).toHaveLength(0);
    // Every hit that is not a ghost is far enough above one that the two cannot be confused.
    for (const feel of FEELS) for (const h of arrange(SIXTEEN, { feel, seed: 5 }).hits) if (!isGhost(h)) expect(h.velocity).toBeGreaterThan(0.35);
  });
});

describe('every feel in every time signature', () => {
  it('makes a sane arrangement', () => {
    for (const feel of FEELS) {
      for (const time of TIMES) {
        const where = `${feel} in ${time[0]}/${time[1]}`;
        const score = chart(`G | C | G/B | Am | ${twoChords('D', 'G', time)} | D7 | Em | G`, time);
        const full = measureBeats(time);
        const arr = arrange(score, { feel, countIn: true, ending: true, seed: 11 });
        expect(feelsFor(time), where).toContain(arr.feel);
        if (feelsFor(time).includes(feel)) expect(arr.feel, where).toBe(feel);
        expect(arr.startBeat, where).toBe(-full);
        expect(arr.endBeat, where).toBe(score.totalBeats + 2);
        expect(arr.final, where).toEqual({ beat: score.totalBeats, chord: 'G' });
        let last = -Infinity;
        for (const h of arr.hits) {
          expect(h.velocity, where).toBeGreaterThan(0);
          expect(h.velocity, where).toBeLessThanOrEqual(1);
          expect(h.beat, where).toBeGreaterThanOrEqual(arr.startBeat);
          expect(h.beat, where).toBeLessThan(arr.endBeat);
          expect(h.beat, where).toBeGreaterThanOrEqual(last);
          last = h.beat;
          if (h.voice === 'bass') {
            expect(Number.isInteger(h.midi), where).toBe(true);
            expect(h.midi!, where).toBeGreaterThanOrEqual(28);
            expect(h.midi!, where).toBeLessThanOrEqual(48);
            expect(h.beats!, where).toBeGreaterThan(0);
          } else {
            expect(h.midi, where).toBeUndefined();
            expect(h.beats, where).toBeUndefined();
          }
        }
        // Every bar has drums and bass in it, and nothing is struck twice at once.
        for (let i = 0; i < score.measureCount; i++) {
          const bar = arr.hits.filter((h) => h.beat >= i * full - 1e-6 && h.beat < (i + 1) * full - 1e-6);
          expect(bar.some((h) => h.voice !== 'bass'), `${where} bar ${i + 1}`).toBe(true);
          expect(bar.some((h) => h.voice === 'bass'), `${where} bar ${i + 1}`).toBe(true);
          expect(bar.length, `${where} bar ${i + 1}`).toBeLessThanOrEqual(32);
        }
        const seen = new Set<string>();
        for (const h of arr.hits) {
          const k = `${h.beat.toFixed(4)} ${h.voice}`;
          expect(seen.has(k), `${where} ${k}`).toBe(false);
          seen.add(k);
        }
      }
    }
  });

  it('does not throw on scores at the edges', () => {
    const one = chart('G');
    const tune = parseScore({ line: 'E4q E4q | [G]q [G]q [G]q [G]q | [C]h', pickup: 2, time: [4, 4] });
    const odd = parseScore({ chart: 'G | C', strum: 'D.D.D.D.D.', time: [5, 4] });
    const twelve = parseScore({ chart: 'G | C', strum: 'D..D..D..D..', time: [12, 8] });
    for (const feel of FEELS) {
      for (const score of [one, tune, odd, twelve]) {
        const arr = arrange(score, { feel, countIn: true, ending: true, parts: [{ name: 'All', from: 1, to: 99 }] });
        expect(arr.hits.length).toBeGreaterThan(0);
        for (const h of arr.hits) {
          expect(Number.isFinite(h.beat)).toBe(true);
          expect(h.beat).toBeGreaterThanOrEqual(arr.startBeat);
          expect(h.beat).toBeLessThan(arr.endBeat);
          if (h.voice === 'bass') expect(h.midi! >= 28 && h.midi! <= 48).toBe(true);
        }
      }
    }
    // A bar of twelve eighths is two bars of six: kick, snare, kick, snare.
    const arr = arrange(twelve, { feel: 'sixeight' });
    expect(inBar(arr, 'kick', 0, 6)).toEqual([0, 3]);
    expect(inBar(arr, 'snare', 0, 6)).toEqual([1.5, 4.5]);
  });

  it('keeps the bass in range for every chord the course has a shape for', () => {
    const chords = ['Em', 'E', 'E7', 'Am', 'A', 'A7', 'D', 'D7', 'Dm', 'G', 'G7', 'C', 'C7', 'Fmaj7', 'F', 'B7', 'Bm', 'Asus2', 'Asus4', 'Dsus2', 'Dsus4', 'Em7', 'Cadd9', 'G/B', 'E5', 'A5', 'D5'];
    for (const feel of feelsFor([4, 4])) {
      for (let i = 0; i < chords.length; i++) {
        const score = chart(`${chords[i]} | ${chords[i]} | ${chords[(i + 5) % chords.length]} | ${chords[(i + 11) % chords.length]}`);
        for (const h of arrange(score, { feel, ending: true }).hits) {
          if (h.voice !== 'bass') continue;
          expect(h.midi!, `${feel} ${chords[i]}`).toBeGreaterThanOrEqual(28);
          expect(h.midi!, `${feel} ${chords[i]}`).toBeLessThanOrEqual(48);
        }
      }
    }
  });
});

describe('events for the transport', () => {
  it('makes one event for each hit, in order', () => {
    const arr = arrange(SIXTEEN, { feel: 'motown', countIn: true, ending: true });
    const events = bandEvents(arr, 0.6);
    expect(events).toHaveLength(arr.hits.length);
    expect(events.map((e) => e.beat)).toEqual(arr.hits.map((h) => h.beat));
    for (let i = 1; i < events.length; i++) expect(events[i].beat).toBeGreaterThanOrEqual(events[i - 1].beat);
    expect(events[0].beat).toBe(arr.startBeat);
  });

  it('does nothing, and does not throw, before sound has started', () => {
    const arr = arrange(FOUR_BARS, { feel: 'rock', countIn: true, ending: true });
    for (const e of bandEvents(arr, 0.5)) expect(() => e.run(1)).not.toThrow();
    expect(() => band.play('kick', 0, 1)).not.toThrow();
    expect(() => band.play('bass', 0, 0.8, 40, 0.5)).not.toThrow();
    expect(() => band.warm()).not.toThrow();
    expect(() => band.stop()).not.toThrow();
  });
});

describe('the tune the band sings', () => {
  it('has one event for each note, where the note comes in the song', () => {
    const tune = parseScore({ line: 'E4q F4q G4h | rq G4q D4h' });
    const events = tuneEvents(tune, 0.5);
    expect(events.map((e) => e.beat)).toEqual([0, 1, 2, 5, 6]);
    for (const e of events) expect(() => e.run(0)).not.toThrow();
  });

  it('counts from the first full bar, so notes before it come in during the count', () => {
    const tune = parseScore({ line: 'D4q | G4h. B4q', time: [4, 4], pickup: 1 });
    expect(tuneEvents(tune, 0.5).map((e) => e.beat)).toEqual([-1, 0, 3]);
  });

  it('leans with the band when it swings', () => {
    const tune = parseScore({ line: 'G4e F4e E4q G4h' });
    expect(tuneEvents(tune, 0.5, (b) => swung(b, 0.33)).map((e) => Math.round(e.beat * 100) / 100)).toEqual([0, Math.round(swung(0.5, 0.33) * 100) / 100, 1, 2]);
  });

  it('is silent where there is no tune', () => {
    expect(tuneEvents(parseScore({ chart: 'G | C', strum: 'D.D.D.D.' }), 0.5)).toEqual([]);
  });
});

// ------------------------------------------------------------------ sounds

const RATE = 44100;

function peak(buf: Float32Array): number {
  let p = 0;
  for (let i = 0; i < buf.length; i++) p = Math.max(p, Math.abs(buf[i]));
  return p;
}

/** The level of the loudest tenth of a second, in decibels below full scale. */
function loudestDb(buf: Float32Array): number {
  const span = Math.min(buf.length, Math.round(0.1 * RATE));
  let best = 0;
  for (let at = 0; at + span <= buf.length; at += 441) {
    let sum = 0;
    for (let i = 0; i < span; i++) sum += buf[at + i] * buf[at + i];
    best = Math.max(best, sum);
  }
  return 10 * Math.log10(best / span + 1e-12);
}

/** The same sound as a small speaker gives it: without what lies below about 190 Hz. */
function throughSmallSpeaker(buf: Float32Array): Float32Array {
  const out = buf.slice();
  Biquad.highpass(RATE, 190, 0.6).process(out);
  return out;
}

/** The share of a sound's energy between two frequencies, in decibels. */
function share(buf: Float32Array, from: number, to: number): number {
  const n = 32768;
  const fft = new FFT(n);
  const mags = new Float32Array(n / 2 + 1);
  fft.magnitudes(buf.subarray(0, Math.min(n, buf.length)), mags);
  let inside = 0;
  let total = 0;
  for (let k = 1; k < n / 2; k++) {
    const hz = (k * RATE) / n;
    const power = mags[k] * mags[k];
    total += power;
    if (hz >= from && hz < to) inside += power;
  }
  return 10 * Math.log10(inside / total + 1e-12);
}

describe('the sounds', () => {
  it('never peaks above half of full scale, at either sample rate', () => {
    for (const rate of [44100, 48000]) {
      for (const voice of DRUMS) {
        for (const take of [0, 1]) expect(peak(drumSound(voice, rate, { take })), voice).toBeLessThanOrEqual(0.5 + 1e-6);
      }
      expect(peak(drumSound('snare', rate, { soft: true }))).toBeLessThanOrEqual(0.5 + 1e-6);
      for (let midi = 28; midi <= 48; midi += 4) expect(peak(bassSound(midi, rate)), `bass ${midi}`).toBeLessThanOrEqual(0.5 + 1e-6);
    }
  });

  it('are the same every time they are made', () => {
    expect(Array.from(drumSound('snare', RATE).subarray(0, 2000))).toEqual(Array.from(drumSound('snare', RATE).subarray(0, 2000)));
    expect(Array.from(bassSound(40, RATE).subarray(0, 2000))).toEqual(Array.from(bassSound(40, RATE).subarray(0, 2000)));
    // The two takes of a sound that repeats are not the same sound.
    expect(Array.from(drumSound('hat', RATE, { take: 0 }).subarray(0, 500))).not.toEqual(Array.from(drumSound('hat', RATE, { take: 1 }).subarray(0, 500)));
  });

  it('start and end in silence, so nothing clicks', () => {
    for (const voice of DRUMS) {
      const buf = drumSound(voice, RATE);
      expect(Math.abs(buf[0]), voice).toBeLessThan(0.01);
      expect(Math.abs(buf[buf.length - 1]), voice).toBeLessThan(0.001);
    }
    const bass = bassSound(36, RATE);
    expect(Math.abs(bass[0])).toBeLessThan(0.01);
    expect(Math.abs(bass[bass.length - 1])).toBeLessThan(0.001);
  });

  it('sets the kick, the snare and the bass at about the same loudness through a small speaker', () => {
    const snare = loudestDb(throughSmallSpeaker(drumSound('snare', RATE)));
    const kick = loudestDb(throughSmallSpeaker(drumSound('kick', RATE)));
    expect(Math.abs(kick - snare)).toBeLessThan(3);
    // The bass, over the notes the roots are played on.
    for (let midi = 33; midi <= 44; midi++) {
      const bass = loudestDb(throughSmallSpeaker(bassSound(midi, RATE)));
      expect(Math.abs(bass - snare), `bass ${midi}`).toBeLessThan(2);
    }
    // And none of the three is far from the others as headphones give them.
    const whole = [loudestDb(drumSound('kick', RATE)), loudestDb(drumSound('snare', RATE)), loudestDb(bassSound(38, RATE))];
    expect(Math.max(...whole) - Math.min(...whole)).toBeLessThan(6);
  });

  it('keeps the hats, the ride and the shaker well under the drums', () => {
    const snare = loudestDb(drumSound('snare', RATE));
    for (const voice of ['hat', 'openhat', 'ride', 'shaker'] as const) {
      expect(loudestDb(drumSound(voice, RATE)), voice).toBeLessThan(snare - 8);
      // Still there to be heard.
      expect(loudestDb(drumSound(voice, RATE)), voice).toBeGreaterThan(snare - 20);
    }
    expect(loudestDb(drumSound('crash', RATE))).toBeLessThan(snare - 4);
  });

  it('gives the kick a knock and a click that a small speaker can play', () => {
    const kick = drumSound('kick', RATE);
    // The body is below 100 Hz, but there is plenty between 150 and 400 Hz, and something near 3 kHz.
    expect(share(kick, 150, 400)).toBeGreaterThan(-8);
    expect(share(kick, 2000, 5000)).toBeGreaterThan(-40);
    expect(share(kick, 2000, 5000)).toBeLessThan(-20);
    // Heard through the speaker it loses less than ten decibels.
    expect(loudestDb(kick) - loudestDb(throughSmallSpeaker(kick))).toBeLessThan(10);
  });

  it('gives the bass harmonics as strong as the note itself', () => {
    for (const midi of [33, 38, 43]) {
      const bass = bassSound(midi, RATE);
      const f0 = 440 * Math.pow(2, (midi - 69) / 12);
      const first = share(bass, f0 * 0.7, f0 * 1.4);
      const secondAndThird = share(bass, f0 * 1.6, f0 * 3.4);
      expect(secondAndThird, `bass ${midi}`).toBeGreaterThan(first);
      // More than a third of the sound is above 190 Hz, where the speaker works.
      expect(share(bass, 190, 5000), `bass ${midi}`).toBeGreaterThan(-5);
      // And very little is up where the guitar's pick is heard.
      expect(share(bass, 1600, 20000), `bass ${midi}`).toBeLessThan(-20);
    }
  });

  it('plays each bass note in tune', () => {
    for (const midi of [33, 40, 47]) {
      const bass = bassSound(midi, RATE);
      const f0 = 440 * Math.pow(2, (midi - 69) / 12);
      const n = 32768;
      const fft = new FFT(n);
      const mags = new Float32Array(n / 2 + 1);
      fft.magnitudes(bass.subarray(0, n), mags);
      // The strongest of the first few harmonics sits on a whole multiple of the note's frequency.
      let top = 1;
      for (let k = 2; k < (600 * n) / RATE; k++) if (mags[k] > mags[top]) top = k;
      const ratio = (top * RATE) / n / f0;
      expect(Math.abs(ratio - Math.round(ratio)), `bass ${midi}`).toBeLessThan(0.04);
    }
  });

  it('keeps the cymbals above the guitar and the drums short', () => {
    for (const voice of ['hat', 'openhat', 'shaker', 'ride', 'crash'] as const) expect(share(drumSound(voice, RATE), 0, 1600), voice).toBeLessThan(-30);
    // Nothing but the cymbals and the bass rings on.
    expect(drumSound('hat', RATE).length / RATE).toBeLessThan(0.1);
    expect(drumSound('openhat', RATE).length / RATE).toBeGreaterThan(0.25);
    for (const voice of ['kick', 'snare', 'rim', 'stick', 'shaker', 'tom'] as const) expect(drumSound(voice, RATE).length / RATE, voice).toBeLessThanOrEqual(0.5);
    // The rim and the sticks are clicks in the middle, where an older ear hears best.
    expect(share(drumSound('rim', RATE), 1000, 3200)).toBeGreaterThan(-4);
    expect(share(drumSound('stick', RATE), 1000, 4000)).toBeGreaterThan(-3);
  });

  it('sings the tune in tune, softly enough to start and end without a click', () => {
    for (const midi of [55, 62, 69, 76, 81]) {
      const note = tuneSound(midi, RATE);
      const f0 = 440 * Math.pow(2, (midi - 69) / 12);
      const n = 32768;
      const fft = new FFT(n);
      const mags = new Float32Array(n / 2 + 1);
      fft.magnitudes(note.subarray(0, n), mags);
      let top = 1;
      for (let k = 2; k < n / 2; k++) if (mags[k] > mags[top]) top = k;
      const cents = 1200 * Math.log2((top * RATE) / n / f0);
      expect(Math.abs(cents), `tune ${midi}`).toBeLessThan(25);
      expect(peak(note), `tune ${midi}`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(note[0]), `tune ${midi}`).toBeLessThan(0.01);
      expect(Math.abs(note[note.length - 1]), `tune ${midi}`).toBeLessThan(0.01);
      // Little of it is up where the pick is heard, so it is never taken for the guitar.
      expect(share(note, 4000, 20000), `tune ${midi}`).toBeLessThan(-25);
    }
  });

  it('gives a low note of the tune enough for a small speaker to play', () => {
    const low = tuneSound(55, RATE);
    const high = tuneSound(72, RATE);
    expect(Math.abs(loudestDb(throughSmallSpeaker(low)) - loudestDb(throughSmallSpeaker(high)))).toBeLessThan(6);
  });

  it('makes the brushed snare softer edged than the struck one', () => {
    const struck = drumSound('snare', RATE);
    const brushed = drumSound('snare', RATE, { soft: true });
    const rise = (buf: Float32Array) => {
      const top = peak(buf);
      for (let i = 0; i < buf.length; i++) if (Math.abs(buf[i]) > top * 0.5) return i / RATE;
      return 0;
    };
    expect(rise(brushed)).toBeGreaterThan(rise(struck));
    // Much less of the drum, more of the wires.
    expect(share(brushed, 100, 400)).toBeLessThan(share(struck, 100, 400) - 3);
  });
});
