import type { Song } from './types';

/**
 * The songs of the four roads that lead on from the core course, stages 7 to
 * 10. Each is written around the one thing its lesson teaches, and each is a
 * whole song: words to sing where it is strummed, and a piece to keep where
 * it is played note by note.
 */

/** The chord brushed on its three thin strings, between two notes of a line. */
const brush = (chord: string) => `[${chord}]q@3+2+1`;
const G = brush('G');
const C = brush('C');
const D = brush('D');

const THE_SOUND_OF_THE_RECORDS: Song[] = [
  {
    id: 'ferry-sunday',
    title: "The Ferry Don't Run on Sunday",
    origin: 'Written for the course',
    rights: 'original',
    stage: 7,
    kind: 'strum',
    key: 'G',
    time: [4, 4],
    tempo: 104,
    pickup: 1,
    feel: 'country',
    chart:
      'G | G | C | G | G | G | D7 | D7 | C | C | G | G | D7 | D7 | G | G | ' + 'G | G | C | G | G | G | D7 | D7 | C | C | G | G | D7 | D7 | G | G',
    strum: 'B.DUA.DU',
    variants: { G: 'full', C: 'full', D7: 'full' },
    melody:
      'D4q | G4q G4q B4q A4e G4e | B4q A4q G4h | E4e E4e G4e G4e C5q B4e A4e | B4h rq D4q | G4q G4e G4e B4e B4e A4e G4e | B4q D5q B4h | A4q A4e B4e C5q B4e A4e | D5h rq C5e D5e | ' +
      'E5q E5e D5e C5q D5q | E5q C5h C5q | D5q D5e C5e B4q C5q | D5h rq B4e B4e | C5q C5q A4q C5q | D5q A4h F#4q | G4q A4q B4q A4q | G4h. D4q | ' +
      'G4q G4e G4e B4q A4e G4e | B4q A4q G4q D4q | E4q E4e G4e C5q B4e A4e | B4h rq D4q | G4q G4e G4e B4q A4e G4e | B4q D5q B4q A4q | A4q A4e B4e C5q B4e A4e | D5h rq C5e D5e | ' +
      'E5q E5e D5e C5q D5q | E5q C5h C5q | D5q D5e C5e B4q C5q | D5h rq B4e B4e | C5q C5q A4q C5q | D5q C5q A4q F#4q | G4q A4e A4e B4q A4q | G4w',
    lyrics: [
      [2, 'I [G]drove all night with my good shoes on,'],
      [2, '[C]Flowers going soft in the [G]heat,'],
      [2, 'Got [G]down to the landing at the crack of dawn,'],
      [2, '[D7]Nobody there but the geese.'],
      [2, "'Cause the [C]ferry don't run on Sunday,"],
      [2, "The [G]ferry don't run today."],
      [2, 'I can [D7]see your porch light burning,'],
      [2, 'Three [G]hundred yards away.'],
      [2, 'I [G]sat on the hood and I ate my lunch,'],
      [2, 'The [C]river went by at its [G]ease.'],
      [2, "I [G]hollered your name till I'd lost my voice,"],
      [2, 'And [D7]who should reply but the geese.'],
      [2, "'Cause the [C]ferry don't run on Sunday,"],
      [2, "The [G]ferry don't run today."],
      [2, "If I'd [D7]only learned to swim, my love,"],
      [2, "It's [G]three hundred yards away."],
    ],
    parts: [
      { name: 'Verse', from: 1, to: 8 },
      { name: 'Chorus', from: 9, to: 16 },
      { name: 'Verse', from: 17, to: 24 },
      { name: 'Chorus', from: 25, to: 32 },
    ],
    note: 'Two bass notes in each bar, with a strum behind each of them. Let the bass notes be as loud as the strums, like two feet walking.',
  },
  {
    id: 'walk-me-home',
    title: 'Walk Me Home',
    origin: 'Written for the course',
    rights: 'original',
    stage: 7,
    kind: 'melody',
    key: 'G',
    time: [4, 4],
    tempo: 96,
    feel: 'country',
    line:
      `{G} G2q ${G} D3q ${G} | G2q ${G} A2q B2q | {C} C3q ${C} E3q ${C} | C3q ${C} B2q:2 A2q | ` +
      `{G} G2q ${G} D3q ${G} | G2q ${G} B2q C3q:2 | {D} D3q ${D} A2q ${D} | D3q C3q:3 B2q:2 A2q | ` +
      `{G} G2q ${G} D3q ${G} | G2q ${G} A2q B2q | {C} C3q ${C} E3q ${C} | C3q ${C} B2q:2 A2q | ` +
      `{G} G2q ${G} B2q C3q:2 | {D} D3q C3q:3 B2q:2 A2q | {G} G2q ${G} D3q ${G} | G2h [G]h`,
    backing: 'G | G | C | C | G | G | D | D | G | G | C | C | G | D | G | G',
    sections: [
      [1, 8],
      [9, 16],
    ],
    note: 'The tune is in the bass. Listen for the walk that leads into each new chord, and let the strums stay small beside it.',
  },
  {
    id: 'nothings-biting',
    title: "Nothing's Biting",
    origin: 'Written for the course',
    rights: 'original',
    stage: 7,
    kind: 'strum',
    key: 'D',
    time: [4, 4],
    tempo: 92,
    feel: 'folk',
    chart:
      'D Dsus4 | D Dsus2 | D Dsus4 | D | G | G | A Asus4 | A | G | D | A Asus4 | D | G | D | A Asus4 | D | ' +
      'D Dsus4 | D Dsus2 | D Dsus4 | D | G | G | A Asus4 | A | G | D | A Asus4 | D | G | D | A Asus4 | D',
    strum: 'D.DUD.DU',
    melody:
      'D4e F#4e F#4e F#4e G4q G4q | A4e F#4e F#4e F#4e E4h | D4e F#4e F#4e F#4e G4q G4e G4e | F#4e F#4e E4e E4e D4h | B4q B4q B4q A4q | G4q A4q B4q B4q | C#5q C#5e C#5e D5q D5q | C#5q B4e B4e A4q B4q | ' +
      'D5q. B4e D5q B4q | A4q. F#4e A4q F#4q | E4e E4e E4e G4e A4q G4q | F#4h rh | D5q. B4e D5q B4q | A4q. F#4e A4q D5q | C#5q C#5e B4e D5q C#5e B4e | A4q D4h. | ' +
      'F#4e F#4e F#4e F#4e G4q G4e G4e | A4e F#4e F#4e F#4s F#4s E4h | D4e F#4e F#4e F#4e G4q G4e G4e | F#4q E4q D4h | B4q B4q B4q A4q | G4q A4q B4q B4q | C#5q C#5e C#5e D5e D5e D5e D5e | C#5q B4q A4q B4q | ' +
      'D5q. B4e D5q B4q | A4q. F#4e A4q F#4q | E4e E4e E4e G4e A4q G4q | F#4h rh | D5q. B4e D5q B4q | A4q. F#4e A4q D5q | C#5q C#5e B4e D5q C#5e B4e | A4q D4h.',
    lyrics: [
      [2, '[D]Up before the [Dsus4]sparrows, [D]out across the [Dsus2]bay,'],
      [2, '[D]Thermos and a [Dsus4]sandwich and [D]not a lot to say.'],
      [2, '[G]Two old hats, two folding chairs,'],
      [2, 'A [A]whole lot of [Asus4]lake and [A]nobody cares.'],
      [2, "And [G]nothing's biting, [D]nothing's biting,"],
      [2, '[A]Nothing on the [Asus4]line but [D]sun.'],
      [2, "[G]Nothing's biting, [D]ain't it something,"],
      [2, "[A]Best day I've [Asus4]had since the [D]last one."],
      [2, "[D]He tells me a [Dsus4]story I've [D]heard since seventy [Dsus2]two,"],
      [2, "[D]I tell him a[Dsus4]nother, he's [D]heard that too."],
      [2, "[G]Somewhere there's a list of chores,"],
      [2, 'A [A]lawn and a [Asus4]gutter and a [A]chest of drawers.'],
      [2, "And [G]nothing's biting, [D]nothing's biting,"],
      [2, '[A]Nothing on the [Asus4]line but [D]sun.'],
      [2, "[G]Nothing's biting, [D]ain't it something,"],
      [2, "[A]Best day I've [Asus4]had since the [D]last one."],
    ],
    parts: [
      { name: 'Verse', from: 1, to: 8 },
      { name: 'Chorus', from: 9, to: 16 },
      { name: 'Verse', from: 17, to: 24 },
      { name: 'Chorus', from: 25, to: 32 },
    ],
    note: 'The verse is one chord with a finger that comes and goes. Keep the strum even, and let the little finger do the singing.',
  },
  {
    id: 'pencil-marks',
    title: 'Pencil Marks',
    origin: 'Written for the course',
    rights: 'original',
    stage: 7,
    kind: 'strum',
    key: 'G',
    time: [4, 4],
    tempo: 84,
    feel: 'folk',
    chart:
      'G | Em7 | Cadd9 | Dsus4 | G | Em7 | Cadd9 | Dsus4 | G | Em7 | Cadd9 | Dsus4 | G | Em7 | Cadd9 | Dsus4 | ' +
      'G | Em7 | Cadd9 | Dsus4 | G | Em7 | Cadd9 | Dsus4 | G | Em7 | Cadd9 | Dsus4 | G | Em7 | Cadd9 | Dsus4 | G | G',
    strum: 'D.DU.UDU',
    variants: { G: 'big', Em7: 'big' },
    melody:
      'B4q A4q G4q G4e A4e | B4q A4q G4h | E4q G4q G4q A4q | A4q G4q A4q G4q | B4q B4e A4e G4q A4q | B4q D5q B4q A4q | G4q G4e A4e G4q E4q | A4q G4q A4h | ' +
      'D5q D5q B4q D5q | E5q D5q B4q A4e B4e | E5q E5e D5e C5q D5e D5e | D5q A4q A4h | D5q D5q B4q D5q | E5q D5q B4q A4e B4e | E5q D5e C5e G4q A4e B4e | A4q G4q A4h | ' +
      'B4q A4e A4e G4q A4q | B4q A4q G4h | E4q E4e G4e G4q G4e A4e | A4q G4q A4q G4q | B4q B4e A4e G4q A4e A4e | B4q D5q B4q A4q | G4q G4q G4q E4q | A4q G4q A4h | ' +
      'D5q D5q B4q D5q | E5q D5q B4q A4e B4e | E5q E5e D5e C5q D5e D5e | D5q A4q A4h | D5q D5q B4q D5q | E5q D5q B4q A4e B4e | E5q D5e C5e G4q A4e B4e | A4h. A4q | G4w~ | G4h rh',
    lyrics: [
      [2, '[G]Pencil marks on the [Em7]kitchen door,'],
      [2, "[Cadd9]This one's six and [Dsus4]that one's four."],
      [2, "We've [G]painted the house from [Em7]top to toe,"],
      [2, 'But [Cadd9]that bit of wood we [Dsus4]left just so.'],
      [2, '[G]Some things go and [Em7]some things stay,'],
      [2, 'You were [Cadd9]up to my belt just the [Dsus4]other day.'],
      [2, '[G]Some things stay and [Em7]some things go,'],
      [2, 'And the [Cadd9]best thing I own is a [Dsus4]door, you know.'],
      [2, "[G]Here's where you passed your [Em7]mother by,"],
      [2, "[Cadd9]Here's where you stood on your [Dsus4]toes and lied."],
      [2, 'The [G]last one is dated in [Em7]ninety three,'],
      [2, 'A [Cadd9]good two inches [Dsus4]over me.'],
      [2, '[G]Some things go and [Em7]some things stay,'],
      [2, 'You were [Cadd9]up to my belt just the [Dsus4]other day.'],
      [2, '[G]Some things stay and [Em7]some things go,'],
      [4, 'And the [Cadd9]best thing I own is a [Dsus4]door, you [G]know.'],
    ],
    parts: [
      { name: 'Verse', from: 1, to: 8 },
      { name: 'Chorus', from: 9, to: 16 },
      { name: 'Verse', from: 17, to: 24 },
      { name: 'Chorus', from: 25, to: 34 },
    ],
    note: 'Two fingers stay down on the thin strings from the first bar to the last, and they ring through every chord.',
  },
  {
    id: 'what-the-house-says',
    title: 'What the House Says',
    origin: 'Written for the course',
    rights: 'original',
    stage: 7,
    kind: 'strum',
    key: 'A minor',
    time: [4, 4],
    tempo: 88,
    feel: 'rock',
    chart:
      'Am | Fmaj7 | C | G | Am | Fmaj7 | C | G | Fmaj7 | G | C | Am | Fmaj7 | G | Am | Am | ' + 'Am | Fmaj7 | C | G | Am | Fmaj7 | C | G | Fmaj7 | G | C | Am | Fmaj7 | G | Am | Am',
    strum: 'D.xU.UxU',
    melody:
      'A4q A4e A4e C5e C5e A4e G4e | A4q C5q A4h | G4e G4e G4e A4e C5e C5e A4e G4e | B4q A4q G4h | A4e A4e A4e B4e C5q B4e A4e | A4e A4e C5e A4e F4q. E4e | G4e G4e G4e G4e C5e C5e B4e A4e | B4e B4e A4e A4e G4h | ' +
      'C5q C5q A4h | D5q D5q B4q G4e A4e | E5q D5q C5q D5q | C5h. A4q | A4q A4q C5q C5q | B4q D5h A4e B4e | C5q B4q A4q B4q | A4h. rq | ' +
      'A4e A4e A4e A4e C5q A4q | A4q C5q A4q. G4e | G4e G4e G4e A4e C5e C5e A4q | B4e B4e A4e A4e G4q. G4e | A4e A4e A4e B4e C5e C5e B4e A4e | A4e A4e C5e A4e F4q. E4e | G4e G4e G4e G4e C5e C5e B4e A4e | B4e B4e A4e A4e G4h | ' +
      'C5q C5q A4h | D5q D5q B4q G4e A4e | E5q D5q C5q D5q | C5h. A4q | A4q A4q C5q C5q | B4q D5h A4e B4e | C5q B4q A4q B4q | A4w',
    lyrics: [
      [2, "[Am]Three in the morning and I'm [Fmaj7]wide awake,"],
      [2, '[C]Counting all the noises that a [G]house can make.'],
      [2, '[Am]Fridge has got a hum and the [Fmaj7]stairs have got a creak,'],
      [2, "The [C]tap's been telling secrets since the [G]middle of the week."],
      [2, '[Fmaj7]Go to sleep, [G]go to sleep,'],
      [2, 'Says the [C]clock out in the [Am]hall,'],
      [2, "There's [Fmaj7]no one up at [G]this hour"],
      [2, 'With a [Am]thing to do at all.'],
      [2, "[Am]Floorboards want to tell me [Fmaj7]where I've been,"],
      [2, 'The [C]pipes are playing something from [G]nineteen seventeen.'],
      [2, "The [Am]shutter's got the hiccups and the [Fmaj7]wind is at the door,"],
      [2, "And [C]I know every word of it, I've [G]heard it all before."],
      [2, '[Fmaj7]Go to sleep, [G]go to sleep,'],
      [2, 'Says the [C]clock out in the [Am]hall,'],
      [2, "There's [Fmaj7]no one up at [G]this hour"],
      [2, 'With a [Am]thing to do at all.'],
    ],
    parts: [
      { name: 'Verse', from: 1, to: 8 },
      { name: 'Chorus', from: 9, to: 16 },
      { name: 'Verse', from: 17, to: 24 },
      { name: 'Chorus', from: 25, to: 32 },
    ],
    note: 'The knocks fall on two and four, with the drummer. If a chord sounds where a knock should be, let more of the hand come down.',
  },
];

