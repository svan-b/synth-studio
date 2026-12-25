'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { guitar } from '@/lib/guitar/audio/engine';
import { instrument } from '@/lib/guitar/audio/instrument';
import { getLesson, getSong, lessonUnlocked, songInfo } from '@/lib/guitar/content/catalog';
import { titleSaid } from '@/lib/guitar/content/spoken';
import { listener } from '@/lib/guitar/input/listen';
import { songProgress } from '@/lib/guitar/learn/coach';
import { currentSong, planDay, type Block } from '@/lib/guitar/learn/planner';
import { inSet, setWords } from '@/lib/guitar/learn/songbook';
import { pairOf } from '@/lib/guitar/learn/hands';
import { NEWS, daysPlayed, daysThisWeek, textSizeOf, useGuitar } from '@/lib/guitar/learn/store';
import { isNative, onWake, setReminder } from '@/lib/guitar/native/bridge';
import { dayKey } from '@/lib/guitar/util/emitter';
import Drill from './Drills';
import { useApplySettings, useListening, usePracticeTimer, useTheme, useToday, useWakeLock } from './hooks';
import LessonPlayer from './LessonPlayer';
import Onboarding, { PlanAhead, WhatsNew } from './Onboarding';
import { TodayScreen, headline } from './Home';
import { JamScreen } from './Jam';
import JamRoom from './JamRoom';
import { LearnScreen } from './Learn';
import { CreditsScreen, MethodScreen, SettingsScreen, type Activity, type View } from './Screens';
import { Poster, PosterTitle } from './Poster';
import { PrintedSleeve, SLEEVE_TILES } from './Sleeve';
import { YouScreen, ownSleeve } from './You';
import BandRoom from './BandRoom';
import BringSong from './BringSong';
import ConcertRoom, { ConcertPlan } from './Concert';
import LoopRoom from './LoopRoom';
import SongEditor from './SongEditor';
import { SongsScreen } from './Songbook';
import SongRoom from './SongRoom';
import { ActionBar, Said } from './Stage';
import Tuner from './Tuner';
import { Button, Icon, IconButton } from './ui';

const NAV: Array<{ view: View; label: string; icon: (p: { size?: number }) => JSX.Element }> = [
  { view: 'today', label: 'Today', icon: Icon.Today },
  { view: 'learn', label: 'Learn', icon: Icon.Learn },
  { view: 'songs', label: 'Songs', icon: Icon.Songs },
  { view: 'jam', label: 'Jam', icon: Icon.Guitar },
  { view: 'you', label: 'You', icon: Icon.Progress },
];

const REMINDER = 'A few minutes with your guitar? Your session is ready.';

/** Tuning up, as the first part of a session or on its own. */
function TuneActivity({ onClose }: { onClose: () => void }) {
  const logPractice = useGuitar((s) => s.logPractice);
  useWakeLock(true);
  usePracticeTimer((seconds, first) => logPractice(seconds, 0, first ? 1 : 0));
  return (
    <div className="absolute inset-0 z-40 flex flex-col bg-os-bg os-safe-top os-safe-bottom">
      <header className="flex h-16 shrink-0 items-center gap-2 px-3">
        <IconButton label="Close" onClick={onClose} className="h-14 w-14">
          <Icon.Close size={26} />
        </IconButton>
        <div className="min-w-0 flex-1 truncate os-title text-[1.5rem]">Tune up</div>
      </header>
      <div className="os-scroll min-h-0 flex-1">
        <div className="mx-auto flex min-h-full max-w-6xl flex-col justify-center px-7 py-3">
          <Tuner onDone={onClose} bar />
        </div>
      </div>
      <ActionBar primary={{ label: 'It is in tune', onClick: onClose, quiet: true }} />
    </div>
  );
}

function BlockActivity({ block, onClose: leave }: { block: Block; onClose: (paused?: boolean) => void }) {
  const onClose = useCallback(() => leave(), [leave]);
  if (block.kind === 'tune') return <TuneActivity onClose={onClose} />;
  // Where the day is too short for the whole of a lesson, a part of it is taken.
  if (block.kind === 'lesson') return <LessonPlayer lessonId={block.id} minutes={block.minutes < getLesson(block.id).minutes ? block.minutes : undefined} onClose={leave} />;
  if (block.kind === 'song') return <SongRoom songId={block.id} minutes={block.minutes} onClose={onClose} />;
  if (block.kind === 'band') return <BandRoom songId={block.id} set={block.set} minutes={block.minutes} onClose={onClose} />;
  if (block.kind === 'jam') return <JamRoom start="listen" onClose={onClose} />;
  if (block.kind === 'concert') return <ConcertRoom set={block.set} onClose={onClose} />;
  return <Drill kind={block.id} onClose={onClose} />;
}

