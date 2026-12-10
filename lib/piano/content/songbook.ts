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

const MOON_1_RH =
  'G#3et:1 C#4et:2 E4et:3 G#3et C#4et E4et G#3et C#4et E4et G#3et C#4et E4et | G#3et C#4et E4et G#3et C#4et E4et G#3et C#4et E4et G#3et C#4et E4et | A3et:1 C#4et:2 E4et:3 A3et C#4et E4et A3et:1 D4et:2 F#4et:4 A3et D4et F#4et | G#3et:1 B#3et:2 F#4et:5 G#3et:1 C#4et:2 E4et:4 G#3et:1 C#4et:2 D#4et:3 F#3et:1 B#3et:2 D#4et:4 | E3et:1 G#3et:2 C#4et:4 G#3et:1 C#4et:2 E4et:3 G#3et C#4et E4et G#3+G#4et:15 C#4et:2 E4+G#4et:35 | G#3+G#4et:15 D#4et:2 F#4et:3 G#3et D#4et F#4et G#3et D#4et F#4et G#3+G#4et:15 D#4et:2 F#4+G#4et:35 | G#3+G#4et:15 C#4et:2 E4et:3 G#3et C#4et E4et A3+A4et:15 C#4et:2 F#4et:4 A3et C#4et F#4et | G#3+G#4et:15 B3et:2 E4et:3 G#3et B3et E4et A3+F#4et:14 B3et:2 D#4et:3 B4et:5 B3et:1 D#4et:3 | G#3+E4et:13 B3et:2 E4et:3 G#3et:1 B3et E4et G#3et B3et E4et G#3et B3et E4et';
const MOON_1_LH = 'C#2+C#3w:51 | B1+B2w | A1+A2h F#1+F#2h | G#1+G#2h G#1+G#2h | C#2+G#2+C#3w:521 | B#1+G#2+B#2w:521 | C#2+C#3h:51 F#1+F#2h | B1+B2h B1+B2h | E2+E3w';

const MOON_2_RH =
  'G3et:1 B3et:2 E4et:3 G3et B3et E4et G3et B3et E4et G3+G4et:15 B3et:2 E4+G4et:35 | G3+G4et:15 B3et:2 F4et:3 G3et B3et F4et G3et B3et F4et G3+G4et:15 B3et:2 F4+G4et:35 | G3+G4et:15 C4et:2 E4et:3 G3et:1 B3et:2 E4et:3 G3et:1 C#4et:2 E4et:3 F#3+F#4et:15 C#4et:2 E4et:3 | F#3+F#4et:15 B3et:2 D4et:3 F#3et B3et D4et G3+G4et:15 B3et:2 C#4et:3 E3+E4et:15 B3et:2 C#4et:3 | F#3+F#4et:15 B3et:2 D4et:3 F#3et B3et D4et F#3+F#4et:15 A#3et:2 C#4et:3 F#3et A#3et C#4et | B3et:1 D4et:2 F#4et:4 B3et D4et F#4et B3+D4+F#4h:124';
const MOON_2_LH = 'E2+E3w:51 | D2+D3w | C2+C3q B1+B2q A#1+A#2h | B1+B2h:51 E2q:2 G2q:1 | F#2h:2 F#1+F#2h:51 | B1+B2w:51';

const MOON_NEEDS = ['minor-keys', 'pedal', 'broken-chords'];

// ------------------------------------------------------------------ Für Elise
// Beethoven, WoO 59, the first section, measures 9 to 23 of it. Where the two hands pass the E and the
// D sharp between them, high in the treble, the right hand plays them all here.

const ELISE = course('fur-elise');
const ELISE_2_RH =
  'A4e:1 rs B4s:2 C5s:3 D5s:4 | E5e.:5 G4s:1 F5s:5 E5s:4 | D5e.:4 F4s:1 E5s:5 D5s:4 | C5e.:3 E4s:1 D5s:4 C5s:3 | B4e:2 rs E4s:1 E5s:5 E4s:1 | E5s:5 E5s:1 E6s:5 D#5s:4 E5s:5 D#5s:4 | E5s:5 D#5s:4 E5s:5 D#5s:4 E5s:5 D#5s:4 | E5s:5 D#5s:4 E5s:5 B4s:2 D5s:4 C5s:3 | A4e:1 rs C4s:1 E4s:2 A4s:4 | B4e:5 rs E4s:1 G#4s:3 B4s:4 | C5e:5 rs E4s:1 E5s:5 D#5s:4 | E5s:5 D#5s:4 E5s:5 B4s:2 D5s:4 C5s:3 | A4e:1 rs C4s:1 E4s:2 A4s:4 | B4e:5 rs E4s:1 C5s:4 B4s:3 | A4q:2 re';
