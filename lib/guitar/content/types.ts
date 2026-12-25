import type { Flavour } from '../jam/solo';
import type { ScoreSource, StrumWay } from '../music/score';
import type { StringNo, TimeSig } from '../music/theory';

/** What a song keeps of the recording it was heard in, so its chart can follow the recording. */
export interface RecordMap {
  /** When each counted beat of the chart falls in the recording, in milliseconds, bar after bar. */
  beats: number[];
  /** When the last bar ends. */
  end: number;
  /** What the recording takes A to be, in Hz. */
  tuning: number;
  /** The place on the line of fifths of the key it sounds in, before any capo: C is 0, G is 1, F is -1. */
  key: number;
  /** What each bar might be instead, as chords as they sound, likeliest first. */
  others?: string[][];
  /** The bars the app was least sure of, counted from 0. */
  unsure?: number[];
  /** Beats in the chart that were not heard in the recording and only make its first bar and its last one whole: so many before the first that was heard, and so many after the last. */
  fill?: [number, number];
  /** Beats heard before the first bar begins, in milliseconds, left out of the chart since the bars were moved along. */
  lead?: number[];
  /** Is the recording itself kept on this device? False for one heard through the microphone and not kept. */
  kept: boolean;
}

/** A song or tune in the songbook: what the practice coach teaches. */
export interface Song {
  id: string;
  title: string;
  /** Where it comes from: "Traditional, American", "Stephen Foster, 1848", "Written for the course". */
  origin: string;
  /** The stage from which it is offered. */
  stage: number;
  /** Strummed chords, a melody played note by note, or a picking pattern over chords. */
  kind: 'strum' | 'melody' | 'pick';
  key: string;
  time: TimeSig;
  /** Performance tempo in quarter notes per minute. */
  tempo: number;
  chart?: string;
  strum?: string;
  pick?: string;
  line?: string;
  pickup?: number;
  /** Chord shapes to use in place of the usual ones, such as { F: 'small' }. */
  variants?: Record<string, string>;
  /**
   * Words with chords, a line at a time, as [bars the line covers, text], each
   * chord in brackets before the syllable it falls on: "A[A]mazing grace". A
   * line that begins on the chord still sounding from the line before needs no
   * bracket at its start. Shown to sing along to, and checked against the
   * chart so the chords agree.
   */
  lyrics?: Array<[number, string]>;
  /** The tune, for the app to play over the chords when you listen. Never asked of the learner in a strummed song. */
  melody?: string;
  /** For a tune: the chords that go under it, as a chart with the same bars as the line, for the band to play while the learner picks. */
  backing?: string;
  /** Phrases as 1 based measure numbers, inclusive. Defaults to groups of four. */
  sections?: Array<[number, number]>;
  /** What to listen for, one or two sentences. */
  note?: string;
  /** Written for the course, as against a song that already existed. */
  study?: boolean;
  /** Capo fret that puts it in an easier singing key, when there is one. */
  capo?: number;
  /**
   * Which shelf of the songbook it sits on. `course` songs come with the
   * lessons. `jams` are the chord loops that sit under hundreds of songs, to
   * play round with the band. `records` are songs known from a record: only
   * their chords and their shape, loaded by the learner from a file, never
   * part of the app. `folk` are old songs that
   * people know from records, which belong to everyone, so their tunes and
   * words are here too. `styles` are new songs written for this book in the
   * sound of the records, with tunes and words of their own. `pieces` are short things to play on their own.
   * `mine` are the learner's own, added on this device.
   */
  shelf?: Shelf;
  /** Who made it known, for a song people know from a record: "The Beatles". Shown under the title. */
  artist?: string;
  /** The year of the record people know it from, for putting the songs of a learner's own youth first. */
  year?: number;
  /** The named parts of a song, in order, as 1 based measure numbers, inclusive: Intro, Verse, Chorus. They cover the song once. */
  parts?: SongPart[];
  /** How the band plays it. Left out, the band picks a feel that suits the time signature. */
  feel?: SongFeel;
  /** For a song the app wrote out from a recording: where its bars fall in the recording. */
  record?: RecordMap;
  /** How hard it is for a beginner, 1 to 5. */
  level?: number;
  /** A piece to be played round and round, a little faster each clean time, with the best speed kept. */
  loop?: boolean;
  /** The speed to start a loop at, in quarter notes per minute. The written tempo is the one to reach. */
  slow?: number;
  /** One line on why people know it, or what makes it worth playing. */
  about?: string;
  /**
   * Why the app may hold what it holds of this song. Every song in the
   * songbook says, and a test keeps it honest: a tune or words may be here
   * only for a song written for the course, or one shown to be out of
   * copyright everywhere, with where it was first published and when its
   * writers died.
   */
  rights?: Rights;
  /** Where it was first published, and the year: "Slave Songs of the United States, 1867". */
  source?: string;
  /** Who wrote the tune and the words, with the year each died. Left out for a song with no known writer. */
  writers?: Array<{ name: string; died: number }>;
}

/**
 * `original`: written for the course. `public-domain`: old enough to belong
 * to everyone, in every country. `chords-only`: a song still in copyright, of
 * which only the chords and the order of its parts are held, never its tune
 * or words; these are not part of the app, and reach a device only as a file
 * its owner loads. `own`: written in by the learner on their own device.
 */
export type Rights = 'original' | 'public-domain' | 'chords-only' | 'own';

export type Shelf = 'course' | 'jams' | 'records' | 'folk' | 'styles' | 'pieces' | 'mine';

export interface SongPart {
  name: string;
  from: number;
  to: number;
}

