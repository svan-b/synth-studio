/**
 * Reads MusicXML, the format every notation program can write, into a `Sheet`.
 *
 * What is kept is what is played: notes, rests, ties, the shape they are
 * written in, fingering, clefs, keys, meters, chord symbols and the tempo.
 * What is left out is said: grace notes, repeats after the first time through,
 * and jumps back to the beginning or to a sign.
 */

import type { Clef } from '../music/score';
import { KEYS, measureBeats, pitchClass, pitchToMidi, transposePitch, type DurSym, type Mode, type Pitch, type TimeSig } from '../music/theory';
import { child, children, numberOf, parseXml, textOf, type XmlNode } from './xml';
import { knownTuplet, type Sheet, type SheetChord, type SheetMeasure, type SheetStaff, type Unit, type Written } from './sheet';

const EPS = 1e-3;
const LETTER: Record<string, number> = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };
const SYMS: Record<string, DurSym> = { whole: 'w', half: 'h', quarter: 'q', eighth: 'e', '16th': 's', '32nd': 'z' };
const BEAT_UNIT: Record<string, number> = { whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25 };

/** Chord symbols the app knows, for each kind a file can name. Larger chords come down to the seventh they are built on. */
const KINDS: Record<string, string> = {
  major: '',
  minor: 'm',
  augmented: 'aug',
  diminished: 'dim',
  dominant: '7',
  'major-seventh': 'maj7',
  'minor-seventh': 'm7',
  'diminished-seventh': 'dim7',
  'half-diminished': 'm7b5',
  'major-sixth': '6',
  'minor-sixth': 'm6',
  'suspended-second': 'sus2',
  'suspended-fourth': 'sus4',
};
const SIMPLER: Record<string, string> = {
  power: '',
  pedal: '',
  'augmented-seventh': 'aug',
  'major-minor': 'm',
  'dominant-ninth': '7',
  'dominant-11th': '7',
  'dominant-13th': '7',
  'major-ninth': 'maj7',
  'major-11th': 'maj7',
  'major-13th': 'maj7',
  'minor-ninth': 'm7',
  'minor-11th': 'm7',
  'minor-13th': 'm7',
};

/** Speeds for the words that stand where a number is not given. */
const TEMPO_WORDS: Array<[RegExp, number]> = [
  [/\b(largo|grave)\b/i, 50],
  [/\b(lento|langsam|lent)\b/i, 58],
  [/\badagio\b/i, 66],
  [/\bandantino\b/i, 88],
  [/\b(andante|gehend)\b/i, 80],
  [/\b(moderato|mässig)\b/i, 104],
  [/\ballegretto\b/i, 112],
  [/\b(vivace|lebhaft)\b/i, 152],
  [/\b(presto|schnell)\b/i, 176],
  [/\ballegro\b/i, 132],
];

export function keyName(fifths: number, mode: Mode): string {
  const sig = Math.max(-7, Math.min(7, Math.round(fifths)));
  return Object.values(KEYS).find((k) => k.signature === sig && k.mode === mode)?.id ?? 'C';
}

interface PartReading {
  id: string;
  name: string;
  /** For each staff, for each measure. */
  units: Unit[][][];
  clefs: Clef[][];
  lengths: number[];
  times: TimeSig[];
  fifths: number[];
  modes: Array<Mode | null>;
  implicit: boolean[];
  /** Which ending, if any, each measure belongs to. */
  endings: Array<string | null>;
  repeatEnds: boolean[];
  chords: SheetChord[];
  tempos: number[];
  words: string[];
}

interface Counts {
  grace: number;
  repeats: boolean;
  jumps: boolean;
  simplerChords: boolean;
}

/** The measures of one part, whichever way round the file is written. */
function measuresOf(root: XmlNode, id: string): XmlNode[] {
  if (root.name === 'score-timewise') {
    return children(root, 'measure').map((m) => {
      const part = children(m, 'part').find((p) => p.attrs.id === id);
      return { name: 'measure', attrs: m.attrs, children: part?.children ?? [], text: '' };
    });
  }
  return children(children(root, 'part').find((p) => p.attrs.id === id), 'measure');
}

