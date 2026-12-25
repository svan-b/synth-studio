/**
 * Listening mode: hears a piano through the microphone when MIDI is not
 * available. Works in any browser, including Safari on iPad.
 *
 * The app's own sound reaches the microphone too. It is handed to the detector
 * beside what the microphone hears, which learns how it comes back from the
 * speaker and takes it out, so that the app can play along with an acoustic
 * piano. Demonstrations, where the learner only listens, are not listened to
 * at all (see `suppress`). The metronome click is known by its pitch.
 *
 * A piano is not always at concert pitch, and the app plays in tune with it.
 */

import { CLICK_FREQS } from '../audio/click';
import { piano } from '../audio/engine';
import type { EchoCanceller } from '../dsp/echo';
import { PitchTracker, type Detected } from '../dsp/tracker';
import { Emitter, clamp } from '../util/emitter';
import { emitNoteOn } from './bus';
import { mayBeOurs } from './whose';

export interface ListenStatus {
  state: 'idle' | 'starting' | 'listening' | 'denied' | 'error';
  /** Input level in dBFS, updated a few times a second. */
  level: number;
  error: string | null;
  /** How far the piano is from concert pitch, in cents, as heard so far. Null until something was played. */
  tuning: number | null;
  /** Notes heard since listening began. */
  heard: number;
  /** Name of the input the sound comes in through, as the device reports it. */
  source: string;
}

/** The lowest and highest keys a microphone can be trusted with. Below, a string gives an iPad nothing but overtones, and above, a click. */
export const EAR = { low: 28, high: 103 };

/** Sound that takes longer than this to be heard, as over a Bluetooth speaker, is handed to the detector that much later. */
const LEAD = 0.06;
/** How loud the app may be beside the piano, in decibels, how far from that it is let go before it is put right, and the most it is turned down. */
const BESIDE = { level: 2, slack: 4, most: -12 };

class Listener {
  readonly status = new Emitter<ListenStatus>();
  private current: ListenStatus = { state: 'idle', level: -100, error: null, tuning: null, heard: 0, source: '' };
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private node: AudioNode | null = null;
  private sink: GainNode | null = null;
  /** The microphone and the app's own sound, side by side. */
  private ears: ChannelMergerNode | null = null;
  private lead: DelayNode | null = null;
  private tracker: PitchTracker | null = null;
  /** What was learned about the speaker and the room, kept while the app is open. */
  private echo: EchoCanceller | null = null;
  private expected: Set<number> | null = null;
  private due: ((time: number) => ReadonlySet<number> | null) | null = null;
  private suppressUntil = -Infinity;
  private lastStatusAt = 0;
  /** When sound last came in, on the page's clock in milliseconds. */
  private lastBlockAt = 0;
  private opening: Promise<boolean> | null = null;
  /** Whether it is still to listen. Opening the microphone takes a moment, in which the learner can think better of it. */
  private wanted = false;
  /** The notes last passed on, to tell a second sound of the same strike from another key. */
  private lately: Array<{ midi: number; time: number }> = [];
  /** How this piano was tuned the last time it was heard, in cents. */
  known: number | null = null;
  /** How far the app has turned itself down, in decibels, so as not to drown the piano. */
  private under = 0;

  getStatus(): ListenStatus {
    return this.current;
  }

  get active(): boolean {
    return this.current.state === 'listening';
  }

  /** Where sound enters the detector. Development tools play straight into it. */
  get inlet(): AudioNode | null {
    return this.ears;
  }

  private set(patch: Partial<ListenStatus>): void {
    this.current = { ...this.current, ...patch };
    this.status.emit(this.current);
  }

  /** Start listening. In a browser, call it from a tap. */
  start(): Promise<boolean> {
    this.wanted = true;
    if (this.active) return Promise.resolve(true);
    this.opening ??= this.open().finally(() => (this.opening = null));
    return this.opening;
  }

  /** Make sure that it still hears something. The microphone can be taken away without a word, as when the iPad was put aside. */
  async revive(): Promise<void> {
    if (this.active && performance.now() - this.lastBlockAt < 1500) return;
    if (this.active) this.stop();
    await this.start();
  }

