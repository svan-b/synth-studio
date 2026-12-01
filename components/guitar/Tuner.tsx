'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { instrument } from '@/lib/guitar/audio/instrument';
import { guitar } from '@/lib/guitar/audio/engine';
import { listener, type PitchEvent } from '@/lib/guitar/input/listen';
import { useGuitar } from '@/lib/guitar/learn/store';
import { OPEN_MIDI, STRINGS, STRING_LETTER, STRING_NAME, type StringNo } from '@/lib/guitar/music/theory';
import { IN_TUNE, TuningSession, type TunerReading } from '@/lib/guitar/tuning/follow';
import { useListening } from './hooks';
import { Button, Icon } from './ui';

/** How long with no note before the tuner says what may be wrong, in milliseconds. */
const HELP_AFTER = 7000;

/**
 * The sound reaching the microphone, as a row of bars. It answers the first question when a
 * string will not register: can the iPad hear the guitar at all?
 */
function Hearing({ level, floor }: { level: number; floor: number }) {
  const bars = 9;
  // From the room's own level up to a string plucked close by.
  const lit = Math.max(0, Math.min(bars, Math.round(((level - floor - 3) / 36) * bars)));
  return (
    <div className="flex items-center gap-3 text-os-muted" role="img" aria-label={lit > 0 ? 'The iPad hears sound' : 'The iPad hears nothing'}>
      <Icon.Mic size={22} />
      <div className="flex items-end gap-1" aria-hidden>
        {Array.from({ length: bars }, (_, i) => (
          <span key={i} className={`w-2 rounded-full transition-colors duration-100 ${i < lit ? 'bg-os-accent' : 'bg-os-line'}`} style={{ height: 10 + i * 2.5 }} />
        ))}
      </div>
      <span className="text-[1.05rem] font-medium" aria-hidden>
        {lit > 0 ? 'Hearing sound' : 'Listening'}
      </span>
    </div>
  );
}

function Gauge({ off, active }: { off: number | null; active: boolean }) {
  const clamped = off === null ? 0 : Math.max(-50, Math.min(50, off));
  const angle = (clamped / 50) * 60;
  const inTune = off !== null && Math.abs(off) <= IN_TUNE;
  const W = 360;
  const cx = W / 2;
  const cy = 190;
  const r = 150;
  const tick = (a: number, len: number, w: number, key: string) => {
    const rad = ((a - 90) * Math.PI) / 180;
    return (
      <line
        key={key}
        x1={cx + Math.cos(rad) * (r - len)}
        y1={cy + Math.sin(rad) * (r - len)}
        x2={cx + Math.cos(rad) * r}
        y2={cy + Math.sin(rad) * r}
        stroke="rgb(var(--os-ink))"
        strokeOpacity={a === 0 ? 0.9 : 0.35}
        strokeWidth={w}
        strokeLinecap="round"
      />
    );
  };
  const rad = ((angle - 90) * Math.PI) / 180;
  return (
    <svg width="100%" viewBox={`0 0 ${W} 210`} style={{ maxWidth: 460 }} role="img" aria-label={off === null ? 'Waiting for a note' : `${Math.round(off)} cents`}>
      <path
        d={`M ${cx - r * Math.sin(Math.PI / 3)} ${cy - r * Math.cos(Math.PI / 3)} A ${r} ${r} 0 0 1 ${cx + r * Math.sin(Math.PI / 3)} ${cy - r * Math.cos(Math.PI / 3)}`}
        fill="none"
        stroke="rgb(var(--os-line))"
        strokeWidth={14}
        strokeLinecap="round"
      />
      <path
        d={`M ${cx - r * Math.sin((6 * Math.PI) / 180)} ${cy - r * Math.cos((6 * Math.PI) / 180)} A ${r} ${r} 0 0 1 ${cx + r * Math.sin((6 * Math.PI) / 180)} ${cy - r * Math.cos((6 * Math.PI) / 180)}`}
        fill="none"
        stroke="rgb(var(--os-ok))"
        strokeWidth={14}
        strokeLinecap="round"
      />
      {[-60, -48, -36, -24, -12, 0, 12, 24, 36, 48, 60].map((a) => tick(a, a === 0 ? 30 : 16, a === 0 ? 3 : 2, `t${a}`))}
      <line
        x1={cx}
        y1={cy}
        x2={cx + Math.cos(rad) * (r - 8)}
        y2={cy + Math.sin(rad) * (r - 8)}
        stroke={!active || off === null ? 'rgb(var(--os-faint))' : inTune ? 'rgb(var(--os-ok))' : 'rgb(var(--os-hint))'}
        strokeWidth={5}
        strokeLinecap="round"
        style={{ transition: 'all 120ms ease-out' }}
      />
      <circle cx={cx} cy={cy} r={10} fill="rgb(var(--os-ink))" />
      <text x={cx - r + 6} y={cy + 6} fontSize={15} fill="rgb(var(--os-muted))" fontWeight={600}>
        low
      </text>
      <text x={cx + r - 6} y={cy + 6} fontSize={15} fill="rgb(var(--os-muted))" fontWeight={600} textAnchor="end">
        high
      </text>
    </svg>
  );
}

