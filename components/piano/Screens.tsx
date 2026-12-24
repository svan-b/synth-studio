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
import ConnectionPanel, { ConnectionChip, ConnectionReport } from './Connection';
import EndKeys from './EndKeys';
import { useHints, useInputMode, useJukebox, usePlaysAlong, useRemote, useSound, useToday } from './hooks';
import OpenMusic from './OpenMusic';
import PlaySurface from './PlaySurface';
import { PieceGrid, Shelves, YourSong } from './Songbook';
import { Button, Card, Icon, Pill, Segmented, Sheet, Toggle } from './ui';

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
            <h1 className="font-mc-serif text-[2.6rem] leading-none">{title}</h1>
            {subtitle && <p className="mt-2 text-[1.05rem] text-mc-muted">{subtitle}</p>}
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
  const whyHeld =
    day.held === 'pieces'
      ? `It comes by itself once ${inWords(day.toLearn)} of your pieces ${day.toLearn === 1 ? 'is' : 'are'} learned.`
      : day.held === 'turn'
        ? `With ${profile.minutes} minutes a day, lessons and pieces take turns.`
        : 'One new lesson a day is what holds best, and the choice is yours.';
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
  const partDetail = (b: Block) => {
    const step = b.kind === 'lesson' ? stepOf(b.id) : 0;
    return step > 0 ? `Left at step ${step + 1} of ${getLesson(b.id).steps.length}. It opens there` : b.detail;
  };
  const begin = useCallback(() => {
    if (parts.length > 0) onStart({ kind: 'session', blocks: parts, from: at, skipped: resume?.skipped, base: resume?.base });
  }, [at, onStart, parts, resume]);
  // The top key starts the day from the piano. It does so only while this page is in front, and
  // not once the day is done: extra practice is asked for with a tap.
  useRemote({ primary: begin }, front && parts.length > 0 && !doneToday);
  // A session that was begun, or whose first part is a lesson left part way, is carried on, not started.
  const begun = at > 0 || (next?.kind === 'lesson' && stepOf(next.id) > 0);
  // The first day keeps both of its parts at every session length, so it can run over.
  const runsLong = firstTime && planMinutes(plan) > profile.minutes + 2;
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
  const lesson = parts.find((b) => b.kind === 'lesson');
  const over = doneToday || !next;
  const heading = over ? 'Today is done' : at > 0 || firstTime || !main ? next.title : main.title;
  const text = over
    ? parts.length > 0
      ? 'Come back tomorrow. If you want more today, this is extra practice with nothing new in it.'
      : 'Come back tomorrow.'
    : at > 0
      ? `${partDetail(next).replace(/[.\s]+$/, '')}. About ${left} minutes are left.`
      : firstTime && parts.length > 1
        ? `Three notes to begin with, and ${parts.some((b) => b.kind === 'lesson' && b !== next) ? 'a melody by Beethoven by the end' : 'then a piece you choose yourself'}.${runsLong ? ` It is longer than your usual ${profile.minutes} minutes, today only, and you can stop after any part.` : ''}`
        : main && lesson
          ? `${partDetail(main).replace(/[.\s]+$/, '')}. ${main === next ? 'With a new lesson after it, about' : 'A new lesson comes first, and it is about'} ${planMinutes(parts)} minutes in all.`
          : `${partDetail(main ?? next).replace(/[.\s]+$/, '')}. About ${planMinutes(parts)} minutes in all.`;
  // The last time they played what the day is about, to be heard before it begins, or once it is done.
  const heard = main ? recordings[main.id] : undefined;
  const last = heard?.latest ?? heard?.first;
  const song = profile.song && currentSong(profile.song, pieces) === null ? entryOf(profile.song) : undefined;
  const chosen = currentSong(profile.song, pieces) !== null;
  const line = 'flex items-center justify-between gap-4 border-t border-mc-line py-3.5 text-[1.2rem] leading-snug text-mc-muted';

  // What the day opens with is named above, large. The list is of what follows it, and once the day is under way it shows all of it.
  const named = at === 0 && !doneToday && parts[0]?.title === heading;

  return (
    // The piano is spoken of only while it is not connected.
    <Page title="Today" subtitle={date} right={mode === 'midi' ? undefined : <ConnectionChip onClick={() => onGo('settings')} />}>
      {sound?.route === 'bluetooth' && (
        <button onClick={() => onGo('settings')} className="mb-5 block w-full rounded-2xl border border-mc-hint/40 bg-mc-hint/10 px-5 py-3.5 text-left">
          <span className="font-semibold text-mc-hint-ink">The iPad&apos;s sound is going over Bluetooth{sound.name ? ` to ${sound.name}` : ''}, which makes it late.</span>{' '}
          <span className="text-mc-muted">The click will lag behind your hands. Settings says what to do.</span>
        </button>
      )}
      <Card className="px-9 pb-5 pt-8">
        {/* One thing to do, said large enough to read from the bench: the music the day is about, and the button that starts it. */}
        <h2 className="font-mc-serif text-[2.9rem] leading-[1.1]">{heading}</h2>
        <p className="mt-3 max-w-3xl text-[1.35rem] leading-snug text-mc-muted">{text}</p>
        <div className="mt-7 flex flex-wrap gap-3">
          {parts.length > 0 && (
            <Button
              size="lg"
              variant={doneToday ? 'soft' : 'primary'}
              className="min-w-[18rem]"
              onClick={begin}
              icon={<Icon.Play size={22} />}
              // The session starts from the piano: sit down, press the top key, play.
              hint={doneToday ? undefined : hints.top}
            >
              {doneToday ? 'Practise some more' : begun ? 'Carry on' : 'Begin'}
            </Button>
          )}
          {main && last && (
            <Button size="lg" variant="soft" onClick={() => jukebox.take(`last:${main.id}`, last.take, main.id)} icon={now ? <Icon.Stop size={20} /> : <Icon.Ear size={22} />}>
              {now ? 'Stop' : doneToday ? 'Hear yourself' : 'Hear last time'}
            </Button>
          )}
        </div>
        <ol className={`divide-y divide-mc-line border-mc-line ${parts.length > (named ? 1 : 0) ? 'mt-8 border-t' : 'mt-3'}`}>
          {parts.map((b, i) => {
            if (named && i === 0) return null;
            const behind = !doneToday && i < at;
            // A part that was passed over is behind, and it is not done.
            const passed = behind && (resume?.skipped ?? []).includes(i);
            const finished = (behind && !passed) || (!doneToday && doneElsewhere(b));
            const isNext = !doneToday && i === at;
            return (
              <li key={`${b.kind}-${b.id}-${i}`}>
                <button onClick={() => open(i)} aria-current={isNext ? 'step' : undefined} className="flex w-full items-center gap-4 py-3.5 text-left text-[1.3rem] active:opacity-60">
                  <span className={`min-w-0 flex-1 truncate ${isNext ? 'font-semibold' : behind ? 'text-mc-muted' : ''}`}>
                    {b.title}
                    {passed && <span className="text-[1.1rem] text-mc-muted"> (passed over)</span>}
                  </span>
                  {finished ? (
                    <span className="text-mc-ok-ink" aria-label="Done">
                      <Icon.Check size={24} />
                    </span>
                  ) : (
                    <span className="shrink-0 text-[1.15rem] tabular-nums text-mc-muted">{b.minutes} min</span>
                  )}
                </button>
              </li>
            );
          })}
        </ol>
        {halfway.slice(0, 2).map((id) => (
          <div key={id} className={line}>
            <span>
              You left <span className="text-mc-ink">{getLesson(id).title}</span> at step {stepOf(id) + 1} of {getLesson(id).steps.length}.
            </span>
            <Button variant="soft" size="sm" className="shrink-0" onClick={() => onStart({ kind: 'lesson', id })}>
              Carry on
            </Button>
          </div>
        ))}
        {offerLesson && upNext && (
          <div className={line}>
            <span>
              Your next lesson is <span className="text-mc-ink">{getLesson(upNext).title}</span>. {whyHeld}
            </span>
            <Button variant="soft" size="sm" className="shrink-0" onClick={() => onStart({ kind: 'lesson', id: upNext })}>
              Take it now
            </Button>
          </div>
        )}
        {!chosen && !firstTime && !parts.some((b) => b.kind === 'choose') && (
          <div className={line}>
            <span>{song ? `${song.title} is yours. What comes next?` : 'Choose a song of your own, and every session opens with it.'}</span>
            <Button variant="soft" size="sm" className="shrink-0" onClick={() => onGo('pieces')}>
              Choose
            </Button>
          </div>
        )}
      </Card>
    </Page>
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
  const first = allStages()[0];

  // Open at the stage the learner has reached. A new learner is already there, at the top of the page.
  const here = useRef<HTMLElement>(null);
  useEffect(() => {
    if (nextId && !first.lessons.includes(nextId)) here.current?.scrollIntoView({ block: 'start' });
    // Only when the page opens. It does not jump about while a stage is marked or unmarked.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Page title="Learn">
      <div className="space-y-4">
        {allStages().map((stage) => {
          const known = stage.lessons.filter(isKnown).length;
          const taken = stage.lessons.filter(isDone).length - known;
          const all = taken + known === stage.lessons.length;
          const open = unfolded.includes(stage.id);
          return (
            <section key={stage.id} ref={stage.lessons.includes(nextId ?? '') ? here : undefined} className="scroll-mt-4 rounded-2xl border border-mc-line bg-mc-surface px-5 py-4">
              <div className="flex items-center justify-between gap-4">
                <button
                  onClick={() => setUnfolded((was) => (was.includes(stage.id) ? was.filter((x) => x !== stage.id) : [...was, stage.id]))}
                  aria-expanded={open}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left active:opacity-60"
                >
                  <Icon.Right size={20} className={`shrink-0 text-mc-muted transition-transform ${open ? 'rotate-90' : ''}`} />
                  <span className="min-w-0">
                    <span className="block font-mc-serif text-2xl leading-tight">{stage.title}</span>
                    <span className="block text-[1.05rem] text-mc-muted">{stage.goal}</span>
                  </span>
                </button>
                <div className="flex shrink-0 items-center gap-3">
                  {/* Marking a stage as known is a guess about oneself, so it can be taken back. */}
                  {known > 0 ? (
                    <Button variant="ghost" size="sm" onClick={() => undoKnown(stage.id)}>
                      Undo marked as known
                    </Button>
                  ) : (
                    !all &&
                    open && (
                      <Button variant="ghost" size="sm" onClick={() => setConfirm(stage.id)}>
                        I know this already
                      </Button>
                    )
                  )}
                  <Pill tone={all && known === 0 ? 'ok' : 'muted'}>
                    {known === stage.lessons.length ? 'Marked as known' : known > 0 ? `${taken} done, ${known} known` : `${taken} of ${stage.lessons.length}`}
                  </Pill>
                </div>
              </div>
              {open && <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {stage.lessons.map((id) => {
                  const lesson = getLesson(id);
                  const done = isDone(id);
                  const skipped = isKnown(id);
                  const isNext = id === nextId;
                  // Nothing is locked. The course has an order, and the next lesson in it is marked, but any lesson opens.
                  return (
                    <button
                      key={id}
                      onClick={() => onStart({ kind: 'lesson', id })}
                      aria-current={isNext ? 'step' : undefined}
                      className={`flex items-center gap-4 rounded-2xl border p-4 text-left transition-transform active:scale-[0.99] ${
                        isNext ? 'border-mc-ink ring-1 ring-mc-ink' : 'border-mc-line'
                      }`}
                    >
                      {/* A lesson taken is filled in. One only marked as known is outlined: it was passed over, not done. */}
                      <span
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full font-semibold tabular-nums ${
                          skipped
                            ? 'border-2 border-mc-line text-mc-muted'
                            : done
                              ? 'bg-mc-ok text-white'
                              : isNext
                                ? 'bg-mc-ink text-mc-bg'
                                : 'bg-mc-raised text-mc-muted'
                        }`}
                      >
                        {done && !skipped ? <Icon.Check size={22} /> : order.indexOf(id) + 1}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 font-semibold leading-snug">{lesson.title}</span>
                        <span className="line-clamp-2 text-[1.05rem] text-mc-muted">{lesson.summary}</span>
                      </span>
                      {/* A lesson left part way through says so. */}
                      {!done && (lessons[id]?.step ?? 0) > 0 ? (
                        <Pill tone="accent">Started</Pill>
                      ) : skipped ? (
                        <Pill>Known</Pill>
                      ) : isNext ? (
                        <Pill tone="accent">Next</Pill>
                      ) : (
                        <span className="shrink-0 text-[1.05rem] tabular-nums text-mc-muted">{lesson.minutes} min</span>
                      )}
                    </button>
                  );
                })}
              </div>}
            </section>
          );
        })}
      </div>
      <Sheet open={confirm !== null} onClose={() => setConfirm(null)} title="Skip ahead?">
        <p className="text-[1.15rem] leading-relaxed text-mc-muted">
          This marks every lesson up to the end of stage {confirm} as known, and adds its notes to your reading review. The lessons stay open, their
          pieces stay on the Pieces page, and the mark can be undone here whenever you like.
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
        <h2 className="mb-3 font-mc-serif text-2xl">{g.title}</h2>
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
  // What an exercise says under its name while the lesson that prepares it is still to come.
  const waits = (kind: Exclude<DrillKind, 'reading'>, ready: string) => (open.includes(kind) ? ready : `Best after the lesson called ${getLesson(DRILL_LESSON[kind]).title}`);
  const items: Array<{ id: DrillKind; title: string; text: string; meta: string; icon: ReactNode }> = [
    {
      id: 'reading',
      title: 'Note reading',
      text: 'A note appears on the staff and you play it. Notes you know well come back less often.',
      meta: known === 0 ? 'Opens with the reading lessons' : due > 0 ? `${due} due now, ${known} notes in all` : `${known} notes, none due`,
      icon: <Icon.Eye size={24} />,
    },
    {
      id: 'ear',
      title: 'Play by ear',
      text: 'Hear a short pattern and play it back, with nothing to look at.',
      meta: waits('ear', `Level ${drills.ear?.level ?? 1} of ${EAR_LEVELS}`),
      icon: <Icon.Ear size={24} />,
    },
    {
      id: 'rhythm',
      title: 'Rhythm',
      text: 'Tap written rhythms in time with the beat, on any key.',
      meta: waits('rhythm', `Level ${drills.rhythm?.level ?? 1} of ${RHYTHM_LEVELS}`),
      icon: <Icon.Pulse size={24} />,
    },
    {
      id: 'sight',
      title: 'Sight reading',
      text: 'A new melody every time. Look it over, then play it once without stopping.',
      meta: waits('sight', `Level ${drills.sight?.level ?? 1} of ${SIGHT_LEVELS}`),
      icon: <Icon.Pieces size={24} />,
    },
    {
      id: 'technique',
      title: 'Scales and arpeggios',
      text: 'A scale or an arpeggio, played with the beat. The app listens for an even run, every note the same length.',
      meta: waits('technique', `Level ${drills.technique?.level ?? 1} of ${TECH_LEVELS}`),
      icon: <Icon.Steps size={24} />,
    },
    {
      id: 'chords',
      title: 'Chords',
      text: 'Chord symbols appear and you play them, whole or one note at a time, anywhere on the keyboard.',
      meta: waits('chords', `Level ${drills.chords?.level ?? 1} of ${CHORD_LEVELS}`),
      icon: <Icon.Chord size={24} />,
    },
  ];
  return (
    <Page title="Train" subtitle="Short exercises for one skill at a time. The difficulty follows how you do.">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((it) => (
          <button
            key={it.id}
            onClick={() => onStart({ kind: 'drill', id: it.id })}
            // Cards in a row share a height. Their contents start from the top, so the icons and titles line up.
            className="flex flex-col items-start rounded-2xl border border-mc-line bg-mc-surface p-6 text-left transition-transform active:scale-[0.99]"
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-mc-raised text-mc-ink">{it.icon}</span>
            <div className="mt-4 font-mc-serif text-2xl">{it.title}</div>
            <p className="mt-1 text-mc-muted">{it.text}</p>
            <div className="mt-auto pt-4 text-[1.05rem] font-semibold text-mc-muted">{it.meta}</div>
          </button>
        ))}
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
  const unheard = allPieces().filter((p) => pieces[p.id]?.learned && !recordings[p.id]);
  const known = lessonOrder().filter((id) => lessons[id]?.skipped).length;
  const done = lessonOrder().filter((id) => lessons[id]?.done).length - known;
  const learned = Object.values(pieces).filter((p) => p.learned).length;
  const notes = Object.keys(cards).filter((id) => id.startsWith('read:')).length;
  const week = daysThisWeek(days);
  const minutes = totalMinutes(days);
  // Only what there is. A nought says nothing that a learner needs to hear.
  const sums = [
    done > 0 && `${count(done, 'lesson', 'lessons')} done`,
    learned > 0 && `${count(learned, 'piece', 'pieces')} learned`,
    notes > 0 && `${count(notes, 'note', 'notes')} you can read`,
  ].filter(Boolean);
  const so =
    minutes === 0 && done === 0
      ? 'Everything you play is kept here from the first day, so that later you can hear how far you have come.'
      : [
          minutes > 0 && (week > 0 ? `You have played on ${count(week, 'day', 'days')} of the last seven, and ${count(minutes, 'minute', 'minutes')} in all.` : `You have played for ${count(minutes, 'minute', 'minutes')} in all.`),
          sums.length > 0 && `${sums.join(', ')}.`,
        ]
          .filter(Boolean)
          .join(' ');
  return (
    <Page title="Progress">
      <Card className="px-7 py-6">
        <h2 className="font-mc-serif text-2xl">Your playing</h2>
        {music.length === 0 ? (
          <p className="mt-3 text-[1.15rem] leading-relaxed text-mc-muted">
            The first time you play a piece from beginning to end it is kept here, whatever it was like. The latest stands beside it, so you can hear the difference.
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-mc-line">
            {music.map((id) => {
              const r = recordings[id];
              const takes: Array<[string, string, Recording]> = [[`${id}:first`, r.latest ? 'First' : 'Recorded', r.first]];
              if (r.latest) takes.push([`${id}:latest`, 'Latest', r.latest]);
              return (
                <li key={id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3.5">
                  <div className="min-w-0">
                    <div className="text-[1.25rem] font-semibold leading-snug">{getPiece(id).title}</div>
                    <div className="text-[1.05rem] text-mc-muted">
                      {pieces[id]?.learnedOn ? `Learned ${dayText(pieces[id].learnedOn as string)}` : standing(pieceInfo(id), pieces[id])}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {takes.map(([key, label, recording]) => (
                      <button
                        key={key}
                        onClick={() => jukebox.take(key, recording.take, id)}
                        className={`flex h-12 items-center gap-2 rounded-full px-5 text-[1.1rem] font-semibold active:scale-[0.97] ${now === key ? 'bg-mc-ink text-mc-bg' : 'bg-mc-raised text-mc-ink'}`}
                      >
                        {now === key ? <Icon.Stop size={17} /> : <Icon.Play size={17} />}
                        {label}, {dayText(recording.on)}
                      </button>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {unheard.length > 0 && <p className="mt-3 border-t border-mc-line pt-4 text-[1.1rem] leading-relaxed text-mc-muted">Learned as well, and not recorded yet: {unheard.map((p) => p.title).join(', ')}.</p>}
      </Card>
      <p className="mt-6 px-1 text-[1.2rem] leading-relaxed text-mc-muted">{so}</p>
      <h2 className="mb-1 mt-9 px-1 font-mc-serif text-2xl">Your path so far</h2>
      <ol className="mt-4 px-1">
        {(allPath ? path : path.slice(0, 6)).map((m, i, shown) => (
          <li key={`${m.on}-${m.title}`} className="flex gap-4">
            <div className="flex flex-col items-center">
              <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${m.kind === 'start' ? 'bg-mc-line' : 'bg-mc-ok'}`} />
              {i < shown.length - 1 && <span className="w-px flex-1 bg-mc-line" />}
            </div>
            <div className="pb-4">
              <div className="font-semibold leading-snug">{m.title}</div>
              <div className="text-[1.05rem] text-mc-muted">{dayText(m.on)}</div>
            </div>
          </li>
        ))}
      </ol>
      {path.length > 6 && (
        <Button variant="ghost" size="sm" className="-ml-3" onClick={() => setAllPath((v) => !v)}>
          {allPath ? 'Show less' : `Show all ${path.length}`}
        </Button>
      )}
    </Page>
  );
}

// --------------------------------------------------------------- settings

function Row({ title, text, children }: { title: string; text?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6 py-4">
      <div className="min-w-0">
        <div className="font-semibold">{title}</div>
        {text && <div className="text-[1.1rem] text-mc-muted">{text}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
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
      <section>
        <h2 className="mb-3 font-mc-serif text-2xl">Your piano</h2>
        <ConnectionPanel />
        <div className="mt-4">
          <ConnectionReport />
        </div>
      </section>

      <section className="mt-9">
        <h2 className="font-mc-serif text-2xl">Hands on the keys</h2>
        <p className="text-mc-muted">
          Run the app from the piano, so you do not have to reach for the screen.
          {mode === 'listen' && ' This needs a piano that is joined by a cable or Bluetooth.'}
        </p>
        <Card className="mt-3 divide-y divide-mc-line px-5">
          <Row title="Top and bottom keys as buttons" text="The top key of the piano means go on. The bottom key means again, or back on a page of words.">
            <div className="flex items-center gap-4">
              {mode === 'midi' && (
                <Button variant="soft" size="sm" onClick={() => setEnds(true)}>
                  Find them
                </Button>
              )}
              <Toggle value={settings.remoteKeys} onChange={(v) => setSettings({ remoteKeys: v })} label="Top and bottom keys as buttons" />
            </div>
          </Row>
          <Row
            title="Pedals as buttons"
            text="The middle pedal means go on and the left pedal means again. On a page with no music, the right pedal means go on too. While music is on the stand it stays a pedal."
          >
            <Toggle value={settings.remotePedals} onChange={(v) => setSettings({ remotePedals: v })} label="Pedals as buttons" />
          </Row>
        </Card>
      </section>

      <section className="mt-9">
        <h2 className="font-mc-serif text-2xl">Sound and timing</h2>
        <Card className="mt-3 divide-y divide-mc-line px-5">
          <Row title="Metronome click" text="The count in is always played.">
            <Toggle value={settings.metronome} onChange={(v) => setSettings({ metronome: v })} label="Metronome click" />
          </Row>
          <Row title="Click volume">
            <input type="range" className="mc-range w-56" min={0} max={1} step={0.05} value={settings.clickVolume} onChange={(e) => setSettings({ clickVolume: Number(e.target.value) })} />
          </Row>
          <Row title="Piano volume" text="The sampled piano inside the app.">
            <input type="range" className="mc-range w-56" min={0} max={1} step={0.05} value={settings.pianoVolume} onChange={(e) => setSettings({ pianoVolume: Number(e.target.value) })} />
          </Row>
          <Row title="Strings" text="Strings and a bass play with you, in music that has a part for them. They follow you when there is no beat.">
            <Toggle value={settings.players} onChange={(v) => setSettings({ players: v })} label="Strings" />
          </Row>
          {settings.players && (
            <Row title="Strings volume">
              <input
                type="range"
                className="mc-range w-56"
                aria-label="Strings volume"
                min={0}
                max={1}
                step={0.05}
                value={settings.playersVolume}
                onChange={(e) => setSettings({ playersVolume: Number(e.target.value) })}
              />
            </Row>
          )}
          <Row
            title="Timing check"
            text={
              timingNote ??
              (settings.latencyMs === 0
                ? 'If the app says you are late when you are not, run this once. It matters most with Bluetooth sound.'
                : `Adjusted by ${Math.round(settings.latencyMs)} milliseconds.`)
            }
          >
            <div className="flex gap-2">
              {settings.latencyMs !== 0 && (
                <Button variant="ghost" size="sm" onClick={() => setSettings({ latencyMs: 0 })}>
                  Clear
                </Button>
              )}
              <Button variant="soft" size="sm" onClick={() => setTiming(true)}>
                Run
              </Button>
            </div>
          </Row>
        </Card>
      </section>

      <section className="mt-9">
        <h2 className="font-mc-serif text-2xl">Practice</h2>
        <Card className="mt-3 divide-y divide-mc-line px-5">
          <Row title="Daily session" text="How long you want to practise on a normal day.">
            <Segmented
              value={profile.minutes}
              onChange={(v) => setProfile({ minutes: v })}
              options={[
                { value: 10, label: '10 min' },
                { value: 20, label: '20 min' },
                { value: 30, label: '30 min' },
              ]}
            />
          </Row>
          <Row title="Appearance">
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
        </Card>
      </section>

      <section className="mt-9">
        <h2 className="font-mc-serif text-2xl">Your data</h2>
        <p className="text-mc-muted">
          {native
            ? 'Progress is kept on this iPad, and a dated copy is put in the Files app under Keyward each day you practise. Save a backup to carry it to another device.'
            : 'Progress is kept in this browser on this device. Save a backup now and then, and use it to move to another browser or device.'}
        </p>
        <div className="mt-3 flex flex-wrap gap-3">
          <Button
            variant="soft"
            onClick={() => {
              setCopied(false);
              setSaving(true);
            }}
          >
            Save a backup
          </Button>
          <Button
            variant="soft"
            onClick={() => {
              setBackupNote(null);
              setChecked(null);
              setRestored(false);
              setBackup(true);
            }}
          >
            Restore from a backup
          </Button>
          <Button variant="danger" onClick={() => setConfirmReset(true)}>
            Start over
          </Button>
        </div>
      </section>

      <section className="mt-9">
        <h2 className="font-mc-serif text-2xl">About</h2>
        <Card className="mt-3 p-5 text-[1.1rem] leading-relaxed text-mc-muted">
          <p>
            Keyward teaches piano the way studies of learning suggest it should be taught. Every choice, and how strong the evidence for it is, is set
            out on the method page.
          </p>
          <Button variant="soft" size="sm" className="mt-3" onClick={() => onGo('method')}>
            Read the method
          </Button>
          <p className="mt-4">Keyward collects nothing about you, and the work of others it contains is credited here.</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <Button variant="soft" size="sm" onClick={() => setAbout('privacy')}>
              Privacy
            </Button>
            <Button variant="soft" size="sm" onClick={() => setAbout('credits')}>
              Acknowledgements
            </Button>
          </div>
        </Card>
      </section>

      <Sheet open={about === 'privacy'} onClose={() => setAbout(null)} title="Privacy" wide>
        <PrivacyText />
      </Sheet>
      <Sheet open={about === 'credits'} onClose={() => setAbout(null)} title="Acknowledgements" wide>
        <CreditsText />
      </Sheet>

      <Sheet open={timing} onClose={() => setTiming(false)} title="Timing check" wide>
        <p className="mb-2 text-mc-muted">Play any key to begin. After the count in, play a key exactly with each click, eight times, as you normally would.</p>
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
        <p className="mb-4 text-mc-muted">
          Save your progress as a file, or copy it and paste it somewhere safe such as a note. Either can be restored later, here or on another
          device.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button onClick={download}>Save as a file</Button>
          <Button variant="soft" onClick={() => void copyBackup()}>
            {copied === true ? 'Copied' : 'Copy to the clipboard'}
          </Button>
        </div>
        {copied === 'failed' && <p className="mt-3 text-[1.05rem] text-mc-muted">Copying is not allowed here. Select the text below and copy it by hand.</p>}
        {saving && (
          <textarea
            readOnly
            className="mc-selectable mt-4 h-32 w-full rounded-2xl border border-mc-line bg-mc-bg p-3 font-mono text-[0.85rem] text-mc-muted"
            value={exportData()}
            onFocus={(e) => e.currentTarget.select()}
          />
        )}
      </Sheet>

      <Sheet open={backup} onClose={() => setBackup(false)} title="Restore from a backup">
        <p className="mb-3 text-mc-muted">Choose your backup file, or paste its contents below. This replaces the progress {native ? 'on this iPad' : 'in this browser'}.</p>
        <label className="mb-3 inline-flex h-11 cursor-pointer items-center rounded-full bg-mc-raised px-5 font-semibold active:scale-[0.97]">
          Choose a file
          <input type="file" accept=".json,application/json,text/plain" className="sr-only" onChange={(e) => void restoreFile(e.target.files?.[0])} />
        </label>
        <textarea
          className="mc-selectable h-40 w-full rounded-2xl border border-mc-line bg-mc-bg p-3 font-mono text-[0.85rem] text-mc-ink"
          value={paste}
          onChange={(e) => {
            setPaste(e.target.value);
            setChecked(null);
          }}
          placeholder="Paste the contents of your backup file"
        />
        {backupNote && <p className="mt-2 text-[1.05rem] text-mc-muted">{backupNote}</p>}
        {checked && (
          <p className="mt-2 text-[1.05rem] text-mc-ink">
            This backup holds {checked}. It replaces the progress {native ? 'on this iPad' : 'in this browser'}.
          </p>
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
                  setBackupNote(ok ? 'Restored. If it was the wrong backup, Undo puts back what was here.' : 'That does not look like a Keyward backup. Nothing was changed.');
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
        <p className="text-[1.05rem] leading-relaxed text-mc-muted">This erases all lessons, pieces and review history {native ? 'on this iPad' : 'in this browser'}. Your settings stay, and so does the music you opened yourself. It cannot be undone, so save a backup first if you might want it back.</p>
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
