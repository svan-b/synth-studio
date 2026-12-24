/**
 * A partner at the piano, who plays every note of a piece that the learner
 * does not, and follows them.
 *
 * It does what a good accompanist does. It comes in with the learner and
 * never before them. Between their notes it goes on at the pace they have been
 * keeping, and at their next note it waits, with its last notes still ringing.
 * If they come sooner than it thought, it drops what it had left and is there
 * with them. One pause to find a key does not slow it down, and playing that
 * is truly slower or faster does, within a note or two. It gives each phrase
 * its shape, plays softer and louder as they do over a few notes, and stays
 * under them when they have the tune.
 *
 * It plays on the sound of the piano, and through the piano itself where one
 * is connected. The strings and the bass are somebody else, see players.ts.
 */

import type { NoteEvent, Score } from '../music/score';
import { chordPitches, parseChordSymbol, pitchClass, pitchToMidi, type Hand } from '../music/theory';
import { clamp } from '../util/emitter';
import { midi } from '../input/midi';
import { piano } from './engine';
import { instrument } from './instrument';
import { strikes } from './transport';

const EPS = 1e-3;
/** Seconds before its time at which a note is handed over, so that a busy page cannot make it late. */
const AHEAD = 0.04;
/** The moment it takes a learner to answer what they hear. If the partner slowed down for it, each would wait for the other and the music would sink. */
const ANSWER = 0.12;
/** Seconds for which notes ring on for a learner who has stopped. After that they are let go. */
const HOLD = 9;

export interface PartnerSound {
  /** Put a key down, and get back the way to let it go. */
  press(midi: number, velocity: number, when: number): (when?: number) => void;
}

export interface PartnerOptions {
  /** The notes the learner plays, by id. Everything else is the partner's. */
  mine: Set<string>;
  /** The hand with the tune, or null where neither gives way. */
  tune: Hand | null;
  /** The piece is played with the right pedal, so that the short notes of a harmony ring together. */
  pedal?: boolean;
  /** Seconds a beat takes, until the learner's own pace is known. */
  beatSeconds: number;
  /** How firmly each note goes in this piece, 0 to 1, before the learner's own touch is taken in. */
  strength?: (note: NoteEvent) => number;
  /** How firmly the learner is playing. */
  touch?: Touch;
  sound?: PartnerSound;
  now?: () => number;
  /** Told as each of its notes begins and ends, with when and how firmly, for showing where the music is and for keeping it. */
  onNote?: (note: NoteEvent, on: boolean, when: number, velocity: number) => void;
}

interface Sounding {
  note: NoteEvent;
  /** The beat at which it is to be let go. */
  until: number;
  up: (when?: number) => void;
  /** The learner has put the same key down, and it is let go when they let go. */
  theirs: boolean;
}

/**
 * How firmly the learner is playing just now, against how they usually do. It
 * goes by their last few notes together, so that one heavy thumb does not make
 * the music lurch.
 */
export class Touch {
  private lately: number[] = [];
  private own = 0;

  /** `usual` is how firmly they tend to play, where the piano has told. Until then it is judged by this run alone. */
  constructor(private readonly usual: () => number | null = () => midi.typicalTouch) {}

  heard(velocity: number): void {
    this.lately = [...this.lately.slice(-3), velocity];
    this.own = this.own === 0 ? velocity : this.own * 0.9 + velocity * 0.1;
  }

  get swell(): number {
    if (this.lately.length === 0) return 1;
    return clamp(this.lately.reduce((a, v) => a + v, 0) / this.lately.length / (this.usual() ?? this.own), 0.72, 1.3);
  }
}

/** The notes that are left to the partner: all of the music but the learner's, and none on a key the learner is striking at that moment. */
export function partnersNotes(score: Score, mine: Set<string>): NoteEvent[] {
  const at = (n: NoteEvent) => `${n.midi} ${Math.round(n.start * 960)}`;
  const taken = new Set(score.notes.filter((n) => mine.has(n.id) && !n.tied).map(at));
  return strikes(score.notes)
    .filter((n) => !mine.has(n.id) && !taken.has(at(n)))
    .sort((a, b) => a.start - b.start);
}

/** How firmly the partner plays a note, where the piece does not say. The tune sings and the rest stays under it. When the learner has the tune, the partner stays under the learner. */
export function partnersStrength(score: Score, mine: Set<string>, tune: Hand | null): (note: NoteEvent) => number {
  const theirs = tune !== null && score.notes.some((n) => mine.has(n.id) && n.hand === tune);
  return (note) => (theirs ? 0.44 : note.hand === tune ? 0.62 : 0.47);
}

/**
 * Seconds a beat takes when the learner sets out: a little under the written
 * tempo, and slower still where their own notes would come faster than keys
 * can be found.
 */
export function easyBeat(score: Score, mine: Set<string>): number {
  const marks = marksOf(score, mine);
  const gaps = marks.slice(1).map((m, i) => m - marks[i]).sort((a, b) => a - b);
  const usual = gaps[Math.floor(gaps.length / 2)] ?? 1;
  return Math.max((60 / score.tempo) * 1.15, 0.65 / usual);
}

