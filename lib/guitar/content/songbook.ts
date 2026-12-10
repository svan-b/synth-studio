import type { Shelf, Song } from './types';

/**
 * The wider songbook: songs a learner picks for themselves, on three shelves.
 * No lesson brings them. Each opens once its chords have been taught.
 *
 * Every song is traditional, in the public domain, or was written for the
 * course. Where each tune's notes were checked:
 *
 *   Drunken Sailor       The Session, tune 15961, settings 30039 (verse) and
 *                        56633 (chorus rhythm), moved to A Dorian.
 *                        https://thesession.org/tunes/15961
 *   Whiskey in the Jar   The Session, tune 17938, setting 48523 (A major, with
 *                        words and chords), moved down a tone to G.
 *                        https://thesession.org/tunes/17938
 *   The Parting Glass    The Session, tune 6275: the E minor setting with words
 *                        in the comments, read against the B minor setting by
 *                        Joe Scott on the same page and setting 18108.
 *                        https://thesession.org/tunes/6275
 *   The Water Is Wide    The Session, tune 16776, setting 31956 (D major, in
 *                        four), moved up a fourth to G, read against settings
 *                        31970 and 53381. https://thesession.org/tunes/16776
 *   Danny Boy            The Session, tune 6867 ("The Derry Air"), setting 6867
 *                        in G, an octave lower. https://thesession.org/tunes/6867
 *   Skye Boat Song       The score in the English Wikipedia article "The Skye
 *                        Boat Song", read against The Session, tune 3690.
 *                        https://en.wikipedia.org/wiki/The_Skye_Boat_Song
 *   Spanish Ladies       The score in the English Wikipedia article "Spanish
 *                        Ladies" (the voice part, with its words).
 *                        https://en.wikipedia.org/wiki/Spanish_Ladies
 *   Fur Elise            The right hand of the piano course's "fur-elise"
 *                        (lib/piano/content/pieces.ts), an octave lower.
 *   Bourree in E minor   Mutopia Project edition 1743 (BWV 996, typeset by Rudy
 *                        Matela, public domain), the first eight measures, both
 *                        voices, read from its LilyPond source and the MIDI made
 *                        from it. The lute's low D in measure 7 is taken up to
 *                        the open D string, and the bass under the F sharp there
 *                        waits a beat, since both would need the D string.
 *                        https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1743
 *
 * Canon in C is Pachelbel's chord round on the course's picking pattern, and
 * Boogie in A is the open string shuffle that belongs to nobody. Headlights,
 * Low Tide and Side Street were written for the course: the chord rounds are
 * common property, and the tunes over them are new.
 */

/** The shelves, in the order the Songs page shows them. */
export const SHELVES: Array<{ id: Shelf; title: string; note: string }> = [
  { id: 'sing', title: 'Strum and sing', note: 'Songs people have sung for centuries, on chords you know.' },
  { id: 'grooves', title: 'Grooves', note: 'Written for this course, on the chord rounds that pop is built on.' },
  { id: 'fingers', title: 'Tunes and picking', note: 'Melodies and picked chords, from Bach to the boogie.' },
];

/** One measure of the Romance: a note on the first string, then the open B and G strings, three times, over the open low E. */
function ripple(a: string, b: string, c: string): string {
  const beat = (note: string, bass: boolean) => `${bass ? `E2+${note}et@6+1` : `${note}et@1`} B3et@2 G3et@3`;
  return [beat(a, true), beat(b, false), beat(c, false)].join(' ');
}

/** One measure of the shuffle: the open string with the note two frets up the next string, then four frets up, in pairs. */
function shuffle(low: string, fifth: string, sixth: string, strings: string, end = false): string {
  const a = `${low}+${fifth}e@${strings}`;
  const b = `${low}+${sixth}e@${strings}`;
  return end ? `${a} ${a} ${b} ${b} ${low}+${fifth}h@${strings}` : `${a} ${a} ${b} ${b} ${a} ${a} ${b} ${b}`;
}

const SHUFFLE_A = shuffle('A2', 'E3', 'F#3', '5+4');
const SHUFFLE_D = shuffle('D3', 'A3', 'B3', '4+3');
const SHUFFLE_E = shuffle('E2', 'B2', 'C#3', '6+5');

