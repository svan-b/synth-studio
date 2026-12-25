import { afterEach, describe, expect, it } from 'vitest';
import { allSongs, getSong, setCapos, songScore, songTune } from '../content/catalog';
import { HOLD_SECONDS, HeldNote, TOP_CAPO, canSing, capoFor, capoWords, fitAt, fitWords, tuneOf, type Voice } from './singing';
import { setTeaching, useGuitar } from './store';

const voice = (low: number, high: number): Voice => ({ low, high, on: '2026-12-24' });
const VOICES = { bass: voice(41, 60), baritone: voice(43, 62), narrow: voice(45, 57), tenor: voice(47, 66), alto: voice(53, 70), soprano: voice(58, 76) };
const sung = allSongs().filter(canSing);

describe('a song in the learner’s own key', () => {
  it('has a tune to go by for most of the songs with words', () => {
    expect(sung.length).toBeGreaterThan(30);
    expect(canSing(getSong('back-and-forth'))).toBe(false);
  });

  it('leaves the capo off where the tune is in reach already', () => {
    const t = tuneOf(getSong('skip-to-my-lou'));
    expect(capoFor(t, VOICES.tenor)).toMatchObject({ capo: 0, over: 0 });
  });

  it('never leaves a tune further out of reach than it was', () => {
    for (const s of sung)
      for (const v of Object.values(VOICES)) {
        const fit = capoFor(tuneOf(s), v);
        expect(fit.capo).toBeLessThanOrEqual(TOP_CAPO);
        expect(fit.over).toBeLessThanOrEqual(fitAt(tuneOf(s), v, 0).over);
      }
  });

  it('brings nearly every song within reach of an ordinary voice', () => {
    for (const v of [VOICES.bass, VOICES.baritone, VOICES.tenor, VOICES.alto, VOICES.soprano]) {
      const easy = sung.filter((s) => capoFor(tuneOf(s), v).over <= 1).length;
      expect(easy / sung.length).toBeGreaterThan(0.9);
    }
  });

  it('moves a tune that is too high up, to be sung an octave lower', () => {
    const t = tuneOf(getSong('amazing-grace'));
    const top = Math.max(...t.map((n) => n.midi));
    const fit = capoFor(t, voice(top - 17, top - 2));
    expect(fit.capo).toBeGreaterThan(0);
    expect(fit.over).toBe(0);
  });

  it('says what it does in plain words', () => {
    expect(fitWords({ capo: 0, octave: 0, over: 0 })).toBe('No capo needed. The whole tune is in easy reach of your voice.');
    expect(fitWords({ capo: 3, octave: -1, over: 2 })).toContain('Capo at fret 3. One or two notes are a stretch');
    // Out of reach, it is the best place only where it is.
    expect(fitWords({ capo: 3, octave: -1, over: 4 })).toContain('It is the best place for this one');
    expect(fitWords({ capo: 5, octave: -1, over: 6 }, false)).toBe('Capo at fret 5. Here the tune goes further than your voice did.');
    expect(fitWords({ capo: 0, octave: 0, over: 5 }, false)).toBe('No capo. Here the tune goes further than your voice did.');
  });

  it('says what to do with the capo between two songs', () => {
    expect(capoWords(0)).toBeNull();
    expect(capoWords(4)).toBe('Put the capo at fret 4.');
    expect(capoWords(4, 4)).toBe('The capo stays at fret 4.');
    expect(capoWords(2, 4)).toBe('Move the capo to fret 2.');
    expect(capoWords(0, 4)).toBe('Take the capo off for this one.');
  });
});

describe('the capo in the music', () => {
  afterEach(() => {
    setTeaching(null);
    useGuitar.getState().setCapo('clementine', 0);
    setCapos({});
  });
  const strums = () => songScore('clementine').steps.flatMap((s) => s.strum?.midis ?? []);
  const tune = () => songTune(getSong('clementine'))!.steps.flatMap((s) => s.notes.map((n) => n.midi));

  it('raises the chords and the tune together', () => {
    const chords = strums();
    const notes = tune();
    useGuitar.getState().setCapo('clementine', 4);
    expect(strums()).toEqual(chords.map((m) => m + 4));
    expect(tune()).toEqual(notes.map((m) => m + 4));
    expect(songScore('clementine').capo).toBe(4);
    // Every other song stays where it is.
    expect(songScore('amazing-grace').capo).toBe(0);
  });

  it('is left off while a lesson teaches with the song', () => {
    const chords = strums();
    useGuitar.getState().setCapo('clementine', 4);
    setTeaching('sevens');
    expect(strums()).toEqual(chords);
    setTeaching(null);
    expect(strums()).toEqual(chords.map((m) => m + 4));
  });
});

describe('a note that is sung and held', () => {
  const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);
  /** Readings twenty times a second, as they come from the microphone. */
  const sing = (note: HeldNote, midis: Array<number | null>, clarity = 0.9) => midis.map((m, i) => note.hear(m === null ? null : hz(m), m === null ? 0 : clarity, i * 0.05));

  it('is taken once it has been held long enough', () => {
    const n = Math.ceil(HOLD_SECONDS / 0.05);
    const heard = sing(new HeldNote(), Array.from({ length: n + 2 }, (_, i) => 50 + 0.3 * Math.sin(i)));
    expect(heard[Math.floor(n / 2)].held).toBeLessThan(1);
    expect(heard[heard.length - 1].held).toBe(1);
    expect(Math.round(heard[heard.length - 1].midi!)).toBe(50);
  });

  it('survives a reading an octave out, and a short gap', () => {
    const line: Array<number | null> = Array.from({ length: 30 }, () => 57);
    line[8] = 45;
    line[9] = 69;
    line[14] = null;
    line[15] = null;
    const heard = sing(new HeldNote(), line);
    expect(heard[heard.length - 1].held).toBe(1);
    expect(Math.round(heard[heard.length - 1].midi!)).toBe(57);
  });

  it('begins again when the voice moves to another note, or stops', () => {
    const slide = sing(new HeldNote(), [...Array.from({ length: 15 }, () => 50), ...Array.from({ length: 15 }, () => 55)]);
    expect(slide[slide.length - 1].held).toBeLessThan(1);
    const stopped = sing(new HeldNote(), [...Array.from({ length: 15 }, () => 50), ...Array.from({ length: 12 }, () => null), ...Array.from({ length: 5 }, () => 50)]);
    expect(stopped[stopped.length - 1].held).toBeLessThan(0.5);
  });

  it('takes no notice of a room that only hums', () => {
    const heard = sing(new HeldNote(), Array.from({ length: 40 }, () => 48), 0.4);
    expect(heard.every((h) => h.midi === null)).toBe(true);
  });
});
