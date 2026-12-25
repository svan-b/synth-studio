'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { jukebox } from '@/lib/piano/audio/jukebox';
import { allPieces, allStages, coursePieces, entryOf, getLesson, getPiece, lessonOrder, pieceInfo } from '@/lib/piano/content/catalog';
import { NOT_USED, PRINCIPLES, type Strength } from '@/lib/piano/content/method';
import type { FlowResult } from '@/lib/piano/engine/flow';
import { inWords, standing } from '@/lib/piano/learn/coach';
import { CHORD_LEVELS, EAR_LEVELS, RHYTHM_LEVELS, SIGHT_LEVELS, TECH_LEVELS } from '@/lib/piano/learn/generators';
import { milestones } from '@/lib/piano/learn/milestones';
import { markKnownThrough, undoKnown } from '@/lib/piano/learn/placement';
import {
  DRILL_LESSON,
  currentSong,
  dueReadingCards,
  introducedPieces,
  openDrills,
  planDay,
  planMinutes,
  skippedPieces,
  type Block,
  type DrillKind,
} from '@/lib/piano/learn/planner';
import { COURSE, daysThisWeek, exportData, totalMinutes, usePiano, type Recording, type SessionBase } from '@/lib/piano/learn/store';
import { describeBackup, readBackup } from '@/lib/piano/learn/backup';
import { isNative, shareFile } from '@/lib/piano/native/bridge';
import { parseScore } from '@/lib/piano/music/score';
import { dayKey, noonOf } from '@/lib/piano/util/emitter';
import { CreditsText, PrivacyText } from './About';
import ConnectionPanel, { ConnectionChip } from './Connection';
import EndKeys from './EndKeys';
import { useHints, useInputMode, useJukebox, usePlaysAlong, useRemote, useSound, useToday } from './hooks';
import OpenMusic from './OpenMusic';
import PlaySurface from './PlaySurface';
import { PieceGrid, Shelves, YourSong } from './Songbook';
import { Button, Card, Group, Icon, Mark, Pill, Row, Segmented, Sheet, Tile, Toggle } from './ui';

export type View = 'today' | 'learn' | 'pieces' | 'train' | 'progress' | 'settings' | 'method';

export type Activity =
  | { kind: 'lesson'; id: string }
  | { kind: 'piece'; id: string; minutes?: number }
  | { kind: 'drill'; id: DrillKind }
  | {
      kind: 'session';
      blocks: Block[];
      /** The part to begin at, when a session is picked up again. */
      from?: number;
      /** Parts that were passed over before it was stopped. */
      skipped?: number[];
      /** How things stood when it began, kept so the closing account covers the whole of it. */
      base?: SessionBase;
    };

