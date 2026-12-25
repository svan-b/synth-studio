'use client';

/**
 * The frame every playing screen shares, built for a learner whose hands are
 * on a guitar and whose iPad stands an arm's length away.
 *
 * - One line at the top says what to do, or how it went, in large type.
 * - One bar along the bottom holds every control, always in the same places:
 *   going back and hearing it on one side, the next thing to do on the other,
 *   as the largest button on the screen.
 * - The next thing can happen without a touch: by itself after a moment,
 *   on a strum where a strum can mean nothing else, or from a foot pedal.
 *
 * Bluetooth page turning pedals are small keyboards that send the arrow
 * keys, space, return or page up and down, which is how sheet music apps
 * such as forScore work with them. The same keys work here: forward for the
 * next thing, back for again.
 */

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { canSpeak, lastSpoke, speak, speakSoon, speaking, stopSpeaking, whenQuiet } from '@/lib/guitar/audio/speech';
import { isStrum, ringingBus, strikeBus, type RingingInput, type StrikeInput } from '@/lib/guitar/input/bus';
import { useGuitar } from '@/lib/guitar/learn/store';
import { Emitter } from '@/lib/guitar/util/emitter';
import { useSpeaking } from './hooks';
import { Button, Icon, IconButton, Prose } from './ui';

// ------------------------------------------------------- pedal and keyboard

type Direction = 'forward' | 'back';
interface Handler {
  dir: Direction;
  priority: number;
  fn: () => void;
}
const handlers = new Set<Handler>();
let listening = false;

