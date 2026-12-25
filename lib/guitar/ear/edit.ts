/**
 * A song written out by ear, put right by hand.
 *
 * The ear gets most of a song and never quite all of it. A bar may want
 * another chord, the counting may have begun on the wrong beat of the bar, or
 * run twice as fast as a foot would tap. Each of those is one tap to mend,
 * and the chart stays tied to the recording through all of them.
 */

import { barsOf, draftToSong, songToDraft } from '../learn/mysongs';
import type { RecordMap, Song, SongPart } from '../content/types';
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
  /** Not heard in the recording: it only makes the first bar or the last one whole. */
  fill?: boolean;
}

const perBar = (song: Song): number => (song.time[0] === 3 ? 3 : 4);

function rowsOf(song: Recorded): Row[] {
  const per = perBar(song);
  let last = '';
  const unsure = new Set(song.record.unsure ?? []);
  const [before, after] = song.record.fill ?? [0, 0];
  const bars = barsOf(song.chart!, song.time);
  const count = bars.length * per;
  return bars.flatMap((bar, b) =>
    bar.map((c, k) => {
      if (c !== '.' && c !== '') last = c;
      const i = b * per + k;
      return { at: song.record.beats[i] ?? song.record.end, chord: last, others: song.record.others?.[b] ?? [], unsure: unsure.has(b), fill: i < before || i >= count - after };
    }),
  );
}

/** What of a song is written out again with its bars. The rest of it stays as it was. */
interface Again {
  tempo?: number;
  /** The words, a line to each row of bars. */
  words?: string[];
  /** The named parts, as they fall in the new bars. */
  parts?: SongPart[];
  /** Beats heard before the first bar and left out of the chart. */
  lead?: number[];
  /** What the ear thought of each bar, where that is known better than from the beats the bar begins on. */
  marks?: Pick<RecordMap, 'others' | 'unsure'>;
}

/**
 * The song with its bars made anew from these beats. The last bar is made
 * whole with its last chord, so that nothing heard at the end is cut off.
 */
