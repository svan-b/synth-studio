'use client';

import { useEffect, useMemo, useRef } from 'react';
import type { Score, Slur, Step } from '@/lib/guitar/music/score';
import { STRING_LETTER, measureBeats, pulseBeats, type StringNo } from '@/lib/guitar/music/theory';
import { useSize } from './hooks';
import { Scroll } from './ui';

export type StepMark = 'ok' | 'warn' | 'bad';

/** Tab to play from is read from an arm's length away. Tab in a picture on a page is read up close. */
const PLAYED = { line: 35, fret: 26, under: 17, chord: 30, letter: 16, bow: 17, bar: 300, perRow: 3, left: 42, foot: 46 };
const PICTURE = { line: 26, fret: 18, under: 13, chord: 19, letter: 13, bow: 13, bar: 190, perRow: 99, left: 34, foot: 32 };

/** Everything a little smaller or larger, so that whole rows fit the space there is and none is cut through. */
function fitted(sizes: typeof PLAYED, by: number): typeof PLAYED {
  const out = { ...sizes };
  for (const key of ['line', 'fret', 'under', 'chord', 'letter', 'bow', 'foot'] as const) out[key] = sizes[key] * by;
  return out;
}

/** Room at the top of a row for what is drawn over the top string, bows and the names of chords, and the height of the whole row. */
function rowOf(k: typeof PLAYED, has: { bows: boolean; names: boolean; fingers: number }): { head: number; height: number } {
  const head = k.line * (has.bows ? 1.15 : 0.78) + (has.names ? k.chord * 1.15 : 0);
  return { head, height: head + k.line * 5 + k.foot * (has.fingers > 0 ? 1 : 0.8) + k.under * 1.1 * Math.max(0, has.fingers - 1) };
}

/** The fingers that hold a step's notes down, the one on the thinnest string first, as the tab itself is written. */
function fingersOf(st: Step): number[] {
  return st.notes
    .filter((n) => (n.finger ?? 0) > 0)
    .sort((a, b) => a.place.string - b.place.string)
    .map((n) => n.finger as number);
}

/** What is written over the bow that joins two notes: hammered, pulled, or slid. */
const SLUR_LETTER: Record<Slur, string> = { hammer: 'h', pull: 'p', slide: 'sl' };

/**
 * Tab: six lines, the thinnest string at the top, a fret number for each
 * note. Measures run left to right and wrap into rows. The step being played
 * is ringed, each step played is coloured by how it went, and a step that has
 * been shown as a hint is lit in amber. Under a note is the finger that holds
 * it, and under two of them both, the thin string's first. A note that is not
 * plucked is joined by a bow to the one it comes out of. Where the hand holds a
 * chord, its name stands over the place it is taken up.
 */
