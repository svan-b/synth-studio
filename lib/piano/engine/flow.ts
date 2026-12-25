/**
 * The score follower. It listens to notes from any input and compares them
 * with what the score expects.
 *
 * Two modes:
 *   wait   The music waits for the right notes. No time pressure, which is
 *          how new material should be learned. A hint appears only after a
 *          pause or two wrong tries, so the learner recalls before being shown.
 *   tempo  The music moves with a metronome and each note is judged for
 *          pitch and timing.
 */

import { piano } from '../audio/engine';
import { Partner, Touch, easyBeat, partnersNotes, partnersStrength, ringing } from '../audio/partner';
import { Follower, playersEvents } from '../audio/players';
import { Transport, clickEvents, scoreEvents, type TimedEvent } from '../audio/transport';
import { noteBus, recentNotes, type NoteInput, type NoteSource } from '../input/bus';
import { input } from '../input/hub';
import { EAR } from '../input/listen';
import { midi } from '../input/midi';
import type { NoteEvent, Score, Step } from '../music/score';
import { stepsFor } from '../music/score';
import { measureBeats, type Hand } from '../music/theory';
import { Emitter, clamp } from '../util/emitter';

export type FlowMode = 'wait' | 'tempo';
export type FlowPhase = 'ready' | 'countin' | 'playing' | 'done' | 'stopped';
export type NoteState = 'ok' | 'warn' | 'bad';

export interface FlowOptions {
  mode: FlowMode;
  /** Hands the learner plays. */
  hands: Hand[];
  /** Quarter notes per minute, used in tempo mode. */
  bpm?: number;
  /** Wait mode: milliseconds before the next key is shown. 0 shows it at once, Infinity never. */
  hintDelayMs?: number;
  /** Wait mode: wrong tries on one step before the key is shown. */
  hintAfterWrong?: number;
  /** The notes the learner plays, by id, where that is not every note of their hands. */
  only?: Set<string> | null;
  /** The app plays what the learner is not playing, on the sound of the piano. With a beat it keeps it, and without one it follows them. */
  accompany?: boolean;
  /** The hand with the tune, which is brought out above the rest when the app plays it. */
  tune?: Hand | null;
  /** The piece is played with the right pedal, and so the app lets its harmonies ring. */
  pedal?: boolean;
  /** How firmly each note goes in this piece, 0 to 1. The app plays its part by it, softer and louder with the learner. */
  strength?: ((note: NoteEvent) => number) | null;
  /**
   * The strings and bass play with the learner, where the music has a part for
   * them. With a beat they keep it. Without one they follow, and change chord
   * as the learner gets there.
   */
  players?: boolean;
  /** Tempo mode: audible metronome. */
  metronome?: boolean;
  /** Extra seconds of input delay to subtract, per source, from calibration. */
  latency?: Partial<Record<NoteSource, number>>;
  /** Judge timing only and accept any key. Used for rhythm work. */
  anyPitch?: boolean;
  /** Accept each note in any octave, so that a chord can be played in any position on the keyboard. */
  anyOctave?: boolean;
  /**
   * Wait mode: seconds to look back when the run begins. A learner who starts
   * a moment early, while the app is still getting ready, is not made to play
   * it all again.
   */
  catchUp?: number;
  /**
   * Wait mode: end the run early once the learner is plainly stuck. That is
   * when this many steps in a row have needed the key shown, or this many
   * wrong keys have come within a stretch of eight steps. For a first play
   * through, which only has to show how much is already known. Slips spread
   * through a long piece do not end it, and nor does a pause to think.
   */
  stopAfter?: { hints: number; wrong: number } | null;
  /**
   * Wait mode: if the learner begins one or more octaves away from where the
   * music is written, follow them there. For a first play through, where a
   * hand on the wrong C still shows that the piece is known.
   */
  followOctave?: boolean;
  /**
   * Wait mode: count a key that had to be shown on the very first step. By
   * default it is taken as a guide to where to begin. Where the first step is
   * itself the question, as in the chords exercise, it counts.
   */
  countFirstHint?: boolean;
}

export type FlowEvent =
  | { type: 'phase'; phase: FlowPhase }
  | { type: 'step'; index: number }
  | { type: 'note'; id: string; state: NoteState; midi: number }
  | { type: 'wrong'; midi: number; octave?: 'high' | 'low' }
  | { type: 'false-start' }
  | { type: 'hint'; index: number; notes: NoteEvent[]; shift: number }
  /** A note of the app's own begins or ends, where it plays along without a beat. */
  | { type: 'heard'; id: string; on: boolean }
  | { type: 'pulse'; beat: number; accent: boolean; countIn: boolean; number: number }
  | { type: 'done'; result: FlowResult };

export interface MeasureStat {
  /** Measure index in the full piece. */
  measure: number;
  notes: number;
  errors: number;
  hesitations: number;
  /** Steps in this measure where the key had to be shown. */
  hints?: number;
  /** Notes of this measure that were played. Fewer than `notes` when the run ended early or notes were missed. */
  played?: number;
}

/** What became of one note the music asked for. */
export interface NoteOutcome {
  id: string;
  hand: Hand;
  /** 2 for the lower line of a hand that has two. */
  voice?: 2;
  /** Measure index in the full piece. */
  measure: number;
  /** Beats from the start of the passage. */
  start: number;
  /** Written length in beats. */
  dur: number;
  midi: number;
  /**
   * ok: right, and on the beat where there is one.
   * off: the right note, but off the beat, or found only after a slip or a hint.
   * missed: never played.
   */
  state: 'ok' | 'off' | 'missed';
  /** Tempo mode: milliseconds from the beat. Positive is late. */
  errMs?: number;
  /** Tempo mode: share of the written length the key stayed down, when the input can tell. */
  held?: number;
  /** How hard the key was struck, 0 to 1, when a connected piano reports it. */
  vel?: number;
}

/** A key that was pressed where the music asked for something else. */
export interface WrongPress {
  /** Measure index in the full piece. */
  measure: number;
  midi: number;
  /** The keys the music wanted at that moment. */
  expected: number[];
  /** The hand it most likely belongs to: the one whose wanted key was nearest. */
  hand?: Hand;
}