/** The beats at which the learner has something to play. */
function marksOf(score: Score, mine: Set<string>): number[] {
  return Array.from(new Set(score.notes.filter((n) => mine.has(n.id) && !n.tied).map((n) => n.start))).sort((a, b) => a - b);
}

export class Partner {
  private readonly notes: NoteEvent[];
  private readonly marks: number[];
  private readonly end: number;
  private readonly now: () => number;
  private readonly sound: PartnerSound;
  private readonly strength: (note: NoteEvent) => number;
  private readonly rings: (note: NoteEvent) => number;
  private next = 0;
  private sounding: Sounding[] = [];
  private timers: Array<ReturnType<typeof setTimeout>> = [];
  private pace: number;
  /** The last few paces heard from the learner, in seconds a beat. */
  private paces: number[] = [];
  /** A beat, and the time it came at. */
  private last: { beat: number; at: number } | null = null;
  /** Where the pace is being measured from. It takes a beat of music to say anything. */
  private from: { beat: number; at: number } | null = null;
  private readonly touch: Touch;

  constructor(
    score: Score,
    private readonly options: PartnerOptions,
  ) {
    this.now = options.now ?? (() => piano.now());
    this.sound = options.sound ?? instrument;
    this.pace = options.beatSeconds;
    this.marks = marksOf(score, options.mine);
    this.notes = partnersNotes(score, options.mine);
    this.strength = options.strength ?? partnersStrength(score, options.mine, options.tune);
    this.touch = options.touch ?? new Touch();
    this.rings = options.pedal ? ringing(score, options.tune) : (note) => note.start + note.dur;
    this.end = score.totalBeats;
  }

  /** Whether there is anything for it to play. */
  get playing(): boolean {
    return this.notes.length > 0;
  }

  /** Seconds a beat takes, as the learner has been playing. */
  get beatSeconds(): number {
    return this.pace;
  }

  /** Seconds until the learner's next note is due, or 0 where it already is. */
  dueIn(): number {
    if (!this.last) return 0;
    return Math.max(0, this.last.at + (this.after(this.last.beat) - this.last.beat) * this.pace - this.now());
  }

  /** Seconds of music still to come after the learner's last note. */
  tail(): number {
    if (!this.last || this.next >= this.notes.length) return 0;
    return Math.max(0, (this.end - this.last.beat) * this.pace);
  }

  /** Begin. Where the music opens without the learner, the opening is played and leads up to their first note. */
  open(): void {
    const first = this.marks[0] ?? this.end;
    if (this.notes.length === 0 || this.notes[0].start > first - EPS) return;
    this.last = { beat: this.notes[0].start - EPS, at: this.now() + 0.5 };
    this.goOn();
    // The opening went at the partner's own pace, and says nothing of the learner's.
    this.from = null;
  }

  /** The learner has struck the first right key at this beat. `velocity` is how firmly, 0 to 1, where the piano says. */
  reach(beat: number, velocity: number | null = null): void {
    const at = this.now();
    if (velocity !== null) this.touch.heard(velocity);
    this.follow(beat, at);
    this.quiet();
    this.letGo(beat, at);
    while (this.next < this.notes.length && this.notes[this.next].start < beat - EPS) this.next++;
    this.last = { beat, at };
    while (this.next < this.notes.length && this.notes[this.next].start < beat + EPS) this.strike(this.notes[this.next++], at);
  }

  /** The learner has every key of that beat down, and the music goes on from here. */
  goOn(): void {
    const last = this.last;
    if (!last) return;
    // The keys of a chord never go down quite together. Keys that had to be found one by one held the music up.
    if (this.now() - last.at > 0.15) last.at = this.now();
    if (!this.from || this.from.beat === last.beat) this.from = { ...last };
    const to = this.after(last.beat);
    const time = (beat: number) => last.at + (beat - last.beat) * this.pace;
    this.sounding.forEach((s) => this.release(s, to, time));
    for (let i = this.next; i < this.notes.length && this.notes[i].start < to - EPS; i++) {
      const note = this.notes[i];
      this.later(time(note.start) - AHEAD, () => {
        this.next = i + 1;
        this.release(this.strike(note, time(note.start)), to, time);
      });
    }
    // Someone who has stopped altogether is not left with keys held down.
    this.later(time(to) + HOLD, () => this.letGo(Infinity, this.now()));
  }

  /** A key of the learner's own has gone down or come up. Where the partner has it down too, there is only the one key. */
  key(midi: number, down: boolean): void {
    for (const s of this.sounding) {
      if (s.note.midi !== midi) continue;
      if (down) s.theirs = true;
      else if (s.theirs) this.lift(s, this.now());
    }
  }

  /** Stop at once, with nothing left sounding. */
  stop(): void {
    this.quiet();
    this.sounding.slice().forEach((s) => this.lift(s, this.now()));
  }

