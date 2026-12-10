/**
 * The learner's own songs.
 *
 * The songbook holds songs that belong to everyone, and the chords of songs
 * people know from records. Anything else a learner wants to play, from a
 * songbook they own, they add here themselves: the chords bar by bar, their
 * own typed words, or a tune note by note. What they add stays on their own
 * device. It can be handed to another device as a small file.
 *
 * A song is written as a draft, which is the shape the editor works on, and
 * turned into the same kind of song the rest of the app plays.
 */

import { songProblem } from '../content/catalog';
import type { Song, SongFeel, SongPart } from '../content/types';
import { isChordSymbol } from '../music/chords';
import { parseChart } from '../music/score';
import { DUR_BEATS, OPEN_MIDI, measureBeats, noteName, pulsesPerMeasure, type DurSym, type StringNo, type TimeSig } from '../music/theory';

/** One thing in a tune: a note on a string at a fret, or a rest. */
export interface TuneNote {
  string: StringNo;
  fret: number;
  dur: DurSym;
  dotted: boolean;
  rest?: boolean;
}

export interface Draft {
  /** The id it is kept under, or null for a song not saved yet. */
  id: string | null;
  title: string;
  artist: string;
  kind: 'strum' | 'melody';
  time: TimeSig;
  tempo: number;
  capo: number;
  feel: SongFeel | null;
  /** Chords, a bar at a time: one entry for each counted beat, a chord or "." to let the one before ring on. */
  bars: string[][];
  strum: string;
  /** Names of parts, by the bar each one starts at, counted from 0. */
  parts: Record<number, string>;
  /** Words, one line for each row of bars. */
  words: string[];
  /** The tune, note by note. */
  notes: TuneNote[];
  /** Beats before the first full bar, when the tune starts with a few notes ahead of it. */
  pickup: number;
}

/** Bars to a row, in the editor and in the words. */
export const ROW = 4;

/** Strums on offer for each time, plainest first, with what to call them. */
export const STRUMS: Record<string, Array<{ pattern: string; label: string }>> = {
  '4/4': [
    { pattern: 'D.D.D.D.', label: 'One strum a beat' },
    { pattern: 'D.DUD.DU', label: 'Down, down up' },
    { pattern: 'D.DU.UDU', label: 'The campfire strum' },
    { pattern: 'D.D.DUDU', label: 'Down, down, down up down up' },
  ],
  '3/4': [
    { pattern: 'D.D.D.', label: 'One strum a beat' },
    { pattern: 'B.D.D.', label: 'Bass, strum, strum' },
    { pattern: 'D.DUDU', label: 'Down, down up down up' },
  ],
  '2/4': [
    { pattern: 'D.D.', label: 'One strum a beat' },
    { pattern: 'D.DU', label: 'Down, down up' },
  ],
  '6/8': [
    { pattern: 'D..D..', label: 'Two strums a bar' },
    { pattern: 'D.DD.D', label: 'Down, down, down, down' },
  ],
};

export function timeKey(time: TimeSig): string {
  return `${time[0]}/${time[1]}`;
}

export function strumsFor(time: TimeSig): Array<{ pattern: string; label: string }> {
  return STRUMS[timeKey(time)] ?? STRUMS['4/4'];
}

export function emptyDraft(kind: 'strum' | 'melody'): Draft {
  return {
    id: null,
    title: '',
    artist: '',
    kind,
    time: [4, 4],
    tempo: 90,
    capo: 0,
    feel: null,
    bars: kind === 'strum' ? [['G', '.', '.', '.']] : [],
    strum: 'D.D.D.D.',
    parts: {},
    words: [],
    notes: [],
    pickup: 0,
  };
}

/** A bar as it is written in a chart: one chord when it lasts the bar, or one entry a beat. */
function barText(bar: string[]): string {
  const first = bar[0] && bar[0] !== '.' ? bar[0] : null;
  if (first && bar.slice(1).every((b) => b === '.' || b === '' || b === first)) return first;
  return bar.map((b) => (b === '' ? '.' : b)).join(' ');
}

/** The chords of a draft as a chart. */
export function chartOf(d: Draft): string {
  return d.bars.map(barText).join(' | ');
}

/** A chart read back into bars, one entry a counted beat. */
export function barsOf(chart: string, time: TimeSig): string[][] {
  const pulses = pulsesPerMeasure(time);
  const per = measureBeats(time) / pulses;
  return parseChart(chart, time).map((bar) => {
    const out: string[] = Array.from({ length: pulses }, () => '.');
    let at = 0;
    for (const c of bar) {
      const slot = Math.round(at / per);
      if (slot < pulses) out[slot] = c.symbol;
      at += c.beats;
    }
    return out;
  });
}

/** How long a note of the tune lasts, in beats. */
export function noteBeats(n: Pick<TuneNote, 'dur' | 'dotted'>): number {
  return DUR_BEATS[n.dur] * (n.dotted ? 1.5 : 1);
}

