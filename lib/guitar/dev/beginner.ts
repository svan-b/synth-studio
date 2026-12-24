/**
 * A pretend beginner, for finding out how the course treats a real one.
 *
 * The unit tests ask whether each part does what it says. This asks the
 * question that matters to a learner: day after day, with hands that are slow
 * at first and quicken with practice, how often does the app ask for something
 * they cannot do yet?
 *
 * It plays through the app's own planner, coach and follower, in pretend time.
 * The only thing made up is the pair of hands. A change between two chords
 * takes several seconds at first, longer when more fingers move, and gets
 * quicker with every change practised, fast at first and then more and more
 * slowly, the way skill at any movement does. The figures are set so that a
 * three finger change goes from about ten clean changes a minute on the first
 * day to thirty or so after a couple of weeks, which is what guitar teachers
 * tell their students to expect.
 */

import { pairKey } from '../learn/hands';
import { fingersMoving, isSmall, shapeFor } from '../music/chords';

export interface HandSettings {
  /** Seconds for a first try at a change, for each finger that moves, on top of `settle`. */
  perFinger: number;
  settle: number;
  /** The quickest these hands will ever change, in seconds. */
  floor: number;
  /** How fast practice tells: the power of the learning curve. */
  rate: number;
  /** Share of strums that ring clearly on the first day. It climbs toward one. */
  clean: number;
  /** Spread of the strumming hand's timing, in seconds. */
  jitter: number;
}

export const HANDS: Record<'slow' | 'usual' | 'quick', HandSettings> = {
  // Stiff hands, or seventy years old: everything takes longer and settles later.
  slow: { perFinger: 1.6, settle: 1.6, floor: 0.6, rate: 0.33, clean: 0.8, jitter: 0.06 },
  usual: { perFinger: 1.4, settle: 1.2, floor: 0.45, rate: 0.42, clean: 0.85, jitter: 0.05 },
  quick: { perFinger: 1, settle: 0.8, floor: 0.35, rate: 0.55, clean: 0.92, jitter: 0.035 },
};

export class Hands {
  private done = new Map<string, number>();
  private byChord = new Map<string, number>();
  private total = 0;

  constructor(
    readonly s: HandSettings,
    readonly rnd: () => number,
    /** Seconds by which the click reaches them late, as it does through Bluetooth. They play with it as they hear it. */
    readonly behind = 0,
  ) {}

  /** A chord as it is held now. What the hand learned of the small one is not yet known of the full one. */
  private as(chord: string): string {
    return isSmall(chord) ? `${chord} small` : chord;
  }

  private key(a: string, b: string): string {
    return pairKey(a, b);
  }

  private knacks = new Map<string, number>();
  private knack(a: string, b: string): number {
    const k = this.key(a, b);
    if (!this.knacks.has(k)) this.knacks.set(k, 0.75 + 0.55 * this.rnd());
    return this.knacks.get(k) as number;
  }

  /** How long this change takes on average now, in seconds. */
  seconds(from: string, to: string): number {
    if (from === to) return 0;
    const own = this.done.get(this.key(from, to)) ?? 0;
    // Knowing a chord from other changes helps with this one, though not as much as practising it.
    const elsewhere = (this.byChord.get(this.as(from)) ?? 0) + (this.byChord.get(this.as(to)) ?? 0) - 2 * own;
    const n = own + 0.2 * Math.max(0, elsewhere);
    // Every pair has its own knack, so no two take quite as long as their fingers alone would say.
    const first = (this.s.settle + this.s.perFinger * fingersMoving(shapeFor(from), shapeFor(to))) * this.knack(from, to);
    return this.s.floor + (first - this.s.floor) * Math.pow(1 + n / 8, -this.s.rate);
  }

  /** One change made, with how long it took this time. */
  change(from: string, to: string): number {
    if (from === to) return 0;
    const t = this.seconds(from, to) * (0.8 + 0.4 * this.rnd());
    const k = this.key(from, to);
    this.done.set(k, (this.done.get(k) ?? 0) + 1);
    for (const c of [this.as(from), this.as(to)]) this.byChord.set(c, (this.byChord.get(c) ?? 0) + 1);
    this.total++;
    return t;
  }

  /** Does this strum ring as it should? */
  rings(): boolean {
    const p = 1 - (1 - this.s.clean) * Math.pow(1 + this.total / 60, -0.5);
    return this.rnd() < p;
  }

  /** Where this strum falls against the beat, in seconds. */
  wobble(): number {
    // Two draws averaged: mostly near the middle.
    return (this.rnd() + this.rnd() - 1) * this.s.jitter * 1.8;
  }
}
