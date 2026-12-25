/**
 * A delay between the click and what the app hears of the guitar.
 *
 * Through Bluetooth hearing aids or a Bluetooth speaker the click arrives
 * late, by as much as a fifth of a second. The learner plays with it as they
 * hear it, and to the app every strum is late by the same amount. That says
 * nothing about their timing, and nothing about how quick their hands are.
 * There is a timing check in Settings that finds it, but nobody should be
 * sent looking for it by a song that will not move on.
 *
 * People who play along with a steady click come in a touch before it, if
 * anything. Late by a tenth of a second at one change is a slow hand. Late by
 * the same amount from end to end is far more often the sound on its way.
 *
 * So the first run like that counts for nothing. It may still be a habit of
 * playing just behind the click, and the learner is told. When the next one
 * comes the same way it is taken to be the sound, and the app allows for it
 * from there on, that run included. With the iPad's own speaker back the next
 * day, every strum comes early instead, and it finds its way back by the same
 * road.
 */

import { onTimeWindow, type FollowResult } from '../engine/follow';
import { clamp } from '../util/emitter';

/** What the timing check may set, in milliseconds, and so what this may. */
export const DELAY_LEAST = -150;
export const DELAY_MOST = 250;
/** Off the beat by less than this is a matter of playing. */
const PLAIN = 90;
/** How far the strums may lie from one another, on average, and still be late by the same amount. Slow hands spread wider. */
const STEADY = 45;
/** Two runs that are off by the same delay are no further apart than this. */
const SAME = 60;
/** Fewer right strums than this, and the times of the others say little. */
const SOUND = 0.85;

const middle = (xs: number[]): number => {
  const s = xs.slice().sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const mean = (xs: number[]): number => xs.reduce((a, x) => a + x, 0) / Math.max(1, xs.length);

/** Milliseconds that a right run was off the beat by, late or early, when all of it was off by much the same. */
export function steadyDelay(result: FollowResult): number | null {
  if (result.mode !== 'tempo' || result.accuracy < SOUND || result.onTime >= 0.6) return null;
  const errs = result.detail.map((d) => d.errMs).filter((e): e is number => e !== undefined);
  if (errs.length < 6) return null;
  const mid = middle(errs);
  return Math.abs(mid) >= PLAIN && mean(errs.map((e) => Math.abs(e - mid))) <= STEADY ? Math.round(mid) : null;
}

/** The run as it was played, with the delay taken out of it. */
export function evened(result: FollowResult, lag: number): FollowResult {
  const window = onTimeWindow(result.bpm) * 1000;
  const detail = result.detail.map((d) => {
    if (d.errMs === undefined) return d;
    const errMs = d.errMs - lag;
    return { ...d, errMs, state: d.state === 'wrong' ? d.state : Math.abs(errMs) <= window ? ('ok' as const) : ('off' as const) };
  });
  // The changes come in the order of the music, each on the first strum of a new chord.
  const lands: number[] = [];
  let chord: string | null = null;
  detail.forEach((d, i) => {
    if (!d.chord) return;
    if (chord !== null && d.chord !== chord) lands.push(i);
    chord = d.chord;
  });
  const changes = result.changes.map((c, k) => {
    const state = detail[lands[k]]?.state;
    return c.state !== 'wrong' && (state === 'ok' || state === 'off') ? { ...c, state: state === 'ok' ? ('ok' as const) : ('late' as const) } : c;
  });
  const errs = detail.map((d) => d.errMs).filter((e): e is number => e !== undefined);
  return { ...result, detail, changes, onTime: errs.filter((e) => Math.abs(e) <= window).length / Math.max(1, errs.length), meanAbsMs: mean(errs.map(Math.abs)), biasMs: mean(errs) };
}

/** The steps of a run that were marked only for being off the beat, and are right once `by` more milliseconds are allowed for. */
export function clearedBy(result: FollowResult, by: number): number[] {
  if (result.mode !== 'tempo') return [];
  const then = evened(result, by).detail;
  return result.detail.filter((d, i) => d.state === 'off' && !d.unclear && then[i].state === 'ok').map((d) => d.index);
}

export interface Weighed {
  /** The run, evened out where the app has just learned to allow for a delay. */
  result: FollowResult;
  /** All of it came late, or early, by the same amount, and that is not yet put down to the sound. Such a run says nothing about the hands. */
  lag: number | null;
  /** What to hold the next run against. */
  before: number | null;
  /** The delay to allow for from now on, where that has changed, and what to say about it. */
  found?: { latencyMs: number; words: string };
}

/** A run weighed against the last one that was off by the same amount from end to end, `before`, if there has been one. */
export function weighDelay(result: FollowResult, before: number | null, latencyMs: number): Weighed {
  const lag = steadyDelay(result);
  // A delay is there in every run. One that kept to the beat, or was late by more here and less there, says there is none.
  // Only a run with no beat, or one that fell apart, says nothing about it.
  if (lag === null) return { result, lag, before: result.mode === 'tempo' && result.accuracy >= SOUND ? null : before };
  if (before === null || Math.abs(before - lag) > SAME) return { result, lag, before: lag };
  return {
    result: evened(result, lag),
    lag: null,
    before: null,
    found: { latencyMs: Math.round(clamp(latencyMs + (lag + before) / 2, DELAY_LEAST, DELAY_MOST)), words: `It was the app that was hearing you ${lag > 0 ? 'late' : 'early'}, and it has put that right.` },
  };
}

/** What is said of the first run that was off by the same amount from end to end. */
export function delayWords(result: FollowResult, lag: number): string {
  const each = result.kind === 'strum' ? 'strum' : 'note';
  return lag > 0 ? `Every ${each} came late by about the same amount. Once more, and aim to land with the click, not after it.` : `Every ${each} came early by about the same amount. Once more, and let the click lead.`;
}
