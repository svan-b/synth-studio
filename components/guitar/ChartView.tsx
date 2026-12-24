'use client';

import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { SongPart } from '@/lib/guitar/content/types';
import type { Score } from '@/lib/guitar/music/score';
import { measureBeats } from '@/lib/guitar/music/theory';
import type { StepMark } from './TabView';

/**
 * Keeps the measure or line being played in view, and goes back to the top
 * when a new run is about to begin, so the first chord is never off the page.
 */
function useKeepInView(box: RefObject<HTMLDivElement>, selector: string | null, block: ScrollLogicalPosition) {
  const was = useRef<string | null>(null);
  useEffect(() => {
    const el = box.current;
    if (selector !== null) el?.querySelector(selector)?.scrollIntoView({ block, behavior: 'smooth' });
    else if (was.current !== null) el?.closest('.os-scroll')?.scrollTo({ top: 0, behavior: 'smooth' });
    was.current = selector;
  }, [block, box, selector]);
}

/** How each measure went: the worst mark of its steps, or none yet. */
export function measureMarks(score: Score, marks: Map<number, StepMark> | undefined): Map<number, StepMark> {
  const out = new Map<number, StepMark>();
  if (!marks) return out;
  const rank = { ok: 0, warn: 1, bad: 2 } as const;
  for (const st of score.steps) {
    const m = marks.get(st.index);
    if (!m) continue;
    const had = out.get(st.measure);
    if (!had || rank[m] > rank[had]) out.set(st.measure, m);
  }
  return out;
}

/**
 * A chord chart: one box per measure, four to a row, each chord written at
 * the beat it starts on. The measure being played is outlined, and each
 * measure played is tinted by how it went.
 *
 * With `onMeasure` a bar can be touched, to put its chord right, and bars the
 * ear was unsure of have a broken line about them. Both count from the first
 * bar of the song.
 */
