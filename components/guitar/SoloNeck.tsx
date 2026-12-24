'use client';

/**
 * The neck lying down, with only the notes that sound right on it.
 *
 * The thin string is at the top, as in tab and as it looks from above with a
 * guitar on the lap. The notes that are in the chord of the moment are full
 * of colour, and the others are only outlined, so there is always somewhere
 * to land. Each can be touched, so somebody with no guitar in their hands can
 * take a solo on the glass.
 */

import { memo, useCallback } from 'react';
import { guitar } from '@/lib/guitar/audio/engine';
import { restOn, type SafeNote } from '@/lib/guitar/jam/solo';
import { useGuitar } from '@/lib/guitar/learn/store';
import { STRING_LETTER, STRING_NAME, type StringNo } from '@/lib/guitar/music/theory';
import { lettersOn } from './Sleeve';

const W = 1120;
const NUT = 168;
const END = 24;
const TOP = 40;
const GAP = 58;
const FRETS = 4;
const HIGH = TOP + 5 * GAP + 62;
const STRINGS: StringNo[] = [1, 2, 3, 4, 5, 6];

export interface Lit {
  string: StringNo;
  fret: number;
  /** Changes with every note, so the same one can light twice running. */
  key: number;
}

export const SoloNeck = memo(function SoloNeck({ notes, chord, ink, lit, dim = false, onNote, className }: { notes: SafeNote[]; chord: string; /** The colour of the notes to land on. */ ink: string; /** The note the lead guitar is playing now. */ lit: Lit | null; /** While it is somebody else's turn. */ dim?: boolean; onNote?: (n: SafeNote) => void; className?: string }) {
  const leftHanded = useGuitar((s) => s.settings.leftHanded);
  const fw = (W - NUT - END) / FRETS;
  const flip = (x: number) => (leftHanded ? W - x : x);
  const x = (fret: number) => flip(fret === 0 ? NUT - 44 : NUT + (fret - 0.5) * fw);
  const y = (s: StringNo) => TOP + (s - 1) * GAP;
  const home = restOn(notes, chord);
  const touch = useCallback(
    (n: SafeNote) => {
      void guitar.unlock();
      guitar.pluck(n.midi, undefined, { velocity: 0.95, string: n.string, seconds: 1.4 });
      onNote?.(n);
    },
    [onNote],
  );
  return (
    <svg viewBox={`0 0 ${W} ${HIGH}`} className={className} role="group" aria-label={`The notes to play over ${chord}`} style={{ touchAction: 'manipulation' }}>
      <rect x={flip(NUT) - (leftHanded ? W - NUT - END : 0)} y={TOP - 18} width={W - NUT - END} height={5 * GAP + 36} rx={8} fill="rgb(var(--os-wood) / 0.16)" />
      {Array.from({ length: FRETS + 1 }, (_, i) => (
        <line key={i} x1={flip(NUT + i * fw)} x2={flip(NUT + i * fw)} y1={TOP - 18} y2={TOP + 5 * GAP + 18} stroke="rgb(var(--os-ink))" strokeOpacity={i === 0 ? 0.9 : 0.28} strokeWidth={i === 0 ? 9 : 3} />
      ))}
      <circle cx={flip(NUT + 2.5 * fw)} cy={TOP + 3.5 * GAP} r={10} fill="rgb(var(--os-ink))" fillOpacity={0.16} />
      {STRINGS.map((s) => (
        <g key={s}>
          <line x1={flip(NUT - 92)} x2={flip(W - END)} y1={y(s)} y2={y(s)} stroke="rgb(var(--os-string))" strokeOpacity={s > 3 ? 0.4 : 0.9} strokeWidth={2 + (s - 1) * 0.9} />
          <text x={flip(28)} y={y(s) + 10} textAnchor="middle" fontSize={28} fontWeight={700} fill="rgb(var(--os-muted))" fillOpacity={s > 3 ? 0.55 : 1}>
            {STRING_LETTER[s]}
          </text>
        </g>
      ))}
      {[1, 2, 3, 4].map((f) => (
        <text key={f} x={flip(NUT + (f - 0.5) * fw)} y={HIGH - 8} textAnchor="middle" fontSize={24} fontWeight={600} fill="rgb(var(--os-muted))">
          {f}
        </text>
      ))}
      <g style={{ opacity: dim ? 0.62 : 1, transition: 'opacity 250ms' }}>
        {notes.map((n) => {
          const rests = home.includes(n);
          return (
            <g
              key={`${n.string}-${n.fret}`}
              role="button"
              tabIndex={-1}
              aria-label={`${STRING_NAME[n.string]} string, ${n.fret === 0 ? 'open' : `fret ${n.fret}`}${rests ? ', in the chord' : ''}`}
              onPointerDown={() => touch(n)}
              style={{ cursor: 'pointer' }}
            >
              <circle cx={x(n.fret)} cy={y(n.string)} r={40} fill="transparent" />
              <circle cx={x(n.fret)} cy={y(n.string)} r={27} fill={rests ? ink : 'rgb(var(--os-bg))'} stroke={ink} strokeWidth={4} style={{ transition: 'fill 160ms' }} />
              <text x={x(n.fret)} y={y(n.string) + 11} textAnchor="middle" fontSize={31} fontWeight={800} fill={rests ? lettersOn(ink) : 'rgb(var(--os-ink))'}>
                {n.fret}
              </text>
            </g>
          );
        })}
      </g>
      {lit && (
        <g key={lit.key} pointerEvents="none">
          <g className="os-lit">
            <circle cx={x(lit.fret)} cy={y(lit.string)} r={33} fill="rgb(var(--os-ink))" />
            <text x={x(lit.fret)} y={y(lit.string) + 13} textAnchor="middle" fontSize={36} fontWeight={800} fill="rgb(var(--os-bg))">
              {lit.fret}
            </text>
          </g>
          <circle cx={x(lit.fret)} cy={y(lit.string)} r={36} fill="none" stroke="rgb(var(--os-ink))" strokeWidth={10} className="os-heard" style={{ transformBox: 'fill-box', transformOrigin: 'center' }} />
        </g>
      )}
    </svg>
  );
});
