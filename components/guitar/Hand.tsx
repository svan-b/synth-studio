'use client';

/**
 * The hand that holds the chord, drawn on the neck.
 *
 * Shown for one chord it puts its fingers down one at a time, the way a
 * teacher does when asked how a chord goes. Shown for several it goes from
 * each to the next and round again, slowly, and a finger that stays where it
 * is wears a ring. Or it is told where to be, and goes there with the learner.
 * It is printed in the app's own colours, like everybody else on its stage.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useGuitar } from '@/lib/guitar/learn/store';
import { anchorFingers, playedStrings, shapeFor, type Shape } from '@/lib/guitar/music/chords';
import { FRET, KNUCKLES, THICK, between, building, changeWords, fingerPath, fretsFor, handOn, knuckle, landingWords, palmPath, resting, type Moving } from '@/lib/guitar/music/hand';
import { strumStrings } from '@/lib/guitar/music/score';
import { STRINGS, STRING_LETTER, STRING_NAME, type StringNo } from '@/lib/guitar/music/theory';
import { ChordDiagram, ChordWords, useChordSound, type Sweep } from './ChordDiagram';
import { useShapes } from './hooks';
import { Icon } from './ui';

/** Milliseconds: before the first finger goes down, a finger going down, a chord held, and the way from one to the next. */
const WAIT = 350;
const PLACE = 620;
const HOLD = 1700;
const MOVE = 1400;
/** On the learner's own strum the hand goes on ahead at once, so that it is there to be followed. */
const FOLLOW = 650;

const LEFT = -0.95;
const RIGHT = KNUCKLES + 2.85;
const ABOVE = 1.2;
const BELOW = 0.95;

const calm = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

type Part = 'fill' | 'edge' | 'shade' | 'tip' | 'ring';

