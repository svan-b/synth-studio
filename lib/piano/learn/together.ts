/**
 * The whole piece, from the first day.
 *
 * The learner plays every note of the phrases that are already theirs, and in
 * the others a part that fits them, such as the bass. The app plays the rest
 * and follows them, see audio/partner.ts.
 *
 * It opens a piece that leans on lessons still ahead, in place of a first play
 * through that could only show what they cannot do yet. And it closes each
 * visit, so that they leave on the music and not on an exercise, and hear a
 * little more of it in their own hands than the time before.
 *
 * There are two steps to it. First in their own time, with the app waiting
 * where they wait. When that goes well, the same with a beat at the pace they
 * kept, and then the app does not wait.
 */

import type { FlowResult } from '../engine/flow';
import type { NoteEvent, Score } from '../music/score';
import type { Hand } from '../music/theory';
import { dayKey, dayNumber } from '../util/emitter';
import { isSecure, LONG_AWAY, type PieceInfo, type PieceState } from './coach';
import { partFor, partsOf, type Part, type PartId } from './parts';

export interface Together {
  /** Measures, counted from zero, both included. */
  from: number;
  to: number;
  /** All of the piece, and not a stretch of a long one. */
  whole: boolean;
  part: PartId;
  hands: Hand[];
  /** The notes the learner plays, by id. */
  mine: Set<string>;
  /** The phrases that lie in it, counted from zero, and those of them that are the learner's from end to end. */
  inside: number[];
  theirs: number[];
  /** Percent of the written tempo, or 0 where the app waits for the learner. */
  tempoPct: number;
  /** Show each key as it comes. Only until it has gone well once, and not over phrases they know. */
  keys: boolean;
  /** About how long it lasts. */
  seconds: number;
}

/** Longer music is played a stretch at a time, so that there is time for anything else. */
const MOST_SECONDS = 150;
/** The pace a learner keeps without a beat, as a share of the written tempo, for telling how long it will last. */
const OWN_PACE = 0.7;
/** The slowest and the quickest beat it is played to. The last steps up to full tempo are made without the app. */
const SLOWEST = 60;
const QUICKEST = 85;

/** What each part is called in the middle of a sentence. */
export const PART_NAME: Record<PartId, string> = { bass: 'the bass', tune: 'the tune', R: 'the right hand', L: 'the left hand', all: 'all of it' };

/** The parts of a piece that leave something for the app to play. None where one hand has all of the music. */
export function sharedParts(info: PieceInfo, score: Score): Part[] {
  if (score.hands.length < 2) return [];
  return partsOf(score, info.tune ?? null).filter((p) => p.id !== 'all');
}

/** The stretch of a long piece to play: the phrase being learned, and as much on both sides of it as there is time for. */
function stretchOf(info: PieceInfo, state: PieceState, lasts: (from: number, to: number) => number): [number, number] {
  const last = info.sections.length - 1;
  const at = Math.max(0, info.sections.findIndex((_, i) => !isSecure(info, state, i)));
  let a = at;
  let b = at;
  for (;;) {
    const on = b < last && lasts(info.sections[a][0], info.sections[b + 1][1]) <= MOST_SECONDS;
    if (on) b += 1;
    const back = a > 0 && lasts(info.sections[a - 1][0], info.sections[b][1]) <= MOST_SECONDS;
    if (back) a -= 1;
    if (!on && !back) return [info.sections[a][0], info.sections[b][1]];
  }
}

/**
 * The piece as this learner would play it with the app now, or null where
 * there is nothing for the app to do: the music is for one hand, or every
 * phrase of it is the learner's already. `stage` is where they are in the
 * course, which decides the part until they choose one. `back` is set on the
 * first day back at the piano after a week or more: `first` for the run that
 * opens it, and `later` for the rest of that visit.
 */
