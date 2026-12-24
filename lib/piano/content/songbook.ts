import { PIECES } from './pieces';
import type { Piece, Shelf } from './types';

/**
 * The songbook: music a learner chooses for themselves. Everything in it is
 * in the public domain everywhere, traditional, or written for this course.
 *
 * The famous pieces are arranged for a learner, and say so where they leave
 * the original. Their notes were checked against editions in the public
 * domain as typeset by the Mutopia Project (mutopiaproject.org) and against
 * the scores printed in Wikipedia's articles. The fingering is this course's.
 */

export const SHELVES: Array<{ id: Shelf; title: string; note: string }> = [
  { id: 'moments', title: 'In one sitting', note: 'Famous moments, short enough to learn today.' },
  { id: 'classics', title: 'The famous ones', note: 'Pieces nearly everyone knows by ear, set out so that a learner can play them.' },
  { id: 'songs', title: 'Old songs the charts borrowed', note: 'Traditional songs that rock and folk records made famous.' },
  { id: 'today', title: 'In the sound of today', note: 'Written for this course, in the styles of film music, pop and the blues.' },
  { id: 'winter', title: 'For the winter', note: 'Music for the dark end of the year.' },
];

/** Measures a to b of a hand, counted from 1, as written. */
function bars(text: string, a: number, b: number): string {
  return text
    .split('|')
    .map((m) => m.trim())
    .slice(a - 1, b)
    .join(' | ');
}

function join(...parts: string[]): string {
  return parts.join(' | ');
}

/** A token played n times in a row. A fingering is kept on the first only. */
function x(token: string, n: number): string {
  const plain = token.replace(/:[1-5]+/, '');
  return [token, ...Array.from({ length: n - 1 }, () => plain)].join(' ');
}

/** A measure played n times. A fingering is kept on the first only. */
function rep(measure: string, n: number): string {
  const plain = measure.replace(/:[1-5]+/g, '');
  return [measure, ...Array.from({ length: n - 1 }, () => plain)].join(' | ');
}

function course(id: string): Piece {
  const p = PIECES.find((x) => x.id === id);
  if (!p) throw new Error(`No course piece ${id}`);
  return p;
}

// ------------------------------------------------------------ Moonlight Sonata
// Beethoven, Sonata Op. 27 No. 2, first movement, measures 1 to 15.
// Left as written, except: the short melody note that follows a dotted note is played with the last note of
// its triplet, where Beethoven has it a moment after. In measure 8 the thumb's A is left out under the
// melody's B, which would need a hand that spans a ninth. Part two ends on the B minor it arrives at.
// The right hand has two lines, as in the original: the tune, and the triplets under it. Where the tune's E
// in measure 9 is also in the triplet, it is held until the triplet strikes it again.

const MOON_1_RH = 'xw | xw | xw | xw | xh. G#4qt:5 G#4et | G#4h.:5 G#4qt G#4et | G#4h:5 A4h:5 | G#4h:5 F#4q:4 B4q:5 | E4qt:3 xet xh.';
const MOON_1_RH2 = [
  'G#3et:1 C#4et:2 E4et:3 G#3et C#4et E4et G#3et C#4et E4et G#3et C#4et E4et',
  'G#3et C#4et E4et G#3et C#4et E4et G#3et C#4et E4et G#3et C#4et E4et',
  'A3et:1 C#4et:2 E4et:3 A3et C#4et E4et A3et:1 D4et:2 F#4et:4 A3et D4et F#4et',
  'G#3et:1 B#3et:2 F#4et:5 G#3et:1 C#4et:2 E4et:4 G#3et:1 C#4et:2 D#4et:3 F#3et:1 B#3et:2 D#4et:4',
  'E3et:1 G#3et:2 C#4et:4 G#3et:1 C#4et:2 E4et:3 G#3et C#4et E4et G#3et C#4et E4et',
  'G#3et:1 D#4et:2 F#4et:3 G#3et D#4et F#4et G#3et D#4et F#4et G#3et D#4et F#4et',
  'G#3et:1 C#4et:2 E4et:3 G#3et C#4et E4et A3et:1 C#4et:2 F#4et:4 A3et C#4et F#4et',
  'G#3et:1 B3et:2 E4et:3 G#3et B3et E4et A3et:1 B3et:2 D#4et:3 xet B3et:1 D#4et:3',
  'G#3et:1 B3et:2 E4et G#3et:1 B3et:2 E4et:3 G#3et B3et E4et G#3et B3et E4et',
].join(' | ');
const MOON_1_LH = 'C#2+C#3w:51 | B1+B2w | A1+A2h F#1+F#2h | G#1+G#2h G#1+G#2h | C#2+G#2+C#3w:521 | B#1+G#2+B#2w:521 | C#2+C#3h:51 F#1+F#2h | B1+B2h B1+B2h | E2+E3w';

const MOON_2_RH = 'xh. G4qt:5 G4et | G4h.:5 G4qt G4et | G4h.:5 F#4q:5 | F#4h:5 G4q:5 E4q:5 | F#4h:5 F#4h | xh B3+D4+F#4h:124';
const MOON_2_RH2 = [
  'G3et:1 B3et:2 E4et:3 G3et B3et E4et G3et B3et E4et G3et B3et E4et',
  'G3et:1 B3et:2 F4et:3 G3et B3et F4et G3et B3et F4et G3et B3et F4et',
  'G3et:1 C4et:2 E4et:3 G3et:1 B3et:2 E4et:3 G3et:1 C#4et:2 E4et:3 F#3et:1 C#4et:2 E4et:3',
  'F#3et:1 B3et:2 D4et:3 F#3et B3et D4et G3et:1 B3et:2 C#4et:3 E3et:1 B3et:2 C#4et:3',
  'F#3et:1 B3et:2 D4et:3 F#3et B3et D4et F#3et:1 A#3et:2 C#4et:3 F#3et A#3et C#4et',
  'B3et:1 D4et:2 F#4et:4 B3et D4et F#4et xh',
].join(' | ');
const MOON_2_LH = 'E2+E3w:51 | D2+D3w | C2+C3q B1+B2q A#1+A#2h | B1+B2h:51 E2q:2 G2q:1 | F#2h:2 F#1+F#2h:51 | B1+B2w:51';

// Changed with the harmony, and with every step of the bass.
const MOON_1_PEDAL = 'w | w | h h | q q q q | w | w | h h | h h | w';
const MOON_2_PEDAL = 'w | w | q q q q | h q q | h h | w';

const MOON_NEEDS = ['minor-keys', 'pedal', 'broken-chords'];

// ------------------------------------------------------------------ Für Elise
// Beethoven, WoO 59, the first section, measures 9 to 23 of it. Where the two hands pass the E and the
// D sharp between them, high in the treble, the right hand plays them all here.

const ELISE = course('fur-elise');
const ELISE_2_RH =
  'A4e:1 rs B4s:2 C5s:3 D5s:4 | E5e.:5 G4s:1 F5s:5 E5s:4 | D5e.:4 F4s:1 E5s:5 D5s:4 | C5e.:3 E4s:1 D5s:4 C5s:3 | B4e:2 rs E4s:1 E5s:5 E4s:1 | E5s:5 E5s:1 E6s:5 D#5s:4 E5s:5 D#5s:4 | E5s:5 D#5s:4 E5s:5 D#5s:4 E5s:5 D#5s:4 | E5s:5 D#5s:4 E5s:5 B4s:2 D5s:4 C5s:3 | A4e:1 rs C4s:1 E4s:2 A4s:4 | B4e:5 rs E4s:1 G#4s:3 B4s:4 | C5e:5 rs E4s:1 E5s:5 D#5s:4 | E5s:5 D#5s:4 E5s:5 B4s:2 D5s:4 C5s:3 | A4e:1 rs C4s:1 E4s:2 A4s:4 | B4e:5 rs E4s:1 C5s:4 B4s:3 | A4q:2 re';
