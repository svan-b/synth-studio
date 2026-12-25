'use client';

/**
 * A sleeve for every song, drawn from the song itself.
 *
 * Each bar of the chart is one tile, and each chord has a tile of its own, so
 * a song that goes round and round looks like it, and a verse and a chorus
 * can be told apart across a room. A tune is drawn as its notes on the six
 * strings. The colours and the shapes are dealt out from the song's own name,
 * so a song always has the same sleeve and no two are quite alike.
 */

import { memo, useMemo, type CSSProperties } from 'react';
import { getSong, hasSong } from '@/lib/guitar/content/catalog';
import type { Song } from '@/lib/guitar/content/types';
import { barsOf } from '@/lib/guitar/learn/mysongs';
import { parseScore } from '@/lib/guitar/music/score';

/** Paper first, then three inks, each set of them chosen to be read from a chair. */
const INKS: Array<[string, string, string, string]> = [
  ['#13464C', '#F3E7CE', '#EC6B4B', '#F0AE33'],
  ['#C44E2D', '#F8E9D0', '#1C3044', '#F2A889'],
  ['#18243D', '#F3E7CE', '#E7B04A', '#6DAEC7'],
  ['#1F4A37', '#F4EAD2', '#F0894A', '#A5D2B2'],
  ['#E1A52D', '#26221D', '#FBF1DC', '#C53F2E'],
  ['#4A2140', '#F6E3CD', '#E6778A', '#F3BC86'],
  ['#E8DAC0', '#25302F', '#B6482A', '#2C7B79'],
  ['#234C99', '#F5EBD5', '#F4C643', '#EE6E58'],
  ['#25231F', '#F3E7CE', '#E5943A', '#BF4338'],
  ['#8BA487', '#20302A', '#F6EEDB', '#B14F2E'],
  ['#EDC2AE', '#782433', '#FBF2E1', '#22646A'],
  ['#79B3C1', '#15314A', '#F8EFDD', '#EC7C39'],
];

export function hashOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** The colours a song's sleeve is printed in, paper first. */
export function inksOf(songId: string): [string, string, string, string] {
  return INKS[hashOf(songId) % INKS.length];
}

