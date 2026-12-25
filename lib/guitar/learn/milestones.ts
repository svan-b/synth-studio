/**
 * The learner's path so far: the firsts worth remembering, each with its day.
 * All of it is read from progress already kept, so nothing extra is stored.
 */

import { allSongs, allStages } from '../content/catalog';
import type { SongState } from './coach';
import type { ConcertPlayed } from './concert';
import { pairOf } from './hands';
import type { ChangeRecord, LessonProgress } from './store';

export interface Milestone {
  on: string;
  title: string;
  kind: 'start' | 'first' | 'stage' | 'song' | 'record';
}

const FIRSTS: Record<string, string> = {
  'meet-guitar': 'Tuned the guitar and played with a band',
  'one-finger': 'Played a whole song of three chords',
  'fourth-chord': 'Played the four chords behind countless hits',
  'first-chord': 'Played a first chord on all six strings',
  'a-chord': 'Played Skip to My Lou',
  'the-pattern': 'Strummed a real pattern',
  'waltz-time': 'Played in waltz time',
  'c-chord': 'Played G, C and D, the campfire chords',
  'ode-to-joy': 'Played a melody note by note',
  'thumb-and-fingers': 'Picked with the fingers',
  'f-chord': 'Played a barre chord',
  blues: 'Played the blues',
  'your-song': 'Made up a song of your own',
  'boom-chicka': 'Played the bass and the strum',
  'quiet-strum': 'Put a drum in your strum',
  'five-notes': 'Took your first solo',
  'say-it-again': 'Played a blues solo',
  'fifth-fret': 'Took a solo up the neck',
  'steady-thumb': 'Kept a bass going with your thumb',
  'tune-on-top': 'Played a tune over its own bass',
  'a-piece-to-keep': 'Learned a piece to keep',
  'power-chords': 'Played loud enough to be asked to stop',
  'one-shape': 'Played four chords from one shape',
  'any-key': 'Found three chords in any key',
};

/** Clean changes in a minute between two chords that are worth marking. */
const CHANGE_MARKS = [20, 30, 45, 60];

/** Firsts that do not come from a lesson. */
const DOORS: Record<string, string> = {
  jam: 'Jammed with a band',
  brought: 'Brought a song of your own',
  sung: 'Set a song to your own voice',
};

export function milestones(startedOn: string, lessons: Record<string, LessonProgress>, songs: Record<string, SongState>, changes: Record<string, ChangeRecord> = {}, evenings: { concerts?: ConcertPlayed[]; firsts?: Record<string, string> } = {}): Milestone[] {
  const out: Milestone[] = [{ on: startedOn, title: 'Started with Fretward', kind: 'start' }];
  const taken = (id: string) => (lessons[id]?.done && !lessons[id]?.skipped ? lessons[id].doneOn : undefined);
  for (const [id, title] of Object.entries(FIRSTS)) {
    const on = taken(id);
    if (on) out.push({ on, title, kind: 'first' });
  }
  for (const stage of allStages()) {
    if (!stage.lessons.every((id) => lessons[id]?.done)) continue;
    const days = stage.lessons.map(taken).filter((d): d is string => Boolean(d));
    if (days.length === 0) continue;
    out.push({ on: days.sort()[days.length - 1], title: `Finished stage ${stage.id}, ${stage.title}`, kind: 'stage' });
  }
  for (const song of allSongs()) {
    const s = songs[song.id];
    if (s?.learned && s.learnedOn) out.push({ on: s.learnedOn, title: `Learned ${song.title}`, kind: 'song' });
  }
  for (const [what, on] of Object.entries(evenings.firsts ?? {})) {
    if (DOORS[what]) out.push({ on, title: DOORS[what], kind: 'first' });
  }
  (evenings.concerts ?? []).forEach((c, i) => out.push({ on: c.on, title: i === 0 ? 'Played your first concert' : 'Played a concert', kind: 'stage' }));
  for (const [pair, rec] of Object.entries(changes)) {
    const [a, b] = pairOf(pair).chords;
    for (const mark of CHANGE_MARKS) {
      const first = rec.history.find(([, n]) => n >= mark);
      if (first) out.push({ on: first[0], title: `${mark} clean changes in a minute, ${a} and ${b}`, kind: 'record' });
    }
  }
  return out
    .map((m, i) => ({ m, i }))
    .sort((a, b) => (a.m.on === b.m.on ? b.i - a.i : b.m.on.localeCompare(a.m.on)))
    .map((x) => x.m);
}