const ELISE_2_LH =
  'A2s:5 E3s:2 A3s:1 rs re | C3s:5 G3s:2 C4s:1 rs re | G2s:5 G3s:2 B3s:1 rs re | A2s:5 E3s:2 A3s:1 rs re | E2s:5 E3s:2 E4s:1 rs re | rq. | rq. | rq. | A2s:5 E3s:2 A3s:1 rs re | E2s:5 E3s:1 G#3s:2 rs re | A2s:5 E3s:2 A3s:1 rs re | rq. | A2s:5 E3s:2 A3s:1 rs re | E2s:5 E3s:1 G#3s:2 rs re | A2s:5 E3s:2 A3e:1 re';

// Down where the hands spread a chord, and up where the tune turns on two neighbouring keys.
const ELISE_2_PEDAL = 'e. re. | q re | q re | q re | q. | rq. | rq. | rq. | q. | q. | q re | rq. | q. | q re | q re';

// ------------------------------------------------------- Chopin, Prelude in E minor
// Op. 28 No. 4, complete. The two grace notes and the turn are left out. Nothing else is changed.
// The first half, on its own, ends by holding its last note where the original runs on into the second.

const CHOPIN_RH_A =
  'B3e.:1 B4s:4 | B4h.:4 C5q:5 | B4h. C5q | B4h. C5q | B4h. Bb4q:3 | A4h.:3 B4q:4 | A4h.:3 B4q | A4h.:3 B4e.:4 A4s:3 | A4h.:3 G#4q:2~ | G#4q:2 A4e:3 B4e:4 D5e:5 C5e:4 E4e:1 A4e:4 | F#4h.:2 A4q:4 | F#4h.:2 A4q:4';
const CHOPIN_LH_A = [
  'rq',
  x('G3+B3+E4e:531', 8),
  `${x('F#3+A3+E4e:531', 4)} ${x('F#3+A3+D#4e', 4)}`,
  `${x('F3+A3+D#4e:531', 4)} ${x('F3+A3+D4e', 2)} ${x('F3+G#3+D4e', 2)}`,
  `${x('E3+G#3+D4e:531', 4)} ${x('E3+G3+D4e', 2)} ${x('E3+G3+C#4e', 2)}`,
  `${x('E3+G3+C4e:531', 4)} ${x('E3+F#3+C4e:541', 4)}`,
  `${x('E3+F#3+C4e:541', 4)} ${x('D#3+F#3+C4e:531', 4)}`,
  x('D3+F#3+C4e:531', 8),
  `${x('D3+F3+C4e:531', 4)} ${x('D3+F3+B3e', 4)}`,
  `${x('C3+E3+B3e:531', 2)} ${x('C3+E3+A3e', 6)}`,
  `${x('B2+E3+A3e:531', 2)} ${x('B2+D#3+A3e', 2)} ${x('C3+E3+A3e', 4)}`,
  `${x('B2+D#3+A3e:531', 4)} ${x('C3+E3+A3e', 4)}`,
].join(' | ');
// Measure 12 as it leads back into the opening, and as it ends the first half on its own.
const CHOPIN_12_RH = 'G4e:5 F#4e:4 C4e:2 B3e:1 D#4e:2 F#4e:4 D5et:5 C5et:4 B4et:3';
const CHOPIN_12_RH_END = 'G4e:5 F#4e:4 C4e:2 B3e:1 D#4e:2 F#4q.:4';
const CHOPIN_12_LH = 'B2+D#3+A3q:531 rq rh';
const CHOPIN_RH_B =
  'B4h.:4 C5q:5 | B4h. C5q | B4h. C5q | B4e.:4 A#4s:3 A#4q G##5q:5 F#5e.:4 E5s:3 | E5e:3 D#5e:2 C6e:5 D#5e:2 D#5e E5e:3 G5e:5 B4e:1 | D5e:3 C5e:2 E5et:5 E4et:1 A4et:3 F#4q.:2 A4e:4 | F#4h.:2 A4q:4 | F#4h.:2~ F#4e. E4s:1 | E4h.:1 F#4q:2 | E4h. F#4q | E4h:1 rh | E3+F#3+B3+E4h:1245 D#3+F#3+B3+D#4h:1245';
const CHOPIN_LH_B = [
  x('G3+B3+E4e:531', 8),
  `${x('F#3+A3+E4e:531', 4)} ${x('F3+A3+D#4e', 4)}`,
  `${x('F3+G#3+D#4e:531', 2)} ${x('F3+G#3+D4e', 2)} ${x('E3+G#3+D4e', 4)}`,
  `${x('E3+G3+D4e:531', 2)} ${x('E3+G3+C#4e', 2)} ${x('C#3+E3+A#3e', 2)} ${x('C3+E3+A3e', 2)}`,
  `B1+B2e:51 ${x('A3+C4+F#4+A4e:5321', 3)} G3+B3+D#4+F#4e:5321 ${x('G3+B3+E4e:531', 3)}`,
  `${x('A3+C4+E4e:531', 2)} A2e:5 E3+F#3+C4e:541 ${x('B2+E3+B3e:531', 2)} ${x('C3+E3+A3e', 2)}`,
  `${x('B2+E3+B3e:531', 4)} ${x('C3+E3+A3e', 4)}`,
  `${x('B2+E3+B3e:531', 4)} ${x('B2+D#3+B3e', 2)} ${x('B2+D#3+A3e', 2)}`,
  `${x('C3+G3e:51', 4)} ${x('C3+Bb3e', 2)} ${x('C3+E3+A3e:531', 2)}`,
  `${x('B2+E3+A3e:531', 2)} ${x('B2+E3+G#3e', 2)} ${x('B2+E3+G3e', 4)}`,
  'Bb2+C3+G3h:541 rh',
  'B1+B2h:51 B1+F#2+B2h:521',
].join(' | ');
// Changed with every change in the left hand's chords, and let up where the right hand is alone.
const CHOPIN_PEDAL_A = 'rq | w | h h | h q q | h q q | h h | h h | w | h h | q h. | q q h | h h';
const CHOPIN_PEDAL_12 = 'q rq rh';
const CHOPIN_PEDAL_B = 'w | h h | q q h | q q q q | h e q. | q q q q | h h | h q q | h q q | q q h | h rh | h h';

const CHOPIN_NEEDS = ['minor-keys', 'pedal', 'accidentals'];

// ------------------------------------------------------------- Clair de lune
// Debussy, Suite bergamasque, third movement, measures 1 to 9. Debussy writes four lines here, two to a
// hand. From measure 5 this arrangement gives the right hand the tune alone and gathers the three lines
// under it into left hand chords. The notes are his. A held note that he ties under a moving one is left
// to the pedal. The ninth measure is where his tune begins again, and here it is held as an ending.

const CLAIR_RH =
  'rq F5+Ab5e:35~ F5+Ab5q. Db5+F5q.:24~ | Db5+F5e C5+Eb5e:13 Db5+F5e:24 C5+Eb5h.:13~ | C5+Eb5e Bb4+Db5e:13 C5+Eb5e:24 Bb4+Db5e.:13 F5e.:5~ F5e. Db5e.:3~ | Db5e Ab4+C5e:13 Bb4+Db5e:24 Ab4+C5h.:13~ | C5e Bb4e:2 C5e:3 Bb4e:2 Eb5e:5 Bb4e:2 Ab4e:1 Bb4e:2 Ab4e:1~ | Ab4e Gb4e:2 Ab4e:3 Gb4q.:2 F4q.:1~ | F4e F4e:1 Gb4e:2 F4e:1 Bb4e:4 F4e:1 Eb4e:2 F4e:1 Eb4e:2~ | Eb4e Db4e:1 Eb4e:2 Db4q.:1 C4q.:2 | rq. F5+Ab5q.:35~ F5+Ab5q.';