type Snapshot = ReturnType<typeof useGuitar.getState>;

/** What a session changed, as a short list for the screen that closes it. */
function recap(before: Snapshot, parts: Block[]): Array<[string, string]> {
  const now = useGuitar.getState();
  const today = dayKey();
  const rows: Array<[string, string]> = [];
  const minutes = Math.round((now.days[today]?.seconds ?? 0) / 60);
  if (minutes > 0) rows.push(['At the guitar today', minutes === 1 ? '1 minute' : `${minutes} minutes`]);
  for (const b of parts) {
    if (b.kind === 'lesson' && now.lessons[b.id]?.done && !before.lessons[b.id]?.done) rows.push(['New lesson', getLesson(b.id).title]);
    else if (b.kind === 'lesson' && (now.lessons[b.id]?.step ?? 0) > (before.lessons[b.id]?.step ?? 0)) rows.push(['Part of a lesson', getLesson(b.id).title]);
    if (b.kind === 'concert' && now.concerts.length > before.concerts.length) rows.push(['Your concert', 'Played, start to finish']);
    if (b.kind === 'jam' && now.drills.jam !== before.drills.jam) rows.push(['Jam', 'With the band']);
  }
  const seen = new Set<string>();
  for (const b of parts) {
    if (b.kind !== 'song' || seen.has(b.id)) continue;
    seen.add(b.id);
    const info = songInfo(b.id);
    const was = before.songs[b.id];
    const is = now.songs[b.id];
    if (!is) continue;
    // Only what was played in this session is spoken for.
    const played = is.lastOn === today && (was?.lastOn !== today || is.tasksToday > (was?.tasksToday ?? 0));
    if (!played) continue;
    if (is.learned && !was?.learned) rows.push([info.title, 'Learned']);
    else if (is.learned) rows.push([info.title, 'Still in your fingers']);
    else {
      const from = Math.round(songProgress(info, was) * 100);
      const to = Math.round(songProgress(info, is) * 100);
      if (to > from) rows.push([info.title, `${from} to ${to} percent learned`]);
    }
  }
  // What was played with the band, in the order it was planned, and any song that became theirs that way.
  const withBand = Array.from(new Set(parts.flatMap((b) => (b.kind === 'band' ? (b.set ?? [b.id]) : [])))).filter((id) => (now.plays[id]?.times ?? 0) > (before.plays[id]?.times ?? 0));
  if (withBand.length > 0) rows.push(['With the band', setWords(withBand)]);
  for (const id of withBand) {
    const known = (s: Snapshot) => inSet(id, s.songs, s.plays, s.speeds);
    if (known(now) && !known(before) && now.songs[id]?.learned !== true) rows.push([songInfo(id).title, 'On your set list']);
  }
  for (const [key, rec] of Object.entries(now.changes)) {
    const old = before.changes[key]?.best ?? 0;
    if (rec.best > old && old > 0) {
      const [a, b] = pairOf(key).chords;
      rows.push([`${a} and ${b} changes`, `New best, ${rec.best} in a minute`]);
    }
  }
  const week = daysThisWeek(now.days).filter(Boolean).length;
  if (week >= 2) rows.push(['Days played this week', String(week)]);
  return rows;
}

/** The plan as it stands at this moment, or a day from now. */
function dayNow(ahead = 0) {
  const s = useGuitar.getState();
  return planDay({ minutes: s.profile.minutes, lessons: s.lessons, songs: s.songs, cards: s.cards, days: s.days, drills: s.drills, picked: s.picked, plays: s.plays, speeds: s.speeds, concert: s.concert, now: new Date(Date.now() + ahead * 86400000) });
}

/** What tomorrow's session holds, to give the next visit something to come back to. */
function tomorrow(): string | null {
  const day = dayNow(1);
  if (day.blocks.some((b) => b.kind === 'concert')) return 'Tomorrow is your concert.';
  const first = day.blocks.find((b) => b.kind === 'lesson') ?? day.blocks.find((b) => b.kind === 'song') ?? day.blocks.find((b) => b.kind === 'band');
  if (!first) return null;
  if (first.kind === 'lesson') return `Tomorrow brings a new lesson, ${first.title}.`;
  const then = day.comesIn === 1 ? ', and a new lesson comes the time after' : '';
  return first.kind === 'band' && first.set ? `Tomorrow there is a set to play, ${setWords(first.set)}${then}.` : `Tomorrow carries on with ${first.title}${then}.`;
}

