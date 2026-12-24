/**
 * Making music of a piece that is learned.
 *
 * Learning a piece ends with the right notes in time. That is where a teacher
 * starts to talk about the music: let the tune be heard over the other hand,
 * let each phrase grow and settle, and play it without the page. This is that
 * part of the lesson, one aim at a time and always in the learner's own time,
 * with no click.
 *
 * What is judged is only what a connected piano reports, which is how hard
 * each key was struck. It is judged against the learner's own playing and
 * never against a number: the tune has to be louder than the other hand, not
 * loud. The aim is to be heard doing it on purpose, so the bar sits above what
 * uneven fingers reach by chance. Tests hold it there.
 */

import type { FlowResult, NoteOutcome } from '../engine/flow';
import { troubleSpots } from '../engine/flow';
import type { NoteEvent } from '../music/score';
import type { Hand } from '../music/theory';
import { clamp, dayKey } from '../util/emitter';
import type { PieceInfo, PieceState } from './coach';

/** Bring the tune out, shape the phrases, play it by heart. */
export type Aim = 'voice' | 'shape' | 'heart';

/** The order they are offered in. By heart comes last, when the piece has been played the most. */
export const AIMS: Aim[] = ['voice', 'shape', 'heart'];

/** The lesson that teaches touch. Aims about how a key is struck wait for it. */
const TOUCH_LESSON = 'touch';

/** A tune over an accompaniment has to be at least this much stronger, on the piano's scale of 0 to 1. */
const GAP = 0.09;
/** How much a phrase has to grow from its edges to its height, on the same scale. */
const RISE = 0.09;
/** How well the growing and settling has to explain what was played, 0 to 1. */
const FIT = 0.35;
/** A phrase with fewer notes in the tune than this has no shape to speak of. */
const PHRASE_NOTES = 5;

export interface AimContext {
  lessons: Record<string, { done?: boolean } | undefined>;
  /** The keys are coming from a connected piano, which says how hard each was struck. */
  midi: boolean;
}

/** The aims that make sense for a piece, whoever is playing it. */
export function aimsOf(info: PieceInfo): Aim[] {
  const out: Aim[] = [];
  if (info.tune && info.hands.length === 2) out.push('voice');
  if (info.tune) out.push('shape');
  out.push('heart');
  return out;
}

/** The aims still open that can be worked on now. */
export function openAims(info: PieceInfo, state: PieceState | undefined, ctx: AimContext): Aim[] {
  const ready = ctx.midi && ctx.lessons[TOUCH_LESSON]?.done === true;
  return aimsOf(info).filter((aim) => !state?.music?.[aim] && (aim === 'heart' || ready));
}

export interface AimCopy {
  /** What it is called in the plan. */
  name: string;
  title: string;
  prompt: string;
  /** What has been done, once it has. */
  done: string;
}

export function aimCopy(aim: Aim, info: PieceInfo): AimCopy {
  const tune = info.tune === 'L' ? 'left' : 'right';
  const other = info.tune === 'L' ? 'right' : 'left';
  if (aim === 'voice') {
    return {
      name: 'Bring out the tune',
      title: 'Now bring out the tune',
      prompt: info.topLine
        ? `The tune is the top line of the ${tune} hand. Lean into it and keep everything under it light, so that it sings. In your own time.`
        : `Lean into the ${tune} hand and keep the ${other} hand light, so the tune sings over it. In your own time.`,
      done: 'The tune brought out',
    };
  }
  if (aim === 'shape') {
    return {
      name: 'Shape the phrases',
      title: 'Now shape the phrases',
      prompt: 'Let each phrase grow toward its middle and settle at its end, the way a sentence does. In your own time.',
      done: 'Its phrases shaped',
    };
  }
  return {
    name: 'Play it by heart',
    title: 'Now play it by heart',
    prompt: 'The page is put away. Take all the time you need. If you are stuck, the next key will light.',
    done: 'Played by heart',
  };
}

// ------------------------------------------------------------- what was heard

interface Strike {
  /** The beat it was struck on. */
  at: number;
  measure: number;
  v: number;
}

/** Whether a note is in the tune: in the hand that has it, and there in the upper line where the hand has two. */
const inTune = (d: { hand: Hand; voice?: 1 | 2 }, tune: Hand) => d.hand === tune && d.voice !== 2;