const ELISE_2_LH =
  'A2s:5 E3s:2 A3s:1 rs re | C3s:5 G3s:2 C4s:1 rs re | G2s:5 G3s:2 B3s:1 rs re | A2s:5 E3s:2 A3s:1 rs re | E2s:5 E3s:2 E4s:1 rs re | rq. | rq. | rq. | A2s:5 E3s:2 A3s:1 rs re | E2s:5 E3s:1 G#3s:2 rs re | A2s:5 E3s:2 A3s:1 rs re | rq. | A2s:5 E3s:2 A3s:1 rs re | E2s:5 E3s:1 G#3s:2 rs re | A2s:5 E3s:2 A3e:1 re';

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

export const BOOK: Piece[] = [
  {
    id: 'moonlight-1',
    title: 'Moonlight Sonata, the opening',
    composer: 'Ludwig van Beethoven',
    stage: 6,
    key: 'C#m',
    time: [4, 4],
    tempo: 54,
    rh: MOON_1_RH,
    lh: MOON_1_LH,
    sections: [
      [1, 4],
      [5, 7],
      [8, 9],
    ],
    shelf: 'classics',
    needs: MOON_NEEDS,
    work: { id: 'moonlight', title: 'Moonlight Sonata', part: 1 },
    blurb: 'Three notes, over and over, with a slow bass under them. It sounds far harder than it is.',
    note: 'Three even notes to every beat, as quiet as you can make them, with the right pedal down. From measure 5 the little finger sings the tune on top. In Beethoven\'s score the short note of the tune comes a moment after the third note of its group. Here they are played together, which is how most people first learn it.',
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
    lh: MOON_2_LH,
    sections: [
      [1, 3],
      [4, 6],
    ],
    shelf: 'classics',
    needs: MOON_NEEDS,
    work: { id: 'moonlight', title: 'Moonlight Sonata', part: 2 },
    blurb: 'The tune starts again, a shade darker, and walks down into B minor.',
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
    lh: join(MOON_1_LH, MOON_2_LH),
    sections: [
      [1, 4],
      [5, 7],
      [8, 9],
      [10, 12],
      [13, 15],
    ],
    shelf: 'classics',
    needs: MOON_NEEDS,
    work: { id: 'moonlight', title: 'Moonlight Sonata', part: 'whole' },
    blurb: 'Both phrases, from the first note to the end of the page.',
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
    sections: [
      [1, 4],
      [5, 8],
      [9, 15],
    ],
    shelf: 'classics',
    needs: ['minor-keys', 'sixteenths'],
    work: { id: 'fur-elise', title: 'Für Elise', part: 2 },
    blurb: 'Four bright measures in C major, a climb up the E keys, and the tune you know comes home.',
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
    sections: [
      [1, 4],
      [5, 9],
    ],
    shelf: 'classics',
    needs: ['keys', 'pedal', 'dotted-rhythm'],
    blurb: 'Nine measures of moonlight. Five flats on the page, but the hands hardly move.',
    note: 'Three slow beats to a measure, each one three eighth notes long. Both hands play high up to begin with, the left hand in the treble too. Keep the right pedal down through each measure and let everything blur a little. In measure 3 two notes share the time of three, so they come a little slower than the notes around them.',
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
    sections: [
      [1, 5],
      [6, 9],
      [10, 13],
    ],
    shelf: 'classics',
    needs: CHOPIN_NEEDS,
    work: { id: 'chopin-prelude', title: 'Prelude in E minor', part: 1 },
    blurb: 'A tune of two notes over chords that sink a step at a time. Slow, simple and unforgettable.',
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
    sections: [
      [1, 5],
      [6, 9],
      [10, 14],
    ],
    shelf: 'classics',
    needs: CHOPIN_NEEDS,
    work: { id: 'chopin-prelude', title: 'Prelude in E minor', part: 2 },
    blurb: 'The opening comes back, swells to the one loud moment in the piece, and dies away to three last chords.',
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
    work: { id: 'chopin-prelude', title: 'Prelude in E minor', part: 'whole' },
    blurb: 'All twenty five measures. A whole piece by Chopin, start to finish.',
    note: 'Two minutes of music with one long line through it. Think of it as a single breath in and out.',
  },
];

/** The piece that opens a longer work, where that piece belongs to the course and not to the songbook. */
export const WORK_OPENERS: Record<string, { piece: string; title: string }> = {
  'fur-elise': { piece: 'fur-elise', title: 'Für Elise' },
};