/** The sleeve that stands for a part of a session: its song's, or one of its own. */
function sleeveOf(b: Block): string {
  if (b.kind === 'jam') return 'open-road';
  return b.kind === 'lesson' || b.kind === 'song' || b.kind === 'band' || b.kind === 'concert' ? headline([b]) : `part ${b.kind} ${b.id}`;
}

/** What a part of the session is called when its name is said aloud. */
function partSaid(b: Block): string {
  return (b.kind === 'song' || b.kind === 'band') && b.title === getSong(b.id).title ? titleSaid(b.id) : b.title;
}

/** The learner's own sleeve with today's tile just printed. */
function DaySleeve() {
  const own = ownSleeve(useGuitar((s) => daysPlayed(s.days)));
  // It is shown as it was yesterday, and then with today on it.
  const [tiles, setTiles] = useState(Math.max(0, own.tiles - 1));
  useEffect(() => {
    const t = setTimeout(() => setTiles(own.tiles), 700);
    return () => clearTimeout(t);
  }, [own.tiles]);
  return (
    <div className="shrink-0 text-center">
      <PrintedSleeve id={own.id} done={tiles / SLEEVE_TILES} className="w-[min(24rem,44vh)]" />
      <p className="mt-4 text-[1.15rem] text-os-muted">{own.tiles === SLEEVE_TILES ? 'Your sleeve is finished. A new one starts next time.' : `Your sleeve, day ${own.tiles} of ${SLEEVE_TILES}`}</p>
    </div>
  );
}

