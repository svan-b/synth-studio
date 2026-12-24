import type { Lesson } from '../types';

/**
 * Stage 10, a road of its own: up the neck. Power chords, one barre shape
 * that is every chord, B minor, and three chords in any key.
 */

const SIXTH = { A: 'barre6', G: 'barre6', F: 'barre6', Am: 'barre6' };

export const STAGE10: Lesson[] = [
  {
    id: 'power-chords',
    stage: 10,
    title: 'Two notes and a lot of noise',
    summary: 'Power chords, and a shape that goes anywhere.',
    minutes: 10,
    chords: ['E5', 'A5', 'D5', 'G5'],
    songs: ['turn-it-down'],
    steps: [
      {
        kind: 'say',
        title: 'The smallest big chord',
        text: 'A **power chord** has only two different notes in it, so it is neither happy nor sad. It is just strong. You play three thick strings and leave the rest alone.\n\n**E5** and **A5** are the bottom of the E and A you know. **D5** is one string further over.',
        figure: { kind: 'chords', chords: ['E5', 'A5', 'D5'], variants: { E5: 'open', A5: 'open', D5: 'open' } },
      },
      {
        kind: 'play',
        text: 'One strum for each, in your own time. Aim at three strings, and stop before the thin ones.',
        music: { chart: 'E5 | A5 | D5 | A5 | E5', strum: 'D.......', tempo: 72 },
        display: 'chart',
      },
      {
        kind: 'say',
        title: 'The shape that moves',
        text: 'Now press the root with your **first finger** and put the third and little fingers two frets higher, on the next two strings. That shape is a chord **wherever you put it**.\n\nAt the third fret it is G5. At the fifth it is A5.',
        figure: { kind: 'chords', chords: ['G5', 'A5'], variants: { G5: 'barre6', A5: 'barre6' } },
      },
      {
        kind: 'changes',
        text: 'G5 to A5 and back. Do not let go of the shape. Loosen it, slide two frets, and press again.',
        from: 'G5',
        to: 'A5',
        times: 6,
        variants: { G5: 'barre6', A5: 'barre6' },
      },
      {
        kind: 'say',
        title: 'And over one string',
        text: 'Stay at the fifth fret and move the whole shape **one string over**. That is D5. Three chords, one shape, and the hand has hardly moved.',
        figure: { kind: 'chords', chords: ['A5', 'D5'], variants: { A5: 'barre6', D5: 'barre5' } },
      },
      {
        kind: 'play',
        text: 'With the beat, all down strums. Long, short short, long, short short.',
        music: { chart: 'E5 | E5 | G5 | A5 | D5 | A5 | E5 | E5', strum: 'D.DDD.DD', variants: { G5: 'barre6', A5: 'barre6', D5: 'barre5' }, tempo: 100 },
        display: 'chart',
        mode: 'tempo',
        tempoPct: 70,
      },
      {
        kind: 'listen',
        text: '**Turn It Down, Grandpa**.',
        music: { song: 'turn-it-down' },
        display: 'chart',
      },
      {
        kind: 'band',
        text: 'Now you. Shut the window first.',
        music: { song: 'turn-it-down' },
      },
    ],
  },
  {
    id: 'one-shape',
    stage: 10,
    title: 'One shape, every chord',
    summary: 'The E shape with a barre, begun where it is easiest.',
    minutes: 12,
    songs: ['winds-got-up'],
    steps: [
      {
        kind: 'say',
        title: 'Your finger is the nut',
        text: 'Play an E with your other three fingers and lay the **first finger** flat across all the strings behind it. Now the whole chord can move.\n\nMost people meet this shape at the first fret, where the strings are stiffest. We begin at the **fifth**, where they give. Here it is A.',
        figure: { kind: 'chords', chords: ['E', 'A'], variants: { E: 'full', A: 'barre6' } },
      },
      {
        kind: 'strings',
        text: 'Pick each string on its own. Roll the first finger a little onto its side, and keep it close to the fret.',
        chord: 'A',
        variant: 'barre6',
      },
      {
        kind: 'say',
        title: 'Squeeze only when you strum',
        text: 'Nobody can press this hard for a whole song. Press as you strum, and **let go** as soon as the chord has sounded. The arm does more of it than the thumb, so let the elbow hang and draw it back a little.\n\nWhen the hand is tired, stop. It grows stronger overnight, not in the last ten minutes.',
      },
      {
        kind: 'say',
        title: 'Lift one finger',
        text: 'Take the second finger off, and the chord turns **minor**. Everything else stays. That is A minor at the fifth fret.',
        figure: { kind: 'chords', chords: ['A', 'Am'], variants: SIXTH },
      },
      {
        kind: 'changes',
        text: 'A minor to G. Slide the shape down two frets, and set the second finger down as you land.',
        from: 'Am',
        to: 'G',
        times: 6,
        variants: SIXTH,
      },
      {
        kind: 'play',
        text: 'Four chords from one shape, at the fifth fret, the third and the first. A strum for each, in your own time.',
        music: { chart: 'Am | G | F | G | Am', strum: 'D.......', variants: SIXTH, tempo: 72 },
        display: 'chart',
      },
      {
        kind: 'listen',
        text: "**Wind's Got Up**, for a night with the lights out.",
        music: { song: 'winds-got-up' },
        display: 'chart',
      },
      {
        kind: 'band',
        text: 'Now with the band, one strum to a bar if you like. If your hand has had enough, play the chords you know by the nut. The band will not mind.',
        music: { song: 'winds-got-up' },
      },
    ],
  },
  {
    id: 'b-minor',
    stage: 10,
    title: 'B minor, the last of the hard ones',
    summary: 'Four strings first, then five, and a dance in the kitchen.',
    minutes: 12,
    chords: ['Bm'],
    songs: ['kitchen-radio'],
    steps: [
      {
        kind: 'say',
        title: 'The one that is always there',
        text: 'Songs in D and in G keep asking for **B minor**, and there is no open way to play it. So here is the small one: four strings, four fingers, stepping up from the thin side.\n\nFrom A minor it is the same shape, two frets higher.',
        figure: { kind: 'chord', chord: 'Bm', variant: 'small' },
      },
      {
        kind: 'strings',
        text: 'Pick the four strings one at a time, from the D string down.',
        chord: 'Bm',
        variant: 'small',
      },
      {
        kind: 'changes',
        text: 'A to B minor. Move the whole hand up two frets as you go.',
        from: 'A',
        to: 'Bm',
        times: 6,
        variants: { Bm: 'small' },
      },
      {
        kind: 'changes',
        text: 'And B minor to G.',
        from: 'Bm',
        to: 'G',
        times: 6,
        variants: { Bm: 'small' },
      },
      {
        kind: 'say',
        title: 'The full one, when you are ready',
        text: 'Lay the first finger across **five strings** and you have the low B as well, the note the chord is named for. It is the A minor shape with a finger for a nut.\n\nTry it for a minute a day. Use the small one for the songs until then.',
        figure: { kind: 'chord', chord: 'Bm', variant: 'full' },
      },
      {
        kind: 'play',
        text: 'Four chords that a thousand songs have shared. With the beat, slowly.',
        music: { chart: 'D | A | Bm | G | D | A | Bm | G', strum: 'D.DU.UDU', variants: { Bm: 'small' }, tempo: 96 },
        display: 'chart',
        mode: 'tempo',
        tempoPct: 70,
      },
      {
        kind: 'listen',
        text: '**Kitchen Radio**. Leave the dishes.',
        music: { song: 'kitchen-radio' },
        display: 'chart',
      },
      {
        kind: 'band',
        text: 'Now with the band. If B minor is late, come in on G, and nobody will stop dancing.',
        music: { song: 'kitchen-radio' },
      },
    ],
  },
  {
    id: 'any-key',
    stage: 10,
    title: 'Three chords in any key',
    summary: 'One small map of the neck, and it fits everywhere.',
    minutes: 10,
    steps: [
      {
        kind: 'say',
        title: 'A map with three places on it',
        text: 'You met one, four and five by ear. On the neck they always lie in the **same pattern**.\n\nFind **one** on the thickest string. **Four** is right beside it, on the next string at the same fret. **Five** is two frets above that.',
        figure: {
          kind: 'neck',
          frets: 5,
          from: 4,
          marks: [
            { string: 6, fret: 5, label: '1' },
            { string: 5, fret: 5, label: '4' },
            { string: 5, fret: 7, label: '5' },
          ],
          caption: 'In A: one is A, four is D, five is E',
        },
      },
      {
        kind: 'say',
        title: 'Two shapes do it',
        text: 'For **one**, use the E shape with the barre. For **four** and **five**, use the A shape with the barre, which is the same idea one string over.',
        figure: { kind: 'chords', chords: ['A', 'D', 'E'], variants: { A: 'barre6', D: 'barre5', E: 'barre5' } },
      },
      {
        kind: 'play',
        text: 'One, four, five and home, in your own time. Full marks for finding the place. The strings can ring better tomorrow.',
        music: { chart: 'A | D | E | A', strum: 'D.......', variants: { A: 'barre6', D: 'barre5', E: 'barre5' }, tempo: 66 },
        display: 'chart',
      },
      {
        kind: 'play',
        text: 'Now move the whole map **down two frets**. Nothing else changes, and you are in G.',
        music: { chart: 'G | C | D | G', strum: 'D.......', variants: { G: 'barre6', C: 'barre5', D: 'barre5' }, tempo: 66 },
        display: 'chart',
      },
      {
        kind: 'quiz',
        question: 'With one at the fifth fret you are in A. Where does one go for B, two frets above A?',
        choices: ['The third fret', 'The sixth fret', 'The seventh fret'],
        answer: 2,
        explain: 'Two frets up, at the seventh. Four and five come along with it. That is the whole of the trick.',
      },
      {
        kind: 'say',
        title: 'And the easy way',
        text: 'Most of the time a **capo** does the same job and leaves you the chords you like. On each song\'s page, **Your key** listens to you sing and finds the fret.\n\nThis map is for the evenings when somebody says, can we do it in B flat, and there is no capo in the house.',
      },
      {
        kind: 'jam',
        text: 'Go round one, four and five, wherever you like on the neck, an even count on each. The band will work out what key you are in.',
        after: 'You named no key, and the band found you anyway. That is how players talk to each other.',
      },
    ],
  },
];