const TAKING_A_SOLO: Song[] = [
  {
    id: 'barn-door',
    title: 'Barn Door',
    origin: 'Written for the course',
    rights: 'original',
    stage: 8,
    kind: 'melody',
    key: 'E minor',
    time: [4, 4],
    tempo: 92,
    feel: 'rock',
    line:
      'E3q:2 G3e ^A3e:3 G3q E3q:2 | D3e ^E3q.:2 rh | G3q B3e ^D4e:3 B3q G3q | A3q.:3 ^G3e E3h:2 | ' +
      'E3q:2 G3e ^A3e:3 G3q E3q:2 | D3e ^E3q.:2 rh | B3e ^D4e:3 B3q A3e:3 ^G3e E3q:2 | E3h:2 rh | ' +
      'E4e ^G4e:3 E4q D4e:3 ^B3e G3q | E4e ^G4e:3 E4q rh | D4e:3 ^B3e D4q:3 B3q G3q | G3e ^A3e:3 B3q rh | ' +
      'E3q:2 G3e ^A3e:3 G3q E3q:2 | D3e ^E3q.:2 rh | B3e ^D4e:3 B3q A3e:3 ^G3e E3q:2 | E3w:2',
    backing: 'Em | Em | G | A | Em | Em | G A | Em | C | C | G | G | Em | Em | G A | Em',
    sections: [
      [1, 4],
      [5, 8],
      [9, 12],
      [13, 16],
    ],
    note: 'Wherever two notes are joined by a curve, pluck only the first. The finger that comes down, or comes off, plays the other.',
  },
  {
    id: 'wet-shoes',
    title: 'Wet Shoes',
    origin: 'Written for the course',
    rights: 'original',
    stage: 8,
    kind: 'melody',
    key: 'A',
    time: [4, 4],
    tempo: 84,
    feel: 'shuffle',
    line:
      'C4e:1 ^D4e:3 E4q D4e:3 ^C4e:1 A3q:2 | G3q A3h.:2 | rw | rw | ' +
      'C4e:1 ^D4e:3 E4q D4e:3 ^C4e:1 A3q:2 | G3q A3h.:2 | rw | rw | ' +
      'E4e E4e G4q:3 G4e:3 ^E4e D4q:3 | A3e:2 C4e:1 D4q:3 C4q:1 A3q:2 | A3w:2 | rw',
    backing: 'A7 | A7 | A7 | A7 | D7 | D7 | A7 | A7 | E7 | D7 | A7 | A7',
    sections: [
      [1, 4],
      [5, 8],
      [9, 12],
    ],
    note: 'A line, the same line again, and an answer. The empty bars are part of it. Let the band have them.',
  },
  {
    id: 'slow-river',
    title: 'Slow River',
    origin: 'Written for the course',
    rights: 'original',
    stage: 8,
    kind: 'melody',
    key: 'A minor',
    time: [4, 4],
    tempo: 72,
    feel: 'ballad',
    line:
      'C4e@3:3 /D4e@3:3 E4q@2:1 A4h@1:1 | C5q@1:4 A4e@1:1 G4e@2:4 A4h@1:1 | G4q@2:4 E4e@2:1 D4e@3:3 E4h@2:1 | D4h.@3:3 rq | ' +
      'C4e@3:3 /D4e@3:3 E4q@2:1 A4h@1:1 | C5q@1:4 A4e@1:1 G4e@2:4 A4q@1:1 C5q@1:4 | G4q.@2:4 E4e@2:1 D4h@3:3 | C4e@3:3 /D4e@3:3 C4h.@3:1 | ' +
      'A4q.@1:1 G4e@2:4 A4q@1:1 C5q@1:4 | G4q.@2:4 E4e@2:1 D4h@3:3 | E4e@2:1 G4e@2:4 G4q@2:4 E4q@2:1 C4q@3:1 | D4h.@3:3 rq | ' +
      'C4e@3:3 /D4e@3:3 E4q@2:1 A4h@1:1 | C5q.@1:4 A4e@1:1 G4q@2:4 A4q@1:1 | G4q.@2:4 E4e@2:1 G4h@2:4 | A4w@1:1',
    backing: 'Am | F | C | G | Am | F | G | Am | F | G | C | G | Am | F | G | Am',
    variants: { F: 'small' },
    sections: [
      [1, 8],
      [9, 16],
    ],
    note: 'Up at the fifth fret the notes are rounder and last longer. Let each one ring for as long as it is written.',
  },
];

