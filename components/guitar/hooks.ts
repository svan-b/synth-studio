'use client';

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { guitar, type AudioStatus } from '@/lib/guitar/audio/engine';
import { speaking, voiceBus } from '@/lib/guitar/audio/speech';
import { chordsKnown } from '@/lib/guitar/content/catalog';
import type { FollowResult } from '@/lib/guitar/engine/follow';
import { listener, type ListenStatus } from '@/lib/guitar/input/listen';
import { weighDelay, type Weighed } from '@/lib/guitar/learn/delay';
import { useGuitar } from '@/lib/guitar/learn/store';
import { heldNow, onHeld } from '@/lib/guitar/music/chords';
import { isNative, onVolume } from '@/lib/guitar/native/bridge';
import { dayKey, type Emitter } from '@/lib/guitar/util/emitter';

/** Follow a status emitter as React state. */
export function useEmitted<T>(emitter: Emitter<T>, initial: () => T): T {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    setValue(initial());
    return emitter.subscribe(setValue);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [emitter]);
  return value;
}

export function useAudioStatus(): AudioStatus {
  return useEmitted(guitar.status, () => guitar.getStatus());
}

export function useListenStatus(): ListenStatus {
  return useEmitted(listener.status, () => listener.getStatus());
}

/**
 * Listen through the microphone while this screen is up, and let it go when
 * the screen goes. Inside the iPad app it starts by itself. In a browser it
 * needs a tap the first time, so the caller shows a button while `ask` is true.
 *
 * `status.state` is `listening` only while the microphone is open. It is
 * `resting` while the app plays an example, when the microphone steps aside.
 */
export function useListening(active = true): { status: ListenStatus; start: () => void; ask: boolean } {
  const status = useListenStatus();
  useEffect(() => {
    if (!active) return;
    const release = listener.use();
    if (isNative()) void listener.start(false);
    return release;
  }, [active]);
  return { status, start: () => void listener.start(false), ask: micAsks(status) };
}

/** Must the learner do something before the app can listen: tap to start, or allow the microphone? Not while it is only starting, or resting for an example. */
export function micAsks(status: ListenStatus): boolean {
  return status.state === 'denied' || status.state === 'error' || (status.state === 'idle' && !listener.agreedTo);
}

/** Why the app cannot hear the guitar, and what to do about it. Null when nothing stands in the way. */
export function micTrouble(status: ListenStatus): string | null {
  if (status.state === 'denied') return "The microphone is switched off for this app. Turn it on in the iPad's Settings, under Privacy and Security, Microphone, then come back.";
  if (status.state === 'error') return 'The microphone could not start. Another app may be using it. Close that one and try again.';
  return null;
}

/** Is the voice speaking? */
export function useSpeaking(): boolean {
  return useEmitted(voiceBus, speaking);
}

/**
 * True from when the microphone opens for as long as it is wanted, through
 * every rest it takes while the app speaks or plays. For a run that is to go
 * on after a word of advice, not begin again.
 */
export function useHears(status: ListenStatus): boolean {
  const opened = useRef(false);
  if (status.state === 'listening') opened.current = true;
  else if (status.state !== 'resting' && status.state !== 'starting') opened.current = false;
  return opened.current;
}

/** The last run that came late, or early, by the same amount from end to end, wherever it was played: in a lesson or in a song. */
let offBefore: number | null = null;

/** A finished run, weighed for a delay in the sound. One that comes twice is allowed for from then on. See delay.ts. */
export function weighRun(result: FollowResult): Weighed {
  const { settings, setSettings } = useGuitar.getState();
  const heard = weighDelay(result, offBefore, settings.latencyMs);
  offBefore = heard.before;
  if (heard.found) setSettings({ latencyMs: heard.found.latencyMs });
  return heard;
}