  private async open(): Promise<boolean> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.set({ state: 'error', error: 'This browser cannot use the microphone.' });
      return false;
    }
    this.set({ state: 'starting', error: null });
    await piano.unlock();
    const ctx = piano.ctx;
    if (!ctx) {
      this.set({ state: 'error', error: 'Sound is not available.' });
      return false;
    }
    piano.setSessionType('play-and-record');
    try {
      // Voice processing would mangle piano tone, so ask for the raw signal.
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
      });
    } catch (err) {
      piano.setSessionType('playback');
      const name = (err as { name?: string })?.name ?? '';
      const denied = name === 'NotAllowedError' || name === 'SecurityError';
      this.set({ state: denied ? 'denied' : 'error', error: err instanceof Error ? err.message : String(err) });
      return false;
    }
    await piano.resume();
    // Another app, or the system, can take the microphone for good.
    for (const track of this.stream.getAudioTracks()) track.onended = () => this.stop();
    const tracker = new PitchTracker(ctx.sampleRate);
    this.tracker = tracker;
    tracker.expected = this.expected;
    tracker.expectedAt = this.due;
    tracker.suppressUntil = this.suppressUntil;
    tracker.echo = this.echo;
    if (this.known !== null) tracker.setTuning(this.known, false);
    this.match(tracker);
    this.source = ctx.createMediaStreamSource(this.stream);
    this.ears = ctx.createChannelMerger(2);
    this.lead = ctx.createDelay(1);
    this.lead.delayTime.value = this.leadTime();
    piano.setMono(true);
    piano.outlet?.connect(this.lead);
    this.source.connect(this.ears, 0, 0);
    this.lead.connect(this.ears, 0, 1);
    this.sink = ctx.createGain();
    this.sink.gain.value = 0;
    this.sink.connect(ctx.destination);

    const onBlock = (samples: Float32Array, own: Float32Array, time: number) => this.onBlock(samples, own, time);
    let node: AudioNode | null = null;
    try {
      if (ctx.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
        await ctx.audioWorklet.addModule('/piano/capture-worklet.js');
        const worklet = new AudioWorkletNode(ctx, 'mc-capture', {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          outputChannelCount: [1],
          channelCount: 2,
          channelCountMode: 'explicit',
          channelInterpretation: 'discrete',
        });
        worklet.port.onmessage = (e: MessageEvent<{ samples: Float32Array; own: Float32Array; time: number }>) => onBlock(e.data.samples, e.data.own, e.data.time);
        node = worklet;
      }
    } catch {
      node = null;
    }
    if (!node) {
      // Older browsers: the same job on the main thread.
      const legacy = ctx.createScriptProcessor(1024, 2, 1);
      legacy.onaudioprocess = (e) => {
        const data = e.inputBuffer.getChannelData(0);
        onBlock(new Float32Array(data), new Float32Array(e.inputBuffer.getChannelData(1)), ctx.currentTime - data.length / ctx.sampleRate);
      };
      node = legacy;
    }
    this.ears.connect(node);
    node.connect(this.sink);
    this.node = node;
    this.lastBlockAt = performance.now();
    if (!this.wanted) {
      this.stop();
      return false;
    }
    // With a piano on a USB cable this can be the piano itself rather than the microphone.
    this.set({ state: 'listening', heard: 0, tuning: this.known, source: this.stream.getAudioTracks()[0]?.label ?? '' });
    return true;
  }

  stop(): void {
    this.wanted = false;
    try {
      this.source?.disconnect();
      if (this.lead) piano.outlet?.disconnect(this.lead);
      this.lead?.disconnect();
      this.ears?.disconnect();
      this.node?.disconnect();
      this.sink?.disconnect();
    } catch {
      /* already disconnected */
    }
    this.stream?.getTracks().forEach((t) => {
      t.onended = null;
      t.stop();
    });
    this.stream = null;
    this.source = null;
    this.node = null;
    this.sink = null;
    this.ears = null;
    this.lead = null;
    this.echo = this.tracker?.echo ?? this.echo;
    this.tracker = null;
    this.lately = [];
    this.under = 0;
    piano.setMono(false);
    piano.tune(0);
    piano.under(0);
    piano.setSessionType('playback');
    this.set({ state: 'idle', level: -100 });
  }

  /** The tuning the last notes were heard with, in cents, or null while it is not known. */
  get cents(): number | null {
    return this.tracker?.tuned ? this.tracker.tuningCents : null;
  }

  /** Tell the listener which notes the music expects next. */
  expect(notes: number[] | null): void {
    this.expected = notes && notes.length > 0 ? new Set(notes) : null;
    if (this.tracker) this.tracker.expected = this.expected;
  }

  /** With a beat, say what is due around any moment, by the audio clock. A strike is judged a little after it, when the music has already gone on. */
  expectAt(due: ((time: number) => ReadonlySet<number> | null) | null): void {
    this.due = due;
    if (this.tracker) this.tracker.expectedAt = due;
  }

  /** The learner is playing now, and whatever the app plays is played along with them. */
  get along(): boolean {
    return this.withLearner;
  }
  set along(on: boolean) {
    this.withLearner = on;
    // What was being demonstrated is over.
    if (on) this.quietUntil(Math.min(this.suppressUntil, piano.now() + 0.3));
  }
  private withLearner = false;

  /** Do not listen until this audio time, because the app is playing something for the learner to hear. While it plays along with them it is listened to all the same. */
  suppress(until: number): void {
    if (!this.withLearner && until > this.suppressUntil) this.quietUntil(until);
  }

  private quietUntil(time: number): void {
    this.suppressUntil = time;
    if (this.tracker) this.tracker.suppressUntil = time;
  }

  /** Take the tuning from the sound check, where the learner played keys they were shown. */
  setTuning(cents: number): void {
    this.known = cents;
    this.tracker?.setTuning(cents);
    if (this.tracker) this.match(this.tracker);
    this.set({ tuning: cents });
  }

  /** Forget how the piano was tuned, so that the sound check measures it from nothing. */
  forgetTuning(): void {
    this.known = null;
    this.tracker?.forgetTuning();
    if (this.tracker) this.match(this.tracker);
  }

  /** Have the app play in tune with the piano, and the click between two of its keys. */
  private match(tracker: PitchTracker): void {
    piano.tune(tracker.tuned ? tracker.tuningCents : 0);
    tracker.clicks = CLICK_FREQS.map((f) => f * piano.bend);
  }

  /** An iPad turned up high is far louder at its own microphone than a piano is. The app plays under the learner, and not over them. */
  private balance(tracker: PitchTracker): void {
    const over = tracker.over;
    if (over === null) return;
    const want = clamp(this.under + BESIDE.level - over, BESIDE.most, 0);
    if (Math.abs(want - this.under) <= BESIDE.slack) return;
    this.under = want;
    piano.under(want);
    tracker.measureAgain();
  }

  private isOurs(d: Detected): boolean {
    return mayBeOurs(d, { asked: this.due?.(d.time) ?? this.expected, waits: this.due === null, sent: piano.sounded, clicks: piano.clicked, late: piano.outputLatency(), before: this.lately });
  }

  private leadTime(): number {
    return Math.max(0, piano.outputLatency() - LEAD);
  }

  private onBlock(samples: Float32Array, own: Float32Array, time: number): void {
    const tracker = this.tracker;
    if (!tracker) return;
    const found = tracker.process(samples, time, own).filter((d) => !this.isOurs(d));
    for (const d of found) {
      this.lately = [...this.lately.slice(-11), { midi: d.midi, time: d.time }];
      emitNoteOn(d.midi, d.strength, d.time, 'mic');
    }
    const now = performance.now();
    this.lastBlockAt = now;
    if (found.length > 0 || now - this.lastStatusAt > 150) {
      this.lastStatusAt = now;
      this.known = tracker.tuned ? tracker.tuningCents : this.known;
      // A few cents more or less are nothing to the ear, and the app's pitch is not to wander.
      if (tracker.tuned && Math.abs(tracker.tuningCents - piano.cents) >= 4) this.match(tracker);
      this.balance(tracker);
      // The sound goes somewhere else now, as when a Bluetooth speaker is switched on, and comes back another way.
      if (this.lead && Math.abs(this.leadTime() - this.lead.delayTime.value) > 0.03) {
        this.lead.delayTime.value = this.leadTime();
        tracker.echo = null;
      }
      this.set({ level: tracker.levelDb, tuning: tracker.tuned ? tracker.tuningCents : null, heard: this.current.heard + found.length });
    }
  }
}

export const listener = new Listener();
