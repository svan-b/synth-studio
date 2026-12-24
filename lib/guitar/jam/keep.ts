/**
 * A round worth keeping, as one of the learner's own songs. It is written out
 * a few times over, so that it is also long enough to be played through like
 * any other song, and marked as a loop, so that the band goes round in it.
 */

import type { Feel } from '../audio/band';
import type { Song } from '../content/types';
import { barsOf, draftToSong, emptyDraft } from '../learn/mysongs';
import { chartOfRound, keyOf, roundOfSong, sayKey, timeOf, type Round } from './chords';

/** Bars a kept round is written out to, or once through where it is longer. */
const WRITTEN = 16;

/** What to call it: by its key, and a number where there is one of that name already. */
export function jamTitle(round: Round, taken: string[]): string {
  const name = `Jam in ${sayKey(keyOf(round.chords))}`;
  if (!taken.includes(name)) return name;
  let n = 2;
  while (taken.includes(`${name}, number ${n}`)) n++;
  return `${name}, number ${n}`;
}

export function songOfRound(round: Round, feel: Feel, title: string, id: string): Song {
  const bars = round.chords.length / round.per;
  const chart = new Array<string>(Math.max(1, Math.floor(WRITTEN / bars))).fill(chartOfRound(round)).join(' | ');
  const time = timeOf(round);
  const song = draftToSong({ ...emptyDraft('strum'), title, time, tempo: round.bpm, feel, bars: barsOf(chart, time), strum: round.per === 6 ? 'D..D..' : round.per === 3 ? 'D.D.D.' : 'D.D.D.D.' }, id);
  return { ...song, loop: true, origin: 'A jam of your own' };
}

/** Is this one of the learner's own jams? */
export function isOwnJam(song: Song): boolean {
  return song.shelf === 'mine' && song.loop === true && roundOfSong(song) !== null;
}