function clefOf(node: XmlNode): Clef | null {
  const sign = textOf(node, 'sign');
  if (sign === 'G') return 'treble';
  if (sign === 'F') return 'bass';
  if (sign !== 'C') return null;
  // An alto or tenor clef has no place here. It is written in whichever of the two lies nearer.
  return (numberOf(node, 'line') ?? 3) >= 4 ? 'bass' : 'treble';
}

function writtenAs(note: XmlNode): Written | undefined {
  const sym = SYMS[textOf(note, 'type') ?? ''];
  if (!sym) return undefined;
  const dots = children(note, 'dot').length;
  if (dots > 2) return undefined;
  const change = child(note, 'time-modification');
  if (!change) return { sym, dots, tuplet: 0 };
  const actual = numberOf(change, 'actual-notes') ?? 0;
  return knownTuplet(actual, numberOf(change, 'normal-notes') ?? 0) ? { sym, dots, tuplet: actual } : undefined;
}

function pitchOf(node: XmlNode): Pitch | null {
  const letter = LETTER[textOf(node, 'step') ?? ''];
  const octave = numberOf(node, 'octave');
  if (letter === undefined || octave === null) return null;
  // Quarter tones are rounded to the nearest key there is.
  return { letter, acc: Math.max(-2, Math.min(2, Math.round(numberOf(node, 'alter') ?? 0))), octave };
}

function accidental(alter: number | null): string {
  return alter === null || alter === 0 ? '' : alter > 0 ? '#' : 'b';
}

function chordOf(node: XmlNode, counts: Counts): string | null {
  const step = textOf(node, 'root/root-step');
  const kind = textOf(node, 'kind') ?? 'major';
  if (!step || kind === 'none') return null;
  let suffix = KINDS[kind];
  if (suffix === undefined || children(node, 'degree').length > 0) counts.simplerChords = true;
  suffix ??= SIMPLER[kind] ?? '';
  const bass = textOf(node, 'bass/bass-step');
  const root = `${step}${accidental(numberOf(node, 'root/root-alter'))}`;
  const under = bass ? `${bass}${accidental(numberOf(node, 'bass/bass-alter'))}` : null;
  return `${root}${suffix}${under && under !== root ? `/${under}` : ''}`;
}