/**
 * Everything the learner played in a run, so that it can be played back.
 * Times are in seconds from the start of the take.
 */
export interface Take {
  /** Quarter notes per minute of the run, or 0 when the music waited. */
  bpm: number;
  /** Seconds from the start of the take to the first beat of the music. */
  lead: number;
  /** Every key pressed: the key, when, how long it was held, and how hard, 0 to 1. */
  notes: Array<[number, number, number, number]>;
  /** The right pedal: when, and 1 for down or 0 for up. */
  pedal: Array<[number, number]>;
  seconds: number;
  /** The notes the app played with them, kept the same way, where it took a part of the music. */
  with?: Array<[number, number, number, number]>;
}

/** The most of the app's own notes kept with a take. A take is saved on the iPad, and is there for one piece and not a concert. */
const MOST_WITH = 3000;

export interface FlowResult {
  mode: FlowMode;
  hands: Hand[];
  bpm: number;
  totalNotes: number;
  /** Notes played right the first time (wait) or matched in time (tempo). */
  correctNotes: number;
  /** Keys pressed that the score did not ask for. */
  wrongNotes: number;
  missedNotes: number;
  /** Wait mode: steps on which the key had to be shown, after a wait or after wrong tries. */
  hintedSteps: number;
  /** Wait mode: those of them where no wrong key was pressed. The learner stopped to think, and the key was shown. */
  pausedSteps: number;
  totalSteps: number;
  /** 0 to 1. With a beat, the share of notes played. Without one, the share of steps played with no wrong key. */
  accuracy: number;
  /** Tempo mode: share of matched notes that landed close to the beat. */
  onTime: number;
  /** Tempo mode: average distance from the beat in milliseconds. */
  meanAbsMs: number;
  /** Tempo mode: positive means late on average. */
  biasMs: number;
  /** Wait mode: share of steps played without a long pause. */
  fluency: number;
  perMeasure: MeasureStat[];
  seconds: number;
  /** A pass with no hints and almost no errors. */
  clean: boolean;
  /** Average strike strength of the right notes, 0 to 1, or null when the input cannot tell. */
  velocity: number | null;
  /** The notes came through the microphone, which mishears the odd one. */
  byEar: boolean;
  /** Every note the music asked for, and what became of it. */
  detail: NoteOutcome[];
  /** Keys pressed that the music did not ask for. */
  wrong: WrongPress[];
  /** Tempo mode: share of the long notes, weighed by their length, that were held for most of it. Null when it cannot be told. */
  held: number | null;
  /** Wait mode: how fast it was played, as a share of the written tempo, or null for a very short passage. */
  pace: number | null;
  /** The run was ended early, see `stopAfter`. */
  cutShort: boolean;
  /** Wait mode: semitones above the written place at which the run was played, see `followOctave`. 0 when played as written. */
  octaveShift: number;
  /** Tempo mode: keys played during the count in, before the music began. */
  earlyKeys: number;
  /** What was played, for hearing it back. Null when it came through the microphone. */
  take: Take | null;
}

/** Typical delay between an action and the app hearing about it. */
const DEFAULT_LATENCY: Record<NoteSource, number> = { touch: 0.045, midi: 0.008, mic: 0.07, keys: 0.02 };

/** Notes a microphone reports this close together, in seconds, were struck together. */
const TOGETHER = 0.08;

/** The session now running, for development tools and tests. */
export const activeFlow: { current: FlowSession | null } = { current: null };

/** A timed run that is waiting for the learner to say go. Calling it starts the run. */
export const waitingGate: { current: (() => void) | null } = { current: null };

export class FlowSession {
  readonly events = new Emitter<FlowEvent>();
  readonly steps: Step[];
  readonly options: Required<Omit<FlowOptions, 'latency'>> & { latency: Record<NoteSource, number> };
  phase: FlowPhase = 'ready';

  private unsub: (() => void) | null = null;
  private transport = new Transport();
  private timers: Array<ReturnType<typeof setTimeout>> = [];
  private startedAt = 0;

  private byEar = false;
  private cutShort = false;
  /**
   * The delay of the app's own sound, read once when the run starts. A browser
   * can change the figure it reports while sound is playing, and a run judged
   * against two different figures would seem to rush or drag part way through.
   */
  private soundDelay = 0;
  private offPedal: (() => void) | null = null;

  // what was played, for hearing it back
  private takeStart = 0;
  private takeNotes: Array<[number, number, number, number]> = [];
  private takePedal: Array<[number, number]> = [];
  /** The app's own notes: the key, when it was struck by the clock, how long it lasted, and how firmly. */
  private takeWith: Array<[number, number, number, number]> = [];
  private withDown = new Map<string, number>();
  /** Keys that are down now, with their place in the take and when they went down. */
  private down = new Map<number, { at: number; index: number; noteId: string | null }>();
  private heldShare = new Map<string, number>();
  private struck = new Map<string, number>();
  private outcome = new Map<string, 'ok' | 'off'>();
  private wrongPresses: WrongPress[] = [];
  private measureHints = new Map<number, number>();

  // wait mode
  private stepIndex = 0;
  private pending = new Set<string>();
  private stepWrong = 0;
  private stepHinted = false;
  /** The key was shown on this step, but as a guide to where to begin, not as a rescue. */
  private stepGuided = false;
  private hintTimer: ReturnType<typeof setTimeout> | null = null;
  private stallTimer: ReturnType<typeof setTimeout> | null = null;
  private stepTimes: number[] = [];
  private lastStepAt = 0;
  /** Steps played with no wrong key, and the notes in them. */
  private rightSteps = 0;
  private rightNotes = 0;
  private paused = 0;
  /** How many steps in a row have needed the key shown, and the last of them. */
  private shownInARow = 0;
  private lastShownStep = -2;
  /** The step each wrong key was pressed on. */
  private wrongAt: number[] = [];
  /** By ear: the notes of this step that were heard before and have now been struck again. */
  private again: Array<{ id: string; time: number }> = [];
  /** Semitones the learner is playing above the written place, once that is known. */
  private shift = 0;
  private shiftSettled = false;
  private early = 0;
  /** The players, following the learner. Null when they are not playing. */
  private follower: Follower | null = null;
  /** The app at the piano, playing what the learner does not. Null when it is not playing along. */
  private partner: Partner | null = null;
  /** How firmly the learner is playing, for the app to play as they do. */
  private readonly touch = new Touch();
  /** The learner has played their last note, and the music plays out. */
  private ending = false;