export function togetherOf(info: PieceInfo, state: PieceState, score: Score, stage: number, today: string = dayKey(), back: 'first' | 'later' | null = null): Together | null {
  const parts = sharedParts(info, score);
  if (parts.length === 0 || state.learned) return null;
  const part = parts.find((p) => p.id === state.part?.id) ?? partFor(parts, stage);
  // A part they have not played yet begins without a beat, whatever came before it. So does a piece left alone for a week or more.
  const away = back !== null || dayNumber(today) - dayNumber(state.lastOn) >= LONG_AWAY;
  const tempoPct = state.part?.id === part.id && !away ? state.part.pct : 0;
  const pace = tempoPct > 0 ? tempoPct / 100 : OWN_PACE;
  const beats = (from: number, to: number) => (score.measureStarts[to + 1] ?? score.totalBeats) - score.measureStarts[from];
  const lasts = (from: number, to: number) => (beats(from, to) * 60) / score.tempo / pace;

  const [from, to] = lasts(0, info.measures - 1) <= MOST_SECONDS ? [0, info.measures - 1] : stretchOf(info, state, lasts);
  const inside = info.sections.map((_, i) => i).filter((i) => info.sections[i][0] >= from && info.sections[i][1] <= to);
  const theirs = inside.filter((i) => isSecure(info, state, i));
  if (theirs.length === inside.length) return null;

  const all = (n: NoteEvent) => theirs.some((i) => n.measure >= info.sections[i][0] && n.measure <= info.sections[i][1]);
  const struck = score.notes.filter((n) => !n.tied && n.measure >= from && n.measure <= to && (part.notes.has(n.id) || all(n)));
  // A note tied over from one of theirs is theirs as well, so that the page shows it as one note.
  const held = score.notes.filter((n) => n.tied && struck.some((o) => o.hand === n.hand && o.midi === n.midi && o.start < n.start && o.start + o.dur > n.start + 1e-3));
  const mine = [...struck, ...held];
  return {
    from,
    to,
    whole: from === 0 && to === info.measures - 1,
    part: part.id,
    hands: score.hands.filter((h) => mine.some((n) => n.hand === h)),
    mine: new Set(mine.map((n) => n.id)),
    inside,
    theirs,
    tempoPct,
    keys: tempoPct === 0 && (back === 'first' || theirs.length === 0),
    seconds: lasts(from, to),
  };
}

/** Take another part. It begins in the learner's own time. */
export function takePart(state: PieceState, id: PartId): PieceState {
  return state.part?.id === id ? state : { ...state, part: { id, pct: 0 } };
}

/** What to listen for in their own playing, when they hear it back. */
export const LISTEN_FOR: Record<PartId, string> = {
  bass: 'Did each low note ring until the next?',
  tune: 'Does the tune sing above the rest?',
  R: 'Do the two hands sound like one player?',
  L: 'Do the two hands sound like one player?',
  all: 'Does it sound the way you hear it in your head?',
};

/** What a player of the bass has to do. */
const RING = 'Let each low note ring until the next.';

/** "Phrase 1 is", "Phrases 1 and 2 are", "Phrases 1, 2 and 3 are". */
export function phrasesAre(indexes: number[]): string {
  const n = indexes.map((i) => i + 1);
  return n.length === 1 ? `Phrase ${n[0]} is` : `Phrases ${n.slice(0, -1).join(', ')} and ${n[n.length - 1]} are`;
}

/**
 * What to say before it is played. `at` is where in the visit it comes: it
 * opens a piece, it opens a first day back, or it closes the visit, when it is
 * the piece as it stands today.
 */
export function togetherCopy(t: Together, at: 'open' | 'back' | 'close', how: { sound?: string; alone?: boolean } = {}): { title: string; prompt: string } {
  const name = PART_NAME[t.part];
  const stretch = t.whole ? 'The whole piece' : `Measures ${t.from + 1} to ${t.to + 1}`;
  if (how.alone) return { title: `You play ${name}`, prompt: `Take your time, and hear the rest in your head.${t.part === 'bass' ? ` ${RING}` : ''}` };
  if (at === 'back') return { title: `First, ${t.whole ? 'the whole piece' : `measures ${t.from + 1} to ${t.to + 1}`} with the app`, prompt: `You play ${t.theirs.length > 0 ? `what is yours, and ${name} in the rest` : name}. The app waits where you wait, and nothing is counted.` };
  const manner = t.tempoPct > 0 ? 'It counts you in, and then the music does not wait. Keep going through any slip.' : 'The app plays the rest, and waits where you wait.';
  if (t.theirs.length > 0) return { title: `${stretch}, with the app`, prompt: `${phrasesAre(t.theirs)} all yours. In the rest you play ${name}. ${t.tempoPct > 0 ? 'There is a beat, so keep going.' : 'The app waits where you wait.'}` };
  if (at === 'close') return { title: `${stretch}, to end on`, prompt: `You play ${name}. ${manner}` };
  // What the whole of it should sound like is mostly the app's to do. A bass has one thing to do, and that is to last.
  const listen = t.part === 'bass' ? RING : how.sound;
  return { title: `You play ${name}`, prompt: listen && t.tempoPct === 0 ? `${manner} ${listen}` : manner };
}

