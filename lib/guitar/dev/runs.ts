/** A finished run, for tests: every strum right and in time, but for what is said otherwise. */

import type { FollowResult } from '../engine/follow';

export function result(over: Partial<FollowResult> = {}): FollowResult {
  return {
    mode: 'wait',
    kind: 'strum',
    bpm: 80,
    totalSteps: 8,
    rightSteps: 8,
    wrongTries: 0,
    unclearTries: 0,
    hintedSteps: 0,
    pausedSteps: 0,
    missedSteps: 0,
    accuracy: 1,
    onTime: 1,
    meanAbsMs: 20,
    biasMs: 0,
    chordsRight: 1,
    extraStrikes: 0,
    spareStrikes: 0,
    deadStrikes: 0,
    across: false,
    fluency: 1,
    pace: 0.8,
    perMeasure: Array.from({ length: 16 }, (_, i) => ({ measure: i, steps: 1, errors: 0, hesitations: 0, hints: 0, played: 1 })),
    changes: [],
    detail: [],
    seconds: 20,
    clean: true,
    cutShort: false,
    earlyStrikes: 0,
    stoodIn: 0,
    quietNotes: [],
    ...over,
  };
}
