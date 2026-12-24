'use client';

/**
 * A guitar on the glass, and nothing to read first.
 *
 * Run a finger down the strings and a real chord rings. Each strum brings the
 * next of four chords that a great many songs share, so whatever the finger
 * does, it sounds like the start of one. After the fourth the band comes in
 * behind, at the speed the finger has been keeping. It takes under a minute,
 * nobody can do it wrong, and it is the whole promise of the app: you, with a
 * band.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { bandBus, band } from '@/lib/guitar/audio/band';
import { guitar } from '@/lib/guitar/audio/engine';
import { playUnder } from '@/lib/guitar/audio/instrument';
import { simpleStrum } from '@/lib/guitar/content/catalog';
import { parseScore } from '@/lib/guitar/music/score';
import type { StringNo } from '@/lib/guitar/music/theory';
import { clamp } from '@/lib/guitar/util/emitter';
import { Players } from './Players';

interface GlassChord {
  name: string;
  /** From the thickest string to the thinnest. */
  notes: number[];
  paper: string;
  inks: [string, string, string];
}

const CHORDS: GlassChord[] = [
  { name: 'Em', notes: [40, 47, 52, 55, 59, 64], paper: '#13464C', inks: ['#F3E7CE', '#F0AE33', '#EC6B4B'] },
  { name: 'C', notes: [43, 48, 52, 55, 60, 64], paper: '#B94526', inks: ['#F8E9D0', '#F2A889', '#1C3044'] },
  { name: 'G', notes: [43, 47, 50, 55, 59, 67], paper: '#234C99', inks: ['#F5EBD5', '#F4C643', '#EE6E58'] },
  { name: 'D', notes: [42, 45, 50, 57, 62, 66], paper: '#4A2140', inks: ['#F6E3CD', '#F3BC86', '#E6778A'] },
];

/** How thick each string is drawn. */
const GAUGE = [7, 6, 5, 4, 3, 2.4];
/** A strum has to cross this many strings to count as one. */
const STRUM = 3;
/** The chord stays for at least this long, so a hand going down and up again keeps to one chord. */
const HOLD_MS = 620;
/** Rounds of the four chords the band stays for. */
const ROUNDS = 8;

export type GlassStage = 'new' | 'strummed' | 'band' | 'over';