const CLAIR_LH =
  're F4+Ab4q:31~ F4+Ab4h. | Gb4+Bbb4h.:21~ Gb4+Bbb4q. | F4+Ab4h.:31~ F4+Ab4q. | Eb4+Gb4h.:31~ Eb4+Gb4q. | Db4+Eb4+Gb4h.:431 C4+Eb4+Gb4q.:531 | Bb3+Db4+Eb4h.:521 A3+C4+Eb4q.:531 | Ab3+Bb3+Db4h.:531~ Gb3+Bb3+Db4q. | F3+Ab3+Bb3h.:521 Eb3+Gb3+Ab3e.:521 Ab2e.:2~ | Db2+Ab2e:52 F3+Ab3e:21 F4+Ab4h:31~ F4+Ab4q.';

// -------------------------------------------------------------- The Entertainer
// Scott Joplin, 1902: the introduction and the first strain. Joplin doubles the tune in octaves and fills
// the chords. Here the right hand has the tune as single notes, the lower of each pair, and the left hand's
// bass notes are single too. Every note played is one of his. The last measure is an ending made for this.

const ENT_A_RH = 'E4s:1 C5e:5 E4s:1 C5e:5 E4s:1 C5s:5~';
const ENT_B_RH = 'C5q~ C5s C5s:1 D5s:2 D#5s:3';
const ENT_C_RH = 'E5s:4 C5s:2 D5s:3 E5e:4 B4s:1 D5e:3';
const ENT_A_LH = 'C3e:5 E3+G3+C4e:421 G2e:5 G3+Bb3+C4e:321';
const ENT_B_LH = 'F2e:5 A3+C4e:21 E2e:5 G3+C4e:21';
const ENT_C_LH = 'G2e:5 E3+G3+C4e:421 G2e:5 F3+G3+B3e:421';
const ENT_RH = [
  'D6s:3 E6s:4 C6s:2 A5e:1 B5s:2 G5e:1',
  'D5s:3 E5s:4 C5s:2 A4e:1 B4s:2 G4e:1',
  'D4s:2 E4s:3 C4s:1 rs rq',
  'rq B4+D5+G5e:135 D4s:1 D#4s:2',
  ENT_A_RH,
  ENT_B_RH,
  ENT_C_RH,
  'C5q.:2 D4s:1 D#4s:2',
  ENT_A_RH,
  'C5q. A4s:3 G4s:2',
  'F#4s:1 A4s:2 C5s:3 E5e:5 D5s:4 C5s:3 A4s:1',
  'D5q.:4 D4s:1 D#4s:2',
  ENT_A_RH,
  ENT_B_RH,
  ENT_C_RH,
  'C5q.:2 C5s:1 D5s:2',
  'E5s:3 C5s:1 D5s:2 E5e:3 C5s:1 D5s:2 C5s:1',
  'E5s:3 C5s:1 D5s:2 E5e:3 C5s:1 D5s:2 C5s:1',
  'E5s:3 C5s:1 D5s:2 E5e:4 B4s:1 D5e:3',
  'E4+G4+C5h:135',
].join(' | ');
const ENT_LH = [
  'rh',
  'rh',
  're. A3e:2 B3s:1 A3s:2 G#3s:3',
  'G3e:1 re G2e:5 G3+B3e:31',
  ENT_A_LH,
  ENT_B_LH,
  ENT_C_LH,
  'C3e:5 E3+G3+C4e:421 E3+G3+C4e G3+B3e:21',
  ENT_A_LH,
  'F2e:5 A3+C4e:21 E2e:4 D#2e:5',
  'D2e:5 F#3+A3+C4e:421 D3e:5 F#3+A3+C4e:421',
  'G3+B3e:21 G2e:5 A2e:4 B2e:3',
  ENT_A_LH,
  ENT_B_LH,
  ENT_C_LH,
  'C3e:5 E3+G3+C4e:421 G3+C4+E4e:421 re',
  'C3e:5 G3+C4+E4e:421 Bb2e:5 G3+C4+E4e:421',
  'A2e:5 A3+C4+F4e:421 Ab2e:5 Ab3+C4+F4e:421',
  'G2e:5 G3+C4+E4e:421 G2e:5 G3+B3e:21',
  'C3e:1 G2e:2 C2q:5',
].join(' | ');

// ------------------------------------------------------------ Rondo alla Turca
// Mozart, Sonata K. 331, third movement, the first section: its measures 1 to 24 with their pickups.
// The grace notes in measures 5 to 7 and the trill in measure 23 are left out. Nothing else is changed.

const TURCA_1_RH =
  'B4s:4 A4s:3 G#4s:2 A4s:1 | C5e:3 re D5s:3 C5s:2 B4s:1 C5s:2 | E5e:4 re F5s:4 E5s:3 D#5s:2 E5s:1 | B5s:4 A5s:3 G#5s:2 A5s:1 B5s:4 A5s:3 G#5s:2 A5s:1 | C6q:3 A5e:2 C6e:4 | B5e:5 F#5+A5e:24 E5+G5e:13 F#5+A5e:24 | B5e:5 F#5+A5e E5+G5e F#5+A5e | B5e:5 F#5+A5e:24 E5+G5e:13 D#5+F#5e:12 | E5q:1';
const TURCA_1_LH =
  'rq | A3e:5 C4+E4e:31 C4+E4e C4+E4e | A3e C4+E4e C4+E4e C4+E4e | A3e C4+E4e A3e C4+E4e | A3e C4+E4e C4+E4e C4+E4e | E3e:5 B3+E4e:21 B3+E4e B3+E4e | E3e B3+E4e B3+E4e B3+E4e | E3e:5 B3+E4e:21 B2e:5 B3e:1 | E3q:2';
const TURCA_2_RH =
  'C5+E5e:13 D5+F5e:24 | E5+G5e:35 E5+G5e A5s:5 G5s:4 F5s:3 E5s:2 | B4+D5e:13 G4e:1 C5+E5e:13 D5+F5e:24 | E5+G5e:35 E5+G5e A5s:5 G5s:4 F5s:3 E5s:2 | B4+D5q:13 A4+C5e:13 B4+D5e:24 | C5+E5e:35 C5+E5e F5s:5 E5s:4 D5s:3 C5s:2 | G#4+B4e:13 E4e:1 A4+C5e:13 B4+D5e:24 | C5+E5e:35 C5+E5e F5s:5 E5s:4 D5s:3 C5s:2 | G#4+B4q:13 B4s:4 A4s:3 G#4s:2 A4s:1 | C5e:3 re D5s:3 C5s:2 B4s:1 C5s:2 | E5e:4 re F5s:4 E5s:3 D#5s:2 E5s:1 | B5s:4 A5s:3 G#5s:2 A5s:1 B5s:4 A5s:3 G#5s:2 A5s:1 | C6e:3 re A5e:1 B5e:2 | C6e:5 B5e:4 A5e:3 G#5e:2 | A5e:3 E5e:1 F5e:2 D5e:1 | C5q:3 B4q:2 | A4q:1';
const TURCA_2_LH =
  'rq | C3e:5 C4e:1 E3e:5 E4e:1 | G3q:2 rq | C3e:5 C4e:1 E3e:5 E4e:1 | G3q:2 rq | A2e:5 A3e:1 C3e:5 C4e:1 | E3q:2 rq | A2e:5 A3e:1 C3e:5 C4e:1 | E3q:2 rq | A3e:5 C4+E4e:31 C4+E4e C4+E4e | A3e C4+E4e C4+E4e C4+E4e | A3e C4+E4e A3e C4+E4e | F3e:5 A3+D#4e:31 A3+D#4e A3+D#4e | E3e:5 A3+E4e:21 D3e:5 F3+B3e:31 | C3e:5 E3+A3e:31 D3e:5 F3+B3e:31 | E3+A3e:52 E3+A3e E3+G#3e:53 E3+G#3e | A2+A3q:51';
const TURCA_NEEDS = ['minor-keys', 'sixteenths', 'accidentals'];

// ----------------------------------------------------------- Mozart, Sonata in C
// K. 545, first movement, measures 1 to 12, as written. The trill in measure 4 is left out.

