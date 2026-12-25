/**
 * Plays one thing at a time outside the practice room: a piece the way the app
 * would play it, or the learner's own playing of it. Every play button in the
 * app is one of its buttons, so starting something always stops what was on.
 */

import { pieceInfo, pieceScore } from '../content/catalog';
import type { Take } from '../engine/flow';
import { noteBus } from '../input/bus';
import { performing } from '../learn/perform';
import type { Score } from '../music/score';
import { Emitter } from '../util/emitter';
import { piano } from './engine';
import { instrument } from './instrument';
import { ringing } from './partner';
import { TakePlayer } from './replay';
import { Transport, scoreEvents } from './transport';

class Jukebox {
  private transport = new Transport();
  private takes = new TakePlayer();
  private offKeys: (() => void) | null = null;
  /** The button that is playing, by the name it was started with. */
  now: string | null = null;
  readonly changed = new Emitter<string | null>();

  /** Play a piece from its beginning, or stop it where it is the one playing. */
  piece(id: string): void {
    this.toggle(id, (done) => {
      const score = pieceScore(id);
      const info = pieceInfo(id);
      const events = scoreEvents(score, 60 / score.tempo, { strength: performing(score, info), until: info.pedal ? ringing(score, info.tune ?? null) : undefined });
      this.transport.start(events, score.totalBeats + 1, { bpm: score.tempo, fromBeat: 0, lead: 0.2, onDone: done });
    });
  }

  /** Play back what the learner played, of a piece or of the music of a lesson, or stop it. */
  take(key: string, take: Take, of: string | Score): void {
    this.toggle(key, (done) => this.takes.play(take, { score: typeof of === 'string' ? pieceScore(of) : of, players: true, onDone: done }));
  }

  private toggle(key: string, start: (done: () => void) => void): void {
    const same = this.now === key;
    this.stop();
    if (same) return;
    this.set(key);
    void piano.unlock().then(() => {
      // Something else was started, or this was stopped, while the sound was waking.
      if (this.now !== key) return;
      start(() => this.set(null));
      // Whoever sits down to play it wants to hear themselves.
      this.offKeys = noteBus.subscribe((ev) => {
        if (ev.type === 'on' && ev.source === 'midi') this.stop();
      });
    });
  }

  stop(): void {
    if (this.now === null) return;
    if (this.transport.running) {
      this.transport.stop();
      instrument.stop();
    }
    this.takes.stop();
    this.set(null);
  }

  private set(key: string | null): void {
    if (key === null) {
      this.offKeys?.();
      this.offKeys = null;
    }
    this.now = key;
    this.changed.emit(key);
  }
}

export const jukebox = new Jukebox();