  // tempo mode
  private matched = new Map<string, number>();
  private missed = new Set<string>();
  private ticker: ReturnType<typeof setInterval> | null = null;
  private lastOn = new Map<number, number>();

  // totals
  private wrong = 0;
  private hinted = 0;
  private measureErrors = new Map<number, number>();
  private velocitySum = 0;
  private velocityCount = 0;
  private readonly notes: NoteEvent[];
  private readonly pitches: Set<number>;

  constructor(
    readonly score: Score,
    opts: FlowOptions,
  ) {
    const hands = opts.hands.filter((h) => score.hands.includes(h));
    this.options = {
      mode: opts.mode,
      hands: hands.length > 0 ? hands : score.hands,
      bpm: opts.bpm ?? score.tempo,
      hintDelayMs: opts.hintDelayMs ?? 3500,
      hintAfterWrong: opts.hintAfterWrong ?? 2,
      only: opts.only ?? null,
      accompany: opts.accompany ?? false,
      tune: opts.tune ?? null,
      pedal: opts.pedal ?? false,
      strength: opts.strength ?? null,
      players: opts.players ?? false,
      metronome: opts.metronome ?? true,
      anyPitch: opts.anyPitch ?? false,
      anyOctave: opts.anyOctave ?? false,
      catchUp: opts.catchUp ?? 0,
      stopAfter: opts.stopAfter ?? null,
      followOctave: opts.followOctave ?? false,
      countFirstHint: opts.countFirstHint ?? false,
      latency: { ...DEFAULT_LATENCY, ...(opts.latency ?? {}) },
    };
    this.steps = stepsFor(score, this.options.hands, input.mode === 'listen' ? withinEar(score, this.options.only) : this.options.only);
    this.notes = this.steps.flatMap((s) => s.notes);
    this.pitches = new Set(this.notes.map((n) => n.midi));
  }

  get mode(): FlowMode {
    return this.options.mode;
  }

  /** Does a key that was pressed count as this note of the music? */
  private fits(note: NoteEvent, key: number): boolean {
    if (this.options.anyPitch || note.midi === key - this.shift) return true;
    return this.options.anyOctave && (note.midi - key) % 12 === 0;
  }

  start(): void {
    if (this.phase !== 'ready') return;
    this.unsub = noteBus.subscribe((ev) => this.onInput(ev));
    this.offPedal = midi.pedals.subscribe((ev) => {
      if (ev.pedal !== 'sustain' || this.phase !== 'playing') return;
      const last = this.takePedal[this.takePedal.length - 1];
      const state = ev.down ? 1 : 0;
      if (last && last[1] === state) return;
      this.takePedal.push([round3(ev.time - this.takeStart), state]);
    });
    this.startedAt = piano.now();
    this.soundDelay = piano.outputLatency();
    activeFlow.current = this;
    input.playing(this.pitches);
    if (this.steps.length === 0) {
      this.finish();
      return;
    }
    if (this.options.mode === 'wait') this.startWait();
    else this.startTempo();
  }

  /** Abandon the run without a result. */
  stop(): void {
    if (this.phase === 'done' || this.phase === 'stopped') return;
    this.partner?.stop();
    this.cleanup();
    this.setPhase('stopped');
  }

  /** Audio time at which a note is due, in tempo mode. */
  targetTime(note: NoteEvent): number {
    return this.transport.timeOfBeat(note.start);
  }

  /** Seconds of delay assumed for an input source, with the delay of the app's own sound as this run reads it. */
  latencyFor(source: NoteSource): number {
    return this.options.latency[source];
  }

  /** The delay of the app's own sound that this run is judged against. */
  get outputDelay(): number {
    return this.soundDelay;
  }

  private cleanup(): void {
    if (activeFlow.current === this) activeFlow.current = null;
    this.unsub?.();
    this.unsub = null;
    this.offPedal?.();
    this.offPedal = null;
    this.transport.stop();
    if (this.hintTimer) clearTimeout(this.hintTimer);
    this.hintTimer = null;
    if (this.stallTimer) clearTimeout(this.stallTimer);
    this.stallTimer = null;
    if (this.ticker) clearInterval(this.ticker);
    this.ticker = null;
    this.timers.forEach((t) => clearTimeout(t));
    this.timers = [];
    input.expect(null);
    input.playing(null);
  }

  private setPhase(phase: FlowPhase): void {
    this.phase = phase;
    if (phase === 'playing') {
      // The take begins here. In tempo mode that is a moment before the first beat, on the
      // clock the music is sent by, which runs ahead of what is heard by the sound's delay.
      this.takeStart = piano.now() - (this.options.mode === 'tempo' ? this.soundDelay : 0);
      // A pedal put down during the count in is already down when the take begins.
      if (midi.isPedalDown('sustain')) this.takePedal.push([0, 1]);
    }
    this.events.emit({ type: 'phase', phase });
  }

  private onInput(ev: NoteInput): void {
    if (this.phase === 'countin' && ev.type === 'on') this.earlyKey(ev);
    if (this.phase !== 'playing') return;
    this.partner?.key(ev.midi, ev.type === 'on');
    if (ev.type === 'off') {
      this.keyUp(ev);
      return;
    }
    if (this.ending) return;
    if (ev.source === 'mic') this.byEar = true;
    // The top and bottom keys are buttons for the app, unless the music uses them.
    if (input.isButton(ev) && !this.options.anyPitch) return;
    if (this.options.mode === 'wait') this.waitInput(ev);
    else this.tempoInput(ev);
  }

  /** When a key press is taken to have happened, on the clock the take is kept in. */
  private heardAt(ev: NoteInput): number {
    // With a beat, the delay of the input is taken off, as it is for judging.
    return this.options.mode === 'tempo' ? ev.time - this.soundDelay - this.options.latency[ev.source] : ev.time;
  }