export function GlassGuitar({ onStage, className }: { onStage?: (s: GlassStage, strums: number) => void; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 1180, h: 820 });
  const [at, setAt] = useState(0);
  const [stage, setStage] = useState<GlassStage>('new');
  const atRef = useRef(0);
  const stageRef = useRef<GlassStage>('new');
  const strums = useRef(0);
  /** When each new chord was first strummed, for the speed the band is to come in at. */
  const times = useRef<number[]>([]);
  const lines = useRef<Array<SVGPathElement | null>>([]);
  const swing = useRef(Array.from({ length: 6 }, () => ({ a: 0, t: 0 })));
  const frame = useRef(0);
  const stopBand = useRef<(() => void) | null>(null);
  const onStageRef = useRef(onStage);
  onStageRef.current = onStage;

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const top = size.h * 0.4;
  const gap = Math.min(size.h * 0.066, 62);
  const ys = GAUGE.map((_, i) => top + i * gap);
  const hole = { x: size.w * (size.w > size.h ? 0.7 : 0.62), y: top + gap * 2.5, r: gap * 3.9 };
  const chord = CHORDS[at];

  const show = useCallback((s: GlassStage) => {
    stageRef.current = s;
    setStage(s);
    onStageRef.current?.(s, strums.current);
  }, []);
  const to = useCallback((i: number) => {
    atRef.current = i;
    setAt(i);
  }, []);

  // The band's sounds are made ready while the finger finds its way.
  useEffect(() => {
    void band.warm();
    return () => {
      stopBand.current?.();
      cancelAnimationFrame(frame.current);
    };
  }, []);

  // ---------------------------------------------------------------- strings

  const draw = useCallback(() => {
    const now = performance.now();
    let moving = false;
    swing.current.forEach((s, i) => {
      const el = lines.current[i];
      if (!el) return;
      const age = (now - s.t) / 1000;
      const a = s.a * Math.exp(-age * (2.2 + i * 0.35));
      const y = Number(el.dataset.y);
      const w = Number(el.dataset.w);
      if (a > 0.35) moving = true;
      const off = a > 0.35 ? a * Math.sin(now * (0.085 + i * 0.014)) : 0;
      el.setAttribute('d', `M0 ${y}Q${w / 2} ${(y + off * 2).toFixed(1)} ${w} ${y}`);
    });
    frame.current = moving ? requestAnimationFrame(draw) : 0;
  }, []);
  const ring = useCallback(
    (i: number, velocity: number, sound = true) => {
      if (sound) guitar.pluck(CHORDS[atRef.current].notes[i], undefined, { string: (6 - i) as StringNo, velocity });
      swing.current[i] = { a: 3 + velocity * 11, t: performance.now() };
      if (!frame.current) frame.current = requestAnimationFrame(draw);
    },
    [draw],
  );
  // The lines are drawn again where they are when the screen turns.
  useLayoutEffect(() => {
    if (!frame.current) draw();
  }, [draw, size]);

  // ------------------------------------------------------------------ strums

  /** The band comes in on this strum, at the speed the strums have been coming. */
  const bringBand = useCallback(() => {
    const gaps = times.current.slice(1).map((t, i) => (t - times.current[i]) / 1000);
    const g = gaps.sort((a, b) => a - b)[Math.floor(gaps.length / 2)] ?? 2.4;
    // A strum is a bar, or half of one for a quick hand.
    const beats = g >= 1.8 ? 4 : 2;
    const bpm = Math.round(clamp((60 * beats) / g, 76, 118));
    const round = beats === 4 ? CHORDS.map((c) => c.name).join(' | ') : `${CHORDS[0].name} ${CHORDS[1].name} | ${CHORDS[2].name} ${CHORDS[3].name} | ${CHORDS[0].name} ${CHORDS[1].name} | ${CHORDS[2].name} ${CHORDS[3].name}`;
    const score = parseScore({ time: [4, 4], tempo: bpm, chart: Array.from({ length: ROUNDS }, () => round).join(' | '), strum: simpleStrum([4, 4]) });
    const parts = Array.from({ length: ROUNDS / 2 }, (_, i) => ({ name: i % 2 ? 'Chorus' : 'Verse', from: i * 8 + 1, to: i * 8 + 8 }));
    stopBand.current = playUnder(score, {
      bpm,
      feel: 'rock',
      parts,
      at: guitar.now() + 0.03,
      onChord: (_, i) => to(i % CHORDS.length),
      onDone: () => {
        stopBand.current = null;
        times.current = [];
        show('over');
      },
    });
    show('band');
  }, [show, to]);

  /** A strum has begun: perhaps on the next chord, perhaps with the band. */
  const begin = useCallback(() => {
    if (stageRef.current === 'band') return;
    const now = performance.now();
    const last = times.current[times.current.length - 1];
    if (last !== undefined && now - last < HOLD_MS) return;
    // Left alone for a while, it starts over.
    if (last !== undefined && now - last > 6000) times.current = [];
    const n = times.current.length;
    to(n === 0 ? 0 : n % CHORDS.length);
    times.current.push(now);
    if (n === CHORDS.length) bringBand();
  }, [bringBand, to]);

  const fingers = useRef(new Map<number, { y: number; t: number; dir: number; crossed: number; counted: boolean }>());
  const local = (e: { clientY: number }) => e.clientY - (box.current?.getBoundingClientRect().top ?? 0);

  const onDown = (e: React.PointerEvent) => {
    void guitar.unlock();
    box.current?.setPointerCapture?.(e.pointerId);
    fingers.current.set(e.pointerId, { y: local(e), t: performance.now(), dir: 0, crossed: 0, counted: false });
  };
  const onMove = (e: React.PointerEvent) => {
    const f = fingers.current.get(e.pointerId);
    if (!f) return;
    const y = local(e);
    const now = performance.now();
    const dir = Math.sign(y - f.y);
    if (dir === 0) return;
    if (f.dir !== 0 && dir !== f.dir) {
      f.crossed = 0;
      f.counted = false;
    }
    f.dir = dir;
    const over = ys.map((s, i) => ({ s, i })).filter(({ s }) => (dir > 0 ? s > f.y && s <= y : s < f.y && s >= y));
    if (dir < 0) over.reverse();
    const speed = Math.abs(y - f.y) / Math.max(4, now - f.t);
    for (const { i } of over) {
      // The first string of a strum decides the chord, before it sounds.
      if (f.crossed === 0) begin();
      f.crossed++;
      ring(i, clamp(0.42 + speed * 0.2, 0.42, 0.95));
      if (f.crossed === STRUM && !f.counted) {
        f.counted = true;
        strums.current++;
        bandBus.emit({ voice: 'guitar', when: guitar.now(), velocity: 0.7 });
        if (stageRef.current === 'new' || stageRef.current === 'over') show('strummed');
        else onStageRef.current?.(stageRef.current, strums.current);
      }
    }
    f.y = y;
    f.t = now;
  };
  const onUp = (e: React.PointerEvent) => {
    const f = fingers.current.get(e.pointerId);
    fingers.current.delete(e.pointerId);
    if (!f || f.crossed > 0) return;
    // A tap plucks the string nearest to it.
    const y = local(e);
    const near = ys.reduce((best, s, i) => (Math.abs(s - y) < Math.abs(ys[best] - y) ? i : best), 0);
    if (Math.abs(ys[near] - y) < gap) ring(near, 0.6);
  };
  const strumAll = () => {
    void guitar.unlock();
    begin();
    strums.current++;
    GAUGE.forEach((_, i) => setTimeout(() => ring(i, 0.7), i * 16));
    if (stageRef.current === 'new' || stageRef.current === 'over') show('strummed');
  };

  // Until it is touched, a finger shows the way across, without a sound.
  useEffect(() => {
    if (stage !== 'new') return;
    const timers: Array<ReturnType<typeof setTimeout>> = [];
    const once = () => {
      GAUGE.forEach((_, i) => timers.push(setTimeout(() => ring(i, 0.3, false), 900 + i * 85)));
      timers.push(setTimeout(once, 3600));
    };
    once();
    return () => timers.forEach(clearTimeout);
  }, [ring, stage]);

  return (
    <div
      ref={box}
      role="button"
      tabIndex={0}
      aria-label={`Six strings, tuned to the chord ${chord.name}. Strum them.`}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          strumAll();
        }
      }}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      className={`absolute inset-0 cursor-pointer touch-none overflow-hidden outline-none transition-colors duration-300 ${className ?? ''}`}
      style={{ background: chord.paper }}
    >
      <svg width={size.w} height={size.h} className="absolute inset-0" aria-hidden>
        <g className="transition-colors">
          <circle cx={hole.x} cy={hole.y} r={hole.r} fill={chord.inks[2]} style={{ transition: 'fill 300ms' }} />
          <circle cx={hole.x} cy={hole.y} r={hole.r * 0.88} fill={chord.inks[1]} style={{ transition: 'fill 300ms' }} />
          <circle cx={hole.x} cy={hole.y} r={hole.r * 0.8} fill={chord.inks[0]} style={{ transition: 'fill 300ms' }} />
          <circle cx={hole.x} cy={hole.y} r={hole.r * 0.72} fill="#141513" />
        </g>
        {GAUGE.map((w, i) => (
          <path
            key={i}
            ref={(el) => {
              lines.current[i] = el;
            }}
            data-y={ys[i]}
            data-w={size.w}
            d={`M0 ${ys[i]}Q${size.w / 2} ${ys[i]} ${size.w} ${ys[i]}`}
            fill="none"
            stroke={chord.inks[0]}
            strokeWidth={w}
            style={{ transition: 'stroke 300ms' }}
          />
        ))}
        {stage === 'new' && <circle className="os-glass-finger" cx={hole.x} cy={top - gap} r={gap * 0.62} fill="#fff" fillOpacity="0.9" style={{ ['--os-glass-run' as string]: `${gap * 7}px` }} />}
      </svg>
      {stage !== 'new' && (
        <div className="pointer-events-none absolute flex items-center justify-center" style={{ left: hole.x - hole.r, top: hole.y - hole.r, width: hole.r * 2, height: hole.r * 2 }}>
          <span key={at} className="os-poster os-pop" style={{ color: chord.inks[0], fontSize: hole.r * 0.74, textShadow: '0 0 24px #141513, 0 0 10px #141513' }}>
            {chord.name}
          </span>
        </div>
      )}
      <div className={`pointer-events-none absolute bottom-0 left-5 transition-transform duration-700 ease-out ${stage === 'band' ? 'translate-y-0' : 'translate-y-[110%]'}`}>
        <Players songId="first-light" inks={chord.inks} playing={stage === 'band'} you={false} lights="up" className="h-[clamp(7rem,21vh,11rem)] w-auto" />
      </div>
    </div>
  );
}