function readPart(root: XmlNode, id: string, name: string, counts: Counts): PartReading {
  const out: PartReading = {
    id,
    name,
    units: [],
    clefs: [],
    lengths: [],
    times: [],
    fifths: [],
    modes: [],
    implicit: [],
    endings: [],
    repeatEnds: [],
    chords: [],
    tempos: [],
    words: [],
  };
  let divisions = 1;
  let time: TimeSig = [4, 4];
  let fifths = 0;
  let mode: Mode | null = null;
  let move: { steps: number; semis: number } | null = null;
  let ending: string | null = null;
  const clefNow: Clef[] = [];

  measuresOf(root, id).forEach((measure, m) => {
    let pos = 0;
    let far = 0;
    let before = 0;
    const here: Unit[][] = [];
    const turns: Array<{ staff: number; at: number; clef: Clef }> = [];
    const beatsOf = (node: XmlNode) => (numberOf(node, 'duration') ?? 0) / divisions;
    let endsHere = false;

    for (const el of measure.children) {
      if (el.name === 'attributes') {
        divisions = numberOf(el, 'divisions') || divisions;
        const key = child(el, 'key');
        if (key && child(key, 'fifths')) {
          fifths = numberOf(key, 'fifths') ?? 0;
          const said = textOf(key, 'mode');
          mode = said === 'minor' ? 'minor' : said === 'major' ? 'major' : null;
        }
        const meter = child(el, 'time');
        if (meter && child(meter, 'beats')) {
          // A meter can be written as a sum, as in 3 and 2 eighths.
          const top = (textOf(meter, 'beats') ?? '4').split('+').reduce((a, n) => a + (Number(n) || 0), 0);
          const bottom = numberOf(meter, 'beat-type') ?? 4;
          if (top > 0 && [1, 2, 4, 8, 16, 32].includes(bottom)) time = [top, bottom];
        }
        for (const c of children(el, 'clef')) {
          const clef = clefOf(c);
          const staff = Number(c.attrs.number ?? 1) - 1;
          if (clef) turns.push({ staff, at: pos, clef });
        }
        const transpose = child(el, 'transpose');
        if (transpose) {
          const octaves = numberOf(transpose, 'octave-change') ?? 0;
          const semis = (numberOf(transpose, 'chromatic') ?? 0) + 12 * octaves;
          const steps = (numberOf(transpose, 'diatonic') ?? Math.round((numberOf(transpose, 'chromatic') ?? 0) * (7 / 12))) + 7 * octaves;
          move = semis === 0 ? null : { steps, semis };
        }
      } else if (el.name === 'note') {
        if (child(el, 'grace')) {
          counts.grace++;
          continue;
        }
        if (child(el, 'cue')) {
          if (!child(el, 'chord')) pos += beatsOf(el);
          continue;
        }
        const inChord = child(el, 'chord') !== undefined;
        const dur = beatsOf(el);
        const start = inChord ? before : pos;
        if (!inChord) {
          before = pos;
          pos += dur;
          far = Math.max(far, pos);
        }
        if (el.attrs['print-object'] === 'no' || dur <= 0) continue;
        const staff = Math.max(0, (numberOf(el, 'staff') ?? 1) - 1);
        const voice = textOf(el, 'voice') ?? '1';
        const list = (here[staff] ??= []);
        if (child(el, 'rest')) {
          list.push({ start, dur, heads: [], voice, written: writtenAs(el) });
          continue;
        }
        const written = child(el, 'pitch');
        let pitch = written ? pitchOf(written) : null;
        if (!pitch) continue;
        if (move) pitch = transposePitch(pitch, move.steps, move.semis);
        const midi = pitchToMidi(pitch);
        if (midi < 21 || midi > 108) continue;
        const finger = Number(/[1-5]/.exec(textOf(el, 'notations/technical/fingering') ?? '')?.[0]);
        const head = {
          pitch,
          midi,
          tie: children(el, 'tie').some((t) => t.attrs.type === 'start') || children(child(el, 'notations'), 'tied').some((t) => t.attrs.type === 'start'),
          ...(finger ? { finger } : {}),
        };
        const chord = inChord ? list.find((u) => u.voice === voice && Math.abs(u.start - start) < EPS && u.heads.length > 0) : undefined;
        if (chord) {
          if (!chord.heads.some((h) => h.midi === midi)) chord.heads = [...chord.heads, head].sort((a, b) => a.midi - b.midi);
        } else {
          list.push({ start, dur, heads: [head], voice, written: writtenAs(el) });
        }
      } else if (el.name === 'backup') {
        pos = Math.max(0, pos - beatsOf(el));
      } else if (el.name === 'forward') {
        pos += beatsOf(el);
        far = Math.max(far, pos);
      } else if (el.name === 'harmony') {
        const symbol = chordOf(el, counts);
        const at = Math.max(0, pos + (numberOf(el, 'offset') ?? 0) / divisions);
        if (symbol) out.chords.push({ measure: m, at, symbol });
      } else if (el.name === 'direction' || el.name === 'sound') {
        const sound = el.name === 'sound' ? el : child(el, 'sound');
        const metronome = children(el, 'direction-type').map((d) => child(d, 'metronome')).find(Boolean);
        const marked = /\d+(\.\d+)?/.exec(textOf(metronome, 'per-minute') ?? '')?.[0];
        const unit = BEAT_UNIT[textOf(metronome, 'beat-unit') ?? ''];
        const said = Number(sound?.attrs.tempo) || (marked && unit ? Number(marked) * unit * (child(metronome, 'beat-unit-dot') ? 1.5 : 1) : 0);
        if (said >= 15 && said <= 400) out.tempos.push(said);
        if (sound && (sound.attrs.dacapo || sound.attrs.dalsegno || sound.attrs.tocoda)) counts.jumps = true;
        for (const d of children(el, 'direction-type')) for (const w of children(d, 'words')) out.words.push(w.text);
      } else if (el.name === 'barline') {
        const mark = child(el, 'ending');
        const repeat = child(el, 'repeat');
        if (repeat) {
          counts.repeats = true;
          if (repeat.attrs.direction === 'backward') out.repeatEnds[m] = true;
        }
        if (mark?.attrs.type === 'start') ending = mark.attrs.number ?? '1';
        else if (mark) endsHere = true;
      }
    }

    for (const t of turns) if (clefNow[t.staff] === undefined) clefNow[t.staff] = t.clef;
    const staves = Math.max(here.length, clefNow.length, 1);
    for (let s = 0; s < staves; s++) {
      // A clef that changes inside a measure counts for the measure when most of its notes come after it.
      const mine = turns.filter((t) => t.staff === s);
      const starts = (here[s] ?? []).filter((u) => u.heads.length > 0).map((u) => u.start);
      let clef = clefNow[s] ?? (s === 0 ? 'treble' : 'bass');
      for (const t of mine) {
        if (t.at < EPS || starts.filter((x) => x >= t.at - EPS).length > starts.length / 2) clef = t.clef;
      }
      (out.clefs[s] ??= Array.from({ length: m }, () => clef))[m] = clef;
      (out.units[s] ??= Array.from({ length: m }, () => []))[m] = here[s] ?? [];
      if (mine.length > 0) clefNow[s] = mine[mine.length - 1].clef;
    }
    out.lengths[m] = far;
    out.times[m] = time;
    out.fifths[m] = move ? fifths + concertShift(move.semis) : fifths;
    out.modes[m] = mode;
    out.implicit[m] = measure.attrs.implicit === 'yes';
    out.endings[m] = ending;
    out.repeatEnds[m] ??= false;
    if (endsHere) ending = null;
  });
  return out;
}

