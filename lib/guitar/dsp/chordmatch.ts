/**
 * Was that the right chord?
 *
 * Naming every note of a strum through a microphone is unreliable: strings
 * share harmonics, and a chord's notes mask each other. But the app always
 * knows which chord should sound, and that is a far easier question. The
 * newly struck sound is folded onto the twelve notes of the scale (its
 * chroma), and a right chord puts much of it on its own notes, with each of
 * them present.
 *
 * The app also knows what a learner is likely to play by mistake: the chord
 * they have just left, or another chord they know. So the strum is compared
 * with those too, and it passes only when the chord asked for fits better.
 *
 * Measured on real acoustic guitar recordings (GuitarSet, mostly busy
 * strumming and jazz voicings, see tracker.eval.test.ts), the right chord
 * beat every wrong alternative about four times in five, and a wrong chord
 * passed the share test rarely. Slow strums of open chords, which is what a
 * beginner plays, are an easier case. Even so the app treats this as a
 * guide: in a timed run a few misjudged strums do not fail it, and when the
 * music waits there is always a way to move on.
 */

import { pitchClass } from '../music/theory';

export interface ChordFit {
  /** Share of the struck sound that sits on the chord's notes, 0 to 1. */
  share: number;
  /** Share of the chord's notes that are clearly present. */
  coverage: number;
  /** The chord's notes that were faint or missing. */
  missing: number[];
}

/** A chord note counts as present when it holds at least this share of the sound. */
const PRESENT = 0.05;
/** Share of the sound a right chord is expected to hold, at the least. */
const SHARE = 0.45;
/** How much better a likely mistake must fit than the chord asked for, to be named. */
export const MARGIN = 0.04;
/**
 * The same, for a chord that is possible but less likely than the one just
 * left, such as any other chord the learner knows. The more chords are
 * compared, the likelier one of them fits a right strum a little better by
 * chance, so each must win more clearly.
 */
export const OTHER_MARGIN = 0.1;
/** The same, for a chord a fifth above, which the right chord's own harmonics favour. */
const SHADOW_MARGIN = 0.15;
/** Share of the sound on notes that only the strings left out can have made, from which those strings must have been struck. */
const STRAY = 0.3;
/** How much of a chord's own sound must have been struck afresh, for the whole of the sound to speak for that chord. */
const RENEWED = 0.4;
/** Share of what is new that must sit on the chord all the same. Three notes of twelve would hold this much by chance. */
const LEANS = 0.25;
/** Where less than this of all that sounds was struck afresh, nothing was strummed. What rang before only rings on. */
const STILL = 0.25;

export function chordFit(chroma: number[], pcs: number[]): ChordFit {
  if (chroma.length !== 12) return { share: 0, coverage: 0, missing: pcs.slice() };
  const set = Array.from(new Set(pcs.map(pitchClass)));
  let share = 0;
  for (const pc of set) share += chroma[pc];
  const missing = set.filter((pc) => chroma[pc] < PRESENT);
  return { share, coverage: (set.length - missing.length) / Math.max(1, set.length), missing };
}

export interface ChordVerdict {
  ok: boolean;
  fit: ChordFit;
  /** The chord it sounded more like, when one of the likely mistakes fit better. */
  heard: string | null;
  /** Nothing pitched was heard: a muted or dead strum. */
  dead: boolean;
  /** The right chord, with thick strings in it that it leaves out. */
  across?: boolean;
  /** A noise more likely than a strum, such as a knock on the guitar: hardly anything that sounds was struck afresh. */
  noise?: boolean;
}

export interface Across {
  chroma: number[];
  /** The notes of the chord asked for, as notes of the scale. */
  pcs: number[];
  /** The thick strings the chord leaves out, as the notes they sound open. */
  leftOut: number[];
  /** The notes under the fingers in the chord asked for. */
  fingers: number[];
  /** Those in the chord just left that this one does not have. */
  before: number[];
  /** What the detector named in the strum. */
  named: Set<number>;
}

/**
 * Was it the right chord after all, strummed across strings it leaves out?
 *
 * A chord held with one finger is strummed on three or four thin strings, and
 * a D on four. A beginner's hand runs across all six. The two thick strings,
 * open, are the loudest on the guitar, so the sound as a whole looks like some
 * other chord, though the hand has done what was asked of it. What tells is
 * the fingers: half the notes they hold down named by the detector, a thick
 * string heard as well, and nothing of the chord just left.
 *
 * Measured on synthesised strums of eleven small chords, near and as an iPad
 * hears them, strums across all six strings went from 54 to 95 in a hundred
 * taken as right. The chord just left, strummed as it should be, still passed
 * no more than once in a hundred.
 */
