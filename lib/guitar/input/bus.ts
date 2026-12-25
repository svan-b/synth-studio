/**
 * One stream of what the guitar did, whatever heard it: the microphone, or
 * the development robot playing into the same detector.
 *
 * Two kinds of event. A note is a pitch the detector could name. A strike is
 * any pluck or strum it heard, with the chord it sounded like, named or not:
 * a muted strum is a strike with no notes.
 */

import { Emitter } from '../util/emitter';

export type NoteSource = 'mic' | 'touch';

export interface NoteInput {
  midi: number;
  /** 0 to 1, rough. */
  velocity: number;
  /** Audio clock time of the onset, in seconds. */
  time: number;
  source: NoteSource;
  /** Accepted because the music expected it, as against found blind. */
  assisted: boolean;
}

export interface StrikeInput {
  time: number;
  strength: number;
  novelty: number;
  /** The struck sound on the twelve notes of the scale, C first, or empty when nothing pitched was heard. */
  chroma: number[];
  /** All that sounded just after it, in the same way, and the part of that which was struck afresh. */
  whole?: number[];
  renewed?: number[];
  source: NoteSource;
}

/** A chord or a note that was ringing already when the microphone came back: played while the app was still speaking, or just after. */
export interface RingingInput {
  time: number;
  strength: number;
  chroma: number[];
  /** Those of the notes the music expects that can be made out in it. */
  notes: number[];
}

export const noteBus = new Emitter<NoteInput>();
export const strikeBus = new Emitter<StrikeInput>();
/**
 * Kept apart from the strikes, because it is known to be something played
 * only by how loud it still is. It can count for the learner, never against.
 */
export const ringingBus = new Emitter<RingingInput>();

/** The last few notes and strikes, so a run can take in what was played a moment before it began. */
export const recentNotes: NoteInput[] = [];
export const recentStrikes: StrikeInput[] = [];

export function emitNote(ev: NoteInput): void {
  recentNotes.push(ev);
  if (recentNotes.length > 24) recentNotes.shift();
  noteBus.emit(ev);
}

export function emitStrike(ev: StrikeInput): void {
  recentStrikes.push(ev);
  if (recentStrikes.length > 12) recentStrikes.shift();
  strikeBus.emit(ev);
}

/**
 * Was that a strum, and not one plucked string or a knock on the guitar?
 * A strum sounds several different notes at once.
 */
export function isStrum(strike: StrikeInput | RingingInput): boolean {
  if (strike.strength < 0.25 || strike.chroma.length !== 12) return false;
  let notes = 0;
  for (const share of strike.chroma) if (share >= 0.1) notes++;
  return notes >= 3;
}