  private keyDown(ev: NoteInput, noteId: string | null): void {
    // A key struck again before it was let go ends its first sounding here.
    this.keyUp({ ...ev, type: 'off' });
    const at = this.heardAt(ev);
    // Without a beat the take begins with its first key, however long the learner took to start.
    if (this.options.mode === 'wait' && this.takeNotes.length === 0 && this.takeWith.length === 0) this.takeStart = at;
    this.takeNotes.push([ev.midi, round3(Math.max(0, at - this.takeStart)), 0, Math.round(ev.velocity * 100) / 100]);
    this.down.set(ev.midi, { at: ev.time, index: this.takeNotes.length - 1, noteId });
  }

  /** Keep a note the app plays, beside the learner's own. */
  private keepWith(id: string, midiNote: number, when: number, seconds: number, velocity: number): void {
    if (this.options.mode === 'wait' && this.takeNotes.length === 0 && this.takeWith.length === 0) this.takeStart = when;
    if (this.takeWith.length >= MOST_WITH) return;
    this.takeWith.push([midiNote, when, seconds, velocity]);
    if (seconds === 0) this.withDown.set(id, this.takeWith.length - 1);
  }

  private keyUp(ev: NoteInput, atEnd = false): void {
    const key = this.down.get(ev.midi);
    if (!key) return;
    this.down.delete(ev.midi);
    let seconds = Math.max(0.03, ev.time - key.at);
    if (atEnd && this.options.mode === 'wait') {
      // The run ends as its last key goes down. Give that note its written length.
      const note = key.noteId ? this.notes.find((n) => n.id === key.noteId) : undefined;
      seconds = Math.max(seconds, note ? (note.dur * 60) / this.score.tempo : 0.4);
    }
    this.takeNotes[key.index][2] = round3(seconds);
    if (key.noteId === null || this.options.mode !== 'tempo' || ev.source === 'mic') return;
    // With the right pedal down the sound carries on after the key comes up, so nothing can be said.
    if (!atEnd && midi.isPedalDown('sustain')) return;
    const note = this.notes.find((n) => n.id === key.noteId);
    if (note) this.heldShare.set(note.id, clamp(seconds / Math.max(0.05, note.dur * this.beatSeconds), 0, 1.5));
  }

  private noteVelocity(ev: NoteInput): void {
    // A microphone hears loudness only roughly, so it is left out.
    if (ev.source === 'mic') return;
    this.velocitySum += ev.velocity;
    this.velocityCount++;
  }

  /** How firmly the run was played. A keyboard that sends every key alike says nothing about it. */
  private meanVelocity(): number | null {
    return this.velocityCount > 0 && !midi.touchless ? this.velocitySum / this.velocityCount : null;
  }

  /** Keep how hard a key was struck with the notes it played. Only a piano's own report is trusted for it. */
  private strike(ev: NoteInput, notes: NoteEvent[]): void {
    if (ev.source !== 'midi') return;
    for (const n of notes) this.struck.set(n.id, Math.round(ev.velocity * 1000) / 1000);
  }

  private addMeasureError(measure: number): void {
    const m = measure + this.score.measureOffset;
    this.measureErrors.set(m, (this.measureErrors.get(m) ?? 0) + 1);
  }

  // ------------------------------------------------------------------ wait

  private startWait(): void {
    this.setPhase('playing');
    this.stepIndex = 0;
    if (this.options.players) {
      const follower = new Follower(this.score);
      if (follower.playing) this.follower = follower;
    }
    if (this.options.accompany) {
      const mine = new Set(this.notes.map((n) => n.id));
      const partner = new Partner(this.score, {
        mine,
        tune: this.options.tune,
        pedal: this.options.pedal,
        beatSeconds: easyBeat(this.score, mine),
        strength: this.options.strength ?? undefined,
        touch: this.touch,
        onNote: (note, on, when, velocity) => {
          if (on) this.keepWith(note.id, note.midi, when, 0, velocity);
          else {
            const kept = this.takeWith[this.withDown.get(note.id) ?? -1];
            if (kept) kept[2] = Math.max(0.05, when - kept[1]);
            this.withDown.delete(note.id);
          }
          this.events.emit({ type: 'heard', id: note.id, on });
        },
      });
      if (partner.playing) this.partner = partner;
    }
    this.partner?.open();
    this.activateStep();
    this.catchUp();
  }

  /** Take in what was played just before the run began, from the first right note on. */
  private catchUp(): void {
    const since = piano.now() - this.options.catchUp;
    if (this.options.catchUp <= 0) return;
    // A microphone also hears the app's own demonstration, so it is left out.
    const early = recentNotes.filter((ev) => ev.time >= since && ev.source !== 'mic');
    const first = this.steps[0].notes;
    const from = early.findIndex((ev) => first.some((n) => this.fits(n, ev.midi)));
    if (from < 0) return;
    for (const ev of early.slice(from)) this.onInput(ev);
  }

  private activateStep(): void {
    const step = this.steps[this.stepIndex];
    this.pending = new Set(step.notes.map((n) => n.id));
    this.again = [];
    this.stepWrong = 0;
    this.stepHinted = false;
    this.stepGuided = false;
    this.lastStepAt = piano.now();
    input.expect(step.notes.map((n) => n.midi + this.shift));
    this.events.emit({ type: 'step', index: this.stepIndex });
    if (this.hintTimer) clearTimeout(this.hintTimer);
    this.hintTimer = null;
    if (this.stallTimer) clearTimeout(this.stallTimer);
    this.stallTimer = null;
    // While the app is still playing towards this note, nobody is late for it.
    const delay = this.options.hintDelayMs > 0 ? this.options.hintDelayMs + (this.partner?.dueIn() ?? 0) * 1000 : 0;
    if (delay <= 0) this.revealHint();
    else if (Number.isFinite(delay)) this.hintTimer = setTimeout(() => this.revealHint(), delay);
  }