/** What was done at every beat, in the tune or in everything else. Of a chord in the tune the top note is what the ear follows. */
function strikes(detail: NoteOutcome[], tune: Hand, top: boolean): Strike[] {
  const at = new Map<number, NoteOutcome[]>();
  for (const d of detail) {
    if (inTune(d, tune) !== top || d.vel === undefined) continue;
    at.set(d.start, [...(at.get(d.start) ?? []), d]);
  }
  return Array.from(at.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([start, notes]) => {
      const lead = notes.reduce((a, b) => (b.midi > a.midi ? b : a));
      return { at: start, measure: notes[0].measure, v: top ? (lead.vel as number) : mean(notes.map((n) => n.vel as number)) };
    });
}

function mean(xs: number[]): number {
  return xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length;
}

export interface Balance {
  /** How much stronger the tune was than the rest. Below 0 where it was the weaker. */
  gap: number;
  /** Measures, 0 based, in which the rest was as strong as the tune or stronger. */
  covered: number[];
  tune: Strike[];
  under: Strike[];
}

/** How the tune stood against the rest. Null where too little was heard to say. */
export function balanceOf(detail: NoteOutcome[], tune: Hand): Balance | null {
  const t = strikes(detail, tune, true);
  const u = strikes(detail, tune, false);
  if (t.length < 4 || u.length < 3) return null;
  const measures = Array.from(new Set(u.map((s) => s.measure))).sort((a, b) => a - b);
  const covered = measures.filter((m) => {
    const above = t.filter((s) => s.measure === m);
    return above.length > 0 && mean(u.filter((s) => s.measure === m).map((s) => s.v)) >= mean(above.map((s) => s.v));
  });
  return { gap: mean(t.map((s) => s.v)) - mean(u.map((s) => s.v)), covered, tune: t, under: u };
}

export interface PhraseShape {
  /** Measures, 0 based and inclusive. */
  from: number;
  to: number;
  shaped: boolean;
  /** What stood in the way, where it was not shaped. */
  why?: 'level' | 'ends loud' | 'starts loud' | 'uneven';
  notes: Strike[];
}

/** The best fit of a line that rises to one height and falls away from it. */
function arch(notes: Strike[]): { rise: number; fit: number } {
  const t0 = notes[0].at;
  const span = notes[notes.length - 1].at - t0;
  const v = notes.map((n) => n.v);
  const mv = mean(v);
  const total = v.reduce((a, x) => a + (x - mv) ** 2, 0);
  let best = { rise: 0, fit: 0 };
  if (span <= 0 || total < 1e-6) return best;
  for (let p = 0.3; p <= 0.81; p += 0.1) {
    const x = notes.map((n) => {
      const t = (n.at - t0) / span;
      return t < p ? t / p : (1 - t) / (1 - p);
    });
    const mx = mean(x);
    const sxx = x.reduce((a, q) => a + (q - mx) ** 2, 0);
    if (sxx < 1e-6) continue;
    const rise = x.reduce((a, q, i) => a + (q - mx) * (v[i] - mv), 0) / sxx;
    const fit = (rise * rise * sxx) / total;
    if (rise > 0 && fit > best.fit) best = { rise, fit };
  }
  return best;
}

/** Whether each phrase of the tune grew and settled. Phrases with too few notes heard are left out. */
export function shapesOf(detail: NoteOutcome[], tune: Hand, phrases: Array<[number, number]>): PhraseShape[] {
  const all = strikes(detail, tune, true);
  const out: PhraseShape[] = [];
  for (const [from, to] of phrases) {
    const notes = all.filter((s) => s.measure >= from && s.measure <= to);
    if (notes.length < PHRASE_NOTES) continue;
    const { rise, fit } = arch(notes);
    if (rise >= RISE && fit >= FIT) {
      out.push({ from, to, shaped: true, notes });
      continue;
    }
    const third = Math.max(1, Math.floor(notes.length / 3));
    const first = mean(notes.slice(0, third).map((n) => n.v));
    const middle = mean(notes.slice(third, notes.length - third).map((n) => n.v));
    const last = mean(notes.slice(notes.length - third).map((n) => n.v));
    const range = Math.max(first, middle, last) - Math.min(first, middle, last);
    const why = range < 0.05 ? 'level' : last > middle ? 'ends loud' : first > middle ? 'starts loud' : 'uneven';
    out.push({ from, to, shaped: false, why, notes });
  }
  return out;
}

/**
 * Some keyboards send every key at one strength, and some have their touch
 * response switched off. There is nothing to be judged in that, and the
 * learner should not be told that they played without expression.
 */