export function ChartView({
  score,
  current = null,
  marks,
  perRow = 4,
  parts,
  unsure,
  onMeasure,
}: {
  score: Score;
  current?: number | null;
  marks?: Map<number, StepMark>;
  perRow?: number;
  /** The parts of the song, each named on its first bar. */
  parts?: SongPart[];
  unsure?: number[];
  onMeasure?: (measure: number) => void;
}) {
  const byMeasure = useMemo(() => {
    const out: Array<Array<{ symbol: string; at: number }>> = Array.from({ length: score.measureCount }, () => []);
    for (const c of score.chords) out[c.measure]?.push({ symbol: c.symbol, at: c.start - score.measureStarts[c.measure] });
    return out;
  }, [score]);
  const mm = useMemo(() => measureMarks(score, marks), [marks, score]);
  const nowMeasure = current !== null ? (score.steps[current]?.measure ?? null) : null;
  const beats = measureBeats(score.time);
  const box = useRef<HTMLDivElement>(null);
  // The width a bar needs, in rem, for the names in it. The second of two chords stands at its beat, and its whole name has to fit after that.
  const wide = useMemo(() => Math.max(6, ...byMeasure.filter((b) => b.length > 1).map((b) => (b[b.length - 1].symbol.length * 0.62 * 1.3 + 1.3) / (1 - (b[b.length - 1].at / beats) * 0.88))), [beats, byMeasure]);
  // Where the chart has little room, beside a chord picture at a large text size, it goes two to a row so no chord name is cut short.
  const [cols, setCols] = useState(perRow);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const fit = () => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      setCols(el.clientWidth / rem < perRow * wide ? Math.max(1, Math.round(perRow / 2)) : perRow);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [perRow, wide]);

  useKeepInView(box, nowMeasure === null ? null : `[data-measure="${nowMeasure}"]`, 'nearest');

  return (
    <div ref={box} className="grid gap-2" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {byMeasure.map((chords, m) => {
        const mark = mm.get(m);
        const bar = m + score.measureOffset;
        const named = parts?.find((p) => p.from === bar + 1)?.name;
        const doubt = onMeasure !== undefined && unsure?.includes(bar) === true;
        const Tag = onMeasure ? 'button' : 'div';
        return (
          <Tag
            key={m}
            data-measure={m}
            onClick={onMeasure ? () => onMeasure(bar) : undefined}
            aria-label={onMeasure ? `Bar ${bar + 1}, ${chords.map((c) => c.symbol).join(' ') || 'the same again'}${doubt ? ', not sure' : ''}. Change its chord` : undefined}
            className={`os-measure relative flex h-[5.4rem] items-center rounded-2xl border px-3 text-left ${m === nowMeasure ? 'is-now' : doubt ? 'border-[3px] border-dashed border-os-hint bg-os-surface' : 'border-os-line bg-os-surface'} ${mark ? `is-${mark}` : ''} ${onMeasure ? 'active:scale-[0.98] active:bg-os-raised' : ''}`}
          >
            <span className="absolute left-2.5 top-1 max-w-[85%] truncate text-[13px] font-semibold text-os-muted">
              {bar + 1}
              {named && <span className="ml-2 text-os-accent">{named}</span>}
            </span>
            {mark && m !== nowMeasure && (
              <span className={`os-mark absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full text-white ${mark === 'ok' ? 'bg-os-ok' : mark === 'warn' ? 'bg-os-hint' : 'bg-os-bad'}`} aria-hidden>
                {mark === 'ok' ? (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                ) : mark === 'bad' ? (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round">
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                ) : (
                  <span className="block h-1 w-3 rounded bg-white" />
                )}
              </span>
            )}
            {(() => {
              // Names are set smaller when the bar holds more text, and a name never starts before the one ahead of it
              // ends. Where there is room, each still sits at its beat.
              const letters = chords.reduce((a, c) => a + c.symbol.length, 0);
              const size = chords.length > 1 ? (letters > 4 ? 1.3 : 1.7) : letters >= 5 ? 1.7 : 2.1;
              let before = 0;
              return chords.map((c, i) => {
                const after = before;
                before += c.symbol.length * 0.62 + 0.45;
                return (
                  <span
                    key={i}
                    className="absolute os-title leading-none"
                    style={{ fontSize: `${size}rem`, left: `max(calc(${(c.at / beats) * 88}% + 0.75rem), calc(0.75rem + ${after.toFixed(2)}em))` }}
                  >
                    {c.symbol}
                  </span>
                );
              });
            })()}
            {chords.length === 0 && <span className="text-2xl text-os-faint">%</span>}
          </Tag>
        );
      })}
    </div>
  );
}

/**
 * Lyrics with their chords above the syllables they fall on. The line being
 * sung is large and dark, the chord being played sits on a dark pill, and the
 * lines to come wait below in a quieter size.
 */