/**
 * The tune as a line of the app's notation, with where it has got to: how
 * many measures are written, and how many beats the last one still has room
 * for. A note is never allowed to run over a bar line, so every measure adds up.
 */
export function tuneLine(notes: TuneNote[], time: TimeSig, pickup: number): { line: string; measures: number; left: number } {
  const full = measureBeats(time);
  const bars: string[][] = [[]];
  let room = pickup > 0 ? pickup : full;
  for (const n of notes) {
    const beats = noteBeats(n);
    if (beats > room + 1e-9) continue;
    const dur = `${n.dur}${n.dotted ? '.' : ''}`;
    bars[bars.length - 1].push(n.rest ? `r${dur}` : `${noteName(OPEN_MIDI[n.string] + n.fret)}${dur}@${n.string}`);
    room -= beats;
    if (room < 1e-9) {
      bars.push([]);
      room = full;
    }
  }
  const open = bars[bars.length - 1].length > 0;
  const written = open ? bars : bars.slice(0, -1);
  return { line: written.map((b) => b.join(' ')).join(' | '), measures: written.length, left: open ? room : 0 };
}

/** Fill the last measure of a tune with a rest, so it can be played. */
export function closeTune(notes: TuneNote[], time: TimeSig, pickup: number): TuneNote[] {
  let { left } = tuneLine(notes, time, pickup);
  if (left < 1e-9) return notes;
  const out = notes.slice();
  const order: Array<[DurSym, boolean]> = [
    ['w', false],
    ['h', true],
    ['h', false],
    ['q', true],
    ['q', false],
    ['e', true],
    ['e', false],
    ['s', false],
  ];
  while (left > 1e-9) {
    const fit = order.find(([dur, dotted]) => noteBeats({ dur, dotted }) <= left + 1e-9);
    if (!fit) break;
    out.push({ string: 1, fret: 0, dur: fit[0], dotted: fit[1], rest: true });
    left -= noteBeats({ dur: fit[0], dotted: fit[1] });
  }
  return out;
}

export function newSongId(now: number = Date.now()): string {
  return `my-${now.toString(36)}`;
}

/** The parts of a draft, as the song keeps them. Bars before the first named part are called the start. */
function partsOf(d: Draft): SongPart[] | undefined {
  const starts = Object.keys(d.parts)
    .map(Number)
    .filter((i) => i >= 0 && i < d.bars.length && d.parts[i].trim())
    .sort((a, b) => a - b);
  if (starts.length === 0) return undefined;
  const out: SongPart[] = [];
  if (starts[0] > 0) out.push({ name: 'Start', from: 1, to: starts[0] });
  starts.forEach((s, i) => out.push({ name: d.parts[s].trim(), from: s + 1, to: (starts[i + 1] ?? d.bars.length) }));
  return out;
}

/** A draft as a song the app can play. */
export function draftToSong(d: Draft, id: string = d.id ?? newSongId()): Song {
  const base = {
    id,
    title: d.title.trim() || 'My song',
    origin: d.artist.trim() ? d.artist.trim() : 'Added by you',
    artist: d.artist.trim() || undefined,
    stage: 1,
    key: '',
    time: d.time,
    tempo: Math.round(Math.max(40, Math.min(200, d.tempo))),
    capo: d.capo > 0 ? d.capo : undefined,
    shelf: 'mine' as const,
    rights: 'own' as const,
    feel: d.feel ?? undefined,
  };
  if (d.kind === 'melody') {
    const notes = closeTune(d.notes, d.time, d.pickup);
    return { ...base, kind: 'melody', line: tuneLine(notes, d.time, d.pickup).line, pickup: d.pickup > 0 ? d.pickup : undefined };
  }
  const rows = Math.ceil(d.bars.length / ROW);
  const words = d.words.slice(0, rows);
  const lyrics: Array<[number, string]> | undefined = words.some((w) => w.trim())
    ? Array.from({ length: rows }, (_, r) => [Math.min(ROW, d.bars.length - r * ROW), (words[r] ?? '').trim()] as [number, string])
    : undefined;
  return { ...base, kind: 'strum', chart: chartOf(d), strum: d.strum, lyrics, parts: partsOf(d) };
}

