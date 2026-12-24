'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { instrument } from '@/lib/guitar/audio/instrument';
import { fretSpan, playedStrings, shapeFor, shapeNoteOn, type Shape } from '@/lib/guitar/music/chords';
import { strumStrings, type Direction } from '@/lib/guitar/music/score';
import { STRINGS, STRING_LETTER, STRING_NAME, type StringNo } from '@/lib/guitar/music/theory';
import { useGuitar } from '@/lib/guitar/learn/store';
import { useShapes } from './hooks';
import { Icon } from './ui';

export type StringMark = 'ok' | 'bad' | 'now' | 'muted';

/** A strum to show on the picture: the strings light one after another, the way the pick meets them. */
export interface Sweep {
  /** Changes for each new strum, so the same one can be shown twice running. */
  key: number;
  dir?: Direction;
  /** Milliseconds from one string to the next. A real strum is quicker than the eye, so the picture takes its time. */
  ms?: number;
}

/** The first fret a picture of this shape shows. */
function firstFret(shape: Shape): number {
  const span = fretSpan(shape);
  return span.high <= 4 ? 1 : span.low;
}

/** Where on the neck a shape is held, in a word or two, for one that is not by the nut. */
export function whereWords(shape: Shape): string | null {
  const at = firstFret(shape);
  return at > 1 ? `at fret ${at}` : null;
}

/**
 * A chord picture, the way chord books draw them: the neck standing up, the
 * thick string on the left, frets across, a dot for each finger with its
 * number. Drawn the other way round for a left handed player.
 *
 * It can also show the strum: an arrow under the strings it crosses, from the
 * string it starts on, and the strings lighting in turn as one sounds. And it
 * can be touched, a string at a time.
 */
