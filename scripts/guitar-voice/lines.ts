/**
 * Every line the teacher's voice may say, for make.py to record: the lines of
 * the lessons, each whole, and the sentences and clauses that the coach and
 * the rooms put their other lines together from (see lib/guitar/audio/words.ts).
 *
 * Prints JSON: the name of each recording, its words, and the words as the
 * synthesiser is to read them. Run it through make.py.
 */

import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { clausesOf, clipName, plainWords, sentencesOf } from '../../lib/guitar/audio/words';
import { allLessons, allSongs, resolveMusic, songScore } from '../../lib/guitar/content/catalog';
import { SAMPLE, lessonLines } from '../../lib/guitar/content/spoken';
import type { FollowResult } from '../../lib/guitar/engine/follow';
import { inWords } from '../../lib/guitar/learn/coach';
import { DRILL_LABEL } from '../../lib/guitar/learn/planner';
import { SMALL_CHORDS } from '../../lib/guitar/learn/shapes';
import { playedStrings, sayChord, shapesOf } from '../../lib/guitar/music/chords';
import { changeWords, landingWords } from '../../lib/guitar/music/hand';
import { chordsUsed } from '../../lib/guitar/music/score';
import { STRING_NAME, sayLetter, type StringNo } from '../../lib/guitar/music/theory';

