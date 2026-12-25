/**
 * Plays back a take: what the learner themselves played in a run, key for
 * key, with their own timing and touch. Hearing it from the outside shows
 * things that are hard to notice while playing.
 */

import type { Take } from '../engine/flow';
import { midi } from '../input/midi';
import { stepsFor, type Score, type Step } from '../music/score';
import type { Hand } from '../music/theory';
import { piano } from './engine';
import { instrument } from './instrument';
import { Follower, playersEvents } from './players';
import { Transport, clickEvents, type TimedEvent } from './transport';

export interface ReplayOptions {
  /** The music the take was played from. Needed for the click and for following along. */
  score?: Score;
  /** Sound the beat the take was played to. Only a take made with a beat has one. */
  click?: boolean;
  /** Have the strings and bass play along again, where the music has a part for them. */
  players?: boolean;
  /** The hands the take was played with. Defaults to every hand in the music. */
  hands?: Hand[];
  /** A key going down or coming up, for lighting the keyboard. */
  onKey?: (midiNote: number, down: boolean) => void;
  /** The steps the cursor follows. Defaults to every step in the music. */
  steps?: Step[];
  /** Each step of the music going by, for moving a cursor. Only with a beat. */
  onStep?: (index: number) => void;
  onDone?: () => void;
}

/** The longest silence kept when the music waited. A long search for a note is not part of the tune. */
const LONGEST_GAP = 1.4;

/** Where each moment of a take falls on playback. Without a beat, pauses are shortened so the tune can be heard as a tune. */
function clockOf(take: Take): (at: number) => number {
  if (take.bpm > 0) return (at) => at;
  const pauses: Array<{ from: number; to: number }> = [];
  let last = 0;
  for (const at of [...take.notes, ...(take.with ?? [])].map((n) => n[1]).sort((a, b) => a - b)) {
    if (at - last > LONGEST_GAP) pauses.push({ from: last + LONGEST_GAP, to: at });
    last = at;
  }
  return (at) => pauses.reduce((t, p) => t - Math.max(0, Math.min(at, p.to) - p.from), at);
}

/** When each key of a take should sound on playback, in seconds from its start. */
export function playbackTimes(take: Take): number[] {
  const clock = clockOf(take);
  return take.notes.map((n) => clock(n[1]));
}

/** How long a take lasts when played back, in seconds. */
export function playbackSeconds(take: Take): number {
  const clock = clockOf(take);
  return [...take.notes, ...(take.with ?? [])].reduce((end, n) => Math.max(end, clock(n[1] + n[2])), 0);
}

/**
 * Where a take without a beat reached each step of its music: the place in
 * the take of the first right key of the step, and the beat it stands on.
 */
export function stepsReached(take: Take, steps: Step[]): Array<{ note: number; beat: number }> {
  const out: Array<{ note: number; beat: number }> = [];
  const order = take.notes.map((n, i) => ({ midi: n[0], at: n[1], i })).sort((a, b) => a.at - b.at);
  let index = 0;
  let pending = new Set((steps[0]?.notes ?? []).map((n) => n.midi));
  let begun = false;
  for (const key of order) {
    if (index >= steps.length) break;
    if (!pending.has(key.midi)) continue;
    if (!begun) out.push({ note: key.i, beat: steps[index].start });
    begun = true;
    pending.delete(key.midi);
    if (pending.size === 0) {
      index++;
      begun = false;
      pending = new Set((steps[index]?.notes ?? []).map((n) => n.midi));
    }
  }
  return out;
}

export class TakePlayer {
  private transport = new Transport();
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private pedalDown = false;
  playing = false;

  private at(when: number, fn: () => void): void {
    const t = setTimeout(
      () => {
        this.timers.delete(t);
        if (this.playing) fn();
      },
      Math.max(0, (when - piano.now()) * 1000),
    );
    this.timers.add(t);
  }

  private pedal(down: boolean): void {
    if (this.pedalDown === down) return;
    this.pedalDown = down;
    if (instrument.onPiano) midi.send([0xb0, 64, down ? 127 : 0]);
    else piano.setPedal(down);
  }

  play(take: Take, opts: ReplayOptions = {}): void {
    this.stop();
    if (take.notes.length === 0) {
      opts.onDone?.();
      return;
    }
    const clock = clockOf(take);
    const times = playbackTimes(take);
    const held = (n: [number, number, number, number]) => Math.max(0.05, clock(n[1] + n[2]) - clock(n[1]));
    const beat = take.bpm > 0 ? 60 / take.bpm : 0;
    // The transport counts in beats. Here one beat is one second.
    const events: TimedEvent[] = take.notes.map((n, i) => ({
      beat: times[i],
      run: (when: number) => {
        // The learner's own strength, as it was played.
        instrument.play(n[0], held(n), n[3], when, true);
        if (opts.onKey) {
          this.at(when, () => opts.onKey?.(n[0], true));
          this.at(when + Math.max(0.08, held(n)) - 0.02, () => opts.onKey?.(n[0], false));
        }
      },
    }));
    // What the app played with them sounds again too, so that the piece is heard whole.
    for (const n of take.with ?? []) events.push({ beat: clock(n[1]), run: (when) => instrument.play(n[0], held(n), n[3], when, true) });
    if (take.bpm > 0) {
      for (const [at, state] of take.pedal) events.push({ beat: Math.max(0, at), run: (when) => this.at(when, () => this.pedal(state === 1)) });
    }
    const score = opts.score;
    // Where the app took a part on the piano, the strings sat out, and they do again.
    const strings = opts.players && !take.with;
    if (score && beat > 0) {
      if (opts.click) {
        for (const ev of clickEvents(score, 0, score.totalBeats)) {
          events.push({ beat: take.lead + ev.beat * beat, run: ev.run });
        }
      }
      if (opts.onStep) {
        (opts.steps ?? score.steps).forEach((step, index) => {
          events.push({ beat: take.lead + step.start * beat, run: (when) => this.at(when, () => opts.onStep?.(index)) });
        });
      }
    }
    if (score && strings) {
      if (beat > 0) {
        events.push(...playersEvents(score, beat, (b) => take.lead + b * beat));
      } else {
        const follower = new Follower(score);
        const reached = follower.playing ? stepsReached(take, stepsFor(score, opts.hands ?? score.hands)) : [];
        for (const r of reached) events.push({ beat: times[r.note], run: (when) => follower.reach(r.beat, when) });
        if (reached.length > 0) events.push({ beat: playbackSeconds(take), run: () => follower.finish() });
      }
    }
    const end = Math.max(playbackSeconds(take), score && beat > 0 ? take.lead + score.totalBeats * beat : 0) + 0.4;
    this.playing = true;
    this.transport.start(events, end, {
      bpm: 60,
      fromBeat: 0,
      lead: 0.2,
      onDone: () => {
        this.finish();
        opts.onDone?.();
      },
    });
  }

  private finish(): void {
    this.playing = false;
    this.timers.forEach((t) => clearTimeout(t));
    this.timers.clear();
    this.pedal(false);
  }

  /** Stop at once, and silence what is sounding. */
  stop(): void {
    if (!this.playing) return;
    this.transport.stop();
    this.finish();
    instrument.stop();
  }
}
