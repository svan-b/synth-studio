'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { guitar } from '@/lib/guitar/audio/engine';
import { instrument, playScore } from '@/lib/guitar/audio/instrument';
import { allSongs, allStages, chordsKnown, getLesson, getSong, hasSong, lessonForSong, lessonUnlocked, songChords, songInfo } from '@/lib/guitar/content/catalog';
import { CREDITS } from '@/lib/guitar/content/credits';
import { NOT_USED, PRINCIPLES, TIPS, type Strength } from '@/lib/guitar/content/method';
import { Follower } from '@/lib/guitar/engine/follow';
import { listener } from '@/lib/guitar/input/listen';
import { songProgress } from '@/lib/guitar/learn/coach';
import { milestones } from '@/lib/guitar/learn/milestones';
import { DRILL_LABEL, DRILL_LESSON, planDay, planMinutes, sessionLeft, type Block, type DrillKind } from '@/lib/guitar/learn/planner';
import { ERAS, eraLabel } from '@/lib/guitar/learn/songbook';
import { canSpeak, speak, stopSpeaking } from '@/lib/guitar/audio/speech';
import { SAMPLE } from '@/lib/guitar/content/spoken';
import { pairOf } from '@/lib/guitar/learn/hands';
import { shapeWay, type ShapeWay } from '@/lib/guitar/learn/shapes';
import { isSmall } from '@/lib/guitar/music/chords';
import { daysAway, daysPlayed, daysThisWeek, exportData, readBackup, textSizeOf, totalMinutes, useGuitar, type ThemeChoice } from '@/lib/guitar/learn/store';
import { clearTakes, exportTake, loadTake, playTake } from '@/lib/guitar/learn/takes';
import { isNative, onRemindersOff, setReminder, shareFile } from '@/lib/guitar/native/bridge';
import { parseScore } from '@/lib/guitar/music/score';
import { dayKey } from '@/lib/guitar/util/emitter';
import { useDeviceVolume, useListening, useToday } from './hooks';
import { SongChoice } from './Songbook';
import Tuner from './Tuner';
import { Button, Card, Icon, Pill, ProgressBar, Ring, Segmented, Toggle } from './ui';

export type View = 'today' | 'learn' | 'songs' | 'jam' | 'you' | 'settings' | 'method' | 'credits';

export type Activity =
  | { kind: 'lesson'; id: string }
  | { kind: 'song'; id: string; minutes?: number }
  | { kind: 'drill'; id: DrillKind }
  /** A song played along with the band, with nobody listening, or a set of them. */
  | { kind: 'band'; id: string; set?: string[] }
  /** A band that joins in: on what it hears, on chords chosen by touch, or on the round of a song, by its id. */
  | { kind: 'jam'; start: string }
  /** A piece played round and round, a little faster each clean time. */
  | { kind: 'loop'; id: string }
  /** Writing in a song of the learner's own, or changing one. */
  | { kind: 'edit'; id?: string; as?: 'strum' | 'melody' }
  /** Bringing a song by letting the app hear it. */
  | { kind: 'bring' }
  /** A concert: with its songs it is played, and without them it is planned. */
  | { kind: 'concert'; set?: string[] }
  | { kind: 'tune' }
  | { kind: 'session'; blocks: Block[]; /** The part to pick up at, when a session begun earlier today is carried on. */ from?: number; opened?: number };