export function HandPicture({
  shapes,
  at,
  className,
  onAt,
  lit = null,
  sweep = null,
  hold = HOLD,
  onString,
}: {
  /** One shape to hold, or several to go round. */
  shapes: Shape[];
  /** Milliseconds each chord is held on the way round. */
  hold?: number;
  /** Where the hand should be. Without it, the hand goes round by itself. */
  at?: number;
  className?: string;
  /** Told which of the shapes the hand has come to. */
  onAt?: (index: number) => void;
  /** A string sounding on its own. */
  lit?: StringNo | null;
  /** A strum sounding. */
  sweep?: Sweep | null;
  onString?: (s: StringNo) => void;
}) {
  const leftHanded = useGuitar((s) => s.settings.leftHanded);
  // The shapes are often made anew by whoever draws this. Only what is in them counts.
  const sameAs = shapes.map((s) => `${s.chord}/${s.frets.map((f) => f ?? 'x').join('.')}/${s.fingers.map((f) => f ?? 'x').join('.')}`).join(' ');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const held = useMemo(() => shapes, [sameAs]);
  const { base, frets } = useMemo(() => fretsFor(held), [held]);
  const hands = useMemo(() => held.map((s) => handOn(s, base)), [held, base]);
  /** For each shape, the fingers that stay down on the way to the next. */
  const stays = useMemo(() => held.map((s, i) => new Set(held.length > 1 ? anchorFingers(s, held[(i + 1) % held.length]).map((k) => k.finger) : [])), [held]);
  const W = RIGHT - LEFT;
  const H = ABOVE + frets * FRET + BELOW;
  const across = useCallback((x: number) => (leftHanded ? LEFT + RIGHT - x : x), [leftHanded]);
  // A finger that only rests is drawn first, so that it never lies over one that is at work.
  const order = useMemo(() => [0, 1, 2, 3].sort((i, j) => Number(hands.some((h) => h.fingers[i].down)) - Number(hands.some((h) => h.fingers[j].down)) || i - j), [hands]);

  const palm = useRef<SVGPathElement>(null);
  const cuff = useRef<SVGGElement>(null);
  const knuckles = useRef<SVGGElement>(null);
  const parts = useRef<Array<Partial<Record<Part, SVGElement | null>>>>([{}, {}, {}, {}]);
  const put = (i: number, what: Part, e: SVGElement | null) => {
    parts.current[i][what] = e;
  };
  const marks = useRef<Array<SVGGElement | null>>([]);
  const told = useRef(onAt);
  told.current = onAt;

  /** `ring` is how clearly the fingers that stay are ringed, 0 to 1, and `ringed` which they are. */
  const draw = useCallback(
    (hand: { fingers: Moving[]; y: number }, on: number, ringed?: Set<number>, ring = 0) => {
      palm.current?.setAttribute('d', palmPath(hand.y, across));
      cuff.current?.setAttribute('transform', `translate(0 ${hand.y})`);
      knuckles.current?.setAttribute('transform', `translate(0 ${hand.y})`);
      hand.fingers.forEach((f, i) => {
        const p = parts.current[i];
        const d = fingerPath(knuckle(hand, f.n), f, across);
        p.fill?.setAttribute('d', d);
        p.edge?.setAttribute('d', d);
        p.shade?.setAttribute('d', d);
        p.shade?.setAttribute('transform', `translate(${0.12 * f.lift} ${0.2 * f.lift})`);
        p.shade?.setAttribute('opacity', String(0.2 * f.lift));
        p.fill?.setAttribute('opacity', String(0.5 + 0.5 * f.down));
        p.tip?.setAttribute('transform', `translate(${across(f.x + 0.32 * f.flat)} ${f.y})`);
        p.tip?.setAttribute('opacity', String(Math.max(0, f.down * 1.6 - 0.6)));
        p.ring?.setAttribute('opacity', String(ringed?.has(f.n) ? ring : 0));
      });
      marks.current.forEach((g, i) => g?.setAttribute('opacity', i === on ? '1' : '0'));
    },
    [across],
  );

  // By itself: one chord is built up a finger at a time, several are gone round.
  const again = useRef<() => void>(() => undefined);
  const led = at !== undefined;
  useEffect(() => {
    if (led) return;
    let frame = 0;
    let on = 0;
    const n = hands.length;
    const say = (i: number) => {
      if (i === on) return;
      on = i;
      told.current?.(i);
    };
    const go = () => {
      cancelAnimationFrame(frame);
      const from = performance.now();
      const quiet = calm();
      if (n === 1 && quiet) {
        draw(resting(hands[0]), 0);
        return;
      }
      const built = WAIT + hands[0].fingers.filter((f) => f.down === 1).length * PLACE;
      const step = () => {
        const t = performance.now() - from;
        if (t < built && !quiet) {
          say(0);
          draw(building(hands[0], (t - WAIT) / PLACE), 0);
        } else if (n === 1) {
          draw(resting(hands[0]), 0);
          return;
        } else {
          const u = quiet ? t : t - built;
          const i = Math.floor(u / (hold + MOVE)) % n;
          const j = (i + 1) % n;
          const part = u % (hold + MOVE);
          const e = Math.max(0, (part - hold) / MOVE);
          // The ring comes on before the hand sets off, and is gone soon after it lands.
          const ring = Math.max(0, Math.min(1, (part - hold + 900) / 300));
          const late = Math.max(0, 1 - part / 350);
          say(e < 0.5 ? i : j);
          if (quiet) draw(resting(hands[e < 0.5 ? i : j]), e < 0.5 ? i : j, stays[i], ring);
          else if (late > 0 && u > hold) draw(resting(hands[i]), i, stays[(i + n - 1) % n], late);
          else draw(between(hands[i], hands[j], e), e < 0.5 ? i : j, stays[i], ring);
        }
        frame = requestAnimationFrame(step);
      };
      step();
    };
    again.current = go;
    go();
    return () => cancelAnimationFrame(frame);
  }, [draw, hands, hold, led, stays]);

  // Or led: it goes where it is told.
  const was = useRef(0);
  useEffect(() => {
    if (at === undefined) return;
    const i = Math.min(was.current, hands.length - 1);
    const j = Math.min(at, hands.length - 1);
    was.current = j;
    if (i === j || calm()) {
      draw(resting(hands[j]), j, stays[j], 1);
      return;
    }
    let frame = 0;
    const from = performance.now();
    const step = () => {
      const e = Math.min(1, (performance.now() - from) / FOLLOW);
      draw(e < 1 ? between(hands[i], hands[j], e) : resting(hands[j]), e < 0.5 ? i : j, stays[e < 0.5 ? i : j], 1);
      if (e < 1) frame = requestAnimationFrame(step);
    };
    step();
    return () => cancelAnimationFrame(frame);
  }, [at, draw, hands, stays]);

  // What is drawn before anything has moved: the hand as it will be. It is also all there is where nothing runs.
  const first = useMemo(() => resting(hands[Math.min(at ?? 0, hands.length - 1)]), [hands]); // eslint-disable-line react-hooks/exhaustive-deps
  const names = held.map((s) => s.chord);
  const ringing = sweep ? strumStrings(held[Math.min(at ?? 0, held.length - 1)], sweep.dir ?? 'down') : [];
  const stagger = sweep?.ms ?? 45;
  return (
    <svg
      viewBox={`${LEFT} ${-ABOVE} ${W} ${H}`}
      className={`block h-auto max-h-[50dvh] w-full portrait:max-h-[38dvh] ${className ?? ''}`}
      role="img"
      aria-label={names.length === 1 ? `A hand holding ${names[0]}` : `A hand going from ${names.slice(0, -1).join(' to ')} to ${names[names.length - 1]}`}
      style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}
      onPointerDown={onString ? undefined : () => again.current()}
    >
      <rect x={Math.min(across(-0.36), across(5.36))} y={0} width={5.72} height={frets * FRET + 0.05} rx={0.1} fill="rgb(var(--os-wood) / 0.26)" />
      {Array.from({ length: frets + 1 }, (_, i) => (
        <line
          key={i}
          x1={across(-0.36)}
          x2={across(5.36)}
          y1={i * FRET}
          y2={i * FRET}
          stroke="rgb(var(--os-ink))"
          strokeOpacity={i === 0 && base === 1 ? 0.92 : 0.32}
          strokeWidth={i === 0 && base === 1 ? 0.24 : 0.075}
          strokeLinecap="round"
        />
      ))}
      {STRINGS.map((s, i) => (
        <line key={s} x1={across(i)} x2={across(i)} y1={0} y2={frets * FRET} stroke={lit === s ? 'rgb(var(--os-accent))' : 'rgb(var(--os-string))'} strokeWidth={lit === s ? 0.2 : 0.05 + (s - 1) * 0.017} />
      ))}
      {sweep &&
        ringing.map((s, k) => (
          <line
            key={`${sweep.key}-${s}`}
            className="os-hand-ring"
            x1={across(STRINGS.indexOf(s))}
            x2={across(STRINGS.indexOf(s))}
            y1={0}
            y2={frets * FRET}
            stroke="rgb(var(--os-accent))"
            strokeWidth={0.22}
            strokeLinecap="round"
            style={{ animationDelay: `${k * stagger}ms` }}
          />
        ))}
      {base > 1 && (
        <text x={across(-0.62)} y={0.5} fontSize={0.62} fontWeight={700} textAnchor="middle" fill="rgb(var(--os-muted))">
          {base}
        </text>
      )}
      {STRINGS.map((s, i) => (
        <text key={s} x={across(i)} y={frets * FRET + 0.72} fontSize={0.52} fontWeight={600} textAnchor="middle" fill={lit === s ? 'rgb(var(--os-accent))' : 'rgb(var(--os-faint))'}>
          {STRING_LETTER[s]}
        </text>
      ))}
      {/* Which strings ring open and which stay silent, for the chord the hand is on. */}
      {held.map((shape, k) => (
        <g
          key={k}
          ref={(g) => {
            marks.current[k] = g;
          }}
          opacity={k === (at ?? 0) ? 1 : 0}
        >
          {STRINGS.map((s, i) => {
            const f = shape.frets[i];
            if (f === null) return <path key={s} d={`M${across(i) - 0.2} -0.9l0.4 0.4m0 -0.4l-0.4 0.4`} stroke="rgb(var(--os-muted))" strokeWidth={0.09} strokeLinecap="round" fill="none" />;
            if (f === 0 && playedStrings(shape).includes(s)) return <circle key={s} cx={across(i)} cy={-0.7} r={0.21} fill={lit === s ? 'rgb(var(--os-accent))' : 'none'} stroke={lit === s ? 'rgb(var(--os-accent))' : 'rgb(var(--os-ink))'} strokeWidth={0.09} />;
            return null;
          })}
        </g>
      ))}

      <g ref={cuff} transform={`translate(0 ${first.y})`}>
        <rect x={Math.min(across(KNUCKLES + 2.3), across(RIGHT + 0.4))} y={-1.52} width={RIGHT + 0.4 - KNUCKLES - 2.3} height={3.04} fill="rgb(var(--os-hint))" opacity={0.62} />
        <rect x={Math.min(across(KNUCKLES + 1.86), across(KNUCKLES + 2.5))} y={-1.72} width={0.64} height={3.44} rx={0.2} fill="rgb(var(--os-hint))" />
      </g>
      <path ref={palm} d={palmPath(first.y, across)} fill="rgb(var(--os-accent))" />
      {order.map((i) => {
        const f = first.fingers[i];
        const d = fingerPath(knuckle(first, f.n), f, across);
        return (
          <g key={f.n}>
            <path ref={(e) => put(i, 'shade', e)} d={d} fill="black" opacity={0} />
            {/* Under a finger at rest the page shows, so that it is paler and not see through. */}
            <path ref={(e) => put(i, 'edge', e)} d={d} fill="rgb(var(--os-surface))" stroke="rgb(var(--os-surface))" strokeWidth={0.13} strokeLinejoin="round" />
            <path ref={(e) => put(i, 'fill', e)} d={d} fill="rgb(var(--os-accent))" opacity={0.5 + 0.5 * f.down} />
          </g>
        );
      })}
      {/* The knuckles, round, where the fingers run into the hand. */}
      <g ref={knuckles} transform={`translate(0 ${first.y})`}>
        {[1, 2, 3, 4].map((n) => (
          <circle key={n} cx={across(KNUCKLES + 0.06)} cy={knuckle({ y: 0 }, n)[1]} r={THICK} fill="rgb(var(--os-accent))" />
        ))}
      </g>
      {first.fingers.map((f, i) => (
        <g key={f.n} ref={(e) => put(i, 'tip', e)} transform={`translate(${across(f.x + 0.32 * f.flat)} ${f.y})`} opacity={f.down}>
          <circle ref={(e) => put(i, 'ring', e)} r={0.55} fill="none" stroke="rgb(var(--os-hint))" strokeWidth={0.17} opacity={0} />
          <circle r={0.37} fill="rgb(var(--os-ink))" />
          <text y={0.175} fontSize={0.5} fontWeight={800} textAnchor="middle" fill="rgb(var(--os-bg))">
            {f.n}
          </text>
        </g>
      ))}
      {onString &&
        STRINGS.map((s, i) => (
          <rect
            key={s}
            x={across(i) - 0.5}
            y={-ABOVE}
            width={1}
            height={H}
            fill="transparent"
            role="button"
            aria-label={`Hear the ${STRING_NAME[s]} string`}
            style={{ cursor: 'pointer' }}
            onPointerDown={(e) => {
              e.preventDefault();
              onString(s);
            }}
          />
        ))}
    </svg>
  );
}