export function oneStrength(detail: NoteOutcome[]): boolean {
  const v = detail.map((d) => d.vel).filter((x): x is number => x !== undefined);
  return v.length >= 8 && Math.max(...v) - Math.min(...v) < 0.012;
}

// ----------------------------------------------------------------- the verdict

/** What the learner is shown: how strongly the tune and the rest were played, all the way through. */
export type Picture =
  | { kind: 'balance'; tune: Strike[]; under: Strike[]; covered: number[]; hand: Hand; topLine: boolean }
  | { kind: 'phrases'; phrases: PhraseShape[] };

export interface AimVerdict {
  passed: boolean;
  message: string;
  picture?: Picture;
  /** Nothing could be judged, so it does not count as a try. */
  void?: boolean;
}

function listOf(ms: number[]): string {
  const n = ms.map((m) => String(m + 1));
  if (n.length === 1) return `measure ${n[0]}`;
  return `measures ${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`;
}

/** Enough of the music came right the first time for the sound of it to be worth judging. */
function steady(result: FlowResult): boolean {
  return !result.cutShort && result.accuracy >= 0.75 && result.hintedSteps <= Math.max(1, result.totalSteps * 0.2);
}

const SLIPPED = 'The notes are not quite safe yet, so the sound of it can wait. Play it once more for the notes alone.';
const SAME_STRENGTH = 'Your piano reported every key at the same strength, so there was nothing to go by. See whether touch response is switched on at the piano.';

/** `topLine` where the tune is the upper of two lines in its hand, so that what may cover it is in both hands. */
export function judgeVoice(result: FlowResult, tune: Hand, topLine = false): AimVerdict {
  if (oneStrength(result.detail)) return { passed: false, void: true, message: SAME_STRENGTH };
  if (!steady(result)) return { passed: false, message: SLIPPED };
  const b = balanceOf(result.detail, tune);
  if (!b) return { passed: false, void: true, message: topLine ? 'Too little was heard of the tune to compare it with the rest.' : 'Too little was heard of both hands to compare them.' };
  const other = tune === 'R' ? 'left' : 'right';
  const own = tune === 'R' ? 'right' : 'left';
  const rest = topLine ? 'the notes under it' : `the ${other} hand`;
  const picture: Picture = { kind: 'balance', tune: b.tune, under: b.under, covered: b.covered, hand: tune, topLine };
  const played = new Set(b.under.map((s) => s.measure)).size;
  const few = b.covered.length > 0 && b.covered.length <= 3;
  if (b.gap >= GAP && b.covered.length <= Math.floor(played * 0.25)) {
    const caught = topLine ? 'The notes under it' : `The ${other} hand`;
    const where = b.covered.length === 0 ? 'The tune sat on top all the way through.' : `The tune came out. ${caught} caught up with it in ${listOf(b.covered)}.`;
    return { passed: true, message: few || b.covered.length === 0 ? where : `The tune came out over ${topLine ? 'the rest' : 'the other hand'}.`, picture };
  }
  let message: string;
  if (b.gap < 0 && topLine) message = 'What lies under the tune was the stronger. Let those keys down slowly, and lean the weight of your hand toward its outer fingers, where the tune is.';
  else if (b.gap < 0) message = `The ${other} hand was the stronger one. Rest its fingers on the keys and let them down slowly, and give the weight of your arm to the ${own}.`;
  else if (b.gap >= GAP && few) message = `The tune came out, and then ${rest} covered it in ${listOf(b.covered)}. Keep ${topLine ? 'them' : 'it'} light there.`;
  else if (topLine) message = 'The tune and the rest were close to the same strength. Overdo it, with the tune full and everything under it barely there.';
  else message = `The two hands were close to the same strength. Overdo it, with the ${own} hand full and the ${other} hand barely there.`;
  return { passed: false, message, picture };
}