const K545_RH =
  'C5h:1 E5q:3 G5q:5 | B4q.:1 C5s:2 D5s:3 C5q:2 rq | A5h:4 G5q:3 C6q:5 | G5q:3 F5e:2 E5s:1 F5s:2 E5q:1 rq | A4e:1 B4s:2 C5s:3 D5s:1 E5s:2 F5s:3 G5s:4 A5s:5 G5s:4 F5s:3 E5s:2 D5s:1 C5s:3 B4s:2 A4s:1 | G4e:1 A4s:2 B4s:3 C5s:1 D5s:2 E5s:3 F5s:4 G5s:5 F5s:4 E5s:3 D5s:2 C5s:1 B4s:3 A4s:2 G4s:1 | F4e:1 G4s:2 A4s:3 B4s:1 C5s:2 D5s:3 E5s:4 F5s:5 E5s:4 D5s:3 C5s:2 B4s:1 A4s:3 G4s:2 F4s:1 | E4e:1 F4s:2 G4s:3 A4s:1 B4s:2 C5s:3 D5s:4 E5s:5 D5s:4 C5s:3 B4s:2 A4s:1 G4s:3 F4s:2 E4s:1 | D4e:1 E4s:2 F4s:3 G4s:1 A4s:2 B4s:3 C#5s:4 D5s:5 A4s:1 B4s:2 C#5s:3 D5s:1 E5s:2 F5s:3 G5s:4 | A5s:1 B5s:2 C6s:3 B5s:2 A5s:1 G5s:4 F5s:3 E5s:2 F5s:3 G5s:4 A5s:5 G5s:4 F5s:3 E5s:2 D5s:1 C5s:2 | B4e:1 G5e:5 E5e:3 C5e:1 D5e:2 G5e:5 E5e:3 C5e:1 | D5q:2 B4+D5+G5q:125 G4q:1 rq';
const K545_LH =
  'C4e:5 G4e:1 E4e:3 G4e:1 C4e G4e E4e G4e | D4e:4 G4e:1 F4e:2 G4e:1 C4e:5 G4e:1 E4e:3 G4e:1 | C4e:5 A4e:1 F4e:2 A4e:1 C4e:5 G4e:1 E4e:3 G4e:1 | B3e:5 G4e:1 D4e:3 G4e:1 C4e:5 G4e:1 E4e:3 G4e:1 | F4q:1 rh F3+C4q:51 | E3+C4q:51 rh E3+C4q | D3+C4q:51 rh D3+B3q:51 | C3+C4q:51 rh C3+E3q:53 | F3+A3w:31 | F3q.:4 G3e:3 A3q.:2 F#3e:3 | G2s:5 B2s:3 D3s:2 G3s:1 G2s:5 C3s:3 E3s:2 G3s:1 G2s B2s D3s G3s G2s C3s E3s G3s | G2q:5 G3q:1 G2q:5 rq';

// ------------------------------------------------ In the Hall of the Mountain King
// Grieg, Peer Gynt, Op. 46 No. 4, the theme. Grieg begins it deep in the bass. Here the tune is moved up
// into the right hand and his bass notes into the left hand's reach, and the tune's short notes are
// written as plain eighth notes. The last measure is an ending made for this.