export function WordsView({ lyrics, measure = null, score, beat = null }: { lyrics: Array<[number, string]>; measure?: number | null; score?: Score; beat?: number | null }) {
  const lines = useMemo(() => {
    let at = 0;
    return lyrics.map(([bars, text]) => {
      const from = at;
      at += bars;
      const parts = parseChordPro(text);
      return { from, to: at - 1, parts, chars: parts.reduce((n, p) => n + p.text.length, 0) };
    });
  }, [lyrics]);
  const box = useRef<HTMLDivElement>(null);
  const nowLine = measure === null ? -1 : lines.findIndex((l) => measure >= l.from && measure <= l.to);
  useKeepInView(box, nowLine < 0 ? null : `[data-line="${nowLine}"]`, 'start');
  // Which chord of the line is being played: the chords written in the line are those of its measures, in order.
  const live = useMemo(() => {
    if (!score || beat === null || nowLine < 0) return -1;
    const l = lines[nowLine];
    const all = score.chords.filter((c) => c.measure + score.measureOffset >= l.from && c.measure + score.measureOffset <= l.to);
    const written = l.parts.filter((p) => p.chord !== null).length;
    // The chart names a chord in every measure. The words name it once, where it changes.
    const changes = all.filter((c, i) => i === 0 || c.symbol !== all[i - 1].symbol);
    const inLine = all.length === written ? all : changes.length === written ? changes : null;
    // A line that is only partly inside the passage played, or written more loosely than the chart, shows no single chord as live.
    if (!inLine) return -1;
    let k = -1;
    inLine.forEach((c, i) => {
      if (c.start <= beat + 1e-6) k = i;
    });
    return k;
  }, [beat, lines, nowLine, score]);
  return (
    <div ref={box} className="space-y-1" style={{ containerType: 'inline-size' }}>
      {lines.map((l, i) => {
        const now = i === nowLine;
        let chordIndex = -1;
        // The line being sung is set as large as fits on one row, and wraps only if it must.
        const fit = now ? { fontSize: `clamp(1.45rem, calc((100cqw - 2.5rem) / ${Math.max(10, l.chars) * 0.5}), 1.9rem)` } : undefined;
        return (
          <div key={i} data-line={i} className={`rounded-2xl px-4 py-2 transition-colors ${now ? 'bg-os-accent/15' : ''}`}>
            <div className="flex flex-wrap items-end">
              {l.parts.map((p, k) => {
                if (p.chord !== null) chordIndex++;
                const isLive = now && p.chord !== null && chordIndex === live;
                // Word by word, so a long line wraps and is never cut off. The chord stays over the word it belongs to.
                const words = (p.text || ' ').match(/\s*\S+\s*|\s+/g) ?? [' '];
                return words.map((w, j) => (
                  <span key={`${k}-${j}`} className="inline-flex flex-col">
                    {j === 0 && p.chord !== null && (
                      <span className={`os-title whitespace-nowrap font-bold ${p.text.trim().length >= p.chord.length + 3 ? 'w-0' : ''} ${now ? 'h-10 text-[1.75rem] leading-10' : 'h-8 text-[1.4rem] leading-8'}`}>
                        <span className={`mr-2 rounded-lg px-1.5 ${isLive ? 'bg-os-ink text-os-bg' : 'text-os-accent'}`}>{p.chord}</span>
                      </span>
                    )}
                    <span className={`whitespace-pre ${now ? 'text-[1.9rem] leading-[2.6rem] text-os-ink' : 'text-[1.45rem] leading-9 text-os-muted'}`} style={fit}>
                      {w}
                    </span>
                  </span>
                ));
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * The words of a song under its tab: the line being sung, and the one after
 * it. The chord to hold has its own picture beside the tab, so no chord names
 * are written here.
 */
export function WordsLine({ lyrics, measure = null }: { lyrics: Array<[number, string]>; measure?: number | null }) {
  const lines = useMemo(() => {
    let at = 0;
    return lyrics.map(([bars, text]) => {
      const from = at;
      at += bars;
      return { from, to: at - 1, text: parseChordPro(text).map((p) => p.text).join('').trim() };
    });
  }, [lyrics]);
  const now = measure === null ? 0 : lines.findIndex((l) => measure >= l.from && measure <= l.to);
  if (now < 0) return null;
  return (
    <div className="shrink-0 text-center" aria-live="off">
      <div key={now} className="os-fade-up truncate text-[1.9rem] font-medium leading-tight">
        {lines[now].text}
      </div>
      <div className="mt-0.5 min-h-[1.9rem] truncate text-[1.35rem] leading-snug text-os-muted">{lines[now + 1]?.text}</div>
    </div>
  );
}

/** "[G]Amazing [C]grace" into pieces, each a chord and the words it sits over. */
export function parseChordPro(text: string): Array<{ chord: string | null; text: string }> {
  const out: Array<{ chord: string | null; text: string }> = [];
  const re = /\[([^\]]+)\]/g;
  let last = 0;
  let chord: string | null = null;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last || chord !== null) out.push({ chord, text: text.slice(last, m.index) });
    chord = m[1];
    last = m.index + m[0].length;
  }
  out.push({ chord, text: text.slice(last) });
  return out.filter((p) => p.chord !== null || p.text.length > 0);
}
