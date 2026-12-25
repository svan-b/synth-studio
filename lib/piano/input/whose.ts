/**
 * Whose note was that? With a microphone the app hears itself as well as the
 * learner. Its own sound is taken out before notes are looked for (see
 * dsp/echo.ts), but while it is still learning how that sound comes back, and
 * now and then later, something of it is left. This says when a note is more
 * likely that than anything the learner did, so that nobody is told of a slip
 * they did not make.
 */

import { comesFrom } from '../dsp/tracker';

/** Notes this close together in time, in seconds, were one strike. */
const TOGETHER = 0.08;
/** A strike is judged by the tenth of a second that follows it, so what the app sends in that time is heard in it. */
const AHEAD = 0.09;
/** How long after the app's note is due from the speaker it may still be taken for a new one. */
const ARRIVING = 0.13;
/** And how long for the sake of its overtones. */
const RINGING = 0.2;
/** A hand that slips lands within this many keys of where it was meant to go. */
const REACH = 12;

export interface Heard {
  midi: number;
  time: number;
  /** Made out at once, and not only when the sound was looked at again a little later. */
  assisted?: boolean;
}

export interface Moment {
  /** The notes the music asks for just then. Empty when nothing is due, and null outside of music, where every note counts. */
  asked: ReadonlySet<number> | null;
  /** The music waits for the learner. The app then only plays once they are right. */
  waits: boolean;
  /** The app's own last notes, and when it sent each. */
  sent: ReadonlyArray<{ midi: number; at: number }>;
  /** When it last clicked, each time. */
  clicks: readonly number[];
  /** How long its sound takes to leave the speaker, in seconds. */
  late: number;
  /** The learner's last notes. */
  before: readonly Heard[];
}

/**
 * Whether this may be nothing the learner did. A note the music did not ask
 * for can be another sound of the strike that was just heard, or of a note the
 * app has just begun, and a real slip is hardly ever either. Where the music
 * waits, whatever begins together with one of the app's notes is its own. With
 * a beat so is whatever comes with a note or a click of the app while nothing
 * is due, and whatever is far from every key that was due, since a slip lands
 * near the key that was meant. A note that was asked for is so only when it is
 * the same as one of those or an overtone of it, and then only if it was made
 * out late, or the app plays that one for the first time, since how it comes
 * back is not known yet.
 */
export function mayBeOurs(note: Heard, { asked, waits, sent, clicks, late, before }: Moment): boolean {
  if (asked === null) return false;
  const together = (at: number, within: number) => note.time - at > -AHEAD && note.time - at < late + within;
  const begun = (within: number) => sent.filter((x) => together(x.at, within)).map((x) => x.midi);
  const partOf = (notes: number[]) => notes.includes(note.midi) || comesFrom(note.midi, notes);
  const now = begun(ARRIVING);
  if (asked.has(note.midi)) return waits && partOf(note.assisted ? now.filter((m) => sent.filter((x) => x.midi === m).length < 2) : now);
  const struck = before.filter((x) => Math.abs(x.time - note.time) <= TOGETHER).map((x) => x.midi);
  if (now.length > 0 && (waits || struck.some((m) => asked.has(m)))) return true;
  if (!waits && asked.size === 0 && (now.length > 0 || clicks.some((at) => together(at, ARRIVING)))) return true;
  // The right note in another octave can be meant from any distance.
  const near = (m: number) => Math.abs(m - note.midi) <= REACH || (m - note.midi) % 12 === 0;
  if (!waits && asked.size > 0 && !Array.from(asked).some(near)) return true;
  return partOf(begun(RINGING)) || comesFrom(note.midi, struck);
}