/** How a key signature changes when an instrument sounds so many semitones from where it is written. */
function concertShift(semis: number): number {
  const by = (((semis * 7) % 12) + 12) % 12;
  return by > 6 ? by - 12 : by;
}

/** Which measures to play, taking every repeat once: of endings that follow one another only the last. */
function onceThrough(endings: Array<string | null>): boolean[] {
  const keep = endings.map(() => true);
  let i = 0;
  while (i < endings.length) {
    if (endings[i] === null) {
      i++;
      continue;
    }
    let end = i;
    while (end + 1 < endings.length && endings[end + 1] !== null) end++;
    for (let k = i; k <= end; k++) if (endings[k] !== endings[end]) keep[k] = false;
    i = end + 1;
  }
  return keep;
}

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

/** The text of a title page, by what each piece of it is said to be. */
function credit(root: XmlNode, type: string): string | null {
  for (const c of children(root, 'credit')) {
    if (textOf(c, 'credit-type') !== type) continue;
    const words = clean(children(c, 'credit-words').map((w) => w.text).join(' '));
    if (words) return words;
  }
  return null;
}

function titleOf(root: XmlNode, file: string): string {
  const said = [textOf(root, 'movement-title'), textOf(root, 'work/work-title'), credit(root, 'title')].map((t) => clean(t ?? ''));
  const good = said.find((t) => t.length > 0 && !/^(untitled|title|score|titel|sin título)\b/i.test(t));
  return (good ?? clean(file.replace(/\.[a-z0-9]+$/i, '').replace(/[_+]+/g, ' ')) ?? '').slice(0, 90) || 'Untitled';
}

function composerOf(root: XmlNode): string {
  const by = children(child(root, 'identification'), 'creator').find((c) => c.attrs.type === 'composer')?.text;
  const said = clean(by ?? '') || credit(root, 'composer') || '';
  if (/^(composer|compositor|komponist)$/i.test(said)) return '';
  return said.replace(/^(composed|music|words and music)( by)?:?\s+/i, '').slice(0, 60);
}

