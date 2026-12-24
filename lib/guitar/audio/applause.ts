/**
 * Applause, for a concert and for the day a song becomes the learner's own.
 *
 * It is a real audience, a small one, in a room no larger than a bar. The
 * recordings are in the public domain and are named in the credits. As with
 * any sound of the app's own that matters, the microphone steps aside while
 * it plays, so that an iPad gives it its full voice.
 */

import { guitar } from './engine';
import { hold } from './instrument';
import { speaking, voiceBus } from './speech';

export type Applause = 'song' | 'night';

const FILES: Record<Applause, string> = { song: '/guitar/applause.mp3', night: '/guitar/ovation.mp3' };
/** Seconds over which it dies away when the learner moves on. */
const FADE = 0.5;
/** How loud the room claps while the voice says how it went, next to how loud it claps otherwise. */
const UNDER_VOICE = 0.3;

const made = new Map<Applause, { ctx: AudioContext; buffer: AudioBuffer }>();
const reading = new Map<Applause, Promise<AudioBuffer | null>>();

function read(kind: Applause): Promise<AudioBuffer | null> {
  const ctx = guitar.ctx;
  if (!ctx || typeof fetch === 'undefined') return Promise.resolve(null);
  const had = made.get(kind);
  if (had && had.ctx === ctx) return Promise.resolve(had.buffer);
  let busy = reading.get(kind);
  if (!busy) {
    busy = fetch(FILES[kind])
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('no applause'))))
      .then((bytes) => ctx.decodeAudioData(bytes))
      .then((buffer) => {
        made.set(kind, { ctx, buffer });
        return buffer;
      })
      .catch(() => null)
      .finally(() => reading.delete(kind));
    reading.set(kind, busy);
  }
  return busy;
}

/** Have it ready, so that it comes the moment the last chord is over. */
export function warmApplause(): void {
  void guitar
    .unlock()
    .then(() => Promise.all([read('song'), read('night')]))
    .catch(() => undefined);
}

/** Clap. Returns a function that lets it die away. */
export function applaud(kind: Applause, onDone?: () => void): () => void {
  let source: AudioBufferSourceNode | null = null;
  let gain: GainNode | null = null;
  let over = false;
  let unsubscribe: (() => void) | null = null;
  const release = hold((finished) => {
    void read(kind).then((buffer) => {
      const ctx = guitar.ctx;
      const into = guitar.bandInput;
      if (over || !ctx || !into || !buffer) {
        finished();
        onDone?.();
        return;
      }
      source = ctx.createBufferSource();
      source.buffer = buffer;
      const level = ctx.createGain();
      gain = level;
      level.gain.value = speaking() ? UNDER_VOICE : 1;
      unsubscribe = voiceBus.subscribe((talking) => {
        if (!over) level.gain.setTargetAtTime(talking ? UNDER_VOICE : 1, ctx.currentTime, talking ? 0.08 : 0.4);
      });
      source.connect(level);
      level.connect(into);
      source.onended = () => {
        unsubscribe?.();
        finished();
        if (!over) onDone?.();
        gain?.disconnect();
      };
      source.start(ctx.currentTime + 0.12);
    });
  });
  return () => {
    if (over) return;
    over = true;
    unsubscribe?.();
    const ctx = guitar.ctx;
    if (source && gain && ctx) {
      gain.gain.setTargetAtTime(0, ctx.currentTime, FADE / 4);
      try {
        source.stop(ctx.currentTime + FADE);
      } catch {
        /* it had not begun */
      }
      // The microphone opens again once the room is quiet.
      setTimeout(release, FADE * 1000);
    } else release();
  };
}