export const BOOK: Song[] = [
  // ---------------------------------------------------------- strum and sing
  {
    id: 'drunken-sailor',
    title: 'Drunken Sailor',
    origin: 'Traditional, sea shanty',
    stage: 3,
    kind: 'strum',
    key: 'A Dorian',
    time: [2, 4],
    tempo: 96,
    chart: 'Am | Am | G | G | Am | Am | Am G | Am | Am | Am | G | G | Am | Am | Am G | Am',
    strum: 'D.DU',
    melody:
      'E4e E4s E4s E4e E4s E4s | E4e A3e C4e E4e | D4e D4s D4s D4e D4s D4s | D4e G3e B3e D4e | E4e E4s E4s E4e E4s E4s | E4e F#4e G4e A4e | G4e E4e D4e B3e | A3q A3q | E4q E4e. E4s | E4e A3e C4e E4e | D4q D4e. D4s | D4e G3e B3e D4e | E4q E4e. E4s | E4e F#4e G4e A4e | G4e E4e D4e B3e | A3q A3q',
    sections: [
      [1, 8],
      [9, 16],
    ],
    lyrics: [
      [2, '[Am]What shall we do with the drunken sailor,'],
      [2, '[G]what shall we do with the drunken sailor,'],
      [2, '[Am]what shall we do with the drunken sailor,'],
      [2, '[Am]early [G]in the [Am]morning?'],
      [2, '[Am]Way, hay, and up she rises,'],
      [2, '[G]way, hay, and up she rises,'],
      [2, '[Am]way, hay, and up she rises,'],
      [2, '[Am]early [G]in the [Am]morning.'],
    ],
    note: 'Two chords, A minor and G, a tone apart. The tune says the same thing on each of them, then climbs for "early in the morning".',
    shelf: 'sing',
    blurb: 'A whole song on two chords, and everybody in the room knows the chorus.',
  },
  {
    id: 'whiskey-in-the-jar',
    title: 'Whiskey in the Jar',
    origin: 'Traditional, Irish',
    stage: 3,
    kind: 'strum',
    key: 'G',
    time: [4, 4],
    tempo: 108,
    pickup: 0.5,
    chart: 'G | Em | C | G D | G | Em | C | G | D | G | C | G D G .',
    strum: 'D.DUD.DU',
    melody:
      'D5e | D5e. D5s D5e E5e D5e B4q D5e | E5e. E5s E5e F#5e E5e B4q D5e | E5e E5e E5e F#5e G5s G5e. F#5e E5e | D5e D5e G5e F#5e E5e D5e B4e C5e | D5e. D5s D5e E5e D5e B4q D5e | E5e. E5s E5e F#5e E5e B4q D5s D5s | E5q E5e F#5e G5e. G5s F#5e E5e | D5e B4e G5e F#5e E5e D5e B4e G4e | A4e A4s A4s A4e A4s A4s A4h | re B4e B4e. A4s B4e D5e D5q | re E5e E5e. D5s E5s F#5e. G5e E5e | D5e B4e A4e B4e G4h',
    sections: [
      [1, 4],
      [5, 8],
      [9, 12],
    ],
    lyrics: [
      [2, 'As [G]I was going over the [Em]far famed Kerry mountains, I'],
      [2, '[C]met with Captain Farrell and his [G]money he was [D]counting. I'],
      [2, '[G]first produced my pistol and [Em]then produced my rapier, saying'],
      [2, '[C]stand and deliver, for you [G]are the bold deceiver. Musha'],
      [2, '[D]ring dum a doo dum a da, [G]whack fol the daddy-o,'],
      [2, "[C]whack fol the daddy-o, there's [G]whis[D]key in the [G]jar."],
    ],
    note: 'The verse walks G, E minor, C and back to G, twice. The chorus starts on D, with every word of "ring dum a doo dum a da" on one note.',
    shelf: 'sing',
    blurb: 'A highwayman, a betrayal and a chorus to shout, all on the four chords of stage 3.',
  },

  {
    id: 'parting-glass',
    title: 'The Parting Glass',
    origin: 'Traditional, Scottish and Irish',
    stage: 3,
    kind: 'strum',
    key: 'E minor',
    time: [4, 4],
    tempo: 76,
    pickup: 1,
    chart: 'Em | G D | Em | G | Em | G D | Em D | Em | G | D | Am | G | Em | G D | Em D | Em',
    strum: 'D.D.D.D.',
    melody:
      'B4e A4e | G4q E4q E4q D4e E4e | G4q G4q A4q G4e A4e | B4q B4q B4e A4e G4e A4e | B4q D4q D4q B4e A4e | G4q E4q E4q D4e E4e | G4q G4q A4q G4e A4e | B4q E5q D5e B4e A4e B4e | G4q E4q E4q B4q | D5e B4e D5e E5e D5q B4q | D5e B4e D5e E5e D5q B4q | C5q B4q B4e A4e G4e A4e | B4q D4q D4q B4e A4e | G4q E4q E4q D4e E4e | G4q G4q A4q G4e A4e | B4q E5q D5e B4e A4e B4e | G4q E4q E4h',
    lyrics: [
      [4, "Of [Em]all the money [G]e'er I [D]had, I [Em]spent it in good [G]company. And"],
      [4, "[Em]all the harm I've [G]ever [D]done, a[Em]las, it [D]was to [Em]none but me. And"],
      [4, "[G]all I've done for [D]want of wit, to [Am]memory now I [G]can't recall. So"],
      [4, '[Em]fill to me the [G]parting [D]glass, good [Em]night and [D]joy be [Em]with you all.'],
    ],
    note: 'A farewell song, slow and unhurried. D comes for the last two beats of a bar, on "had", "done" and "glass", so change on the third beat.',
    shelf: 'sing',
    blurb: 'The song for the end of the night, and four chords you already have.',
  },
  {
    id: 'water-is-wide',
    title: 'The Water Is Wide',
    origin: 'Traditional, English and Scottish',
    stage: 3,
    kind: 'strum',
    key: 'G',
    time: [4, 4],
    tempo: 80,
    pickup: 3,
    chart: 'G | C | G | G D | Em | C | D | D7 | G | C | Em | Am | D | D | G | G',
    strum: 'D.DUD.DU',
    melody:
      'D4q G4e G4e A4q | B4w~ | B4q B4e A4e G4q E4q | D4w~ | D4q D4q G4q F#4q | G4w~ | G4q A4e B4e C5q B4q | A4w~ | A4q A4q B4q C5q | D5w~ | D5q C5e B4e A4q G4q | B4w~ | B4q A4q G4q E4q | D4w~ | D4q D4q E4e G4q A4e | G4w~ | G4q rq rh',
    lyrics: [
      [4, "The water is [G]wide, I [C]cannot get [G]o'er, and [D]neither"],
      [4, '[Em]have [C]I wings to [D]fly. [D7]Give me a'],
      [4, '[G]boat [C]that will carry [Em]two, [Am]and both shall'],
      [4, '[D]row, my love and [G]I.'],
    ],
    note: 'Each line of the words ends on a long note, held across the bar line while the chord changes under it. Strum gently and let the tune take its time.',
    shelf: 'sing',
    blurb: 'A slow, wide open tune that people have sung for three hundred years.',
  },
  {
    id: 'danny-boy',
    title: 'Danny Boy',
    origin: 'Traditional Irish air, words by Frederic Weatherly, 1913',
    stage: 3,
    kind: 'strum',
    key: 'G',
    time: [4, 4],
    tempo: 72,
    pickup: 1.5,
    chart: 'G G7 | C | G Em | A7 D7 | G G7 | C | G D7 | G | G C | G | Em C | A7 D7 | G C | G | Em D7 | G',
    strum: 'D.D.D.D.',
    melody:
      'F#3e G3e A3e | B3q. A3e B3e E4e D4e B3e | A3e G3e E3q re G3e B3e C4e | D4q. E4e D4e B3e G3e B3e | A3h re F#3e G3e A3e | B3q. A3e B3e E4e D4e B3e | A3e G3e E3q re F#3e G3e A3e | B3q. C4e B3e A3e G3e A3e | G3h re D4e E4e F#4e | G4q. F#4e F#4e E4e D4e E4e | D4e B3e G3q re D4e E4e F#4e | G4q. F#4e F#4e E4e D4e B3e | A3h re D4e D4e D4e | B4q. A4e A4e G4e E4e G4e | D4e B3e G3q re F#3e G3e A3e | B3e E4e D4e B3e A3e G3e E3e F#3e | G3w',
    lyrics: [
      [4, 'Oh Danny [G]boy, the [G7]pipes, the pipes are [C]calling, from glen to [G]glen, and [Em]down the mountain [A7]side. [D7]The summer\'s'],
      [4, "[G]gone, and [G7]all the roses [C]falling, 'tis you, 'tis [G]you must [D7]go and I must [G]bide. But come ye"],
      [4, "[G]back when [C]summer's in the [G]meadow, or when the [Em]valley's [C]hushed and white with [A7]snow. [D7]'Tis I'll be"],
      [4, '[G]here in [C]sunshine or in [G]shadow, oh Danny [Em]boy, oh Danny [D7]boy, I love you [G]so.'],
    ],
    note: 'The chords move every two beats for much of the song, so strum once on each beat and count two strums to a chord. The tune climbs a little higher in each line, to its top note on "here".',
    shelf: 'sing',
    blurb: 'Perhaps the best loved tune there is, and every chord is one you know.',
  },
  {
    id: 'skye-boat-song',
    title: 'Skye Boat Song',
    origin: 'Traditional Scottish air, words by Harold Boulton, 1884',
    stage: 3,
    kind: 'strum',
    key: 'G',
    time: [6, 8],
    tempo: 80,
    chart: 'G | D | G C | D | G | D | G C | G | Em | Am | Em | C | Em | Am | Em | D | G | D | G C | D | G | D | G C | G',
    strum: 'D..D..',
    melody:
      'D4e. E4s D4e G4q G4s G4s | A4e. B4s A4e D5q. | B4e. A4s B4e E4q E4e | D4q. rq. | D4e. E4s D4e G4q G4e | A4e. B4s A4e D5q. | B4e. A4s B4e E4q E4e | G4h. | B4e G4e B4e B4q. | A4e E4e A4e A4q. | G4e E4e G4e G4q G4e | E4h. | B4e G4e B4e B4q. | A4e E4e A4e A4q. | G4e E4e G4e G4q G4e | E4q. D4q. | D4e. E4s D4e G4q G4s G4s | A4e. B4s A4e D5q. | B4e. A4s B4e E4q E4e | D4q. rq. | D4e. E4s D4e G4q G4e | A4e. B4s A4e D5q. | B4e. A4s B4e E4q E4e | G4h.',
    sections: [
      [1, 8],
      [9, 16],
      [17, 24],
    ],
    lyrics: [
      [4, '[G]Speed, bonnie boat, like a [D]bird on the wing, [G]onward, the [C]sailors [D]cry.'],
      [4, "[G]Carry the lad that's [D]born to be king [G]over the [C]sea to [G]Skye."],
      [4, '[Em]Loud the winds howl, [Am]loud the waves roar, [Em]thunderclaps rend the [C]air.'],
      [4, '[Em]Baffled, our foes [Am]stand by the shore, [Em]follow they will not [D]dare.'],
      [4, '[G]Speed, bonnie boat, like a [D]bird on the wing, [G]onward, the [C]sailors [D]cry.'],
      [4, "[G]Carry the lad that's [D]born to be king [G]over the [C]sea to [G]Skye."],
    ],
    note: 'Six eight time, rocking like a boat: two slow beats to the bar, and a strum on each. The verse in the middle turns to the minor chords, then the chorus comes home.',
    shelf: 'sing',
    blurb: 'A rowing song that sways, with a chorus that comes round twice.',
  },
  {
    id: 'spanish-ladies',
    title: 'Spanish Ladies',
    origin: 'Traditional, English sea song',
    stage: 3,
    kind: 'strum',
    key: 'E minor',
    time: [3, 4],
    tempo: 126,
    pickup: 1,
    chart: 'Em | Em | G | Em | Em | Em | G | D | Em | D | G | Em | C | G | Em . D | Em | Em | Em | G | Em | Em | Em | G | D | Em | D | G | Em | C | G | Em . D | Em',
    strum: 'B.D.D.',
    melody:
      'B3q | E4q E4q F#4q | E4h E4e F#4e | G4q F#4q E4q | E4e D4e B3q B3q | E4q E4q F#4q | E4q. E4e F#4q | G4q A4q G4q | F#4h F#4q | G4q F#4q G4q | A4q G4q A4e A4e | B4e A4e G4q E4q | E4e D4e B3q B4e A4e | G4q E4q E4q | E4e D4e B3q A3q | B3q G4q F#4q | E4h B3e B3e | E4q E4q F#4q | E4h E4e F#4e | G4q F#4q E4q | E4e D4e B3q B3q | E4q E4q F#4q | E4h F#4q | G4q A4q G4q | F#4h F#4q | G4q F#4q G4q | A4q G4q A4e A4e | B4e A4e G4q E4q | E4e D4e B3q B4e A4e | G4q E4q E4q | E4e D4e B3q A3q | B3q G4q F#4q | E4h.',
    sections: [
      [1, 8],
      [9, 16],
      [17, 24],
      [25, 32],
    ],
    lyrics: [
      [4, 'Fare[Em]well and adieu to [G]you, Spanish [Em]ladies, fare'],
      [4, '[Em]well and adieu to you, [G]ladies of [D]Spain; for'],
      [4, "[Em]we've received [D]orders for to [G]sail for old [Em]England, but we"],
      [4, '[C]hope in a [G]short time to [Em]see you [D]a[Em]gain. We will'],
      [4, "[Em]rant and we'll roar like [G]true British [Em]sailors, we'll"],
      [4, "[Em]rant and we'll roar all [G]on the salt [D]seas, un"],
      [4, '[Em]til we strike [D]soundings in the [G]channel of old [Em]England: from'],
      [4, '[C]Ushant to [G]Scilly is [Em]thirty [D]five [Em]leagues.'],
    ],
    note: 'A sailors\' waltz in E minor, with a bass note and two strums to each bar. The verse and the chorus share one tune. Near the end of each, D comes for a single beat before E minor closes the line.',
    shelf: 'sing',
    blurb: 'A song of the old navy in a minor key, with a chorus built for a crowd.',
  },

  // -------------------------------------------------- fingerstyle and melody
  {
    id: 'fur-elise',
    title: 'Für Elise, opening',
    origin: 'Ludwig van Beethoven, 1810',
    stage: 4,
    kind: 'melody',
    key: 'A minor',
    time: [3, 8],
    tempo: 60,
    pickup: 0.5,
    line: 'E4s D#4s:4 | E4s D#4s:4 E4s B3s D4s:3 C4s:1 | A3e:2 rs C3s:3 E3s:2 A3s:2 | B3e rs E3s:2 G#3s:1 B3s | C4e:1 rs E3s:2 E4s D#4s:4 | E4s D#4s:4 E4s B3s D4s:3 C4s:1 | A3e:2 rs C3s:3 E3s:2 A3s:2 | B3e rs E3s:2 C4s:1 B3s | A3q:2',
    sections: [
      [1, 5],
      [6, 9],
    ],
    note: 'The rocking start is the open E string against the fourth fret of the B string, with the little finger. Three quick beats to a bar. Let the low notes climb back up to the tune without a gap.',
    shelf: 'fingers',
    blurb: 'The opening everyone knows, and all of it sits in the first four frets.',
  },
  {
    id: 'bourree',
    title: 'Bourrée in E minor, opening',
    origin: 'Johann Sebastian Bach, about 1710',
    stage: 5,
    kind: 'melody',
    key: 'E minor',
    time: [4, 4],
    tempo: 84,
    pickup: 1,
    line: 'G2+E4e F#2+F#4e | E2+G4q A2+F#4e E4e B2+D#4q A2+E4e F#4e | G2+B3q F#2+C#4e D#4e E2+E4q F#2+D4e C4e | G2+B3q A2+A3e G3e B2+F#3q A2+G3e A3e | G2+B3e A3e B2+G3e F#3e E2+E3e F#2e G2+E4e F#2+F#4e | E2+G4q A2+F#4e E4e B2+D#4q A2+E4e F#4e | G2+B3q F#2+C#4e D#4e E2+E4q F#2+D4e C4e | G2+B3q C3+A3e G3e F#3q D3e G3e | G2+B2+D3+G3h. rq',
    sections: [
      [1, 5],
      [6, 9],
    ],
    note: 'Two tunes at once. The thumb walks a bass line on the three thick strings, one note to a beat, while the fingers play the melody above it. Where the top line climbs the bass steps down, from the very first two notes. Take it slowly enough that both stay even.',
    shelf: 'fingers',
    blurb: 'Bach on six strings, a melody and a walking bass that fit under one hand in the first four frets.',
  },
  {
    id: 'canon-in-c',
    title: 'Canon in C, picked',
    origin: "The chords of Johann Pachelbel's Canon, about 1680, moved to C",
    stage: 5,
    kind: 'pick',
    key: 'C',
    time: [4, 4],
    tempo: 72,
    chart: 'C | G | Am | Em | Fmaj7 | C | Fmaj7 | G | C | G | Am | Em | Fmaj7 | C | Fmaj7 | G | C',
    pick: 'p 3 2 3 1 3 2 3',
    sections: [
      [1, 8],
      [9, 17],
    ],
    note: 'Eight chords that come round again, each for one bar, with the picking pattern you know. The thumb finds a new bass string for nearly every chord, so watch it and let the fingers look after themselves.',
    shelf: 'fingers',
    blurb: 'Three hundred years old, and its chords still turn up in wedding music and pop ballads.',
  },
  {
    id: 'boogie-in-a',
    title: 'Boogie in A',
    origin: 'Written for the course, on the traditional boogie pattern',
    stage: 4,
    kind: 'melody',
    key: 'A',
    time: [4, 4],
    tempo: 96,
    line: [SHUFFLE_A, SHUFFLE_A, SHUFFLE_A, SHUFFLE_A, SHUFFLE_D, SHUFFLE_D, SHUFFLE_A, SHUFFLE_A, SHUFFLE_E, SHUFFLE_D, SHUFFLE_A, shuffle('A2', 'E3', 'F#3', '5+4', true)].join(' | '),
    sections: [
      [1, 4],
      [5, 8],
      [9, 12],
    ],
    study: true,
    note: 'Two strings at a time: an open string and the second fret of the next string up, twice, then the fourth fret, twice. The same shape on the A, D and low E strings makes a whole twelve bar blues. Pick down on every note and keep it even.',
    shelf: 'fingers',
    blurb: 'The riff under a thousand rock and roll records, on open strings and two fingers.',
  },

  // ----------------------------------------------- grooves written for the course
  {
    id: 'headlights',
    title: 'Headlights',
    origin: 'Written for the course',
    stage: 3,
    kind: 'strum',
    key: 'G',
    time: [4, 4],
    tempo: 104,
    chart: 'G | D | Em | C | G | D | Em | C | G | D | Em | C | G | D | Em | C',
    strum: 'D.DU.UDU',
    melody:
      'G4e A4e B4q D5h | D5q A4q F#4h | E4e F#4e G4q B4h | C5q G4q E4h | B4e C5e D5q G5h | F#5q D5q A4h | G4e A4e B4q E5h | E5q D5q C5h | D5q. B4e D5q B4q | D5q. A4e F#4h | E5q. B4e E5q B4q | E5q. C5e G4h | G4e A4e B4q D5h | D5q A4q F#4q A4q | G4q B4q E5q D5q | C5q A4q G4h',
    study: true,
    note: 'G, D, E minor, C, round and round, in the order a great many pop songs use. The strum never changes. Keep the hand moving and let the chords go by under it.',
    shelf: 'grooves',
    blurb: 'The four chords of countless hits, round and round.',
  },
  {
    id: 'low-tide',
    title: 'Low Tide',
    origin: 'Written for the course',
    stage: 5,
    kind: 'strum',
    key: 'A minor',
    time: [4, 4],
    tempo: 76,
    chart: 'Am | G | Fmaj7 | E | Am | G | Fmaj7 | E | Am | G | Fmaj7 | E | Am | G | Fmaj7 E | Am',
    strum: 'D.DU.UDU',
    melody:
      'E5h C5q A4q | D5h B4q G4q | C5h A4q F4q | E4q G#4q B4h | A4q C5q E5h | D5q. C5e B4h | A4q C5q F5q E5q | E5h B4q G#4q | A4q B4q C5q E5q | D5q B4q G4h | F4q G4q A4q C5q | B4h G#4h | E5h C5q A4q | D5h B4q G4q | C5q A4q B4q G#4q | A4w',
    study: true,
    note: 'Four chords stepping down from A minor to E, the sound of Spanish guitar and of a hundred rock songs. The E chord pulls hard back to A minor each time round.',
    shelf: 'grooves',
    blurb: 'The dark descending round behind flamenco and a great deal of rock.',
  },
  {
    id: 'side-street',
    title: 'Side Street',
    origin: 'Written for the course',
    stage: 3,
    kind: 'strum',
    key: 'D',
    time: [4, 4],
    tempo: 108,
    chart: 'D | C | G | D | D | C | G | D | D | C | G | D | D | C | G | D',
    strum: 'D.DUD.DU',
    melody:
      'F#4q A4q D5h | E5q C5q G4h | G4q B4q D5q B4q | A4h F#4h | F#4q A4q D5q F#5q | E5q. D5e C5h | B4q D5q G4q B4q | A4w | D5e D5e D5q A4h | C5e C5e C5q G4h | B4e B4e B4q D5h | D5q A4q F#4h | F#4q A4q D5h | E5q C5q G4q C5q | B4q D5q B4q G4q | F#4q E4q D4h',
    study: true,
    note: 'D, then C where the ear expects something brighter, then G and home. That C is the rock sound, a chord built on the flattened seventh note of the scale.',
    shelf: 'grooves',
    blurb: 'Three chords with a rock swagger, built on the note the major scale leaves out.',
  },
];

