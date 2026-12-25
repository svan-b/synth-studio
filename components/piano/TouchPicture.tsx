'use client';

/**
 * How strongly each hand was played, drawn over the length of the music. It
 * shows what the ear is learning to notice: one line over another, or a line
 * that grows and settles. It stands where the music stood and is read from
 * the bench, so there is little in it and all of it is large.
 */

import { useMemo } from 'react';
import type { Picture } from '@/lib/piano/learn/music';
import type { Score } from '@/lib/piano/music/score';

const W = 1000;
const H = 360;
const LEFT = 74;
const RIGHT = 24;
const TOP = 64;
const BOTTOM = 44;

type Point = { at: number; v: number };

export default function TouchPicture({ picture, score }: { picture: Picture; score: Score }) {
  const lines: Point[][] = useMemo(() => (picture.kind === 'balance' ? [picture.tune, picture.under] : picture.phrases.map((p) => p.notes)), [picture]);
  const all = lines.flat();
  // The scale is the learner's own range, widened a little, and never so narrow that small unevenness looks like a storm.
  const low = Math.min(...all.map((p) => p.v));
  const high = Math.max(...all.map((p) => p.v));
  const mid = (low + high) / 2;
  const half = Math.max(0.2, (high - low) / 2 + 0.04);
  const x = (beat: number) => LEFT + (beat / score.totalBeats) * (W - LEFT - RIGHT);
  const y = (v: number) => TOP + (1 - (v - (mid - half)) / (2 * half)) * (H - TOP - BOTTOM);
  const path = (ps: Point[]) => ps.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.at).toFixed(1)} ${y(p.v).toFixed(1)}`).join(' ');
  const dots = all.length <= 90;
  const every = score.measureCount > 32 ? 8 : score.measureCount > 16 ? 4 : score.measureCount > 8 ? 2 : 1;
  const bar = (m: number) => ({ from: score.measureStarts[m], to: score.measureStarts[m + 1] ?? score.totalBeats });

  const label =
    picture.kind === 'balance'
      ? `How strongly the tune and the rest were played. ${picture.covered.length === 0 ? 'The tune was the stronger in every measure.' : `The rest was as strong as the tune in ${picture.covered.length} measures.`}`
      : `How strongly the tune was played. ${picture.phrases.filter((p) => p.shaped).length} of ${picture.phrases.length} phrases grew and settled.`;

  return (
    <div className="flex h-full flex-col justify-center pb-2">
      {/* The legend is larger than the drawing's own words, and names what each colour is. */}
      <div className="flex shrink-0 flex-wrap items-center gap-x-7 gap-y-1 px-2 text-[1.15rem] text-mc-ink">
        <span className="font-semibold">How it sounded</span>
        {picture.kind === 'balance' ? (
          <>
            <span className="flex items-center gap-2">
              <span className="h-1 w-7 rounded-full bg-mc-accent" />
              {picture.topLine ? 'The tune' : picture.hand === 'R' ? 'Right hand, the tune' : 'Left hand, the tune'}
            </span>
            <span className="flex items-center gap-2">
              <span className="h-1 w-7 rounded-full bg-mc-faint" />
              {picture.topLine ? 'Everything under it' : picture.hand === 'R' ? 'Left hand' : 'Right hand'}
            </span>
            {picture.covered.length > 0 && (
              <span className="flex items-center gap-2">
                <span className="h-4 w-7 rounded bg-mc-hint/25" />
                Tune covered
              </span>
            )}
          </>
        ) : (
          <span className="flex items-center gap-2">
            <span className="h-1 w-7 rounded-full bg-mc-accent" />
            The tune, phrase by phrase
          </span>
        )}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="min-h-0 w-full flex-1" role="img" aria-label={label}>
        {picture.kind === 'balance' &&
          picture.covered.map((m) => {
            const b = bar(m);
            return <rect key={m} x={x(b.from)} y={TOP - 14} width={Math.max(2, x(b.to) - x(b.from) - 2)} height={H - TOP - BOTTOM + 14} rx={4} className="fill-mc-hint/20" />;
          })}
        {/* Measure lines, with the same numbers the music has. */}
        {score.measureStarts.map((s, m) =>
          m % every === 0 ? (
            <g key={m}>
              <line x1={x(s)} x2={x(s)} y1={TOP - 14} y2={H - BOTTOM} className="stroke-mc-line" strokeWidth={1} />
              <text x={x(s) + 5} y={H - BOTTOM + 24} className="fill-mc-muted" fontSize={18}>
                {m + 1}
              </text>
            </g>
          ) : null,
        )}
        <line x1={LEFT} x2={W - RIGHT} y1={H - BOTTOM} y2={H - BOTTOM} className="stroke-mc-line" strokeWidth={1} />
        <text x={LEFT - 12} y={TOP} textAnchor="end" className="fill-mc-muted" fontSize={18}>
          loud
        </text>
        <text x={LEFT - 12} y={H - BOTTOM - 2} textAnchor="end" className="fill-mc-muted" fontSize={18}>
          soft
        </text>

        {picture.kind === 'balance' ? (
          <>
            <Line points={picture.under} d={path(picture.under)} x={x} y={y} dots={dots} tone="under" />
            <Line points={picture.tune} d={path(picture.tune)} x={x} y={y} dots={dots} tone="tune" />
          </>
        ) : (
          picture.phrases.map((p) => {
            const from = bar(p.from).from;
            const to = bar(p.to).to;
            return (
              <g key={p.from}>
                <path
                  d={`${path(p.notes)} L${x(p.notes[p.notes.length - 1].at).toFixed(1)} ${H - BOTTOM} L${x(p.notes[0].at).toFixed(1)} ${H - BOTTOM} Z`}
                  className="fill-mc-accent/10"
                />
                <Line points={p.notes} d={path(p.notes)} x={x} y={y} dots={dots} tone="tune" />
                <text x={(x(from) + x(to)) / 2} y={28} textAnchor="middle" fontSize={picture.phrases.length > 5 ? 15 : 19} className={p.shaped ? 'fill-mc-ok-ink' : 'fill-mc-hint-ink'} fontWeight={600}>
                  {p.shaped ? 'grew and settled' : p.why === 'level' ? 'level' : p.why === 'ends loud' ? 'never settled' : p.why === 'starts loud' ? 'began loud' : 'no one peak'}
                </text>
              </g>
            );
          })
        )}
      </svg>
    </div>
  );
}

function Line({ points, d, x, y, dots, tone }: { points: Point[]; d: string; x: (b: number) => number; y: (v: number) => number; dots: boolean; tone: 'tune' | 'under' }) {
  return (
    <g>
      <path d={d} fill="none" strokeWidth={tone === 'tune' ? 3 : 2} strokeLinejoin="round" strokeLinecap="round" className={tone === 'tune' ? 'stroke-mc-accent' : 'stroke-mc-faint'} />
      {dots &&
        points.map((p, i) => (
          <circle key={i} cx={x(p.at)} cy={y(p.v)} r={tone === 'tune' ? 5.5 : 4.5} strokeWidth={2} className={`stroke-mc-bg ${tone === 'tune' ? 'fill-mc-accent' : 'fill-mc-faint'}`} />
        ))}
    </g>
  );
}