function Page({ title, subtitle, right, children }: { title: string; subtitle?: string; right?: ReactNode; children: ReactNode }) {
  return (
    <div className="mc-scroll mc-page h-full">
      <div className="mx-auto w-full max-w-5xl px-8 pb-16 pt-8">
        <div className="mb-7 flex items-end justify-between gap-4">
          <div>
            <h1 className="font-mc-serif text-[3rem] leading-none">{title}</h1>
            {subtitle && <p className="mt-2.5 text-[1.2rem] text-mc-muted">{subtitle}</p>}
          </div>
          {right}
        </div>
        {children}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ today

export function TodayScreen({
  onStart,
  onGo,
  front = true,
}: {
  onStart: (a: Activity) => void;
  onGo: (v: View) => void;
  /** Nothing is open in front of this page. Only then do the piano's keys act on it. */
  front?: boolean;
}) {
  const profile = usePiano((s) => s.profile);
  const lessons = usePiano((s) => s.lessons);
  const pieces = usePiano((s) => s.pieces);
  const cards = usePiano((s) => s.cards);
  const days = usePiano((s) => s.days);
  const sessionDoneOn = usePiano((s) => s.sessionDoneOn);
  const saved = usePiano((s) => s.session);
  const drills = usePiano((s) => s.drills);
  const recordings = usePiano((s) => s.recordings);
  const sound = useSound();
  const hints = useHints();
  const now = useJukebox();
  const mode = useInputMode();
  const along = usePlaysAlong();
  // Kept current, so a page left open overnight shows the new day in the morning.
  const today = useToday();
  const doneToday = sessionDoneOn === today;
  const day = useMemo(
    () => planDay({ minutes: profile.minutes, lessons, pieces, cards, days, drills, song: profile.song, along, again: doneToday, now: new Date() }),
    // `today` is a dependency so that the plan is made again when the day turns.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [profile.minutes, profile.song, lessons, pieces, cards, days, drills, along, doneToday, today],
  );
  const plan = day.blocks;
  const date = noonOf(today).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const firstTime = Object.keys(lessons).length === 0 && Object.keys(days).length === 0;
  // The next lesson, for a learner who wants more than the day's plan holds, with the reason it is not in the plan.
  const upNext = day.upNext;
  // Not on the first day back after a while, which is one piece and nothing else.
  const offerLesson = upNext !== undefined && day.held !== null && day.held !== 'away' && !firstTime;
  // A session begun today is picked up where it stopped, with the parts it had then.
  const resume = useMemo(() => {
    if (!saved || saved.on !== today || doneToday) return null;
    const blocks = saved.blocks as Block[];
    let at = saved.index;
    // A lesson finished some other way since then is behind us.
    while (at < blocks.length && blocks[at].kind === 'lesson' && lessons[blocks[at].id]?.done) at++;
    return at < blocks.length ? { blocks, at, skipped: saved.skipped ?? [], base: saved.base } : null;
  }, [doneToday, lessons, saved, today]);
  const parts = resume?.blocks ?? plan;
  const at = resume?.at ?? 0;
  const next: Block | undefined = parts[at];
  /** How far a lesson has got, when it was left part way. */
  const stepOf = (id: string) => (lessons[id]?.done && !lessons[id]?.skipped ? 0 : (lessons[id]?.step ?? 0));
  const leftAt = (id: string) => `Left at step ${stepOf(id) + 1} of ${getLesson(id).steps.length}`;
  const partDetail = (b: Block) => {
    const step = b.kind === 'lesson' ? stepOf(b.id) : 0;
    return step > 0 ? leftAt(b.id) : b.detail;
  };
  const begin = useCallback(() => {
    if (parts.length > 0) onStart({ kind: 'session', blocks: parts, from: at, skipped: resume?.skipped, base: resume?.base });
  }, [at, onStart, parts, resume]);
  // The top key starts the day from the piano. It does so only while this page is in front, and
  // not once the day is done: extra practice is asked for with a tap.
  useRemote({ primary: begin }, front && parts.length > 0 && !doneToday);
  // A session that was begun, or whose first part is a lesson left part way, is carried on, not started.
  const begun = at > 0 || (next?.kind === 'lesson' && stepOf(next.id) > 0);
  const left = planMinutes(parts.slice(at));
  // Lessons opened from the course and left part way, which the day's parts would not lead back to.
  const halfway = lessonOrder().filter((id) => stepOf(id) > 0 && !parts.some((b) => b.kind === 'lesson' && b.id === id));
  const alone = (b: Block) => {
    if (b.kind === 'choose') onGo('pieces');
    else onStart(b.kind === 'lesson' ? { kind: 'lesson', id: b.id } : b.kind === 'piece' ? { kind: 'piece', id: b.id, minutes: b.minutes } : { kind: 'drill', id: b.id });
  };
  /** A lesson of the day's parts that was finished some other way, as from the course. It is done all the same. */
  const doneElsewhere = (b: Block) => b.kind === 'lesson' && lessons[b.id]?.done === true && lessons[b.id]?.skipped !== true;
  /**
   * A tap on a part of the day's session. The list is the session's own, so a part done from here
   * counts for the session: the part tapped is taken now, and the session carries on from it with
   * the others in their order. A part already done is opened by itself, to go over again.
   */
  const open = (i: number) => {
    const b = parts[i];
    const passedOver = resume?.skipped ?? [];
    if (doneToday || doneElsewhere(b)) return alone(b);
    if (i === at) return begin();
    if (i > at) {
      const blocks = [...parts.slice(0, at), b, ...parts.slice(at, i), ...parts.slice(i + 1)];
      return onStart({ kind: 'session', blocks, from: at, skipped: passedOver, base: resume?.base });
    }
    if (passedOver.includes(i)) {
      // Passed over before, and wanted after all. It comes next, and is no longer counted as passed over.
      const blocks = [...parts.slice(0, i), ...parts.slice(i + 1, at), b, ...parts.slice(at)];
      const skipped = passedOver.filter((j) => j !== i).map((j) => (j > i ? j - 1 : j));
      return onStart({ kind: 'session', blocks, from: at - 1, skipped, base: resume?.base });
    }
    alone(b);
  };

  // What the day is about: the learner's own song, or the piece their lessons brought them. Without either, what comes first.
  const main = parts.find((b) => b.kind === 'piece' && b.id === day.piece);
  const over = doneToday || !next;
  // What Begin opens is named large, and the list is of the rest, so that nothing is said twice.
  const rest = parts.map((b, i) => ({ b, i })).filter(({ i }) => over || i !== at);
  const text = over
    ? 'Come back tomorrow'
    : firstTime && parts.length > 1
      ? `Three notes to begin with, then ${parts.some((b) => b.kind === 'lesson' && b !== next) ? 'a melody by Beethoven' : 'a piece you choose yourself'}`
      : `${partDetail(next)}${rest.length > 0 ? '' : `. About ${next.minutes} minutes`}`;
  // The last time they played it, to be heard before it begins, or once the day is done.
  const heard = over ? main : next?.kind === 'piece' ? next : undefined;
  const last = heard ? (recordings[heard.id]?.latest ?? recordings[heard.id]?.first) : undefined;
  const song = profile.song && currentSong(profile.song, pieces) === null ? entryOf(profile.song) : undefined;
  const chooses = currentSong(profile.song, pieces) === null && !parts.some((b) => b.kind === 'choose');

  return (
    // The piano is spoken of only while it is not connected.
    <Page title={greeting()} subtitle={date} right={mode === 'midi' ? undefined : <ConnectionChip onClick={() => onGo('settings')} />}>
      {sound?.route === 'bluetooth' && (
        <button onClick={() => onGo('settings')} className="mb-5 flex w-full items-center gap-4 rounded-2xl bg-mc-hint/10 px-6 py-4 text-left text-[1.15rem] font-semibold leading-snug text-mc-hint-ink active:opacity-60">
          <span className="flex-1">The iPad&apos;s sound goes over Bluetooth, so it comes late</span>
          <Icon.Right size={22} className="shrink-0" />
        </button>
      )}
      <div className={`grid items-start gap-5 ${firstTime ? '' : 'lg:grid-cols-[minmax(0,1fr)_20rem]'}`}>
        {/* One thing to do, said large enough to read from the bench: the music the day is about, and the button that starts it. */}
        <Card className="px-7 pb-6 pt-7">
          <h2 className="font-mc-serif text-[2.8rem] leading-[1.1]">{over ? 'Today is done' : next.title}</h2>
          <p className="mt-2 text-[1.3rem] leading-snug text-mc-muted">{text}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            {parts.length > 0 && (
              <Button
                size="lg"
                variant={doneToday ? 'soft' : 'primary'}
                className="min-w-[16rem] flex-1"
                onClick={begin}
                icon={<Icon.Play size={22} />}
                // The session starts from the piano: sit down, press the top key, play.
                hint={doneToday ? undefined : hints.top}
              >
                {doneToday ? 'Practise some more' : begun ? 'Carry on' : 'Begin'}
              </Button>
            )}
            {heard && last && (
              <Button size="lg" variant="soft" onClick={() => jukebox.take(`last:${heard.id}`, last.take, heard.id)} icon={now ? <Icon.Stop size={20} /> : <Icon.Ear size={22} />}>
                {now ? 'Stop' : doneToday ? 'Hear yourself' : 'Hear last time'}
              </Button>
            )}
          </div>
          {rest.length > 0 && (
            <div className="mb-2.5 mt-7 flex items-baseline justify-between gap-4 text-[1.15rem] text-mc-muted">
              <span>{over ? 'Extra practice' : at > 0 ? 'Also today' : 'Then'}</span>
              <span>{at > 0 && !over ? `About ${count(left, 'minute', 'minutes')} left` : `About ${planMinutes(parts)} minutes in all`}</span>
            </div>
          )}
          <ol className="space-y-2">
            {rest.map(({ b, i }) => {
              const behind = !over && i < at;
              // A part that was passed over is behind, and it is not done.
              const passed = behind && (resume?.skipped ?? []).includes(i);
              const finished = (behind && !passed) || (!over && doneElsewhere(b));
              return (
                <li key={`${b.kind}-${b.id}-${i}`}>
                  <Tile
                    inside
                    mark={<Mark tone={finished ? 'ok' : 'plain'}>{finished ? <Icon.Check size={24} /> : partIcon(b)}</Mark>}
                    title={b.title}
                    text={passed ? 'Passed over' : finished ? 'Done' : partDetail(b)}
                    right={finished || passed ? undefined : `${b.minutes} min`}
                    quiet={behind}
                    onClick={() => open(i)}
                  />
                </li>
              );
            })}
          </ol>
        </Card>
        {!firstTime && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
            <Week today={today} />
            {halfway.slice(0, 2).map((id) => (
              <Tile key={id} mark={<Mark><Icon.Learn size={24} /></Mark>} title={getLesson(id).title} text={leftAt(id)} onClick={() => onStart({ kind: 'lesson', id })} />
            ))}
            {offerLesson && upNext && (
              <Tile
                mark={<Mark><Icon.Learn size={24} /></Mark>}
                title={getLesson(upNext).title}
                text={
                  day.held === 'pieces'
                    ? `Next lesson, after ${inWords(day.toLearn)} more ${day.toLearn === 1 ? 'piece' : 'pieces'}`
                    : day.held === 'turn'
                      ? 'Next lesson, on another day'
                      : 'Next lesson, tomorrow or now'
                }
                onClick={() => onStart({ kind: 'lesson', id: upNext })}
              />
            )}
            {chooses && (
              <Tile
                mark={<Mark><Icon.Pieces size={24} /></Mark>}
                title={song ? `${song.title} is yours` : 'Choose a song'}
                text={song ? 'What comes next?' : 'It opens every session'}
                onClick={() => onGo('pieces')}
              />
            )}
          </div>
        )}
      </div>
    </Page>
  );
}

function greeting(): string {
  const hour = new Date().getHours();
  return hour >= 5 && hour < 12 ? 'Good morning' : hour >= 12 && hour < 18 ? 'Good afternoon' : 'Good evening';
}

const DRILL_ICON: Record<DrillKind, (p: { size?: number }) => ReactNode> = {
  reading: Icon.Eye,
  ear: Icon.Ear,
  rhythm: Icon.Pulse,
  sight: Icon.Train,
  technique: Icon.Steps,
  chords: Icon.Chord,
};

function partIcon(b: Block): ReactNode {
  const It = b.kind === 'lesson' ? Icon.Learn : b.kind === 'drill' ? DRILL_ICON[b.id] : Icon.Pieces;
  return <It size={24} />;
}

/** The last seven days, and on which of them the learner played. It counts days, and never days in a row. */
function Week({ today }: { today: string }) {
  const days = usePiano((s) => s.days);
  const noon = noonOf(today).getTime();
  const seven = Array.from({ length: 7 }, (_, i) => new Date(noon - (6 - i) * 86400000));
  const played = daysThisWeek(days, today);
  return (
    <Card className="px-5 py-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[1.25rem] font-semibold">This week</h2>
        {played > 0 && <span className="text-[1.1rem] text-mc-muted">{count(played, 'day', 'days')}</span>}
      </div>
      <ol className="mt-3 flex justify-between">
        {seven.map((d) => {
          const on = (days[dayKey(d)]?.seconds ?? 0) >= 60;
          return (
            <li key={d.getTime()} className="flex flex-col items-center gap-1" aria-label={`${d.toLocaleDateString(undefined, { weekday: 'long' })}, ${on ? 'played' : 'not played'}`}>
              <span className={`flex h-8 w-8 items-center justify-center rounded-full ${on ? 'bg-mc-ok text-mc-bg' : 'bg-mc-raised'}`}>{on && <Icon.Check size={17} />}</span>
              <span className="text-[0.95rem] text-mc-muted" aria-hidden="true">
                {d.toLocaleDateString(undefined, { weekday: 'narrow' })}
              </span>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

// ------------------------------------------------------------------ learn

export function LearnScreen({ onStart }: { onStart: (a: Activity) => void }) {
  const lessons = usePiano((s) => s.lessons);
  const [confirm, setConfirm] = useState<number | null>(null);
  // The stage the learner is in is open. The others are their names, and open with a touch.
  const [unfolded, setUnfolded] = useState<number[]>(() => {
    const next = lessonOrder().find((id) => usePiano.getState().lessons[id]?.done !== true);
    return allStages().filter((stage) => next !== undefined && stage.lessons.includes(next)).map((stage) => stage.id);
  });
  const isDone = (id: string) => lessons[id]?.done === true;
  const isKnown = (id: string) => lessons[id]?.skipped === true;
  const order = lessonOrder();
  const nextId = order.find((id) => !isDone(id));

  // Open at the stage the learner has reached, unless all of it can be seen from the top of the page.
  const here = useRef<HTMLElement>(null);
  useEffect(() => {
    const page = here.current?.closest('.mc-scroll');
    if (here.current && page && here.current.getBoundingClientRect().bottom > page.getBoundingClientRect().bottom) here.current.scrollIntoView({ block: 'start' });
    // Only when the page opens. It does not jump about while a stage is marked or unmarked.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Page title="Learn">
      <div className="-mt-2 divide-y divide-mc-line">
        {allStages().map((stage) => {
          const known = stage.lessons.filter(isKnown).length;
          const taken = stage.lessons.filter(isDone).length - known;
          const all = taken + known === stage.lessons.length;
          const open = unfolded.includes(stage.id);
          return (
            <section key={stage.id} ref={stage.lessons.includes(nextId ?? '') ? here : undefined}>
              <button
                onClick={() => setUnfolded((was) => (was.includes(stage.id) ? was.filter((x) => x !== stage.id) : [...was, stage.id]))}
                aria-expanded={open}
                className="flex min-h-[6rem] w-full items-center gap-5 py-4 text-left active:opacity-60"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-mc-serif text-[1.9rem] leading-tight">{stage.title}</span>
                  <span className="mt-0.5 block text-[1.15rem] leading-snug text-mc-muted">{stage.goal}</span>
                </span>
                <span className={`shrink-0 text-[1.15rem] tabular-nums ${all && known === 0 ? 'font-semibold text-mc-ok-ink' : 'text-mc-muted'}`}>
                  {known === stage.lessons.length ? 'Marked as known' : known > 0 ? `${taken} done, ${known} known` : `${taken} of ${stage.lessons.length}`}
                </span>
                <Icon.Down size={24} className={`shrink-0 text-mc-muted transition-transform ${open ? 'rotate-180' : ''}`} />
              </button>
              {open && (
                <div className="pb-6 pt-1">
                  <div className="grid gap-3 sm:grid-cols-2">
                    {stage.lessons.map((id) => {
                      const lesson = getLesson(id);
                      const done = isDone(id);
                      const skipped = isKnown(id);
                      const isNext = id === nextId;
                      const started = !done && (lessons[id]?.step ?? 0) > 0;
                      // Nothing is locked. The course has an order, and the next lesson in it is marked, but any lesson opens.
                      return (
                        <Tile
                          key={id}
                          current={isNext}
                          // A lesson taken is filled in. One only marked as known is outlined: it was passed over, not done.
                          mark={<Mark tone={skipped ? 'line' : done ? 'ok' : isNext ? 'ink' : 'soft'}>{done && !skipped ? <Icon.Check size={24} /> : order.indexOf(id) + 1}</Mark>}
                          title={lesson.title}
                          text={lesson.summary}
                          right={started ? 'Started' : skipped ? 'Known' : done ? undefined : `${lesson.minutes} min`}
                          onClick={() => onStart({ kind: 'lesson', id })}
                        />
                      );
                    })}
                  </div>
                  {/* Marking a stage as known is a guess about oneself, so it can be taken back. */}
                  {(known > 0 || !all) && (
                    <Button variant="ghost" size="sm" className="-ml-3 mt-3" onClick={() => (known > 0 ? undoKnown(stage.id) : setConfirm(stage.id))}>
                      {known > 0 ? 'Undo marked as known' : 'I know this already'}
                    </Button>
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>
      <Sheet open={confirm !== null} onClose={() => setConfirm(null)} title="Skip ahead?">
        <p className="text-[1.2rem] leading-snug text-mc-muted">
          Every lesson up to the end of {allStages().find((x) => x.id === confirm)?.title ?? 'this stage'} is marked as known. They stay open to you, and you can undo it here.
        </p>
        <div className="mt-6 flex justify-end gap-3">
          <Button variant="soft" onClick={() => setConfirm(null)}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              if (confirm !== null) markKnownThrough(confirm);
              setConfirm(null);
            }}
          >
            Mark as known
          </Button>
        </div>
      </Sheet>
    </Page>
  );
}

// ----------------------------------------------------------------- pieces

export function PiecesScreen({ onStart }: { onStart: (a: Activity) => void }) {
  const lessons = usePiano((s) => s.lessons);
  const states = usePiano((s) => s.pieces);
  const now = useJukebox();
  const introduced = useMemo(() => introducedPieces(lessons, states), [lessons, states]);
  const passed = useMemo(() => skippedPieces(lessons, states), [lessons, states]);
  const course = coursePieces().map((p) => p.id);
  const open = (id: string) => onStart({ kind: 'piece', id });
  const learned = (id: string) => states[id]?.learned === true;
  const groups: Array<{ title: string; ids: string[] }> = [
    { title: 'From your lessons', ids: introduced.filter((id) => !learned(id)) },
    { title: 'Yours to play', ids: allPieces().map((p) => p.id).filter(learned) },
    { title: 'From lessons you skipped', ids: passed.filter((id) => !learned(id)) },
    { title: 'Coming in the lessons', ids: course.filter((id) => !introduced.includes(id) && !passed.includes(id) && !learned(id)) },
  ];
  const [practice, ...rest] = groups;
  const section = (g: { title: string; ids: string[] }) =>
    g.ids.length > 0 && (
      <section key={g.title}>
        <h2 className="mb-3 font-mc-serif text-[1.75rem] leading-tight">{g.title}</h2>
        <PieceGrid ids={g.ids} now={now} onOpen={open} />
      </section>
    );
  return (
    <Page title="Pieces" right={<OpenMusic onOpen={open} />}>
      <div className="space-y-9">
        <YourSong now={now} onOpen={open} />
        {section(practice)}
        <Shelves now={now} onOpen={open} />
        {rest.map(section)}
      </div>
    </Page>
  );
}

// ------------------------------------------------------------------ train

export function TrainScreen({ onStart }: { onStart: (a: Activity) => void }) {
  const cards = usePiano((s) => s.cards);
  const drills = usePiano((s) => s.drills);
  const lessons = usePiano((s) => s.lessons);
  const due = dueReadingCards(cards, new Date()).length;
  const known = Object.keys(cards).filter((id) => id.startsWith('read:')).length;
  const open = openDrills(lessons);
  // Its level, or the lesson that prepares it while that is still to come.
  const drill = (id: Exclude<DrillKind, 'reading'>, title: string, text: string, levels: number) => ({
    id,
    title,
    text: open.includes(id) ? text : `After the lesson ${getLesson(DRILL_LESSON[id]).title}`,
    right: open.includes(id) ? `Level ${drills[id]?.level ?? 1} of ${levels}` : undefined,
  });
  const items: Array<{ id: DrillKind; title: string; text: string; right?: string }> = [
    {
      id: 'reading',
      title: 'Note reading',
      text: known === 0 ? 'Opens with the reading lessons' : 'See a note and play it',
      right: known === 0 ? undefined : due > 0 ? `${due} due` : count(known, 'note', 'notes'),
    },
    drill('ear', 'Play by ear', 'Play back what you hear', EAR_LEVELS),
    drill('rhythm', 'Rhythm', 'Tap with the beat', RHYTHM_LEVELS),
    drill('sight', 'Sight reading', 'A new melody every time', SIGHT_LEVELS),
    drill('technique', 'Scales and arpeggios', 'Even runs, with the beat', TECH_LEVELS),
    drill('chords', 'Chords', 'See a symbol, play it', CHORD_LEVELS),
  ];
  return (
    <Page title="Train" subtitle="Short exercises, one skill at a time">
      <div className="grid gap-3 sm:grid-cols-2">
        {items.map((it) => {
          const It = DRILL_ICON[it.id];
          return <Tile key={it.id} mark={<Mark><It size={24} /></Mark>} title={it.title} text={it.text} right={it.right} onClick={() => onStart({ kind: 'drill', id: it.id })} />;
        })}
      </div>
    </Page>
  );
}

// --------------------------------------------------------------- progress

/** A day as people write it: 4 March, with the year only when it is not this one. */
function dayText(day: string): string {
  const d = new Date(day + 'T12:00:00');
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, sameYear ? { month: 'long', day: 'numeric' } : { month: 'long', day: 'numeric', year: 'numeric' });
}

/** So many of something, in words a person would use. */
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function ProgressScreen() {
  const days = usePiano((s) => s.days);
  const lessons = usePiano((s) => s.lessons);
  const pieces = usePiano((s) => s.pieces);
  const cards = usePiano((s) => s.cards);
  const startedOn = usePiano((s) => s.profile.startedOn);
  const recordings = usePiano((s) => s.recordings);
  const now = useJukebox();
  const path = useMemo(() => milestones(startedOn, lessons, pieces), [startedOn, lessons, pieces]);
  const [allPath, setAllPath] = useState(false);
  // Everything of theirs that was kept, the latest first.
  const music = useMemo(() => {
    const lastHeard = (id: string) => recordings[id].latest?.on ?? recordings[id].first.on;
    return allPieces()
      .map((p) => p.id)
      .filter((id) => recordings[id])
      .sort((a, b) => lastHeard(b).localeCompare(lastHeard(a)));
  }, [recordings]);
  const known = lessonOrder().filter((id) => lessons[id]?.skipped).length;
  const done = lessonOrder().filter((id) => lessons[id]?.done).length - known;
  const learned = Object.values(pieces).filter((p) => p.learned).length;
  const notes = Object.keys(cards).filter((id) => id.startsWith('read:')).length;
  const played = Object.values(days).filter((d) => d.seconds >= 60).length;
  const minutes = totalMinutes(days);
  const long = minutes >= 600;
  const some: Array<[number, string, string]> = [
    [played, 'day played', 'days played'],
    [long ? Math.round(minutes / 60) : minutes, long ? 'hour in all' : 'minute in all', long ? 'hours in all' : 'minutes in all'],
    [learned, 'piece learned', 'pieces learned'],
    [notes, 'note you can read', 'notes you can read'],
    [done, 'lesson done', 'lessons done'],
  ];
  // Only what there is. A nought says nothing that a learner needs to hear.
  const sums = some.filter(([n]) => n > 0).slice(0, 4);
  return (
    <Page title="Progress">
      <div className="space-y-9">
        {sums.length > 0 && (
          <dl className="flex flex-wrap gap-3">
            {sums.map(([n, one, many]) => (
              <div key={many} className="flex min-w-[10rem] flex-1 flex-col-reverse justify-end rounded-2xl border border-mc-line bg-mc-surface px-6 py-5">
                <dt className="mt-1 text-[1.1rem] text-mc-muted">{n === 1 ? one : many}</dt>
                <dd className="font-mc-serif text-[2.6rem] leading-none tabular-nums">{n}</dd>
              </div>
            ))}
          </dl>
        )}
        <section>
          <h2 className="mb-3 font-mc-serif text-[1.75rem] leading-tight">Your playing</h2>
          <Card className="divide-y divide-mc-line px-6">
            {music.length === 0 && <p className="py-5 text-[1.2rem] leading-snug text-mc-muted">The first time you play a piece to the end, it is kept here. The latest stands beside it, so you can hear the difference.</p>}
            {music.map((id) => {
              const r = recordings[id];
              const takes: Array<[string, string, Recording]> = [[`${id}:first`, r.latest ? 'First' : 'Hear it', r.first]];
              if (r.latest) takes.push([`${id}:latest`, 'Latest', r.latest]);
              return (
                <div key={id} className="flex min-h-[5.25rem] flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3.5">
                  <div className="min-w-0">
                    <div className="text-[1.25rem] font-semibold leading-snug">{getPiece(id).title}</div>
                    <div className="mt-0.5 text-[1.1rem] text-mc-muted">{takes.map(([, , recording]) => dayText(recording.on)).filter((d, i, all) => all.indexOf(d) === i).join(' and ')}</div>
                  </div>
                  <div className="flex gap-2">
                    {takes.map(([key, label, recording]) => (
                      <button
                        key={key}
                        onClick={() => jukebox.take(key, recording.take, id)}
                        aria-label={`${label}, ${dayText(recording.on)}`}
                        className={`flex h-12 items-center gap-2 rounded-full px-5 text-[1.1rem] font-semibold active:scale-[0.97] ${now === key ? 'bg-mc-ink text-mc-bg' : 'bg-mc-raised text-mc-ink'}`}
                      >
                        {now === key ? <Icon.Stop size={17} /> : <Icon.Play size={17} />}
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </Card>
        </section>
        <section>
          <h2 className="mb-3 font-mc-serif text-[1.75rem] leading-tight">Your path</h2>
          <Card className="px-6 py-4">
            <ol>
              {(allPath ? path : path.slice(0, 6)).map((m) => (
                <li key={`${m.on}-${m.title}`} className="flex items-baseline gap-5 py-2">
                  <span className="w-36 shrink-0 text-[1.1rem] text-mc-muted">{dayText(m.on)}</span>
                  <span className="text-[1.2rem] leading-snug">{m.title}</span>
                </li>
              ))}
            </ol>
            {path.length > 6 && (
              <Button variant="ghost" size="sm" className="-ml-3 mt-1" onClick={() => setAllPath((v) => !v)}>
                {allPath ? 'Show less' : `Show all ${path.length}`}
              </Button>
            )}
          </Card>
        </section>
      </div>
    </Page>
  );
}

// --------------------------------------------------------------- settings

/** How loud something is. */
function Volume({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return <input type="range" aria-label={label} className="mc-range w-44 landscape:w-56" min={0} max={1} step={0.05} value={value} onChange={(e) => onChange(Number(e.target.value))} />;
}

function TimingCheck({ onDone }: { onDone: (biasMs: number | null) => void }) {
  const score = useMemo(() => parseScore({ rh: 'C4q C4q C4q C4q | C4q C4q C4q C4q', tempo: 84 }), []);
  return (
    <div className="h-[420px]">
      <PlaySurface
        score={score}
        mode="tempo"
        display="contour"
        contourLabel="none"
        anyKey
        click
        runId="timing"
        onDone={(r: FlowResult | null) => onDone(r && r.correctNotes >= 5 ? r.biasMs : null)}
      />
    </div>
  );
}

export function SettingsScreen({ onGo }: { onGo: (v: View) => void }) {
  const settings = usePiano((s) => s.settings);
  const profile = usePiano((s) => s.profile);
  const setSettings = usePiano((s) => s.setSettings);
  const setProfile = usePiano((s) => s.setProfile);
  const importData = usePiano((s) => s.importData);
  const resetAll = usePiano((s) => s.resetAll);
  const [about, setAbout] = useState<'privacy' | 'credits' | null>(null);
  const mode = useInputMode();
  const native = isNative();
  const [timing, setTiming] = useState(false);
  const [timingNote, setTimingNote] = useState<string | null>(null);
  const [backup, setBackup] = useState(false);
  const [paste, setPaste] = useState('');
  const [backupNote, setBackupNote] = useState<string | null>(null);
  // A backup that has been read and is waiting for the learner to say it is the right one.
  const [checked, setChecked] = useState<string | null>(null);
  // A restore has just been made, and can be taken back.
  const [restored, setRestored] = useState(false);
  const undoImport = usePiano((s) => s.undoImport);
  const [confirmReset, setConfirmReset] = useState(false);
  const [ends, setEnds] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState<boolean | 'failed'>(false);

  const copyBackup = async () => {
    try {
      await navigator.clipboard.writeText(exportData());
      setCopied(true);
    } catch {
      setCopied('failed');
    }
  };

  const restoreFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      setPaste(await file.text());
      setBackupNote(null);
      setChecked(null);
    } catch {
      setBackupNote('That file could not be read.');
    }
  };

  const download = () => {
    // The iPad app hands the file to the share sheet: Files, AirDrop, Mail.
    if (shareFile(`middle-c-${dayKey()}.json`, exportData())) return;
    const blob = new Blob([exportData()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `middle-c-${dayKey()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  return (
    <Page title="Settings">
      <div className="space-y-9">
        <section>
          <h2 className="mb-3 font-mc-serif text-[1.75rem] leading-tight">Your piano</h2>
          <ConnectionPanel />
        </section>

        <Group title="General">
          <Row title="Daily session" text="Minutes on a normal day">
            <Segmented
              value={profile.minutes}
              onChange={(v) => setProfile({ minutes: v })}
              options={[
                { value: 10, label: '10' },
                { value: 20, label: '20' },
                { value: 30, label: '30' },
              ]}
            />
          </Row>
          <Row title="Light or dark">
            <Segmented
              value={settings.theme}
              onChange={(v) => setSettings({ theme: v })}
              options={[
                { value: 'auto', label: 'Auto' },
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
              ]}
            />
          </Row>
        </Group>

        <Group title="Sound">
          <Row title="Piano" text="The app's own piano">
            <Volume label="Piano volume" value={settings.pianoVolume} onChange={(v) => setSettings({ pianoVolume: v })} />
          </Row>
          <Row title="Metronome" text="The count in is always played">
            <Volume label="Click volume" value={settings.clickVolume} onChange={(v) => setSettings({ clickVolume: v })} />
            <Toggle value={settings.metronome} onChange={(v) => setSettings({ metronome: v })} label="Metronome" />
          </Row>
          <Row title="Strings" text="They join in where a piece has a part for them">
            {settings.players && <Volume label="Strings volume" value={settings.playersVolume} onChange={(v) => setSettings({ playersVolume: v })} />}
            <Toggle value={settings.players} onChange={(v) => setSettings({ players: v })} label="Strings" />
          </Row>
          <Row
            title="Timing check"
            text={timingNote ?? (settings.latencyMs === 0 ? 'If the app says you are late when you are not' : `Adjusted by ${Math.round(settings.latencyMs)} milliseconds`)}
          >
            {settings.latencyMs !== 0 && (
              <Button variant="ghost" size="sm" onClick={() => setSettings({ latencyMs: 0 })}>
                Clear
              </Button>
            )}
            <Button variant="soft" size="sm" onClick={() => setTiming(true)}>
              Run
            </Button>
          </Row>
        </Group>

        {/* A piano that is heard through the microphone has no buttons to offer. */}
        {mode !== 'listen' && (
          <Group title="Buttons on the piano">
            <Row title="Top and bottom keys" text="The top key goes on. The bottom key goes again, or back.">
              {mode === 'midi' && (
                <Button variant="soft" size="sm" onClick={() => setEnds(true)}>
                  Find them
                </Button>
              )}
              <Toggle value={settings.remoteKeys} onChange={(v) => setSettings({ remoteKeys: v })} label="Top and bottom keys as buttons" />
            </Row>
            <Row title="Pedals" text="The middle one goes on. The left one goes again.">
              <Toggle value={settings.remotePedals} onChange={(v) => setSettings({ remotePedals: v })} label="Pedals as buttons" />
            </Row>
          </Group>
        )}

        <Group title="Your progress">
          <Row
            title="Save a backup"
            text={native ? 'A copy also goes to the Files app each day you practise' : 'Your progress is kept in this browser and nowhere else'}
            onClick={() => {
              setCopied(false);
              setSaving(true);
            }}
          />
          <Row
            title="Restore from a backup"
            onClick={() => {
              setBackupNote(null);
              setChecked(null);
              setRestored(false);
              setBackup(true);
            }}
          />
          <Row title="Start over" text="Erases your progress and keeps your settings" tone="bad" onClick={() => setConfirmReset(true)} />
        </Group>

        <Group title="About">
          <Row title="How Keyward teaches" text="Each choice, and how good the evidence for it is" onClick={() => onGo('method')} />
          <Row title="Privacy" text="Keyward collects nothing about you" onClick={() => setAbout('privacy')} />
          <Row title="Acknowledgements" onClick={() => setAbout('credits')} />
        </Group>
      </div>

      <Sheet open={about === 'privacy'} onClose={() => setAbout(null)} title="Privacy" wide>
        <PrivacyText />
      </Sheet>
      <Sheet open={about === 'credits'} onClose={() => setAbout(null)} title="Acknowledgements" wide>
        <CreditsText />
      </Sheet>

      <Sheet open={timing} onClose={() => setTiming(false)} title="Timing check" wide>
        <p className="mb-2 text-[1.2rem] leading-snug text-mc-muted">After the count in, play any key with each click, eight times.</p>
        {timing && (
          <TimingCheck
            onDone={(bias) => {
              setTiming(false);
              if (bias === null) {
                setTimingNote('That did not register enough notes. Try again when you are ready.');
                return;
              }
              const next = Math.max(-150, Math.min(300, settings.latencyMs + bias));
              setSettings({ latencyMs: Math.round(next) });
              setTimingNote(`Done. Timing is now adjusted by ${Math.round(next)} milliseconds.`);
            }}
          />
        )}
      </Sheet>

      <Sheet open={saving} onClose={() => setSaving(false)} title="Save a backup">
        <p className="mb-6 text-[1.2rem] leading-snug text-mc-muted">Keep it somewhere safe. It brings your progress back, here or on another device.</p>
        <div className="flex flex-wrap gap-3">
          <Button onClick={download}>Save as a file</Button>
          <Button variant="soft" onClick={() => void copyBackup()}>
            {copied === true ? 'Copied' : 'Copy it'}
          </Button>
        </div>
        {copied === 'failed' && (
          <>
            <p className="mt-4 text-[1.1rem] leading-snug text-mc-muted">Copying is not allowed here. Select the text below and copy it by hand.</p>
            <textarea
              readOnly
              className="mc-selectable mt-3 h-32 w-full rounded-2xl border border-mc-line bg-mc-bg p-3 font-mono text-[0.85rem] text-mc-muted"
              value={exportData()}
              onFocus={(e) => e.currentTarget.select()}
            />
          </>
        )}
      </Sheet>

      <Sheet open={backup} onClose={() => setBackup(false)} title="Restore from a backup">
        <p className="mb-4 text-[1.2rem] leading-snug text-mc-muted">It replaces the progress {native ? 'on this iPad' : 'in this browser'}. Choose the file, or paste what you copied.</p>
        <label className="mb-4 inline-flex min-h-[3.5rem] cursor-pointer items-center rounded-full bg-mc-raised px-6 text-[1.15rem] font-semibold active:scale-[0.97]">
          Choose a file
          <input type="file" accept=".json,application/json,text/plain" className="sr-only" onChange={(e) => void restoreFile(e.target.files?.[0])} />
        </label>
        <textarea
          className="mc-selectable h-24 w-full rounded-2xl border border-mc-line bg-mc-bg p-3 font-mono text-[0.85rem] text-mc-ink"
          value={paste}
          onChange={(e) => {
            setPaste(e.target.value);
            setChecked(null);
          }}
          placeholder="Or paste it here"
        />
        {backupNote && <p className="mt-3 text-[1.2rem] leading-snug text-mc-muted">{backupNote}</p>}
        {checked && (
          <p className="mt-3 text-[1.2rem] leading-snug text-mc-ink">This backup holds {checked}.</p>
        )}
        <div className="mt-4 flex justify-end gap-3">
          {restored ? (
            <>
              <Button
                variant="soft"
                onClick={() => {
                  undoImport();
                  setRestored(false);
                  setBackupNote('Put back as it was before the restore.');
                }}
              >
                Undo the restore
              </Button>
              <Button onClick={() => setBackup(false)}>Done</Button>
            </>
          ) : (
            <>
              <Button variant="soft" onClick={() => setBackup(false)}>
                Cancel
              </Button>
              <Button
                disabled={paste.trim().length === 0}
                onClick={() => {
                  // First look at what the backup holds, then replace on a second tap.
                  if (!checked) {
                    const read = readBackup(paste, COURSE);
                    setBackupNote(read ? null : 'That does not look like a Keyward backup. Nothing was changed.');
                    setChecked(read ? describeBackup(read) : null);
                    return;
                  }
                  const ok = importData(paste);
                  setChecked(null);
                  setRestored(ok);
                  setBackupNote(ok ? 'Restored. If it was the wrong one, it can be undone.' : 'That does not look like a Keyward backup. Nothing was changed.');
                  if (ok) setPaste('');
                }}
              >
                {checked ? 'Replace my progress' : 'Restore'}
              </Button>
            </>
          )}
        </div>
      </Sheet>

      <Sheet open={ends} onClose={() => setEnds(false)} title="The two ends of your piano">
        <EndKeys onDone={(ms) => setTimeout(() => setEnds(false), ms + 300)} last="The top key goes on, and the bottom key goes again or back." />
      </Sheet>

      <Sheet open={confirmReset} onClose={() => setConfirmReset(false)} title="Start over?">
        <p className="text-[1.2rem] leading-snug text-mc-muted">
          This erases your lessons, pieces and reviews {native ? 'on this iPad' : 'in this browser'}. Your settings and your own music stay. It cannot be undone, so
          save a backup first if you may want it back.
        </p>
        <div className="mt-6 flex justify-end gap-3">
          <Button variant="soft" onClick={() => setConfirmReset(false)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              resetAll();
              setConfirmReset(false);
            }}
          >
            Erase my progress
          </Button>
        </div>
      </Sheet>
    </Page>
  );
}

// ----------------------------------------------------------------- method

const STRENGTH: Record<Strength, { label: string; tone: 'ok' | 'accent' | 'hint' }> = {
  strong: { label: 'Well supported', tone: 'ok' },
  moderate: { label: 'Supported, with limits', tone: 'accent' },
  limited: { label: 'Thin or mixed evidence', tone: 'hint' },
};

export function MethodScreen({ onGo }: { onGo: (v: View) => void }) {
  return (
    <Page
      title="The method"
      subtitle="How this app teaches, and how sure anyone can be that each choice is right."
      right={
        <Button variant="soft" size="sm" onClick={() => onGo('settings')} icon={<Icon.Left size={16} />}>
          Back
        </Button>
      }
    >
      <p className="max-w-3xl text-[1.1rem] leading-relaxed text-mc-muted">
        Much advice about practising is folklore. Before building this, each idea was checked against the studies behind it. Some held up well. Some
        turned out weaker than their reputation, and a few were dropped. Each one below is marked with how far the evidence goes.
      </p>
      <div className="mt-7 space-y-4">
        {PRINCIPLES.map((p) => (
          <Card key={p.title} className="p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-mc-serif text-2xl">{p.title}</h2>
              <Pill tone={STRENGTH[p.strength].tone}>{STRENGTH[p.strength].label}</Pill>
            </div>
            <p className="mt-2 text-[1.05rem] leading-relaxed text-mc-ink">{p.what}</p>
            <p className="mt-2 text-[1.1rem] leading-relaxed text-mc-muted">{p.evidence}</p>
            <p className="mc-selectable mt-3 text-[0.9rem] leading-relaxed text-mc-muted">{p.sources.join('. ')}.</p>
          </Card>
        ))}
      </div>
      <h2 className="mt-10 font-mc-serif text-3xl">Left out on purpose</h2>
      <div className="mt-4 space-y-3">
        {NOT_USED.map((n) => (
          <Card key={n.title} className="p-6">
            <h3 className="font-semibold">{n.title}</h3>
            <p className="mt-1 text-[1.1rem] leading-relaxed text-mc-muted">{n.why}</p>
          </Card>
        ))}
      </div>
    </Page>
  );
}