  private revealHint(): void {
    if (this.phase !== 'playing' || this.stepHinted) return;
    this.stepHinted = true;
    const step = this.steps[this.stepIndex];
    // A hint shown from the start is a guide, not a rescue, so it is not counted.
    // Nor is one on the very first note when nothing wrong was played: time
    // spent finding the place to begin is not a hesitation.
    this.stepGuided = this.stepIndex === 0 && this.stepWrong === 0 && !this.options.countFirstHint;
    if (this.options.hintDelayMs > 0 && !this.stepGuided) {
      this.hinted++;
      const m = step.measure + this.score.measureOffset;
      this.measureHints.set(m, (this.measureHints.get(m) ?? 0) + 1);
      this.shownInARow = this.lastShownStep === this.stepIndex - 1 ? this.shownInARow + 1 : 1;
      this.lastShownStep = this.stepIndex;
    }
    this.events.emit({ type: 'hint', index: this.stepIndex, notes: step.notes.filter((n) => this.pending.has(n.id)), shift: this.shift });
    this.stopIfEnough();
    // On a first play through, a key that was shown and still not played says the learner has stopped.
    if (this.options.stopAfter && !this.stepGuided && this.phase === 'playing') {
      const at = this.stepIndex;
      this.stallTimer = setTimeout(() => {
        if (this.phase !== 'playing' || this.stepIndex !== at) return;
        this.cutShort = true;
        this.finish();
      }, 4000);
    }
  }

  /** A first play through has heard enough once the learner is plainly stuck. */
  private stopIfEnough(): void {
    const limit = this.options.stopAfter;
    if (!limit || this.phase !== 'playing') return;
    // Wrong keys close together say stuck. The same number spread through a long piece do not.
    const lately = this.wrongAt.filter((i) => i > this.stepIndex - 8).length;
    if (this.shownInARow >= limit.hints || lately >= limit.wrong) {
      this.cutShort = true;
      this.finish();
    }
  }

  /**
   * The first key of a run, where the learner may have begun in another
   * octave. If it is the first note of the music one or more octaves away,
   * the rest of the run is followed there.
   */
  private settleOctave(key: number, source: NoteSource): void {
    if (this.shiftSettled || !this.options.followOctave || this.stepIndex !== 0) return;
    this.shiftSettled = true;
    // A microphone can mishear a note by an octave, so it is not followed anywhere on its word.
    if (source === 'mic') return;
    const first = this.steps[0].notes;
    if (first.some((n) => n.midi === key)) return;
    const away = first.map((n) => key - n.midi).find((d) => d !== 0 && d % 12 === 0 && Math.abs(d) <= 36);
    if (away !== undefined) this.shift = away;
  }

  private waitInput(ev: NoteInput): void {
    this.settleOctave(ev.midi, ev.source);
    const step = this.steps[this.stepIndex];
    const match = step.notes.find((n) => this.pending.has(n.id) && this.fits(n, ev.midi));
    if (match) {
      this.noteVelocity(ev);
      this.keyDown(ev, match.id);
      this.strike(ev, step.notes.filter((n) => this.pending.has(n.id) && n.midi === match.midi));
      const first = this.pending.size === step.notes.length;
      // The players come in under the first right key of the step, and wait there with the learner.
      this.follower?.reach(step.start);
      if (first) this.partner?.reach(step.start, ev.source === 'midi' ? ev.velocity : null);
      // Two hands can be written on the same key at the same moment, as when both thumbs
      // share middle C. There is one key to press, and pressing it plays both notes.
      // Where any octave will do, or the run is followed in another one, the key to light is the one that was pressed.
      for (const n of step.notes.filter((x) => this.pending.has(x.id) && x.midi === match.midi)) this.played(n, this.options.anyOctave || this.shift !== 0 ? ev.midi : n.midi);
      if (this.pending.size === 0) this.completeStep();
      return;
    }
    // Pressing a chord note again is harmless.
    if (step.notes.some((n) => this.fits(n, ev.midi))) {
      this.keyDown(ev, null);
      if (ev.source === 'mic') this.struckAgain(ev);
      return;
    }
    // A microphone can report the previous note twice while it rings on.
    if (ev.source === 'mic' && this.stepIndex > 0) {
      const prev = this.steps[this.stepIndex - 1];
      if (prev.notes.some((n) => n.midi === ev.midi) && ev.time - this.lastStepAt < 0.35) return;
    }
    this.keyDown(ev, null);
    this.stepWrong++;
    this.wrong++;
    this.wrongAt.push(this.stepIndex);
    this.addMeasureError(step.measure);
    // The wanted key nearest to the one pressed says which hand slipped.
    const wanted = step.notes.filter((n) => this.pending.has(n.id));
    const nearest = (wanted.length > 0 ? wanted : step.notes).reduce((a, n) => (Math.abs(n.midi + this.shift - ev.midi) < Math.abs(a.midi + this.shift - ev.midi) ? n : a));
    this.wrongPresses.push({ measure: step.measure + this.score.measureOffset, midi: ev.midi, expected: step.notes.map((n) => n.midi), hand: nearest.hand });
    // The right note in the wrong octave is its own kind of slip: the learner knows the note and has the wrong place.
    // Not on a microphone's word, which can be an octave out by itself.
    const away = ev.source === 'mic' ? undefined : wanted.map((n) => ev.midi - (n.midi + this.shift)).find((d) => d !== 0 && d % 12 === 0);
    this.events.emit(away === undefined ? { type: 'wrong', midi: ev.midi } : { type: 'wrong', midi: ev.midi, octave: away > 0 ? 'high' : 'low' });
    // So the key is shown at once, and not only after a second try.
    if (away !== undefined || this.stepWrong >= this.options.hintAfterWrong) this.revealHint();
    this.stopIfEnough();
  }

  /** A note of this step was played. */
  private played(n: NoteEvent, key: number): void {
    const rescued = this.stepWrong > 0 || (this.stepHinted && !this.stepGuided && this.options.hintDelayMs > 0);
    this.pending.delete(n.id);
    this.outcome.set(n.id, rescued ? 'off' : 'ok');
    this.events.emit({ type: 'note', id: n.id, state: rescued ? 'warn' : 'ok', midi: key });
  }

