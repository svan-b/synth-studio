'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { instrument } from '@/lib/piano/audio/instrument';
import { noteBus } from '@/lib/piano/input/bus';
import { noEnd, sizeWords, transposed } from '@/lib/piano/input/ends';
import { FULL_PIANO } from '@/lib/piano/input/hub';
import { usePiano } from '@/lib/piano/learn/store';
import { quietRemote } from './hooks';
import { Keyboard } from './Keyboard';

/** The highest key of any keyboard is at least this high, and the lowest at least this far below it. The smallest, with 24 keys, runs from a C to a B. */
const HIGH_AT_LEAST = 71;
const APART = 23;

/** How long the last words stay before the page may go on by itself, and how long where they are about a small keyboard, in milliseconds. */
const WORDS_MS = 1900;
const SIZE_WORDS_MS = 6500;

/** The lowest key a piano with this highest one most likely has, for the picture of it. */
function lowestOf(high: number): number {
  return high >= 106 ? FULL_PIANO.low : high >= 98 ? 28 : high >= 84 ? 36 : 48;
}

/**
 * The keys at the two ends of the piano turn the pages of this app. They are
 * found by having them pressed, which finds them on a piano of any size and
 * shows the learner what they do in the same moment. A piano that is
 * transposed gives itself away here too, before it makes every note wrong.
 */
export default function EndKeys({
  onDone,
  last,
  children,
}: {
  /** Both are found. `ms` is how long what is said now takes to read. */
  onDone: (ms: number) => void;
  /** What to say once both are found. */
  last: string;
  children?: ReactNode;
}) {
  const setSettings = usePiano((s) => s.setSettings);
  const [high, setHigh] = useState<number | null>(null);
  const [low, setLow] = useState<number | null>(null);
  const [missed, setMissed] = useState<'inside' | 'transposed' | null>(null);
  const found = useRef<{ high: number | null; low: number | null }>({ high: null, low: null });
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(
    () =>
      noteBus.subscribe((ev) => {
        if (ev.type !== 'on' || ev.source !== 'midi') return;
        const f = found.current;
        if (f.low !== null) return;
        // These presses are answers, and are not to turn a page as well.
        quietRemote(700);
        if (f.high === null || ev.midi > f.high) {
          if (ev.midi < HIGH_AT_LEAST) return setMissed('inside');
          if (noEnd(ev.midi)) return setMissed('transposed');
          f.high = ev.midi;
          setHigh(ev.midi);
          setMissed(null);
          return;
        }
        if (ev.midi === f.high) return;
        if (ev.midi > f.high - APART) return setMissed('inside');
        if (transposed(ev.midi, f.high)) {
          // Both will send other notes once it is put right, so both are asked for again.
          f.high = null;
          setHigh(null);
          return setMissed('transposed');
        }
        f.low = ev.midi;
        setLow(ev.midi);
        setMissed(null);
        setSettings({ highKey: f.high, lowKey: ev.midi, remoteKeys: true });
        instrument.chime();
        done.current(sizeWords(ev.midi, f.high) ? SIZE_WORDS_MS : WORDS_MS);
      }),
    [setSettings],
  );

  const asking = high === null ? 'high' : low === null ? 'low' : null;
  const right = high ?? FULL_PIANO.high;
  const left = low ?? lowestOf(right);
  return (
    <div className="text-center">
      <div key={asking ?? 'done'} className="mc-fade-up">
        <h2 className="font-mc-serif text-[2.6rem] leading-tight">
          {asking === 'high' ? 'Press the highest key on your piano' : asking === 'low' ? 'And now the lowest' : 'That is all'}
        </h2>
        <p className="mx-auto mt-3 max-w-2xl text-[1.3rem] leading-snug text-mc-muted">
          {missed === 'transposed'
            ? 'If that was the last key, your piano is transposed, and its keys send other notes than they show. Switch Transpose off at the piano, then press the highest key again.'
            : missed
              ? asking === 'high'
                ? 'That was one further in. The highest is the last key on the right.'
                : 'That was one further in. The lowest is the last key on the left.'
              : asking === 'high'
                ? 'From now on it means go on, so your hands can stay on the piano.'
                : asking === 'low'
                  ? 'It means again, or back.'
                  : (sizeWords(left, right) ?? last)}
        </p>
      </div>
      <div className="mt-9" aria-hidden="true">
        <Keyboard
          low={left}
          high={right}
          height={104}
          labels="none"
          interactive={false}
          marks={asking ? { [asking === 'high' ? right : left]: { kind: 'target' } } : undefined}
        />
      </div>
      {children}
    </div>
  );
}