/** The same music an octave higher. */
function up(text: string): string {
  return text.replace(/([A-G](?:##|bb|#|b)?)(\d)/g, (_, name: string, octave: string) => `${name}${Number(octave) + 1}`);
}

const KING_A_RH =
  'B3e:1 C#4e:2 D4e:3 E4e:4 F#4e:5 D4e:3 F#4q:5 | E#4e:4 C#4e:2 E#4q:4 E4e:3 C4e:1 E4q:3 | B3e:1 C#4e:2 D4e:3 E4e:1 F#4e:2 D4e:1 F#4e:2 B4e:5 | A4e:4 F#4e:2 D4e:1 F#4e:2 A4h:4';
const KING_B_RH =
  'F#4e:1 G#4e:2 A#4e:3 B4e:4 C#5e:5 A#4e:3 C#5q:5 | D5e:5 A#4e:2 D5q:5 C#5e:4 A#4e:2 C#5q:4 | F#4e:1 G#4e:2 A#4e:3 B4e:4 C#5e:5 A#4e:3 C#5q:5 | D5e:5 A#4e:2 D5q:5 C#5h:4';
const KING_A_LH = 'B1q:5 F#2q:2 B1q F#2q | B1q F#2q B1q F#2q | B1q F#2q B1q F#2q | D2q:5 A2q:2 D2q A2q';
const KING_B_LH = 'F#2q:5 C#3q:2 F#2q C#3q | D2q:5 A#2q:2 F#2q:5 C#3q:2 | F#2q:5 C#3q:2 F#2q C#3q | D2q:5 A#2q:2 F#2q:5 C#3q:2';

// ---------------------------------------------------------- Carol of the Bells
// Mykola Leontovych's Shchedryk, a song for four part choir, set out for two hands from the choral score.
// The right hand has the sopranos throughout, with the altos where they sing in thirds. The left hand has
// the lower voices: an octave down in measures 5 to 12, where they would land on the right hand's keys,
// and as written after that. Repeated notes in the lower voices are held, the long bass note under the
// ending is left out, and it is played once through, without the choir's repeat.

const BELL = 'Bb4q:3 A4e:2 Bb4e:3 G4q:1';
const BELL_THIRDS = 'Bb4+D5q:24 A4+C5e:13 Bb4+D5e:24 G4+Bb4q:13';
const BELL_LOW = 'Bb3q:2 A3e:3 Bb3e:2 G3q:4';
const BELLS_RH = join(
  rep(BELL, 16),
  rep(BELL_THIRDS, 4),
  'G5q:5 G5e G5e F5e:4 Eb5e:3 | D5q:2 D5e D5e C5e:1 Bb4e:2 | C5q:3 C5e C5e D5e:4 C5e:3 | G4q:1 G4e G4e G4q',
  'D4e:1 E4e:2 F#4e:3 G4e:1 A4e:2 Bb4e:3 | C5e:4 D5e:5 C5q:4 Bb4q:3 | D4e:1 E4e:2 F#4e:3 G4e:1 A4e:2 Bb4e:3 | C5e:4 D5e:5 C5q:4 Bb4q:3',
  rep(BELL, 4),
  'D4+G4h.:14~ | D4+G4h.~ | D4+G4h.',
  'Bb4+D5q:24 A4+C5e:13 Bb4+D5e:24 G4q:1',
);
const BELLS_LH = join(
  rep('rh.', 4),
  'G3h.:1 | F3h.:2 | Eb3h.:3 | D3h.:4',
  'Eb3+G3h.:31 | Bb2+F3h.:51 | C3+Eb3h.:42 | G2+D3h.:51',
  'Eb3+C4h.:51 | G3+D4h.:41 | C4+Eb4h.:21 | G3+D4h.:41',
  'G3+D4h.:41 | G3+E4h.:41 | F4q:1 Eb4q:2 D4q:3 | G4e:1 F4e:2 Eb4q:3 D4q:4',
  rep(BELL_LOW, 8),
  'F3+D4h.:51 | Eb3+C4h.:51 | D3+G3h.:52 | C3+G3h.:51',
  rep(BELL_LOW, 3),
  'rh.',
);

// ------------------------------------------------------------------ First Light
// Written for the course, in the manner of today's film music: four chords and a falling tune.

function rolling(root: string, fifth: string, top: string): string {
  return `${root}e:5 ${fifth}e:2 ${top}e:1 ${fifth}e:2 ${root}e ${fifth}e ${top}e ${fifth}e`;
}
const LIGHT_AM = rolling('A2', 'E3', 'A3');
const LIGHT_F = rolling('F2', 'C3', 'F3');
const LIGHT_C = rolling('C3', 'G3', 'C4');
const LIGHT_G = rolling('G2', 'D3', 'G3');
const LIGHT_RH = [
  'E5q.:5 D5e:4 C5h:3',
  'C5q.:3 B4e:2 A4h:1',
  'G4q.:1 A4e:2 C5q:3 E5q:5',
  'D5h.:4 rq',
  'E5q.:5 D5e:4 C5h:3',
  'C5q.:3 B4e:2 A4q:1 C5q:3',
  'E5q.:5 D5e:4 C5q:3 G4q:1',
  'B4w:3',
  'A5q.:5 G5e:4 E5h:2',
  'F5q.:3 E5e:2 C5h:1',
  'E5q.:3 D5e:2 C5q:1 G5q:5',
  'G5h.:5 D5q:3',
  'E5q.:5 D5e:4 C5h:3',
  'C5q.:3 B4e:2 A4h:1',
  'G4q.:1 A4e:2 C5q:4 B4q:3',
  'A4w:2',
].join(' | ');
const LIGHT_LH = [
  LIGHT_AM, LIGHT_F, LIGHT_C, LIGHT_G,
  LIGHT_AM, LIGHT_F, LIGHT_C, LIGHT_G,
  LIGHT_AM, LIGHT_F, LIGHT_C, LIGHT_G,
  LIGHT_AM, LIGHT_F,
  'C3e:5 G3e:2 C4e:1 G3e:2 G2e:5 D3e:2 G3e:1 D3e:2',
  'A2e:5 E3e:2 A3h.:1',
].join(' | ');

// ------------------------------------------------------------- Left Hand Boogie
// Written for the course, on the traditional boogie bass and the twelve bar blues.

function boogie(a: string, b: string, c: string, d: string, e: string): string {
  return `${a}e:5 ${b}e:3 ${c}e:2 ${d}e:1 ${e}e:2 ${d}e:1 ${c}e:2 ${b}e:3`;
}
const BOOGIE_C = boogie('C3', 'E3', 'G3', 'A3', 'Bb3');
const BOOGIE_F = boogie('F2', 'A2', 'C3', 'D3', 'Eb3');
const BOOGIE_G = boogie('G2', 'B2', 'D3', 'E3', 'F3');
const BOOGIE_RIFF = 'G4e:2 A4e:3 Bb4e:4 A4e:3 G4q:2 E4q:1 | G4q:3 E4q:2 C4h:1';
const BOOGIE_RH = [
  'rq E4+Bb4q:14 rq E4+Bb4q',
  'rq E4+Bb4q rq E4+Bb4q',
  BOOGIE_RIFF,
  'rq Eb4+A4q:14 rq Eb4+A4q',
  'rq Eb4+A4q rq Eb4+A4q',
  BOOGIE_RIFF,
  'rq F4+B4q:14 rq F4+B4q',
  'rq Eb4+A4q:14 rq Eb4+A4q',
  'C5q:5 Bb4q:4 G4q:2 E4q:1',
  'C4q:1 rq E4+G4+C5h:135',
].join(' | ');
const BOOGIE_LH = [
  BOOGIE_C, BOOGIE_C, BOOGIE_C, BOOGIE_C,
  BOOGIE_F, BOOGIE_F, BOOGIE_C, BOOGIE_C,
  BOOGIE_G, BOOGIE_F, BOOGIE_C,
  'C3q:1 rq C2+C3h:51',
].join(' | ');

// ------------------------------------------------------------ In one sitting
// Beethoven, Symphony No. 5, the first five measures, which the orchestra plays in octaves as the two hands do here.
const FIFTH_RH = 're G4e:4 G4e G4e | Eb4h:2 | re F4e:4 F4e F4e | D4h:2~ | D4h';
const FIFTH_LH = 're G3e:2 G3e G3e | Eb3h:4 | re F3e:2 F3e F3e | D3h:4~ | D3h';

// Mozart, Eine kleine Nachtmusik, K. 525, the first four measures: the viola's part in the right hand
// and the cello's in the left. The violins play the same notes higher still.
const NACHT_RH = 'G4q:4 re D4e:1 G4q:4 re D4e:1 | G4e:2 D4e:1 G4e:2 B4e:3 D5q:5 rq | C5q:4 re A4e:2 C5q:4 re A4e:2 | C5e:5 A4e:3 F#4e:2 A4e:3 D4q:1 rq';
const NACHT_LH = 'G3q:3 re D3e:5 G3q:3 re D3e:5 | G3e:3 D3e:5 G3e:3 B3e:2 D4q:1 rq | C4q:1 re A3e:2 C4q:1 re A3e:2 | C4e:1 A3e:2 F#3e:4 A3e:2 D3q:5 rq';

// Bach, Toccata in D minor, BWV 565, the opening. Bach writes it in free time, with long pauses. Here it
// is set in plain measures, the three flourishes in octaves between the hands as he has them. The
// ornament on the first note of each is left out, and the last two chords are gathered under the hands.
const TOCCATA_RH =
  'A5q.:5 G5s:5 F5s:4 E5s:3 D5s:2 C#5e:1 D5q:2 | A4q.:5 E4s:2 F4s:3 C#4e:1 D4q:2 re | A3q.:5 G3s:5 F3s:4 E3s:3 D3s:2 C#3e:1 D3q:2 | rh Bb3+C#4+E4h:124~ | Bb3+C#4+E4h F#3+A3+D4h:125';
const TOCCATA_LH =
  'A4q.:1 G4s:1 F4s:2 E4s:3 D4s:4 C#4e:5 D4q:4 | A3q.:1 E3s:2 F3s:1 C#3e:4 D3q:3 re | A2q.:1 G2s:1 F2s:2 E2s:3 D2s:4 C#2e:5 D2q:4 | D2q:5 rq C#3+E3+G3h:531~ | C#3+E3+G3h D2+D3h:51';

// ------------------------------------------------------------- For the winter
// Auld Lang Syne, the traditional Scottish tune as it is sung now, with plain chords under it.
const SYNE_RH =
  'D4q:1 | G4q.:1 G4e G4q B4q:3 | A4q.:2 G4e:1 A4q:2 B4q:3 | G4q.:1 G4e B4q:3 D5q:5 | E5h.:5 E5q | D5q.:4 B4e:2 B4q G4q:1 | A4q.:2 G4e:1 A4q:2 B4q:3 | G4q.:4 E4e:2 E4q D4q:1 | G4h.:4 E5q:5 | D5q.:4 B4e:2 B4q G4q:1 | A4q.:2 G4e:1 A4q:2 E5q:5 | D5q.:4 B4e:2 B4q D5q:4 | E5h.:5 E5q | D5q.:4 B4e:2 B4q G4q:1 | A4q.:2 G4e:1 A4q:2 B4q:3 | G4q.:4 E4e:2 E4q D4q:1 | G4h.:4';
const SYNE_LH =
  'rq | G2+D3w:51 | D3+A3w:51 | G2+D3w:51 | C3+G3w:51 | G2+D3w | D3+A3w | C3+G3h:51 D3+A3h | G2+D3w | G2+D3w | D3+A3w | G2+D3w | C3+G3w | G2+D3w | D3+A3w | C3+G3h D3+A3h | G2+D3h.';

// Silent Night, Franz Xaver Gruber, 1818, in C, with plain chords under it.
const SILENT_A = 'G4q.:3 A4e:4 G4q:3 | E4h.:1';
const SILENT_B = 'A4h:3 A4q | C5q.:5 B4e:4 A4q:3 | G4q.:2 A4e:3 G4q:2 | E4h.:1';
const SILENT_RH = join(
  SILENT_A,
  'G4q.:3 A4e:4 G4q:3 | E4h.:1',
  'D5h:5 D5q | B4h.:3 | C5h:4 C5q | G4h.:1',
  SILENT_B,
  'A4h:3 A4q | C5q.:5 B4e:4 A4q:3 | G4q.:2 A4e:3 G4q:2 | E4h.:1',
  'D5h:4 D5q | F5q.:5 D5e:3 B4q:1 | C5h.:2 | E5h.:4',
  'C5q:5 G4q:2 E4q:1 | G4q.:4 F4e:3 D4q:2 | C4h.:1~ | C4h.',
);
const SILENT_C = 'C3+G3h.:51';
const SILENT_G = 'G2+D3h.:51';
const SILENT_F = 'F2+C3h.:51';
const SILENT_LH = [
  SILENT_C, SILENT_C, SILENT_C, SILENT_C,
  SILENT_G, SILENT_G, SILENT_C, SILENT_C,
  SILENT_F, SILENT_F, SILENT_C, SILENT_C,
  SILENT_F, SILENT_F, SILENT_C, SILENT_C,
  SILENT_G, SILENT_G, SILENT_C, SILENT_C,
  SILENT_C, SILENT_G, 'C3+G3h.:51~', 'C3+G3h.',
].join(' | ');

export const BOOK: Piece[] = [
  {
    id: 'fifth-opening',
    title: 'Symphony No. 5, the knock at the door',
    composer: 'Ludwig van Beethoven',
    stage: 2,
    key: 'Cm',
    time: [2, 4],
    tempo: 100,
    rh: FIFTH_RH,
    lh: FIFTH_LH,
    tune: null,
    sections: [[1, 5]],
    shelf: 'moments',
    needs: ['hands-together', 'eighth-notes'],
    blurb: 'Four notes nearly everyone knows. Both hands play the same thing, and it takes one sitting to learn.',
    sound: 'Three short knocks and a long one, as if someone were at the door.',
    note: 'Three short notes and a long one, then the same again a step lower. Both hands play the same notes an octave apart, as the whole orchestra does. Hold the long notes for as long as you dare.',
  },
  {
    id: 'nachtmusik-opening',
    title: 'Eine kleine Nachtmusik, the fanfare',
    composer: 'Wolfgang Amadeus Mozart',
    stage: 2,
    key: 'G',
    time: [4, 4],
    tempo: 108,
    rh: NACHT_RH,
    lh: NACHT_LH,
    tune: null,
    sections: [[1, 4]],
    shelf: 'moments',
    needs: ['hands-together', 'eighth-notes'],
    blurb: 'One of the brightest openings in music, four measures long. The hands move together, so it is easier than it sounds.',
    sound: 'Bright and crisp as a fanfare, with the silences left empty.',
    note: 'Both hands play the same notes an octave apart. The first two measures climb the chord of G and the next two answer on the chord of D. Keep it crisp and leave the rests empty.',
  },
  {
    id: 'toccata-opening',
    title: 'Toccata in D minor, the opening',
    composer: 'Johann Sebastian Bach',
    stage: 4,
    key: 'Dm',
    time: [4, 4],
    tempo: 60,
    rh: TOCCATA_RH,
    lh: TOCCATA_LH,
    tune: null,
    sections: [
      [1, 3],
      [4, 5],
    ],
    shelf: 'moments',
    needs: ['sixteenths', 'accidentals', 'minor-keys'],
    blurb: 'Ten of the most dramatic seconds written for a keyboard. One falling flourish, three times, and a chord that shakes the room.',
    sound: 'Grand and free. Hold the first note, then let the run tumble.',
    note: 'The same flourish comes three times, each an octave lower, with both hands playing it together. Hold the first note, let the run tumble, and wait before the next. Then one low D, a dark chord built over it with the right pedal down, and the sun comes out on D major.',
  },
  {
    id: 'moonlight-1',
    title: 'Moonlight Sonata, the opening',
    composer: 'Ludwig van Beethoven',
    stage: 6,
    key: 'C#m',
    time: [4, 4],
    tempo: 54,
    rh: MOON_1_RH,
    rh2: MOON_1_RH2,
    lh: MOON_1_LH,
    pedal: MOON_1_PEDAL,
    // The second phrase runs on to measure 9, where the A of the tune falls to the G sharp it has been leaning on.
    sections: [
      [1, 4],
      [5, 9],
    ],
    shelf: 'classics',
    needs: MOON_NEEDS,
    work: { id: 'moonlight', title: 'Moonlight Sonata', part: 1 },
    blurb: 'Three notes, over and over, with a slow bass under them. It sounds far harder than it is.',
    sound: 'Very quiet, the three notes even and the bass ringing on.',
    note: 'Three even notes to every beat, as quiet as you can make them, and a fresh pedal whenever the harmony changes. From measure 5 the little finger sings the tune on top. Two things are simpler here than in Beethoven\'s score. He counts two slow beats to a measure, and this counts four. And his short note in the tune comes a moment after the third note of its group, while here they are played together.',
  },
  {
    id: 'moonlight-2',
    title: 'Moonlight Sonata, the second phrase',
    composer: 'Ludwig van Beethoven',
    stage: 6,
    key: 'C#m',
    time: [4, 4],
    tempo: 54,
    rh: MOON_2_RH,
    rh2: MOON_2_RH2,
    lh: MOON_2_LH,
    pedal: MOON_2_PEDAL,
    sections: [
      [1, 3],
      [4, 6],
    ],
    shelf: 'classics',
    needs: MOON_NEEDS,
    work: { id: 'moonlight', title: 'Moonlight Sonata', part: 2 },
    blurb: 'The tune starts again, a shade darker, and walks down into B minor.',
    sound: 'Still quiet and a shade darker, with the bass walking down.',
    note: 'The same three notes to a beat. Watch the bass in measure 3, which steps down C, B, A sharp. This arrangement stops where the music settles in B minor.',
  },
  {
    id: 'moonlight',
    title: 'Moonlight Sonata, the first page',
    composer: 'Ludwig van Beethoven',
    stage: 6,
    key: 'C#m',
    time: [4, 4],
    tempo: 54,
    rh: join(MOON_1_RH, MOON_2_RH),
    rh2: join(MOON_1_RH2, MOON_2_RH2),
    lh: join(MOON_1_LH, MOON_2_LH),
    pedal: join(MOON_1_PEDAL, MOON_2_PEDAL),
    sections: [
      [1, 4],
      [5, 9],
      [10, 12],
      [13, 15],
    ],
    shelf: 'classics',
    needs: MOON_NEEDS,
    work: { id: 'moonlight', title: 'Moonlight Sonata', part: 'whole', label: 'First page' },
    blurb: 'Both phrases, from the first note to the end of the page.',
    sound: 'One long, quiet line. The bass rings and the three notes never hurry.',
    note: 'Fifteen measures without a stop. Keep the three notes even and let the bass ring.',
  },
  {
    id: 'fur-elise-2',
    title: 'Für Elise, the middle and the return',
    composer: 'Ludwig van Beethoven',
    stage: 6,
    key: 'Am',
    time: [3, 8],
    tempo: 66,
    rh: ELISE_2_RH,
    lh: ELISE_2_LH,
    pedal: ELISE_2_PEDAL,
    tune: null,
    sections: [
      [1, 4],
      [5, 8],
      [9, 15],
    ],
    shelf: 'classics',
    needs: ['minor-keys', 'sixteenths'],
    work: { id: 'fur-elise', title: 'Für Elise', part: 2 },
    blurb: 'Four bright measures in C major, a climb up the E keys, and the tune you know comes home.',
    sound: 'The middle opens out and sings, and then the whisper comes back.',
    note: 'It carries on from where the opening stops. The last seven measures are the opening again, so they are already yours.',
  },
  {
    id: 'fur-elise-all',
    title: 'Für Elise, the whole first section',
    composer: 'Ludwig van Beethoven',
    stage: 6,
    key: 'Am',
    time: [3, 8],
    tempo: 66,
    pickup: 0.5,
    // It opens on a pickup, so its last measure is that much short.
    rh: join(bars(ELISE.rh!, 1, 8), bars(ELISE_2_RH, 1, 14), 'A4q:2'),
    lh: join(bars(ELISE.lh!, 1, 8), bars(ELISE_2_LH, 1, 14), 'A2s:5 E3s:2 A3e:1'),
    pedal: join(bars(ELISE.pedal!, 1, 8), bars(ELISE_2_PEDAL, 1, 14), 'q'),
    tune: null,
    sections: [
      [1, 5],
      [6, 8],
      [9, 12],
      [13, 16],
      [17, 23],
    ],
    shelf: 'classics',
    needs: ['minor-keys', 'sixteenths'],
    work: { id: 'fur-elise', title: 'Für Elise', part: 'whole' },
    blurb: 'The part of Für Elise that everyone knows, complete.',
    sound: 'Soft and a little restless, as if it were asking something.',
    note: 'The opening, the middle, and the opening again, played straight through.',
  },
  {
    id: 'clair-de-lune',
    title: 'Clair de lune, the opening',
    composer: 'Claude Debussy',
    stage: 6,
    key: 'Db',
    time: [9, 8],
    tempo: 66,
    rh: CLAIR_RH,
    lh: CLAIR_LH,
    // Changed with each chord. In the last measure the low D flat rings under the hand that leaves it.
    pedal: 'w | w | w | w | h. q. | h. q. | h. q. | h. e. e. | w',
    sections: [
      [1, 4],
      [5, 9],
    ],
    shelf: 'classics',
    needs: ['keys', 'pedal', 'dotted-rhythm'],
    blurb: 'Nine measures of moonlight. Five flats on the page, but the hands hardly move.',
    sound: 'Quiet and unhurried, with a soft haze of pedal under the tune.',
    note: 'Three slow beats to a measure, each one three eighth notes long. Both hands play high up to begin with, the left hand in the treble too. For four measures one long pedal carries each measure. From measure 5 change it with every new chord, so that the tune stays clear. In measure 3 two notes share the time of three, so they come a little slower than the notes around them.',
  },
  {
    id: 'entertainer',
    title: 'The Entertainer',
    composer: 'Scott Joplin',
    stage: 6,
    key: 'C',
    time: [2, 4],
    tempo: 76,
    rh: ENT_RH,
    lh: ENT_LH,
    sections: [
      [1, 4],
      [5, 8],
      [9, 12],
      [13, 16],
      [17, 20],
    ],
    shelf: 'classics',
    needs: ['sixteenths', 'accidentals', 'smooth-chords'],
    blurb: 'The ragtime tune everybody can whistle. The left hand keeps time like a clock while the right hand lands between its ticks.',
    sound: 'Easy and never fast, with the tune leaning in just before the beat.',
    note: 'The tune keeps arriving a little early, before the beat, and that is the whole charm of ragtime. Learn the left hand until it runs by itself: low note, chord, low note, chord. Joplin wrote on the music that it is never to be played fast.',
  },
  {
    id: 'chopin-prelude-1',
    title: 'Prelude in E minor, the first half',
    composer: 'Frédéric Chopin',
    stage: 6,
    key: 'Em',
    time: [4, 4],
    tempo: 60,
    pickup: 1,
    rh: join(CHOPIN_RH_A, CHOPIN_12_RH_END),
    lh: join(CHOPIN_LH_A, CHOPIN_12_LH),
    pedal: join(CHOPIN_PEDAL_A, CHOPIN_PEDAL_12),
    sections: [
      [1, 5],
      [6, 9],
      [10, 13],
    ],
    shelf: 'classics',
    needs: CHOPIN_NEEDS,
    work: { id: 'chopin-prelude', title: 'Prelude in E minor', part: 1 },
    blurb: 'A tune of two notes over chords that sink a step at a time. Slow, simple and unforgettable.',
    sound: 'One long sigh, over chords that hardly breathe.',
    note: 'The right hand has almost nothing to do, so listen to the left: one finger moves down a key at a time and the whole colour changes. Keep the chords very quiet under the tune.',
  },
  {
    id: 'chopin-prelude-2',
    title: 'Prelude in E minor, the second half',
    composer: 'Frédéric Chopin',
    stage: 6,
    key: 'Em',
    time: [4, 4],
    tempo: 60,
    pickup: 1,
    rh: join('D5et:5 C5et:4 B4et:3', CHOPIN_RH_B, 'E3+G3+B3+E4h.:1235'),
    lh: join('rq', CHOPIN_LH_B, 'E1+E2h.:51'),
    pedal: join('rq', CHOPIN_PEDAL_B, 'w'),
    sections: [
      [1, 5],
      [6, 9],
      [10, 14],
    ],
    shelf: 'classics',
    needs: CHOPIN_NEEDS,
    work: { id: 'chopin-prelude', title: 'Prelude in E minor', part: 2 },
    blurb: 'The opening comes back, swells to the one loud moment in the piece, and dies away to three last chords.',
    sound: 'It gathers to a storm, and then it fades to almost nothing.',
    note: 'Measures 4 to 6 are the storm. Take them slowly: the left hand leaps to wide chords. Then everything fades, and the last three chords are as soft as the piano will go.',
  },
  {
    id: 'chopin-prelude',
    title: 'Prelude in E minor, complete',
    composer: 'Frédéric Chopin',
    stage: 6,
    key: 'Em',
    time: [4, 4],
    tempo: 60,
    pickup: 1,
    rh: join(CHOPIN_RH_A, CHOPIN_12_RH, CHOPIN_RH_B, 'E3+G3+B3+E4h.:1235'),
    lh: join(CHOPIN_LH_A, CHOPIN_12_LH, CHOPIN_LH_B, 'E1+E2h.:51'),
    pedal: join(CHOPIN_PEDAL_A, CHOPIN_PEDAL_12, CHOPIN_PEDAL_B, 'w'),
    sections: [
      [1, 5],
      [6, 9],
      [10, 13],
      [14, 17],
      [18, 21],
      [22, 26],
    ],
    shelf: 'classics',
    needs: CHOPIN_NEEDS,
    work: { id: 'chopin-prelude', title: 'Prelude in E minor', part: 'whole', label: 'Whole' },
    blurb: 'All twenty five measures. A whole piece by Chopin, start to finish.',
    sound: 'A single breath, in and out, with the chords very quiet underneath.',
    note: 'Two minutes of music with one long line through it. Think of it as a single breath in and out.',
  },
  {
    id: 'turca-1',
    title: 'Rondo alla Turca, the opening',
    composer: 'Wolfgang Amadeus Mozart',
    stage: 6,
    key: 'Am',
    time: [2, 4],
    tempo: 84,
    pickup: 1,
    rh: TURCA_1_RH,
    lh: TURCA_1_LH,
    sections: [
      [1, 5],
      [6, 9],
    ],
    shelf: 'classics',
    needs: TURCA_NEEDS,
    work: { id: 'turca', title: 'Rondo alla Turca', part: 1 },
    blurb: 'The Turkish March. Eight measures that run up the keyboard like a drum roll.',
    sound: 'Light on its feet, with the left hand like a small drum.',
    note: 'The four quick notes that open it keep coming back, each time a little higher. Learn them as one gesture of the hand, not as four notes. The left hand is a drum: low note, then the same small chord three times.',
  },
  {
    id: 'turca-2',
    title: 'Rondo alla Turca, the middle and the return',
    composer: 'Wolfgang Amadeus Mozart',
    stage: 6,
    key: 'Am',
    time: [2, 4],
    tempo: 84,
    pickup: 1,
    rh: TURCA_2_RH,
    lh: TURCA_2_LH,
    sections: [
      [1, 5],
      [6, 9],
      [10, 13],
      [14, 17],
    ],
    shelf: 'classics',
    needs: TURCA_NEEDS,
    work: { id: 'turca', title: 'Rondo alla Turca', part: 2 },
    blurb: 'Eight sunny measures in thirds, then the opening returns and this time it finishes.',
    sound: 'Light and neat, two fingers moving as one.',
    note: 'The thirds are two fingers moving as one. Keep the hand loose and let the arm carry it. The return is the opening again for three measures, so most of it is already yours.',
  },
  {
    id: 'turca',
    title: 'Rondo alla Turca, the whole first section',
    composer: 'Wolfgang Amadeus Mozart',
    stage: 6,
    key: 'Am',
    time: [2, 4],
    tempo: 84,
    pickup: 1,
    rh: join(bars(TURCA_1_RH, 1, 8), 'E5q:1 C5+E5e:13 D5+F5e:24', bars(TURCA_2_RH, 2, 17)),
    lh: join(bars(TURCA_1_LH, 1, 8), 'E3q:2 rq', bars(TURCA_2_LH, 2, 17)),
    sections: [
      [1, 5],
      [6, 9],
      [10, 13],
      [14, 17],
      [18, 21],
      [22, 25],
    ],
    shelf: 'classics',
    needs: TURCA_NEEDS,
    work: { id: 'turca', title: 'Rondo alla Turca', part: 'whole' },
    blurb: 'Twenty four measures of Mozart at his most playful, from the first note to the close in A minor.',
    sound: 'It wants to dance, so keep it light.',
    note: 'Play it through without stopping. It wants to dance, so keep it light, and save speed for when every note is sure.',
  },
  {
    id: 'mozart-sonata-c',
    title: 'Sonata in C, the opening',
    composer: 'Wolfgang Amadeus Mozart',
    stage: 6,
    key: 'C',
    time: [4, 4],
    tempo: 80,
    rh: K545_RH,
    lh: K545_LH,
    sections: [
      [1, 4],
      [5, 8],
      [9, 12],
    ],
    shelf: 'classics',
    needs: ['sixteenths', 'major-scale', 'broken-chords'],
    blurb: 'The sonata Mozart wrote for learners. A tune a child could sing, then scales that pour down the keys like water.',
    sound: 'Clear and even, like someone in a very good mood.',
    note: 'Four measures of tune over a rocking left hand, then four measures of scales, each one a step lower than the last. The scales all use one fingering, so learn the first and you have all four. It stops where Mozart turns the corner into a new key, which is why the last chord sounds like a question.',
  },
  {
    id: 'mountain-king',
    title: 'In the Hall of the Mountain King',
    composer: 'Edvard Grieg',
    stage: 5,
    key: 'Bm',
    time: [4, 4],
    tempo: 100,
    rh: join(KING_A_RH, up(KING_A_RH), KING_B_RH, up(KING_B_RH), up(KING_A_RH), 'B4+D5+F#5q:135 rq B4+D5+F#5h'),
    lh: join(KING_A_LH, KING_A_LH, KING_B_LH, KING_B_LH, KING_A_LH, 'B1+B2q:51 rq B1+B2h'),
    sections: [
      [1, 4],
      [5, 8],
      [9, 12],
      [13, 16],
      [17, 21],
    ],
    shelf: 'classics',
    needs: ['minor-keys', 'accidentals', 'eighth-notes'],
    blurb: 'One sneaking tune, played again and again, higher each time. Once it is in your fingers you will want to play it faster.',
    sound: 'On tiptoe, short and dry and quiet, as if not to be caught.',
    note: 'Play every note short and dry, on tiptoe. The tune is four measures long and the whole piece is that tune, first low, then an octave up, then in a new key. Grieg has it speed up until it falls over. Learn it slowly first, then see how fast you can take it and keep it clean.',
  },
  {
    id: 'carol-of-the-bells',
    title: 'Carol of the Bells',
    composer: 'Mykola Leontovych',
    stage: 5,
    key: 'Gm',
    time: [3, 4],
    tempo: 126,
    rh: BELLS_RH,
    lh: BELLS_LH,
    // The bells ring on the same four notes throughout. The line that moves is under them.
    tune: null,
    sections: [
      [1, 8],
      [9, 16],
      [17, 20],
      [21, 24],
      [25, 28],
      [29, 32],
      [33, 36],
    ],
    shelf: 'winter',
    needs: ['minor-keys', 'eighth-notes', 'accidentals'],
    blurb: 'Four notes that ring round and round like bells, while the music under them keeps changing.',
    sound: 'Four small bells that never stop, clear and even.',
    note: 'This is Shchedryk, a Ukrainian New Year song for choir. Your right hand is the top voice and your left hand is everyone else. The four bell notes never change for sixteen measures, so the work is all in the left hand, which steps down slowly under them. At measure 21 the bells pass to the left hand and the right hand takes the tune.',
  },
  {
    id: 'first-light',
    title: 'First Light',
    stage: 4,
    key: 'Am',
    time: [4, 4],
    tempo: 72,
    rh: LIGHT_RH,
    lh: LIGHT_LH,
    chords: 'Am | F | C | G | Am | F | C | G | Am | F | C | G | Am | F | C G | Am',
    sections: [
      [1, 4],
      [5, 8],
      [9, 12],
      [13, 16],
    ],
    shelf: 'today',
    needs: ['broken-chords', 'pedal', 'dotted-rhythm'],
    blurb: 'Four chords that turn like a wheel and a tune that falls over them. The sound of a film score, with very few notes.',
    sound: 'Calm and open, each chord ringing until the next.',
    note: 'The left hand plays one shape on four chords: bottom, middle, top, middle. Hold the right pedal down through each measure and lift it as the chord changes. In the second half the tune climbs an octave, and then it comes home.',
  },
  {
    id: 'left-hand-boogie',
    title: 'Left Hand Boogie',
    stage: 5,
    key: 'C',
    time: [4, 4],
    tempo: 100,
    rh: BOOGIE_RH,
    lh: BOOGIE_LH,
    chords: 'C7 | C7 | C7 | C7 | F7 | F7 | C7 | C7 | G7 | F7 | C7 | C',
    players: false,
    tune: null,
    sections: [
      [1, 4],
      [5, 8],
      [9, 12],
    ],
    shelf: 'today',
    needs: ['blues', 'seventh-chords', 'eighth-notes'],
    blurb: 'A rolling bass that never stops, and two notes in the right hand that say the whole chord. This is where rock and roll piano came from.',
    sound: 'Loose and steady, rolling along like a train.',
    note: 'Learn the left hand first, on its own, until it rolls without you thinking. It is the same eight notes moved to three places. The right hand plays only two notes of each chord, and to change chord they slide down one key or up two. Play it round and round.',
  },
  {
    id: 'auld-lang-syne',
    title: 'Auld Lang Syne',
    composer: 'Traditional Scottish',
    stage: 3,
    key: 'G',
    time: [4, 4],
    tempo: 92,
    pickup: 1,
    rh: SYNE_RH,
    lh: SYNE_LH,
    chords: '. | G | D | G | C | G | D | C D | G | G | D | G | C | G | D | C D | G',
    sections: [
      [1, 5],
      [6, 9],
      [10, 13],
      [14, 17],
    ],
    shelf: 'winter',
    needs: ['dotted-rhythm', 'g-position'],
    blurb: 'The song the whole world sings at midnight on New Year. Five notes make almost all of it.',
    sound: 'Warm and unhurried, like a room full of people singing.',
    note: 'The tune moves in a long note and a short one, over and over. The left hand holds two notes under each measure. The second half is the first half again with a different beginning.',
  },
  {
    id: 'silent-night',
    title: 'Silent Night',
    composer: 'Franz Xaver Gruber',
    stage: 3,
    key: 'C',
    time: [3, 4],
    tempo: 96,
    rh: SILENT_RH,
    lh: SILENT_LH,
    chords: 'C | C | C | C | G | G | C | C | F | F | C | C | F | F | C | C | G | G | C | C | C | G | C | C',
    sections: [
      [1, 8],
      [9, 16],
      [17, 24],
    ],
    shelf: 'winter',
    needs: ['dotted-rhythm', 'triads'],
    blurb: 'Three chords and a tune that rocks like a cradle. Play it for someone in December.',
    sound: 'Soft from the first note to the last, like rocking a cradle.',
    note: 'Count three to every measure. The left hand holds two notes while the right hand sings, and it only ever plays three shapes. Keep it soft all the way through.',
  },
];

/** The piece that opens a longer work, where that piece belongs to the course and not to the songbook. */
export const WORK_OPENERS: Record<string, { piece: string; title: string }> = {
  'fur-elise': { piece: 'fur-elise', title: 'Für Elise' },
};