function rebuilt(song: Recorded, from: Row[], again: Again = {}): Song {
  const per = perBar(song);
  const rows = from.slice();
  // Beats that only made the last bar whole before are not needed for it now.
  let end = song.record.end;
  while (rows.length > 0 && rows[rows.length - 1].fill) end = rows.pop()!.at;
  const last = rows[rows.length - 1];
  const beat = Math.max(150, end - last.at);
  let after = 0;
  while (rows.length % per !== 0) {
    rows.push({ ...last, at: end, fill: true });
    end += beat;
    after++;
  }
  const before = rows.findIndex((r) => !r.fill);
  const count = rows.length / per;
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
  if (again.tempo) d.tempo = again.tempo;
  if (again.words) d.words = again.words;
  const made = draftToSong(d, song.id);
  // The last part goes on to the end, wherever that is now.
  const parts = again.parts?.filter((p) => p.from <= count).map((p, i, all) => ({ ...p, to: i === all.length - 1 ? count : Math.min(p.to, count) }));
  return {
    ...song,
    ...made,
    key: song.key,
    origin: song.origin,
    parts: parts && parts.length > 0 ? parts : findParts(bars),
    record: {
      ...song.record,
      beats: rows.map((r) => r.at),
      end,
      others,
      unsure: unsure.length > 0 ? unsure : undefined,
      ...again.marks,
      fill: before > 0 || after > 0 ? [before, after] : undefined,
      lead: again.lead && again.lead.length > 0 ? again.lead : undefined,
    },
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
  // Half way round, a key can be written either way, and the chart has chosen already.
  if (key === 6 && /[A-G]b/.test(song.chart ?? '')) key = -6;
  const also = (map.others?.[bar] ?? []).map((c) => moveChord(c, -capo, key));
  return Array.from(new Set([...now, ...also]));
}

/** Give one bar another chord, from end to end, and any others that are the same bar come round again. */
export function setBar(song: Song, bar: number, chord: string, also: number[] = []): Song {
  if (!isRecorded(song)) return song;
  const per = perBar(song);
  const change = new Set([bar, ...also]);
  const rows = rowsOf(song).map((r, i) => (change.has(Math.floor(i / per)) ? { ...r, chord, unsure: false } : r));
  return { ...rebuilt(song, rows, { lead: song.record.lead }), parts: song.parts };
}

/**
 * Start every bar a beat later, or a beat earlier with -1, for a song whose
 * bars were counted from the wrong beat. The beats that were heard are all
 * kept in mind, so the bars can be moved along and back again as often as it
 * takes, and no music is lost on the way.
 */
export function shiftBars(song: Song, by = 1): Song {
  if (!isRecorded(song)) return song;
  const per = perBar(song);
  const now = rowsOf(song);
  const before = now.findIndex((r) => !r.fill);
  if (now.filter((r) => !r.fill).length < per * 2) return song;
  const lead = song.record.lead ?? [];
  // From the first beat that was heard, and on through the ones that make the last bar whole.
  const all: Row[] = [...lead.map((at) => ({ ...now[before], at })), ...now.slice(before)];
  // Which of the beats that were heard the first whole bar begins on.
  const first = (lead.length - before + by + per * 2) % per;
  const beat = all[1].at - all[0].at;
  // One beat short of a whole bar in front, and there is time for it in the recording: the bar is made whole. With more than one missing, the music begins at the next bar.
  const whole = first === per - 1 && all[0].at >= beat;
  const left = whole ? 0 : first;
  // Moved a beat or two, a bar is still the same bar, and what the ear thought of it stays with it. With all but one of its beats left out, the first bar has gone.
  const gone = (left === per - 1 ? 1 : 0) - (lead.length === per - 1 ? 1 : 0);
  const { others, unsure } = song.record;
  const marks = { others: others && Array.from({ length: others.length }, (_, b) => others[b + gone] ?? []), unsure: unsure?.map((b) => b - gone).filter((b) => b >= 0) };
  const again = { words: linesOf(song), parts: song.parts, marks };
  return whole ? rebuilt(song, [{ ...all[0], at: all[0].at - beat, fill: true }, ...all], again) : rebuilt(song, all.slice(left), { ...again, lead: all.slice(0, left).map((r) => r.at) });
}

/** The words of a song, a line to each row of bars. */
function linesOf(song: Song): string[] {
  return songToDraft(song).words;
}

/** A line of words in two, at the gap between words nearest its middle. */
function inTwo(line: string): [string, string] {
  const gaps = Array.from(line.matchAll(/\s+/g), (m) => m.index ?? 0).filter((i) => i > 0);
  if (gaps.length === 0) return [line, ''];
  const at = gaps.reduce((best, i) => (Math.abs(i - line.length / 2) < Math.abs(best - line.length / 2) ? i : best), gaps[0]);
  return [line.slice(0, at).trim(), line.slice(at).trim()];
}

/** Can it be counted at half its speed, or twice, and still be a speed to strum at? */
export function canCount(song: Song, way: 'half' | 'double'): boolean {
  return isRecorded(song) && (way === 'half' ? song.tempo >= 84 && song.record.beats.length >= perBar(song) * 8 : song.tempo <= 96);
}

/** Count the song half as fast, or twice as fast, against the same recording. */
export function countSong(song: Song, way: 'half' | 'double'): Song {
  if (!canCount(song, way) || !isRecorded(song)) return song;
  const rows = rowsOf(song);
  const words = linesOf(song);
  // Words typed under the chords, and the names given to parts, go with the bars they were written against.
  if (way === 'half') {
    return rebuilt(
      song,
      rows.filter((_, i) => i % 2 === 0),
      {
        tempo: song.tempo / 2,
        words: Array.from({ length: Math.ceil(words.length / 2) }, (_, i) => [words[2 * i], words[2 * i + 1]].filter(Boolean).join(' ')),
        parts: song.parts?.map((p) => ({ ...p, from: Math.ceil(p.from / 2), to: Math.ceil(p.to / 2) })).filter((p, i, all) => i === 0 || p.to > all[i - 1].to).map((p, i, all) => (i > 0 && p.from <= all[i - 1].to ? { ...p, from: all[i - 1].to + 1 } : p)),
      },
    );
  }
  const out: Row[] = [];
  rows.forEach((r, i) => {
    const next = rows[i + 1]?.at ?? song.record.end;
    out.push(r, { ...r, at: Math.round((r.at + next) / 2) });
  });
  return rebuilt(song, out, { tempo: song.tempo * 2, words: words.flatMap(inTwo), parts: song.parts?.map((p) => ({ ...p, from: 2 * p.from - 1, to: 2 * p.to })) });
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
