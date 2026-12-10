import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../util/emitter';
import { abcToTune, type AbcTune } from './abc';
import { parseChart, parseScore } from './score';
import { noteName } from './theory';

/** The tune as the app reads it back. This throws if a measure does not add up or a note cannot be placed. */
function score(tune: AbcTune) {
  return parseScore({ line: tune.line, time: tune.time, pickup: tune.pickup });
}

/** The notes a learner would strike, as "name beats". A tied note is one note with the whole length. Names use sharps. */
function heard(tune: AbcTune): string[] {
  const out: string[] = [];
  for (const e of score(tune).events) if (e.kind === 'note' && !e.tied) out.push(`${noteName(e.midi)} ${Math.round(e.dur * 1000) / 1000}`);
  return out;
}

/** The letter names in the line, as they are written, so flats show as flats. */
function letters(tune: AbcTune): string {
  return tune.line
    .split(/[\s|]+/)
    .filter((t) => /^[A-G]/.test(t))
    .map((t) => (/^[A-G][#b]?/.exec(t) as RegExpExecArray)[0])
    .join(' ');
}

/** A short tune from a few bars of notes. */
function abc(body: string, head = 'M:4/4\nL:1/4\nK:C'): string {
  return `X:1\nT:Test\n${head}\n${body}`;
}

// The tunes below are traditional or long out of copyright, and were written out here by hand.

const GREENSLEEVES = `X:1
T:Greensleeves
M:6/8
L:1/8
Q:3/8=60
K:Am
A | c2 d e>^fe | d2 B G>AB | c2 A A>^GA | B2 ^G E2 A |
c2 d e>^fe | d2 B G>AB | c>BA ^G>^FG | A3-A2 z ||
g3 g>^fe | d2 B G>AB | c2 A A>^GA | B2 ^G E3 |
g3 g>^fe | d2 B G>AB | c>BA ^G>^FG | A3-A2 |]`;

const SCARBOROUGH_FAIR = `X:1
T:Scarborough Fair
M:3/4
L:1/4
Q:1/4=96
K:Ddor
D2 D | A2 A | E>F E | D3- | D3 |
z A c | d2 c | A B G | A3- | A3 |
z2 d | d2 d | c2 A | A G F | E C2- | C3 |
D2 A | G2 F | E D C | D3- | D3 |]`;

const AMAZING_GRACE = `X:1
T:Amazing Grace
M:3/4
L:1/8
K:G
D2 | "G"G4 (BG) | "G"B4 A2 | "C"G4 E2 | "G"D4 D2 | "G"G4 (BG) | "Em"B4 A2 | "D"d6- | "D7"d4 (Bd) |
"G"d4 (BG) | "G7"B4 A2 | "C"G4 E2 | "G"D4 D2 | "Em"G4 (BG) | "D"B4 A2 | "G"G6- | "G"G4 |]`;

const DROWSY_MAGGIE = `X:1
T:Drowsy Maggie
R:reel
M:4/4
L:1/8
K:Edor
|:E2BE dEBE|E2BE AFDF|E2BE dEBE|1 BABc dAFD:|2 BABc dAFA||
d2fd c2ec|defg afge|d2fd c2ec|BABc dAFA|
d2fd c2ec|defg afge|afge fdec|BABc dAFD|]`;

// Frere Jacques, and then the same tune in the minor, which is how Mahler uses it in his first symphony.
const FRERE_JACQUES = `X:1
T:Frere Jacques, in the major and then the minor
M:4/4
L:1/4
K:D
D E F D | D E F D | F G A2 | F G A2 | A/B/A/G/ F D | A/B/A/G/ F D | D A, D2 | D A, D2 ||
[K:Dm] D E F D | D E F D | F G A2 | F G A2 | A/B/A/G/ F D | A/B/A/G/ F D | D A, D2 | D A, D2 |]`;

describe('whole tunes from ABC', () => {
  it('reads Greensleeves in six eight', () => {
    const t = abcToTune(GREENSLEEVES);
    expect(t.title).toBe('Greensleeves');
    expect(t.time).toEqual([6, 8]);
    expect(t.key).toBe('Am');
    // Sixty dotted quarters a minute is ninety quarters.
    expect(t.tempo).toBe(90);
    expect(t.pickup).toBe(0.5);
    // Written from the A above middle C up to a high g, it sits an octave lower on the guitar.
    expect(t.transposed).toBe(-12);
    expect(t.warnings).toEqual([]);
    const s = score(t);
    expect(s.measureCount).toBe(17);
    expect(heard(t).slice(0, 9)).toEqual(['A3 0.5', 'C4 1', 'D4 0.5', 'E4 0.75', 'F#4 0.25', 'E4 0.5', 'D4 1', 'B3 0.5', 'G3 0.75']);
    // The G sharp and F sharp are written on the notes, not in the key.
    expect(t.line.split(' | ')[7]).toBe('C4e. B3s A3e G#3e. F#3s G#3e');
    // The long last note of each half is written as two tied notes, and the short last measure is filled with a rest.
    expect(t.line.split(' | ')[8]).toBe('A3q.~ A3q re');
    expect(t.line.split(' | ')[16]).toBe('A3q.~ A3q re');
    expect(heard(t).filter((n) => n === 'A3 2.5')).toHaveLength(2);
  });

  it('reads Scarborough Fair in three four, in the Dorian mode', () => {
    const t = abcToTune(SCARBOROUGH_FAIR);
    expect(t.time).toEqual([3, 4]);
    expect(t.key).toBe('Ddor');
    expect(t.tempo).toBe(96);
    expect(t.pickup).toBe(0);
    expect(t.transposed).toBe(-12);
    expect(t.warnings).toEqual([]);
    expect(score(t).measureCount).toBe(21);
    // "Fair" is held for two measures: one note of six beats, tied over the bar line.
    expect(heard(t).slice(0, 8)).toEqual(['D3 2', 'D3 1', 'A3 2', 'A3 1', 'E3 1.5', 'F3 0.5', 'E3 1', 'D3 6']);
    expect(t.line.split(' | ').slice(3, 5)).toEqual(['D3h.~', 'D3h.']);
    // D Dorian has a B natural where D minor would have a B flat.
    expect(t.line.split(' | ')[7]).toBe('A3q B3q G3q');
  });

  it('reads Amazing Grace with its pickup, and makes a chart of its chords', () => {
    const t = abcToTune(AMAZING_GRACE);
    expect(t.time).toEqual([3, 4]);
    expect(t.key).toBe('G');
    expect(t.tempo).toBeNull();
    expect(t.pickup).toBe(1);
    expect(t.transposed).toBe(-12);
    expect(t.warnings).toEqual([]);
    const s = score(t);
    expect(s.measureCount).toBe(17);
    expect(s.measureLengths[0]).toBe(1);
    expect(heard(t).slice(0, 8)).toEqual(['D3 1', 'G3 2', 'B3 0.5', 'G3 0.5', 'B3 2', 'A3 1', 'G3 2', 'E3 1']);
    // The last measure has two beats, the other part of the pickup, and is filled with a rest.
    expect(t.line.split(' | ').slice(-2)).toEqual(['G3h.~', 'G3h rq']);
    // One chord for each of the sixteen full measures. The pickup has none.
    expect(t.chords).toBe('G | G | C | G | G | Em | D | D7 | G | G7 | C | G | Em | D | G | G');
    expect(parseChart(t.chords as string, t.time)).toHaveLength(16);
  });

  it('reads Drowsy Maggie, a reel with a repeat and two endings', () => {
    const t = abcToTune(DROWSY_MAGGIE);
    expect(t.time).toEqual([4, 4]);
    expect(t.key).toBe('Edor');
    expect(t.transposed).toBe(-12);
    expect(t.warnings).toEqual([]);
    const s = score(t);
    // Three measures and the first ending, the same three and the second ending, then eight more.
    expect(s.measureCount).toBe(16);
    expect(heard(t).slice(0, 7)).toEqual(['E3 1', 'B3 0.5', 'E3 0.5', 'D4 0.5', 'E3 0.5', 'B3 0.5', 'E3 0.5']);
    const bars = t.line.split(' | ');
    expect(bars[3]).toBe('B3e A3e B3e C#4e D4e A3e F#3e D3e');
    expect(bars[4]).toBe(bars[0]);
    expect(bars[7]).toBe('B3e A3e B3e C#4e D4e A3e F#3e A3e');
    // The high a comes out at the fifth fret of the first string, which has to be said.
    expect(bars[9]).toBe('D4e E4e F#4e G4e A4e@1 F#4e G4e E4e');
    const a = s.events.filter((e) => e.kind === 'note' && e.midi === 69);
    expect(a).toHaveLength(3);
    for (const e of a) expect(e.kind === 'note' && e.place).toEqual({ string: 1, fret: 5 });

    const once = abcToTune(DROWSY_MAGGIE, { repeats: false });
    expect(score(once).measureCount).toBe(12);
    expect(once.transposed).toBe(-12);
    expect(once.line.split(' | ')[3]).toBe(bars[7]);
  });

  it('reads a tune that changes key part way through', () => {
    const t = abcToTune(FRERE_JACQUES);
    expect(t.key).toBe('D');
    expect(t.transposed).toBe(-12);
    expect(t.warnings).toEqual([]);
    expect(score(t).measureCount).toBe(16);
    expect(heard(t).slice(0, 8)).toEqual(['D3 1', 'E3 1', 'F#3 1', 'D3 1', 'D3 1', 'E3 1', 'F#3 1', 'D3 1']);
    const bars = t.line.split(' | ');
    expect(bars[4]).toBe('A3e B3e A3e G3e F#3q D3q');
    // From the ninth measure the key is D minor: F and B flat, and the flat is named as a flat.
    expect(bars[8]).toBe('D3q E3q F3q D3q');
    expect(bars[12]).toBe('A3e Bb3e A3e G3e F3q D3q');
    expect(bars[15]).toBe('D3q A2q D3h');
  });
});

describe('the header of a tune', () => {
  it('reads the meter in each of its forms', () => {
    expect(abcToTune(abc('C4 |', 'M:C\nK:C')).time).toEqual([4, 4]);
    expect(abcToTune(abc('C8 |', 'M:C|\nK:C')).time).toEqual([2, 2]);
    expect(abcToTune(abc('C4 |', 'M:2/4\nL:1/8\nK:C')).time).toEqual([2, 4]);
    expect(abcToTune(abc('C6 |', 'M:3/4\nK:C')).time).toEqual([3, 4]);
    expect(abcToTune(abc('C6 |', 'M:6/8\nK:C')).time).toEqual([6, 8]);
    expect(abcToTune(abc('C9 |', 'M:9/8\nK:C')).time).toEqual([9, 8]);
    expect(abcToTune(abc('C12 |', 'M:12/8\nK:C')).time).toEqual([12, 8]);
    for (const head of ['M:C|\nK:C', 'M:9/8\nK:C', 'M:12/8\nK:C']) {
      const t = abcToTune(abc('C3 D3 E3 F3 G3 F3 E3 D3 | C3 D3 E3 F3 G3 F3 E3 D3 |', head));
      expect(() => score(t)).not.toThrow();
    }
  });

  it('says so when the meter is missing or cannot be read, and uses four four', () => {
    const none = abcToTune('X:1\nK:C\nCDEF GFED|');
    expect(none.time).toEqual([4, 4]);
    expect(none.warnings.join(' ')).toMatch(/no meter/);
    const odd = abcToTune(abc('CDEF GFED|', 'M:waltz\nL:1/8\nK:C'));
    expect(odd.time).toEqual([4, 4]);
    expect(odd.warnings.join(' ')).toMatch(/meter "waltz" was not understood/);
  });

  it('takes the unit note length from L, or from the meter when there is none', () => {
    expect(abcToTune(abc('C4 C2 CC | C8 |', 'M:2/4\nL:1/16\nK:C')).line).toBe('C4q C4e C4s C4s | C4h');
    // A meter shorter than three quarters of a whole note counts in sixteenths, any other in eighths.
    expect(abcToTune(abc('C4 C4 |', 'M:2/4\nK:C')).line).toBe('C4q C4q');
    expect(abcToTune(abc('C3 C3 |', 'M:6/8\nK:C')).line).toBe('C4q. C4q.');
    expect(abcToTune(abc('C2 C2 C4 |', 'M:4/4\nK:C')).line).toBe('C4q C4q C4h');
  });

  it('turns the tempo into quarter notes a minute', () => {
    const tempo = (q: string, l = '1/8') => abcToTune(abc('C8 |', `M:4/4\nL:${l}\n${q}\nK:C`)).tempo;
    expect(tempo('Q:120')).toBe(120);
    expect(tempo('Q:1/4=120')).toBe(120);
    expect(tempo('Q:3/8=80')).toBe(120);
    expect(tempo('Q:1/2=60')).toBe(120);
    expect(tempo('Q:1/8=180')).toBe(90);
    expect(tempo('Q:"Allegro" 1/4=132')).toBe(132);
    // The old form counts in written notes: a hundred eighths a minute.
    expect(tempo('Q:C=100')).toBe(50);
    expect(tempo('T:No tempo')).toBeNull();
    const odd = abcToTune(abc('C8 |', 'M:4/4\nL:1/8\nQ:quick\nK:C'));
    expect(odd.tempo).toBeNull();
    expect(odd.warnings.join(' ')).toMatch(/tempo "quick" was not understood/);
  });

  it('keeps the first title, and reads only the first tune', () => {
    const t = abcToTune('X:1\nT:First\nT:Its other name\nM:4/4\nL:1/4\nK:C\nCDEF|\n\nX:2\nT:Second\nK:G\nGABc|');
    expect(t.title).toBe('First');
    expect(t.line).toBe('C4q D4q E4q F4q');
    expect(t.warnings).toEqual(['Only the first tune in the text was read.']);
    // Words before the tune are not part of it.
    const led = abcToTune('Here is a tune I like.\n\nX:7\nT:Mine\nM:4/4\nL:1/4\nK:C\nCDEF|');
    expect(led.title).toBe('Mine');
    expect(led.line).toBe('C4q D4q E4q F4q');
    expect(led.warnings).toEqual([]);
  });

  it('skips a history or a note that runs over several lines of the header', () => {
    const t = abcToTune('X:3\nT:Old Tune\nH:Collected in the north, where it is still played\nfor weddings and at harvest time.\nM:4/4\nL:1/4\nK:C\nCDEF|');
    expect(t.title).toBe('Old Tune');
    expect(t.line).toBe('C4q D4q E4q F4q');
    expect(t.warnings).toEqual([]);
  });

  it('reads a tune pasted with an empty line after every line', () => {
    const t = abcToTune('X:1\n\nT:Spaced\n\nM:4/4\n\nL:1/4\n\nK:C\n\nCDEF|\n\nGFED|\n');
    expect(t.title).toBe('Spaced');
    expect(t.line).toBe('C4q D4q E4q F4q | G4q F4q E4q D4q');
  });

  it('skips comments, and joins lines that end in a backslash', () => {
    const t = abcToTune(abc('C D E F | % the way up\nG F \\\nE D | "50%"C4 |]\n%%MIDI program 24\nw: do re mi fa'));
    expect(t.line).toBe('C4q D4q E4q F4q | G4q F4q E4q D4q | C4w');
    expect(t.warnings).toEqual([]);
  });
});

describe('notes and their lengths', () => {
  it('reads pitches from two octaves below middle C to two above', () => {
    // C is middle C and c the C above. A comma lowers a note an octave, and an apostrophe raises it.
    const t = abcToTune(abc("E,, E, E e | e' z z2 |"), { transpose: 0 });
    expect(heard(t)).toEqual(['E2 1', 'E3 1', 'E4 1', 'E5 1', 'E5 1']);
    expect(abcToTune(abc('C D E F | G F E D |')).line).toBe('C4q D4q E4q F4q | G4q F4q E4q D4q');
    expect(abcToTune(abc('G, A, B, C | D E F G |')).line).toBe('G3q A3q B3q C4q | D4q E4q F4q G4q');
  });

  it('reads every way of writing a length', () => {
    const t = abcToTune(abc('C2 C3/2 C/ | C/2 C// C/4 C3/4 C/4 C2 | C4 | C7/2 C/ | C5/2 C3/2 | z5/2 z3/2 | C7/4 C/4 C2 |]'));
    expect(t.line.split(' | ')).toEqual([
      'C4h C4q. C4e',
      'C4e C4s C4s C4e. C4s C4h',
      'C4w',
      'C4h.. C4e',
      // Five eighths is not one symbol: a half note tied to an eighth.
      'C4h~ C4e C4q.',
      // Rests are split the same way, with nothing to tie.
      'rh re rq.',
      'C4q.. C4s C4h',
    ]);
    expect(t.warnings).toEqual([]);
    expect(t.transposed).toBe(0);
    expect(heard(t)[12]).toBe('C4 2.5');
    expect(score(t).measureCount).toBe(7);
  });

  it('shares the time out again for broken rhythm', () => {
    expect(abcToTune(abc('C>D E<F | G>>F E<<D |')).line).toBe('C4q. D4e E4e F4q. | G4q.. F4s E4s D4q..');
    expect(abcToTune(abc('C>D E<F G2 A,2 |', 'M:4/4\nL:1/8\nK:C')).line).toBe('C4e. D4s E4s F4e. G4q A3q');
    // A sign with nothing before it has nothing to work on.
    expect(abcToTune(abc('>C D E F |')).line).toBe('C4q D4q E4q F4q');
  });

  it('writes triplets of eighths and of quarters', () => {
    const t = abcToTune(abc('(3CDE (3EFG C2 D2 | (3C2D2E2 G4 |', 'M:4/4\nL:1/8\nK:C'));
    expect(t.line).toBe('C4et D4et E4et E4et F4et G4et C4q D4q | C4qt D4qt E4qt G4h');
    expect(t.warnings).toEqual([]);
    const s = score(t);
    expect(s.measureLengths[0]).toBeCloseTo(4, 6);
    expect(s.events[0].dur).toBeCloseTo(1 / 3, 6);
    expect(s.events[8].dur).toBeCloseTo(2 / 3, 6);
  });

  it('plays other tuplets evenly, and says so', () => {
    // Two notes in the time of three eighths are two dotted eighths.
    const two = abcToTune(abc('(2CD E3 |', 'M:6/8\nL:1/8\nK:C'));
    expect(two.line).toBe('C4e. D4e. E4q.');
    expect(two.warnings.join(' ')).toMatch(/tuplet that is not a triplet/);
    // Five notes in a beat have no symbol, so the beat is shared among them as evenly as the app can write.
    const five = abcToTune(abc('(5CDEFG C2 D2 E2 |', 'M:4/4\nL:1/8\nK:C'));
    expect(five.warnings.join(' ')).toMatch(/tuplet that is not a triplet/);
    const s = score(five);
    expect(s.measureCount).toBe(1);
    expect(s.steps).toHaveLength(8);
    expect(s.events[5].start).toBeCloseTo(1, 6);
  });

  it('ties notes, across a bar line too', () => {
    const t = abcToTune(abc('C4- | C2 D2- | D4 |'));
    expect(t.line).toBe('C4w~ | C4h D4h~ | D4w');
    expect(heard(t)).toEqual(['C4 6', 'D4 6']);
    // A note tied over a bar line keeps its sharp. The next F in that bar is back to the key.
    expect(abcToTune(abc('^F4- | F2 F2 |')).line).toBe('F#4w~ | F#4h F4h');
    // A tie into a different note is no tie, and writing it would swallow the next C.
    const loose = abcToTune(abc('C2- D2 | C4 |'));
    expect(loose.line).toBe('C4h D4h | C4w');
    expect(heard(loose)).toHaveLength(3);
  });

  it('lets an accidental last until the bar line', () => {
    expect(abcToTune(abc('^F F =F F | F _E E ^^C |')).line).toBe('F#4q F#4q F4q F4q | F4q D#4q D#4q D4q');
    expect(abcToTune(abc('__E F G2 | E4 |')).line).toBe('D4q F4q G4h | E4w');
    // It reaches the same letter in other octaves, unless the tune says it should not.
    expect(abcToTune(abc('^C c C2 |')).line).toBe('C#3q C#4q C#3h');
    expect(abcToTune(abc('%%propagate-accidentals octave\n^C c C2 |')).line).toBe('C#3q C4q C#3h');
  });

  it('reads rests, and rests of whole measures', () => {
    expect(abcToTune(abc('z2 C2 | Z | x4 | C z/ z/ z2 |')).line).toBe('rh C4h | rw | rw | C4q re re rh');
    expect(abcToTune(abc('C3 | Z2 | C3 |', 'M:3/4\nL:1/4\nK:C')).line).toBe('C4h. | rh. | rh. | C4h.');
  });

  it('keeps the top note of notes written to sound together', () => {
    const t = abcToTune(abc('[CEG]2 [C2E2] | [G,C]4 |'));
    expect(t.line).toBe('G4h E4h | C4w');
    expect(t.warnings).toEqual(['Notes written to sound together were reduced to the highest one.']);
  });

  it('drops grace notes, decorations and slurs', () => {
    const t = abcToTune(abc('{g}C ~D .E !trill!F | +fermata+G TC uD vE | (C D) HE LF | !mf!G4 |'));
    expect(t.line).toBe('C4q D4q E4q F4q | G4q C4q D4q E4q | C4q D4q E4q F4q | G4w');
    expect(t.warnings).toEqual(['Grace notes and ornaments were left out.']);
    // Marks that add no notes of their own are dropped without a word.
    expect(abcToTune(abc('(C .D) !f!E vF | HG4 |')).warnings).toEqual([]);
  });

  it('drops the letters a tune defines as decorations of its own', () => {
    const head = 'M:4/4\nL:1/4\nU: R = !roll!\nU: n = !tenuto!\nK:C';
    const t = abcToTune(abc('RC RD RE RF | RG RF RE RD | nC4 |', head));
    expect(t.line).toBe('C4q D4q E4q F4q | G4q F4q E4q D4q | C4w');
    expect(t.warnings).toEqual(['Grace notes and ornaments were left out.']);
    // Without the U: lines so many odd letters would look like words, not music.
    expect(abcToTune(abc('RC RD RE RF | RG RF RE RD | nC4 |')).line).toBe('');
  });

  it('rounds notes that are too short to write', () => {
    const t = abcToTune(abc('C/4C/4C/4C/4 C D E F G3 |', 'M:4/4\nL:1/8\nK:C'));
    expect(t.line).toBe('C4s C4s C4e D4e E4e F4e G4q.');
    expect(t.warnings.join(' ')).toMatch(/Measure 1 has notes too short/);
  });
});

describe('keys', () => {
  const inKey = (key: string, body: string) => letters(abcToTune(abc(`${body} |`, `M:4/4\nL:1/4\nK:${key}`)));

  it('puts the sharps and flats of the key on the notes', () => {
    expect(inKey('C', 'F C G B')).toBe('F C G B');
    expect(inKey('G', 'F C G B')).toBe('F# C G B');
    expect(inKey('D', 'F C G B')).toBe('F# C# G B');
    expect(inKey('A', 'F C G B')).toBe('F# C# G# B');
    expect(inKey('F', 'F C G B')).toBe('F C G Bb');
    expect(inKey('Bb', 'B E A D')).toBe('Bb Eb A D');
    expect(inKey('Eb', 'B E A D')).toBe('Bb Eb Ab D');
  });

  it('reads minor keys and the modes', () => {
    expect(inKey('Am', 'F C G B')).toBe('F C G B');
    expect(inKey('Em', 'F C G B')).toBe('F# C G B');
    expect(inKey('F#m', 'F C G B')).toBe('F# C# G# B');
    expect(inKey('Gm', 'B E A D')).toBe('Bb Eb A D');
    expect(inKey('Dmin', 'B E A D')).toBe('Bb E A D');
    // A mode has the sharps of the major key its notes come from.
    expect(inKey('Dmix', 'F C G B')).toBe('F# C G B');
    expect(inKey('Ador', 'F C G B')).toBe('F# C G B');
    expect(inKey('Edor', 'F C G B')).toBe('F# C# G B');
    expect(inKey('Gmaj', 'F C G B')).toBe('F# C G B');
    expect(inKey('D Mixolydian', 'F C G B')).toBe('F# C G B');
    expect(inKey('Ephr', 'F C G B')).toBe('F C G B');
    expect(inKey('Flyd', 'F C G B')).toBe('F C G B');
  });

  it('reads accidentals written into the key, and ignores the clef', () => {
    expect(inKey('D exp ^f', 'F C G B')).toBe('F# C G B');
    expect(inKey('F exp _b _e', 'F E G B')).toBe('F Eb G Bb');
    // D Phrygian has two flats, and this one asks for an F sharp as well. With flats in the key, every name is a flat.
    expect(inKey('D Phr ^f', 'F E G B')).toBe('Gb Eb G Bb');
    expect(inKey('G clef=treble', 'F C G B')).toBe('F# C G B');
    expect(inKey('Hp', 'F C G B')).toBe('F# C# G B');
    expect(inKey('exp ^c', 'F C G B')).toBe('F C# G B');
    expect(inKey('am', 'F C G B')).toBe('F C G B');
    expect(inKey('g', 'F C G B')).toBe('F# C G B');
  });

  it('gives the key back as it was written, without the clef', () => {
    const key = (k: string) => abcToTune(abc('C D E F |', `M:4/4\nL:1/4\nK:${k}`)).key;
    expect(key('G')).toBe('G');
    expect(key('Am')).toBe('Am');
    expect(key('Edor')).toBe('Edor');
    expect(key('D mix')).toBe('D mix');
    expect(key(' D   major ')).toBe('D major');
    expect(key('F#m')).toBe('F#m');
    expect(key('am')).toBe('Am');
    expect(key('G clef=treble')).toBe('G');
    expect(key('D exp ^f')).toBe('D exp ^f');
  });

  it('changes key in the middle of a tune', () => {
    expect(letters(abcToTune(abc('F C G B | [K:D] F C G B | [K:F] F C G B |')))).toBe('F C G B F# C# G B F C G Bb');
    expect(letters(abcToTune(abc('F C G B |\nK:A\nF C G B |')))).toBe('F C G B F# C# G# B');
  });

  it('says so when there is no key, or one it cannot read', () => {
    const none = abcToTune('M:4/4\nL:1/4\nC D E F |');
    expect(none.line).toBe('C4q D4q E4q F4q');
    expect(none.key).toBe('C');
    expect(none.warnings.join(' ')).toMatch(/no key/);
    const odd = abcToTune(abc('C D E F |', 'M:4/4\nL:1/4\nK:Q sharp'));
    expect(odd.line).toBe('C4q D4q E4q F4q');
    expect(odd.warnings.join(' ')).toMatch(/key "Q sharp" was not understood/);
  });
});

describe('bar lines, repeats and endings', () => {
  const two = 'M:2/4\nL:1/4\nK:C';

  it('takes every kind of bar line as a bar line', () => {
    expect(abcToTune(abc('[| C D || E F |] G G [|] C D | E2 |]', two)).line).toBe('C4q D4q | E4q F4q | G4q G4q | C4q D4q | E4h');
    // A dotted bar line is only there for the eye.
    expect(abcToTune(abc('C D .| E F | G4 |')).line).toBe('C4q D4q E4q F4q | G4w');
  });

  it('plays a repeated part twice', () => {
    expect(abcToTune(abc('|: C D :| E F |]', two)).line).toBe('C4q D4q | C4q D4q | E4q F4q');
    // With no sign to go back to, a repeat goes back to the start, or to the last double bar.
    expect(abcToTune(abc('C D | E F :|', two)).line).toBe('C4q D4q | E4q F4q | C4q D4q | E4q F4q');
    expect(abcToTune(abc('C D || E F :|', two)).line).toBe('C4q D4q | E4q F4q | E4q F4q');
    expect(abcToTune(abc('|: C D :: E F :|', two)).line).toBe('C4q D4q | C4q D4q | E4q F4q | E4q F4q');
    expect(abcToTune(abc('|: C D :|: E F :|', two)).line).toBe('C4q D4q | C4q D4q | E4q F4q | E4q F4q');
    // A double bar inside a repeat is only a bar line: the repeat still goes back to its sign.
    expect(abcToTune(abc('|: C D || E F :|', two)).line).toBe('C4q D4q | E4q F4q | C4q D4q | E4q F4q');
    // An extra colon asks for one more time through.
    expect(abcToTune(abc('|:: C D ::| E F |]', two)).line).toBe('C4q D4q | C4q D4q | C4q D4q | E4q F4q');
  });

  it('plays first and second endings in their turn', () => {
    const want = 'C4q D4q | E4q F4q | C4q D4q | G4q G4q';
    expect(abcToTune(abc('|: C D |1 E F :|2 G G |]', two)).line).toBe(want);
    expect(abcToTune(abc('|: C D |[1 E F :|[2 G G |]', two)).line).toBe(want);
    expect(abcToTune(abc('|: C D | [1 E F :| [2 G G |]', two)).line).toBe(want);
    // After the second ending the tune carries straight on.
    expect(abcToTune(abc('|: C D |1 E F :|2 G G || E E | D2 |]', two)).line).toBe(`${want} | E4q E4q | D4h`);
    // An ending can serve more than one time through.
    expect(abcToTune(abc('|: C D |1,2 E F :|3 G G |]', two)).line).toBe('C4q D4q | E4q F4q | C4q D4q | E4q F4q | C4q D4q | G4q G4q');
  });

  it('plays each part once when asked not to repeat, with its last ending', () => {
    expect(abcToTune(abc('|: C D :| E F |]', two), { repeats: false }).line).toBe('C4q D4q | E4q F4q');
    expect(abcToTune(abc('|: C D |1 E F :|2 G G |]', two), { repeats: false }).line).toBe('C4q D4q | G4q G4q');
  });

  it('joins a part that ends short to the pickup of the repeat', () => {
    const t = abcToTune(abc('|: E | C D E F | G F E :|'));
    expect(t.line).toBe('E4q | C4q D4q E4q F4q | G4q F4q E4q E4q | C4q D4q E4q F4q | G4q F4q E4q rq');
    expect(t.pickup).toBe(1);
    expect(t.warnings).toEqual([]);
    expect(score(t).measureCount).toBe(5);
  });
});

describe('measures', () => {
  it('makes a short first measure the pickup, and fills a short last one', () => {
    const t = abcToTune(abc('E | C2 D | E2 F | G2 |]', 'M:3/4\nL:1/4\nK:C'));
    expect(t.pickup).toBe(1);
    expect(t.line).toBe('E4q | C4h D4q | E4h F4q | G4h rq');
    expect(t.warnings).toEqual([]);
    const s = score(t);
    expect(s.measureLengths).toEqual([1, 3, 3, 3]);
    // A pickup of three eighths, in six eight.
    const jig = abcToTune(abc('CDE | G3 E3 | C3 |]', 'M:6/8\nL:1/8\nK:C'));
    expect(jig.pickup).toBe(1.5);
    expect(jig.line).toBe('C4e D4e E4e | G4q. E4q. | C4q. rq.');
    // A tune of one short measure has no pickup. The measure is filled.
    const one = abcToTune(abc('C D E |'));
    expect(one.pickup).toBe(0);
    expect(one.line).toBe('C4q D4q E4q rq');
  });

  it('shortens the last note of a part that left no room for the pickup into the next', () => {
    // The last measure is written in full, though the repeat goes back to a pickup of one beat.
    const t = abcToTune(abc('|: E | C D E F | G4 :|'));
    expect(t.pickup).toBe(1);
    expect(t.line).toBe('E4q | C4q D4q E4q F4q | G4h. E4q | C4q D4q E4q F4q | G4w');
    expect(t.warnings).toEqual(['Measure 3 was written with no room for the pickup notes that come after it, so its last note or rest was shortened to make room.']);
    expect(score(t).measureCount).toBe(5);
    // A rest of just that length is where the pickup belongs.
    const rest = abcToTune(abc('|: E | C D E F | G2 z z :|'));
    expect(rest.line).toBe('E4q | C4q D4q E4q F4q | G4h rq E4q | C4q D4q E4q F4q | G4h rq rq');
    // The same between two parts, and with an ending.
    const parts = abcToTune(abc('C D E F | G4 || E/F/ | G F E D | C4 |]'));
    expect(parts.line).toBe('C4q D4q E4q F4q | G4h. E4e F4e | G4q F4q E4q D4q | C4w');
    const endings = abcToTune(abc('|: E | C D E F |1 G4 :|2 C4 |]'));
    expect(endings.line).toBe('E4q | C4q D4q E4q F4q | G4h. E4q | C4q D4q E4q F4q | C4w');
  });

  it('keeps a pickup leading into its measure when nothing before it can give up the time', () => {
    // No note is ever dropped to make room, so the pickup gets a measure of its own, with the rest in front.
    const t = abcToTune(abc('|: E | C D E F | G F E D :|'));
    expect(t.line).toBe('E4q | C4q D4q E4q F4q | G4q F4q E4q D4q | rh. E4q | C4q D4q E4q F4q | G4q F4q E4q D4q');
    expect(t.warnings).toEqual(['Measure 4 was too short for 4/4, so a rest was added to fill it.']);
    // A short measure that is not a pickup is filled at its end, as before.
    expect(abcToTune(abc('C D E F | G F E | C4 |')).line).toBe('C4q D4q E4q F4q | G4q F4q E4q rq | C4w');
  });

  it('mends measures that do not add up, and says which', () => {
    const t = abcToTune(abc('C D E F | C D E | C D E F G | C D E F C D E F | C D E F G G G | C4 |]'));
    expect(t.line.split(' | ')).toEqual([
      'C4q D4q E4q F4q',
      // A beat short: filled with a rest.
      'C4q D4q E4q rq',
      // A beat over: cut.
      'C4q D4q E4q F4q',
      // Two measures with no bar line between them.
      'C4q D4q E4q F4q',
      'C4q D4q E4q F4q',
      // Nearly two measures: split, and the second filled.
      'C4q D4q E4q F4q',
      'G4q G4q G4q rq',
      'C4w',
    ]);
    expect(t.warnings).toEqual([
      'Measure 2 was too short for 4/4, so a rest was added to fill it.',
      'Measure 3 was too long for 4/4, so its last notes were cut.',
      'Measure 4 held more than one measure of 4/4, so bar lines were added.',
      'Measure 6 was too long for 4/4, so it was split and a rest was added to fill what was left.',
    ]);
    expect(score(t).measureCount).toBe(8);
  });

  it('ties a note that runs over a bar line it had to add', () => {
    const t = abcToTune(abc('C2 D4 E2 | C4 |'));
    expect(t.line).toBe('C4h D4h~ | D4h E4h | C4w');
    expect(heard(t)).toEqual(['C4 2', 'D4 4', 'E4 2', 'C4 4']);
  });

  it('keeps the first meter when the meter changes, and says so once', () => {
    const t = abcToTune(abc('C D E F | [M:3/4] C D E | C D E | [M:4/4] C D E F |'));
    expect(t.time).toEqual([4, 4]);
    expect(t.line).toBe('C4q D4q E4q F4q | C4q D4q E4q rq | C4q D4q E4q rq | C4q D4q E4q F4q');
    expect(t.warnings).toEqual(['The meter changes to 3/4 part way through. The app keeps one meter for a tune, so those measures were fitted to 4/4.']);
    expect(() => score(t)).not.toThrow();
  });

  it('follows a change of unit length', () => {
    expect(abcToTune(abc('C D E F | [L:1/8] C2 DE F2 G2 |\nL:1/2\nC2 |')).line).toBe('C4q D4q E4q F4q | C4q D4e E4e F4q G4q | C4w');
  });

  it('keeps only the first of several voices', () => {
    const t = abcToTune(abc('V:1\nC D E F |\nV:2\nE, F, G, A, |\nV:1\nG F E D |\nV:2\nC,4 |'));
    expect(t.line).toBe('C4q D4q E4q F4q | G4q F4q E4q D4q');
    expect(t.warnings).toEqual(['The tune has more than one voice. Only the first was kept.']);
    const inline = abcToTune(abc('[V:T] C D E F | [V:B] E, F, G, A, |\n[V:T] G F E D | [V:B] C,4 |', 'M:4/4\nL:1/4\nV:T\nV:B\nK:C'));
    expect(inline.line).toBe('C4q D4q E4q F4q | G4q F4q E4q D4q');
    // A second voice can also be written into a bar, after an ampersand.
    const over = abcToTune(abc('C D E F & E,4 | G F E D |'));
    expect(over.line).toBe('C4q D4q E4q F4q | G4q F4q E4q D4q');
    expect(over.warnings).toEqual(['The tune has more than one voice. Only the first was kept.']);
  });
});

describe('chords written over the notes', () => {
  it('makes a chart, one chord a measure or one entry a beat', () => {
    const t = abcToTune(abc('"G"G2 "D"F2 | "C"E4 | "G"D D D "D7"F | "G"G4 |]'));
    expect(t.chords).toBe('G . D . | C | G . . D7 | G');
    expect(t.warnings).toEqual([]);
    expect(parseChart(t.chords as string, t.time).map((bar) => bar.map((c) => `${c.symbol} ${c.beats}`))).toEqual([['G 2', 'D 2'], ['C 4'], ['G 3', 'D7 1'], ['G 4']]);
    // In six eight there are two counted beats in a measure.
    const jig = abcToTune(abc('"Am"A,3 "G"G,3 | "Am"A,6 |', 'M:6/8\nL:1/8\nK:Am'));
    expect(jig.chords).toBe('Am G | Am');
    expect(() => parseChart(jig.chords as string, jig.time)).not.toThrow();
  });

  it('lets a chord ring on through a measure with none of its own', () => {
    expect(abcToTune(abc('"G"C4 | "C"C4 | C4 | "D"C4 |')).chords).toBe('G | C | C | D');
    // A chart cannot start on nothing, so the first chord is brought forward.
    expect(abcToTune(abc('C2 "G"C2 | "C"C4 | "D"C4 | "G"C4 |')).chords).toBe('G | C | D | G');
  });

  it('follows the repeats', () => {
    expect(abcToTune(abc('|: "G"C4 |1 "D"C4 :|2 "C"C4 |]')).chords).toBe('G | D | G | C');
  });

  it('makes no chart from a few stray chords, and says why', () => {
    const t = abcToTune(abc('"G"C4 | C4 | C4 | C4 |'));
    expect(t.chords).toBeNull();
    expect(t.warnings).toEqual(['Chord names were found in only 1 of 4 measures, so no chord chart was made.']);
    expect(abcToTune(abc('C4 | D4 |')).chords).toBeNull();
    expect(abcToTune(abc('C4 | D4 |')).warnings).toEqual([]);
  });

  it('writes chords in the forms the app has shapes for', () => {
    const t = abcToTune(abc('"D/F#"C4 | "G9"C4 | "Amin"C4 | "Emi7"C4 | "CM7"C4 | "(D)"C4 |'));
    expect(t.chords).toBe('D | G7 | Am | Em7 | Cmaj7 | D');
    expect(t.warnings).toEqual(['Some chords were written in a simpler form that the app has a shape for: D/F# as D and G9 as G7.']);
    const none = abcToTune(abc('"Bb"C4 | "F"C4 | "Gm"C4 | "F"C4 |'));
    expect(none.chords).toBeNull();
    expect(none.warnings).toEqual(['The app has no shape for the chords Bb and Gm, so no chord chart was made.']);
  });

  it('does not take other quoted text for chords', () => {
    const t = abcToTune(abc('"^slowly"C4 | "_dim."C4 | "Fine"C4 | "<("C4 | "@1,2 x"C4 | "Chorus"C4 |'));
    expect(t.chords).toBeNull();
    expect(t.warnings).toEqual([]);
    expect(score(t).measureCount).toBe(6);
  });

  it('moves the chords with the tune', () => {
    const up = abcToTune(abc('"G"G4 | "D"F4 | "Em"E4 | "C"E4 |', 'M:4/4\nL:1/4\nK:G'), { transpose: 2 });
    expect(up.chords).toBe('A | E | F#m | D');
    expect(letters(up)).toBe('A G# F# F#');
    // Down a tone lands in F, where the fourth chord is B flat, which the app has no shape for.
    const down = abcToTune(abc('"G"G4 | "D"F4 | "Em"E4 | "C"c4 |', 'M:4/4\nL:1/4\nK:G'), { transpose: -2 });
    expect(letters(down)).toBe('F E D Bb');
    expect(down.chords).toBeNull();
    expect(down.warnings.join(' ')).toMatch(/no shape for the chord Bb/);
  });
});

describe('fitting a tune to the guitar', () => {
  it('leaves a tune that sits in the first position where it is', () => {
    const t = abcToTune(abc('E,, G,, C, E, | G, C E ^G |'));
    expect(t.transposed).toBe(0);
    expect(t.line).toBe('E2q G2q C3q E3q | G3q C4q E4q G#4q');
    expect(t.warnings).toEqual([]);
  });

  it('moves a tune by octaves to where most of it can be played, and as high as that allows', () => {
    // Up here only half the notes are in reach. Two octaves down they all are.
    const high = abcToTune(abc("c d e f | g a b c' |"));
    expect(high.transposed).toBe(-24);
    expect(high.line).toBe('C3q D3q E3q F3q | G3q A3q B3q C4q');
    // Low enough to fit one or two octaves up: the higher wins.
    const low = abcToTune(abc('C,, D,, E,, F,, | G,, F,, E,, D,, |'));
    expect(low.transposed).toBe(24);
    expect(low.line).toBe('C4q D4q E4q F4q | G4q F4q E4q D4q');
    for (const t of [high, low]) expect(t.warnings).toEqual([]);
  });

  it('moves a tune by a number of semitones, and then by octaves', () => {
    const t = abcToTune(abc('C D E F | G4 |'), { transpose: 5 });
    // Up a fourth is F major, and from there an octave down brings every note into reach.
    expect(t.transposed).toBe(-7);
    expect(t.line).toBe('F3q G3q A3q Bb3q | C4w');
    expect(abcToTune(abc('C D E F | G4 |'), { transpose: 12 }).transposed).toBe(0);
    expect(abcToTune(abc('C D E F | G4 |'), { transpose: 'fit' }).transposed).toBe(0);
    // Up a tone the top note is an A, so the whole tune goes down an octave to bring it into reach.
    const tone = abcToTune(abc('C D E F | G4 |'), { transpose: 2 });
    expect(tone.transposed).toBe(-10);
    expect(tone.line).toBe('D3q E3q F#3q G3q | A3w');
    // A move of more than an octave comes to the same place.
    expect(abcToTune(abc('C D E F | G4 |'), { transpose: 26 }).line).toBe(tone.line);
    expect(abcToTune(abc('C D E F | G4 |'), { transpose: -22 }).transposed).toBe(-10);
  });

  it('gives the first string to notes above the first position, and counts those above the fifth fret', () => {
    const t = abcToTune(abc("E,, E,, E, E | A e e'2 |"));
    expect(t.transposed).toBe(0);
    // The top e is beyond the fifteenth fret, so it comes down an octave.
    expect(t.line).toBe('E2q E2q E3q E4q | A4q@1 E5q@1 E5h@1');
    expect(t.warnings).toEqual(['1 note was too high for the guitar and was moved down an octave.', '2 notes sit above the fifth fret of the first string.']);
    const places = score(t).events.map((e) => (e.kind === 'note' ? `${e.place.string}:${e.place.fret}` : ''));
    expect(places).toEqual(['6:0', '6:0', '4:2', '1:0', '1:5', '1:12', '1:12']);
  });

  it('would sooner go up the first string than move notes out of the tune', () => {
    // Two octaves down, five of these notes are in the first position but the two low ones fall off the guitar.
    // One octave down nothing has to be moved by itself, at the cost of four notes on the first string.
    const t = abcToTune(abc('D D A2 | a a a b |'));
    expect(t.transposed).toBe(-12);
    expect(t.line).toBe('D3q D3q A3h | A4q@1 A4q@1 A4q@1 B4q@1');
    expect(t.warnings).toEqual(['1 note sits above the fifth fret of the first string.']);
  });

  it('brings a note below the guitar up an octave', () => {
    const t = abcToTune(abc('E,,, C D E | F G F E |'));
    expect(t.transposed).toBe(0);
    expect(t.line).toBe('E2q C4q D4q E4q | F4q G4q F4q E4q');
    expect(t.warnings).toEqual(['1 note was too low for the guitar and was moved up an octave.']);
  });

  it('counts a tied note above the fifth fret once', () => {
    const t = abcToTune(abc('E,, E,, E, e- | e4 |'));
    expect(t.transposed).toBe(0);
    expect(t.line).toBe('E2q E2q E3q E5q@1~ | E5w@1');
    expect(t.warnings).toEqual(['1 note sits above the fifth fret of the first string.']);
  });
});

describe('text that is not a tune', () => {
  const NOT_ABC = 'This does not look like ABC notation, so nothing was imported.';

  it('returns an empty line and says so', () => {
    for (const text of ['', '   \n\n  ', 'Hello, this is not a tune at all.', 'Twinkle twinkle little star, how I wonder what you are', 'Let it be', 'Penny Lane', '{"title": "a song", "notes": [1, 2, 3]}', '<?xml version="1.0"?><score-partwise></score-partwise>', '12345 67890']) {
      const t = abcToTune(text);
      expect(t.line, text).toBe('');
      expect(t.warnings, text).toEqual([NOT_ABC]);
      expect(t.time).toEqual([4, 4]);
      expect(t.pickup).toBe(0);
      expect(t.chords).toBeNull();
      expect(t.transposed).toBe(0);
    }
  });

  it('says when a tune has a header and no notes', () => {
    const t = abcToTune('X:1\nT:Nothing yet\nM:3/4\nK:G\n');
    expect(t.line).toBe('');
    expect(t.title).toBe('Nothing yet');
    expect(t.warnings).toEqual(['The tune has no notes.']);
  });

  it('reads bare notes with no header at all', () => {
    const t = abcToTune('CDEF GFED | C8 |');
    expect(t.line).toBe('C4e D4e E4e F4e G4e F4e E4e D4e | C4w');
    expect(t.warnings.join(' ')).toMatch(/no key/);
  });

  it('names characters it does not know', () => {
    const t = abcToTune(abc('C D # E F ? | G4 |'));
    expect(t.line).toBe('C4q D4q E4q F4q | G4w');
    expect(t.warnings).toEqual(['Some characters were not understood and were skipped: # ?']);
  });

  it('does not throw on anything, and never writes a measure the app would refuse', () => {
    const check = (text: string) => {
      const t = abcToTune(text);
      if (t.line === '') return;
      expect(() => score(t), text).not.toThrow();
      for (const bar of t.line.split('|')) expect(bar.trim(), text).not.toBe('');
      if (t.chords !== null) expect(parseChart(t.chords, t.time), text).toHaveLength(score(t).measureCount - (t.pickup > 0 ? 1 : 0));
    };
    expect(() => abcToTune(undefined as unknown as string)).not.toThrow();
    expect(() => abcToTune(null as unknown as string, null as unknown as object)).not.toThrow();
    expect(() => abcToTune(42 as unknown as string)).not.toThrow();

    const rnd = mulberry32(20240607);
    const pick = <T>(list: readonly T[]): T => list[Math.floor(rnd() * list.length)];
    // Random strings in the letters and signs of ABC, some of them with a header.
    const signs = 'CDEFGABcdefgabzZx|||:::[]()123468/<>-^_=,\'"{}!+.~ \n\\%&TMHuvKLQXV'.split('');
    const heads = ['', 'X:1\nK:C\n', 'X:1\nM:6/8\nL:1/8\nK:Gm\n', 'M:3/4\nK:D\n', 'X:1\nM:C|\nL:1/16\nQ:1/4=100\nK:Bb\n', 'X:1\nM:7/8\nK:Ador\n', 'X:1\nM:2/4\nL:1/32\nK:F#m\n'];
    for (let n = 0; n < 400; n++) {
      let text = pick(heads);
      const length = 1 + Math.floor(rnd() * 80);
      for (let k = 0; k < length; k++) text += pick(signs);
      check(text);
    }
    // Real tunes with a few characters lost, doubled or swapped for others.
    const tunes = [GREENSLEEVES, SCARBOROUGH_FAIR, AMAZING_GRACE, DROWSY_MAGGIE, FRERE_JACQUES];
    for (let n = 0; n < 400; n++) {
      const chars = pick(tunes).split('');
      const slips = 1 + Math.floor(rnd() * 6);
      for (let k = 0; k < slips; k++) {
        const at = Math.floor(rnd() * chars.length);
        const what = rnd();
        if (what < 0.34) chars.splice(at, 1);
        else if (what < 0.67) chars.splice(at, 0, chars[at]);
        else chars[at] = pick(signs);
      }
      check(chars.join(''));
    }
    for (const opts of [{ transpose: 3 }, { transpose: -100 }, { transpose: NaN }, { repeats: false }, { transpose: 1e9 }]) {
      for (const tune of tunes) {
        const t = abcToTune(tune, opts);
        expect(() => score(t)).not.toThrow();
      }
    }
  });
});