/** How light a colour is, from 0 to 1. */
function lightness(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

/** Dark or light letters, whichever read best on a colour, written as #rrggbb or as rgb(). */
export function lettersOn(colour: string): string {
  const rgb = colour.startsWith('#') ? [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16)) : (colour.match(/\d+/g) ?? ['0', '0', '0']).map(Number);
  return (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255 > 0.46 ? '#1b1b19' : '#fffdf6';
}

/** A song's colours as they look under stage lights: the three that show on a dark ground, the lightest first. */
export function litInks(songId: string): [string, string, string] {
  const three = inksOf(songId)
    .slice()
    .sort((p, q) => lightness(q) - lightness(p))
    .slice(0, 3)
    // A deep colour is lifted, so that nobody on the stage stands in the dark.
    .map((c) => (lightness(c) < 0.34 ? lift(c, 0.32) : c));
  return [three[0], three[1], three[2]];
}

/** And as they look on a light page: the three that show there, the deepest last. */
export function dayInks(songId: string): [string, string, string] {
  const three = inksOf(songId)
    .slice()
    .sort((p, q) => lightness(p) - lightness(q))
    .slice(0, 3)
    .map((c) => (lightness(c) > 0.72 ? shade(c, 0.24) : c));
  return [three[2], three[1], three[0]];
}

function shade(hex: string, by: number): string {
  const n = parseInt(hex.slice(1), 16);
  const down = (v: number) => Math.round(v * (1 - by));
  return `rgb(${down(n >> 16)}, ${down((n >> 8) & 255)}, ${down(n & 255)})`;
}

function lift(hex: string, by: number): string {
  const n = parseInt(hex.slice(1), 16);
  const up = (v: number) => Math.round(v + (255 - v) * by);
  return `rgb(${up(n >> 16)}, ${up((n >> 8) & 255)}, ${up(n & 255)})`;
}

function thin(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** The lamps over the stage, in two of the song's colours, as the style of an element with the class `os-stage`. */
export function lampsOf(songId: string): CSSProperties {
  // The paler colours only grey a dark room, so the lamps take the deeper ones.
  const deep = inksOf(songId)
    .slice()
    .sort((p, q) => depth(q) - depth(p));
  return { '--os-lamp-1': thin(deep[0], 0.36), '--os-lamp-2': thin(deep[1], 0.26) } as CSSProperties;
}

/** How strong a colour is, from grey to pure. */
function depth(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255];
  return Math.max(...c) - Math.min(...c);
}

type Tile = (x: number, y: number, s: number, turn: number) => string;

/** A point of a tile, turned by quarters about its middle. */
function at(x: number, y: number, s: number, turn: number, u: number, v: number): string {
  const t = ((turn % 4) + 4) % 4;
  const [a, b] = t === 0 ? [u, v] : t === 1 ? [1 - v, u] : t === 2 ? [1 - u, 1 - v] : [v, 1 - u];
  return `${(x + a * s).toFixed(2)} ${(y + b * s).toFixed(2)}`;
}

const circle = (cx: number, cy: number, r: number): string => `M${(cx - r).toFixed(2)} ${cy.toFixed(2)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const wedge = (x: number, y: number, s: number, t: number, r: number): string => `M${at(x, y, s, t, 0, 0)}L${at(x, y, s, t, r, 0)}A${s * r} ${s * r} 0 0 1 ${at(x, y, s, t, 0, r)}Z`;

/** The shapes tiles are made of. */
const TILES: Tile[] = [
  // A quarter of a disc.
  (x, y, s, t) => wedge(x, y, s, t, 1),
  // Half a disc.
  (x, y, s, t) => `M${at(x, y, s, t, 0, 0)}A${s / 2} ${s / 2} 0 0 0 ${at(x, y, s, t, 1, 0)}Z`,
  // A disc.
  (x, y, s) => circle(x + s / 2, y + s / 2, s * 0.42),
  // A leaf.
  (x, y, s, t) => `M${at(x, y, s, t, 0, 0)}A${s} ${s} 0 0 1 ${at(x, y, s, t, 1, 1)}A${s} ${s} 0 0 1 ${at(x, y, s, t, 0, 0)}Z`,
  // Ripples from a corner.
  (x, y, s, t) => wedge(x, y, s, t, 1) + wedge(x, y, s, t, 0.72) + wedge(x, y, s, t, 0.44),
  // Half a square, cut corner to corner.
  (x, y, s, t) => `M${at(x, y, s, t, 0, 0)}L${at(x, y, s, t, 1, 0)}L${at(x, y, s, t, 0, 1)}Z`,
  // Two half discs, back to back.
  (x, y, s, t) => `M${at(x, y, s, t, 0, 0)}A${s / 2} ${s / 2} 0 0 0 ${at(x, y, s, t, 1, 0)}ZM${at(x, y, s, t, 0, 1)}A${s / 2} ${s / 2} 0 0 1 ${at(x, y, s, t, 1, 1)}Z`,
  // A ring.
  (x, y, s) => circle(x + s / 2, y + s / 2, s * 0.42) + circle(x + s / 2, y + s / 2, s * 0.2),
  // Strings.
  (x, y, s, t) => [0.12, 0.42, 0.72].map((v) => `M${at(x, y, s, t, 0, v)}L${at(x, y, s, t, 1, v)}L${at(x, y, s, t, 1, v + 0.16)}L${at(x, y, s, t, 0, v + 0.16)}Z`).join(''),
];

interface Drawn {
  paper: string;
  /** How shapes that lie over one another are filled. Rings have a hole in them, and notes that touch run together. */
  rule: 'evenodd' | 'nonzero';
  shapes: Array<{ fill: string; d: string }>;
}

/** Tiles from a run of chords, one a bar. */
function tiled(id: string, chords: string[]): Drawn {
  const h = hashOf(id);
  const [paper, a, b, c] = inksOf(id);
  const N = 4;
  const S = 100 / N;
  const cells: string[] = [];
  const kinds = Array.from(new Set(chords));
  const short = chords.length <= 8;
  for (let i = 0; i < N * N; i++) {
    const row = Math.floor(i / N);
    // A short round of chords starts one bar later on each row, which lays it out on the slant.
    cells.push(short ? chords[(i + row) % chords.length] : chords[i % chords.length]);
  }
  // The shapes are dealt in an order of the song's own, and each chord keeps the one it is given.
  const order = TILES.map((_, i) => i).sort((p, q) => (hashOf(`${id}-${p}`) % 997) - (hashOf(`${id}-${q}`) % 997));
  const under: Array<[string, string]> = [
    [paper, a],
    [b, paper],
    [paper, c],
    [a, b],
    [c, paper],
    [paper, b],
    [b, a],
    [a, paper],
  ];
  const paths = new Map<string, string>();
  const add = (fill: string, d: string) => paths.set(fill, (paths.get(fill) ?? '') + d);
  const top: Array<[string, string]> = [];
  cells.forEach((chord, i) => {
    const k = kinds.indexOf(chord);
    const x = (i % N) * S;
    const y = Math.floor(i / N) * S;
    const [ground, ink] = under[(k + (h >>> 5)) % under.length];
    if (ground !== paper) add(ground, `M${x} ${y}h${S}v${S}h${-S}Z`);
    top.push([ink, TILES[order[k % order.length]](x, y, S, ((h >>> 9) + k) % 4)]);
  });
  const shapes = Array.from(paths.entries()).map(([fill, d]) => ({ fill, d }));
  const inked = new Map<string, string>();
  for (const [ink, d] of top) inked.set(ink, (inked.get(ink) ?? '') + d);
  inked.forEach((d, fill) => shapes.push({ fill, d }));
  return { paper, rule: 'evenodd', shapes };
}

/** The notes of a tune on the six strings, longer notes larger. */
function strung(id: string, notes: Array<{ string: number; start: number; dur: number }>): Drawn {
  const h = hashOf(id);
  const [paper, a, b, c] = inksOf(id);
  const few = notes.slice(0, 22);
  const from = few[0]?.start ?? 0;
  const last = few[few.length - 1];
  const span = Math.max(1, last ? last.start + last.dur - from : 1);
  const y = (str: number) => 14 + (str - 1) * 14.4;
  const strings = [1, 2, 3, 4, 5, 6].map((s) => `M0 ${(y(s) - 0.35 - s * 0.09).toFixed(2)}h100v${(0.7 + s * 0.18).toFixed(2)}h-100Z`).join('');
  // A sun behind them, somewhere of the song's own.
  const sun = circle(28 + (h % 45), 26 + ((h >>> 6) % 42), 21 + ((h >>> 12) % 12));
  const big: string[] = [];
  const small: string[] = [];
  few.forEach((n) => {
    const r = Math.max(2.8, Math.min(6.6, 2.4 + n.dur * 1.9));
    const d = circle(9 + ((n.start - from) / span) * 80 + 2, y(n.string), Number(r.toFixed(2)));
    (n.dur >= 1.5 ? big : small).push(d);
  });
  return {
    paper,
    rule: 'nonzero',
    shapes: [
      { fill: b, d: sun },
      { fill: a, d: strings },
      { fill: a, d: small.join('') },
      { fill: c, d: big.join('') },
    ].filter((s) => s.d),
  };
}

const drawn = new Map<string, Drawn>();

export function drawSleeve(song: Song): Drawn {
  const key = `${song.id}|${song.chart ?? ''}|${song.line ?? ''}`;
  const had = drawn.get(key);
  if (had) return had;
  let out: Drawn;
  try {
    if (song.kind === 'melody') {
      const score = parseScore({ line: song.line, time: song.time, tempo: song.tempo, pickup: song.pickup });
      const notes = score.events.flatMap((e) => (e.kind === 'note' && !e.tied ? [{ string: e.place.string, start: e.start, dur: e.dur }] : []));
      out = strung(song.id, notes);
    } else {
      let last = 'G';
      const chords = barsOf(song.chart ?? 'G', song.time).map((b) => {
        const first = b.find((c) => c !== '.' && c !== '');
        const on = b[0] !== '.' && b[0] !== '' ? b[0] : last;
        last = b.filter((c) => c !== '.' && c !== '').pop() ?? last;
        return on ?? first ?? last;
      });
      out = tiled(song.id, chords.length > 0 ? chords : ['G']);
    }
  } catch {
    out = tiled(song.id, ['G', 'D', 'Em', 'C']);
  }
  if (drawn.size > 400) drawn.clear();
  drawn.set(key, out);
  return out;
}

/** The same from a name alone. A name that is not a song's has a sleeve too, for a page that wants one. */
function artOf(song: Song | string): Drawn {
  if (typeof song !== 'string') return drawSleeve(song);
  if (hasSong(song)) return drawSleeve(getSong(song));
  return tiled(song, ['G', 'D', 'Em', 'C', 'G', 'C', 'Em', 'D']);
}

/** A song's sleeve. With `disc`, the record shows at its edge, as it does for a song the learner brought. */
export const Sleeve = memo(function Sleeve({ song, className, disc, round = 'rounded-xl', style }: { song: Song | string; className?: string; disc?: boolean; round?: string; style?: CSSProperties }) {
  const s = typeof song === 'string' ? getSong(song) : song;
  const art = useMemo(() => drawSleeve(s), [s]);
  const out = disc ?? s.record !== undefined;
  return (
    <span className={`relative block aspect-square shrink-0 ${className ?? ''}`} style={style} aria-hidden>
      {out && (
        <svg viewBox="0 0 100 100" className="absolute inset-y-[4%] left-[22%] h-[92%]">
          <circle cx="50" cy="50" r="50" fill="#161514" />
          {[44, 39, 34, 29, 24].map((r) => (
            <circle key={r} cx="50" cy="50" r={r} fill="none" stroke="#3a3733" strokeWidth="0.7" />
          ))}
          <circle cx="50" cy="50" r="17" fill={art.shapes[art.shapes.length - 1]?.fill ?? '#EC6B4B'} />
          <circle cx="50" cy="50" r="2" fill="#161514" />
        </svg>
      )}
      <svg viewBox="0 0 100 100" className={`relative block h-full w-full overflow-hidden ${round} shadow-[0_1px_2px_rgb(0_0_0/0.18),0_6px_18px_-6px_rgb(0_0_0/0.35)]`} shapeRendering="geometricPrecision">
        <rect width="100" height="100" fill={art.paper} />
        {art.shapes.map((p, i) => (
          <path key={i} d={p.d} fill={p.fill} fillRule={art.rule} />
        ))}
      </svg>
    </span>
  );
});

/**
 * The artwork on its own, to fill whatever it is put in. With `print`, it is
 * laid down one ink at a time, as a poster is printed.
 */
export const SleeveArt = memo(function SleeveArt({ song, className, print, fit = 'xMidYMid slice' }: { song: Song | string; className?: string; print?: boolean; fit?: string }) {
  const art = useMemo(() => artOf(song), [song]);
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio={fit} className={`block h-full w-full ${className ?? ''}`} aria-hidden>
      <rect width="100" height="100" fill={art.paper} />
      {/* A hair of the same colour round each shape closes the seams that would show where two of them meet between pixels. */}
      {art.shapes.map((p, i) => (
        <path key={i} d={p.d} fill={p.fill} stroke={p.fill} strokeWidth={0.5} vectorEffect="non-scaling-stroke" fillRule={art.rule} className={print ? 'os-ink' : undefined} style={print ? { animationDelay: `${120 + i * 150}ms` } : undefined} />
      ))}
    </svg>
  );
});

/** A sleeve coming off the press, while a song is being listened to: its tiles appear as the work goes on, in the song's own colours. */
export const SLEEVE_TILES = 16;

export function PrintedSleeve({ id, done, className }: { id: string; /** How much of it is printed, from 0 to 1. */ done: number; className?: string }) {
  const h = hashOf(id);
  const [paper, a, b, c] = inksOf(id);
  const inks = [a, b, c];
  const many = Math.round(Math.max(0, Math.min(1, done)) * SLEEVE_TILES);
  const order = useMemo(() => Array.from({ length: SLEEVE_TILES }, (_, i) => i).sort((p, q) => (hashOf(`${id}+${p}`) % 991) - (hashOf(`${id}+${q}`) % 991)), [id]);
  return (
    <svg viewBox="0 0 100 100" className={`aspect-square rounded-[1.6rem] shadow-[0_18px_50px_-18px_rgb(0_0_0/0.5)] ${className ?? ''}`} aria-hidden>
      <rect width="100" height="100" fill={paper} />
      {order.map((cell, i) => {
        const k = hashOf(`${id}/${cell % 5}`) % TILES.length;
        return (
          <path
            key={cell}
            d={TILES[k]((cell % 4) * 25, Math.floor(cell / 4) * 25, 25, ((h >>> 7) + cell) % 4)}
            fill={inks[(h + cell) % 3]}
            fillRule="evenodd"
            style={{ opacity: i < many ? 1 : 0, transition: 'opacity 500ms ease' }}
          />
        );
      })}
    </svg>
  );
}
