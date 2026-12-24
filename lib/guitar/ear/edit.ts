/**
 * A song written out by ear, put right by hand.
 *
 * The ear gets most of a song and never quite all of it. A bar may want
 * another chord, the counting may have begun on the wrong beat of the bar, or
 * run twice as fast as a foot would tap. Each of those is one tap to mend,
 * and the chart stays tied to the recording through all of them.
 */

import { barsOf, draftToSong, songToDraft } from '../learn/mysongs';
import type { RecordMap, Song } from '../content/types';
import { moveChart, moveChord } from '../music/keys';
import { findParts } from './chart';

type Recorded = Song & { record: RecordMap };

export function isRecorded(song: Song): song is Recorded {
  return song.record !== undefined && song.chart !== undefined;
}

/** One counted beat of the chart: when it falls, what is played on it, and what the ear thought of its bar. */
interface Row {
  at: number;
  chord: string;
  others: string[];
  unsure: boolean;
}

const perBar = (song: Song): number => (song.time[0] === 3 ? 3 : 4);

function rowsOf(song: Recorded): Row[] {
  const per = perBar(song);
  let last = '';
  const unsure = new Set(song.record.unsure ?? []);
  return barsOf(song.chart!, song.time).flatMap((bar, b) =>
    bar.map((c, k) => {
      if (c !== '.' && c !== '') last = c;
      return { at: song.record.beats[b * per + k] ?? song.record.end, chord: last, others: song.record.others?.[b] ?? [], unsure: unsure.has(b) };
    }),
  );
}

function rebuilt(song: Recorded, rows: Row[], tempo = song.tempo): Song {
  const per = perBar(song);
  const count = Math.floor(rows.length / per);
  const bars: string[][] = [];
  const others: string[][] = [];
  const unsure: number[] = [];
  for (let b = 0; b < count; b++) {
    const bar = rows.slice(b * per, (b + 1) * per);
    bars.push(bar.map((r, k) => (k === 0 || r.chord !== bar[k - 1].chord ? r.chord : '.')));
    others.push(bar[0].others);
    if (bar[0].unsure) unsure.push(b);
  }
  const d = songToDraft(song);
  d.bars = bars;
  d.parts = {};
  d.tempo = tempo;
  const made = draftToSong(d, song.id);
  return {
    ...song,
    ...made,
    key: song.key,
    origin: song.origin,
    parts: findParts(bars),
    record: { ...song.record, beats: rows.slice(0, count * per).map((r) => r.at), end: rows[count * per]?.at ?? song.record.end, others, unsure: unsure.length > 0 ? unsure : undefined },
  };
}

/** The chord a bar opens with, and any others in it, in order. */
export function barChords(song: Song, bar: number): string[] {
  const out: string[] = [];
  let last = '';
  barsOf(song.chart ?? '', song.time).forEach((b, i) => {
    b.forEach((c, k) => {
      if (c !== '.' && c !== '') last = c;
      if (i === bar && last && (k === 0 || c !== '.') && out[out.length - 1] !== last) out.push(last);
    });
  });
  return out;
}

/** Bars that hold the same chords as this one and come between the same two, as the same bar of another verse does. */
export function likeBar(song: Song, bar: number): number[] {
  const bars = barsOf(song.chart ?? '', song.time);
  let last = '';
  const full = bars.map((b) =>
    b
      .map((c) => {
        if (c !== '.' && c !== '') last = c;
        return last;
      })
      .join(' '),
  );
  const out: number[] = [];
  full.forEach((t, i) => {
    if (i !== bar && t === full[bar] && full[i - 1] === full[bar - 1] && full[i + 1] === full[bar + 1]) out.push(i);
  });
  return out;
}

