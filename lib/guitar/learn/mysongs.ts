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

import { isBuiltIn, songCapo, songProblem } from '../content/catalog';
import type { RecordMap, Song, SongFeel, SongPart } from '../content/types';
import { isChordSymbol } from '../music/chords';
import { parseChart, parseScore, type Score } from '../music/score';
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

/** The times a song can be written in here, and what the editor calls them. */
export const TIMES: Array<{ value: string; label: string; time: TimeSig }> = [
  { value: '4/4', label: 'Four', time: [4, 4] },
  { value: '3/4', label: 'Three', time: [3, 4] },
  { value: '6/8', label: 'Six eight', time: [6, 8] },
];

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
 *
 * Frets are counted from the capo, as songbooks print tab, and each note is
 * written as it sounds, which is how the app's notation takes a capo.
 */
export function tuneLine(notes: TuneNote[], time: TimeSig, pickup: number, capo = 0): { line: string; measures: number; left: number } {
  const full = measureBeats(time);
  const bars: string[][] = [[]];
  let room = pickup > 0 ? pickup : full;
  for (const n of notes) {
    const beats = noteBeats(n);
    if (beats > room + 1e-9) continue;
    const dur = `${n.dur}${n.dotted ? '.' : ''}`;
    bars[bars.length - 1].push(n.rest ? `r${dur}` : `${noteName(OPEN_MIDI[n.string] + capo + n.fret)}${dur}@${n.string}`);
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
    return { ...base, kind: 'melody', line: tuneLine(notes, d.time, d.pickup, d.capo).line, pickup: d.pickup > 0 ? d.pickup : undefined };
  }
  const rows = Math.ceil(d.bars.length / ROW);
  const words = d.words.slice(0, rows);
  const lyrics: Array<[number, string]> | undefined = words.some((w) => w.trim())
    ? Array.from({ length: rows }, (_, r) => [Math.min(ROW, d.bars.length - r * ROW), (words[r] ?? '').trim()] as [number, string])
    : undefined;
  return { ...base, kind: 'strum', chart: chartOf(d), strum: d.strum, lyrics, parts: partsOf(d) };
}

/** How many bars a song has, from its written music. */
function barCount(s: Song): number {
  const text = s.kind === 'melody' ? s.line : s.chart;
  return (text ?? '').split('|').filter((b) => b.trim()).length;
}

/** What sounds in each bar, with a chord that rings on from the bar before written out. */
function ringing(bars: string[][]): string[] {
  let last = '';
  return bars.map((bar) =>
    bar
      .map((c) => {
        if (c !== '.' && c !== '') last = c;
        return last;
      })
      .join(' '),
  );
}

/**
 * Where a song's beats fall in its recording, once bars have been taken off
 * the end of the chart or added there. With bars gone or come anywhere else
 * the chart no longer lines up with the recording, and there is no map.
 */
function mapFor(map: RecordMap, was: string[][], now: string[][], per: number): RecordMap | undefined {
  const a = ringing(was);
  const b = ringing(now);
  const n = b.length;
  if (map.beats.length !== a.length * per || !a.slice(0, n).every((bar, i) => i >= n || bar === b[i])) return undefined;
  const front = map.fill?.[0] ?? 0;
  const fill: RecordMap['fill'] = front > 0 ? [front, 0] : undefined;
  if (n < a.length) return { ...map, beats: map.beats.slice(0, n * per), end: map.beats[n * per], others: map.others?.slice(0, n), unsure: map.unsure?.filter((x) => x < n), fill };
  const beats = map.beats.slice();
  let end = map.end;
  const beat = Math.max(150, end - beats[beats.length - 1]);
  for (; beats.length < n * per; end += beat) beats.push(end);
  return { ...map, beats, end, others: map.others ? [...map.others, ...b.slice(a.length).map(() => [])] : undefined, fill };
}

/**
 * A draft kept over the song it was opened from. The editor shows only some
 * of a song: what it does not show, such as a tune to hear over the chords, or
 * the year of the record, is kept as it was. Music written against the bars,
 * such as the chords under a tune, is let go once the number of bars changes,
 * since it would no longer line up.
 */
export function keepSong(d: Draft, old?: Song): Song {
  const made = draftToSong(d, old?.id ?? d.id ?? newSongId());
  if (!old) return made;
  const song: Song = { ...old, ...made, key: old.key || made.key };
  if ((old.artist ?? '') === (made.artist ?? '')) song.origin = old.origin;
  // Parts are what the editor writes. Phrases from a file would stand in front of them.
  delete song.sections;
  if (barCount(old) !== barCount(made) || timeKey(old.time) !== timeKey(made.time)) {
    delete song.melody;
    delete song.backing;
    // With bars taken out of the middle it no longer lines up with the recording it was heard in. The editor asks before that is kept.
    song.record = old.record && old.chart && made.chart && timeKey(old.time) === timeKey(made.time) ? mapFor(old.record, barsOf(old.chart, old.time), barsOf(made.chart, made.time), pulsesPerMeasure(made.time)) : undefined;
    if (made.kind !== 'melody') delete song.pickup;
  }
  for (const key of Object.keys(song) as Array<keyof Song>) if (song[key] === undefined) delete song[key];
  return song;
}