/**
 * Held back: written and checked, but not in the catalog, because the familiar
 * form of each tune carries a rights doubt. Nothing here reaches a learner.
 *
 *   Scarborough Fair     The score "Version commonly used today" in the English
 *                        Wikipedia article "Scarborough Fair (ballad)", moved
 *                        from D Dorian down a fourth to A Dorian.
 *                        https://en.wikipedia.org/wiki/Scarborough_Fair_(ballad)
 *   Spanish Romance      Mutopia Project edition 795 (typeset by Jeff Covey from
 *                        a manuscript), measures 1 to 4 of its LilyPond source,
 *                        read against the MIDI made from it.
 *                        https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=795
 */
export const HELD: Song[] = [
  // Held: the tune sung today was first written down in 1947, so it may not be free everywhere.
  {
    id: 'scarborough-fair',
    title: 'Scarborough Fair',
    origin: 'Traditional, English',
    stage: 3,
    kind: 'strum',
    key: 'A Dorian',
    time: [3, 4],
    tempo: 100,
    chart: 'Am | Am | G | Am | C | Am | C D . | Am | Am | C | C | G | Am | G | Em | Am',
    strum: 'B.D.D.',
    melody:
      'A3h A3q | E4e E4q. E4q | B3q. C4e B3q | A3h. | rq E4q G4q | A4h G4q | E4q F#4q D4q | E4h A4q | A4h A4q | G4h E4q | E4q D4q C4q | B3h. | A3h E4q | D4h C4q | B3q A3q G3q | A3h.',
    lyrics: [
      [4, '[Am]Are you going to [G]Scarborough [Am]Fair?'],
      [4, '[C]Parsley, [Am]sage, rose[C]ma[D]ry and [Am]thyme. Re'],
      [4, '[Am]member [C]me to one who lives [G]there,'],
      [4, '[Am]she once [G]was a [Em]true love of [Am]mine.'],
    ],
    note: 'A waltz in an old scale, A minor with a brighter sixth note. Listen for the D chord on "rosemary": that F sharp is what makes it sound like no other key.',
    shelf: 'sing',
    blurb: 'One of the oldest tunes still sung, and it sounds like nothing else you know.',
  },
  // Held: an anonymous piece, but one with a Spanish copyright credit against it.
  {
    id: 'spanish-romance',
    title: 'Spanish Romance, opening',
    origin: 'Anonymous, nineteenth century',
    stage: 5,
    kind: 'melody',
    key: 'E minor',
    time: [3, 4],
    tempo: 72,
    line: [
      ripple('B4', 'B4', 'B4'),
      ripple('B4', 'A4', 'G4'),
      ripple('G4', 'F#4', 'E4'),
      ripple('E4', 'G4', 'B4'),
      ripple('B4', 'B4', 'B4'),
      ripple('B4', 'A4', 'G4'),
      ripple('G4', 'F#4', 'E4'),
      'E2+G3+B3+E4h.@6+3+2+1',
    ].join(' | '),
    sections: [
      [1, 4],
      [5, 8],
    ],
    note: 'The tune is on the first string, at frets 7, 5, 3 and 2, and the open B and G strings ripple under it, three notes to a beat. The thumb adds the open low E at the start of each bar. These are the first four bars played twice, closed on the open strings of E minor: the piece goes on with a barre at the fifth fret, which can wait.',
    shelf: 'fingers',
    blurb: 'The piece that makes people ask how long you have been playing. Only one finger is ever down.',
  },
];
