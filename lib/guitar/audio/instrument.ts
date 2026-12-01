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

import type { Score, Step } from '../music/score';
import type { StringNo } from '../music/theory';
import { listener } from '../input/listen';
import { guitar } from './engine';
import { Transport, playStep, scoreEvents, type TimedEvent } from './transport';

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

  /**
   * One string of a chord, for a learner who taps it on the picture to hear what it should
   * sound like. With `well`, the microphone steps aside so it sounds its best. Without, it plays
   * at once, as it must while the app is waiting on the learner's own playing.
   */
  string(midi: number, string: StringNo, well: boolean, seconds = 2): () => void {
    void guitar.unlock();
    if (!well) {
      instrument.pluck(midi, guitar.now() + 0.02, { velocity: 0.85, string, seconds });
      return () => undefined;
    }
    return instrument.reference(midi, string, seconds);
  },

  /**
   * A chord taken apart and put together: each string in turn, slowly, in the order a down strum
   * meets them, and then the strum itself. `onStart` is called as the sound begins, with the
   * seconds between strings and the seconds until the strum, so a picture can keep step.
   * Returns a function that stops it.
   */
  walk(notes: Array<{ string: StringNo; midi: number }>, well: boolean, onStart?: (gap: number, strumAt: number) => void): () => void {
    void guitar.unlock();
    const gap = 0.42;
    let stopped = false;
    const play = (): number => {
      const t = guitar.now() + 0.05;
      const strumAt = notes.length * gap + 0.25;
      notes.forEach((n, i) => guitar.pluck(n.midi, t + i * gap, { velocity: 0.8, string: n.string, seconds: gap * 2.2 }));
      const ends = guitar.strum(notes, t + strumAt, { dir: 'down', velocity: 0.8 });
      listener.suppress(ends);
      if (!stopped) onStart?.(gap, strumAt);
      return ends;
    };
    if (!well) {
      play();
      return () => {
        stopped = true;
        guitar.stopAll();
      };
    }
    const give = example(play);
    return () => {
      stopped = true;
      give();
      guitar.stopAll();
    };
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