  /** The learner's next beat after this one, or the end of the music. */
  private after(beat: number): number {
    return this.marks.find((m) => m > beat + EPS) ?? this.end;
  }

  /** Take in how long the learner took to come here. */
  private follow(beat: number, at: number): void {
    const { from, last } = this;
    if (!from || !last || beat <= from.beat + EPS) {
      this.from = { beat, at };
      return;
    }
    const expected = (beat - last.beat) * this.pace;
    const late = at - last.at - expected;
    if (late > expected * 1.2 + 0.4) {
      // They stopped. The music goes on as it was from where they go on.
      this.from = { beat, at };
      return;
    }
    // Two quick notes by themselves say little.
    if (beat - from.beat < 1 - EPS) return;
    this.paces.push((at - from.at - clamp(late, 0, ANSWER)) / (beat - from.beat));
    this.from = { beat, at };
    const nominal = this.options.beatSeconds;
    // The middle one of the last three, so that one slow finger or one early one changes nothing.
    const lately = [nominal, nominal, ...this.paces.slice(-3)].slice(-3).sort((a, b) => a - b)[1];
    this.pace = clamp(lately * 0.75 + nominal * 0.25, nominal * 0.45, nominal * 2.4);
  }

  private strike(note: NoteEvent, when: number): Sounding {
    this.sounding.filter((s) => s.note.midi === note.midi).forEach((s) => this.lift(s, when));
    const velocity = Math.min(0.95, this.strength(note) * this.touch.swell);
    const at = Math.max(when, this.now());
    const up = this.sound.press(note.midi, velocity, at);
    const s: Sounding = { note, until: this.rings(note), up, theirs: false };
    this.sounding.push(s);
    this.options.onNote?.(note, true, at, velocity);
    return s;
  }

  /** Let a note go at its time, where that comes before the learner's next note. After that it waits for them. */
  private release(s: Sounding, to: number, time: (beat: number) => number): void {
    if (s.until > to - EPS && to < this.end - EPS) return;
    this.later(time(s.until), () => {
      if (!s.theirs) this.lift(s, this.now());
    });
  }

  /** The learner is at this beat, and what ended by then is let go. */
  private letGo(beat: number, at: number): void {
    // A moment's overlap, as a pianist joins one harmony to the next.
    this.sounding.filter((s) => s.until <= beat + EPS && !s.theirs).forEach((s) => this.lift(s, at + (beat === Infinity ? 0 : 0.05)));
  }

  private lift(s: Sounding, when: number): void {
    if (!this.sounding.includes(s)) return;
    this.sounding = this.sounding.filter((x) => x !== s);
    s.up(when);
    this.options.onNote?.(s.note, false, when, 0);
  }

  private later(when: number, fn: () => void): void {
    this.timers.push(setTimeout(fn, Math.max(0, (when - this.now()) * 1000)));
  }

  private quiet(): void {
    this.timers.forEach((t) => clearTimeout(t));
    this.timers = [];
  }
}

/**
 * The beat at which a note is let go under the pedal.
 *
 * The accompaniment rings until the foot changes, as it does under a pianist's
 * pedal. Where the music does not say when that is, it is when the harmony
 * changes, and then only for the short notes that belong to it. The tune is
 * joined by the fingers and ends as written, so that its steps never blur. A
 * key struck again ends the note it was sounding.
 */
export function ringing(score: Score, tune: Hand | null): (note: NoteEvent) => number {
  const chords = score.players.map((mark, i) => ({ from: mark.start, to: score.players[i + 1]?.start ?? score.totalBeats, tones: tonesOf(mark.symbol) }));
  const struck = new Map<number, number[]>();
  for (const n of score.notes) if (!n.tied) struck.set(n.midi, [...(struck.get(n.midi) ?? []), n.start]);
  const pedalled = (note: NoteEvent, end: number): number => {
    const here = (from: number, to: number) => from <= note.start + EPS && to > note.start + EPS;
    if (score.pedal.length > 0) return score.pedal.find((p) => here(p.start, p.end))?.end ?? end;
    if (note.dur > 1) return end;
    const chord = chords.find((c) => here(c.from, c.to));
    return chord?.tones.has(pitchClass(note.midi)) ? chord.to : end;
  };
  return (note) => {
    const end = note.start + note.dur;
    const sung = note.hand === tune && note.voice === 1 && (score.pedal.length > 0 || note.dur >= 0.5);
    const again = struck.get(note.midi)?.find((at) => at > note.start + EPS) ?? Infinity;
    return Math.min(again, sung ? end : Math.max(end, pedalled(note, end)));
  };
}

function tonesOf(symbol: string): Set<number> {
  try {
    const c = parseChordSymbol(symbol);
    return new Set([...chordPitches(c.root, c.quality), ...(c.bass ? [c.bass] : [])].map((p) => pitchClass(pitchToMidi(p))));
  } catch {
    return new Set();
  }
}