export function TabView({
  score,
  current = null,
  marks,
  hint = null,
  compact = false,
  fingers = true,
}: {
  score: Score;
  current?: number | null;
  marks?: Map<number, StepMark>;
  hint?: number | null;
  compact?: boolean;
  fingers?: boolean;
}) {
  const [ref, size] = useSize<HTMLDivElement>();
  const scroller = useRef<HTMLDivElement>(null);
  const base = compact ? PICTURE : PLAYED;
  const mLen = measureBeats(score.time);
  const width = Math.max(320, size.w || 640);
  const perRow = Math.max(1, Math.min(score.measureCount, base.perRow, Math.floor(width / base.bar)));
  const rows = Math.ceil(score.measureCount / perRow);
  const right = 14;
  const mW = (width - base.left - right) / perRow;

  const named = score.kind !== 'strum' && score.chords.length > 0;
  const has = useMemo(
    () => ({
      bows: score.steps.some((st) => st.notes.some((n) => n.slur)),
      names: named || score.kind === 'strum',
      fingers: fingers ? Math.max(0, ...score.steps.map((st) => fingersOf(st).length)) : 0,
    }),
    [fingers, named, score],
  );
  // As many whole rows as there is room for, and never one cut through at the foot. A single row shrinks further, so that all six strings are there.
  const { k, seen } = useMemo(() => {
    if (compact || !size.h) return { k: base, seen: rows };
    const one = rowOf(base, has).height;
    const n = Math.max(1, Math.min(rows, Math.floor(size.h / (one * 0.84))));
    return { k: fitted(base, Math.max(n === 1 ? 0.62 : 0.84, Math.min(rows > n ? 1 : 1.12, size.h / (n * one)))), seen: n };
  }, [base, compact, has, rows, size.h]);
  const { head, height: rowH } = rowOf(k, has);
  const y = (s: StringNo) => head + (s - 1) * k.line;
  const nameY = k.chord * 0.92;

  const xAt = useMemo(() => {
    // The first note of a bar stands clear of the bar line, and the last one clear of the next.
    const inset = k.fret * 0.95;
    return (measure: number, start: number) => {
      const len = score.measureLengths[measure] || mLen;
      const within = (start - score.measureStarts[measure]) / len;
      return k.left + (measure % perRow) * mW + inset + within * (mW - inset * 1.35);
    };
  }, [k, mLen, mW, perRow, score]);

  const placed = useMemo(() => score.steps.map((st) => ({ st, row: Math.floor(st.measure / perRow), x: xAt(st.measure, st.start) })), [perRow, score, xAt]);

  // The bows, each from the last note on its string to the one that is not plucked.
  const bows = useMemo(() => {
    const last = new Map<StringNo, { row: number; x: number }>();
    const out: Array<{ key: string; row: number; from: number; to: number; string: StringNo; how: Slur }> = [];
    for (const { st, row, x } of placed) {
      for (const n of st.notes) {
        const was = last.get(n.place.string);
        // At the start of a row the bow comes in from the edge.
        if (n.slur && was) out.push({ key: n.id, row, from: was.row === row ? was.x : k.left - 4, to: x, string: n.place.string, how: n.slur });
        last.set(n.place.string, { row, x });
      }
    }
    return out;
  }, [k, placed]);

  // Each chord by name where the hand takes hold of it, and again at the start of a row.
  const names = useMemo(() => {
    if (!named) return [];
    return score.chords
      .filter((c, i) => i === 0 || score.chords[i - 1].shape !== c.shape || (c.measure % perRow === 0 && c.start - score.measureStarts[c.measure] < 1e-6))
      .map((c) => ({ key: `${c.measure}:${c.start}`, row: Math.floor(c.measure / perRow), x: xAt(c.measure, c.start), symbol: c.symbol, from: c.start }));
  }, [named, perRow, score, xAt]);
  const beatNow = current !== null ? (score.steps[current]?.start ?? null) : null;
  const nameNow = beatNow === null ? null : names.reduce<string | null>((a, n) => (n.from <= beatNow + 1e-6 ? n.key : a), null);

  // Keep the row being played in view. Before a run begins that is the first row.
  const currentRow = current !== null ? (placed[current]?.row ?? 0) : 0;
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const target = currentRow * rowH - (el.clientHeight > rowH * 2.4 ? rowH * 0.3 : 0);
    if (Math.abs(el.scrollTop - target) > rowH * 0.4) el.scrollTo({ top: Math.max(0, target), behavior: 'smooth' });
  }, [current, currentRow, rowH]);

  const colourOf = (i: number) => {
    const m = marks?.get(i);
    if (m === 'ok') return 'rgb(var(--os-ok))';
    if (m === 'warn') return 'rgb(var(--os-hint))';
    if (m === 'bad') return 'rgb(var(--os-bad))';
    if (hint === i) return 'rgb(var(--os-hint))';
    return 'rgb(var(--os-ink))';
  };
  const box = k.fret * 0.8;
  const pulse = pulseBeats(score.time);

  return (
    <div ref={ref} className="h-full w-full">
      <Scroll ref={scroller} fade={Math.max(0, size.h - seen * rowH)} className="h-full w-full">
        <svg width={width} height={rows * rowH} role="img" aria-label="Tab">
          {Array.from({ length: rows }, (_, r) => (
            <g key={r} transform={`translate(0 ${r * rowH})`}>
              {/* Where the counts fall, so the eye can see the beat between the numbers. */}
              {!compact &&
                Array.from({ length: perRow }, (_, c) => {
                  const m = r * perRow + c;
                  if (m >= score.measureCount) return null;
                  const from = score.measureStarts[m];
                  const len = score.measureLengths[m] || mLen;
                  // A pickup is the end of a bar, so its counts are found from its last beat back.
                  const first = Math.abs(len / pulse - Math.round(len / pulse)) < 1e-6 ? 0 : len % pulse;
                  return Array.from({ length: Math.max(0, Math.round((len - first) / pulse)) }, (_, b) => {
                    const x = xAt(m, from + first + b * pulse);
                    return <line key={`${c}-${b}`} x1={x} x2={x} y1={y(1)} y2={y(6)} stroke="rgb(var(--os-ink))" strokeOpacity={0.1} strokeWidth={2} />;
                  });
                })}
              {([1, 2, 3, 4, 5, 6] as StringNo[]).map((s) => (
                <g key={s}>
                  <text x={8} y={y(s) + k.letter * 0.36} fontSize={k.letter} fontWeight={700} fill="rgb(var(--os-faint))">
                    {STRING_LETTER[s]}
                  </text>
                  <line x1={k.left} x2={width - right} y1={y(s)} y2={y(s)} stroke="rgb(var(--os-string))" strokeOpacity={0.55} strokeWidth={1 + (s - 1) * 0.25} />
                </g>
              ))}
              {Array.from({ length: perRow + 1 }, (_, c) => {
                const m = r * perRow + c;
                if (m > score.measureCount) return null;
                return <line key={c} x1={k.left + c * mW} x2={k.left + c * mW} y1={y(1)} y2={y(6)} stroke="rgb(var(--os-ink))" strokeOpacity={0.45} strokeWidth={1.75} />;
              })}
            </g>
          ))}
          {names.map((n) => (
            <text key={n.key} x={n.x - k.fret * 0.35} y={n.row * rowH + nameY} fontSize={k.chord} className="os-title" fill={n.key === nameNow ? 'rgb(var(--os-accent))' : 'rgb(var(--os-ink))'}>
              {n.symbol}
            </text>
          ))}
          {bows.map((b) => {
            const top = y(b.string) - k.fret * 0.62;
            const mid = (b.from + b.to) / 2;
            const rise = Math.min(k.line * 0.5, k.line * 0.24 + (b.to - b.from) * 0.1);
            return (
              <g key={b.key} transform={`translate(0 ${b.row * rowH})`}>
                <path d={`M${b.from + 3} ${top} Q${mid} ${top - rise} ${b.to - 3} ${top}`} fill="none" stroke="rgb(var(--os-accent))" strokeWidth={compact ? 2.5 : 3} strokeLinecap="round" />
                <text x={mid} y={top - rise / 2 - k.bow * 0.3} textAnchor="middle" fontSize={k.bow} fontWeight={800} fill="rgb(var(--os-ink))">
                  {SLUR_LETTER[b.how]}
                </text>
              </g>
            );
          })}
          {placed.map(({ st, row, x }) => {
            const oy = row * rowH;
            const isNow = current === st.index;
            const c = colourOf(st.index);
            const ring = isNow && <rect x={x - box} y={y(1) - box} width={box * 2} height={k.line * 5 + box * 2} rx={k.fret * 0.55} fill="rgb(var(--os-accent) / 0.14)" stroke="rgb(var(--os-accent) / 0.6)" strokeWidth={compact ? 1 : 2} />;
            if (st.strum) {
              const strings = st.strum.strings;
              const thin = y(Math.min(...strings) as StringNo);
              const thick = y(Math.max(...strings) as StringNo);
              // A down strum points down, as it does everywhere else in the app, though tab has the thin strings at the top.
              const [tail, tip, way] = st.strum.dir === 'down' ? [thin, thick, 1] : [thick, thin, -1];
              const a = k.fret * 0.3;
              return (
                <g key={st.index} transform={`translate(0 ${oy})`}>
                  {ring}
                  <line x1={x} x2={x} y1={tail} y2={tip} stroke={c} strokeWidth={compact ? 3 : 4.5} strokeLinecap="round" />
                  <path d={`M${x - a} ${tip - way * a * 1.3} L${x} ${tip} L${x + a} ${tip - way * a * 1.3}`} fill="none" stroke={c} strokeWidth={compact ? 2.5 : 4} strokeLinecap="round" strokeLinejoin="round" />
                  {!named && (st.index === 0 || score.steps[st.index - 1].strum?.shape !== st.strum.shape) && (
                    <text x={x} y={nameY} textAnchor="middle" fontSize={k.chord} fill="rgb(var(--os-ink))" className="os-title">
                      {st.strum.chord}
                    </text>
                  )}
                </g>
              );
            }
            return (
              <g key={st.index} transform={`translate(0 ${oy})`}>
                {ring}
                {st.notes.map((n, i) => (
                  <g key={i}>
                    <rect x={x - k.fret * 0.62} y={y(n.place.string) - k.fret * 0.6} width={k.fret * 1.24} height={k.fret * 1.2} rx={k.fret * 0.35} fill="rgb(var(--os-surface))" />
                    <text x={x} y={y(n.place.string) + k.fret * 0.36} textAnchor="middle" fontSize={k.fret} fontWeight={800} fill={c}>
                      {n.place.fret}
                    </text>
                  </g>
                ))}
                {fingers &&
                  fingersOf(st).map((f, i) => (
                    <text key={i} x={x} y={y(6) + k.foot * 0.78 + i * k.under * 1.1} textAnchor="middle" fontSize={k.under} fontWeight={700} fill="rgb(var(--os-muted))">
                      {f}
                    </text>
                  ))}
              </g>
            );
          })}
        </svg>
      </Scroll>
    </div>
  );
}
