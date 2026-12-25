/**
 * What is said aloud, and which recordings say it.
 *
 * The teacher's voice is recorded ahead of time and comes with the app (see
 * scripts/guitar-voice). Most of what is said is a whole line of a lesson, and
 * has a recording of its own. A line the coach puts together as it goes is
 * said a sentence at a time, and where a sentence holds a chord, a song or a
 * number, a clause at a time: "One change took longest," and then "G to D".
 * So lines with something in them that varies are written to keep it in a
 * clause of its own.
 */

import { sayChord } from '../music/chords';

/** A chord by its symbol, where it could not be anything else: "Em", "F#", "D7", "G/B". */
const SYMBOL = /\b[A-G](?:(?:#|b)?(?:maj7|m7|sus2|sus4|add9|m|7|5|6)|#|b)(?:\/[A-G](?:#|b)?)?(?![\w#])|\b[A-G]\/[A-G](?:#|b)?(?![\w#])/g;

/** A line as it is said: without its marks for bold, with single spaces, and with "E minor" for Em. */
export function plainWords(text: string): string {
  return text
    .replace(/\*\*/g, '')
    .replace(SYMBOL, (c) => sayChord(c))
    .replace(/\s+/g, ' ')
    .trim();
}

/** The sentences of a line, each with its mark at the end. */
export function sentencesOf(text: string): string[] {
  const out = plainWords(text).match(/[^.?!]+[.?!]*(?:["”’]+)?/g) ?? [];
  return out.map((s) => s.trim()).filter((s) => /[a-z0-9]/i.test(s));
}

/** The clauses of a sentence, each with the comma or colon it ends on. */
export function clausesOf(sentence: string): string[] {
  const out = sentence.match(/[^,:]+[,:]*/g) ?? [];
  return out.map((s) => s.trim()).filter((s) => /[a-z0-9]/i.test(s));
}

/**
 * The name a recording is kept under. It comes from the words alone: neither
 * capitals nor the comma or full stop at the end make a difference, since a
 * chord named in the middle of a sentence is the same chord at its end.
 */
export function clipName(text: string): string {
  const s = plainWords(text)
    .toLowerCase()
    .replace(/[“”"]/g, '')
    .replace(/[\s.,:;!]+$/, '');
  // FNV-1a, in 32 bits.
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** One recording to play, and how long to pause before it. */
export interface Piece {
  name: string;
  text: string;
  pause: number;
}

/** Seconds between two parts of what is said, two sentences, and two clauses. */
const PAUSE = { part: 0.42, sentence: 0.26, clause: 0.07 };

/** Two chords that have no recording together are said one after the other: "G" and then "to B flat". */
function changeSaid(clause: string, has: (name: string) => boolean): string[] | null {
  const m = clause.match(/^(.+?) (to .+)$/);
  return m && has(clipName(m[1])) && has(clipName(m[2])) ? [m[1], m[2]] : null;
}

/** A sentence as the fewest recordings that say all of it, or null. */
function clausesSaid(sentence: string, has: (name: string) => boolean): string[] | null {
  const parts = clausesOf(sentence);
  const best: Array<string[] | null> = new Array(parts.length + 1).fill(null);
  best[parts.length] = [];
  for (let i = parts.length - 1; i >= 0; i--)
    for (let j = parts.length; j > i; j--) {
      const rest = best[j];
      if (!rest) continue;
      const text = parts.slice(i, j).join(' ');
      const said = has(clipName(text)) ? [text] : j === i + 1 ? changeSaid(text, has) : null;
      if (said && (best[i] === null || said.length + rest.length < best[i]!.length)) best[i] = [...said, ...rest];
    }
  return best[0];
}

/**
 * The recordings that say a line, in order, or null where some of it has
 * none. A line may come in parts, such as a title and what stands under it.
 */
export function piecesFor(line: string | string[], has: (name: string) => boolean): Piece[] | null {
  const out: Piece[] = [];
  const add = (text: string, pause: number) => out.push({ name: clipName(text), text, pause: out.length === 0 ? 0 : pause });
  for (const part of Array.isArray(line) ? line : [line]) {
    const whole = plainWords(part);
    if (!/[a-z0-9]/i.test(whole)) continue;
    if (has(clipName(whole))) {
      add(whole, PAUSE.part);
      continue;
    }
    const sentences = sentencesOf(whole);
    for (let i = 0; i < sentences.length; i++) {
      const pause = i === 0 ? PAUSE.part : PAUSE.sentence;
      let clauses = has(clipName(sentences[i])) ? [sentences[i]] : clausesSaid(sentences[i], has);
      // A full stop may only follow an initial, as in The John B. Sails, and end nothing.
      if (!clauses && /(^|\s)[A-Z]\.$/.test(sentences[i]) && i + 1 < sentences.length) {
        clauses = clausesSaid(`${sentences[i]} ${sentences[i + 1]}`, has);
        i++;
      }
      if (!clauses) return null;
      clauses.forEach((c, k) => add(c, k === 0 ? pause : PAUSE.clause));
    }
  }
  return out;
}

/** What is said, as one text for the voice built into the device, which finds its own pauses. */
export function wholeLine(line: string | string[]): string {
  return (Array.isArray(line) ? line : [line])
    .map(plainWords)
    .filter((s) => s.length > 0)
    .map((s) => (/[.?!:,"”’]$/.test(s) ? s : `${s}.`))
    .join(' ');
}