/** A chord picture that takes the width it is given. */
function Written({ chord, shape, lit, sweep }: { chord?: string; shape?: Shape; lit?: StringNo | null; sweep?: Sweep | null }) {
  return (
    <div className="[&>svg]:block [&>svg]:h-auto [&>svg]:w-full">
      <ChordDiagram chord={chord} shape={shape} width={150} name={false} letters={false} strings={lit ? { [lit]: 'now' } : undefined} sweep={sweep} />
    </div>
  );
}

/** One chord: the hand that holds it, large, and beside it the picture songs write it with, so that the one teaches the reading of the other. */
export function HandChord({
  chord,
  variant,
  name = true,
  reading = false,
  words = false,
  well = true,
  children,
  onNote,
}: {
  chord: string;
  variant?: string;
  name?: boolean;
  /** The two necks the same size, side by side, on the page that teaches how the picture is read. */
  reading?: boolean;
  /** Spell out where each finger goes and which strings to strum. */
  words?: boolean;
  well?: boolean;
  children?: ReactNode;
  onNote?: (text: string) => void;
}) {
  useShapes();
  const shape = shapeFor(chord, variant);
  const sound = useChordSound(shape, { well, onNote });
  const hear = (
    <button
      type="button"
      onClick={sound.walk}
      className={`mt-1 inline-flex min-h-[3rem] items-center gap-2 whitespace-nowrap rounded-full border-2 px-4 text-[1.1rem] font-semibold ${sound.walking ? 'border-os-accent bg-os-accent text-os-bg' : 'border-os-line bg-os-surface text-os-ink'}`}
    >
      {sound.walking ? <Icon.Stop size={18} /> : <Icon.Ear size={18} />}
      {sound.walking ? 'Stop' : 'Hear it'}
    </button>
  );
  if (words)
    return (
      <div className="grid w-full grid-cols-[minmax(0,1fr)_minmax(0,0.72fr)] items-center gap-x-8">
        <HandPicture shapes={[shape]} lit={sound.lit} sweep={sound.sweep} onString={sound.hearString} />
        <div className="flex min-w-0 flex-col items-start gap-3">
          <div className="flex w-full items-end gap-5">
            {name && <div className="os-title text-[4rem] font-semibold leading-none">{chord}</div>}
            <div className="w-[8.5rem] shrink-0">
              <Written shape={shape} lit={sound.lit} sweep={sound.sweep} />
            </div>
          </div>
          <ChordWords shape={shape} className="w-full" lit={sound.lit} onString={sound.hearString} />
          {hear}
          {children}
        </div>
      </div>
    );
  return (
    <div className={`grid w-full items-center gap-x-6 ${reading ? 'grid-cols-[minmax(0,1fr)_minmax(0,0.78fr)]' : 'grid-cols-[minmax(0,1fr)_minmax(0,0.4fr)]'}`}>
      <div className="min-w-0">
        {name && <div className="os-title pl-[9%] text-[3.4rem] font-semibold leading-none">{chord}</div>}
        <HandPicture shapes={[shape]} lit={sound.lit} sweep={sound.sweep} onString={sound.hearString} />
      </div>
      <div className="flex min-w-0 flex-col items-center gap-3">
        <Written shape={shape} lit={sound.lit} sweep={sound.sweep} />
        <span className="text-center text-[1.05rem] leading-tight text-os-muted">How songs write it</span>
        {hear}
        {children}
      </div>
    </div>
  );
}