const A_GUITAR_ON_ITS_OWN: Song[] = [
  {
    id: 'first-snow',
    title: 'First Snow',
    origin: 'Written for the course',
    rights: 'original',
    stage: 9,
    kind: 'pick',
    key: 'C',
    time: [4, 4],
    tempo: 76,
    feel: 'folk',
    chart: 'C | Am | Fmaj7 | G | C | Am | Fmaj7 | G | Am | Em | Fmaj7 | C | Am | Em | Fmaj7 | G | C | Am | Fmaj7 | G | C | Am | Fmaj7 G | C',
    pick: 'p+1 . P 2 p 3 P .',
    melody:
      'G4h E4h | A4h E4h | A4q A4q C5q A4q | B4h. rq | C5h G4q G4q | A4h E4h | F4h G4q A4q | G4h. rq | ' +
      'C5q C5q B4q A4q | B4q A4q G4h | A4q A4q G4q F4q | E4h. rq | C5q C5q B4q A4q | B4q D5q B4q G4q | A4q G4q F4h | G4h. rq | ' +
      'G4q G4q E4h | A4h E4h | A4h C5q A4q | B4h. rq | C5h G4q G4q | A4h E4h | F4q A4q B4q D5q | C5w',
    lyrics: [
      [2, '[C]First snow, [Am]first light,'],
      [2, '[Fmaj7]Nobody a[G]bout.'],
      [2, '[C]Cat at the [Am]window'],
      [2, '[Fmaj7]Working it [G]out.'],
      [2, '[Am]Every fence post [Em]has a hat,'],
      [2, "[Fmaj7]Every car's a [C]hill."],
      [2, '[Am]All the things I [Em]had to do'],
      [2, 'Are [Fmaj7]under there [G]still.'],
      [2, '[C]Kettle on, [Am]boots on,'],
      [2, '[Fmaj7]Out past the [G]gate.'],
      [2, '[C]One set of [Am]footprints,'],
      [2, '[Fmaj7]And the [G]world can [C]wait.'],
    ],
    parts: [
      { name: 'Verse', from: 1, to: 8 },
      { name: 'Bridge', from: 9, to: 16 },
      { name: 'Verse', from: 17, to: 24 },
    ],
    note: 'The thumb keeps four even beats from the first bar to the last. Everything the fingers do falls around it.',
  },
  {
    id: 'red-river-bass',
    title: 'Red River Valley, on the Thick Strings',
    origin: 'Traditional, American, arranged for the course',
    rights: 'public-domain',
    source: 'Traditional song of the North American prairies, in print by 1896',
    stage: 9,
    kind: 'melody',
    key: 'C',
    time: [4, 4],
    tempo: 120,
    pickup: 2,
    feel: 'country',
    line:
      `{C} G2q:4 C3q | E3q ${C} E3q E3q | E3q ${C} D3q E3q | D3q ${C} C3q ${C} | C3q ${C} E3q E3q | ` +
      `E3q ${C} C3q E3q | G3q ${C} F3q:4 E3q | {G7} D3q ${brush('G7')} B2q ${brush('G7')} | D3q ${brush('G7')} G3q F3q:4 | ` +
      `{C} E3q ${C} E3q D3q | C3q ${C} D3q E3q | {F} G3q ${brush('F')} F3q ${brush('F')} | F3q ${brush('F')} A2q A2q | ` +
      `{G7} G2q ${brush('G7')} B2q C3q:3 | D3q ${brush('G7')} E3q:2 D3q | {C} C3q ${C} E3q ${C} | C3q [C]h.`,
    variants: { F: 'small' },
    backing: 'C | C | C | C | C | C | G7 | G7 | C | C | F | F | G7 | G7 | C | C',
    sections: [
      [1, 9],
      [10, 17],
    ],
    note: 'The thumb sings, and the strums keep out of its way. Hum the words as you go, and the tune will tell you which string comes next.',
  },
  {
    id: 'greensleeves-alone',
    title: 'Greensleeves, for One Guitar',
    origin: 'Traditional, English, sixteenth century, arranged for the course',
    rights: 'public-domain',
    source: "Traditional English tune, entered at Stationers' Hall in 1580",
    stage: 9,
    kind: 'melody',
    key: 'A minor',
    time: [3, 4],
    tempo: 88,
    pickup: 1,
    line:
      'A3q:2 | A2+C4h@5+2:01 D4q:3 | C3+E4q.@5+1:30 F4e:1 E4q | G2+D4h@6+2:23 B3q | E2+G3q.@6+3:00 A3e:2 B3q | A2+C4h@5+2:01 A3q:2 | A2+A3q.@5+3:02 G#3e:1 A3q:2 | E2+B3h@6+2:00 G#3q:1 | E2+E3h@6+4:02 A3q:2 | ' +
      'A2+C4h@5+2:01 D4q:3 | C3+E4q.@5+1:30 F4e:1 E4q | G2+D4h@6+2:23 B3q | E2+G3q.@6+3:00 A3e:2 B3q | A2+C4q.@5+2:01 B3e A3q:2 | E2+G#3q.@6+3:01 F#3e:4 G#3q:1 | A2+A3h.@5+3:02 | A2q C4q:1 E4q | ' +
      'C3+G4h.@5+1:34 | C3+G4q.@5+1:34 F#4e:2 E4q | G2+D4h@6+2:23 B3q | E2+G3q.@6+3:00 A3e:2 B3q | A2+C4h@5+2:01 A3q:2 | A2+A3q.@5+3:02 G#3e:1 A3q:2 | E2+B3h@6+2:00 G#3q:1 | E2+E3h.@6+4:02 | ' +
      'C3+G4h.@5+1:34 | C3+G4q.@5+1:34 F#4e:2 E4q | G2+D4h@6+2:23 B3q | E2+G3q.@6+3:00 A3e:2 B3q | A2+C4q.@5+2:01 B3e A3q:2 | E2+G#3q.@6+3:01 F#3e:4 G#3q:1 | A2+A3h.@5+3:02 | A2+A3+C4+E4h.@5+3+2+1:0210',
    backing: 'Am | C | G | Em | Am | Am | E | E | Am | C | G | Em | Am | E | Am | Am | C | C | G | Em | Am | Am | E | E | C | C | G | Em | Am | E | Am | Am',
    sections: [
      [1, 9],
      [10, 17],
      [18, 25],
      [26, 33],
    ],
    note: 'One bass note at the start of each bar, and the tune above it. Leave the bass finger down until the next one, so that it rings underneath.',
  },
  {
    id: 'lamplight',
    title: 'Lamplight',
    origin: 'Written for the course',
    rights: 'original',
    stage: 9,
    kind: 'melody',
    key: 'E minor',
    time: [3, 4],
    tempo: 84,
    line:
      'E2+G4e@6+1:01 G3e B3e G3e A4e@1:3 G3e | E2+B4e@6+1:03 G3e B3e G3e B3e G3e | A2+A4e@5+1:03 G3e B3e G3e G4e@1:1 G3e | D3+F#4e@4+1:01 G3e B3e G3e B3e G3e | ' +
      'C3+G4e@5+1:34 G3e B3e G3e F#4e@1:2 G3e | C3+E4e@5+1:30 G3e B3e G3e B3e G3e | B2+F#4e@5+1:24 A3e:3 B3e A3e:3 G4e@1:4 A3e:3 | B2+F#4e@5+1:24 A3e:3 B3e A3e:3 B3e A3e:3 | ' +
      'E2+G4e@6+1:01 G3e B3e G3e A4e@1:3 G3e | E2+B4e@6+1:03 G3e B3e G3e B3e G3e | A2+C5e@5+1:04 G3e B3e G3e B4e@1:3 G3e | A2+A4e@5+1:01 G3e B3e G3e B3e G3e | ' +
      'C3+G4e@5+1:34 G3e B3e G3e F#4e@1:2 G3e | B2+F#4e@5+1:24 A3e:3 B3e A3e:3 B3e A3e:3 | E2+E4e@6+1:00 G3e B3e G3e B3e G3e | E2+G3+B3+E4h.@6+3+2+1:0000 | ' +
      'D3+B4e@4+1:03 G3e B3e G3e B3e G3e | D3+A4e@4+1:01 G3e B3e G3e B3e G3e | C3+G4e@5+1:34 G3e B3e G3e F#4e@1:2 G3e | G2+G4e@6+1:23 G3e B3e G3e B3e G3e | ' +
      'A2+C5e@5+1:04 G3e B3e G3e B3e G3e | E2+B4e@6+1:03 G3e B3e G3e B3e G3e | A2+A4e@5+1:03 G3e B3e G3e G4e@1:1 G3e | B2+F#4e@5+1:24 A3e:3 B3e A3e:3 B3e A3e:3 | ' +
      'E2+G4e@6+1:01 G3e B3e G3e A4e@1:3 G3e | E2+B4e@6+1:03 G3e B3e G3e B3e G3e | A2+C5e@5+1:04 G3e B3e G3e B4e@1:3 G3e | A2+A4e@5+1:01 G3e B3e G3e B3e G3e | ' +
      'C3+G4e@5+1:34 G3e B3e G3e F#4e@1:2 G3e | B2+F#4e@5+1:24 A3e:3 B3e A3e:3 B3e A3e:3 | E2+E4e@6+1:00 G3e B3e G3e B3e G3e | E2+G3+B3+E4h.@6+3+2+1:0000',
    backing: 'Em | Em | Am | D | C | C | B7 | B7 | Em | Em | Am | Am | C | B7 | Em | Em | G | D | C | G | Am | Em | Am | B7 | Em | Em | Am | Am | C | B7 | Em | Em',
    sections: [
      [1, 8],
      [9, 16],
      [17, 24],
      [25, 32],
    ],
    note: 'The tune is on the thinnest string, one or two notes to a bar. Let it stand a little in front, with the open strings turning quietly behind it.',
  },
];

