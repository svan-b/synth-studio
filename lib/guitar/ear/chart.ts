/**
 * What was heard, written out so that a beginner can play it.
 *
 * The chords of a record are the ones its players chose, often with a capo or
 * a barre. The same song can nearly always be played with the handful of
 * chords a learner has, by putting a capo in the right place. So every place
 * for the capo is tried, and the one that asks least of these hands is taken.
 */

import type { RecordMap, Song, SongFeel, SongPart } from '../content/types';
import { keyPlace, nameAt, spell } from '../music/keys';
import { NO_CHORD } from './harmony';
import type { HeardSong } from './song';

type Key = HeardSong['key'];

/** The name of a chord class as it is held with a capo at a fret, spelled for the key it is then played in. */
export function chordName(c: number, capo: number, key: Key): string {
  // The ear counts from A, and names from C.
  const minor = c >= 12;
  return spell((c % 12) + 9 - capo + 12, minor, keyPlace((((key.tonic + 9 - capo) % 12) + 12) % 12, key.minor)) + (minor ? 'm' : '');
}

/** The key as it is spoken of: "G", "E minor". */
export function keyName(key: Key): string {
  const place = keyPlace((key.tonic + 9) % 12, key.minor);
  if (!key.minor) return nameAt(place);
  return `${nameAt(place + 3 > 8 ? place - 9 : place + 3)} minor`;
}

/** How much each shape asks of a beginner's hand, 0 for the ones that come first. A shape not here needs a barre. */
const ASKS: Record<string, number> = { Em: 0, G: 0.25, C: 0.25, D: 0.15, Am: 0.1, A: 0.15, E: 0.1, Dm: 0.4, F: 2.2, Bm: 2, 'F#m': 2.4 };
const BARRE = 4;

export interface CapoChoice {
  capo: number;
  /** The shapes the song is made of there, the most played first. */
  chords: string[];
  /** The ones of them the learner has not met. */
  fresh: string[];
  /** How much it asks, less being better. */
  asks: number;
}

/** Every place for the capo, best first. */
export function capoChoices(heard: Pick<HeardSong, 'bars' | 'key'>, known: string[]): CapoChoice[] {
  const time = new Map<number, number>();
  let all = 0;
  for (const bar of heard.bars) {
    for (const c of bar.chords) {
      if (c === NO_CHORD) continue;
      time.set(c, (time.get(c) ?? 0) + 1);
      all++;
    }
  }
  const have = new Set(known);
  const out: CapoChoice[] = [];
  for (let capo = 0; capo <= 7; capo++) {
    const use = new Map<string, number>();
    time.forEach((n, c) => {
      const name = chordName(c, capo, heard.key);
      use.set(name, (use.get(name) ?? 0) + n);
    });
    let asks = capo === 0 ? 0 : 0.12 + 0.05 * capo + (capo > 5 ? 0.25 : 0);
    const chords = Array.from(use.keys()).sort((a, b) => use.get(b)! - use.get(a)!);
    for (const name of chords) {
      const part = use.get(name)! / Math.max(1, all);
      const hard = ASKS[name] ?? BARRE;
      // A chord that comes round all the time costs by how often. One met at all has still to be learned.
      asks += have.has(name) ? 0.15 * hard * part : hard * (0.5 * part + 0.35) + 0.25;
    }
    out.push({ capo, chords, fresh: chords.filter((c) => !have.has(c)), asks });
  }
  return out.sort((a, b) => a.asks - b.asks || a.capo - b.capo);
}

export type Detail = 'simple' | 'full';