  /**
   * One note of a chord can stay hidden under the others however often it is
   * played, as a soft octave does, and a microphone that waited for it would
   * hold the music up for ever. So a learner who plays all the rest of a chord
   * again is believed: on two notes or more at once, and on a single one after
   * the keys were shown.
   */
  private struckAgain(ev: NoteInput): void {
    const step = this.steps[this.stepIndex];
    const had = step.notes.filter((n) => !this.pending.has(n.id));
    for (const n of had) if (this.fits(n, ev.midi)) this.again.push({ id: n.id, time: ev.time });
    const whole = had.every((n) => this.again.some((x) => x.id === n.id && Math.abs(x.time - ev.time) <= TOGETHER));
    if (!whole || (had.length < 2 && !this.stepHinted)) return;
    const at = this.stepIndex;
    // The last of them may still be on its way.
    this.timers.push(
      setTimeout(() => {
        if (this.phase !== 'playing' || this.stepIndex !== at || this.ending) return;
        for (const n of step.notes) if (this.pending.has(n.id)) this.played(n, n.midi);
        this.completeStep();
      }, 120),
    );
  }

  private completeStep(): void {
    this.stepTimes.push(piano.now());
    this.partner?.goOn();
    if (this.stepWrong === 0) {
      this.rightSteps++;
      this.rightNotes += this.steps[this.stepIndex].notes.length;
      // Shown after a wait, and then played with no wrong key: a pause to think, not a slip.
      if (this.stepHinted && !this.stepGuided && this.options.hintDelayMs > 0) this.paused++;
    }
    this.stepIndex++;
    if (this.stepIndex < this.steps.length) {
      this.activateStep();
      return;
    }
    const tail = this.partner?.tail() ?? 0;
    if (tail === 0) {
      this.finish();
      return;
    }
    // The music has a little further to go, and the learner hears it out.
    this.ending = true;
    input.expect(null);
    if (this.hintTimer) clearTimeout(this.hintTimer);
    if (this.stallTimer) clearTimeout(this.stallTimer);
    this.timers.push(setTimeout(() => this.finish(), tail * 1000));
  }

  // ----------------------------------------------------------------- tempo

  private get beatSeconds(): number {
    return 60 / this.options.bpm;
  }

  private get matchWindow(): number {
    return clamp(0.45 * this.beatSeconds, 0.16, 0.36);
  }

  private get onTimeWindow(): number {
    return clamp(0.2 * this.beatSeconds, 0.08, 0.14);
  }

  private startTempo(): void {
    const score = this.score;
    const mLen = measureBeats(score.time);
    // Count in one full measure, shortened by any pickup the music starts with.
    const countIn = score.pickup > 0 ? mLen - score.pickup + mLen : mLen;
    const fromBeat = -countIn;

    const events: TimedEvent[] = clickEvents(
      score,
      fromBeat,
      score.totalBeats,
      ({ beat, accent, number }, when) => this.at(when, () => this.events.emit({ type: 'pulse', beat, accent, countIn: beat < -1e-6, number })),
      this.options.metronome,
    );
    // The count in is always audible, even with the metronome off.
    if (!this.options.metronome) events.push(...clickEvents(score, fromBeat, 0));

    if (this.options.accompany) {
      const mine = new Set(this.notes.map((n) => n.id));
      const others = new Set(partnersNotes(score, mine).map((n) => n.id));
      const written = this.options.strength ?? (this.options.tune ? partnersStrength(score, mine, this.options.tune) : () => 0.55);
      const strength = (n: NoteEvent) => Math.min(0.95, written(n) * this.touch.swell);
      const byId = new Map(score.notes.map((n) => [n.id, n]));
      const onNote = (id: string, when: number, midiNote: number, seconds: number) => {
        this.keepWith(id, midiNote, when, seconds, strength(byId.get(id)!));
        this.at(when, () => this.events.emit({ type: 'heard', id, on: true }));
        this.at(when + Math.max(0.1, seconds - 0.03), () => this.events.emit({ type: 'heard', id, on: false }));
      };
      if (others.size > 0) events.push(...scoreEvents(score, this.beatSeconds, { only: (n) => others.has(n.id), strength, onNote, until: this.options.pedal ? ringing(score, this.options.tune) : undefined }));
    }

    if (this.options.players) events.push(...playersEvents(score, this.beatSeconds));

    this.steps.forEach((step, index) => {
      events.push({
        beat: step.start,
        run: (when) => this.at(when, () => this.events.emit({ type: 'step', index })),
      });
      // A listening input hears best when told what is coming: this step and the next.
      const upcoming = [...step.notes, ...(this.steps[index + 1]?.notes ?? [])].map((n) => n.midi);
      events.push({
        beat: step.start - 0.35,
        run: (when) => this.at(when, () => input.expect(upcoming)),
      });
    });
    // A microphone makes a note out a tenth of a second after it was struck, and by then quick music has
    // gone on. So it asks what was due at the moment of the strike, which is the nearest notes, any others about as
    // near, or nothing at all.
    input.expectAt((time) => {
      const t = time - this.soundDelay - this.options.latency.mic;
      const away = this.notes.map((n) => Math.abs(this.transport.timeOfBeat(n.start) - t));
      const reach = Math.min(this.matchWindow + 0.03, Math.min(...away) + 0.15);
      const due = this.notes.filter((_, i) => away[i] <= reach);
      return new Set(due.map((n) => n.midi));
    });
    // Start listening a little before the first beat, so an early first note still counts.
    events.push({
      beat: -this.matchWindow / this.beatSeconds,
      run: (when) => this.at(when, () => this.setPhase('playing')),
    });

    this.setPhase('countin');
    this.transport.start(events, score.totalBeats + 0.75, {
      bpm: this.options.bpm,
      fromBeat,
      lead: 0.25,
      onDone: () => this.finish(),
    });
    this.ticker = setInterval(() => this.sweepMissed(), 60);
  }

  /**
   * A key played during the count in. One is a stray. Several mean the learner
   * has started to play before the music has, so the run is stopped and they
   * are told to wait for the count.
   */
  private earlyKey(ev: NoteInput): void {
    // A microphone can take a sound in the room for a note, so it is not trusted for this.
    if (this.options.mode !== 'tempo' || this.options.anyPitch || ev.source === 'mic') return;
    if (input.isButton(ev)) return;
    // The key that opened the gate may still be sounding. It is not part of this.
    if (piano.now() - this.startedAt < 0.5) return;
    this.early++;
    if (this.early >= 3) {
      this.events.emit({ type: 'false-start' });
      this.stop();
    }
  }