export function Page({ title, subtitle, right, children }: { title: string; subtitle?: string; right?: ReactNode; children: ReactNode }) {
  return (
    <div className="os-scroll h-full">
      <div className="mx-auto w-full max-w-5xl px-7 pb-16 pt-8">
        <header className="mb-7 flex items-end justify-between gap-4">
          <div>
            <h1 className="os-title text-[3.2rem] leading-none">{title}</h1>
            {subtitle && <p className="mt-2 text-[1.1rem] text-os-muted">{subtitle}</p>}
          </div>
          {right}
        </header>
        {children}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------- settings

function Row({ title, text, children }: { title: string; text?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6 py-4">
      <div className="min-w-0">
        <div className="text-[1.1rem] font-semibold">{title}</div>
        {text && <div className="text-[1.05rem] leading-snug text-os-muted">{text}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

/**
 * Is the iPad loud enough? The app plays its guitar, then its click, and the
 * learner turns the iPad up until both are easy to hear from the chair. It
 * needs no guitar, so it can be done before the first lesson.
 *
 * An iPad keeps two volumes. Examples play with the microphone set aside, at
 * the ordinary volume. The click plays while the app is listening, and the
 * iPad gives that its own, separate volume. So each is played here the way it
 * will be heard in a lesson, to be set while it sounds.
 */
export function SoundCheck() {
  const volume = useDeviceVolume();
  const [playing, setPlaying] = useState<'guitar' | 'click' | null>(null);
  const [heardGuitar, setHeardGuitar] = useState(false);
  const stop = useRef<(() => void) | null>(null);
  const example = useMemo(() => parseScore({ chart: 'Em | G | D | Em', strum: 'D.DU.UDU', tempo: 84 }), []);
  useEffect(() => () => stop.current?.(), []);
  const halt = () => {
    stop.current?.();
    stop.current = null;
    setPlaying(null);
  };
  const playGuitar = () => {
    halt();
    setPlaying('guitar');
    setHeardGuitar(true);
    void guitar.unlock().then(() => {
      const end = playScore(example, { onDone: () => setPlaying((p) => (p === 'guitar' ? null : p)) });
      stop.current = end;
    });
  };
  const playClick = () => {
    halt();
    setPlaying('click');
    // The click is heard in lessons with the microphone open, so it is played that way here.
    const release = listener.use();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;
    stop.current = () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      release();
    };
    void guitar
      .unlock()
      .then(() => listener.start(false))
      .then(() => {
        if (cancelled) return;
        const t = guitar.now() + 0.25;
        const beats = 12;
        for (let i = 0; i < beats; i++) guitar.click(t + i * 0.6, i % 4 === 0);
        listener.suppress(t + beats * 0.6);
        timer = setTimeout(
          () => {
            release();
            stop.current = null;
            setPlaying((p) => (p === 'click' ? null : p));
          },
          beats * 600 + 400,
        );
      });
  };
  const low = volume !== null && volume < 0.55;
  return (
    <div className="max-w-md space-y-3">
      <div className="flex flex-wrap items-center gap-2.5">
        <Button size="sm" variant={playing === 'guitar' ? 'soft' : 'primary'} onClick={playing === 'guitar' ? halt : playGuitar} icon={<Icon.Volume size={16} />}>
          {playing === 'guitar' ? 'Stop' : 'Play the guitar'}
        </Button>
        <Button size="sm" variant="soft" onClick={playing === 'click' ? halt : playClick}>
          {playing === 'click' ? 'Stop' : 'Play the click'}
        </Button>
        {volume !== null && <span className="text-[1.05rem] text-os-muted">iPad volume {Math.round(volume * 100)} percent</span>}
      </div>
      <div className="text-[1.05rem] leading-snug text-os-muted">
        {playing === 'click'
          ? listener.stepsAside
            ? 'This is the click you play along with. The iPad keeps a separate volume for it, so if it is quiet, press volume up now, while it clicks.'
            : 'This is the click you play along with. It should be easy to hear over your own strumming.'
          : low
            ? `The iPad is turned down to ${Math.round((volume ?? 0) * 100)} percent. Press the volume up button on its side while the guitar plays. Near the top works best beside a real guitar.`
            : heardGuitar
              ? 'It should be easy to hear from your chair, about as loud as someone talking across the table. If not, press volume up on the side of the iPad while it plays.'
              : 'Play each one, and turn the iPad up with the buttons on its side until it is easy to hear from your chair.'}
      </div>
    </div>
  );
}

/** Strum along with clicks, and find how far behind the microphone hears it. */
type TimingOutcome = { biasMs: number } | { problem: 'too-few' | 'early' };

/**
 * Strum along with clicks, and find how far behind the microphone hears it.
 * The run hears with no allowance at all, so what it finds is the whole delay.
 * The microphone is held only while the check runs.
 */
function TimingCheck({ onDone }: { onDone: (outcome: TimingOutcome) => void }) {
  const [state, setState] = useState<'idle' | 'opening' | 'running'>('idle');
  const { status, start, ask } = useListening(state !== 'idle');
  const follower = useRef<Follower | null>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  useEffect(() => () => follower.current?.stop(), []);
  useEffect(() => {
    if (state !== 'opening' || status.state !== 'listening') return;
    follower.current?.stop();
    setState('running');
    const score = parseScore({ chart: 'Em | Em | Em', strum: 'D.D.D.D.', tempo: 80 });
    const f = new Follower(score, { mode: 'tempo', anyStrike: true, inputDelay: 0, metronome: true });
    follower.current = f;
    f.events.subscribe((ev) => {
      if (ev.type === 'false-start') {
        // Strummed during the four clicks that count in. The run has stopped itself.
        setState('idle');
        onDoneRef.current({ problem: 'early' });
      } else if (ev.type === 'done') {
        setState('idle');
        onDoneRef.current(ev.result.totalSteps - ev.result.missedSteps >= 6 ? { biasMs: ev.result.biasMs } : { problem: 'too-few' });
      }
    });
    f.start();
  }, [state, status.state]);
  const go = () => {
    void guitar.unlock();
    setState('opening');
    start();
  };
  if (state !== 'idle' && ask && status.state === 'denied')
    return <span className="max-w-xs text-[1.05rem] text-os-muted">The microphone is switched off for this app. Turn it on in the iPad&apos;s Settings, under Privacy and Security, Microphone.</span>;
  return (
    <Button size="sm" variant="soft" disabled={state !== 'idle'} onClick={go}>
      {state === 'running' ? 'Four clicks, then strum' : state === 'opening' ? 'Getting ready' : 'Run the timing check'}
    </Button>
  );
}

export function SettingsScreen({ onGo }: { onGo: (v: View) => void }) {
  const profile = useGuitar((s) => s.profile);
  const settings = useGuitar((s) => s.settings);
  const days = useGuitar((s) => s.days);
  const setProfile = useGuitar((s) => s.setProfile);
  const setSettings = useGuitar((s) => s.setSettings);
  const importData = useGuitar((s) => s.importData);
  const resetAll = useGuitar((s) => s.resetAll);
  const [timing, setTiming] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  // The iPad says when a reminder was asked for but notifications are switched off for the app.
  const [remindersOff, setRemindersOff] = useState(false);
  useEffect(() => onRemindersOff(() => setRemindersOff(true)), []);
  // A backup that has been chosen and read, waiting for a yes before it replaces what is here.
  const [restore, setRestore] = useState<{ text: string; about: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const native = isNative();

  const applyReminder = (on: boolean, at: string | null) => {
    if (!at) return;
    const [h, m] = at.split(':').map(Number);
    setReminder(on, h, m, (days[dayKey()]?.seconds ?? 0) >= 60, 'A few minutes with your guitar? Your session is ready.');
  };

  const backup = () => {
    const text = exportData();
    const name = `open-string-${dayKey()}.json`;
    if (shareFile(name, text)) return;
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  return (
    <Page title="Settings">
      <Card className="divide-y divide-os-line px-6">
        <Row title="Session length" text="How long a normal day's session runs.">
          <Segmented
            value={profile.minutes}
            onChange={(v) => setProfile({ minutes: v })}
            options={[
              { value: 5, label: '5' },
              { value: 10, label: '10' },
              { value: 15, label: '15' },
              { value: 20, label: '20' },
              { value: 30, label: '30' },
            ]}
          />
        </Row>
        <Row title="Your time to play" text="Playing at the same time each day helps the habit form.">
          <input
            type="time"
            value={profile.playAt ?? ''}
            onChange={(e) => {
              const v = e.target.value || null;
              setProfile({ playAt: v });
              // With no time to play there is nothing to remind at, so the reminders set already are taken off.
              if (settings.reminder) {
                if (v) applyReminder(true, v);
                else setReminder(false, 0, 0, false, '');
              }
            }}
            className="h-12 rounded-2xl border border-os-line bg-os-bg px-3 text-[1.1rem]"
          />
        </Row>
        <Row title="When you were twenty" text="Songs from those years come first in the songbook.">
          <select
            aria-label="When you were twenty"
            value={profile.twentyIn ? String(profile.twentyIn) : ''}
            onChange={(e) => setProfile({ twentyIn: e.target.value ? Number(e.target.value) : 0 })}
            className="h-12 rounded-2xl border border-os-line bg-os-bg px-3 text-[1.1rem]"
          >
            <option value="">Not said</option>
            {ERAS.map((y) => (
              <option key={y} value={String(y)}>
                {eraLabel(y)}
              </option>
            ))}
          </select>
        </Row>
        {native && (
          <Row
            title="Remind me"
            text={
              remindersOff && settings.reminder
                ? "Notifications are switched off for Fretward, so no reminder can be shown. Turn them on in the iPad's Settings, under Notifications, Fretward."
                : 'A gentle note on the iPad at your time to play, only on days you have not played yet.'
            }
          >
            <Toggle
              label="Remind me"
              value={settings.reminder}
              onChange={(v) => {
                setSettings({ reminder: v });
                applyReminder(v, profile.playAt ?? '19:00');
                if (v && !profile.playAt) setProfile({ playAt: '19:00' });
              }}
            />
          </Row>
        )}
      </Card>

      <h2 className="mb-2 mt-8 os-title text-[1.6rem]">Sound</h2>
      <Card className="divide-y divide-os-line px-6">
        <Row title="Guitar sound" text="The examples the app plays.">
          <input type="range" className="os-range w-56" min={0.3} max={1} step={0.05} value={settings.volume} onChange={(e) => setSettings({ volume: Number(e.target.value) })} />
        </Row>
        <Row title="Click" text="The metronome.">
          <input type="range" className="os-range w-56" min={0.1} max={1} step={0.05} value={settings.clickVolume} onChange={(e) => setSettings({ clickVolume: Number(e.target.value) })} />
        </Row>
        <Row title="The band" text="The drums and bass that play along with you in a song.">
          <input type="range" className="os-range w-56" min={0.2} max={1} step={0.05} value={settings.bandVolume ?? 0.8} onChange={(e) => setSettings({ bandVolume: Number(e.target.value) })} />
        </Row>
        <Row title="Sound check" text="Hear the app's guitar and its click, and set the iPad's volume. No guitar needed.">
          <SoundCheck />
        </Row>
        <Row title="Timing check" text={timing ?? 'The app finds any delay in hearing you as you play. To set it at once, wait for four clicks, then strum once on each click.'}>
          <TimingCheck
            onDone={(outcome) => {
              if ('problem' in outcome) {
                setTiming(
                  outcome.problem === 'early'
                    ? 'That began during the four clicks that count in. Try again, and start strumming on the fifth click.'
                    : 'Not enough strums were heard. Try again, strumming once on each click.',
                );
                return;
              }
              // The run heard with no allowance, so it found the whole delay. Every run hears with 60 milliseconds already allowed, so the setting is what is left.
              const latency = Math.round(Math.max(-150, Math.min(250, outcome.biasMs - 60)));
              setSettings({ latencyMs: latency });
              setTiming(`Done. The app now allows for a delay of ${latency + 60} milliseconds in hearing you.`);
            }}
          />
        </Row>
      </Card>

      <h2 className="mb-2 mt-8 os-title text-[1.6rem]">Seeing it</h2>
      <Card className="divide-y divide-os-line px-6">
        <Row title="Text size" text="Choose it from where you sit with the guitar.">
          <Segmented
            value={textSizeOf(settings)}
            onChange={(v) => setSettings({ textSize: v })}
            options={[
              { value: 0, label: 'Standard' },
              { value: 1, label: 'Large' },
              { value: 2, label: 'Largest' },
            ]}
          />
        </Row>
        {canSpeak() && (
          <Row title="Read aloud" text="The app says what to do and how it went, so your eyes can stay on your hands.">
            <Toggle
              label="Read aloud"
              value={settings.speak === true}
              onChange={(v) => {
                setSettings({ speak: v });
                if (v) speak(SAMPLE);
                else stopSpeaking();
              }}
            />
          </Row>
        )}
        <Row title="Chord shapes" text="Small chords take a finger or two on the thin strings. They can grow into the full ones as the lessons teach them, or stay as they are.">
          <Segmented
            value={shapeWay(profile.experience, settings.chordShapes)}
            onChange={(v: ShapeWay) => setSettings({ chordShapes: v })}
            options={[
              { value: 'grow', label: 'Growing' },
              { value: 'small', label: 'Small' },
              { value: 'full', label: 'Full' },
            ]}
          />
        </Row>
        <Row title="Left handed" text="Chord pictures drawn for a guitar held the other way round.">
          <Toggle label="Left handed" value={settings.leftHanded} onChange={(v) => setSettings({ leftHanded: v })} />
        </Row>
        <Row title="Light or dark" text="The band plays on a dark stage, unless you choose Light.">
          <Segmented
            value={settings.theme}
            onChange={(v: ThemeChoice) => setSettings({ theme: v })}
            options={[
              { value: 'auto', label: 'Auto' },
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
            ]}
          />
        </Row>
      </Card>

      <h2 className="mb-2 mt-8 os-title text-[1.6rem]">Hands on the guitar</h2>
      <Card className="space-y-3 px-6 py-5 text-[1.05rem] leading-relaxed text-os-muted">
        <p>
          <strong className="text-os-ink">The app moves on by itself.</strong> When it hears you get something right, the next step comes after a moment, and a miss sets up another try. Touch anywhere to hold it where it is.
        </p>
        <p>
          <strong className="text-os-ink">A strum starts things.</strong> Playing with the beat begins when you strum once, and a strum carries a session on from one part to the next.
        </p>
        <p>
          <strong className="text-os-ink">A foot pedal works too.</strong> A Bluetooth page turning pedal, the kind used for sheet music, does the next thing with its right pedal and goes back or repeats with its left. So do the arrow keys, space and return on a keyboard.
        </p>
      </Card>

      <h2 className="mb-2 mt-8 os-title text-[1.6rem]">Your progress</h2>
      <Card className="divide-y divide-os-line px-6">
        <Row title="Save a backup" text={native ? 'A copy also goes into the Files app each day you play, under Fretward.' : 'A file with all your progress, to keep or move to another device.'}>
          <Button size="sm" variant="soft" onClick={backup} icon={<Icon.Share size={16} />}>
            Save
          </Button>
        </Row>
        <Row title="Restore from a backup" text={restore ? `${restore.about} Everything here now will be replaced by it.` : (message ?? 'Replace your progress with a saved copy.')}>
          <>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                // Cleared, so the same file can be chosen again.
                e.target.value = '';
                if (!f) return;
                void f.text().then((t) => {
                  const data = readBackup(t);
                  if (!data) {
                    setRestore(null);
                    setMessage('That file is not a Fretward backup. Nothing was changed.');
                    return;
                  }
                  const lessons = Object.values(data.lessons ?? {}).filter((l) => l?.done).length;
                  const days = Object.keys(data.days ?? {}).length;
                  setRestore({ text: t, about: `This backup holds ${lessons} ${lessons === 1 ? 'lesson' : 'lessons'} done and ${days} ${days === 1 ? 'day' : 'days'} of playing.` });
                });
              }}
            />
            {restore ? (
              <div className="flex items-center gap-2">
                <Button size="sm" variant="ghost" onClick={() => setRestore(null)}>
                  Cancel
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => {
                    setMessage(importData(restore.text) ? 'Restored.' : 'That file could not be read. Nothing was changed.');
                    setRestore(null);
                  }}
                >
                  Yes, replace
                </Button>
              </div>
            ) : (
              <Button size="sm" variant="soft" onClick={() => fileRef.current?.click()}>
                Restore
              </Button>
            )}
          </>
        </Row>
        <Row title="Start again" text="Clear all progress. Your settings stay.">
          {confirmReset ? (
            <Button
              size="sm"
              variant="danger"
              onClick={() => {
                resetAll();
                // The recordings go too, not only the list of them.
                clearTakes();
                setConfirmReset(false);
              }}
            >
              Yes, clear it
            </Button>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => setConfirmReset(true)}>
              Clear progress
            </Button>
          )}
        </Row>
      </Card>

      <Card className="mt-8 divide-y divide-os-line px-6">
        {(
          [
            ['method', 'How the app teaches', 'Each choice, the studies behind it, and how strong the evidence is.'],
            ['credits', 'Who to thank', 'The people whose drums, bass, type and open data are in the app.'],
          ] as Array<[View, string, string]>
        ).map(([to, title, text]) => (
          <button key={to} onClick={() => onGo(to)} className="flex w-full items-center gap-4 py-5 text-left active:opacity-70">
            <span className="min-w-0 flex-1">
              <span className="block text-[1.15rem] font-semibold">{title}</span>
              <span className="block text-[1.05rem] text-os-muted">{text}</span>
            </span>
            <Icon.Right size={20} />
          </button>
        ))}
      </Card>
    </Page>
  );
}

// -------------------------------------------------------------------- credits

/** Who made the parts of the app that others gave, and the terms they gave them on. */
export function CreditsScreen({ onGo }: { onGo: (v: View) => void }) {
  const [full, setFull] = useState<string | null>(null);
  return (
    <Page
      title="Who to thank"
      right={
        <Button variant="soft" size="sm" onClick={() => onGo('settings')} icon={<Icon.Left size={16} />}>
          Settings
        </Button>
      }
    >
      <Card className="divide-y divide-os-line px-6">
        {CREDITS.map((c) => (
          <div key={c.what} className="py-5">
            <h2 className="os-title text-[1.45rem]">{c.what}</h2>
            <p className="os-selectable mt-1 text-[1.1rem] leading-relaxed">{c.who}</p>
            <p className="os-selectable mt-1 text-[1.05rem] text-os-muted">{c.terms}.</p>
          </div>
        ))}
      </Card>
      {full === null ? (
        <Button
          variant="soft"
          className="mt-6"
          onClick={() =>
            void fetch('/guitar/credits.txt')
              .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
              .then(setFull)
              .catch(() => setFull('The licences could not be opened just now.'))
          }
        >
          Read the licences in full
        </Button>
      ) : (
        <pre className="os-selectable mt-6 whitespace-pre-wrap rounded-3xl bg-os-surface p-6 text-[14px] leading-relaxed">{full}</pre>
      )}
    </Page>
  );
}

// --------------------------------------------------------------------- method

const STRENGTH: Record<Strength, { label: string; tone: 'ok' | 'accent' | 'hint' }> = {
  strong: { label: 'Strong evidence', tone: 'ok' },
  moderate: { label: 'Moderate evidence', tone: 'accent' },
  limited: { label: 'Limited evidence', tone: 'hint' },
};

export function MethodScreen({ onGo }: { onGo: (v: View) => void }) {
  return (
    <Page
      title="How the app teaches"
      subtitle="Every choice here comes from research on how people learn to play, or from long teaching practice where research is thin. The strength of each is given honestly."
      right={
        <Button variant="soft" size="sm" onClick={() => onGo('settings')} icon={<Icon.Left size={16} />}>
          Settings
        </Button>
      }
    >
      <div className="space-y-4">
        {PRINCIPLES.map((p) => (
          <Card key={p.title} className="p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="os-title text-[1.55rem]">{p.title}</h2>
              <Pill tone={STRENGTH[p.strength].tone}>{STRENGTH[p.strength].label}</Pill>
            </div>
            <p className="mt-2 text-[1.1rem] leading-relaxed">{p.what}</p>
            <p className="mt-2 text-[1rem] leading-relaxed text-os-muted">{p.evidence}</p>
            {p.sources.length > 0 && <p className="os-selectable mt-3 text-[13px] leading-relaxed text-os-faint">{p.sources.join('. ')}.</p>}
          </Card>
        ))}
      </div>
      <h2 className="mb-3 mt-10 os-title text-[1.9rem]">What the app leaves out, and why</h2>
      <div className="space-y-3">
        {NOT_USED.map((n) => (
          <Card key={n.title} className="p-5">
            <div className="text-[1.15rem] font-semibold">{n.title}</div>
            <p className="mt-1 text-[1rem] leading-relaxed text-os-muted">{n.why}</p>
          </Card>
        ))}
      </div>
    </Page>
  );
}

export { instrument };