export function strummedAcross({ chroma, pcs, leftOut, fingers, before, named }: Across): boolean {
  if (leftOut.length === 0 || fingers.length === 0 || chroma.length !== 12) return false;
  const own = new Set(pcs.map(pitchClass));
  const stray = Array.from(new Set(leftOut.map(pitchClass)))
    .filter((pc) => !own.has(pc))
    .reduce((a, pc) => a + chroma[pc], 0);
  if (!leftOut.some((m) => named.has(m)) && stray < STRAY) return false;
  if (before.some((m) => named.has(m))) return false;
  return fingers.filter((m) => named.has(m)).length / fingers.length >= 0.5;
}

/**
 * Judge a strum against the chord it should be, and against the chords it is
 * likely to be mistaken for, given as symbol and notes. A three note chord may
 * lose one note to a quiet string. Larger chords may lose a little more.
 */
export function judgeChord(chroma: number[], pcs: number[], confusers: Array<{ symbol: string; pcs: number[]; margin?: number }> = []): ChordVerdict {
  const fit = chordFit(chroma, pcs);
  if (chroma.length !== 12) return { ok: false, fit, heard: null, dead: true };
  const size = new Set(pcs.map(pitchClass)).size;
  const need = size <= 2 ? 0.5 : size === 3 ? 2 / 3 : 0.7;
  let heard: string | null = null;
  let best = fit.share;
  const own = new Set(pcs.map(pitchClass));
  const fifths = new Set(Array.from(own).map((pc) => pitchClass(pc + 7)));
  for (const c of confusers) {
    // A chord with the very same notes is no mistake.
    const theirs = new Set(c.pcs.map(pitchClass));
    if (theirs.size === own.size && Array.from(theirs).every((pc) => own.has(pc))) continue;
    // A chord that only adds one note to the one asked for, such as A7 for A,
    // is not counted as a mistake. It always holds at least as much of the
    // sound, and on real guitars the added note is often there anyway: the
    // seventh harmonic of a low string falls close to it, and other strings
    // ring on. Measured on GuitarSet, plain chords would be taken for their
    // seventh far too often. The two sound close, so letting it pass costs little.
    const added = Array.from(theirs).filter((pc) => !own.has(pc));
    const contains = Array.from(own).every((pc) => theirs.has(pc));
    if (contains && added.length <= 1) continue;
    // The third harmonic of every string sounds a fifth above it, so the
    // harmonics of a chord fall on the notes of the chord a fifth above:
    // those of G on D, of C on G, of A on E. A chord whose own notes all lie
    // there gets a share of the sound from the right chord's harmonics alone,
    // so it must win more clearly to count as the mistake.
    const shadow = added.length > 0 && added.every((pc) => fifths.has(pc));
    const s = chordFit(chroma, c.pcs).share;
    if (s > best + Math.max(c.margin ?? MARGIN, shadow ? SHADOW_MARGIN : 0)) {
      best = s;
      heard = c.symbol;
    }
  }
  const ok = heard === null && fit.share >= SHARE && fit.coverage >= need - 1e-9;
  return { ok, fit, heard, dead: false };
}

/** A strike as the ear reports it: what is new in it, all that sounds just after it, and the part of that which was struck afresh. */
export interface Struck {
  chroma: number[];
  whole?: number[];
  renewed?: number[];
}

/**
 * Judge a strike by what is new in it, and by all that sounds just after it.
 *
 * Each has its blind side. A chord strummed again while it still rings adds
 * little but its overtones, and those of a G look like a D7. The whole of the
 * sound shows the chord for what it is, but it shows it just as well when
 * nobody strummed and somebody knocked on the guitar or said a word. So the
 * whole may speak for a chord only where a good part of that chord was struck
 * afresh. Against it, when it fits another chord better, it may speak in any
 * case. That is how the chord just left is caught when it is strummed again.
 *
 * Measured on every strummed song in the app, and on the real recordings of
 * GuitarSet. The figures are in docs/GUITAR.md.
 */
export function judgeStrike(struck: Struck, pcs: number[], confusers: Array<{ symbol: string; pcs: number[]; margin?: number }> = []): ChordVerdict {
  const fresh = judgeChord(struck.chroma, pcs, confusers);
  const { whole = [], renewed = [] } = struck;
  if (fresh.dead || whole.length !== 12 || renewed.length !== 12) return fresh;
  const all = judgeChord(whole, pcs, confusers);
  const noise = renewed.reduce((a, x) => a + x, 0) < STILL;
  if (noise && !fresh.ok) return { ...fresh, heard: null, noise };
  if (all.heard) return all;
  if (fresh.ok) return fresh;
  if (all.ok && chordFit(renewed, pcs).share >= RENEWED * all.fit.share && fresh.fit.share >= LEANS) return all;
  // What is new points to another chord, and all that sounds does not bear it out. That is no reason to call it a mistake.
  return all.ok ? { ...fresh, heard: null } : fresh;
}