const UP_THE_NECK: Song[] = [
  {
    id: 'turn-it-down',
    title: 'Turn It Down, Grandpa',
    origin: 'Written for the course',
    rights: 'original',
    stage: 10,
    kind: 'strum',
    key: 'E',
    time: [4, 4],
    tempo: 108,
    feel: 'rock',
    chart:
      'E5 | E5 | G5 | A5 | E5 | E5 | G5 | A5 | D5 | A5 | D5 | A5 | D5 | A5 | E5 | E5 | ' + 'E5 | E5 | G5 | A5 | E5 | E5 | G5 | A5 | D5 | A5 | D5 | A5 | D5 | A5 | E5 | E5 | E5 | E5',
    strum: 'D.DDD.DD',
    variants: { G5: 'barre6', A5: 'barre6', D5: 'barre5' },
    melody:
      'E4q E4q B4q A4e G4e | E4q G4q E4h | G4q G4q D5q B4q | A4q G4q A4h | E4q E4e E4e B4q A4e G4e | E4q G4q E4h | G4q G4q D5q B4e B4e | A4q G4q A4h | ' +
      'D5e D5e D5q A4q A4q | E5e E5e E5h A4e A4e | D5q D5q A4q A4q | A4q G4e G4e A4h | D5e D5e D5q A4q A4q | E5e E5e E5h B4e B4e | B4q B4q E4q G4e A4e | B4q G4q E4h | ' +
      'E4q E4e E4e B4q A4e G4e | E4q G4q E4h | G4q G4q D5q B4q | A4q G4q A4h | E4q E4q B4q A4e G4e | E4q G4q E4h | G4q G4q D5q B4e B4e | A4q G4q A4h | ' +
      'D5e D5e D5q A4q A4q | E5e E5e E5h A4e A4e | D5q D5q A4q A4q | A4q G4e G4e A4h | D5e D5e D5q A4q A4q | E5e E5e E5h B4e B4e | B4q B4q E4q G4e A4e | B4q G4q E4h | rw | rw',
    lyrics: [
      [2, '[E5]Learned one chord and I liked it fine,'],
      [2, '[G5]Moved it up, now [A5]two are mine.'],
      [2, '[E5]Same old shape and a louder sound,'],
      [2, '[G5]Dog got up and he [A5]left the town.'],
      [2, '[D5]Turn it down, Grandpa, [A5]turn it down,'],
      [2, 'They can [D5]hear you on the [A5]far side of town.'],
      [2, '[D5]Turn it down, Grandpa, [A5]have a heart,'],
      [2, 'I said [E5]children, this is the quiet part.'],
      [2, '[E5]Neighbours came with a casserole,'],
      [2, '[G5]Said God bless your [A5]rock and roll.'],
      [2, '[E5]Please go in and please shut the door,'],
      [2, '[G5]Played them one and they [A5]asked for more.'],
      [2, '[D5]Turn it down, Grandpa, [A5]turn it down,'],
      [2, 'They can [D5]hear you on the [A5]far side of town.'],
      [2, '[D5]Turn it down, Grandpa, [A5]have a heart,'],
      [4, 'I said [E5]children, this is the quiet part.'],
    ],
    parts: [
      { name: 'Verse', from: 1, to: 8 },
      { name: 'Chorus', from: 9, to: 16 },
      { name: 'Verse', from: 17, to: 24 },
      { name: 'Chorus', from: 25, to: 34 },
    ],
    note: 'All down strums, and only the thick strings. From G5 to A5 the hand slides up two frets, and for D5 it moves over one string.',
  },
  {
    id: 'winds-got-up',
    title: "Wind's Got Up",
    origin: 'Written for the course',
    rights: 'original',
    stage: 10,
    kind: 'strum',
    key: 'A minor',
    time: [4, 4],
    tempo: 92,
    feel: 'rock',
    chart: 'Am | G | F | G | Am | G | F | G | F | G | Am | Am | F | G | Am | Am | ' + 'Am | G | F | G | Am | G | F | G | F | G | Am | Am | F | G | Am | Am',
    strum: 'D.DU.UDU',
    variants: { Am: 'barre6', G: 'barre6', F: 'barre6' },
    melody:
      'A4q A4q C5q B4e A4e | G4q A4q B4q G4q | A4q A4e G4e F4q G4e A4e | G4h. rq | A4q A4e A4e C5e C5e B4e A4e | B4q A4q G4h | A4q A4e G4e F4q F4q | G4h. rq | ' +
      'C5h A4h | D5h B4h | E5q D5q C5q B4q | A4h. rq | C5q C5e C5e A4q A4q | D5q D5q B4q B4q | C5q B4q A4h~ | A4h rh | ' +
      'A4q A4q C5q B4e A4e | G4q A4e A4e B4q G4q | A4e A4e A4e G4e F4e F4e G4q | G4h. rq | A4q A4e A4e C5q B4e A4e | B4q A4q B4q G4q | A4q A4q F4q F4e F4e | G4h. rq | ' +
      'C5h A4h | D5h B4h | E5q D5q C5q B4q | A4h. rq | C5q C5e C5e A4q A4q | D5q D5q B4q B4q | C5q B4q A4h~ | A4h rh',
    lyrics: [
      [2, "[Am]Wind's got up and the [G]dog won't settle,"],
      [2, '[F]Rain coming in off the [G]sea.'],
      [2, "[Am]Somebody's knocking or the [G]gate's come loose,"],
      [2, '[F]Nobody there but [G]me.'],
      [2, '[F]Blow, wind, [G]blow, wind,'],
      [2, '[Am]Rattle every pane,'],
      [2, "[F]I've got a fire and [G]six strings singing,"],
      [2, '[Am]Let it rain.'],
      [2, '[Am]Lights went out at a [G]quarter to seven,'],
      [2, "[F]Candle's in the kitchen somew[G]here."],
      [2, '[Am]Found a guitar in the [G]dark by feeling,'],
      [2, '[F]My hands knew it was [G]there.'],
      [2, '[F]Blow, wind, [G]blow, wind,'],
      [2, '[Am]Rattle every pane,'],
      [2, "[F]I've got a fire and [G]six strings singing,"],
      [2, '[Am]Let it rain.'],
    ],
    parts: [
      { name: 'Verse', from: 1, to: 8 },
      { name: 'Chorus', from: 9, to: 16 },
      { name: 'Verse', from: 17, to: 24 },
      { name: 'Chorus', from: 25, to: 32 },
    ],
    note: 'One shape at the fifth fret, the third and the first. Let go of the strings while the hand moves, and press again when it lands.',
  },
  {
    id: 'kitchen-radio',
    title: 'Kitchen Radio',
    origin: 'Written for the course',
    rights: 'original',
    stage: 10,
    kind: 'strum',
    key: 'D',
    time: [4, 4],
    tempo: 112,
    feel: 'motown',
    chart: 'D | A | Bm | G | D | A | Bm | G | G | A | D | Bm | G | A | D | D | ' + 'D | A | Bm | G | D | A | Bm | G | G | A | D | Bm | G | A | D | D',
    strum: 'D.DU.UDU',
    melody:
      'F#4q F#4e G4e A4q A4q | A4q B4q C#5h | D5q D5q B4q B4q | B4q A4q G4h | F#4q F#4e G4e A4q A4q | A4q B4q C#5h | D5q C#5q B4q A4q | B4h rq D5q | ' +
      'D5q B4q D5q D5q | E5q D5e D5e C#5q A4q | D5q D5e D5e A4q A4q | B4h. rq | B4e B4e B4e C#5e D5q B4e B4e | C#5q B4q A4q A4q | F#4q F#4q A4q F#4e E4e | D4h. rq | ' +
      'F#4q G4q A4q A4q | A4q B4q C#5h | D5q D5q B4q B4q | B4h. rq | F#4q G4q A4q A4q | A4q B4q C#5h | B4q D5q B4h | B4h rq D5q | ' +
      'D5q B4q D5q D5q | E5q D5e D5e C#5q A4q | D5q D5e D5e A4q A4q | B4h. rq | B4e B4e B4e C#5e D5q B4e B4e | C#5q B4q A4q A4q | F#4q F#4q A4q F#4e E4e | D4w',
    lyrics: [
      [2, '[D]Turn up the kitchen [A]radio,'],
      [2, '[Bm]Leave the dishes [G]in the sink.'],
      [2, "[D]They're playing one from [A]sixty eight,"],
      [2, '[Bm]That was ours, I [G]think.'],
      [2, 'And [G]oh, my knees are [A]not what they were,'],
      [2, "But [D]nobody's keeping [Bm]score."],
      [2, '[G]Come on over here, you, and [A]mind the cat,'],
      [2, "We've [D]got the whole kitchen floor."],
      [2, "[D]Supper's burning [A]in the pan,"],
      [2, "[Bm]Let it burn, it's [G]fine."],
      [2, "[D]You're still stepping [A]on my feet"],
      [2, '[Bm]In perfect [G]time.'],
      [2, 'And [G]oh, my knees are [A]not what they were,'],
      [2, "But [D]nobody's keeping [Bm]score."],
      [2, '[G]Come on over here, you, and [A]mind the cat,'],
      [2, "We've [D]got the whole kitchen floor."],
    ],
    parts: [
      { name: 'Verse', from: 1, to: 8 },
      { name: 'Chorus', from: 9, to: 16 },
      { name: 'Verse', from: 17, to: 24 },
      { name: 'Chorus', from: 25, to: 32 },
    ],
    note: 'B minor comes once every four bars. Aim for it early, and let A go a little before you need to.',
  },
];

export const ROAD_SONGS: Song[] = [...THE_SOUND_OF_THE_RECORDS, ...TAKING_A_SOLO, ...A_GUITAR_ON_ITS_OWN, ...UP_THE_NECK];
