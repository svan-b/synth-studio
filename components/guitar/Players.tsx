'use client';

/**
 * The band, as you would see it from the chair in front of the stage.
 *
 * Four figures cut from the same shapes as the sleeves, in the colours of the
 * song. Each moves with the sounds it makes: the drum that is struck lights
 * up, the key that is played goes down, and the heads nod on the beat. The
 * fourth is the learner. Nothing here is needed to follow the music. It is
 * there because playing with people is the best part of playing.
 */

import { memo, useEffect, useMemo, useRef, type CSSProperties } from 'react';
import { bandBus, type BandPulse } from '@/lib/guitar/audio/band';
import { guitar } from '@/lib/guitar/audio/engine';
import { useGuitar } from '@/lib/guitar/learn/store';
import { dayInks, lampsOf, litInks } from './Sleeve';

const EASE = 'cubic-bezier(0.2, 0.7, 0.2, 1)';

/** Light a part up and let it fade. */
function light(el: Element | null | undefined, strength: number, ms = 320): void {
  el?.animate([{ opacity: Math.min(1, 0.45 + strength * 0.6) }, { opacity: 0 }], { duration: ms, easing: 'ease-out' });
}

/** Give a part a knock. */
function knock(el: Element | null | undefined, to: string, ms = 220): void {
  el?.animate([{ transform: 'none' }, { transform: to, offset: 0.25 }, { transform: 'none' }], { duration: ms, easing: EASE });
}

const WHITE = [0, 2, 4, 5, 7, 9, 11];

/** What to put on the element that holds a room where the band plays: the lights down, and two lamps in the colours of the song. */
export function stageFor(songId: string): { className: string; style: CSSProperties } {
  return { className: 'os-stage', style: lampsOf(songId) };
}

/** The same, or null where the learner has asked for a light page throughout. */
export function useStage(songId = 'first-light'): { className: string; style: CSSProperties } | null {
  const light = useGuitar((s) => s.settings.theme === 'light');
  return useMemo(() => (light ? null : stageFor(songId)), [light, songId]);
}

