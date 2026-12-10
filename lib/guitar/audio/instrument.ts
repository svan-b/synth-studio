/**
 * The app playing guitar for the learner to hear: demonstrations, reference
 * notes for tuning, and the chime. The microphone hears all of it too, so
 * the listener is told to let each sound pass.
 *
 * Anything played for the learner to hear well, an example or a note to
 * tune to, is played with the microphone set aside where the microphone
 * would spoil the sound (see input/listen.ts). Short sounds made while the
 * learner is playing, such as the chime, are not.
 */

import type { SongFeel, SongPart } from '../content/types';
import type { Score, Step } from '../music/score';
import type { StringNo } from '../music/theory';
import { listener } from '../input/listen';
import { guitar } from './engine';
import { measureBeats, pulseBeats, pulsesPerMeasure } from '../music/theory';
import { Transport, measureStartFor, playStep, scoreEvents, type TimedEvent } from './transport';

/** How long after the app plays something the microphone keeps ignoring new sounds. The note rings on, but a ringing note starts nothing new. */
const QUIET = 0.3;

/**
 * Play something for the learner to hear well. The microphone steps aside
 * first. `play` makes the sound and returns the audio time at which it ends,
 * or takes charge of the ending itself by calling `finished`. Returns a
 * function that stops waiting and gives the microphone back at once.
 */
function example(play: (finished: () => void) => number | void): () => void {
  let stopped = false;
  let release: (() => void) | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const finish = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    release?.();
    release = null;
  };
  void listener.stepAside().then((r) => {
    if (stopped) {
      r();
      return;
    }
    release = r;
    const ends = play(finish);
    if (typeof ends === 'number') timer = setTimeout(finish, Math.max(0, (ends - guitar.now()) * 1000) + 120);
  });
  return () => {
    stopped = true;
    finish();
  };
}

export const instrument = {
  pluck(midi: number, when?: number, opts: { velocity?: number; string?: StringNo | null; seconds?: number } = {}): number {
    const t = when ?? guitar.now();
    const ends = guitar.pluck(midi, t, opts);
    listener.suppress(t + QUIET);
    return ends;
  },

  strum(notes: Array<{ string: StringNo; midi: number }>, when?: number, opts: { dir?: 'down' | 'up'; velocity?: number } = {}): number {
    const t = when ?? guitar.now();
    const ends = guitar.strum(notes, t, opts);
    listener.suppress(t + 0.08 + QUIET);
    return ends;
  },

  step(step: Step, when: number, secondsPerBeat: number, velocity?: number): number {
    const ends = playStep(step, when, secondsPerBeat, velocity);
    listener.suppress(when + 0.08 + QUIET);
    return ends;
  },

  /** A held note for the learner to hear well: one to tune to, or one to find by ear. Returns a function that cuts it short. */
  reference(midi: number, string: StringNo, seconds = 2.5): () => void {
    return example(() => {
      const t = guitar.now() + 0.02;
      const ends = guitar.pluck(midi, t, { velocity: 0.85, string, seconds });
      listener.suppress(ends);
      return ends;
    });
  },

  chime(): void {
    guitar.chime();
    listener.suppress(guitar.now() + 0.9);
  },

  stop(): void {
    guitar.stopAll();
  },
};

/**
 * Play a score through once, for the learner to hear. Calls `onStep` as each
 * step sounds and `onDone` at the end. Returns a function that stops it.
 */
export function playScore(score: Score, opts: { bpm?: number; onStep?: (index: number) => void; onDone?: () => void; lead?: number } = {}): () => void {
  const bpm = opts.bpm ?? score.tempo;
  const spb = 60 / bpm;
  const transport = new Transport();
  const timers: Array<ReturnType<typeof setTimeout>> = [];
  const events = scoreEvents(score, spb, {
    onStep: (index, when) => {
      listener.suppress(when + 0.08 + QUIET);
      if (opts.onStep) {
        const delay = Math.max(0, (when - guitar.now()) * 1000);
        timers.push(setTimeout(() => opts.onStep?.(index), delay));
      }
    },
  });
  const give = example((finished) => {
    // Let the last chord ring a moment before saying it is done.
    transport.start(events, score.totalBeats + 0.5, {
      bpm,
      fromBeat: 0,
      lead: opts.lead ?? 0.15,
      onDone: () => {
        finished();
        opts.onDone?.();
      },
    });
  });
  return () => {
    give();
    transport.stop();
    timers.forEach((t) => clearTimeout(t));
    guitar.stopAll();
  };
}

