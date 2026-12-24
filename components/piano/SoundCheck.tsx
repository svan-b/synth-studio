'use client';

import { useEffect, useRef, useState } from 'react';
import { piano } from '@/lib/piano/audio/engine';
import { noteBus } from '@/lib/piano/input/bus';
import { CHECK_KEYS, agreed, offsetOf, tuningWords } from '@/lib/piano/input/check';
import { SIZES, endsOfSize, sizeWords } from '@/lib/piano/input/ends';
import { listener } from '@/lib/piano/input/listen';
import { usePiano } from '@/lib/piano/learn/store';
import { isNative } from '@/lib/piano/native/bridge';
import { startListening, useListenStatus } from './hooks';
import { Keyboard } from './Keyboard';
import { Button, Segmented } from './ui';

/** A string and its overtones are made out within this many milliseconds of each other. */
const TOGETHER = 260;

/** With nothing right heard for this long, in milliseconds, the learner is told what may be in the way. */
const PATIENCE = 9000;

/** What the app plays in answer. It runs from low to high, so that the app has heard its own speaker once before it plays along. */
const ANSWER = [36, 43, 48, 52, 55, 59, 62, 64, 67, 71, 74, 76, 79, 83, 86, 88];

function answer(): void {
  const t = piano.now() + 0.4;
  ANSWER.forEach((key, i) => piano.play(key, 2.4 - i * 0.08, 0.5, t + i * 0.1));
  listener.suppress(t + 3);
}

/** How loud it is at the microphone, as a bar that moves when a key is struck. */
export function LevelBar({ className }: { className?: string }) {
  const { level } = useListenStatus();
  return (
    <div className={`h-1.5 overflow-hidden rounded-full bg-mc-line ${className ?? ''}`} aria-hidden="true">
      <div className="h-full rounded-full bg-mc-accent transition-[width] duration-100" style={{ width: `${Math.max(0, Math.min(100, (level + 60) * 1.8))}%` }} />
    </div>
  );
}

/** The app can hear a piano but not count its keys. Nearly all that are heard have 88, so the question is a quiet one. */
function Size({ keys }: { keys: number }) {
  const setSettings = usePiano((s) => s.setSettings);
  const [open, setOpen] = useState(keys !== SIZES[0]);
  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="mx-auto mt-6 block min-h-[2.75rem] px-4 text-[1.1rem] text-mc-muted underline underline-offset-4 active:opacity-60">
        Is it a keyboard with fewer than 88 keys?
      </button>
    );
  }
  const { low, high } = endsOfSize(keys);
  return (
    <div className="mt-7">
      <Segmented value={keys} options={SIZES.map((n) => ({ value: n, label: String(n) }))} onChange={(n) => setSettings({ heardKeys: n === SIZES[0] ? undefined : n })} />
      <p className="mx-auto mt-3 max-w-2xl text-[1.1rem] leading-snug text-mc-muted">
        {sizeWords(low, high) ?? 'Choose how many keys it has. If its number is not here, take the next lower one.'}
      </p>
    </div>
  );
}

/**
 * Two keys, and the app knows that it hears this piano and how it is tuned.
 * Asked for once, when the learner sets up a piano without a cable, and again
 * in Settings for another piano or another room.
 */