/** Read a MusicXML document. Throws a sentence for the learner when it is something else. */
export function readMusicXml(text: string, file: string): Sheet {
  const root = parseXml(text);
  if (root.name !== 'score-partwise' && root.name !== 'score-timewise') throw new Error('This file is not sheet music');
  const counts: Counts = { grace: 0, repeats: false, jumps: false, simplerChords: false };
  const listed = children(child(root, 'part-list'), 'score-part');
  const ids = listed.length > 0 ? listed.map((p) => p.attrs.id) : children(root, 'part').map((p) => p.attrs.id);
  const parts = ids.map((id, i) => {
    const entry = listed.find((p) => p.attrs.id === id);
    const name = clean(textOf(entry, 'part-name') ?? textOf(entry, 'score-instrument/instrument-name') ?? '');
    return readPart(root, id, name || `Part ${i + 1}`, counts);
  });
  const longest = Math.max(0, ...parts.map((p) => p.lengths.length));
  if (longest === 0) throw new Error('There is no music in this file');
  const lead = parts.find((p) => p.lengths.length === longest) ?? parts[0];

  const keep = onceThrough(lead.endings);
  const chosen = keep.flatMap((k, i) => (k ? [i] : []));

  // The key is written as sharps and flats. Whether it is major or minor is told by the note the music ends on.
  const lastBass = lowestAtEnd(parts);
  const modeFor = (i: number): Mode => {
    const said = lead.modes[i];
    if (said) return said;
    const minor = keyName(lead.fifths[i], 'minor');
    return lastBass !== null && pitchClass(pitchToMidi(KEYS[minor].tonic)) === pitchClass(lastBass) ? 'minor' : 'major';
  };

  const lengths = lead.lengths.map((_, i) => Math.max(...parts.map((p) => p.lengths[i] ?? 0)));
  const measures = chosen.map((i, k): SheetMeasure => {
    const time = lead.times[i];
    const full = measureBeats(time);
    const got = lengths[i];
    const short = (n: number | undefined) => n !== undefined && lengths[n] > EPS && lengths[n] < measureBeats(lead.times[n]) - EPS;
    const makesUp = (n: number | undefined) => short(n) && lengths[n as number] + got <= full + EPS;
    let beats = full;
    if (got > full + EPS) beats = got;
    else if (got > EPS && got < full - EPS) {
      // A short measure is one on purpose at the start, at a repeat, or where it and the one beside it make a whole. Else the file left out its rests.
      if (k === 0 || lead.implicit[i] || lead.repeatEnds[i] || makesUp(chosen[k - 1]) || makesUp(chosen[k + 1]) || k === chosen.length - 1) beats = got;
    }
    return { time, key: keyName(lead.fifths[i], modeFor(i)), beats: Math.round(beats * 1e6) / 1e6 };
  });

  const staves: SheetStaff[] = parts.flatMap((p) =>
    p.units.map((units, s): SheetStaff => {
      const mine = chosen.map((i) => units[i] ?? []);
      const midis = mine.flatMap((u) => u.flatMap((x) => x.heads.map((h) => h.midi)));
      return {
        id: `${p.id}:${s + 1}`,
        name: p.name,
        part: p.id,
        units: mine,
        clefs: chosen.map((i) => p.clefs[s][i] ?? (s === 0 ? 'treble' : 'bass')),
        guessed: false,
        notes: midis.length,
        middle: midis.length === 0 ? 0 : midis.reduce((a, b) => a + b, 0) / midis.length,
      };
    }),
  );
  const withChords = parts.find((p) => p.chords.length > 0);
  const chords = (withChords?.chords ?? []).filter((c) => keep[c.measure]).map((c) => ({ ...c, measure: chosen.indexOf(c.measure) }));

  const tempos = parts.flatMap((p) => p.tempos);
  const words = parts.flatMap((p) => p.words).join(' ');
  const tempo = tempos[0] ?? TEMPO_WORDS.find(([re]) => re.test(words))?.[1] ?? null;

  const changes: string[] = [];
  if (counts.grace > 0) changes.push('Grace notes, the small ones, are left out.');
  if (counts.repeats) changes.push('Repeats are played once, with the last ending.');
  if (counts.jumps || /\bD\.\s?[CS]\.|\bda capo\b|\bdal segno\b/i.test(words)) changes.push('Jumps back, such as D.C. and D.S., are left out. It runs from the first measure to the last.');
  if (tempos.length > 1 && Math.max(...tempos) > Math.min(...tempos) * 1.25) changes.push('It is kept at one speed throughout.');
  if (counts.simplerChords && chords.length > 0) changes.push('Some chord symbols are simplified, i.e. a ninth chord is shown as a seventh.');

  return { title: titleOf(root, file), composer: composerOf(root), tempo: tempo === null ? null : Math.round(tempo), measures, staves, chords, changes };
}

/** The lowest note of the last thing that sounds, in any part. */
function lowestAtEnd(parts: PartReading[]): number | null {
  const count = Math.max(...parts.map((p) => p.lengths.length));
  for (let m = count - 1; m >= Math.max(0, count - 4); m--) {
    const sounding = parts.flatMap((p) => p.units.flatMap((staff) => (staff[m] ?? []).filter((u) => u.heads.length > 0)));
    if (sounding.length === 0) continue;
    const end = Math.max(...sounding.map((u) => u.start + u.dur));
    return Math.min(...sounding.filter((u) => u.start + u.dur > end - EPS).flatMap((u) => u.heads.map((h) => h.midi)));
  }
  return null;
}