  /** Run a callback when the sound sent for an audio clock time is heard, so that the screen moves with what the learner hears. */
  private at(when: number, fn: () => void): void {
    const delay = Math.max(0, (when + this.soundDelay - piano.now()) * 1000);
    const t = setTimeout(() => {
      if (this.phase !== 'done' && this.phase !== 'stopped') fn();
    }, delay);
    this.timers.push(t);
  }

  private tempoInput(ev: NoteInput): void {
    const t = ev.time - this.soundDelay - this.options.latency[ev.source];
    // A microphone may report one strike twice in quick succession.
    const last = this.lastOn.get(ev.midi);
    if (ev.source === 'mic' && last !== undefined && ev.time - last < 0.09) return;
    this.lastOn.set(ev.midi, ev.time);

    let best: NoteEvent | null = null;
    let bestErr = Infinity;
    for (const n of this.notes) {
      if (!this.fits(n, ev.midi) || this.matched.has(n.id) || this.missed.has(n.id)) continue;
      const err = t - this.transport.timeOfBeat(n.start);
      if (Math.abs(err) <= this.matchWindow && Math.abs(err) < Math.abs(bestErr)) {
        best = n;
        bestErr = err;
      }
    }
    this.keyDown(ev, best ? best.id : null);
    if (best) {
      this.noteVelocity(ev);
      if (ev.source === 'midi') this.touch.heard(ev.velocity);
      const onTime = Math.abs(bestErr) <= this.onTimeWindow;
      // Both hands written on one key at one moment are one key press, and it plays them both.
      const twin = best;
      for (const n of this.notes) {
        if (n !== twin && (n.midi !== twin.midi || Math.abs(n.start - twin.start) > 1e-6 || this.matched.has(n.id) || this.missed.has(n.id))) continue;
        this.matched.set(n.id, bestErr);
        this.strike(ev, [n]);
        this.events.emit({ type: 'note', id: n.id, state: onTime ? 'ok' : 'warn', midi: this.options.anyOctave ? ev.midi : n.midi });
      }
    } else {
      this.wrong++;
      const beat = this.transport.beatAt(t);
      const step = this.steps.reduce((a, s) => (s.start <= beat + 0.25 ? s : a), this.steps[0]);
      this.addMeasureError(step.measure);
      this.wrongPresses.push({ measure: step.measure + this.score.measureOffset, midi: ev.midi, expected: step.notes.map((n) => n.midi) });
      this.events.emit({ type: 'wrong', midi: ev.midi });
    }
  }

  private sweepMissed(): void {
    if (this.phase !== 'playing') return;
    const now = piano.now() - this.soundDelay;
    for (const n of this.notes) {
      if (this.matched.has(n.id) || this.missed.has(n.id)) continue;
      if (this.transport.timeOfBeat(n.start) + this.matchWindow + 0.3 < now) {
        this.missed.add(n.id);
        this.addMeasureError(n.measure);
        this.events.emit({ type: 'note', id: n.id, state: 'bad', midi: n.midi });
      }
    }
  }

  // ---------------------------------------------------------------- finish

  private finish(): void {
    if (this.phase === 'done' || this.phase === 'stopped') return;
    if (this.options.mode === 'tempo') {
      // Anything still unmatched at the end was missed.
      for (const n of this.notes) {
        if (!this.matched.has(n.id) && !this.missed.has(n.id)) {
          this.missed.add(n.id);
          this.addMeasureError(n.measure);
          this.events.emit({ type: 'note', id: n.id, state: 'bad', midi: n.midi });
        }
      }
    }
    // Keys still down are taken to have been held to the end.
    const now = piano.now();
    for (const midiNote of Array.from(this.down.keys())) {
      this.keyUp({ type: 'off', midi: midiNote, velocity: 0, time: now, source: 'midi' }, true);
    }
    const result = this.buildResult();
    this.follower?.finish();
    this.cleanup();
    this.setPhase('done');
    this.events.emit({ type: 'done', result });
  }

  private hesitations(): { count: number; byMeasure: Map<number, number>; median: number | null } {
    const byMeasure = new Map<number, number>();
    const rates: number[] = [];
    const info: Array<{ rate: number; dt: number; db: number; measure: number }> = [];
    for (let i = 1; i < this.stepTimes.length; i++) {
      const dt = this.stepTimes[i] - this.stepTimes[i - 1];
      const db = this.steps[i].start - this.steps[i - 1].start;
      if (db <= 0) continue;
      const rate = dt / db;
      rates.push(rate);
      info.push({ rate, dt, db, measure: this.steps[i].measure });
    }
    if (rates.length < 3) return { count: 0, byMeasure, median: null };
    const sorted = rates.slice().sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    let count = 0;
    for (const r of info) {
      if (r.rate > median * 1.9 && r.dt - median * r.db > 0.45) {
        count++;
        const m = r.measure + this.score.measureOffset;
        byMeasure.set(m, (byMeasure.get(m) ?? 0) + 1);
      }
    }
    return { count, byMeasure, median };
  }

  /** The take as it will be stored and played back, or null when the microphone was the ear. */
  private buildTake(seconds: number): Take | null {
    if (this.byEar || this.takeNotes.length === 0) return null;
    const tempo = this.options.mode === 'tempo';
    const end = this.takeStart + seconds;
    const others = this.takeWith.map(([key, when, long, velocity]): [number, number, number, number] => [
      key,
      round3(Math.max(0, when - this.takeStart)),
      // One still sounding as the run ends is taken to have rung to the end of it.
      round3(long > 0 ? long : Math.max(0.3, end - when)),
      Math.round(velocity * 100) / 100,
    ]);
    return {
      ...(others.length > 0 ? { with: others } : {}),
      bpm: tempo ? this.options.bpm : 0,
      lead: tempo ? round3(Math.max(0, this.transport.timeOfBeat(0) - this.takeStart)) : 0,
      notes: this.takeNotes,
      pedal: this.takePedal,
      seconds: round3(Math.max(0, seconds)),
    };
  }

