/**
 * What is wrong with one song, checked on its own, so a shelf can be written
 * and checked without the rest of the songbook. The tests use it, and so
 * does the check of a file of songs before it is handed to a learner.
 */

import { chordPitchClasses, hasBookShape } from '../../music/chords';
import { chordsUsed, parseChart, parseScore, type Score, type ScoreSource } from '../../music/score';
import { measureBeats, pitchClass } from '../../music/theory';
import type { Song } from '../types';

const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const name = (midi: number) => `${NAMES[pitchClass(midi)]}${Math.floor(midi / 12) - 1}`;

function beatStrum(song: Song): string {
  const slots = Math.round(measureBeats(song.time) * 2);
  const six = song.time[1] === 8 && song.time[0] % 3 === 0;
  return Array.from({ length: slots }, (_, i) => (i % (six ? 3 : 2) === 0 ? 'D' : '.')).join('');
}

function source(song: Song): ScoreSource {
  return { time: song.time, tempo: song.tempo, pickup: song.pickup, line: song.line, chart: song.chart, strum: song.strum, pick: song.pick, variants: song.variants };
}

/** The tune of a song, and the chords that go under it, when it has both. */
function tuneAndChords(song: Song): { tune: Score; chords: Score } | null {
  const tuneLine = song.kind === 'melody' ? song.line : song.melody;
  const chart = song.kind === 'melody' ? song.backing : song.chart;
  if (!tuneLine || !chart) return null;
  return {
    tune: parseScore({ line: tuneLine, time: song.time, pickup: song.pickup, variants: song.variants }),
    chords: parseScore({ chart, time: song.time, strum: beatStrum(song), variants: song.variants }),
  };
}