/** Read a tune's line back into notes, for a song made here, or null when any of it is written in a way the editor does not write. */
function notesOf(line: string, capo = 0): TuneNote[] | null {
  const out: TuneNote[] = [];
  for (const tok of line.split(/[\s|]+/).filter(Boolean)) {
    const rest = /^r([whqes])(\.?)$/.exec(tok);
    if (rest) {
      out.push({ string: 1, fret: 0, dur: rest[1] as DurSym, dotted: rest[2] === '.', rest: true });
      continue;
    }
    const m = /^([A-G](?:#|b)?-?\d)([whqes])(\.?)@([1-6])$/.exec(tok);
    if (!m) return null;
    const string = Number(m[4]) as StringNo;
    const fret = midiOf(m[1]) - OPEN_MIDI[string] - capo;
    if (fret < 0 || fret > 15) return null;
    out.push({ string, fret, dur: m[2] as DurSym, dotted: m[3] === '.' });
  }
  return out;
}

/** The measure each note of a tune falls in, counted from 0, as tuneLine lays them out. A note that does not fit is in none. */
function measureOfEach(notes: TuneNote[], time: TimeSig, pickup: number): number[] {
  const full = measureBeats(time);
  let room = pickup > 0 ? pickup : full;
  let measure = 0;
  return notes.map((n) => {
    const beats = noteBeats(n);
    if (beats > room + 1e-9) return -1;
    const at = measure;
    room -= beats;
    if (room < 1e-9) {
      measure++;
      room = full;
    }
    return at;
  });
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
    d.pickup = s.pickup ?? 0;
    const notes = notesOf(s.line ?? '', d.capo) ?? [];
    // A tune kept part way through a bar had the bar filled with rests to be played. Those come off again, so the next note goes where the tune stopped.
    const at = measureOfEach(notes, d.time, d.pickup);
    let last = notes.length - 1;
    while (last >= 0 && notes[last].rest) last--;
    while (notes.length - 1 > last && last >= 0 && at[notes.length - 1] === at[last]) notes.pop();
    d.notes = notes;
    return d;
  }
  d.bars = s.chart ? barsOf(s.chart, s.time) : [];
  d.strum = s.strum ?? strumsFor(s.time)[0].pattern;
  d.parts = {};
  for (const p of s.parts ?? []) if (p.name !== 'Start') d.parts[p.from - 1] = p.name;
  d.words = (s.lyrics ?? []).map(([, text]) => text);
  return d;
}

/** The notes of a score, as what sounds when, for telling whether two ways of writing a tune are the same tune. */
function soundOf(score: Score): string {
  const notes: number[][] = [];
  for (const e of score.events) if (e.kind === 'note' && !e.tied) notes.push([e.midi, e.start, e.dur, e.place.string]);
  return JSON.stringify([score.measureCount, notes]);
}

/** Lines of words with the empty ones at the end left off, trimmed, for comparing. */
function wordsOf(lyrics: Song['lyrics']): string {
  const out = (lyrics ?? []).map(([bars, text]) => [bars, text.trim()]);
  while (out.length > 0 && out[out.length - 1][1] === '') out.pop();
  return JSON.stringify(out);
}

/**
 * Can the editor open this song and keep it again without changing its
 * music? A song made here always can. One that came in from a file may be
 * written in ways the editor does not write: a picking pattern, a tie, words
 * over a different number of bars. Opening that would cut it short, so it is
 * played as it is and not changed here.
 */
export function canEdit(s: Song): boolean {
  // A song known from a record is only ever its chords, so it is never opened where words or a tune could be written into it.
  if (s.shelf === 'records' || s.rights === 'chords-only') return false;
  if (s.kind === 'pick' || !TIMES.some((t) => timeKey(t.time) === timeKey(s.time))) return false;
  try {
    const back = draftToSong(songToDraft(s), s.id);
    if (s.kind === 'melody') {
      if (notesOf(s.line ?? '', s.capo ?? 0) === null) return false;
      const was = parseScore({ line: s.line, time: s.time, pickup: s.pickup, capo: s.capo });
      const now = parseScore({ line: back.line, time: back.time, pickup: back.pickup, capo: back.capo });
      return soundOf(was) === soundOf(now);
    }
    if (!s.chart || JSON.stringify(parseChart(s.chart, s.time)) !== JSON.stringify(parseChart(back.chart ?? '', s.time))) return false;
    return wordsOf(s.lyrics) === wordsOf(back.lyrics) && JSON.stringify(s.parts ?? []) === JSON.stringify(back.parts ?? []);
  } catch {
    return false;
  }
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

const FEELS: SongFeel[] = ['rock', 'ballad', 'shuffle', 'folk', 'country', 'waltz', 'sixeight', 'latin', 'reggae', 'rocknroll', 'motown'];

/** Text from a file, trimmed, or nothing when it is not text or is empty. */
function textIn(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
}

/** A whole number from a file, when it is one and lies between the two given, or nothing. */
function wholeIn(v: unknown, lo: number, hi: number): number | undefined {
  return typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi ? v : undefined;
}

/** Does this read as music, on its own? */
function reads(src: Parameters<typeof parseScore>[0]): boolean {
  try {
    return parseScore(src).measureCount > 0;
  } catch {
    return false;
  }
}

/**
 * One song out of a file, under the id given, or null when it is not music
 * the app can read. A file may be written anywhere, so nothing is taken on
 * trust: each field is read by name and kept only when it has the shape the
 * app expects, and anything else is left behind.
 */
function readOne(raw: unknown, id: string): Song | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || isBuiltIn(id)) return null;
  const s = raw as Record<string, unknown>;
  const title = textIn(s.title);
  const kind = s.kind;
  if (!title || (kind !== 'strum' && kind !== 'melody' && kind !== 'pick')) return null;
  const t = s.time;
  if (!Array.isArray(t) || t.length !== 2 || wholeIn(t[0], 1, 16) === undefined || ![2, 4, 8, 16].includes(t[1])) return null;
  const time: TimeSig = [t[0], t[1]];
  // A song known from a record may only ever be its chords, strummed. Anything else is the learner's own.
  const record = s.shelf === 'records' || s.rights === 'chords-only';
  if (record && kind !== 'strum') return null;
  const song: Song = {
    id,
    title,
    origin: textIn(s.origin) ?? 'Added by you',
    stage: 1,
    kind,
    key: textIn(s.key) ?? '',
    time,
    tempo: typeof s.tempo === 'number' && Number.isFinite(s.tempo) ? Math.round(Math.max(40, Math.min(200, s.tempo))) : 90,
    shelf: record ? 'records' : 'mine',
    rights: record ? 'chords-only' : 'own',
  };
  if (kind === 'melody') song.line = textIn(s.line);
  else {
    song.chart = textIn(s.chart);
    if (kind === 'pick') song.pick = textIn(s.pick);
    else song.strum = textIn(s.strum);
  }
  if (kind === 'pick' && !song.pick) return null;
  if (typeof s.pickup === 'number' && s.pickup > 0 && s.pickup < measureBeats(time)) song.pickup = s.pickup;
  song.capo = wholeIn(s.capo, 1, 12);
  song.artist = textIn(s.artist);
  song.year = wholeIn(s.year, 1000, 2100);
  song.level = wholeIn(s.level, 1, 5);
  song.about = textIn(s.about);
  song.note = textIn(s.note);
  if (FEELS.includes(s.feel as SongFeel)) song.feel = s.feel as SongFeel;
  const variants = s.variants;
  if (variants && typeof variants === 'object' && !Array.isArray(variants) && Object.values(variants).every((v) => typeof v === 'string')) song.variants = { ...(variants as Record<string, string>) };
  // The music itself, read as the rest of the app reads it.
  if (songProblem(song) !== null) return null;
  let measures = 0;
  try {
    measures = parseScore({ time, tempo: song.tempo, pickup: song.pickup, line: song.line, chart: song.chart, strum: song.strum, pick: song.pick, variants: song.variants, capo: songCapo(song) }).measureCount;
  } catch {
    return null;
  }
  // What goes with the music is kept only when it fits it.
  const melody = textIn(s.melody);
  if (!record && kind !== 'melody' && melody && reads({ line: melody, time, pickup: song.pickup })) song.melody = melody;
  const backing = textIn(s.backing);
  if (kind === 'melody' && backing && reads({ chart: backing, time })) song.backing = backing;
  const lyrics = s.lyrics;
  if (!record && Array.isArray(lyrics) && lyrics.length > 0 && lyrics.every((l) => Array.isArray(l) && l.length === 2 && wholeIn(l[0], 1, measures) !== undefined && typeof l[1] === 'string')) {
    song.lyrics = (lyrics as Array<[number, string]>).map(([bars, text]) => [bars, text] as [number, string]);
  }
  const parts = s.parts;
  if (Array.isArray(parts) && parts.length > 0 && parts.every((p) => p && typeof p === 'object' && textIn(p.name) && wholeIn(p.from, 1, measures) !== undefined && wholeIn(p.to, p.from, measures) !== undefined)) {
    song.parts = (parts as SongPart[]).map((p) => ({ name: p.name.trim(), from: p.from, to: p.to }));
  }
  const sections = s.sections;
  if (Array.isArray(sections) && sections.length > 0 && sections.every((x) => Array.isArray(x) && x.length === 2 && wholeIn(x[0], 1, measures) !== undefined && wholeIn(x[1], x[0], measures) !== undefined)) {
    song.sections = (sections as Array<[number, number]>).map(([a, b]) => [a, b] as [number, number]);
  }
  // The places of the beats in a recording go with the song. The recording itself does not travel, so it has to be found again.
  if (kind === 'strum' && !record) song.record = recordIn(s.record, measures * time[0]);
  for (const key of Object.keys(song) as Array<keyof Song>) if (song[key] === undefined) delete song[key];
  return song;
}