export default function SoundCheck({ onDone, last }: { onDone: () => void; /** What to say once the piano has been heard. */ last?: string }) {
  const l = useListenStatus();
  const setSettings = usePiano((s) => s.setSettings);
  const keys = usePiano((s) => s.settings.heardKeys) ?? SIZES[0];
  const ends = endsOfSize(keys);
  const [offsets, setOffsets] = useState<number[]>([]);
  const [trouble, setTrouble] = useState<'other' | 'apart' | 'silent' | null>(null);
  const [tuning, setTuning] = useState<number | null>(null);
  const so = useRef<{ far: number[]; done: boolean }>({ far: [], done: false });
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    // The piano is measured from nothing. Leaving before the end keeps what was known.
    const known = listener.known;
    const how = so.current;
    listener.forgetTuning();
    if (isNative() && !listener.active) void startListening();
    return () => {
      if (!how.done && known !== null) listener.setTuning(known);
    };
  }, []);

  useEffect(() => {
    let strike: Array<{ midi: number; cents: number }> = [];
    let timer: ReturnType<typeof setTimeout> | null = null;
    const judge = () => {
      timer = null;
      const heard = strike;
      strike = [];
      const { far } = so.current;
      const off = offsetOf(CHECK_KEYS[far.length], heard);
      if (off === null) {
        // The key before it, struck once more, is no mistake.
        if (far.length === 0 || offsetOf(CHECK_KEYS[far.length - 1], heard) === null) setTrouble('other');
        return;
      }
      const all = [...far, off];
      const cents = all.length === CHECK_KEYS.length ? agreed(all) : null;
      so.current.far = all.length === CHECK_KEYS.length ? [] : all;
      setOffsets(so.current.far);
      setTrouble(all.length === CHECK_KEYS.length && cents === null ? 'apart' : null);
      if (cents === null) return;
      so.current.done = true;
      listener.setTuning(cents);
      setSettings({ pianoTuning: cents });
      setTuning(cents);
      answer();
      done.current();
    };
    const off = noteBus.subscribe((ev) => {
      const cents = listener.cents;
      if (ev.type !== 'on' || ev.source !== 'mic' || cents === null || so.current.done) return;
      strike.push({ midi: ev.midi, cents });
      timer ??= setTimeout(judge, TOGETHER);
    });
    return () => {
      off();
      if (timer) clearTimeout(timer);
    };
  }, [setSettings]);

  const listening = l.state === 'listening';
  useEffect(() => {
    if (!listening || tuning !== null) return;
    const timer = setTimeout(() => setTrouble('silent'), PATIENCE);
    return () => clearTimeout(timer);
  }, [listening, tuning, offsets]);

  const second = offsets.length === 1;
  const refused = l.state === 'denied';
  const where = second
    ? 'Count four white keys to the right of middle C.'
    : keys < SIZES[0]
      ? 'It is the white key just left of the third pair of black ones, counted from the left.'
      : 'It is the white key just left of the two black ones in the middle, near the maker\'s name.';
  const title = tuning !== null ? 'The app hears you' : !listening ? (refused || l.state === 'error' ? 'The microphone is off' : 'Listening to your piano') : second ? 'And the G above it' : 'Play middle C on your piano';
  const text =
    tuning !== null
      ? `${tuningWords(tuning)} ${last ?? ''}`
      : refused
        ? isNative()
          ? 'Allow it in the iPad\'s own Settings, under Keyward, then come back and try again.'
          : 'Allow it for this page in the browser\'s settings, then try again.'
        : l.state === 'error'
          ? 'It could not be started. Another app may be using it.'
          : !listening
            ? 'You may be asked to allow the microphone. The sound is only used to hear your notes. It is not kept, and it never leaves this device.'
            : trouble === 'other'
              ? `That was another key. ${where}`
              : trouble === 'apart'
                ? `Those two did not fit together, so once more from the start. ${where}`
                : trouble === 'silent'
                  ? 'Nothing heard yet. Stand the iPad on the piano or close beside it. If the piano has a volume, turn it up, and take its headphones out.'
                  : where;
  return (
    <div className="text-center">
      <div key={title} className="mc-fade-up">
        <h2 className="font-mc-serif text-[2.6rem] leading-tight">{title}</h2>
      </div>
      <p className="mx-auto mt-3 min-h-[3.4rem] max-w-2xl text-[1.3rem] leading-snug text-mc-muted">{text}</p>
      {listening ? (
        <>
          <div className="mt-8" aria-hidden="true">
            <Keyboard
              low={ends.low}
              high={ends.high}
              height={104}
              labels="none"
              interactive={false}
              marks={tuning !== null ? Object.fromEntries(CHECK_KEYS.map((k) => [k, { kind: 'ok' as const }])) : { [CHECK_KEYS[offsets.length]]: { kind: 'target' } }}
            />
          </div>
          <LevelBar className="mx-auto mt-6 max-w-xs" />
          {tuning === null && <Size keys={keys} />}
        </>
      ) : (
        l.state !== 'starting' && (
          <Button size="lg" className="mt-8" onClick={() => void startListening()}>
            {refused || l.state === 'error' ? 'Try again' : 'Start listening'}
          </Button>
        )
      )}
    </div>
  );
}