/** Everything wrong with a song that is to sit on a shelf of the songbook. An empty list means it is sound. */
export function songFaults(song: Song, opts: { pack?: boolean } = {}): string[] {
  const out: string[] = [];
  const bad = (m: string) => out.push(`${song.id}: ${m}`);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(song.id ?? '')) bad('the id must be lower case words joined by hyphens');
  if (!opts.pack && song.id?.startsWith('my-')) bad('ids that begin my- are kept for the learner');
  if (!song.title) bad('no title');
  if (!song.origin) bad('no origin');
  if (typeof song.stage !== 'number' || song.stage < 1 || song.stage > 6) bad('stage must be 1 to 6');
  if (!(typeof song.level === 'number' && song.level >= 1 && song.level <= 5)) bad('level must be 1 to 5');
  if (!(song.about ?? song.note)) bad('needs a line about it');
  if (!(song.tempo >= 50 && song.tempo <= 184)) bad(`tempo ${song.tempo} is outside 50 to 184`);
  if (song.year !== undefined && !(song.year >= 1900 && song.year <= 2026)) bad(`year ${song.year}`);
  for (const text of [song.title, song.origin, song.about, song.note, ...(song.lyrics ?? []).map((l) => l[1])]) {
    if (text && /[—–]| -- |\be\.g\./.test(text)) bad(`plain words only, no long dashes or "e.g.": "${text}"`);
  }

  if (opts.pack) {
    if (song.shelf !== 'records') bad('a song from a record sits on the records shelf');
    if (song.rights !== 'chords-only') bad('a song from a record is chords only');
    if (song.kind !== 'strum') bad('a song from a record is strummed');
    if (song.melody || song.lyrics || song.line || song.backing) bad('a song from a record carries no tune and no words');
    if (!song.artist || !song.year) bad('a song from a record names who made it known, and the year');
    if (!song.parts || song.parts.length === 0) bad('a song from a record needs its parts named');
  } else {
    if (!['jams', 'folk', 'styles', 'pieces'].includes(song.shelf ?? '')) bad('shelf must be jams, folk, styles or pieces');
    if (!['original', 'public-domain'].includes(song.rights ?? '')) bad('rights must be original or public-domain');
    if (song.rights === 'public-domain') {
      const years = ((song.source ?? '').match(/\b1[5-9]\d\d\b/g) ?? []).map(Number);
      const traditional = /traditional/i.test(song.source ?? '');
      if (!song.source) bad('a public domain song needs its source');
      else if (!traditional && years.length === 0) bad('the source needs a year, or to say it is traditional');
      for (const y of years) if (y > 1930) bad(`the source names ${y}, which is after 1930`);
      for (const w of song.writers ?? []) if (!(w.died <= 1955)) bad(`${w.name} died in ${w.died}, which is after 1955`);
      if (!song.writers && !traditional && years.length > 0 && Math.max(...years) > 1885) bad('no writers are named, so the source must be 1885 or earlier, or traditional');
    }
  }

  if (song.kind === 'melody' && !song.line) bad('a tune needs a line');
  if (song.kind !== 'melody' && !song.chart) bad('a strummed or picked song needs a chart');
  if (song.kind === 'pick' && !song.pick) bad('a picked song needs a picking pattern');
  if (song.kind !== 'melody' && song.backing) bad('backing is for tunes; a strummed song has its chart');

  let score: Score;
  try {
    score = parseScore(source(song));
  } catch (err) {
    bad(`cannot be read as music: ${err instanceof Error ? err.message : String(err)}`);
    return out;
  }
  const bars = score.measureCount;
  const full = bars - (score.pickup > 0 ? 1 : 0);
  if (bars === 0) bad('no music');
  for (const c of chordsUsed(score)) if (!hasBookShape(c)) bad(`uses ${c}, which has no shape`);

  // A tune the learner picks stays where a beginner can reach it.
  if (song.kind === 'melody') {
    for (const e of score.events) {
      if (e.kind !== 'note') continue;
      if (e.midi < 40) bad(`bar ${e.measure + 1}: ${name(e.midi)} is below the guitar`);
      if (e.place.fret > 12) bad(`bar ${e.measure + 1}: ${name(e.midi)} sits at fret ${e.place.fret}`);
      else if (e.place.fret > 5 && (song.level ?? 1) < 4) bad(`bar ${e.measure + 1}: ${name(e.midi)} sits at fret ${e.place.fret}, too far up for level ${song.level}`);
    }
  }

  if (song.parts) {
    const p = song.parts;
    if (p[0].from !== 1 || p[p.length - 1].to !== bars) bad(`the parts must run from bar 1 to bar ${bars}`);
    for (let i = 1; i < p.length; i++) if (p[i].from !== p[i - 1].to + 1) bad(`part ${p[i].name} does not follow on from ${p[i - 1].name}`);
    for (const part of p) if (!part.name || part.to < part.from) bad('a part needs a name and at least one bar');
  }
  if (song.sections) {
    const s = song.sections;
    if (s[0][0] !== 1 || s[s.length - 1][1] !== bars) bad(`the sections must run from bar 1 to bar ${bars}`);
    for (let i = 1; i < s.length; i++) if (s[i][0] !== s[i - 1][1] + 1) bad('the sections must follow on from each other');
  }
  if (song.loop) {
    if (bars > 16) bad(`a loop is 16 bars at most, and this has ${bars}`);
    if (!((song.slow ?? song.tempo * 0.6) < song.tempo)) bad('a loop starts slower than its written speed');
  }

  // A tune and the chords under it are the same length.
  for (const [label, line, chart] of [
    ['melody', song.melody, song.chart],
    ['backing', song.line, song.backing],
  ] as const) {
    if (!line || !chart) continue;
    try {
      const tune = parseScore({ line, time: song.time, pickup: song.pickup, variants: song.variants });
      const under = parseChart(chart, song.time);
      const tuneBars = tune.measureCount - (song.pickup ? 1 : 0);
      if (tuneBars !== under.length) bad(`${label}: the tune has ${tuneBars} full bars and the chords have ${under.length}`);
      for (const bar of under) for (const c of bar) if (!hasBookShape(c.symbol)) bad(`${label} uses ${c.symbol}, which has no shape`);
    } catch (err) {
      bad(`${label} cannot be read: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  if (song.lyrics && song.chart) {
    const under = parseChart(song.chart, song.time);
    const total = song.lyrics.reduce((a, [n]) => a + n, 0);
    if (total !== under.length) bad(`the words cover ${total} bars and the chart has ${under.length}`);
    else {
      let at = 0;
      for (const [n, text] of song.lyrics) {
        const inChart: string[] = [];
        for (const bar of under.slice(at, at + n)) for (const c of bar) if (inChart[inChart.length - 1] !== c.symbol) inChart.push(c.symbol);
        const marked = Array.from(text.matchAll(/\[([^\]]+)\]/g)).map((m) => m[1]);
        const tail = inChart.slice(inChart.length - marked.length);
        if (marked.join(' ') !== tail.join(' ') || inChart.length - marked.length > 1) bad(`words "${text}" mark ${marked.join(' ') || 'no chords'}, and bars ${at + 1} to ${at + n} have ${inChart.join(' ')}`);
        at += n;
      }
    }
  }
  void full;
  return out;
}

/**
 * A tune set against its chords, bar by bar, for a person to read. A note
 * that falls on a counted beat and is not in the chord is marked with "!".
 * A few of those are passing notes. A bar full of them usually means a wrong
 * note, a wrong chord, or a bar that has slipped.
 */
export function tuneReport(song: Song): string {
  let both: ReturnType<typeof tuneAndChords>;
  try {
    both = tuneAndChords(song);
  } catch (err) {
    return `${song.id}: cannot be read: ${err instanceof Error ? err.message : String(err)}`;
  }
  if (!both) return `${song.id}: ${song.kind}, no tune set against chords`;
  const { tune, chords } = both;
  const strums = chords.events.filter((e) => e.kind === 'strum');
  const chordAt = (t: number) => {
    let c = '';
    for (const s of strums) if (s.kind === 'strum' && s.start <= t + 1e-6) c = s.chord;
    return c;
  };
  const pulse = song.time[1] === 8 && song.time[0] % 3 === 0 ? 1.5 : 1;
  const lines: string[] = [];
  let onBeat = 0;
  let off = 0;
  let low = 127;
  let high = 0;
  const count = tune.measureCount;
  for (let m = 0; m < count; m++) {
    const notes = tune.events.filter((e) => e.kind === 'note' && e.measure === m);
    const cells: string[] = [];
    let chord = '';
    for (const e of notes) {
      if (e.kind !== 'note' || e.tied) continue;
      low = Math.min(low, e.midi);
      high = Math.max(high, e.midi);
      const t = e.start - tune.pickup;
      const c = t < 0 ? '' : chordAt(t);
      if (c && c !== chord) {
        chord = c;
        cells.push(`[${c}]`);
      }
      const beat = Math.abs(t / pulse - Math.round(t / pulse)) < 1e-6;
      let mark = '';
      if (c && beat) {
        onBeat++;
        if (!chordPitchClasses(c).includes(pitchClass(e.midi))) {
          off++;
          mark = '!';
        }
      }
      cells.push(`${name(e.midi)}${mark}`);
    }
    const label = tune.pickup > 0 ? (m === 0 ? 'pickup' : `bar ${m}`) : `bar ${m + 1}`;
    lines.push(`  ${label.padEnd(7)} ${cells.join(' ')}`);
  }
  const pct = onBeat ? Math.round((100 * (onBeat - off)) / onBeat) : 100;
  return `${song.id} (${song.key}, ${song.time.join('/')}): ${pct}% of notes on the beat are in the chord, range ${name(low)} to ${name(high)}\n${lines.join('\n')}`;
}