const lines = new Map<string, string>();
/** What two lines have to share to be one recording. */
const bare = (t: string) => t.toLowerCase().replace(/["“”]/g, '').replace(/[.,:;!\s]+$/, '');
const add = (text: string) => {
  const words = plainWords(text);
  if (!/[a-z0-9]/i.test(words)) return;
  const name = clipName(words);
  // Where the same words come with and without a full stop, the one that ends the sentence is kept.
  const had = lines.get(name);
  if (had !== undefined && clipName(had) === name && bare(had) !== bare(words)) throw new Error(`"${had}" and "${words}" have the same name`);
  if (had === undefined || (!/[.?!,]$/.test(had) && /[.?!,]$/.test(words)) || (had.endsWith(',') && words.endsWith('.'))) lines.set(name, words);
};
/** A line said a sentence at a time. */
const say = (...texts: string[]) => texts.forEach((t) => sentencesOf(t).forEach(add));
const range = (from: number, to: number, by = 1) => Array.from({ length: Math.floor((to - from) / by) + 1 }, (_, i) => from + i * by);

// ------------------------------------------------------- what is taught

for (const lesson of allLessons()) {
  lessonLines(lesson).forEach(add);
  add(lesson.title);
}
const songs = allSongs().filter((s) => s.rights !== 'own');
for (const s of songs) add(`${s.title}.`);

// ------------------------------------------------------- chords, notes and strings

/** Changes that come up in a song or a lesson, each way. */
const pairs = new Set<string>();
const chords = new Set<string>(['C', 'D', 'Dm', 'E', 'Em', 'F', 'G', 'A', 'Am', 'Bm', 'B7', 'E7', 'A7', 'D7', 'G7', 'C7', 'B', 'Bb', 'Fm', 'Gm', 'Cm', 'F#m', 'C#m', 'G#m', 'Eb', 'Ab', 'F#', 'C#', 'Bbm', 'Ebm', 'D#m']);
const pair = (a: string, b: string) => {
  if (a === b) return;
  pairs.add(`${a} ${b}`);
  pairs.add(`${b} ${a}`);
};
const pairsIn = (list: string[]) => list.forEach((c, i) => i > 0 && pair(list[i - 1], c));
for (const s of songs) {
  if (s.kind === 'melody') continue;
  const score = songScore(s.id);
  chordsUsed(score).forEach((c) => chords.add(c));
  pairsIn(score.steps.map((st) => st.strum?.chord).filter((c): c is string => Boolean(c)));
}
/** The chords whose strings a lesson checks one by one. */
const checked = new Set<string>();
for (const l of allLessons())
  for (const st of l.steps) {
    if (st.kind === 'changes') pair(st.from, st.to);
    if (st.kind === 'strings') checked.add(st.chord);
    if (st.kind === 'play' || st.kind === 'listen') chordsUsed(resolveMusic(st.music)).forEach((c) => chords.add(c));
  }
const COMMON = ['C', 'D', 'E', 'G', 'A', 'Em', 'Am', 'Dm', 'F', 'Bm'];
for (const a of COMMON) for (const b of COMMON) pair(a, b);
pairs.forEach((p) => p.split(' ').forEach((c) => chords.add(c)));

pairs.forEach((p) => {
  const [a, b] = p.split(' ');
  add(`${sayChord(a)} to ${sayChord(b)}.`);
  // What links the two for the hand, in every way either can be held.
  add(`From ${a} to ${b},`);
  for (const from of shapesOf(a))
    for (const to of shapesOf(b)) {
      const [first, ...rest] = sentencesOf(changeWords(from, to) ?? landingWords(to) ?? landingWords(from) ?? '');
      if (!first) continue;
      // The chords stand in a clause of their own at the head of it.
      add(first.replace(/^(From|For) [^,]+, /, ''));
      rest.forEach(add);
    }
});
chords.forEach((c) => {
  const name = sayChord(c);
  add(`${name}.`);
  add(`to ${name}.`);
  add(`That sounded like ${name}.`);
  add(`Hold ${name}.`);
  add(`Land on ${name}.`);
  add(`For ${name},`);
  // Where a chord has a small shape to begin with, there is a time to try the whole one.
  if (SMALL_CHORDS.includes(c)) {
    add(`This time with the full ${name}.`);
    add(`The small ${name} is there too,`);
  }
});
// Songs of the learner's own can hold any chord. The band calls them out, and a change between two of them is said in two halves.
for (const root of ['C', 'C#', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#', 'Ab', 'A', 'Bb', 'B'])
  for (const kind of ['', 'm', '7', 'm7', 'maj7']) {
    const name = sayChord(root + kind);
    add(`${name}.`);
    add(`to ${name}.`);
  }
for (const c of ['C', 'D', 'E', 'G', 'A', 'F', 'Em', 'Am', 'Dm', 'Bm', 'E7', 'A7', 'D7', 'G7', 'B7', 'C7']) {
  const minor = /m$/.test(c);
  for (const lead of ['It was', 'Right. It was']) say(minor ? `${lead} ${sayChord(c)}.` : `${lead} ${sayChord(c)}, major.`);
}

const NOTES = ['A', 'A#', 'B', 'C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#'].map(sayLetter);
for (const n of NOTES) {
  add(`That was ${n}.`);
  add(`That was ${n},`);
  add(`not ${n}.`);
  add(`${n}.`);
}
say('Play the string open, with no fingers on it.');
for (const s of [6, 5, 4, 3, 2, 1] as StringNo[]) {
  const name = STRING_NAME[s];
  say(
    `The open ${name} string did not ring. A finger is probably leaning on it. Arch your fingers a little more.`,
    `The ${name} string did not ring clearly.`,
    `Check the ${name} string.`,
    `That was the ${name} string.`,
    `Yes, the ${name} string.`,
    `It was the ${name} string.`,
    `The ${name} string should ring open as ${sayLetter(name.replace(/^low |^high /, ''))}, so check that no finger is pressing it.`,
  );
}
for (const f of [1, 2, 3, 4]) say(`Press with the tip of finger ${f}, just behind the fret.`);
checked.forEach((c) => {
  add(`That is a clean ${sayChord(c)}.`);
  for (const shape of shapesOf(c))
    for (const s of playedStrings(shape)) {
      const fret = shape.frets[6 - s] ?? 0;
      if (fret > 0) add(`Check that finger ${shape.fingers[6 - s]} is at fret ${fret} on the ${STRING_NAME[s]} string.`);
    }
});
say('Every string rang. Done. The red strings needed another try. They will ring more easily each day. Every string, found by name.');

// ------------------------------------------------------- numbers

for (const n of range(40, 100, 5)) {
  add(`at ${n} percent of its speed.`);
  add(`at ${n} percent.`);
  add(`${n} percent.`);
}
for (const n of range(1, 32)) {
  add(`measure ${n}.`);
  add(`around measure ${n}.`);
}
for (const n of range(1, 12)) {
  add(`line ${n}.`);
  add(`Join lines ${n} and ${n + 1}.`);
}
for (const n of range(1, 90)) add(n === 1 ? '1 changes.' : `${n} changes.`);
for (const n of range(2, 20)) add(`That change takes you about ${n} seconds now.`);
for (const n of range(1, 9)) say(`Capo at fret ${n}. The capo stays at fret ${n}. Move the capo to fret ${n}. Put the capo at fret ${n}. At fret ${n} it is in the key of the record.`);

// ------------------------------------------------------- the coach

/** The sentences and clauses written out in full in a file. What stands beside something that varies is left out. */
function writtenIn(path: string): string[] {
  const src = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
  const out: string[] = [];
  const text = (t: string) => {
    if (/^[A-Z][^{}<>]*[a-z][.?!]$/.test(t.trim())) out.push(...sentencesOf(t));
  };
  const piece = (t: string, first: boolean, last: boolean) => {
    // Between two marks nothing is missing. The bit before the first of them, or after the last, may belong to what varies.
    if (!/[.?!,:]/.test(t)) return;
    const marks = t.match(/^([^.?!,:]*)([\s\S]*?)([^.?!,:]*)$/);
    if (!marks) return;
    // What starts with a capital is a sentence of its own, whatever stands before it.
    const fresh = first || /^\s*[A-Z]/.test(t);
    const whole = `${fresh ? marks[1] : ''}${fresh ? marks[2] : marks[2].replace(/^[.?!,:]+/, '')}${last ? marks[3] : ''}`.trim();
    for (const s of sentencesOf(whole)) if (/[.?!]$/.test(s)) out.push(s);
    else clausesOf(s).forEach((c) => out.push(c));
  };
  const visit = (n: ts.Node) => {
    if (ts.isImportDeclaration(n)) return;
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) text(n.text);
    else if (ts.isTemplateExpression(n)) {
      piece(n.head.text, true, false);
      n.templateSpans.forEach((s, i) => piece(s.literal.text, false, i === n.templateSpans.length - 1));
    }
    ts.forEachChild(n, visit);
  };
  visit(src);
  return out;
}
writtenIn('lib/guitar/learn/coach.ts').forEach(add);
// The titles of what there is to do next.
for (const t of [
  'The whole song',
  'The whole song, one strum a bar',
  'The whole song, a strum on every beat',
  'The whole song, with its own strum',
  'First, play it through',
  'Now with the band, one strum a bar',
  'Now with the band',
  'In your own time',
  'The whole tune, with the beat',
  'One strum a bar again',
  'Now at full speed, to see how it feels',
  'Now a little faster, to see how it feels',
  'Play it through',
  'Listen',
  'Your own practice',
])
  add(`${t}.`);
for (const c of ['the chord changes', 'the notes', 'with the beat', 'on its own', 'in time', 'A short part', 'First', 'Next']) add(`${c},`);
for (const c of ['the chord changes', 'the notes', 'with the beat', 'on its own', 'in time']) add(`${c}.`);
say(
  'Look at the next shape before you move. Look at the next shape before you move, then move all the fingers at once. Have the next shape in mind before the bar runs out.',
  'Every note right the first time. Every chord right the first time. No chords missed. No notes missed. One chord took a second try. One note took a second try.',
  'Two chords took another try. Three chords took another try. A few chords took another try. Two notes took another try. Three notes took another try. A few notes took another try. One was shown. Some were shown.',
);
for (const kind of ['strum', 'notes'] as const)
  for (const accuracy of [1, 0.9, 0.75, 0.5, 0.1])
    for (const [onTime, biasMs] of [[1, 0], [0, 80], [0, -80], [0, 0]]) add(inWords({ kind, mode: 'tempo', accuracy, onTime, biasMs } as FollowResult));
add('if the whole one is still too much.');
for (const each of ['strum', 'note'])
  for (const way of ['late by about the same amount. Once more, and aim to land with the click, not after it.', 'early by about the same amount. Once more, and let the click lead.']) say(`Every ${each} came ${way}`);
say(
  "Next, a strum on every beat. Next, the song's own strum. You know the changes already. You know the notes already. Back to the song, a little slower. Back to the song.",
  'A little work on the changes, then the beat. A little work on the notes, then the beat. The rest of it can wait for tomorrow. The step after this can wait for tomorrow.',
);
say('It was the app that was hearing you late, and it has put that right. It was the app that was hearing you early, and it has put that right.');

// ------------------------------------------------------- the rooms

say(
  // A lesson
  'That is the one. You found it on a later try. Not quite yet.',
  'With the beat, and one strum a bar for now. Use the rest of the bar to move to the next chord. With the beat, and one plain strum on each click for now, to give your changes time.',
  'Once more to make it stick. Go slowly, and look at each shape before you play it. Try again, and keep the strumming hand going through any slip.',
  'It will come. Move on for now, and open this lesson again another day to try it fresh. A little slower than it is written, to give your changes time.',
  'The tune is yours, and the band plays the chords under it. The picking is yours, and the band plays along. Nobody is listening now.',
  'If you lost your place and came back in, that counts too. It is what players do. That was you, with a band.',
  'It has a date now. Once there are three songs you are happy with, you will find this on the Today page.',
  'Not every string rang. Settle the fingers, then strum again. Settle the fingers and strum again.',
  'With practice they shrink toward a single beat. Less than a second for each change. About ten seconds for each change, or a little more.',
  'A good place to stop. That is a part of this lesson, and enough of it for one day. The rest comes next time, from right here.',
  'Lesson done. A new song has joined your songs. New songs have joined your songs. Right.',
  // A song
  'You choose what to play. The coach waits until you switch back. Hear how it goes, then it is your turn again.',
  'How did that go? Decide for yourself before you look.',
  'Now play it for someone. A song played for a person, even once, is the best practice there is.',
  'Still yours. This song is safe in your fingers. It will come back now and then, so it stays there.',
  'That is what this song needed today. Hands go on learning after you put the guitar down, and most of all overnight, so the next step will be easier when it comes round again.',
  'That is the time set aside for this song today. What you practised keeps settling after you stop, and a night of sleep helps it along. It will be easier tomorrow. It will be there tomorrow, and a night of sleep helps it along.',
  'Nothing was heard, so nothing was counted. It will wait for you. Only a strum or two was heard, so nothing was counted.',
  // The band
  'Play along with the band. Play along with the record. This time with the full chords.',
  "One strum a bar, and the rest of the bar to move to the next chord. One strum on each beat. The song's own strum.",
  'If you lose your place, come back in at the next bar. If a chord sounds wrong, touch its bar to change it. The band will not stop.',
  'The recording is not on this iPad. Choose the file again, or play it with the band.',
  'The band plays the chords under you. Pick the tune, and if you lose your place, come back in at the next bar.',
  'The band plays along. Pick your way through the chords, and if you lose your place, come back in at the next bar.',
  'How did that feel? This one is yours now. You can play it with a band. It is on your set list from today.',
  'Next, one strum a bar, with the rest of the bar to change chord in. Next, one plain strum on each beat, so there is less to think about. Keeping going is the thing, and you did.',
  "Twice through, and it felt good. Next, the song's own strum. Next, the song's own strum, a little slower. Good. You are ready for more of it. Next, one strum on every beat. Next, one strum on every beat, a little slower.",
  'Twice at this speed, and it felt good. Full speed, and it felt good. Good. Once more like that and it moves up a step.',
  'Losing the place is how everyone starts. Keep the strumming hand moving, and come back in on the next bar. Keep your eyes moving, and come back in on the next bar.',
  'Hanging on through the slips is exactly the skill. The same again. That was your set.',
  'Three songs, one after another. If a chord slips, leave it behind and catch the next one. Nobody in the room will know, and the band will not stop.',
  'One song, from the first bar to the last.',
  'Take the capo off for this one.',
  // The Jam and solos
  'Any chords you like. Go round them twice, and the band joins in. Round and round. Slower, faster or another style, whenever you like.',
  'Kept. It is under Your jams. Last time round.',
  'That was a solo, and you made up every note of it. That is all of them. Now bring in the band. Again, if you like. It will come out different every time.',
  'Pluck them on your guitar first, and each one fills in as it is heard.',
  // Exercises
  'Change between the two chords for a minute, one strum each. Only clean changes count. Fast comes from relaxed, so do not rush. A new best. Your first score. Beat it another day. Not this time. No clean changes were heard. Take each one as slowly as you like, and let every string ring before you move on.',
  'One down strum on each beat. Down on the beat, up in between. One and two and. Down, down, down up, down up. Down, down up, up down up. Keep swinging through the gap.',
  'Waltz time: bass, strum, strum. Down, down up, down, down up. In six eight time, two slow swaying strums a bar. Only the timing counts.',
  'Steady twice. On to the next pattern. Steady. Nearly all of it on the beat. Most of it on the beat. Once more like that.',
  'Extra strums crept in. Keep the hand moving but miss the strings on the gaps. A little behind the click. Play into it. A little ahead of the click. Let it lead. Some strums came early and some late. Feel each click.',
  'That is the strumming for today. A few minutes with the click, most days, is what makes a strumming hand steady. It keeps settling after you stop.',
  'Play this chord, from its name alone. Strum when your fingers are in place. Not quite. Try again. Left for now. It will come back soon.',
  'Listen. Which open string is this? Play it back. Major or minor? Your ear grows with every session, the same way your fingers do.',
  // Riffs
  'Now with the click. Now with the click, slowly. It goes up a little each clean time through. Clean. That is the speed it is written at. It is yours now, and on your set list. Clean again, at its full speed. A little quicker now.',
  'Not quite clean. You were in time, but I could not make out every note. Pick each one a little more firmly. A step slower for a moment. Same speed again.',
  'It will be a little easier tomorrow. Fingers learn a pattern overnight. That is your fastest clean time through yet. That was your fastest clean time through today. That is your speed to beat next time.',
  // The key that suits the voice
  'Two notes are enough to know where a song should sit for you. That is your voice. Sing “ah” on a low note, as low as is easy, and hold it until the ring is full.',
  'That was near the low one. Go up higher, to the top of what is easy, and hold it. Good. Now a high one, as high as is easy, with no strain. Hold it the same way.',
  'No capo needed. The whole tune is in easy reach of your voice. One or two notes are a stretch, and the rest sits well. It is the best place for this one, though it goes further than your voice did.',
  'No capo. Here the tune goes further than your voice did.',
  'This is the key of the record. Sing the first line over the chords. If it is too low for you, go up a fret. If it is too high, try fret 5, and sing it lower down.',
  // The welcome, and the end of the day
  'Welcome to Fretward. I will talk you through it, so that your eyes can stay on your hands. First, where are you starting from?',
  'Which of these can you play? Touch the ones you know. Can you read this from your chair? Stand the iPad in front of you, and sit back as you will with the guitar.',
  "Now take your guitar, and have the iPad about an arm's length away. Strum all six strings once, any way you like. I can hear you. You are ready to start.",
  'That was today. What you worked on keeps settling after you stop.',
  SAMPLE,
);
for (const what of ['chords', 'notes']) {
  const one = what.slice(0, -1);
  say(`Those are the ${what}. Once more in your own time. The music waits for each ${one}. First the ${what}, in your own time. The music waits for you. The ${what} were all there, with a few extra strums. The ${what} were there, a little off the click.`);
}
for (const s of ['two seconds', 'three seconds', 'four seconds', 'five seconds', 'six seconds', 'seven seconds', 'eight seconds', 'nine seconds', 'one second']) add(`About ${s} for each change.`);
for (const n of ['Two', 'Three', 'Four', 'Five']) add(`${n} songs, one after another.`);
add('One song, one after another.');
for (const c of ['Next in your set,', 'a song of your own.', 'Your song,', 'start to finish, with a band.', 'A step slower next,', 'one after another.']) add(c);
for (const t of ['Tune up', 'Rehearsal', 'Your set', 'Your concert', 'Jam', ...Object.values(DRILL_LABEL).map((d) => d[0])]) add(`${t}.`);

// ------------------------------------------------------- how it is read

/** Words that the synthesiser would otherwise say wrongly: the bass as the fish, "you read it" as if it were long ago. */
const SOUNDS: [RegExp, string][] = [
  [/\bbass\b/gi, 'bˈAs'],
  [/\bread\b/g, 'ɹˈid'],
  [/\bUse\b/g, 'jˈuz'],
  [/\bFretward\b/g, 'fɹˈɛtwəɹd'],
  [/\bMalagueña\b/g, 'mˌæləɡˈAnjə'],
  [/\bKorobeiniki\b/g, 'kˌɔɹəbˈAnɪki'],
  [/\bPlaisir\b/g, 'plAzˈɪɹ'],
  [/\bBunessan\b/g, 'bənˈɛsən'],
];

/** The words as the synthesiser is to read them. The note, the chord and the string A would otherwise be read as the word "a". */
function readable(words: string): string {
  const read = words
    // In the middle of a sentence a capital A is always the note. At the start of one it is, before these.
    .replace(/(?<=[a-z0-9,:] |["“])A(?=[\s.,:;?!”"]|$)/g, '[A](/ˈA/)')
    .replace(/(^|[.?!] )A(?= (?:minor|major|string|seven|sharp|flat|sus|suspended|five[.,]|five to|to [A-G[]|and [A-G[]|is |has |sits|needs)|[.,]|$)/g, '$1[A](/ˈA/)')
    .replace(/[“”]/g, '"');
  return SOUNDS.reduce((t, [word, sound]) => t.replace(word, (w) => `[${w}](/${sound}/)`), read);
}

console.log(JSON.stringify(Array.from(lines, ([name, text]) => ({ name, text, read: readable(text) }))));
