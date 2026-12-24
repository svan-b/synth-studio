/**
 * Which of the messages of one keyboard come from the learner.
 *
 * Keys come on the first channel, or on another that the owner has set, with
 * a second voice or the left side of a split on the channels after it. What a
 * keyboard plays by itself comes on the upper eight, its drums on the tenth.
 *
 * But some keyboards go through all sixteen. They give every key a channel of
 * its own, so that each note can be bent by itself (MIDI Polyphonic
 * Expression). Those set the channel up just before its note, which drums and
 * an accompaniment have no need to do.
 */

/** The tenth channel, which every maker keeps for drums and pads. Counted from zero. */
const DRUMS = 9;
/** The first of the upper eight. */
const UPPER = 8;
/** A channel that was set up at most this long before its note, in milliseconds, has that note to itself. */
const JUST_BEFORE = 40;
/** The parts a hand can play on at once: voices laid over each other, and the sides of a split. With more, the keys have a channel each. */
const PARTS = 4;

export class KeyChannels {
  /** The lower channels that have carried a key. */
  private readonly lower = new Set<number>();
  /** When each channel was last set up for a note: its bend, its pressure or its timbre. */
  private readonly setUp: number[] = [];
  /** The learner's keys that are down, each with its channel. */
  private readonly down = new Set<number>();

  /** Whether a message is the learner's doing. `at` is when it came, in milliseconds. */
  isTheirs(status: number, d1: number, d2: number, at: number): boolean {
    const type = status & 0xf0;
    const channel = status & 0x0f;
    const key = channel * 128 + d1;
    if (type === 0x90 && d2 > 0) {
      if (channel < UPPER) this.lower.add(channel);
      if (!this.carriesKeys(channel) && !(at - this.setUp[channel] <= JUST_BEFORE)) return false;
      this.down.add(key);
      return true;
    }
    if (type === 0x80 || type === 0x90) return this.down.delete(key) || channel < UPPER;
    if (type === 0xe0 || type === 0xd0 || (type === 0xb0 && d1 === 74)) this.setUp[channel] = at;
    return this.carriesKeys(channel);
  }

  private carriesKeys(channel: number): boolean {
    return channel < UPPER || this.lower.size > PARTS || (this.lower.size === 0 && channel !== DRUMS);
  }
}