/** The chord of each counted beat of each bar, as the editor keeps them: a name, or "." to let the one before ring on. */
export function chartBars(heard: Pick<HeardSong, 'bars' | 'per' | 'key'>, capo: number, detail: Detail = 'full'): string[][] {
  const { per, key } = heard;
  let last = heard.bars.flatMap((b) => b.chords).find((c) => c !== NO_CHORD) ?? 3;
  return heard.bars.map((bar) => {
    const on = bar.chords.map((c) => (c === NO_CHORD ? -1 : c));
    if (detail === 'simple') {
      // One chord a bar: the one that lasts longest in it, and of two as long, the first.
      const count = new Map<number, number>();
      on.forEach((c) => c >= 0 && count.set(c, (count.get(c) ?? 0) + 1));
      const top = Array.from(count.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? last;
      last = top;
      return [chordName(top, capo, key), ...Array.from({ length: per - 1 }, () => '.')];
    }
    return on.map((c, k) => {
      const now = c < 0 ? last : c;
      const same = now === last;
      last = now;
      return k === 0 || !same ? chordName(now, capo, key) : '.';
    });
  });
}

/** Does any bar change chord inside it? */
export function hasSplitBars(heard: Pick<HeardSong, 'bars'>): boolean {
  return heard.bars.some((b) => new Set(b.chords.filter((c) => c !== NO_CHORD)).size > 1);
}

/**
 * The parts of the song, found by what comes round again. Four bars at a time
 * are set beside every other four, and those with the same chords are given
 * the same letter.
 */
export function findParts(bars: string[][]): SongPart[] {
  const full: string[] = [];
  let last = '';
  for (const bar of bars) {
    full.push(
      bar
        .map((c) => {
          if (c !== '.') last = c;
          return last;
        })
        .join(' '),
    );
  }
  const FOUR = 4;
  const blocks: string[][] = [];
  for (let i = 0; i < full.length; i += FOUR) blocks.push(full.slice(i, i + FOUR));
  const seen: { letter: number; bars: string[] }[] = [];
  const letters = blocks.map((b) => {
    const hit = seen.find((s) => b.filter((x, i) => s.bars[i] === x).length >= Math.max(3, b.length - 1) || (b.length < 3 && b.every((x, i) => s.bars[i] === x)));
    if (hit) return hit.letter;
    seen.push({ letter: seen.length, bars: b });
    return seen.length - 1;
  });
  // Runs of blocks that always follow one another are one part. Two blocks to a part at most, so a part is something to practise.
  const out: SongPart[] = [];
  const names = new Map<string, string>();
  let i = 0;
  while (i < letters.length) {
    const pair = i + 1 < letters.length ? `${letters[i]} ${letters[i + 1]}` : `${letters[i]}`;
    const size = i + 1 < letters.length ? 2 : 1;
    if (!names.has(pair)) names.set(pair, names.size < 26 ? String.fromCharCode(65 + names.size) : `${names.size + 1}`);
    out.push({ name: `Part ${names.get(pair)}`, from: i * FOUR + 1, to: Math.min(full.length, (i + size) * FOUR) });
    i += size;
  }
  // The same part twice running is one longer part only when the two together are still short enough to hold in mind.
  return out;
}

/** The band's way of playing that suits what was heard, until the learner picks another. */
export function feelFor(heard: Pick<HeardSong, 'per' | 'tempo'>): SongFeel {
  if (heard.per === 3) return 'waltz';
  if (heard.tempo < 84) return 'ballad';
  return heard.tempo < 112 ? 'folk' : 'rock';
}

/** A bar the ear is less sure of than this is pointed out, up to one in six of them. */
const UNSURE = 0.62;

export function recordMap(heard: HeardSong, kept: boolean): RecordMap {
  const doubtful = heard.bars
    .map((b, i) => ({ i, sure: b.sure }))
    .filter((b) => b.sure < UNSURE)
    .sort((a, b) => a.sure - b.sure)
    .slice(0, Math.ceil(heard.bars.length / 6))
    .map((b) => b.i)
    .sort((a, b) => a - b);
  return {
    beats: heard.bars.flatMap((b) => b.beats.map((t) => Math.round(t * 1000))),
    end: Math.round(heard.end * 1000),
    tuning: Math.round(heard.tuning * 100) / 100,
    key: keyPlace((heard.key.tonic + 9) % 12, heard.key.minor),
    others: heard.bars.map((b) => b.others.map((c) => chordName(c, 0, heard.key))),
    unsure: doubtful.length > 0 ? doubtful : undefined,
    kept,
  };
}

/** A name to begin with, from the name of a file: "03 - The Porch Song (Remastered).mp3" is "The Porch Song". */
export function titleFrom(file: string): { title: string; artist: string } {
  let t = file.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/_/g, ' ');
  t = t.replace(/\s*[([][^)\]]*(remaster|version|mix|mono|stereo|official|audio|video|live|explicit|feat)[^)\]]*[)\]]/gi, '');
  t = t.replace(/^\s*\d{1,3}\s*[-.\s]\s*(?=\D)/, '').replace(/\s+/g, ' ').trim();
  const parts = t.split(/\s+-\s+/).map((p) => p.replace(/^\d{1,3}\s+(?=\D)/, '').trim()).filter(Boolean);
  if (parts.length >= 2) return { artist: parts[0], title: parts[parts.length - 1] };
  return { title: t || 'My song', artist: '' };
}

/** The song a chart makes. Kept with the learner's own songs. */
export function heardSong(heard: HeardSong, opts: { id: string; title: string; artist?: string; capo: number; detail: Detail; kept: boolean; bars?: string[][] }): Song & { record: RecordMap } {
  const bars = opts.bars ?? chartBars(heard, opts.capo, opts.detail);
  const text = bars.map((b) => (b.slice(1).every((c) => c === '.') ? b[0] : b.join(' '))).join(' | ');
  return {
    id: opts.id,
    title: opts.title.trim() || 'My song',
    origin: opts.artist?.trim() || 'Added by you',
    artist: opts.artist?.trim() || undefined,
    stage: 1,
    kind: 'strum',
    key: '',
    time: heard.per === 3 ? [3, 4] : [4, 4],
    tempo: Math.round(Math.max(40, Math.min(200, heard.tempo))),
    capo: opts.capo > 0 ? opts.capo : undefined,
    chart: text,
    strum: heard.per === 3 ? 'D.D.D.' : 'D.D.D.D.',
    shelf: 'mine',
    rights: 'own',
    feel: feelFor(heard),
    parts: findParts(bars),
    record: recordMap(heard, opts.kept),
  };
}