/** The players on a stage 520 wide and 200 high. `record` puts a record player in the band's place. */
export const Players = memo(function Players({ songId, playing, record, tune = true, you = true, className, lights = 'low', day, inks }: { songId: string; playing: boolean; record?: boolean; /** Is somebody playing the tune? */ tune?: boolean; you?: boolean; className?: string; /** 'up' keeps the band bright while it is not playing. */ lights?: 'low' | 'up'; /** Drawn for a light page. */ day?: boolean; /** Colours of its own, in place of the song's. */ inks?: [string, string, string] }) {
  const [p1, p2, p3] = useMemo(() => inks ?? (day ? dayInks(songId) : litInks(songId)), [day, inks, songId]);
  const root = useRef<SVGSVGElement>(null);
  const dark = '#171816';

  useEffect(() => {
    if (!playing) return;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const part = (name: string) => root.current?.querySelector(`[data-p="${name}"]`);
    const show = (p: BandPulse) => {
      const v = p.velocity;
      switch (p.voice) {
        case 'kick':
          light(part('kick'), v);
          if (!still) knock(part('kick-drum'), 'scale(1.06)');
          break;
        case 'snare':
        case 'rim':
          light(part('snare'), v);
          if (!still) knock(part('snare-drum'), 'translateY(2.5px)');
          break;
        case 'tom':
          light(part('tom'), v);
          break;
        case 'hat':
        case 'openhat':
        case 'shaker':
          if (!still) knock(part('hat'), `rotate(${p.voice === 'openhat' ? 9 : 5}deg)`, 160);
          break;
        case 'ride':
        case 'crash':
          if (!still) knock(part('ride'), `rotate(${p.voice === 'crash' ? -14 : -6}deg)`, p.voice === 'crash' ? 700 : 260);
          break;
        case 'stick':
          if (!still) ['h1', 'h2', 'h3', 'h4'].forEach((h) => knock(part(h), 'translateY(3px)', 260));
          break;
        case 'bass':
          light(part('bass'), v, 480);
          if (!still) knock(part('bass-body'), 'rotate(2.4deg)', 260);
          break;
        case 'tune': {
          const pc = ((((p.midi ?? 60) % 12) + 12) % 12);
          const key = WHITE.findIndex((w) => w >= pc);
          light(part(`key-${key < 0 ? 6 : key}`), 1, 520);
          break;
        }
        case 'guitar':
          light(part('you'), 0.9, 420);
          if (!still) knock(part('you-body'), 'rotate(-2.4deg)', 240);
          break;
      }
      // The heads nod with the drums that mark the beat.
      if (!still && (p.voice === 'kick' || p.voice === 'snare')) ['h1', 'h2', 'h3', 'h4'].forEach((h) => knock(part(h), `translateY(${p.voice === 'kick' ? 3 : 1.5}px)`, 300));
    };
    const off = bandBus.subscribe((p) => {
      const t = setTimeout(
        () => {
          timers.delete(t);
          show(p);
        },
        Math.max(0, (p.when - guitar.now()) * 1000),
      );
      timers.add(t);
    });
    return () => {
      off();
      timers.forEach((t) => clearTimeout(t));
    };
  }, [playing]);

  const box = { transformBox: 'fill-box' as const, transformOrigin: 'center' };
  return (
    <svg ref={root} viewBox={you ? '0 0 520 200' : '0 0 420 200'} className={`${className ?? ''} transition-opacity duration-700 ${playing || lights === 'up' ? 'opacity-100' : 'opacity-60'}`} aria-hidden>
      {record ? (
        <g>
          <rect x="60" y="150" width="270" height="34" rx="8" fill={p2} />
          <g className={playing ? 'os-spin' : ''} style={{ transformOrigin: '180px 96px' }}>
            <circle cx="180" cy="96" r="76" fill="#0c0c0b" stroke="#35332f" strokeWidth="2" />
            {[66, 57, 48, 39].map((r) => (
              <circle key={r} cx="180" cy="96" r={r} fill="none" stroke="#35332f" strokeWidth="1.2" />
            ))}
            <circle cx="180" cy="96" r="27" fill={p1} />
            <path d="M180 69a27 27 0 0 1 27 27h-27Z" fill={p3} />
            <circle cx="180" cy="96" r="3.4" fill="#0c0c0b" />
          </g>
          <path d="M300 34v62l-38 34" fill="none" stroke={p1} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="300" cy="34" r="11" fill={p3} />
        </g>
      ) : (
        <>
          {/* The drummer, behind the kit. */}
          <g data-p="h1">
            <circle cx="100" cy="62" r="17" fill={p1} />
            <path d="M64 120a36 36 0 0 1 72 0Z" fill={p2} />
          </g>
          <path d="M34 96v94M170 82v108M56 144v46" stroke="#5d5b54" strokeWidth="3" strokeLinecap="round" />
          <g data-p="kick-drum" style={box}>
            <circle cx="100" cy="150" r="39" fill={p3} />
            <circle cx="100" cy="150" r="31" fill={dark} />
            <circle data-p="kick" cx="100" cy="150" r="31" fill={p3} opacity="0" />
            <circle cx="100" cy="150" r="7" fill={p3} />
          </g>
          <g data-p="snare-drum" style={box}>
            <rect x="38" y="128" width="36" height="16" rx="3" fill={p1} />
            <rect data-p="snare" x="36" y="124" width="40" height="22" rx="5" fill="#fff" opacity="0" />
          </g>
          <rect x="124" y="104" width="35" height="16" rx="3" fill={p1} />
          <rect data-p="tom" x="122" y="101" width="39" height="21" rx="5" fill="#fff" opacity="0" />
          <ellipse data-p="hat" cx="34" cy="96" rx="22" ry="4" fill={p2} style={box} />
          <g transform="rotate(-13 168 82)">
            <ellipse data-p="ride" cx="168" cy="82" rx="27" ry="4.6" fill={p2} style={box} />
          </g>

          {/* The bass player. */}
          <g data-p="h2">
            <circle cx="244" cy="50" r="17" fill={p3} />
          </g>
          <path d="M214 190v-74a30 30 0 0 1 60 0v74Z" fill={p1} />
          <g data-p="bass-body" style={box}>
            <g transform="rotate(-34 244 138)">
              <rect x="240" y="40" width="8" height="84" rx="2" fill={p2} />
              <rect x="236" y="26" width="16" height="20" rx="4" fill={p2} />
              <path d="M222 138c0-15 10-22 22-22s22 7 22 22-9 25-22 25-22-10-22-25Z" fill={p2} />
              <path data-p="bass" d="M222 138c0-15 10-22 22-22s22 7 22 22-9 25-22 25-22-10-22-25Z" fill="#fff" opacity="0" />
              <path d="M244 40v112" stroke={dark} strokeWidth="1.6" opacity="0.65" />
            </g>
          </g>

          {/* The keys, for the tune. */}
          <g opacity={tune ? 1 : 0.3}>
            <g data-p="h3">
              <circle cx="354" cy="62" r="17" fill={p2} />
              <path d="M318 120a36 36 0 0 1 72 0Z" fill={p3} />
            </g>
            <path d="M322 142l58 48M386 142l-58 48" stroke="#5d5b54" strokeWidth="3" strokeLinecap="round" />
            <rect x="304" y="116" width="100" height="28" rx="4" fill={p1} />
            {WHITE.map((_, i) => (
              <g key={i}>
                <rect data-p={`key-${i}`} x={307 + i * 13.5} y="118" width="12" height="24" rx="2" fill={p2} opacity="0" />
                {i > 0 && <path d={`M${306.2 + i * 13.5} 122v20`} stroke={dark} strokeWidth="1.4" opacity="0.55" />}
              </g>
            ))}
            {[1, 2, 4, 5, 6].map((i) => (
              <rect key={i} x={303 + i * 13.5} y="117" width="6.6" height="14" rx="1" fill={dark} />
            ))}
          </g>
        </>
      )}

      {/* The learner, out in front. */}
      {you && (
        <g>
          <g data-p="h4">
            <circle cx="462" cy="48" r="19" fill={p1} />
          </g>
          <path d="M428 190v-72a34 34 0 0 1 68 0v72Z" fill={p3} />
          <g data-p="you-body" style={box}>
            <g transform="rotate(-62 462 140)">
              <rect x="457.5" y="42" width="9" height="76" rx="2" fill={p2} />
              <rect x="453" y="30" width="18" height="18" rx="4" fill={p2} />
              <path d="M462 104c-12 0-17 7-17 14 0 6 2 8 0 12-5 4-9 10-9 19 0 14 12 23 26 23s26-9 26-23c0-9-4-15-9-19-2-4 0-6 0-12 0-7-5-14-17-14Z" fill={p2} />
              <path data-p="you" d="M462 104c-12 0-17 7-17 14 0 6 2 8 0 12-5 4-9 10-9 19 0 14 12 23 26 23s26-9 26-23c0-9-4-15-9-19-2-4 0-6 0-12 0-7-5-14-17-14Z" fill="#fff" opacity="0" />
              <circle cx="462" cy="140" r="8.5" fill={dark} />
              <path d="M462 46v112" stroke={dark} strokeWidth="1.6" opacity="0.65" />
            </g>
          </g>
          <text x="462" y="20" textAnchor="middle" fontSize="19" fill="rgb(var(--os-ink))" className="os-title">
            You
          </text>
        </g>
      )}
    </svg>
  );
});