/** Read a tune's line back into notes, for a song made here. A token it does not know ends the reading. */
function notesOf(line: string): TuneNote[] {
  const out: TuneNote[] = [];
  for (const tok of line.split(/[\s|]+/).filter(Boolean)) {
    const rest = /^r([whqes])(\.?)$/.exec(tok);
    if (rest) {
      out.push({ string: 1, fret: 0, dur: rest[1] as DurSym, dotted: rest[2] === '.', rest: true });
      continue;
    }
    const m = /^([A-G](?:#|b)?-?\d)([whqes])(\.?)@([1-6])$/.exec(tok);
    if (!m) break;
    const string = Number(m[4]) as StringNo;
    const midi = midiOf(m[1]);
    const fret = midi - OPEN_MIDI[string];
    if (fret < 0 || fret > 15) break;
    out.push({ string, fret, dur: m[2] as DurSym, dotted: m[3] === '.' });
  }
  return out;
}

function midiOf(name: string): number {
  const m = /^([A-G])(#|b)?(-?\d)$/.exec(name)!;
  const base: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  return base[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) + 1) * 12;
}

/** A saved song opened again in the editor. */
export function songToDraft(s: Song): Draft {
  const d = emptyDraft(s.kind === 'melody' ? 'melody' : 'strum');
  d.id = s.id;
  d.title = s.title;
  d.artist = s.artist ?? '';
  d.time = s.time;
  d.tempo = s.tempo;
  d.capo = s.capo ?? 0;
  d.feel = s.feel ?? null;
  if (s.kind === 'melody') {
    d.notes = notesOf(s.line ?? '');
    d.pickup = s.pickup ?? 0;
    return d;
  }
  d.bars = s.chart ? barsOf(s.chart, s.time) : [];
  d.strum = s.strum ?? strumsFor(s.time)[0].pattern;
  d.parts = {};
  for (const p of s.parts ?? []) if (p.name !== 'Start') d.parts[p.from - 1] = p.name;
  d.words = (s.lyrics ?? []).map(([, text]) => text);
  return d;
}

/** What is wrong with a draft, in words for the person writing it, or null when it is ready to keep. */
export function draftProblem(d: Draft): string | null {
  if (!d.title.trim()) return 'Give the song a name.';
  if (d.kind === 'strum') {
    if (d.bars.length === 0) return 'Add at least one bar of chords.';
    for (let i = 0; i < d.bars.length; i++) {
      const first = d.bars[i][0];
      if (!first || first === '.') return `Bar ${i + 1} needs a chord on its first beat.`;
      for (const c of d.bars[i]) if (c !== '.' && c !== '' && !isChordSymbol(c)) return `"${c}" in bar ${i + 1} is not a chord the app knows.`;
    }
  } else if (d.notes.filter((n) => !n.rest).length === 0) return 'Add at least one note to the tune.';
  return songProblem(draftToSong(d, d.id ?? 'my-draft'));
}

// ------------------------------------------------------------ to and from a file

const FILE_TAG = 'open-string-song';

/** A song as the text of a file, to hand to another device. */
export function songFile(song: Song): string {
  return JSON.stringify({ app: FILE_TAG, version: 1, song }, null, 2);
}

/** One song out of a file, under a new id, or null when it is not music the app can read. */
function readOne(s: Song, id: string): Song | null {
  if (!s || typeof s !== 'object' || typeof s.title !== 'string' || (s.kind !== 'strum' && s.kind !== 'melody' && s.kind !== 'pick') || !Array.isArray(s.time)) return null;
  // A song known from a record keeps that shelf, and may only ever be its chords. Anything else is the learner's own.
  const record = s.shelf === 'records' && s.kind === 'strum';
  const song: Song = { ...s, id, shelf: record ? 'records' : 'mine', rights: record ? 'chords-only' : 'own', stage: 1, origin: typeof s.origin === 'string' ? s.origin : 'Added by you' };
  if (record) {
    delete song.melody;
    delete song.lyrics;
    delete song.line;
  }
  return songProblem(song) === null ? song : null;
}

/**
 * Read a song from the text of a file. It is given a new id, so it never
 * writes over a song already here. Returns null when the file is not a song,
 * or holds music the app cannot read.
 */
export function readSongFile(text: string, id: string = newSongId()): Song | null {
  try {
    const parsed = JSON.parse(text) as { app?: string; song?: Song } | null;
    if (!parsed || parsed.app !== FILE_TAG || !parsed.song || typeof parsed.song !== 'object') return null;
    return readOne(parsed.song, id);
  } catch {
    return null;
  }
}

const PACK_TAG = 'open-string-songs';

/** Several songs as the text of one file. */
export function packFile(songs: Song[], name: string): string {
  return JSON.stringify({ app: PACK_TAG, version: 1, name, songs }, null, 2);
}

/**
 * Read a file that holds several songs, or one. Each gets an id made from its
 * title, so loading the same file twice replaces the songs and does not
 * double them. Songs the app cannot read are left out and counted.
 */
export function readSongs(text: string): { songs: Song[]; skipped: number } | null {
  try {
    const parsed = JSON.parse(text) as { app?: string; song?: Song; songs?: Song[] } | null;
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.app === FILE_TAG && parsed.song) {
      const one = readOne(parsed.song, newSongId());
      return one ? { songs: [one], skipped: 0 } : { songs: [], skipped: 1 };
    }
    if (parsed.app !== PACK_TAG || !Array.isArray(parsed.songs)) return null;
    const songs: Song[] = [];
    let skipped = 0;
    for (const s of parsed.songs) {
      const slug = typeof s?.title === 'string' ? s.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : '';
      const one = slug ? readOne(s, `my-${slug}${s.kind === 'melody' ? '-tune' : ''}`) : null;
      if (one) songs.push(one);
      else skipped++;
    }
    return { songs, skipped };
  } catch {
    return null;
  }
}