/** What a song keeps of the recording it was written out from, when it fits the song: one place in time for each counted beat, each after the one before. */
function recordIn(v: unknown, beats: number): RecordMap | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const r = v as Record<string, unknown>;
  const at = r.beats;
  if (!Array.isArray(at) || at.length !== beats || !at.every((t, i) => typeof t === 'number' && Number.isFinite(t) && t >= 0 && (i === 0 || t > (at[i - 1] as number)))) return undefined;
  if (typeof r.end !== 'number' || !Number.isFinite(r.end) || r.end <= (at[at.length - 1] as number)) return undefined;
  if (typeof r.tuning !== 'number' || !(r.tuning > 380 && r.tuning < 480)) return undefined;
  const out: RecordMap = { beats: at as number[], end: r.end, tuning: r.tuning, key: wholeIn(r.key, -7, 8) ?? 0, kept: false };
  const bars = Array.isArray(r.others) ? r.others : [];
  if (bars.length > 0 && bars.every((b) => Array.isArray(b) && b.every((c) => typeof c === 'string' && isChordSymbol(c)))) out.others = bars as string[][];
  const unsure = r.unsure;
  if (Array.isArray(unsure) && unsure.length > 0 && unsure.every((n) => wholeIn(n, 0, beats) !== undefined)) out.unsure = unsure as number[];
  const fill = r.fill;
  if (Array.isArray(fill) && fill.length === 2 && fill.every((n) => wholeIn(n, 0, 3) !== undefined)) out.fill = [fill[0] as number, fill[1] as number];
  const lead = r.lead;
  if (Array.isArray(lead) && lead.length > 0 && lead.length < 4 && lead.every((t, i) => typeof t === 'number' && t >= 0 && t < ((lead[i + 1] as number | undefined) ?? (at[0] as number)))) out.lead = lead as number[];
  return out;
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