export function judgeShape(result: FlowResult, tune: Hand, phrases: Array<[number, number]>): AimVerdict {
  if (oneStrength(result.detail)) return { passed: false, void: true, message: SAME_STRENGTH };
  if (!steady(result)) return { passed: false, message: SLIPPED };
  const shapes = shapesOf(result.detail, tune, phrases);
  if (shapes.length === 0) return { passed: false, void: true, message: 'Too little was heard to follow the phrases.' };
  const picture: Picture = { kind: 'phrases', phrases: shapes };
  const good = shapes.filter((s) => s.shaped).length;
  const off = shapes.filter((s) => !s.shaped);
  const one = shapes.length === 1;
  const passed = good >= Math.ceil(shapes.length / 2);
  // One thing to change, the one that stood in the way most often.
  const count = (why: PhraseShape['why']) => off.filter((s) => s.why === why).length;
  const main = (['level', 'ends loud', 'starts loud', 'uneven'] as const).reduce((a, b) => (count(b) > count(a) ? b : a));
  const name = (s: PhraseShape) => `Phrase ${phrases.findIndex(([from]) => from === s.from) + 1}`;
  if (passed) {
    if (off.length === 0) return { passed, message: one ? 'It grew, and it settled. That is a phrase.' : 'Every phrase grew and settled.', picture };
    const s = off[0];
    const how = s.why === 'level' ? 'stayed level' : s.why === 'ends loud' ? 'was still growing when it ended' : s.why === 'starts loud' ? 'began at its loudest' : 'had no one high point';
    return { passed, message: `${good} of ${shapes.length} phrases grew and settled. ${off.length === 1 ? `${name(s)} ${how}.` : ''}`.trim(), picture };
  }
  const it = one ? 'The phrase' : 'Most phrases';
  const message =
    main === 'level'
      ? `${it} stayed at one level. Begin softly, lean into the middle, and make the last note the softest.`
      : main === 'ends loud'
        ? `${it} grew and never came down again. Let the last few notes fall away.`
        : main === 'starts loud'
          ? `${it} began at full strength, with nowhere left to go. Begin softer than feels natural.`
          : `${it} rose and fell in several places. Choose one note to aim for, and let everything lead there and away again.`;
  return { passed: false, message, picture };
}

export function judgeHeart(result: FlowResult): AimVerdict {
  const shown = result.hintedSteps;
  const passed = !result.cutShort && result.accuracy >= 0.85 && shown <= Math.max(1, Math.floor(result.totalSteps * 0.1));
  if (passed) {
    if (result.clean) return { passed, message: 'Every note, with nothing to look at.' };
    return { passed, message: shown === 0 ? 'By heart, from beginning to end.' : shown === 1 ? 'By heart, with one key shown.' : `By heart, with ${shown} keys shown.` };
  }
  const spot = troubleSpots(result, 1)[0];
  return {
    passed: false,
    message: spot
      ? `It slipped away around measure ${spot.measure + 1}. The page is back, so look at that place now, and then try again without it.`
      : 'Not all of it is there yet. The page is back, so read it through once, and then try again without it.',
  };
}

/** Judge a run at an aim. The run is of the whole piece, without a beat. */
export function judgeAim(aim: Aim, info: PieceInfo, result: FlowResult): AimVerdict {
  if (aim === 'heart') return judgeHeart(result);
  const tune = info.tune ?? 'R';
  return aim === 'voice' ? judgeVoice(result, tune, info.topLine) : judgeShape(result, tune, info.sections);
}

/** The progress of a piece after a run at an aim. */
export function applyAim(state: PieceState, aim: Aim, passed: boolean, today: string = dayKey()): PieceState {
  const next: PieceState = { ...state, lastOn: today, tasksToday: state.lastOn === today ? state.tasksToday + 1 : 1 };
  if (passed) next.music = { ...state.music, [aim]: state.music?.[aim] ?? today };
  return next;
}

/** What has been done with a piece, for a list. */
export function musicDone(info: PieceInfo, state: PieceState | undefined): string[] {
  return aimsOf(info)
    .filter((aim) => state?.music?.[aim])
    .map((aim) => aimCopy(aim, info).done);
}

// ------------------------------------------------------------- how it might sound

/** How strongly to play each note of a demonstration of an aim, so that what is asked for can be heard first. */
export function modelStrength(aim: Aim, tune: Hand, phrases: Array<[number, number]>, measureStarts: number[], totalBeats: number): ((n: NoteEvent) => number) | undefined {
  if (aim === 'heart') return undefined;
  if (aim === 'voice') return (n) => (inTune(n, tune) ? 0.76 : 0.4);
  return (n) => {
    const phrase = phrases.find(([from, to]) => n.measure >= from && n.measure <= to);
    if (!phrase) return 0.6;
    const start = measureStarts[phrase[0]] ?? 0;
    const end = measureStarts[phrase[1] + 1] ?? totalBeats;
    const t = clamp((n.start - start) / Math.max(1, end - start), 0, 1);
    const height = t < 0.6 ? t / 0.6 : (1 - t) / 0.4;
    return inTune(n, tune) ? 0.46 + 0.34 * height : 0.36 + 0.12 * height;
  };
}