/** Did it go well enough for the next step? A beat that does not wait is judged gently: getting to the end is what counts. */
function wentWell(t: Together, result: FlowResult): boolean {
  if (result.cutShort) return false;
  const room = result.byEar ? 0.05 : 0;
  return t.tempoPct === 0 ? result.accuracy >= 0.88 - room : result.accuracy >= 0.8 - room && result.onTime >= 0.5;
}

/** Under this share of the written tempo the keys are still being found, and a beat would only run ahead of them. */
const READY_FOR_A_BEAT = 0.5;

/** The beat to play it to, from the pace the learner kept without one. 0 where it is too early for one. */
function beatFrom(result: FlowResult): number {
  if (result.pace !== null && result.pace < READY_FOR_A_BEAT) return 0;
  const kept = Math.round((result.pace ?? 0) * 20) * 5;
  return Math.max(SLOWEST, Math.min(QUICKEST, kept));
}

/**
 * Take in how it went: what to play next time, and what to say. `more` is
 * whether the same is played again now, and `beat` whether a beat may come
 * with it today.
 */
export function applyTogether(
  state: PieceState,
  t: Together,
  result: FlowResult,
  how: { closing: boolean; more: boolean; beat?: boolean },
  today: string = dayKey(),
): { state: PieceState; went: boolean; message: string } {
  const went = wentWell(t, result);
  // A little quicker each time it holds. Where the beat ran away from them, the app waits for them again.
  const pct = !went ? 0 : t.tempoPct === 0 ? beatFrom(result) : Math.min(QUICKEST, t.tempoPct + 5);
  // A hand played through to a beat, from the page, is known. Where the coach takes the phrases apart, it goes on to the other hand.
  const hand = went && t.tempoPct > 0 && (t.part === 'R' || t.part === 'L') ? t.part : null;
  const next: PieceState = {
    ...state,
    // They have been through it now, so there is nothing left to find out by a first play through.
    trial: 'done',
    lastOn: today,
    tasksToday: state.lastOn === today ? state.tasksToday + 1 : 1,
    part: { id: t.part, pct },
    sections: hand ? state.sections.map((s, i) => (t.inside.includes(i) ? { ...s, knows: hand } : s)) : state.sections,
  };
  const name = PART_NAME[t.part];
  const reach = t.whole ? 'From the first note to the last' : `Measures ${t.from + 1} to ${t.to + 1} in one go`;
  let message: string;
  if (how.closing) {
    message = t.theirs.length > 0 ? `${reach}. ${phrasesAre(t.theirs)} all yours now.` : `${reach}, and ${name} was you.`;
    if (!went) message += ' It will sit better tomorrow.';
  } else if (went) {
    message =
      t.tempoPct > 0
        ? `Steady, and ${name} held. ${how.more ? 'Once more, a little quicker.' : 'Now the rest of it, a phrase at a time.'}`
        : `${reach}, and ${name} was you. ${!how.more ? 'Now the rest of it, a phrase at a time.' : pct > 0 && how.beat !== false ? 'Now the same with a slow beat.' : 'Once more the same way, and let it flow a little more.'}`;
  } else {
    message =
      t.tempoPct > 0
        ? `A beat that does not wait is harder, and it comes. ${how.more ? 'Once more in your own time.' : 'Now the music itself, a phrase at a time.'}`
        : `${reach}. ${how.more ? 'Once more, and look for each key before you play it.' : 'Now a phrase at a time, and it will come together.'}`;
  }
  return { state: next, went, message };
}
