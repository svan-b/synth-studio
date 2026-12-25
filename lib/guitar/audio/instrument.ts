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
import { callsFor, type Score, type Step } from '../music/score';
import { shapeNoteOn } from '../music/chords';
import type { StringNo } from '../music/theory';
import { listener } from '../input/listen';
import { arrange, band, bandBus, bandEvents, feelsFor, swung, tuneEvents } from './band';
import { guitar } from './engine';
import { measureBeats, pulseBeats, pulsesPerMeasure } from '../music/theory';
import { Transport, measureStartFor, playChuck, playStep, scoreEvents, type TimedEvent } from './transport';

/** How long after the app plays something the microphone keeps ignoring new sounds. The note rings on, but a ringing note starts nothing new. */
const QUIET = 0.3;

/** Seconds the strum that ends a chord taken apart is left to ring. It is the learner's turn after it, and on an iPad they are not heard until it is over. */
const WALK_RING = 2;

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

/** Seconds of a chime worth hearing. Its last ring may be talked over. */
const CHIME = 0.75;
let chimed = -Infinity;

/** The same, for something longer than an example that ends in its own time, such as a record: `play` is given what to call when it has finished. */
export function hold(play: (finished: () => void) => void): () => void {
  return example(play);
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
    let ends = -Infinity;
    const play = (): number => {
      const t = guitar.now() + 0.05;
      const strumAt = notes.length * gap + 0.25;
      notes.forEach((n, i) => guitar.pluck(n.midi, t + i * gap, { velocity: 0.8, string: n.string, seconds: gap * 2.2 }));
      ends = guitar.strum(notes, t + strumAt, { dir: 'down', velocity: 0.8, seconds: WALK_RING });
      // The learner answers with a strum of their own, often before this one has died away.
      listener.suppress(t + strumAt + 0.08 + QUIET);
      onStart?.(gap, strumAt);
      return ends;
    };
    let give: (() => void) | null = null;
    if (well) give = example(play);
    else play();
    return () => {
      give?.();
      give = null;
      // Long after it has ended there is nothing to stop, and something else may be sounding.
      if (guitar.now() >= ends) return;
      ends = -Infinity;
      guitar.stopAll();
      listener.unsuppress(guitar.now() + QUIET);
    };
  },

  chime(): void {
    guitar.chime();
    chimed = guitar.now();
    listener.suppress(chimed + 0.9);
  },

  /** Seconds until the last chime has been heard out, for whatever would cut it short. */
  chimeLeft(): number {
    return Math.max(0, Math.min(CHIME, chimed + CHIME - guitar.now()));
  },

  stop(): void {
    guitar.stopAll();
  },
};

/** What an example tells of as it plays. */
interface Example {
  bpm?: number;
  /** As each step sounds. */
  onStep?: (index: number) => void;
  /** The place in the bar, in eighth notes: on each strum, each stopped one, and each count between them. */
  onSlot?: (slot: number) => void;
  onDone?: () => void;
  lead?: number;
}

/** The places in its bars a strummed score has something at, or a count. */
function slotEvents(score: Score, tell: (slot: number, when: number) => void): TimedEvent[] {
  const starts = measureStartFor(score);
  const beats = new Set<number>([...score.steps.map((s) => s.start), ...(score.chucks ?? []).map((c) => c.start)]);
  for (let b = 0; b < score.totalBeats - 1e-6; b += pulseBeats(score.time)) beats.add(b);
  return Array.from(beats).map((beat) => ({ beat, run: (when: number) => tell(Math.round((beat - starts(beat)) * 2), when) }));
}

/**
 * Play a score through once, for the learner to hear. Calls `onStep` as each
 * step sounds and `onDone` at the end. Returns a function that stops it.
 */