/** What to say of a change where there is nothing else to say. */
export function changeAdvice(from: string, to: string, variants?: Record<string, string>): string {
  const a = shapeFor(from, variants?.[from]);
  const b = shapeFor(to, variants?.[to]);
  return changeWords(a, b) ?? landingWords(b) ?? landingWords(a) ?? 'Look at the next shape before you move, then move all the fingers at once.';
}


/**
 * Several chords: the hand goes from each to the next. Their pictures stand
 * beside it, the present one bright. Touch one to hold the hand there. With
 * `at` the hand goes with the learner. With `talk` it takes its time, and each
 * change is told before it is made.
 */
export function HandChanges({
  chords,
  at,
  tip = true,
  flash = 0,
  large = false,
  taken = 21,
  talk = false,
  variants,
  className = '',
}: {
  chords: string[];
  at?: number;
  tip?: boolean;
  /** Goes up with each strum that was right, and the chord to play next shows it. */
  flash?: number;
  /** For a page with nothing else on it, read from a chair. */
  large?: boolean;
  /** For a large one, how much of the screen's height other things take, in rem, so that it all stays in view. */
  taken?: number;
  talk?: boolean;
  /** Shapes to use in place of the usual ones. */
  variants?: Record<string, string>;
  className?: string;
}) {
  useShapes();
  const [here, setHere] = useState(0);
  const [stop, setStop] = useState<number | null>(null);
  const shapes = chords.map((c) => shapeFor(c, variants?.[c]));
  const now = at ?? stop ?? Math.min(here, chords.length - 1);
  const words = talk ? changeAdvice(chords[now], chords[(now + 1) % chords.length], variants) : tip && chords.length === 2 ? changeAdvice(chords[0], chords[1], variants) : null;
  const beside = chords.length <= 2 ? 'grid-cols-1' : 'grid-cols-2';
  return (
    <div className={`w-full ${className}`} style={large ? { maxWidth: `min(48rem, calc((100dvh - ${taken}rem) * 1.5))` } : undefined}>
      <div className={`grid w-full items-center ${large ? 'gap-x-8' : 'gap-x-5'} ${chords.length <= 2 ? 'grid-cols-[minmax(0,1fr)_minmax(0,0.4fr)]' : 'grid-cols-[minmax(0,1fr)_minmax(0,0.74fr)]'}`}>
        <HandPicture shapes={shapes} at={at ?? stop ?? undefined} onAt={setHere} hold={talk ? 4200 : undefined} />
        <div className={`grid ${beside} min-w-0 gap-2`}>
          {chords.map((c, i) => (
            <button
              key={i === now && flash > 0 ? `${c}-${i}-${flash}` : `${c}-${i}`}
              type="button"
              disabled={at !== undefined}
              onClick={() => setStop(stop === i ? null : i)}
              aria-label={stop === i ? `Go on from ${c}` : `Hold the hand on ${c}`}
              aria-pressed={stop === i}
              className={`min-w-0 rounded-2xl px-2 pb-1 pt-1.5 transition-opacity duration-200 ${i === now ? `bg-os-accent/10 ring-[3px] ring-os-accent ${flash > 0 ? 'os-flash-ok' : ''}` : 'opacity-50'}`}
            >
              <div className={`os-title font-semibold leading-none ${large ? 'text-[3rem]' : 'text-[1.9rem]'}`}>{c}</div>
              <Written shape={shapes[i]} />
            </button>
          ))}
        </div>
      </div>
      {words && <p className={`mx-auto text-center leading-snug text-os-ink ${large ? 'mt-1 max-w-3xl text-[1.5rem]' : 'mt-3 text-[1.2rem]'} ${talk ? 'min-h-[2.75em]' : ''}`}>{words}</p>}
    </div>
  );
}
