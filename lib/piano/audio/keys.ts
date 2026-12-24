/**
 * The sound of the learner's own keys, for a keyboard that has none. Such a
 * keyboard only says which keys go down and how firmly, and leaves the sound
 * to whatever it is plugged into.
 */

import { noteBus } from '../input/bus';
import { input } from '../input/hub';
import { midi } from '../input/midi';
import { piano } from './engine';

class OwnKeys {
  private offs: Array<() => void> = [];
  /** The keys that are down, and the way to let the sound of each go. */
  private down = new Map<number, () => void>();

  get on(): boolean {
    return this.offs.length > 0;
  }

  set on(on: boolean) {
    if (on === this.on) return;
    if (on) {
      this.offs = [
        noteBus.subscribe((ev) => {
          if (ev.source !== 'midi') return;
          this.down.get(ev.midi)?.();
          this.down.delete(ev.midi);
          // An end key that turns the page is a button, and makes no sound.
          if (ev.type === 'on' && !input.isButton(ev)) this.down.set(ev.midi, piano.press(ev.midi, ev.velocity));
        }),
        midi.pedals.subscribe((ev) => {
          if (ev.pedal === 'sustain') piano.setPedal(ev.down);
        }),
      ];
      return;
    }
    this.offs.forEach((off) => off());
    this.offs = [];
    piano.setPedal(false);
    this.down.forEach((up) => up());
    this.down.clear();
  }
}

export const ownKeys = new OwnKeys();
