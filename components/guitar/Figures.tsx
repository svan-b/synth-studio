'use client';

import { useMemo } from 'react';
import { resolveMusic } from '@/lib/guitar/content/catalog';
import type { Figure } from '@/lib/guitar/content/types';
import { shapeFor } from '@/lib/guitar/music/chords';
import { bassStrings } from '@/lib/guitar/music/score';
import { STRING_LETTER, STRING_NAME, isCompound, type StringNo, type TimeSig } from '@/lib/guitar/music/theory';
import { ChordDiagram } from './ChordDiagram';
import { HandChanges, HandChord } from './Hand';
import { TabView } from './TabView';

/** The neck lying down, as you look down at it: the thin string at the top, frets left to right. */
export function Neck({ marks, frets = 5, from, highlight }: { marks: Array<{ string: StringNo; fret: number; label?: string }>; frets?: number; from?: number; highlight?: { string: StringNo; fret: number } | null }) {
  // The first fret shown. A note higher than the picture reaches moves the picture up the neck to it.
  const highest = Math.max(0, ...marks.map((m) => m.fret));
  const first = from ?? (highest <= frets ? 1 : highest - frets + 1);
  const W = 520;
  const left = 66;
  const right = 8;
  const top = 20;
  const gap = 33;
  const fw = (W - left - right) / frets;
  const H = top * 2 + gap * 5 + 22;
  const y = (s: StringNo) => top + (s - 1) * gap;
  const x = (f: number) => (f === 0 ? left - 21 : left + (f - first + 0.5) * fw);
  return (
    <svg width="100%" viewBox={`0 0 ${W} ${H}`} style={{ maxWidth: W }} role="img" aria-label="The neck">
      <rect x={left} y={y(1) - 6} width={W - left - right} height={gap * 5 + 12} rx={4} fill="rgb(var(--os-wood) / 0.12)" />
      {Array.from({ length: frets + 1 }, (_, i) => (
        <line key={i} x1={left + i * fw} x2={left + i * fw} y1={y(1) - 6} y2={y(6) + 6} stroke="rgb(var(--os-ink))" strokeOpacity={i === 0 && first === 1 ? 0.9 : 0.3} strokeWidth={i === 0 && first === 1 ? 5 : 2} />
      ))}
      {[3, 5, 7, 9].filter((f) => f >= first && f < first + frets).map((f) => (
        <circle key={f} cx={x(f)} cy={(y(3) + y(4)) / 2} r={6} fill="rgb(var(--os-ink))" fillOpacity={0.12} />
      ))}
      {([1, 2, 3, 4, 5, 6] as StringNo[]).map((s) => (
        <g key={s}>
          <text x={4} y={y(s) + 7} fontSize={20} fontWeight={700} fill="rgb(var(--os-muted))">
            {STRING_LETTER[s]}
          </text>
          <line x1={left - 36} x2={W - right} y1={y(s)} y2={y(s)} stroke="rgb(var(--os-string))" strokeWidth={1 + (s - 1) * 0.5} />
        </g>
      ))}
      {Array.from({ length: frets }, (_, i) => (
        <text key={i} x={left + (i + 0.5) * fw} y={H - 3} textAnchor="middle" fontSize={20} fontWeight={600} fill="rgb(var(--os-muted))">
          {first + i}
        </text>
      ))}
      {marks.map((m, i) => {
        const lit = highlight && highlight.string === m.string && highlight.fret === m.fret;
        return (
          <g key={i}>
            <circle cx={x(m.fret)} cy={y(m.string)} r={15.5} fill={lit ? 'rgb(var(--os-hint))' : m.fret === 0 ? 'rgb(var(--os-bg))' : 'rgb(var(--os-ink))'} stroke="rgb(var(--os-ink))" strokeWidth={m.fret === 0 ? 2.5 : 0} />
            {m.label && (
              <text x={x(m.fret)} y={y(m.string) + 6.5} textAnchor="middle" fontSize={m.label.length > 1 ? 15 : 19} fontWeight={800} fill={m.fret === 0 && !lit ? 'rgb(var(--os-ink))' : 'rgb(var(--os-bg))'}>
                {m.label}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

/** The six strings by number and name, standing up as in a chord picture. */
export function StringsFigure({ highlight }: { highlight?: StringNo[] }) {
  const W = 360;
  const H = 230;
  const xs = (s: StringNo) => 40 + (6 - s) * 56;
  return (
    <svg width="100%" viewBox={`0 0 ${W} ${H}`} style={{ maxWidth: W }} role="img" aria-label="The six strings">
      {([6, 5, 4, 3, 2, 1] as StringNo[]).map((s) => {
        const lit = !highlight || highlight.includes(s);
        return (
          <g key={s} opacity={lit ? 1 : 0.3}>
            <text x={xs(s)} y={22} textAnchor="middle" fontSize={20} fontWeight={800} fill="rgb(var(--os-ink))">
              {STRING_LETTER[s].toUpperCase()}
            </text>
            <line x1={xs(s)} x2={xs(s)} y1={36} y2={176} stroke="rgb(var(--os-wood))" strokeWidth={1.5 + (s - 1) * 0.8} strokeLinecap="round" />
            <circle cx={xs(s)} cy={196} r={13} fill={lit && highlight ? 'rgb(var(--os-accent))' : 'rgb(var(--os-raised))'} />
            <text x={xs(s)} y={201} textAnchor="middle" fontSize={14} fontWeight={800} fill={lit && highlight ? 'rgb(var(--os-bg))' : 'rgb(var(--os-ink))'}>
              {s}
            </text>
            <title>{`String ${s}, ${STRING_NAME[s]}`}</title>
          </g>
        );
      })}
      <text x={40} y={226} fontSize={12} fill="rgb(var(--os-muted))">
        thickest
      </text>
      <text x={W - 28} y={226} textAnchor="end" fontSize={12} fill="rgb(var(--os-muted))">
        thinnest
      </text>
    </svg>
  );
}

/**
 * How a strum pattern is counted, with a mark over each count for what the
 * hand does. `move` marks the counts left free to change chord, by eighth
 * note, each with the chord to move to.
 */
export function PatternView({ pattern, time = [4, 4], now = null, large = false, move }: { pattern: string; time?: TimeSig; now?: number | null; large?: boolean; move?: Map<number, string> }) {
  const slots = pattern.replace(/\s+/g, '').split('');
  const compound = isCompound(time);
  const counts = slots.map((_, i) => (compound ? String(i + 1) : i % 2 === 0 ? String(i / 2 + 1) : 'and'));
  const count = (i: number) => <span className={`font-semibold ${large ? 'text-[1.35rem]' : 'text-sm'} ${counts[i] === 'and' ? 'text-os-faint' : 'text-os-muted'}`}>{counts[i] === 'and' ? '&' : counts[i]}</span>;
  const width = large ? 4.1 : 3;
  const parts: JSX.Element[] = [];
  for (let i = 0; i < slots.length; i++) {
    const to = move?.get(i);
    if (to !== undefined) {
      let j = i;
      while (move?.get(j + 1) === to && j + 1 < slots.length) j++;
      const n = j - i + 1;
      const lit = now !== null && now >= i && now <= j;
      const from = i;
      const text = n >= 4 || (n === 3 && to.length <= 3) ? `move to ${to}` : n >= 2 ? `to ${to}` : to;
      // The hand's own time: one block, so it reads as somewhere to go and not as strums left out. The words shrink before they touch its sides.
      parts.push(
        <div key={i} className="flex min-w-0 shrink flex-col" style={{ width: `${n * width + (n - 1) * 0.375}rem` }}>
          <span
            className={`flex items-center justify-center overflow-hidden whitespace-nowrap rounded-2xl border-[3px] border-dashed font-semibold transition-colors duration-75 ${large ? 'h-16' : 'h-9'} ${lit ? 'border-os-accent bg-os-accent text-white' : 'border-os-accent/60 bg-os-accent/10 text-os-ink'}`}
            style={{ containerType: 'inline-size' }}
          >
            <span style={{ fontSize: `min(${large ? 1.5 : 0.875}rem, calc((100cqw - 0.9rem) / ${(text.length * 0.56).toFixed(2)}))` }}>{text}</span>
          </span>
          {/* The same space under the counts as the strums beside it have, so all the counts stand on one line. */}
          <span className={`flex ${large ? 'pb-2' : 'pb-1.5'}`}>
            {Array.from({ length: n }, (_, k) => (
              <span key={k} className="flex flex-1 justify-center">
                {count(from + k)}
              </span>
            ))}
          </span>
        </div>,
      );
      i = j;
      continue;
    }
    const c = slots[i];
    const lit = now === i;
    const aw = large ? 40 : 26;
    const ah = large ? 52 : 34;
    parts.push(
      <div key={i} className={`flex min-w-0 shrink ${large ? 'w-[4.1rem] py-2' : 'w-12 py-1.5'} flex-col items-center rounded-2xl transition-colors duration-75 ${lit ? 'bg-os-accent/30 ring-2 ring-os-accent' : ''}`}>
        <span className={`flex w-full items-center justify-center ${large ? 'h-14' : 'h-9'} ${c === '.' ? 'text-os-line' : 'text-os-ink'}`}>
          {c === 'D' && (
            <svg width={aw} height={ah} viewBox="0 0 26 34" aria-label="down">
              <path d="M13 3v26M5 21l8 9 8-9" fill="none" stroke="currentColor" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
          {c === 'U' && (
            <svg width={aw} height={ah} viewBox="0 0 26 34" aria-label="up">
              <path d="M13 31V5M5 13l8-9 8 9" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" opacity={0.75} />
            </svg>
          )}
          {(c === 'B' || c === 'A') && (
            <span className={`flex aspect-square items-center justify-center rounded-full bg-os-ink font-bold text-os-bg ${large ? 'w-[min(3rem,100%)]' : 'w-9'}`} style={{ containerType: 'inline-size' }}>
              <span style={{ fontSize: `min(${large ? 1 : 0.875}rem, 33cqw)` }}>{c === 'B' ? 'bass' : 'alt'}</span>
            </span>
          )}
          {c === 'x' && (
            <svg width={aw} height={ah} viewBox="0 0 26 34" aria-label="strings stopped">
              <path d="M5 9l16 16M21 9L5 25" fill="none" stroke="currentColor" strokeWidth={3.6} strokeLinecap="round" />
            </svg>
          )}
          {c === '.' && <span className="block text-2xl leading-none">.</span>}
        </span>
        {count(i)}
      </div>,
    );
  }
  return (
    <div className="flex max-w-full items-end gap-1.5" role="img" aria-label={`Strum pattern ${pattern}`}>
      {parts}
    </div>
  );
}

/** An acoustic guitar with its parts named. */
export function GuitarFigure() {
  return (
    <svg width="100%" viewBox="0 0 640 260" style={{ maxWidth: 640 }} role="img" aria-label="The parts of a guitar">
      <g fill="rgb(var(--os-wood) / 0.22)" stroke="rgb(var(--os-wood))" strokeWidth={3}>
        <path d="M40 130c0-62 40-98 92-98 40 0 58 22 84 22s44-22 84-22c52 0 92 36 92 98s-40 98-92 98c-40 0-58-22-84-22s-44 22-84 22c-52 0-92-36-92-98z" />
      </g>
      <circle cx={228} cy={130} r={36} fill="rgb(var(--os-ink) / 0.85)" stroke="rgb(var(--os-wood))" strokeWidth={6} />
      <rect x={96} y={118} width={20} height={24} rx={3} fill="rgb(var(--os-wood))" />
      <rect x={380} y={113} width={190} height={34} rx={4} fill="rgb(var(--os-wood) / 0.5)" stroke="rgb(var(--os-wood))" strokeWidth={2} />
      {[400, 425, 450, 475, 500, 525, 550].map((x) => (
        <line key={x} x1={x} x2={x} y1={113} y2={147} stroke="rgb(var(--os-ink))" strokeOpacity={0.5} strokeWidth={2} />
      ))}
      <path d="M570 108h46l12 10v24l-12 10h-46z" fill="rgb(var(--os-wood) / 0.6)" stroke="rgb(var(--os-wood))" strokeWidth={2} />
      {[586, 604].map((x) => (
        <g key={x}>
          <circle cx={x} cy={100} r={6} fill="rgb(var(--os-ink))" />
          <circle cx={x} cy={160} r={6} fill="rgb(var(--os-ink))" />
        </g>
      ))}
      {[118, 123, 128, 133, 138, 143].map((y) => (
        <line key={y} x1={106} x2={590} y1={y} y2={y} stroke="rgb(var(--os-string))" strokeWidth={1.2} />
      ))}
      <g fontSize={15} fontWeight={700} fill="rgb(var(--os-ink))" textAnchor="middle">
        <text x={140} y={250}>body</text>
        <text x={228} y={196}>soundhole</text>
        <text x={106} y={104}>bridge</text>
        <text x={470} y={176}>neck and frets</text>
        <text x={596} y={190}>tuning pegs</text>
        <text x={596} y={84}>headstock</text>
      </g>
    </svg>
  );
}

/** The hand that presses the strings, with its fingers numbered. */
export function HandFigure() {
  const fingers = [
    { n: 1, x: 118, y: 40, h: 92 },
    { n: 2, x: 162, y: 24, h: 108 },
    { n: 3, x: 206, y: 34, h: 98 },
    { n: 4, x: 248, y: 62, h: 72 },
  ];
  return (
    <svg width="100%" viewBox="0 0 360 260" style={{ maxWidth: 360 }} role="img" aria-label="Finger numbers">
      <g fill="rgb(var(--os-raised))" stroke="rgb(var(--os-ink))" strokeOpacity={0.4} strokeWidth={2}>
        <path d="M96 128h176v62c0 34-30 58-70 58h-34c-40 0-72-24-72-58z" />
        <path d="M96 150c-26-6-50-28-58-56-4-14 12-22 22-10l34 40z" />
        {fingers.map((f) => (
          <rect key={f.n} x={f.x - 19} y={f.y} width={38} height={f.h + 20} rx={19} />
        ))}
      </g>
      {fingers.map((f) => (
        <g key={f.n}>
          <circle cx={f.x} cy={f.y + 22} r={16} fill="rgb(var(--os-accent))" />
          <text x={f.x} y={f.y + 28} textAnchor="middle" fontSize={17} fontWeight={800} fill="rgb(var(--os-bg))">
            {f.n}
          </text>
        </g>
      ))}
      <text x={60} y={86} textAnchor="middle" fontSize={14} fontWeight={700} fill="rgb(var(--os-muted))">
        thumb
      </text>
    </svg>
  );
}

export default function FigureView({ figure, large = false }: { figure: Figure; large?: boolean }) {
  const tabScore = useMemo(() => (figure.kind === 'tab' ? resolveMusic(figure.music) : null), [figure]);
  let body: JSX.Element;
  switch (figure.kind) {
    case 'chord':
      // Where there is room, a hand shows how it is held, and a touch sounds a string, or the chord taken apart and strummed.
      body =
        large && !figure.strings ? (
          <HandChord chord={figure.chord} variant={figure.variant} reading={figure.reading} />
        ) : (
          <ChordDiagram chord={figure.chord} variant={figure.variant} width={large ? 300 : 200} strings={figure.strings} />
        );
      break;
    case 'chords':
      body =
        figure.bass ? (
          <div className="flex flex-wrap justify-center gap-x-5 gap-y-6">
            {figure.chords.map((c) => {
              const shape = shapeFor(c, figure.variants?.[c]);
              const { root, alt } = bassStrings(shape, c);
              return <ChordDiagram key={c} shape={shape} width={large ? 172 : 140} strings={{ [root]: 'now', [alt]: 'now' }} />;
            })}
          </div>
        ) : large && figure.chords.length > 1 && figure.chords.length <= 4 ? (
          <HandChanges chords={figure.chords} variants={figure.variants} />
        ) : (
          <div className="flex flex-wrap justify-center gap-6">
            {figure.chords.map((c) => (
              <ChordDiagram key={c} chord={c} variant={figure.variants?.[c]} width={large ? 210 : 150} />
            ))}
          </div>
        );
      break;
    case 'neck':
      body = <Neck marks={figure.marks} frets={figure.frets} from={figure.from} />;
      break;
    case 'strings':
      body = <StringsFigure highlight={figure.highlight} />;
      break;
    case 'pattern':
      body = <PatternView pattern={figure.pattern} time={figure.time} large={large} />;
      break;
    case 'tab':
      body = <div className="h-[200px] w-full">{tabScore && <TabView score={tabScore} compact />}</div>;
      break;
    case 'guitar':
      body = <GuitarFigure />;
      break;
    case 'hand':
      body = <HandFigure />;
      break;
  }
  return (
    <figure className={`flex flex-col items-center gap-3 rounded-3xl bg-os-surface px-5 py-6 ${large ? 'w-full' : ''}`}>
      {body}
      {figure.caption && <figcaption className={`text-center text-os-muted ${large ? 'text-[1.2rem]' : 'text-[15px]'}`}>{figure.caption}</figcaption>}
    </figure>
  );
}