/** Keep the screen awake while practising. */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    type Sentinel = { release: () => Promise<void> };
    const nav = navigator as Navigator & { wakeLock?: { request: (type: 'screen') => Promise<Sentinel> } };
    let sentinel: Sentinel | null = null;
    let cancelled = false;
    const acquire = async () => {
      try {
        if (!nav.wakeLock || document.visibilityState !== 'visible') return;
        const s = await nav.wakeLock.request('screen');
        if (cancelled) void s.release();
        else sentinel = s;
      } catch {
        /* not supported or not allowed */
      }
    };
    void acquire();
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void acquire();
        void guitar.resume();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      void sentinel?.release().catch(() => undefined);
    };
  }, [active]);
}

/** The theme setting, resolved against the system's. */
export function useTheme(): 'light' | 'dark' {
  const choice = useGuitar((s) => s.settings.theme);
  const [systemDark, setSystemDark] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemDark(mq.matches);
    const on = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return choice === 'auto' ? (systemDark ? 'dark' : 'light') : choice;
}

/** Push stored settings into the sound engine. */
export function useApplySettings(): void {
  const settings = useGuitar((s) => s.settings);
  useEffect(() => {
    guitar.setVolume(settings.volume);
    guitar.setClickVolume(settings.clickVolume);
    guitar.setBandVolume(settings.bandVolume ?? 0.8);
  }, [settings]);
}

/** Time to read a line of instruction before the music it introduces begins, in milliseconds. */
export function readingMs(text: string): number {
  return Math.min(6000, Math.max(1500, 400 + text.length * 52));
}

/**
 * Time spent with an activity open. It is reported as it goes, not only at
 * the end: every half minute, whenever the app is put away, and when the
 * activity closes. So minutes played are kept even if the iPad is closed in
 * the middle of a song and the app never comes back, and they land on the
 * day they were played. Time with the app hidden is left out.
 *
 * `first` is true for the first report of an activity, for counting it once.
 */
export function usePracticeTimer(onReport: (seconds: number, first: boolean) => void): void {
  const ref = useRef(onReport);
  ref.current = onReport;
  useEffect(() => {
    let since: number | null = document.visibilityState === 'hidden' ? null : performance.now();
    let first = true;
    const report = () => {
      if (since === null) return;
      const now = performance.now();
      const seconds = Math.max(0, (now - since) / 1000);
      since = now;
      ref.current(seconds, first);
      first = false;
    };
    const away = () => {
      report();
      since = null;
    };
    const onVis = () => {
      if (document.visibilityState === 'hidden') away();
      else if (since === null) since = performance.now();
    };
    const tick = setInterval(report, 30000);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', away);
    return () => {
      clearInterval(tick);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', away);
      report();
    };
  }, []);
}

/** Element size, for layouts that depend on it. The element may come and go. */
export function useSize<T extends HTMLElement>(): [(el: T | null) => void, { w: number; h: number }] {
  const [el, ref] = useState<T | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setSize((p) => (Math.abs(p.w - r.width) > 1 || Math.abs(p.h - r.height) > 1 ? { w: r.width, h: r.height } : p));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [ref, size];
}

/** One rem in pixels. The text size setting changes it. */
export const remNow = (): number => (typeof document === 'undefined' ? 18 : parseFloat(getComputedStyle(document.documentElement).fontSize) || 18);

/** The chords the learner has been taught, for the chord check to compare a strum with. */
/** Goes up when the way the learner holds their chords changes, so music and pictures made with the old shapes are made again. */
export function useShapes(): number {
  return useSyncExternalStore(onHeld, heldNow, () => 0);
}

export function useKnownChords(): string[] {
  const lessons = useGuitar((s) => s.lessons);
  return useMemo(() => chordsKnown((id) => lessons[id]?.done === true), [lessons]);
}

/** The iPad's output volume from 0 to 1, inside the iPad app. Null where it cannot be known. */
export function useDeviceVolume(): number | null {
  const [volume, setVolume] = useState<number | null>(null);
  useEffect(() => onVolume(setVolume), []);
  return volume;
}

/** Today's date, kept current: it moves on at midnight and when the app comes back to the front. */
export function useToday(): string {
  const [today, setToday] = useState(dayKey);
  useEffect(() => {
    const check = () => setToday((d) => (d === dayKey() ? d : dayKey()));
    const timer = setInterval(check, 30000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  return today;
}