/** What a bar might be: the chords it is written as, then what else the ear made of it, likeliest first, as they are held with the capo where it is. */
export function barChoices(song: Song, bar: number): string[] {
  const now = barChords(song, bar);
  const map = song.record;
  if (!map) return now;
  const capo = song.capo ?? 0;
  // Seven steps along the line of fifths are one semitone, brought back to the middle of the line.
  let key = map.key - 7 * capo;
  while (key < -5) key += 12;
  while (key > 6) key -= 12;
  const also = (map.others?.[bar] ?? []).map((c) => moveChord(c, -capo, key));
  return Array.from(new Set([...now, ...also]));
}

/** Give one bar another chord, from end to end, and any others that are the same bar come round again. */
export function setBar(song: Song, bar: number, chord: string, also: number[] = []): Song {
  if (!isRecorded(song)) return song;
  const per = perBar(song);
  const change = new Set([bar, ...also]);
  const rows = rowsOf(song).map((r, i) => (change.has(Math.floor(i / per)) ? { ...r, chord, unsure: false } : r));
  return { ...rebuilt(song, rows), parts: song.parts };
}

/** Start every bar a number of beats later, for a song whose bars were counted from the wrong beat. */
export function shiftBars(song: Song, by = 1): Song {
  if (!isRecorded(song)) return song;
  const rows = rowsOf(song).slice(by);
  return rows.length >= perBar(song) * 2 ? rebuilt(song, rows) : song;
}

/** Can it be counted at half its speed, or twice, and still be a speed to strum at? */
export function canCount(song: Song, way: 'half' | 'double'): boolean {
  return isRecorded(song) && (way === 'half' ? song.tempo >= 84 && song.record.beats.length >= perBar(song) * 8 : song.tempo <= 96);
}

/** Count the song half as fast, or twice as fast, against the same recording. */
export function countSong(song: Song, way: 'half' | 'double'): Song {
  if (!canCount(song, way) || !isRecorded(song)) return song;
  const rows = rowsOf(song);
  if (way === 'half') return rebuilt(song, rows.filter((_, i) => i % 2 === 0), song.tempo / 2);
  const out: Row[] = [];
  rows.forEach((r, i) => {
    const next = rows[i + 1]?.at ?? song.record.end;
    out.push(r, { ...r, at: Math.round((r.at + next) / 2) });
  });
  return rebuilt(song, out, song.tempo * 2);
}

/** Put the capo somewhere else, and write the chords out again as they are then held. The song sounds the same. */
export function moveCapo(song: Song, capo: number): Song {
  const was = song.capo ?? 0;
  if (capo === was || !song.chart) return song;
  const out: Song = { ...song, chart: moveChart(song.chart, was - capo), capo: capo > 0 ? capo : undefined };
  if (song.lyrics) out.lyrics = song.lyrics.map(([bars, text]) => [bars, text.replace(/\[([^\]]+)\]/g, (_, c: string) => `[${moveChart(c, was - capo)}]`)]);
  if (capo === 0) delete out.capo;
  return out;
}

/** The place in the chart, in counted beats and parts of one, at a moment of the recording given in seconds. Before the first beat it is below 0. */
export function beatAt(map: RecordMap, seconds: number): number {
  const ms = seconds * 1000;
  const b = map.beats;
  if (b.length === 0) return 0;
  if (ms < b[0]) return (ms - b[0]) / Math.max(1, (b[1] ?? map.end) - b[0]);
  let lo = 0;
  let hi = b.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (b[mid] <= ms) lo = mid;
    else hi = mid - 1;
  }
  const next = b[lo + 1] ?? map.end;
  return lo + Math.min(1, (ms - b[lo]) / Math.max(1, next - b[lo]));
}

/** The moment of the recording, in seconds, at which a counted beat of the chart falls. */
export function timeOfBeat(map: RecordMap, beat: number): number {
  const b = map.beats;
  if (b.length === 0) return 0;
  const gap = (b[1] ?? map.end) - b[0];
  if (beat <= 0) return (b[0] + beat * gap) / 1000;
  if (beat >= b.length) return map.end / 1000;
  const i = Math.floor(beat);
  const next = b[i + 1] ?? map.end;
  return (b[i] + (beat - i) * (next - b[i])) / 1000;
}