/**
 * The tuner. It goes string by string from the thickest, or follows whichever
 * string is played when set to listen for any. A string that holds in tune
 * for a moment is ticked, and the next one comes up.
 */
export default function Tuner({ onDone, compact = false, bar = false }: { onDone?: () => void; compact?: boolean; /** The screen has a bar of its own to move on with. */ bar?: boolean }) {
  const markTuned = useGuitar((s) => s.markTuned);
  const { status, start, ask } = useListening(true);
  const listening = status.state === 'listening';
  // The judgement lives in the session, which is tried on its own against recordings. This screen shows what it says.
  const session = useRef<TuningSession | null>(null);
  if (!session.current) session.current = new TuningSession();
  const [target, setTarget] = useState<StringNo | 'any'>(6);
  const [done, setDone] = useState<Set<StringNo>>(new Set());
  const [reading, setReading] = useState<TunerReading | null>(null);
  // What to say when no note has been read for a while: there is sound but no clear note, or no sound.
  const [stuck, setStuck] = useState<'unclear' | 'silent' | null>(null);
  const lastRead = useRef(0);
  const lastLoud = useRef(0);
  const floor = useRef(-60);
  // The tuner hands on once, whether by itself after the last string or by a tap, never twice.
  const handedOn = useRef(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const autoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handOn = useCallback(() => {
    if (handedOn.current) return;
    handedOn.current = true;
    if (autoTimer.current) clearTimeout(autoTimer.current);
    onDoneRef.current?.();
  }, []);
  useEffect(
    () => () => {
      if (autoTimer.current) clearTimeout(autoTimer.current);
    },
    [],
  );

  useEffect(() => {
    if (!listening) return;
    const mind = session.current!;
    const stop = listener.wantPitch();
    const off = listener.pitch.subscribe((p: PitchEvent | null) => {
      const now = performance.now();
      const events = mind.hear(p, now);
      setTarget(mind.target);
      setReading(mind.reading);
      if (mind.reading) {
        lastRead.current = now;
        setStuck(null);
      }
      for (const ev of events) {
        if (ev.kind === 'tuned') setDone(new Set(mind.done));
        if (ev.kind === 'finished') {
          markTuned();
          instrument.chime();
          autoTimer.current = setTimeout(handOn, 900);
        }
      }
    });
    return () => {
      off();
      stop();
    };
  }, [handOn, listening, markTuned]);

  // The room's own level is the quietest the microphone has been lately. Sound well above it is someone playing.
  const level = listening ? status.level : -100;
  useEffect(() => {
    if (!listening || level <= -99) return;
    floor.current = Math.min(level, floor.current + 0.05);
    if (level > floor.current + 12) lastLoud.current = performance.now();
  }, [level, listening]);
  useEffect(() => {
    if (!listening) return;
    lastRead.current = performance.now();
    const t = setInterval(() => {
      const now = performance.now();
      if (now - lastRead.current < HELP_AFTER) return;
      setStuck(now - lastLoud.current < 2500 ? 'unclear' : 'silent');
    }, 500);
    return () => clearInterval(t);
  }, [listening]);

  const choose = (s: StringNo) => {
    session.current!.choose(s);
    setTarget(s);
    setReading(null);
  };

  const shown: StringNo = target === 'any' ? (reading?.string ?? 6) : target;
  const off = reading && reading.string === shown ? reading.off : null;
  const far = off !== null && Math.abs(off) > 300;
  const words =
    off === null
      ? stuck === 'unclear'
        ? 'The iPad hears sound, but not one clear note. Pick just the one string, on its own, and let it ring. Rest a hand on the others to keep them quiet.'
        : stuck === 'silent'
          ? 'The iPad cannot hear the guitar yet. Pick the string firmly, with the iPad an arm\'s length away, and watch the bars beside the microphone.'
          : done.size === 6
            ? 'All six strings are in tune. Pick any string to check it again.'
            : target === 'any'
              ? 'Pick any string and let it ring.'
              : `Pick the ${STRING_NAME[shown]} string, string ${shown}, and let it ring. Or pick any other, and the tuner follows.`
      : Math.abs(off) <= IN_TUNE
        ? 'In tune. Hold it there.'
        : far
          ? off < 0
            ? `That is much lower than ${STRING_LETTER[shown].toUpperCase()}. Is it the right string? If so, tighten it slowly.`
            : `That is much higher than ${STRING_LETTER[shown].toUpperCase()}. Is it the right string? If so, loosen it slowly.`
          : off < 0
            ? Math.abs(off) > 25
              ? 'Too low. Tighten the string, turning the peg slowly.'
              : 'A little low. Tighten it, just a touch.'
            : Math.abs(off) > 25
              ? 'Too high. Loosen the string a little.'
              : 'A little high. Loosen it, just a touch.';

  const hear = () => {
    void guitar.unlock();
    instrument.reference(OPEN_MIDI[shown], shown);
  };

  if (ask) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-3xl bg-os-surface p-8 text-center">
        <Icon.Tuner size={40} />
        <p className="max-w-md text-[1.15rem] text-os-muted">
          {status.state === 'denied'
            ? "The microphone is switched off for this app. Turn it on in the iPad's Settings, under Privacy and Security, Microphone."
            : 'The tuner listens to each string through the microphone.'}
        </p>
        {status.state !== 'denied' && (
          <Button size="lg" onClick={start} icon={<Icon.Mic size={20} />}>
            Start listening
          </Button>
        )}
      </div>
    );
  }

  // Side by side where the screen is wide, so the needle and the strings are all in view at once.
  return (
    <div className={`grid items-center justify-items-center gap-x-10 ${compact ? 'gap-y-3' : 'gap-y-4'} landscape:grid-cols-2`}>
      <div className="flex flex-col items-center gap-2">
        <div className="flex items-baseline gap-4">
          <span className="font-os-serif text-[6rem] font-semibold leading-none">{STRING_LETTER[shown].toUpperCase()}</span>
          <span className="text-[1.4rem] text-os-muted">
            string {shown}
            {off !== null && (
              <span className="ml-3 tabular-nums">
                {off > 0 ? '+' : ''}
                {Math.round(off)} cents
              </span>
            )}
          </span>
        </div>
        <div className="w-[24rem] max-w-full">
          <Gauge off={off} active={listening} />
        </div>
        <Hearing level={level} floor={floor.current} />
      </div>
      <div className="flex flex-col items-center gap-4">
        <div className="flex min-h-[6.5rem] flex-col items-center text-center">
          {off !== null && (
            <div className={`flex items-center gap-3 font-os-serif text-[2.8rem] font-semibold leading-none ${Math.abs(off) <= IN_TUNE ? 'text-os-ok-ink' : 'text-os-ink'}`}>
              {Math.abs(off) <= IN_TUNE ? (
                'In tune'
              ) : off < 0 ? (
                <>
                  Tighten
                  <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M12 20V5M5 12l7-7 7 7" />
                  </svg>
                </>
              ) : (
                <>
                  Loosen
                  <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M12 4v15M5 12l7 7 7-7" />
                  </svg>
                </>
              )}
            </div>
          )}
          <p className={`mt-2 max-w-xl text-[1.4rem] font-medium leading-snug ${off !== null && Math.abs(off) <= IN_TUNE ? 'text-os-ok-ink' : off === null ? (stuck ? 'text-os-hint-ink' : 'text-os-ink') : 'text-os-muted'}`}>{words}</p>
        </div>
        <div className="flex items-center justify-center gap-2">
          {STRINGS.map((s) => {
            const ok = done.has(s);
            const isNow = target !== 'any' && s === target;
            return (
              <button
                key={s}
                onClick={() => choose(s)}
                className={`flex h-20 w-16 flex-col items-center justify-center rounded-2xl border-[3px] text-[1.6rem] font-bold leading-tight transition-colors ${
                  ok ? 'border-os-ok bg-os-ok/15 text-os-ok-ink' : isNow ? 'border-os-ink bg-os-surface' : 'border-os-line bg-os-surface text-os-muted'
                }`}
                aria-label={`${STRING_NAME[s]} string${ok ? ', in tune' : ''}`}
              >
                {ok ? <Icon.Check size={28} /> : STRING_LETTER[s].toUpperCase()}
                <span className="text-[15px] font-semibold opacity-70">{s}</span>
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Button variant="soft" size="lg" onClick={hear} icon={<Icon.Ear size={20} />} className="px-6">
            Hear {STRING_LETTER[shown].toUpperCase()}
          </Button>
          {onDone && !bar && (
            <Button variant="ghost" size="lg" onClick={handOn} className="border border-os-line px-6 text-os-ink">
              {done.size === 6 ? 'Continue' : 'It is in tune already'}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