/** Runs the parts of a daily session one after another. */
function SessionRunner({ blocks: planned, from = 0, opened: openedBefore = 0, onClose }: { blocks: Block[]; from?: number; opened?: number; onClose: () => void }) {
  // The parts can grow: when a song is learned with time to spare, the next song takes the rest of it.
  const [blocks, setBlocks] = useState(planned);
  const [index, setIndex] = useState(() => Math.max(0, Math.min(from, planned.length - 1)));
  // The tune up needs no introduction: the session opens straight onto it.
  const [between, setBetween] = useState(from > 0 || planned[0]?.kind !== 'tune');
  const finishSession = useGuitar((s) => s.finishSession);
  const setSessionAt = useGuitar((s) => s.setSessionAt);
  const lessons = useGuitar((s) => s.lessons);
  // The day the session was begun, and how many of its parts were opened and not skipped. Tuning up does not
  // count: a session is something played, and tuning alone is not that.
  const startDay = useRef(dayKey());
  const opened = useRef(openedBefore);
  // The screen stays awake between parts too: this is where the learner rests with the guitar on their lap.
  useWakeLock(true);
  const done = index >= blocks.length;
  const marked = useRef(false);
  const before = useRef(useGuitar.getState());
  const blockStarted = useRef(performance.now());
  // Each part is closed once. A second call for the same part, from a timer and a tap together, is ignored.
  const closed = useRef(false);
  const [summary, setSummary] = useState<{ rows: Array<[string, string]>; next: string | null } | null>(null);

  // The place is kept as it moves, so a session left part way, or cut off, picks up there later today.
  useEffect(() => {
    if (!done) setSessionAt({ day: startDay.current, blocks, index, opened: opened.current });
  }, [blocks, done, index, setSessionAt]);

  useEffect(() => {
    if (done && !marked.current) {
      marked.current = true;
      // A session counts as done when some of it was played, on the day it was begun. One with every part
      // skipped, or one left open overnight and ended the next day, just closes: that day is still to play.
      if (opened.current === 0 || dayKey() !== startDay.current) {
        setSessionAt(null);
        onClose();
        return;
      }
      finishSession();
      instrument.chime();
      setSummary({ rows: recap(before.current, blocks), next: tomorrow() });
    }
  }, [blocks, done, finishSession, onClose, setSessionAt]);

  const start = useCallback(() => {
    blockStarted.current = performance.now();
    closed.current = false;
    if (blocks[index]?.kind !== 'tune') opened.current += 1;
    setSessionAt({ day: startDay.current, blocks, index, opened: opened.current });
    setBetween(false);
  }, [blocks, index, setSessionAt]);
  /** Leave a part out and look at the next. */
  const skipPart = useCallback(() => {
    setBlocks((list) => list.map((b, i) => (i === index ? { ...b, skipped: true } : b)));
    setIndex((i) => i + 1);
  }, [index]);
  // A lesson that follows on from one not yet done cannot be reached by skipping the one before it.
  const after = blocks[index + 1];
  const canSkip = !after || after.kind !== 'lesson' || lessonUnlocked(after.id, (id) => lessons[id]?.done === true);
  // Inside the iPad app the microphone is already open here, so a strum can carry the session on.
  const { status: hearing } = useListening(true);

  const afterBlock = useCallback((paused?: boolean) => {
    if (closed.current) return;
    closed.current = true;
    // A lesson closed part way is not finished, unless the part set aside for today is done. The session stays on it, so it
    // can be picked up again or the session stopped. A concert left before the bow is still to be played.
    const block = blocks[index];
    const state = useGuitar.getState();
    const unfinished = (block?.kind === 'lesson' && state.lessons[block.id]?.done !== true && paused !== true) || (block?.kind === 'concert' && state.concert !== null);
    if (!unfinished) {
      const used = (performance.now() - blockStarted.current) / 60000;
      const left = block?.kind === 'song' ? Math.floor(block.minutes - used) : 0;
      const justLearned = block?.kind === 'song' && state.songs[block.id]?.learned === true && before.current.songs[block.id]?.learned !== true;
      const nextSong = justLearned && left >= 3 ? currentSong(state.lessons, state.songs, state.plays, state.speeds) : null;
      if (nextSong && !blocks.some((b) => b.kind === 'song' && b.id === nextSong)) {
        const extra: Block = { kind: 'song', id: nextSong, minutes: left, title: songInfo(nextSong).title, detail: 'There is time left, so on to the next song' };
        setBlocks((list) => [...list.slice(0, index + 1), extra, ...list.slice(index + 1)]);
      }
      setIndex((i) => i + 1);
    }
    setBetween(true);
  }, [blocks, index]);

  if (!done && !between) return <BlockActivity key={index} block={blocks[index]} onClose={afterBlock} />;

  return (
    <div className="absolute inset-0 z-40 flex flex-col bg-os-bg os-safe-top os-safe-bottom">
      {done ? (
        <>
          <Said line="That was today. What you worked on keeps settling after you stop." />
          <div className="flex min-h-0 flex-1 items-center justify-center gap-14 px-12 portrait:flex-col portrait:gap-9">
            {/* Today's tile goes onto the sleeve they are printing for themselves, a day at a time. */}
            <DaySleeve />
            <div className="os-fade-up min-w-0 max-w-xl flex-1 portrait:w-full portrait:flex-none">
              <h2 className="os-poster text-[4.4rem]">That was today</h2>
              {summary && summary.rows.length > 0 && (
                <dl className="mt-6 w-full divide-y divide-os-line text-left text-[1.3rem]">
                  {summary.rows.map(([label, value]) => (
                    <div key={`${label}-${value}`} className="flex items-baseline justify-between gap-6 py-3">
                      <dt className="text-os-muted">{label}</dt>
                      <dd className="text-right font-semibold text-os-ink">{value}</dd>
                    </div>
                  ))}
                </dl>
              )}
              <p className="mt-5 text-[1.3rem] leading-snug text-os-muted">
                What you worked on keeps settling after you stop. {summary?.next ?? 'Come back tomorrow.'}
              </p>
            </div>
          </div>
          <ActionBar primary={{ label: 'Finish', onClick: onClose }} />
        </>
      ) : (
        <>
          <Said line={[`${index === 0 ? 'First' : 'Next'}, ${partSaid(blocks[index])}.`]} />
          <Poster
            songId={sleeveOf(blocks[index])}
            className="min-h-0 flex-1"
            art="portrait:h-[52%]"
            top={
              <span className="flex items-center gap-4">
                {index === 0 ? 'First' : 'Next'}, part {index + 1} of {blocks.length}
                <span className="flex items-center gap-1.5" aria-hidden>
                  {blocks.map((b, i) => (
                    <span key={i} className={`h-3 rounded-full bg-current ${i === index ? 'w-9' : i < index && !b.skipped ? 'w-3' : 'w-3 opacity-30'}`} />
                  ))}
                </span>
              </span>
            }
          >
            <PosterTitle>{blocks[index].title}</PosterTitle>
            <p className="mt-4 text-[1.5rem] font-medium leading-snug">
              {blocks[index].detail.replace(/[.\s]+$/, '')}. About {blocks[index].minutes} {blocks[index].minutes === 1 ? 'minute' : 'minutes'}.
            </p>
          </Poster>
          {/* The place to rest between parts. A strum carries on, so the hands can stay where they are. */}
          <ActionBar
            extras={[{ label: 'Stop for today', onClick: onClose }]}
            skip={canSkip ? { label: 'Skip this part', onClick: skipPart } : null}
            primary={{ label: index === 0 ? 'Start' : 'Continue', onClick: start, strum: hearing.state === 'listening' }}
          />
        </>
      )}
    </div>
  );
}