/**
 * Play a song's chords with its tune over them, on one clock. The tune may
 * start before the chords, on its pickup. `onStep` follows the chords, which
 * is what the chart shows.
 */
export function playSong(chords: Score, melody: Score | null, opts: { bpm?: number; onStep?: (index: number) => void; onDone?: () => void; lead?: number } = {}): () => void {
  if (!melody) return playScore(chords, opts);
  const bpm = opts.bpm ?? chords.tempo;
  const spb = 60 / bpm;
  const offset = melody.pickup;
  const transport = new Transport();
  const timers: Array<ReturnType<typeof setTimeout>> = [];
  const events: TimedEvent[] = [
    // The chords a little under the tune, so the tune can be heard.
    ...scoreEvents(chords, spb, {
      velocity: 0.62,
      onStep: (index, when) => {
        listener.suppress(when + 0.08 + QUIET);
        if (opts.onStep) timers.push(setTimeout(() => opts.onStep?.(index), Math.max(0, (when - guitar.now()) * 1000)));
      },
    }).map((e) => ({ ...e, beat: e.beat + offset })),
    ...melody.steps.map((st) => ({
      beat: st.start,
      run: (when: number) => {
        for (const n of st.notes) guitar.pluck(n.midi, when, { velocity: 0.9, string: null, seconds: Math.max(0.25, n.dur * spb * 1.1) });
        listener.suppress(when + QUIET);
      },
    })),
  ];
  const give = example((finished) => {
    transport.start(events, Math.max(chords.totalBeats + offset, melody.totalBeats) + 0.5, {
      bpm,
      fromBeat: 0,
      lead: opts.lead ?? 0.15,
      onDone: () => {
        finished();
        opts.onDone?.();
      },
    });
  });
  return () => {
    give();
    transport.stop();
    timers.forEach((t) => clearTimeout(t));
    guitar.stopAll();
  };
}


/**
 * Play a score with the band behind it, for the learner to play along with.
 * The band counts in, follows the chords, and lands an ending. With `guide`
 * the app's own guitar strums along too. The microphone steps aside for all
 * of it, so the sound is at full strength, and nothing is listened to.
 *
 * `onPulse` is told each counted beat, with whether it is the first of its
 * bar and whether it is still the count in. `onStep` follows the music.
 */
export function playAlong(
  score: Score,
  opts: {
    bpm?: number;
    feel?: SongFeel;
    parts?: SongPart[];
    guide?: boolean;
    onStep?: (index: number) => void;
    onPulse?: (n: number, accent: boolean, countIn: boolean) => void;
    onDone?: () => void;
  } = {},
): () => void {
  const bpm = opts.bpm ?? score.tempo;
  const spb = 60 / bpm;
  const transport = new Transport();
  const timers: Array<ReturnType<typeof setTimeout>> = [];
  const later = (when: number, fn: () => void) => timers.push(setTimeout(fn, Math.max(0, (when - guitar.now()) * 1000)));
  const pulse = pulseBeats(score.time);
  const perBar = pulsesPerMeasure(score.time);
  // One bar is counted before the music. A score that starts with a few notes ahead of its first full bar is counted up to them.
  const countBeats = measureBeats(score.time) + (score.pickup > 0 ? measureBeats(score.time) - score.pickup : 0);
  const events: TimedEvent[] = [];
  for (let i = 0; i * pulse < countBeats - 1e-6; i++) {
    const n = (i % perBar) + 1;
    events.push({
      beat: -countBeats + i * pulse,
      run: (when) => {
        guitar.click(when, n === 1);
        later(when, () => opts.onPulse?.(n, n === 1, true));
      },
    });
  }
  const starts = measureStartFor(score);
  for (let b = 0; b < score.totalBeats - 1e-6; b += pulse) {
    const inBar = Math.round((b - starts(b)) / pulse);
    events.push({ beat: b, run: (when) => later(when, () => opts.onPulse?.(inBar + 1, inBar === 0, false)) });
  }
  events.push(
    ...scoreEvents(score, spb, {
      velocity: opts.guide === false ? 0 : 0.7,
      onStep: (index, when) => later(when, () => opts.onStep?.(index)),
    }),
  );
  const give = example((finished) => {
    transport.start(events, score.totalBeats + 0.5, {
      bpm,
      fromBeat: -countBeats,
      lead: 0.2,
      onDone: () => {
        finished();
        opts.onDone?.();
      },
    });
  });
  return () => {
    give();
    transport.stop();
    timers.forEach((t) => clearTimeout(t));
    guitar.stopAll();
  };
}