/** The ways the band can play. Kept in step with the band's own list in audio/band.ts. */
export type SongFeel = 'rock' | 'ballad' | 'shuffle' | 'folk' | 'country' | 'waltz' | 'sixeight' | 'latin' | 'reggae' | 'rocknroll' | 'motown';

/** Things a lesson can show: a chord, the neck with marks, a strum pattern, a line of tab, or the guitar itself. */
export type Figure =
  /** `reading` is for the page on how a chord picture is read: the picture stands beside the hand at the same size. */
  | { kind: 'chord'; chord: string; variant?: string; caption?: string; reading?: boolean; strings?: Partial<Record<StringNo, 'ok' | 'bad' | 'now'>> }
  | {
      kind: 'chords';
      chords: string[];
      /** Shapes to use in place of the usual ones, such as { G: 'big' }. */
      variants?: Record<string, string>;
      /** Light the two bass strings of each chord, the ones the thumb goes between. */
      bass?: boolean;
      caption?: string;
    }
  /** `from` is the fret at the left of the picture, 1 by the nut. Left out, it is wherever the marks are. */
  | { kind: 'neck'; marks: Array<{ string: StringNo; fret: number; label?: string }>; frets?: number; from?: number; caption?: string }
  | { kind: 'strings'; highlight?: StringNo[]; caption?: string }
  | { kind: 'pattern'; pattern: string; time?: TimeSig; caption?: string }
  | { kind: 'tab'; music: ScoreSource; caption?: string }
  | { kind: 'guitar'; caption?: string }
  | { kind: 'hand'; caption?: string };

/** How music is shown while it is played. */
export type Display = 'chord' | 'chart' | 'tab' | 'hidden';
export type Hints = 'always' | 'delay' | 'never';

export type Step =
  | { kind: 'say'; title?: string; text: string; figure?: Figure; why?: string }
  | { kind: 'check'; title: string; text?: string; items: string[] }
  /** Tune the guitar, with the tuner on screen. */
  | { kind: 'tune'; text: string }
  | {
      kind: 'listen';
      text: string;
      music: Music;
      display?: Display;
      /** False to leave a song's tune out, so the learner hears only the part that will be theirs. */
      tune?: boolean;
    }
  | {
      kind: 'play';
      text: string;
      music: Music;
      display?: Display;
      hints?: Hints;
      mode?: 'wait' | 'tempo';
      /** Percent of the written tempo, with a beat. Strummed music is slowed, or strummed less, where the learner's changes need the time. */
      tempoPct?: number;
      /** How much of the strum is played with the beat. Left out, the strum as it is written. */
      way?: StrumWay;
      /** The strum itself is what is being learned here. For slow hands it is slowed, with room left before each change, and never thinned out. */
      keep?: boolean;
      /** Good runs needed in a row. */
      passes?: number;
      /** Any strum will do: only the timing is judged. */
      anyStrike?: boolean;
      /** One strum for each new chord, when the music waits. Default for strummed music. */
      changesOnly?: boolean;
      why?: string;
    }
  /** A whole song along with the band, its tune over the chords. A tune or a picked piece is the learner's to play, over the band's chords. Nobody listens and nothing is marked: this is what the lesson was for. */
  | { kind: 'band'; text: string; music: MusicRef; way?: StrumWay; tempoPct?: number }
  /**
   * A solo. The band goes round these chords, a bar each, and the lead guitar
   * and the learner take turns, two bars each, with the five notes that sound
   * right. Before it the notes light up as the learner finds them. After that
   * nobody listens and nothing is marked.
   */
  | {
      kind: 'solo';
      text: string;
      round: string[];
      bpm: number;
      feel?: SongFeel;
      flavour?: Flavour;
      /** Up the neck, and not by the nut. */
      up?: boolean;
      /** Times round before the band lands. Left out, as many as make four turns for the learner. */
      times?: number;
      /** What is said when it is over. */
      after?: string;
    }
  /** The Jam, opened from the lesson: chords of the learner's own, round and round, and a band that joins in behind them. */
  | { kind: 'jam'; text: string; /** What is said when they come back from it. */ after?: string }
  /** A concert put on from the lesson: three songs, an evening, and somebody to hear them. */
  | { kind: 'concert'; text: string; /** What is said once it is set. */ after?: string }
  /** Pick each string of a chord, one at a time, and hear which ones ring. */
  | { kind: 'strings'; text: string; chord: string; variant?: string; why?: string }
  /** Play the strings asked for, by name. */
  | { kind: 'find'; text: string; strings: StringNo[]; why?: string }
  /** Hear a short pattern, then play it back. */
  | { kind: 'echo'; text: string; motifs: string[]; why?: string }
  /** Change between two chords a set number of times, in your own time, and see how quick the changes are. */
  | { kind: 'changes'; text: string; from: string; to: string; times: number; /** Shapes to use in place of the usual ones. */ variants?: Record<string, string>; why?: string }
  | { kind: 'quiz'; question: string; choices: string[]; answer: number; explain?: string; figure?: Figure; hear?: Music };

export interface MusicRef {
  song: string;
  /** 1 based measure range, inclusive. */
  from?: number;
  to?: number;
}

export type Music = ScoreSource | MusicRef;

export interface Lesson {
  id: string;
  stage: number;
  title: string;
  /** One line for the lesson list. */
  summary: string;
  minutes: number;
  steps: Step[];
  /** Chords this lesson teaches, which then join the chord review. */
  chords?: string[];
  /** Chords this lesson brings in their small shape, with a finger or two on the thin strings. Another lesson teaches the whole of them. */
  small?: string[];
  /** Songs this lesson brings, which then join the practice. */
  songs?: string[];
}

export interface Stage {
  id: number;
  title: string;
  goal: string;
  lessons: string[];
}
