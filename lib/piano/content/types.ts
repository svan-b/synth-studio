import type { Clef, ScoreChange } from '../music/score';
import type { Hand, TimeSig } from '../music/theory';

export interface Piece {
  id: string;
  title: string;
  composer?: string;
  /** Curriculum stage from which the piece is offered, 1 to 6. */
  stage: number;
  key: string;
  time: TimeSig;
  /** Performance tempo in quarter notes per minute. */
  tempo: number;
  pickup?: number;
  rh?: string;
  lh?: string;
  /** The lower line of a hand that has two. */
  rh2?: string;
  lh2?: string;
  clefs?: Partial<Record<Hand, Clef>>;
  /** New keys, meters, clefs and short measures on the way. */
  changes?: ScoreChange[];
  chords?: string;
  /**
   * The harmony for the strings and bass that accompany the learner, one entry per measure as in
   * `chords`. It is heard and never shown, so an early tune can have it long before chord symbols are
   * taught. Left out, the players take `chords`. False where the music is meant to be played alone.
   */
  players?: string | false;
  /**
   * How the right pedal is changed when the app plays the piece, one entry per measure as in the notes:
   * "h h" changes it twice, `w` holds it for the whole measure. It is heard and never shown. A piece that
   * has none and leans on the pedal lesson is pedalled by its chords.
   */
  pedal?: string;
  /**
   * The hand that has the tune, for a piece where the other hand accompanies it. Left out, that is the
   * right hand of a piece for two hands. Null where neither hand gives way: two lines that talk to each
   * other, both hands on the same notes, or a pattern with no tune in it.
   */
  tune?: Hand | null;
  /** Phrases as 1 based measure numbers, inclusive. Defaults to groups of four measures. */
  sections?: Array<[number, number]>;
  /** How it should sound, in one line. It stands over the music while it is heard and played. */
  sound?: string;
  /** What to listen for, one or two sentences. */
  note?: string;
  /** Short piece written for the course, as opposed to repertoire. */
  study?: boolean;
  /**
   * In the songbook: music the learner chooses for themselves, which no
   * lesson brings. The shelf it sits on.
   */
  shelf?: Shelf;
  /** Lessons the piece leans on. It can be opened before them, and says so. */
  needs?: string[];
  /** One line for the songbook: why it is worth the work, and what makes it easier than it sounds. */
  blurb?: string;
  /** A longer work learned in parts: its name, and where this piece sits in it. `whole` is the parts joined. */
  work?: { id: string; title: string; part: number | 'whole'; label?: string };
  /** Opened by the learner from a file of their own. */
  own?: OwnMark;
}

export interface OwnMark {
  /** The day it was opened. */
  on: string;
  /** What is simpler here than in the file, in plain sentences. */
  said: string[];
}

/** The shelves of the songbook, in the order they are shown. */
export type Shelf = 'moments' | 'classics' | 'songs' | 'today' | 'winter' | 'own';

export interface MusicInline {
  rh?: string;
  lh?: string;
  key?: string;
  time?: TimeSig;
  tempo?: number;
  pickup?: number;
  chords?: string;
}

export interface MusicRef {
  piece: string;
  /** 1 based measure range, inclusive. */
  from?: number;
  to?: number;
}

export type Music = MusicInline | MusicRef;

/** How music is shown: written on the staff, as a picture of its shape, as a chart of chord symbols, or not at all. */
export type Display = 'staff' | 'contour' | 'chart' | 'hidden';
export type Hints = 'always' | 'delay' | 'never';

export type Figure =
  | { kind: 'keys'; low: number; high: number; marks?: Record<number, string>; labels?: 'none' | 'c' | 'all'; caption?: string }
  | { kind: 'staff'; music: MusicInline; names?: boolean; caption?: string }
  | { kind: 'hands'; caption?: string };

export type Step =
  | { kind: 'say'; title?: string; text: string; figure?: Figure; why?: string }
  | {
      kind: 'check';
      title: string;
      text?: string;
      items: string[];
      /** The word on the button that leaves the page. */
      button?: string;
      /** The learner plays on this page, so the pedal is left to be a pedal. */
      playing?: boolean;
    }
  | { kind: 'listen'; text: string; music: Music; display?: Display; hands?: Hand[]; players?: true }
  | {
      kind: 'play';
      text: string;
      music: Music;
      display?: Display;
      hints?: Hints;
      mode?: 'wait' | 'tempo';
      hands?: Hand[];
      /** Percent of the written tempo, for tempo mode. */
      tempoPct?: number;
      /** Good passes needed in a row. */
      passes?: number;
      fingering?: boolean;
      names?: boolean;
      /** Accept any key, for rhythm work. */
      anyKey?: boolean;
      /**
       * Ask for a touch, checked when the piano reports how hard keys are struck: soft, loud, a phrase
       * that grows and settles, or a right hand tune that stands out from the left hand.
       */
      touch?: 'soft' | 'loud' | 'shape' | 'balance';
      /** Ask for long notes to be held for their length, checked when the input reports keys coming up. */
      hold?: boolean;
      /** Ask for the right pedal to be used and changed, checked when the piano reports its pedal. */
      pedal?: boolean;
      /** The strings and bass play with the learner here. Words given are shown in place of `text` when they will be heard. */
      players?: true | string;
      why?: string;
    }
  | { kind: 'echo'; text: string; motifs: string[]; key?: string; hand?: Hand; why?: string }
  | {
      kind: 'find';
      text: string;
      pitchClasses: number[];
      count: number;
      low?: number;
      high?: number;
      labels?: 'none' | 'c' | 'all';
      /** One of the keys asked for, lit in the picture so that the first is shown and the others are found. */
      show?: number;
      /** Only this very key will do, such as middle C. `{where}` in the text says where it lies on the learner's own piano. */
      key?: number;
    }
  | { kind: 'quiz'; question: string; choices: string[]; answer: number; explain?: string; figure?: Figure };

export interface Lesson {
  id: string;
  stage: number;
  title: string;
  /** One line shown on the lesson list. */
  summary: string;
  minutes: number;
  steps: Step[];
  /** Review cards this lesson adds to the daily rotation. */
  cards?: string[];
  /** Pieces this lesson introduces, which then join the practice rotation. */
  pieces?: string[];
}

export interface Stage {
  id: number;
  title: string;
  goal: string;
  lessons: string[];
}