function onKey(e: KeyboardEvent): void {
  if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
  const el = document.activeElement as HTMLElement | null;
  const tag = el?.tagName ?? '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el?.isContentEditable) return;
  // A sheet over the screen takes the keys for itself.
  if (document.querySelector('[data-os-sheet]')) return;
  const forward = ['ArrowRight', 'ArrowDown', 'PageDown', 'Enter', ' '].includes(e.key);
  const back = ['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key);
  if (!forward && !back) return;
  // A focused button already answers return and space itself.
  if (tag === 'BUTTON' && (e.key === 'Enter' || e.key === ' ')) return;
  const dir: Direction = forward ? 'forward' : 'back';
  let best: Handler | null = null;
  handlers.forEach((h) => {
    if (h.dir === dir && (!best || h.priority >= best.priority)) best = h;
  });
  if (!best) return;
  e.preventDefault();
  (best as Handler).fn();
}

/**
 * Answer the pedal or the keyboard: forward for the next thing, back for
 * again. Where two parts of a screen both answer, the higher priority wins.
 */
export function useRemoteKey(dir: Direction, fn: (() => void) | null | undefined, priority = 0): void {
  const ref = useRef(fn);
  ref.current = fn;
  const has = Boolean(fn);
  useEffect(() => {
    if (!has) return;
    const h: Handler = { dir, priority, fn: () => ref.current?.() };
    handlers.add(h);
    if (!listening) {
      window.addEventListener('keydown', onKey);
      listening = true;
    }
    return () => {
      handlers.delete(h);
    };
  }, [dir, has, priority]);
}

// --------------------------------------------------------- eyes on the music

/** A run with the beat is under way: everything but the music and the bar steps back. */
export const focusBus = new Emitter<boolean>();
let focused = false;
export function setFocus(on: boolean): void {
  if (focused === on) return;
  focused = on;
  focusBus.emit(on);
}
export function useFocus(): boolean {
  const [on, setOn] = useState(focused);
  useEffect(() => {
    setOn(focused);
    return focusBus.subscribe(setOn);
  }, []);
  return on;
}

// ------------------------------------------------------------- the message

/** What there is to say: a line, or one in parts, such as a title and what stands under it. */
export type Spoken = string | Array<string | null | undefined | false> | null | undefined;

/** The parts of a line that are there. */
function partsOf(line: Spoken): string[] {
  return (Array.isArray(line) ? line : [line]).filter((x): x is string => Boolean(x));
}

/**
 * Say a line aloud when it changes, where the learner has the voice on. An
 * instruction that comes back after each try is said `once`, and after that
 * it is there to read.
 */
export function useSpoken(line: Spoken, once = false): void {
  const on = useGuitar((s) => s.settings.speak === true);
  // One string for all of its parts, so that a page drawn again with the same words does not begin them again.
  // Each part stays whole: a text of two paragraphs is one recording.
  const words = JSON.stringify(partsOf(line));
  const said = useRef(new Set<string>());
  useEffect(() => {
    const parts = JSON.parse(words) as string[];
    if (!on || parts.length === 0) {
      stopSpeaking();
      return;
    }
    // What is being said may finish: the word on a run that has just ended, as the next one waits to begin.
    if (once && said.current.has(words)) return;
    // A breath, so quick changes of wording are not each begun and cut off.
    const take = speakSoon(parts, 250);
    // Said, unless it is taken back within that breath.
    const t = setTimeout(() => said.current.add(words), 250);
    return () => {
      take();
      clearTimeout(t);
    };
  }, [on, once, words]);
  useEffect(() => () => stopSpeaking(), []);
}

/** A line said aloud by a page that has no other use for it. */
export function Said({ line }: { line: Spoken }) {
  useSpoken(line);
  return null;
}

/** The voice, on or off, on every screen where it speaks. */
export function VoiceButton({ className = '' }: { className?: string }) {
  const on = useGuitar((s) => s.settings.speak === true);
  const setSettings = useGuitar((s) => s.setSettings);
  const talking = useSpeaking();
  if (!canSpeak()) return null;
  return (
    <IconButton
      label={on ? 'Stop reading aloud' : 'Read aloud'}
      onClick={() => {
        if (on) stopSpeaking();
        setSettings({ speak: !on });
      }}
      className={`h-14 w-14 shrink-0 ${on ? '' : 'text-os-faint'} ${className}`}
    >
      <span className={on && talking ? 'os-talking' : ''}>{on ? <Icon.Volume size={27} /> : <Icon.Muted size={27} />}</span>
    </IconButton>
  );
}

/**
 * The one line at the top of a playing screen: what to do, or how it went.
 * Large enough to read from a chair with a guitar on the lap.
 */
export function StageMessage({ text, sub, tone, right, say }: { text: string; sub?: string | null; tone?: 'ok' | 'hint'; right?: ReactNode; /** What is said aloud, where that is not just what is shown. */ say?: Spoken }) {
  const line = say === undefined ? [text, sub] : say;
  // How a run went is said each time. What to do is said once, and is there to read when it comes back.
  useSpoken(line, tone === undefined);
  const speaks = useGuitar((s) => s.settings.speak === true);
  const away = useFocus();
  return (
    <div className={`flex shrink-0 items-start gap-4 px-7 pb-2 pt-1 transition-opacity duration-300 ${away ? 'opacity-0' : ''}`} aria-live="polite">
      {tone && (
        <span className={`os-pop mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white ${tone === 'ok' ? 'bg-os-ok' : 'bg-os-hint'}`}>
          {tone === 'ok' ? <Icon.Check size={26} /> : <Icon.Repeat size={24} />}
        </span>
      )}
      {/* With the voice on, a touch on the words stops it, or says them again. */}
      <div className="min-w-0 flex-1" onClick={speaks && !away ? () => (speaking() ? stopSpeaking() : speak(partsOf(line))) : undefined}>
        <div className={`os-brief ${tone === 'ok' ? 'text-os-ok-ink' : tone === 'hint' ? 'text-os-hint-ink' : 'text-os-ink'}`}>
          <Prose text={text} />
        </div>
        {sub && <div className="mt-1 text-[1.25rem] leading-snug text-os-muted">{sub}</div>}
      </div>
      {right && <div className="flex shrink-0 items-center gap-2 pt-1">{right}</div>}
    </div>
  );
}

// ----------------------------------------------------------- the action bar

/** Milliseconds after the bar changes during which a press that would move on is taken to be meant for the screen before. */
const SETTLE_MS = 600;

/** Seconds before the app moves on by itself once the voice has said the line. */
const AFTER_VOICE = 2.5;

export interface BarAction {
  label: string;
  onClick: () => void;
  icon?: ReactNode;
  disabled?: boolean;
}

export interface PrimaryAction extends BarAction {
  /** Seconds after which it happens by itself. A touch anywhere else holds it. */
  auto?: number;
  /** A strum does it too. Only for moments when a strum can mean nothing else. */
  strum?: boolean;
  /** Drawn quietly, as when it is one choice of several and not the plain next step. */
  quiet?: boolean;
  /** A few words under the label. */
  hint?: string;
}

function Primary({ action, press, moved }: { action: PrimaryAction; /** A tap on the button. */ press: () => void; /** Told when the button acts by itself. */ moved: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const fire = useRef(action.onClick);
  fire.current = action.onClick;
  const movedRef = useRef(moved);
  movedRef.current = moved;
  const speaks = useGuitar((s) => s.settings.speak === true);
  const shown = useRef(performance.now());
  const [held, setHeld] = useState(false);
  /** Seconds it waits, once it has begun to. */
  const [running, setRunning] = useState(0);
  const [left, setLeft] = useState(action.auto ?? 0);
  const auto = action.auto && !held && !action.disabled ? action.auto : 0;

  // By itself after a moment, once any spoken words are finished.
  useEffect(() => {
    if (!auto) return;
    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | null = null;
    const count = () =>
      void whenQuiet().then(() => {
        if (cancelled) return;
        // Whoever has heard the line read out needs no more time to read it.
        const wait = lastSpoke() >= shown.current ? Math.min(auto, AFTER_VOICE) : auto;
        setRunning(wait);
        const ends = Date.now() + wait * 1000;
        setLeft(wait);
        timer = setInterval(() => {
          const s = Math.max(0, (ends - Date.now()) / 1000);
          setLeft(s);
          if (s <= 0) {
            if (timer) clearInterval(timer);
            movedRef.current();
            fire.current();
          }
        }, 100);
      });
    // Where the line is read aloud, the voice begins a moment after the words appear. Wait for it to begin before waiting for it to end.
    const lead = speaks ? setTimeout(count, 500) : null;
    if (!speaks) count();
    // A touch anywhere but the button means: wait, I am still reading.
    const hold = (e: PointerEvent) => {
      if (ref.current && e.target instanceof Node && ref.current.contains(e.target)) return;
      setHeld(true);
    };
    window.addEventListener('pointerdown', hold, true);
    return () => {
      cancelled = true;
      if (lead) clearTimeout(lead);
      if (timer) clearInterval(timer);
      setRunning(0);
      window.removeEventListener('pointerdown', hold, true);
    };
  }, [auto, speaks]);

  // On a strum, after a moment for the last one to die away. One plucked string or a knock does not count.
  useEffect(() => {
    if (!action.strum || action.disabled) return;
    let off: (() => void) | null = null;
    const t = setTimeout(() => {
      const go = (strike: StrikeInput | RingingInput) => {
        if (speaking() || !isStrum(strike)) return;
        off?.();
        off = null;
        movedRef.current();
        fire.current();
      };
      // One played while the voice was still finishing counts as well.
      const subs = [strikeBus.subscribe(go), ringingBus.subscribe(go)];
      off = () => subs.forEach((u) => u());
    }, 1500);
    return () => {
      clearTimeout(t);
      off?.();
    };
  }, [action.strum, action.disabled]);

  const hint = auto && running > 0 ? `in ${Math.ceil(left)}` : action.strum ? 'or strum once' : action.hint;
  return (
    <button
      ref={ref}
      data-os-next
      onClick={press}
      disabled={action.disabled}
      className={`relative inline-flex h-[4.5rem] min-w-[15rem] shrink-0 select-none items-center justify-center gap-3 overflow-hidden rounded-full px-9 text-[1.45rem] font-semibold transition-transform duration-150 active:scale-[0.97] disabled:opacity-40 ${
        action.quiet ? 'bg-os-raised text-os-ink' : 'bg-os-ink text-os-bg'
      }`}
    >
      {auto > 0 && running > 0 && <span className="os-auto-fill absolute inset-0 bg-os-ok/45" style={{ animationDuration: `${running}s` }} aria-hidden />}
      <span className="relative flex items-center gap-3">
        {action.icon}
        <span className="flex flex-col items-center leading-tight">
          <span>{action.label}</span>
          {hint && <span className="text-[13px] font-semibold uppercase tracking-wider opacity-80">{hint}</span>}
        </span>
      </span>
    </button>
  );
}

/**
 * Every control of a playing screen, along the bottom, in the same places on
 * every screen. Back and again sit on one side. The next thing to do sits on
 * the other, by the strumming hand, and is the largest button there is.
 */
export function ActionBar({
  back,
  again,
  extras = [],
  skip,
  primary,
  retry,
  children,
}: {
  /** To the step before. */
  back?: (() => void) | null;
  /** Do this one again. The pedal's back key does it too. */
  again?: BarAction | null;
  /** Other things to do here, such as hearing it. */
  extras?: Array<BarAction | null | false | undefined>;
  /** Leave this one and go on. Always offered while playing, so a learner is never stuck. */
  skip?: BarAction | null;
  primary?: PrimaryAction | null;
  /** What the pedal's back key does where there is no Again button to press, such as trying a missed run once more. */
  retry?: (() => void) | null;
  children?: ReactNode;
}) {
  const leftHanded = useGuitar((s) => s.settings.leftHanded);
  // A press meant for the screen before can land just after this one appears, most of all when the app has
  // moved on by itself. For a moment after the bar changes, presses that would move on are let pass.
  const quietUntil = useRef(0);
  // While the voice speaks the app is not listening. Whoever has heard enough says so, and can play at once.
  const talking = useSpeaking();
  const next: PrimaryAction | null | undefined = primary ?? (talking ? { label: 'I am ready', onClick: stopSpeaking } : null);
  const face = `${next?.label ?? ''}|${skip?.label ?? ''}|${again?.label ?? ''}`;
  const seen = useRef('');
  if (seen.current !== face) {
    seen.current = face;
    quietUntil.current = (typeof performance !== 'undefined' ? performance.now() : 0) + SETTLE_MS;
  }
  const moved = () => {
    quietUntil.current = performance.now() + SETTLE_MS;
  };
  const guard = (fn: () => void) => () => {
    if (performance.now() < quietUntil.current) return;
    fn();
  };
  // The pedal goes forward only to the plain next thing. It never skips: leaving a step undone takes a touch.
  useRemoteKey('forward', next && !next.disabled ? guard(next.onClick) : null);
  useRemoteKey('back', again && !again.disabled ? guard(again.onClick) : retry ? guard(retry) : (back ?? null));
  const more = extras.filter((x): x is BarAction => Boolean(x));
  // Two groups, so that where the screen is narrow the next thing to do keeps its own side on a row of its own.
  return (
    <div className={`flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 px-6 pb-5 pt-3 ${leftHanded ? 'flex-row-reverse' : ''}`}>
      <div className={`flex flex-wrap items-center gap-2.5 ${leftHanded ? 'flex-row-reverse' : ''}`}>
        {back && (
          <Button variant="soft" size="lg" onClick={back} icon={<Icon.Left size={20} />} className="px-5">
            Back
          </Button>
        )}
        {again && (
          <Button variant="soft" size="lg" onClick={again.onClick} disabled={again.disabled} icon={again.icon ?? <Icon.Repeat size={20} />} className="px-5">
            {again.label}
          </Button>
        )}
        {more.map((a) => (
          <Button key={a.label} variant="soft" size="lg" onClick={a.onClick} disabled={a.disabled} icon={a.icon} className="px-5">
            {a.label}
          </Button>
        ))}
        {children}
      </div>
      <div className={`flex items-center gap-2.5 ${leftHanded ? 'mr-auto flex-row-reverse' : 'ml-auto'}`}>
        {skip && (
          <Button variant="ghost" size="lg" onClick={guard(skip.onClick)} disabled={skip.disabled} icon={skip.icon} className="border border-os-line px-6 text-os-ink">
            {skip.label}
          </Button>
        )}
        {next && <Primary key={`${next.label}|${next.auto ?? 0}|${next.strum ? 1 : 0}`} action={next} press={next === primary ? guard(next.onClick) : next.onClick} moved={moved} />}
      </div>
    </div>
  );
}