  private buildResult(): FlowResult {
    const total = this.notes.length;
    const seconds = piano.now() - this.startedAt;
    const perMeasureNotes = new Map<number, number>();
    for (const n of this.notes) {
      const m = n.measure + this.score.measureOffset;
      perMeasureNotes.set(m, (perMeasureNotes.get(m) ?? 0) + 1);
    }
    const wait = this.options.mode === 'wait';
    const hes = wait ? this.hesitations() : { count: 0, byMeasure: new Map<number, number>(), median: null };

    // What became of each note.
    const detail: NoteOutcome[] = this.notes.map((n) => {
      const vel = this.struck.get(n.id);
      const base = {
        id: n.id,
        hand: n.hand,
        ...(n.voice === 2 ? { voice: 2 as const } : {}),
        measure: n.measure + this.score.measureOffset,
        start: n.start,
        dur: n.dur,
        midi: n.midi,
        ...(vel === undefined ? {} : { vel }),
      };
      if (wait) return { ...base, state: this.outcome.get(n.id) ?? ('missed' as const) };
      const err = this.matched.get(n.id);
      if (err === undefined) return { ...base, state: 'missed' as const };
      const out: NoteOutcome = { ...base, state: Math.abs(err) <= this.onTimeWindow ? 'ok' : 'off', errMs: Math.round(err * 1000) };
      const share = this.heldShare.get(n.id);
      if (share !== undefined) out.held = Math.round(share * 100) / 100;
      return out;
    });
    const playedIn = new Map<number, number>();
    for (const d of detail) if (d.state !== 'missed') playedIn.set(d.measure, (playedIn.get(d.measure) ?? 0) + 1);

    const perMeasure: MeasureStat[] = Array.from(perMeasureNotes.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([measure, notes]) => ({
        measure,
        notes,
        errors: this.measureErrors.get(measure) ?? 0,
        hesitations: hes.byMeasure.get(measure) ?? 0,
        hints: this.measureHints.get(measure) ?? 0,
        played: playedIn.get(measure) ?? 0,
      }));

    // Long notes, and whether they were kept down for most of their length. Each counts
    // for its own length, so a whole note let go early weighs more than a half note.
    const long = detail.filter((d) => d.dur >= 2 - 1e-6 && d.held !== undefined);
    const longBeats = long.reduce((a, d) => a + d.dur, 0);
    const held = long.length >= 2 ? long.filter((d) => (d.held ?? 0) >= 0.6).reduce((a, d) => a + d.dur, 0) / longBeats : null;
    const shared = {
      detail,
      wrong: this.wrongPresses,
      cutShort: this.cutShort,
      octaveShift: this.shift,
      earlyKeys: this.early,
      take: this.buildTake(piano.now() - this.takeStart),
    };

    if (this.options.mode === 'wait') {
      const steps = Math.max(1, this.steps.length);
      // A step counts when it was played with no wrong key. A chord is one step, so one slip on it is one slip.
      const accuracy = this.steps.length === 0 ? 1 : this.rightSteps / steps;
      return {
        mode: 'wait',
        hands: this.options.hands,
        bpm: this.options.bpm,
        totalNotes: total,
        correctNotes: this.rightNotes,
        wrongNotes: this.wrong,
        missedNotes: 0,
        hintedSteps: this.hinted,
        pausedSteps: this.paused,
        totalSteps: this.steps.length,
        accuracy,
        onTime: 1,
        meanAbsMs: 0,
        biasMs: 0,
        fluency: 1 - hes.count / steps,
        perMeasure,
        seconds,
        clean: this.wrong === 0 && this.hinted === 0 && !this.cutShort,
        velocity: this.meanVelocity(),
        byEar: this.byEar,
        held: null,
        pace: hes.median !== null && hes.median > 0 ? 60 / this.score.tempo / hes.median : null,
        ...shared,
      };
    }

    const errs = Array.from(this.matched.values());
    const matched = errs.length;
    const onTimeCount = errs.filter((e) => Math.abs(e) <= this.onTimeWindow).length;
    const meanAbs = matched === 0 ? 0 : errs.reduce((a, e) => a + Math.abs(e), 0) / matched;
    const bias = matched === 0 ? 0 : errs.reduce((a, e) => a + e, 0) / matched;
    // Extra notes count against accuracy, but less than missing ones.
    const accuracy = total === 0 ? 1 : clamp((matched - 0.5 * this.wrong) / total, 0, 1);
    return {
      mode: 'tempo',
      hands: this.options.hands,
      bpm: this.options.bpm,
      totalNotes: total,
      correctNotes: matched,
      wrongNotes: this.wrong,
      missedNotes: this.missed.size,
      hintedSteps: 0,
      pausedSteps: 0,
      totalSteps: this.steps.length,
      accuracy,
      onTime: matched === 0 ? 0 : onTimeCount / matched,
      meanAbsMs: meanAbs * 1000,
      biasMs: bias * 1000,
      fluency: 1,
      perMeasure,
      seconds,
      clean: accuracy >= 0.95 && this.missed.size === 0,
      velocity: this.meanVelocity(),
      byEar: this.byEar,
      held,
      pace: null,
      ...shared,
    };
  }
}

/** The notes a microphone can make out. The music does not wait for the few keys at either end of the piano that it cannot. */
function withinEar(score: Score, only: Set<string> | null): Set<string> | null {
  const heard = score.notes.filter((n) => n.midi >= EAR.low && n.midi <= EAR.high);
  if (heard.length === score.notes.length) return only;
  return new Set(heard.filter((n) => only === null || only.has(n.id)).map((n) => n.id));
}

function round3(x: number): number {
  return Math.round(x * 1000) / 1000;
}

/**
 * A timed run in which nothing was played, or next to nothing, is not an
 * attempt. The learner was away, or began and stopped at once. Such a run is
 * never judged.
 */
export function notAttempted(result: FlowResult): 'nothing' | 'barely' | null {
  if (result.mode !== 'tempo') return null;
  const played = result.correctNotes + result.wrongNotes;
  if (played === 0) return 'nothing';
  return result.totalNotes >= 8 && played <= result.totalNotes * 0.15 ? 'barely' : null;
}

/** Measures that gave the most trouble, worst first. */
export function troubleSpots(result: FlowResult, limit = 2): MeasureStat[] {
  return result.perMeasure
    .filter((m) => m.errors + m.hesitations > 0)
    .sort((a, b) => (b.errors + b.hesitations) / b.notes - (a.errors + a.hesitations) / a.notes)
    .slice(0, limit);
}