export function playScore(score: Score, opts: Example = {}): () => void {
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
  if (opts.onSlot) events.push(...slotEvents(score, (slot, when) => timers.push(setTimeout(() => opts.onSlot?.(slot), Math.max(0, (when - guitar.now()) * 1000)))));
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
export function playSong(chords: Score, melody: Score | null, opts: Example = {}): () => void {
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
  if (opts.onSlot)
    events.push(...slotEvents(chords, (slot, when) => timers.push(setTimeout(() => opts.onSlot?.(slot), Math.max(0, (when - guitar.now()) * 1000)))).map((e) => ({ ...e, beat: e.beat + offset })));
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
 * The band by itself, for playing over. It comes in at the audio time it is
 * given, with the sticks counting a bar first where that is asked for, and
 * plays the score through to an ending. Whoever is playing over it is told of
 * each chord as it comes, and of each beat.
 */
export function playUnder(
  score: Score,
  opts: {
    bpm: number;
    feel?: SongFeel;
    parts?: SongPart[];
    /** The audio time of the first beat, where the microphone is not open. Left out, it is as soon as can be. */
    at?: number;
    countIn?: boolean;
    onChord?: (symbol: string, index: number) => void;
    onPulse?: (n: number, accent: boolean, countIn: boolean, bar: number) => void;
    onDone?: () => void;
  },
): () => void {
  const spb = 60 / opts.bpm;
  const transport = new Transport();
  const timers: Array<ReturnType<typeof setTimeout>> = [];
  const later = (when: number, fn: () => void) => timers.push(setTimeout(fn, Math.max(0, (when - guitar.now()) * 1000)));
  const pulse = pulseBeats(score.time);
  const perBar = pulsesPerMeasure(score.time);
  const bar = measureBeats(score.time);
  const count = opts.countIn ? bar : 0;
  const arr = arrange(score, { feel: opts.feel ?? feelsFor(score.time)[0], parts: opts.parts, countIn: false, ending: true });
  const events: TimedEvent[] = bandEvents(arr, spb);
  for (let i = 0; i * pulse < count - 1e-6; i++) {
    events.push({
      beat: -count + i * pulse,
      run: (when) => {
        band.play('stick', when, i === 0 ? 0.9 : 0.7);
        later(when, () => opts.onPulse?.(i + 1, i === 0, true, -1));
      },
    });
  }
  for (let b = 0; b < score.totalBeats - 1e-6; b += pulse) {
    const n = Math.round(b / pulse);
    events.push({ beat: b, run: (when) => later(when, () => opts.onPulse?.((n % perBar) + 1, n % perBar === 0, false, Math.floor(n / perBar))) });
  }
  score.chords.forEach((c, i) => events.push({ beat: c.start, run: (when) => later(when, () => opts.onChord?.(c.symbol, i)) }));
  const ring = arr.final ? arr.final.beat + Math.max(4, 2.5 / spb) : 0;
  const end = Math.max(score.totalBeats, arr.endBeat, ring) + 0.75;
  const go = (finished: () => void) => {
    transport.start(events, end, {
      bpm: opts.bpm,
      fromBeat: -count,
      lead: opts.at !== undefined ? Math.max(0.02, opts.at - guitar.now()) : 0.12,
      onDone: () => {
        finished();
        opts.onDone?.();
      },
    });
  };
  // Coming in on a beat that is already under way cannot wait for the microphone to be put down, so that is only for where none is open.
  let give: () => void = () => undefined;
  if (opts.at !== undefined) go(() => undefined);
  else give = example(go);
  return () => {
    give();
    transport.stop();
    timers.forEach((t) => clearTimeout(t));
    band.stop();
  };
}

/**
 * Play a song with the band: a drummer and a bass player, and a guitar to
 * follow that can be turned off. The sticks count in, the band plays the
 * song through and lands together on the last chord. Nothing listens and
 * nothing is judged: the microphone is let go while the band plays.
 *
 * For a tune, `backing` is the chords under it. The band plays those, and
 * the guitar to follow plays the tune.
 *
 * For strummed chords, `tune` is the song's tune, which one of the band sings
 * over them. Left out, it is the learner's to sing.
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
    backing?: Score | null;
    tune?: Score | null;
    onStep?: (index: number) => void;
    onPulse?: (n: number, accent: boolean, countIn: boolean) => void;
    onDone?: () => void;
    /** Name a chord aloud at a time, a beat or two before it comes. */
    call?: (symbol: string, when: number) => void;
  } = {},
): () => void {
  const bpm = opts.bpm ?? score.tempo;
  const spb = 60 / bpm;
  const transport = new Transport();
  const timers: Array<ReturnType<typeof setTimeout>> = [];
  const later = (when: number, fn: () => void) => timers.push(setTimeout(fn, Math.max(0, (when - guitar.now()) * 1000)));
  const pulse = pulseBeats(score.time);
  const perBar = pulsesPerMeasure(score.time);
  const guide = opts.guide !== false;
  // The band reads the chords: the song's own, or the ones that go under a tune. Those start at the tune's first full bar.
  const under = opts.backing ?? score;
  const shift = opts.backing ? score.pickup : 0;
  const arr = arrange(under, { feel: opts.feel ?? feelsFor(score.time)[0], parts: opts.parts, countIn: false, ending: true });
  // Off beat eighths lean back with the band when it swings, counted from the bar lines.
  const lean = (beat: number) => (arr.swing > 0 ? swung(beat - score.pickup, arr.swing) + score.pickup : beat);

  // One bar is counted before the music. A score that starts with a few notes ahead of its first full bar is counted up to them.
  const countBeats = measureBeats(score.time) + (score.pickup > 0 ? measureBeats(score.time) - score.pickup : 0);
  const events: TimedEvent[] = [];
  for (let i = 0; i * pulse < countBeats - 1e-6; i++) {
    const n = (i % perBar) + 1;
    events.push({
      beat: -countBeats + i * pulse,
      run: (when) => {
        band.play('stick', when, n === 1 ? 0.9 : 0.7);
        later(when, () => opts.onPulse?.(n, n === 1, true));
      },
    });
  }
  const starts = measureStartFor(score);
  // The beats fall on the bar lines' grid, as the sticks did. A pickup that is not a whole number of beats puts them between the score's own beats.
  const off = ((score.pickup % pulse) + pulse) % pulse;
  const firstPulse = off < 1e-6 || pulse - off < 1e-6 ? 0 : off;
  for (let b = firstPulse; b < score.totalBeats - 1e-6; b += pulse) {
    const inBar = Math.round((b - starts(b)) / pulse);
    events.push({ beat: b, run: (when) => later(when, () => opts.onPulse?.(inBar + 1, inBar === 0, false)) });
  }
  for (const e of bandEvents(arr, spb)) events.push({ beat: e.beat + shift, run: e.run });
  if (opts.tune && !opts.backing) events.push(...tuneEvents(opts.tune, spb, lean).filter((e) => e.beat > -countBeats));
  for (const step of score.steps) {
    events.push({
      beat: lean(step.start),
      run: (when) => {
        if (guide) playStep(step, when, spb, opts.backing ? 0.62 : 0.66);
        bandBus.emit({ voice: 'guitar', when, velocity: 0.7 });
        later(when, () => opts.onStep?.(step.index));
      },
    });
  }
  if (opts.call) for (const c of callsFor(score, spb)) events.push({ beat: c.beat, run: (when) => opts.call?.(c.symbol, when) });
  if (guide) for (const c of score.chucks ?? []) events.push({ beat: lean(c.start), run: (when) => void playChuck(c, when, 0.66) });
  // The guitar lands on the last chord with the band.
  const last = score.steps.filter((st) => st.strum).pop()?.strum;
  if (guide && arr.final && last && last.chord === arr.final.chord) {
    const notes = last.strings.map((string) => ({ string, midi: (shapeNoteOn(last.shape, string) as number) + score.capo }));
    events.push({ beat: arr.final.beat + shift, run: (when) => guitar.strum(notes, when, { dir: 'down', velocity: 0.72, spread: 0.022 }) });
  }
  // The run is held open until the landing has rung, the held bass note and a couple of seconds at the least, so it is not cut off as the question comes up.
  const ring = arr.final ? arr.final.beat + shift + Math.max(4, 2.5 / spb) : 0;
  const end = Math.max(score.totalBeats, arr.endBeat + shift, ring) + 0.75;
  const give = example((finished) => {
    transport.start(events, end, {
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
    band.stop();
    guitar.stopAll();
  };
}
