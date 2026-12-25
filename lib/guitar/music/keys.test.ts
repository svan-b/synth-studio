import { describe, expect, it } from 'vitest';
import { fifthsOf, keyOfChords, keyPlace, moveChart, moveChord, nameAt, pitchOf, spell } from './keys';

describe('keys', () => {
  it('lays the notes out in fifths', () => {
    expect(['F', 'C', 'G', 'F#', 'Bb', 'Db'].map(fifthsOf)).toEqual([-1, 0, 1, 6, -2, -5]);
    for (let p = -7; p <= 12; p++) expect(fifthsOf(nameAt(p))).toBe(p);
    expect(['C', 'C#', 'Db', 'E', 'A', 'B'].map(pitchOf)).toEqual([0, 1, 1, 4, 9, 11]);
    expect(keyPlace(0, false)).toBe(0);
    expect(keyPlace(9, true)).toBe(0);
    expect(keyPlace(10, false)).toBe(-2);
    expect(keyPlace(6, false)).toBe(6);
    expect(keyPlace(1, false)).toBe(-5);
    // Half way round: F# major in sharps, Eb minor in flats.
    expect(keyPlace(3, true)).toBe(-6);
    expect(nameAt(keyPlace(3, true) + 3)).toBe('Eb');
  });

  it('names a chord as a player in the key would', () => {
    const F = -1;
    const D = 2;
    const E = 4;
    expect(spell(10, false, F)).toBe('Bb');
    expect(spell(10, false, 0)).toBe('Bb');
    expect(spell(3, false, 0)).toBe('Eb');
    expect(spell(6, true, D)).toBe('F#');
    expect(spell(8, true, E)).toBe('G#');
    expect(spell(1, true, 3)).toBe('C#');
    expect(spell(6, false, 0)).toBe('F#');
    // Never a name nobody writes.
    for (let k = -6; k <= 6; k++) for (let p = 0; p < 12; p++) for (const minor of [true, false]) expect(['Cb', 'Fb', 'E#', 'B#'], `${p} ${minor} in ${k}`).not.toContain(spell(p, minor, k));
    for (let k = -6; k <= 6; k++) for (let p = 0; p < 12; p++) for (const minor of [true, false]) expect(pitchOf(spell(p, minor, k))).toBe(p);
    for (let k = -6; k <= 6; k++) for (let p = 0; p < 12; p++) for (const minor of [true, false]) expect(spell(p, minor, k).length).toBeLessThanOrEqual(2);
  });

  it('knows the key a run of chords is in', () => {
    expect(keyOfChords(['G', 'D', 'Em', 'C'])).toBe(1);
    expect(keyOfChords(['C', 'Am', 'F', 'G'])).toBe(0);
    expect(keyOfChords(['Am', 'G', 'F', 'E7'])).toBe(0);
    expect(keyOfChords(['A', 'E', 'F#m', 'D'])).toBe(3);
    expect(keyOfChords(['F', 'Dm', 'Bb', 'C'])).toBe(-1);
    expect(keyOfChords(['F#', 'D#m', 'B', 'C#'])).toBe(6);
    expect(keyOfChords(['D#m', 'B', 'F#', 'C#'])).toBe(-6);
  });

  it('moves a chart to another key, and leaves the rest of it alone', () => {
    expect(moveChart('G | D/F# | Em . C . | C', 2)).toBe('A | E/G# | F#m . D . | D');
    expect(moveChart('C | Am7 | Fmaj7 | G7', 5)).toBe('F | Dm7 | Bbmaj7 | C7');
    expect(moveChart('G | D | Em | C', -2)).toBe('F | C | Dm | Bb');
    expect(moveChart('G | D | Em | C', 12)).toBe('G | D | Em | C');
    // There and back again.
    for (let by = 1; by < 12; by++) expect(moveChart(moveChart('G | Am | C . D . | Bm | Em', by), -by)).toBe('G | Am | C . D . | Bm | Em');
    for (let by = 1; by < 12; by++) expect(moveChart(moveChart('Am | G | F | E7 | Dm | Am', by), -by)).toBe('Am | G | F | E7 | Dm | Am');
    // A minor key half way round is written in flats, and the major one there in sharps.
    expect(moveChart('Am | Dm | C | G | Em | F', 6)).toBe('Ebm | Abm | Gb | Db | Bbm | B');
    expect(moveChart('C | F | G | Am', 6)).toBe('F# | B | C# | D#m');
    expect(moveChord('Ebmaj7', 2, -1)).toBe('Fmaj7');
  });
});