function NavButton({ label, icon: I, active, onClick, className }: { label: string; icon: (p: { size?: number }) => JSX.Element; active: boolean; onClick: () => void; className?: string }) {
  return (
    <button onClick={onClick} aria-current={active ? 'page' : undefined} className={`flex flex-1 flex-col items-center justify-center gap-1 text-[15px] font-semibold transition-colors landscape:max-h-[88px] ${active ? 'text-os-ink' : 'text-os-muted'} ${className ?? ''}`}>
      <span className={`flex h-11 w-16 items-center justify-center rounded-full transition-colors ${active ? 'bg-os-ink text-os-bg' : ''}`}>
        <I size={26} />
      </span>
      {label}
    </button>
  );
}

export default function App() {
  const theme = useTheme();
  const onboarded = useGuitar((s) => s.profile.onboarded);
  const textSize = useGuitar((s) => textSizeOf(s.settings));
  const reminder = useGuitar((s) => s.settings.reminder);
  const playAt = useGuitar((s) => s.profile.playAt);
  const today = useToday();
  const playedToday = useGuitar((s) => (s.days[today]?.seconds ?? 0) >= 60);
  const planAsked = useGuitar((s) => s.profile.planAsked);
  const news = useGuitar((s) => s.profile.news);
  const [view, setView] = useState<View>('today');
  const [activity, setActivity] = useState<Activity | null>(null);
  // A song just kept in the editor, to open on the Songs screen so it is never lost from sight.
  const [songToShow, setSongToShow] = useState<string | null>(null);
  useApplySettings();

  // Browsers only let sound start in answer to a deliberate action. On a touch
  // screen that means lifting the finger, not putting it down, so every tap
  // wakes the sound if it is asleep.
  useEffect(() => {
    const wake = () => void guitar.unlock();
    const events = ['pointerup', 'touchend', 'click', 'keydown'] as const;
    events.forEach((e) => window.addEventListener(e, wake, true));
    return () => events.forEach((e) => window.removeEventListener(e, wake, true));
  }, []);

  // The iPad app may start its sound without a tap, so it is ready before the
  // first strum, and again each time the app comes back to the front. The
  // microphone comes back too, if the iPad took it away while the app was away.
  useEffect(() => {
    const back = () => {
      void guitar.unlock();
      // The iPad hands the microphone back a moment after the app returns.
      setTimeout(() => listener.revive(), 700);
    };
    if (isNative()) {
      void guitar.unlock();
      onWake(back);
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') back();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  // The reminder at the time to play is set again whenever it could have
  // changed, so it never comes on a day that has been played already.
  useEffect(() => {
    if (!isNative() || !onboarded) return;
    // With no time to play there is nothing to remind at, so any reminders set before are taken off.
    if (!playAt) {
      setReminder(false, 0, 0, playedToday, REMINDER);
      return;
    }
    const [h, m] = playAt.split(':').map(Number);
    setReminder(reminder, h, m, playedToday, REMINDER);
  }, [onboarded, playAt, playedToday, reminder]);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.search.includes('osdebug')) {
      // For checks on a computer: have the microphone step aside for the app's own sound, as it does on an iPad.
      if (window.location.search.includes('osaside')) listener.forceAside = true;
      listener.slowToOpen = Number(new URLSearchParams(window.location.search).get('osslow')) || 0;
      // Development tools, loaded only when asked for in the address.
      void Promise.all([import('@/lib/guitar/dev/robot'), import('@/lib/guitar/content/catalog'), import('@/lib/guitar/engine/follow'), import('@/lib/guitar/input/bus'), import('@/lib/guitar/audio/band'), import('@/lib/guitar/audio/speech')]).then(
        ([robot, catalog, follow, bus, { bandBus }, voice]) => {
          (window as unknown as { __os: unknown }).__os = { guitar, listener, store: useGuitar, robot, catalog, follow, bus, bandBus, voice, planDay, go: setActivity, view: setView, song: setSongToShow };
        },
      );
    }
  }, []);

  // Keep the app on the device, so it opens without a connection.
  useEffect(() => {
    // The iPad app carries its files inside it, so it has no need of this.
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator) || isNative()) return;
    navigator.serviceWorker.register('/guitar-sw.js', { scope: '/guitar' }).catch(() => undefined);
  }, []);

  const close = useCallback(() => setActivity(null), []);

  const behind = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // While the welcome screens are up, what lies behind them cannot be reached.
    behind.current?.toggleAttribute('inert', !onboarded);
    if (onboarded) behind.current?.removeAttribute('aria-hidden');
    else behind.current?.setAttribute('aria-hidden', 'true');
  }, [onboarded]);

  return (
    <div className="os-root" data-theme={theme} data-size={textSize}>
      <div ref={behind} className="flex h-full landscape:flex-row portrait:flex-col-reverse">
        <nav
          className="flex shrink-0 bg-os-surface landscape:w-[96px] landscape:flex-col landscape:pb-4 landscape:pt-5 portrait:h-[82px] portrait:px-2 os-safe-bottom"
          aria-label="Main"
        >
          {NAV.map((item) => {
            const active = view === item.view || (item.view === 'you' && (view === 'settings' || view === 'method' || view === 'credits'));
            return <NavButton key={item.view} label={item.label} icon={item.icon} active={active} onClick={() => setView(item.view)} />;
          })}
          {/* Not a place to go but a thing to pick up, so it is there from everywhere. */}
          <NavButton label="Tuner" icon={Icon.Tuner} active={false} onClick={() => setActivity({ kind: 'tune' })} className="landscape:mt-auto" />
        </nav>
        <main className="min-h-0 min-w-0 flex-1 os-safe-top">
          {view === 'today' && <TodayScreen onStart={setActivity} onGo={setView} />}
          {view === 'learn' && <LearnScreen onStart={setActivity} />}
          {view === 'songs' && <SongsScreen onStart={setActivity} show={songToShow} onShown={() => setSongToShow(null)} />}
          {view === 'jam' && <JamScreen onStart={setActivity} />}
          {view === 'you' && <YouScreen onGo={setView} />}
          {view === 'settings' && <SettingsScreen onGo={setView} />}
          {view === 'method' && <MethodScreen onGo={setView} />}
          {view === 'credits' && <CreditsScreen onGo={setView} />}
        </main>
      </div>

      {activity?.kind === 'lesson' && <LessonPlayer lessonId={activity.id} onClose={close} />}
      {activity?.kind === 'song' && <SongRoom songId={activity.id} minutes={activity.minutes} onClose={close} />}
      {activity?.kind === 'drill' && <Drill kind={activity.id} onClose={close} />}
      {activity?.kind === 'tune' && <TuneActivity onClose={close} />}
      {activity?.kind === 'session' && <SessionRunner blocks={activity.blocks} from={activity.from} opened={activity.opened} onClose={close} />}
      {activity?.kind === 'loop' && <LoopRoom key={activity.id} songId={activity.id} onClose={close} />}
      {activity?.kind === 'band' && <BandRoom key={activity.id} songId={activity.id} set={activity.set} onClose={close} />}
      {activity?.kind === 'jam' && <JamRoom key={activity.start} start={activity.start} onClose={close} />}
      {activity?.kind === 'concert' && (activity.set ? <ConcertRoom set={activity.set} onClose={close} onPlan={() => setActivity({ kind: 'concert' })} /> : <ConcertPlan onClose={close} />)}
      {activity?.kind === 'bring' && <BringSong onClose={close} onKept={(id) => setActivity({ kind: 'band', id })} />}
      {activity?.kind === 'edit' && (
        <SongEditor
          key={activity.id ?? 'new'}
          id={activity.id}
          kind={activity.as}
          onClose={(saved) => {
            setActivity(null);
            if (saved) {
              setView('songs');
              setSongToShow(saved);
            }
          }}
        />
      )}
      {!onboarded && (
        <Onboarding
          // From the welcome straight into playing. The page of the day can wait until there is a day behind them.
          onDone={() => {
            setView('today');
            setActivity({ kind: 'session', blocks: dayNow().blocks });
          }}
        />
      )}
      {onboarded && news !== NEWS && activity === null ? (
        <WhatsNew onDone={() => setView('today')} />
      ) : (
        onboarded && planAsked === false && playedToday && activity === null && <PlanAhead onDone={() => setView('today')} />
      )}
    </div>
  );
}