/** Words as they can go into an id: "Don't Think Twice" is "don-t-think-twice". */
function slugOf(v: unknown): string {
  return typeof v === 'string' ? v.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : '';
}

/**
 * The id a song from a file of songs is kept under, made from its title so
 * the same file loaded again gives the same ids. Two songs of one name in the
 * file are told apart by who made them known, or else by a number, and an id
 * the songbook already uses for a song of its own is never taken.
 */
function fileId(s: { title?: unknown; artist?: unknown; kind?: unknown } | null | undefined, seen: Set<string>): string | null {
  const slug = slugOf(s?.title);
  if (!s || !slug) return null;
  const first = `my-${slug}${s.kind === 'melody' ? '-tune' : ''}`;
  const taken = (id: string) => seen.has(id) || isBuiltIn(id);
  const by = slugOf(s.artist);
  const base = taken(first) && by ? `${first}-${by}` : first;
  let id = base;
  for (let n = 2; taken(id); n++) id = `${base}-${n}`;
  seen.add(id);
  return id;
}

/**
 * Read a file that holds several songs, or one. Each gets an id made from its
 * title, so loading the same file twice replaces the songs and does not
 * double them. Songs the app cannot read are left out and counted.
 */
export function readSongs(text: string): { songs: Song[]; skipped: number } | null {
  try {
    const parsed = JSON.parse(text) as { app?: string; song?: unknown; songs?: unknown } | null;
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.app === FILE_TAG && parsed.song) {
      const one = readOne(parsed.song, newSongId());
      return one ? { songs: [one], skipped: 0 } : { songs: [], skipped: 1 };
    }
    if (parsed.app !== PACK_TAG || !Array.isArray(parsed.songs)) return null;
    const songs: Song[] = [];
    const seen = new Set<string>();
    let skipped = 0;
    for (const s of parsed.songs as Array<{ title?: unknown; artist?: unknown; kind?: unknown } | null>) {
      const id = fileId(s, seen);
      const one = id ? readOne(s, id) : null;
      if (one) songs.push(one);
      else skipped++;
    }
    return { songs, skipped };
  } catch {
    return null;
  }
}