export function ChordDiagram({
  chord,
  variant,
  shape: given,
  width = 180,
  name = true,
  strings,
  letters = true,
  dim = false,
  strum = false,
  sweep = null,
  fretNumbers = false,
  onString,
}: {
  chord?: string;
  variant?: string;
  shape?: Shape;
  width?: number;
  /** Show the chord's name above it. */
  name?: boolean;
  /** Marks on strings, as for a string by string check. */
  strings?: Partial<Record<StringNo, StringMark>>;
  /** String letters under the picture. */
  letters?: boolean;
  dim?: boolean;
  /** Draw the path of the strum under the picture: where it starts, and which strings it crosses. */
  strum?: boolean | Direction;
  /** A strum sounding now. */
  sweep?: Sweep | null;
  /** Number the frets down the side. */
  fretNumbers?: boolean;
  /** Called when a string is touched. With it, each string is a button. */
  onString?: (s: StringNo) => void;
}) {
  const leftHanded = useGuitar((s) => s.settings.leftHanded);
  useShapes();
  const shape = given ?? shapeFor(chord as string, variant);
  const span = fretSpan(shape);
  const base = firstFret(shape);
  const frets = Math.max(4, span.high - base + 1);
  const W = width;
  const mx = W * 0.16;
  const top = W * (name ? 0.34 : 0.16);
  const sx = (W - 2 * mx) / 5;
  const fy = sx * 1.25;
  const gridH = fy * frets;
  const H = top + gridH + (letters ? W * 0.16 : W * 0.06) + (strum ? W * 0.13 : 0);
  const order: StringNo[] = leftHanded ? STRINGS.slice().reverse() : STRINGS;
  const x = (s: StringNo) => mx + order.indexOf(s) * sx;
  const yFret = (f: number) => top + (f - base + 0.5) * fy;
  const played = new Set(playedStrings(shape));
  const r = sx * 0.38;
  const colour = (m: StringMark | undefined) =>
    m === 'ok' ? 'rgb(var(--os-ok))' : m === 'bad' ? 'rgb(var(--os-bad))' : m === 'now' ? 'rgb(var(--os-accent))' : 'rgb(var(--os-string))';

  // The strum's path: a down strum starts on the lowest string played, an up strum on the thinnest.
  const strumDir: Direction = strum === 'up' ? 'up' : 'down';
  const path = strumStrings(shape, strumDir);
  const pathY = top + gridH + (letters ? W * 0.2 : W * 0.1);
  const pathFrom = x(path[0]);
  const pathTo = x(path[path.length - 1]);
  const pathDir = pathTo >= pathFrom ? 1 : -1;
  const head = W * 0.045;
  const ringing = sweep ? strumStrings(shape, sweep.dir ?? 'down') : [];
  const stagger = sweep?.ms ?? 45;
  const pickFrom = ringing.length > 0 ? x(ringing[0]) : 0;
  const pickTo = ringing.length > 0 ? x(ringing[ringing.length - 1]) : 0;

  return (
    <svg
      width={W}
      height={H}
      viewBox={`0 0 ${W} ${H}`}
      className={dim ? 'opacity-40' : undefined}
      role={onString ? 'group' : 'img'}
      aria-label={`${shape.chord} chord`}
      style={onString ? { touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' } : undefined}
    >
      {name && (
        <text x={W / 2} y={W * 0.16} textAnchor="middle" fontSize={W * 0.2} fill="rgb(var(--os-ink))" className="os-title">
          {shape.chord}
        </text>
      )}
      {/* Frets. The nut is the thick line at the top when the shape starts at the first fret. */}
      {Array.from({ length: frets + 1 }, (_, i) => (
        <line
          key={`f${i}`}
          x1={mx}
          x2={W - mx}
          y1={top + i * fy}
          y2={top + i * fy}
          stroke="rgb(var(--os-ink))"
          strokeOpacity={i === 0 && base === 1 ? 0.9 : 0.35}
          strokeWidth={i === 0 && base === 1 ? W * 0.03 : 1.5}
          strokeLinecap="round"
        />
      ))}
      {base > 1 && !fretNumbers && (
        <text x={mx - sx * 0.8} y={yFret(base) + W * 0.042} textAnchor="middle" fontSize={W * (base > 9 ? 0.095 : 0.12)} fill="rgb(var(--os-muted))" fontWeight={700}>
          {base}
        </text>
      )}
      {/* Which fret is which, down the side away from the bass strings' open marks. */}
      {fretNumbers &&
        Array.from({ length: frets }, (_, i) => (
          <text key={`n${i}`} x={mx - sx * 0.78} y={yFret(base + i) + W * 0.026} textAnchor="middle" fontSize={W * 0.07} fill="rgb(var(--os-faint))" fontWeight={600}>
            {base + i}
          </text>
        ))}
      {/* Strings, thicker toward the bass. */}
      {STRINGS.map((s) => (
        <line
          key={`s${s}`}
          x1={x(s)}
          x2={x(s)}
          y1={top}
          y2={top + gridH}
          stroke={colour(strings?.[s])}
          strokeOpacity={played.has(s) ? 1 : 0.45}
          strokeWidth={strings?.[s] && strings[s] !== 'muted' ? 4 : 1 + (s - 1) * 0.35}
        />
      ))}
      {/* A strum sounding: each string it meets lights in its turn. */}
      {sweep &&
        ringing.map((s, i) => (
          <line
            key={`r${sweep.key}-${s}`}
            className="os-string-ring"
            x1={x(s)}
            x2={x(s)}
            y1={top}
            y2={top + gridH}
            stroke="rgb(var(--os-accent))"
            strokeLinecap="round"
            style={{ animationDelay: `${i * stagger}ms`, animationDuration: `${Math.max(700, stagger * 2.4)}ms` }}
          />
        ))}
      {/* And the pick crosses under them, along the path of the strum. */}
      {sweep && strum && ringing.length > 1 && stagger < 150 && (
        <circle
          key={`p${sweep.key}`}
          className="os-pick"
          cx={pickFrom}
          cy={pathY}
          r={W * 0.034}
          fill="rgb(var(--os-accent))"
          style={{ ['--os-run' as string]: `${pickTo - pickFrom}px`, animationDuration: `${(ringing.length - 1) * stagger + 160}ms` }}
        />
      )}
      {/* Open and silent strings above the nut. */}
      {STRINGS.map((s) => {
        const f = shape.frets[STRINGS.indexOf(s)];
        const cy = top - sx * 0.55;
        const mark = strings?.[s];
        if (f === null) {
          const d = sx * 0.2;
          return (
            <g key={`m${s}`} stroke="rgb(var(--os-muted))" strokeWidth={2} strokeLinecap="round">
              <line x1={x(s) - d} x2={x(s) + d} y1={cy - d} y2={cy + d} />
              <line x1={x(s) - d} x2={x(s) + d} y1={cy + d} y2={cy - d} />
            </g>
          );
        }
        if (f === 0) {
          return (
            <circle
              key={`o${s}`}
              cx={x(s)}
              cy={cy}
              r={sx * 0.2}
              fill={mark && mark !== 'muted' ? colour(mark) : 'none'}
              stroke={mark && mark !== 'muted' ? colour(mark) : 'rgb(var(--os-ink))'}
              strokeWidth={2}
            />
          );
        }
        return null;
      })}
      {/* A barre: one finger flat across several strings. */}
      {shape.barre && (
        <rect
          x={Math.min(x(shape.barre.from), x(shape.barre.to)) - r}
          y={yFret(shape.barre.fret) - r}
          width={Math.abs(x(shape.barre.to) - x(shape.barre.from)) + 2 * r}
          height={2 * r}
          rx={r}
          fill="rgb(var(--os-ink))"
        />
      )}
      {/* Fingers. */}
      {STRINGS.map((s) => {
        const i = STRINGS.indexOf(s);
        const f = shape.frets[i];
        const finger = shape.fingers[i];
        if (f === null || f === 0) return null;
        const onBarre = shape.barre && f === shape.barre.fret && finger === shape.barre.finger;
        const mark = strings?.[s];
        const fill = mark === 'ok' ? 'rgb(var(--os-ok))' : mark === 'bad' ? 'rgb(var(--os-bad))' : mark === 'now' ? 'rgb(var(--os-accent))' : 'rgb(var(--os-ink))';
        if (onBarre && !mark) return null;
        return (
          <g key={`d${s}`}>
            <circle cx={x(s)} cy={yFret(f)} r={r} fill={fill} />
            {finger !== null && finger > 0 && (
              <text x={x(s)} y={yFret(f) + r * 0.42} textAnchor="middle" fontSize={r * 1.15} fontWeight={700} fill="rgb(var(--os-bg))">
                {finger}
              </text>
            )}
          </g>
        );
      })}
      {letters &&
        STRINGS.map((s) => (
          <text key={`l${s}`} x={x(s)} y={top + gridH + W * 0.11} textAnchor="middle" fontSize={W * 0.075} fill={strings?.[s] ? colour(strings[s]) : 'rgb(var(--os-faint))'} fontWeight={600}>
            {STRING_LETTER[s]}
          </text>
        ))}
      {/* The strum: from the string it starts on, across to where it ends. */}
      {strum && path.length > 1 && (
        <g stroke="rgb(var(--os-accent))" strokeWidth={W * 0.022} strokeLinecap="round" strokeLinejoin="round" fill="none">
          <line x1={pathFrom} x2={pathTo} y1={pathY} y2={pathY} />
          <path d={`M ${pathTo - pathDir * head} ${pathY - head} L ${pathTo} ${pathY} L ${pathTo - pathDir * head} ${pathY + head}`} />
          <circle cx={pathFrom} cy={pathY} r={W * 0.02} fill="rgb(var(--os-accent))" />
        </g>
      )}
      {/* Each string is a button, tall enough for a fingertip. */}
      {onString &&
        STRINGS.map((s) => (
          <rect
            key={`t${s}`}
            x={x(s) - sx / 2}
            y={top - sx}
            width={sx}
            height={gridH + sx + (letters ? W * 0.16 : W * 0.04)}
            fill="transparent"
            role="button"
            tabIndex={0}
            aria-label={played.has(s) ? `Hear the ${STRING_NAME[s]} string` : `The ${STRING_NAME[s]} string, not played`}
            style={{ cursor: 'pointer', outline: 'none' }}
            onPointerDown={(e) => {
              e.preventDefault();
              onString(s);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onString(s);
              }
            }}
          />
        ))}
    </svg>
  );
}

const COUNT = ['', 'one', 'two', 'three', 'four', 'five', 'six'];

/** Where each finger goes, in the order of the fingers. */
export function fingerPlaces(shape: Shape): Array<{ finger: number; string: StringNo | null; text: string }> {
  const out: Array<{ finger: number; string: StringNo | null; text: string }> = [];
  if (shape.barre) {
    const b = shape.barre;
    out.push({ finger: b.finger, string: null, text: `flat across fret ${b.fret}` });
  }
  STRINGS.forEach((s, i) => {
    const f = shape.frets[i];
    const finger = shape.fingers[i];
    if (f === null || f === 0 || finger === null || finger === 0) return;
    if (shape.barre && f === shape.barre.fret && finger === shape.barre.finger) return;
    out.push({ finger, string: s, text: `${STRING_NAME[s]} string, fret ${f}` });
  });
  return out.sort((a, b) => a.finger - b.finger);
}

/** Which strings the strum takes in, and which it leaves out. */
export function strumWords(shape: Shape): string {
  const played = playedStrings(shape);
  if (played.length === 6) return 'Strum all six strings.';
  const left = STRINGS.filter((s) => !played.includes(s)).map((s) => STRING_NAME[s]);
  return `Strum ${COUNT[played.length]} strings, from the ${STRING_NAME[played[0]]} string. Leave out the ${left.join(' and ')}.`;
}

/**
 * The chord picture put into words: each finger's place, then the strings to strum. A line can
 * be touched to hear its string, and the line for a string that was just touched is marked.
 */
export function ChordWords({
  chord,
  shape: given,
  className = '',
  lit = null,
  onString,
}: {
  chord?: string;
  shape?: Shape;
  className?: string;
  lit?: StringNo | null;
  onString?: (s: StringNo) => void;
}) {
  useShapes();
  const shape = given ?? shapeFor(chord as string);
  return (
    <div className={`text-left text-[1.1rem] leading-snug text-os-ink ${className}`}>
      {fingerPlaces(shape).map((p) => {
        const on = p.string !== null && p.string === lit;
        const body = (
          <>
            <span
              className={`mr-2 inline-flex h-[1.45rem] w-[1.45rem] shrink-0 items-center justify-center rounded-full text-[0.85rem] font-bold text-os-bg ${on ? 'bg-os-accent' : 'bg-os-ink'}`}
              aria-hidden
            >
              {p.finger}
            </span>
            <span className="sr-only">Finger {p.finger}, </span>
            <span className={on ? 'font-semibold text-os-accent' : undefined}>{p.text}</span>
          </>
        );
        return onString && p.string !== null ? (
          <button key={p.text} type="button" className="flex w-full items-center py-[0.15rem] text-left" onClick={() => onString(p.string as StringNo)}>
            {body}
          </button>
        ) : (
          <div key={p.text} className="flex items-center py-[0.15rem]">
            {body}
          </div>
        );
      })}
      <div className="mt-1 font-semibold text-os-accent">{strumWords(shape)}</div>
    </div>
  );
}

/**
 * What makes a chord picture sound: a string on its own when it is touched, or the chord taken
 * apart, a string at a time, and then strummed, with whatever is drawn keeping step.
 */
export function useChordSound(shape: Shape, { capo = 0, canHear = true, well = true, onNote }: { capo?: number; canHear?: boolean; well?: boolean; onNote?: (text: string) => void } = {}) {
  const [lit, setLit] = useState<StringNo | null>(null);
  const [own, setOwn] = useState<Sweep | null>(null);
  const [walking, setWalking] = useState(false);
  const keys = useRef(1000);
  const timers = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const stopSound = useRef<(() => void) | null>(null);

  const quiet = useCallback(() => {
    timers.current.forEach((t) => clearTimeout(t));
    timers.current = [];
    stopSound.current?.();
    stopSound.current = null;
    setWalking(false);
    setOwn(null);
  }, []);
  useEffect(() => quiet, [quiet]);
  // A new chord, or the music taking over, ends whatever was being shown.
  useEffect(() => {
    quiet();
    setLit(null);
  }, [quiet, shape, canHear]);

  const hearString = useCallback(
    (s: StringNo) => {
      if (!canHear) return;
      quiet();
      const open = shapeNoteOn(shape, s);
      const midi = open === null ? null : open + capo;
      if (midi === null) {
        setLit(null);
        onNote?.(`The ${STRING_NAME[s]} string is left out of ${shape.chord}. Start the strum on the ${STRING_NAME[playedStrings(shape)[0]]} string.`);
        return;
      }
      setLit(s);
      stopSound.current = instrument.string(midi, s, well);
      timers.current.push(setTimeout(() => setLit((now) => (now === s ? null : now)), 2200));
    },
    [canHear, capo, onNote, quiet, shape, well],
  );

  const walk = useCallback(() => {
    if (!canHear) return;
    if (walking) {
      quiet();
      return;
    }
    quiet();
    const notes = playedStrings(shape).map((s) => ({ string: s, midi: (shapeNoteOn(shape, s) as number) + capo }));
    setWalking(true);
    stopSound.current = instrument.walk(notes, well, (gap, strumAt) => {
      // The picture keeps step with the sound: each string as it is picked, then the strum.
      notes.forEach((n, i) => timers.current.push(setTimeout(() => setLit(n.string), 50 + i * gap * 1000)));
      timers.current.push(
        setTimeout(
          () => {
            setLit(null);
            setOwn({ key: ++keys.current, dir: 'down', ms: 30 });
          },
          50 + strumAt * 1000,
        ),
      );
      timers.current.push(setTimeout(() => setWalking(false), 50 + strumAt * 1000 + 1500));
    });
  }, [canHear, capo, quiet, shape, walking, well]);

  return { lit, sweep: own, walking, hearString, walk };
}

/**
 * A chord to look at, read and touch. Touch a string to hear the note it should give. Touch the
 * ear to hear the chord taken apart, a string at a time, and then strummed, with the picture
 * keeping step. From outside it can be told that a strum is sounding, and shows that too.
 */
export function LiveChord({
  chord,
  variant,
  shape: given,
  capo = 0,
  width = 270,
  name = false,
  words = true,
  pulse = null,
  pluck,
  canHear = true,
  well = true,
  onNote,
  heading,
  aside,
  stack = false,
  under,
}: {
  chord?: string;
  variant?: string;
  shape?: Shape;
  /** The fret a capo sits at, so that what is heard is what the guitar gives. */
  capo?: number;
  width?: number;
  name?: boolean;
  /** Spell the picture out underneath. */
  words?: boolean;
  /** A strum sounding now, from the music. */
  pulse?: Sweep | null;
  /** Strings plucked one at a time in the music now, such as a bass note between two strums. */
  pluck?: StringNo[];
  /** Touching makes sound. Off while the learner plays in time, or the app is playing. */
  canHear?: boolean;
  /** Set the microphone aside for the sound, so it is heard at its best. Not while the app waits on the learner's playing. */
  well?: boolean;
  /** Something to tell the learner, such as that a string touched is not part of the chord. */
  onNote?: (text: string) => void;
  /** Shown at the top of what stands beside the picture: the chord's name, as a rule. */
  heading?: ReactNode;
  /** Shown beside the picture in place of the words. */
  aside?: ReactNode;
  /** Put the words under the picture, not beside it. */
  stack?: boolean;
  /** Something more to touch, under the button that sounds the strings, while touching makes sound. */
  under?: ReactNode;
}) {
  useShapes();
  const shape = given ?? shapeFor(chord as string, variant);
  const { lit, sweep: own, walking, hearString, walk } = useChordSound(shape, { capo, canHear, well, onNote });
  const sounding = lit !== null ? [lit] : pluck;
  const marks = sounding ? (Object.fromEntries(sounding.map((s) => [s, 'now'])) as Partial<Record<StringNo, StringMark>>) : undefined;
  return (
    <div className={stack ? 'flex flex-col items-center gap-1' : 'flex flex-row items-start gap-4'}>
      <ChordDiagram shape={shape} width={width} name={name} strum fretNumbers strings={marks} sweep={own ?? pulse} onString={canHear ? hearString : undefined} />
      <div className={`flex min-w-0 flex-col gap-2 ${stack ? 'w-full max-w-[19rem] items-center' : 'w-[14.5rem] items-start pt-1'}`}>
        {heading}
        {aside ?? (words && <ChordWords shape={shape} className="w-full" lit={lit} onString={canHear ? hearString : undefined} />)}
        <button
          type="button"
          onClick={walk}
          disabled={!canHear}
          className={`inline-flex min-h-[2.75rem] items-center gap-2 rounded-full border-2 px-4 text-left text-[1.05rem] font-semibold leading-tight transition-opacity duration-200 ${
            walking ? 'border-os-accent bg-os-accent text-os-bg' : 'border-os-line bg-os-surface text-os-ink'
          } ${canHear ? '' : 'pointer-events-none opacity-0'}`}
          aria-hidden={!canHear}
          tabIndex={canHear ? 0 : -1}
        >
          {walking ? <Icon.Stop size={18} /> : <Icon.Ear size={18} />}
          {walking ? 'Stop' : 'Hear each string'}
        </button>
        {canHear && under}
        <div className={`text-[0.95rem] leading-snug text-os-muted ${canHear && !walking ? '' : 'invisible'}`} aria-hidden={!canHear || walking}>
          Or touch a string on the picture.
        </div>
      </div>
    </div>
  );
}
