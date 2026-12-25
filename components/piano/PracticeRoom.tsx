'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { instrument } from '@/lib/piano/audio/instrument';
import { TakePlayer } from '@/lib/piano/audio/replay';
import { currentStage, getPiece, isBookPiece, isFitted, leansOn, pieceInfo, pieceScore } from '@/lib/piano/content/catalog';
import { notAttempted, type FlowResult, type Take } from '@/lib/piano/engine/flow';
import { midi } from '@/lib/piano/input/midi';
import {
  applyResult,
  backMessage,
  backTask,
  eased,
  firstDayBack,
  gentleTask,
  isAwaited,
  isKept,
  isSecure,
  newPieceState,
  nextTask,
  skipTrial,
  trialPending,
  waitSummary,
  type PieceState,
  type Task,
  type Verdict,
} from '@/lib/piano/learn/coach';
import { aimCopy, applyAim, judgeAim, modelStrength, openAims, type Aim, type Picture } from '@/lib/piano/learn/music';
import type { PartId } from '@/lib/piano/learn/parts';
import { performing } from '@/lib/piano/learn/perform';
import { readsStaff } from '@/lib/piano/learn/planner';
import { outcomeFromAccuracy } from '@/lib/piano/learn/srs';
import { usePiano } from '@/lib/piano/learn/store';
import { applyTogether, LISTEN_FOR, sharedParts, takePart, togetherCopy, togetherOf, type Together } from '@/lib/piano/learn/together';
import { sliceScore } from '@/lib/piano/music/score';
import type { Hand } from '@/lib/piano/music/theory';
import { readingMs, useHints, useInputMode, usePlaysAlong, usePracticeTimer, useQuietRemote, useRemote, useWakeLock } from './hooks';
import HowToPlay, { isEveryNote, OwnMusic, type Own, type Way } from './HowToPlay';
import PlaySurface from './PlaySurface';
import { useOnward } from './session';
import TouchPicture from './TouchPicture';
import { Button, Dots, Icon, IconButton, Moment, Pill } from './ui';

/** What it means to have done it, for the screen that says so. */
const AFTER: Record<Aim, string> = {
  voice: 'Two hands at two strengths, on purpose. Now a listener hears the tune first.',
  shape: 'The phrases went somewhere and came home again, as a sentence does when someone means it.',
  heart: 'You carry this one with you now, to any piano.',
};

/** An aim in the middle of a sentence about next time. */
function later(aim: Aim): string {
  return aim === 'voice' ? 'you can bring its tune out over the other hand' : aim === 'shape' ? 'you can shape its phrases' : 'you can try it by heart';
}

/**
 * Why the whole piece is on the stand with the app playing the rest: it opens
 * a piece that is ahead of the learner, it opens a first day back, it closes a
 * visit, or they asked for it.
 */
type Joint = 'open' | 'back' | 'close' | 'asked';

/** The most times it is played before the first phrase is taken up, and how long it may last for a second time. */
const OPENINGS = 2;
const OPEN_TWICE = 100;

type Stage = 'play' | 'reflect' | 'verdict' | 'learned' | 'timeup';

/** Two presses closer together than this are one. */
const TWICE_MS = 700;

/** How often an aim is tried in one visit. After that it is left to settle until the piece comes round again. */
const AIM_TRIES = 3;

function statsLine(result: FlowResult): string {
  if (result.mode === 'wait') return waitSummary(result);
  const pct = Math.round(result.accuracy * 100);
  const timing = `${Math.round(result.onTime * 100)} percent on the beat`;
  return `${pct} percent of the notes, ${timing}`;
}

/** The minutes to keep at the end of a visit for the whole piece. Where the app waits for the learner it takes them longer than it says. */
function closingMinutes(t: Together): number {
  return (t.seconds * (t.tempoPct > 0 ? 1.1 : 1.25) + 15) / 60;
}

/** How long a reply stays up before the next run begins by itself. Longer replies get longer, and a miss gets time to look at the marks. */
function readTime(message: string, passed: boolean): number {
  const reading = 1400 + message.length * 42;
  return passed ? Math.min(7000, Math.max(2600, reading)) : Math.min(8500, Math.max(5500, reading));
}

export default function PracticeRoom({ pieceId, minutes, onClose }: { pieceId: string; minutes?: number; onClose: (finished?: boolean) => void }) {
  const own = usePiano((s) => s.own);
  // Read again when the learner's own music changes, since a piece of it can be given another name here.
  const piece = useMemo(() => {
    void own;
    return getPiece(pieceId);
  }, [own, pieceId]);
  const info = useMemo(() => pieceInfo(pieceId), [pieceId]);
  const full = useMemo(() => pieceScore(pieceId), [pieceId]);
  const stored = usePiano((s) => s.pieces[pieceId]);
  const lessons = usePiano((s) => s.lessons);
  const kept = usePiano((s) => s.recordings[pieceId]);
  const setPiece = usePiano((s) => s.setPiece);
  const keepRecording = usePiano((s) => s.keepRecording);
  const reviewCard = usePiano((s) => s.reviewCard);
  const addCards = usePiano((s) => s.addCards);
  const inputMode = useInputMode();
  const playersOn = usePiano((s) => s.settings.players);
  const setSettings = usePiano((s) => s.setSettings);
  const setProfile = usePiano((s) => s.setProfile);
  const removeOwn = usePiano((s) => s.removeOwn);

  // A piece that leans on lessons still ahead is not opened with a play through that could only show what is missing.
  // They play a part of it and the app the rest, or where the app is not to play along, it starts at its first phrase.
  const beyond = leansOn(pieceId).some((id) => !lessons[id]?.done);
  const fitted = useMemo(() => isFitted(pieceId), [pieceId]);
  const alone = !usePlaysAlong();
  const parts = useMemo(() => sharedParts(info, full), [full, info]);
  const [state, setState] = useState<PieceState>(() => {
    const now = stored ?? newPieceState(info);
    return beyond && alone && parts.length === 0 && trialPending(now) ? skipTrial(now) : now;
  });
  // The first day at the piano after a week or more. A piece they know something of opens with all of it, and the rest of that day is gentle.
  const [back, setBack] = useState<'first' | 'later' | null>(() => (firstDayBack(usePiano.getState().days) ? (isAwaited(stored) ? 'first' : 'later') : null));
  const [run, setRun] = useState(0);
  const [stage, setStage] = useState<Stage>('play');
  const stageRef = useRef<Stage>('play');
  stageRef.current = stage;
  const [verdict, setVerdict] = useState<{ v: Verdict; stats: string; picture?: Picture } | null>(null);
  const [free, setFree] = useState<Own | null>(null);
  const [options, setOptions] = useState(false);
  const [modelOnce, setModelOnce] = useState(false);
  // A quiet word in place of the task's prompt, as after a run in which nothing was played.
  const [aside, setAside] = useState<string | null>(null);
  // What was just played, kept so that it can be heard back.
  const [take, setTake] = useState<Take | null>(null);
  const [replay, setReplay] = useState<{ take: Take; key: number } | null>(null);
  // The first time through a piece with the app is the thing to hear back, so until it has been heard once that is the main choice.
  const [heard, setHeard] = useState(false);
  const heardAt = useRef(0);
  // The learned piece, heard back from the screen that says so.
  const [encore, setEncore] = useState(false);
  const [encored, setEncored] = useState(false);
  const encorePlayer = useRef<TakePlayer | null>(null);
  // A learned piece has been played through and is still there. Once is enough.
  const kept1 = useRef(false);
  /** Whether this visit has graded the review of a learned piece yet. */
  const graded = useRef(false);
  const [ending, setEnding] = useState<'time' | 'enough' | 'kept' | 'aim'>('time');
  // Once a piece is learned there is more to do with it than play it through: what is being worked on now, and how often it was tried.
  const [aim, setAim] = useState<Aim | null>(null);
  const [aimDone, setAimDone] = useState<Aim | null>(null);
  const aimTries = useRef(0);
  // A timed run that has ended and is waiting out the pause before its reply.
  const pending = useRef<FlowResult | null>(null);
  const judgeNow = useRef<(result: FlowResult) => boolean>(() => false);
  const startedAt = useRef(performance.now());
  const notesPlayed = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const warned = useRef(false);

  // Inside the day's session, the way out of a finished piece is the way on to the next part.
  const { label: onward, session } = useOnward('Done');
  useWakeLock(true);
  usePracticeTimer(() => notesPlayed.current);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      encorePlayer.current?.stop();
    },
    [],
  );

  const task: Task | null = useMemo(() => {
    if (back === 'first') return backTask(info, state);
    const next = nextTask(info, state);
    return back && next ? gentleTask(state, next) : next;
  }, [back, info, state]);

  // The whole piece as they would play it now, with the app taking the rest. Where the app is not to play along,
  // it is only how a piece ahead of them begins: its lowest line by itself, with the rest in their head.
  const level = alone ? 1 : currentStage((id) => lessons[id]?.done === true);
  const share = useMemo(() => togetherOf(info, state, full, level, undefined, back), [back, full, info, level, state]);
  const [joint, setJoint] = useState<Joint | null>(() => (!share ? null : back === 'first' && !alone ? 'back' : trialPending(state) && beyond ? 'open' : null));
  const together = joint && !free && !aim ? share : null;
  /** How often it has been played to open the piece, and whether it is played again before the phrases begin. */
  const openings = useRef(0);
  const again = useRef(false);
  /** Something was practised since the visit began, a phrase was just made secure, and the visit has had its closing. */
  const worked = useRef(false);
  const due = useRef(false);
  const closed = useRef(false);
  /** One spot would not come today, however it was tried. The visit is brought to its close, and it waits for tomorrow. */
  const enough = useRef(false);

  const trial = !free && !together && task?.scope.type === 'trial';
  // Whether the app can tell how firmly a key is struck: over MIDI, from a keyboard that has touch.
  const feels = inputMode === 'midi' && !midi.touchless;
  const aims = useMemo(() => openAims(info, state, { lessons, midi: feels }), [info, feels, lessons, state]);
  const words = aim ? aimCopy(aim, info) : together ? togetherCopy(together, joint === 'close' ? 'close' : joint === 'back' ? 'back' : 'open', { sound: info.sound, alone }) : null;
  // Someone who cannot read the page yet is shown the keys the first time through each step, and finds them alone after that.
  const readsPage = readsStaff(lessons);

  // What is on the stand right now: the coach's task, or the learner's own choice.
  const view = useMemo(() => {
    const plain = { only: null, partner: false, hints: 'delay' as 'delay' | 'always' };
    if (free) {
      const [from, to] = free.section < 0 ? [0, info.measures - 1] : info.sections[free.section];
      const hands: Hand[] = free.hands === 'both' ? info.hands : [free.hands];
      return { ...plain, from, to, hands, mode: free.mode, tempoPct: free.tempoPct, stopAfter: null, followOctave: false, accompanied: true };
    }
    if (together) {
      return {
        ...plain,
        from: together.from,
        to: together.to,
        hands: modelOnce ? info.hands : together.hands,
        mode: modelOnce ? ('listen' as const) : together.tempoPct > 0 ? ('tempo' as const) : ('wait' as const),
        tempoPct: modelOnce || together.tempoPct === 0 ? 85 : together.tempoPct,
        only: modelOnce ? null : together.mine,
        partner: !modelOnce,
        hints: together.keys ? ('always' as const) : ('delay' as const),
        stopAfter: null,
        followOctave: false,
        accompanied: false,
      };
    }
    if (aim) {
      return {
        ...plain,
        from: 0,
        to: info.measures - 1,
        hands: info.hands,
        mode: modelOnce ? ('listen' as const) : ('wait' as const),
        tempoPct: 90,
        // Someone who has lost their way without the page is shown it again before long.
        stopAfter: aim === 'heart' && !modelOnce ? { hints: 3, wrong: 6 } : null,
        followOctave: false,
        accompanied: true,
      };
    }
    if (!task) return null;
    const first = task.scope.type === 'section' && (state.sections[task.scope.index]?.tries ?? 0) === 0;
    return {
      ...plain,
      hints: task.scope.type === 'back' || (!readsPage && first && task.mode === 'wait') ? ('always' as const) : ('delay' as const),
      from: task.from,
      to: task.to,
      hands: task.hands,
      mode: modelOnce ? ('listen' as const) : task.mode,
      tempoPct: task.mode === 'wait' ? 85 : task.tempoPct,
      stopAfter: modelOnce ? null : (task.stopAfter ?? null),
      // A first play through begun on the wrong C still shows the piece is known.
      followOctave: !modelOnce && task.scope.type === 'trial',
      accompanied: task.scope.type !== 'trial' && task.scope.type !== 'focus',
    };
  }, [aim, free, info, modelOnce, readsPage, state.sections, task, together]);

  // The stand changes only when a run begins. While a verdict is on screen it
  // still shows the music that was just played, marks and all, and the next
  // run does not start underneath it.
  const [stand, setStand] = useState({ run, view });
  if (stand.run !== run) setStand({ run, view });
  const shown = stand.run === run ? stand.view : view;

  // The strings and bass play with the learner, except where the notes themselves are the question: in the
  // first play through, and in a trouble spot taken out to be mended. Nor where the app has the other notes.
  const joined = shown !== null && !shown.partner && (shown.mode === 'listen' || shown.accompanied);
  const canJoin = full.players.length > 0 && !alone;

  const score = useMemo(() => (shown ? sliceScore(full, shown.from, shown.to) : full), [full, shown]);
  // Early pieces are shown as a picture of their shape until reading has been taught.
  // A piece from the first stage is shown as its shape until the learner reads what it is written in:
  // the treble staff for the right hand alone, the bass clef for the left, both staves for both hands.
  const reads = info.hands.length === 2 ? lessons['grand-staff']?.done === true : info.hands[0] === 'L' ? lessons['bass-clef']?.done === true : readsPage;
  const page = piece.stage === 1 && !reads ? ('contour' as const) : ('staff' as const);
  // By heart means without the page. It comes back with the reply, to see what slipped away.
  const display = !free && aim === 'heart' && stage === 'play' && !modelOnce ? ('hidden' as const) : page;
  // What the app plays to be heard is played to be copied: the tune above the rest, and each phrase with a shape.
  const played = useMemo(() => performing(full, info), [full, info]);
  const strength = useMemo(
    () => (aim && !free && info.tune ? modelStrength(aim, info.tune, info.sections, full.measureStarts, full.totalBeats) : played),
    [aim, free, full, info, played],
  );

  const proceed = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    setVerdict(null);
    setAside(null);
    setTake(null);
    setReplay(null);
    if (kept1.current) {
      kept1.current = false;
      // Played through and still there. Now there is something to do with it. A piece the day closes on is
      // there to end on something that goes well, so for that one it is only offered.
      const closing = minutes !== undefined && minutes < 3;
      if (aims.length > 0 && !aimDone && aimTries.current === 0 && !closing) {
        setAim(aims[0]);
        setStage('play');
        setRun((r) => r + 1);
        return;
      }
      setEnding('kept');
      setStage('timeup');
      return;
    }
    if (aim && (aimDone || aimTries.current >= AIM_TRIES)) {
      setAim(null);
      setEnding('aim');
      setStage('timeup');
      return;
    }
    const elapsed = (performance.now() - startedAt.current) / 60000;
    const stop = (why: 'time' | 'enough' = 'time') => {
      enough.current = false;
      warned.current = true;
      setJoint(null);
      setEnding(why);
      setStage('timeup');
    };
    let next = joint;
    if (joint === 'back' || (joint === 'open' && !again.current)) next = null;
    if (joint === 'close') {
      closed.current = true;
      next = null;
      if (enough.current) return stop('enough');
      if (minutes !== undefined && !warned.current) return stop();
    }
    if (enough.current && next === null && !aim && !free) {
      if (!share || alone || closed.current) return stop('enough');
      next = 'close';
    }
    if (next === null && !aim && !free && share && !alone && worked.current) {
      // The visit ends on the whole piece, while there is still time for it. With no time set, it comes as each phrase is made secure.
      const time = minutes !== undefined ? !closed.current && !warned.current && elapsed >= minutes - closingMinutes(share) && elapsed < minutes + 1 : due.current;
      if (time) next = 'close';
      due.current = false;
    }
    if (next !== 'close' && minutes !== undefined && elapsed >= minutes && !warned.current) return stop();
    setJoint(next);
    setStage('play');
    setRun((r) => r + 1);
  }, [aim, aimDone, aims, alone, free, joint, minutes, share]);
  // A reply moves on by itself after a while, and by then more may be known than when it went up.
  const onward1 = useRef(proceed);
  onward1.current = proceed;

  /** Work on one of the things there are to do with a learned piece. */
  const begin = useCallback((next: Aim) => {
    if (timer.current) clearTimeout(timer.current);
    kept1.current = false;
    aimTries.current = 0;
    encorePlayer.current?.stop();
    setEncore(false);
    setAimDone(null);
    setAim(next);
    setFree(null);
    setJoint(null);
    setModelOnce(false);
    setOptions(false);
    setVerdict(null);
    setAside(null);
    setTake(null);
    setReplay(null);
    setStage('play');
    setRun((r) => r + 1);
  }, []);

  /** Change who decides what is played, from the sheet: the coach, a part of the whole piece, or the learner on their own. */
  const play = useCallback(
    (way: { part?: PartId; own?: Own }) => {
      if (timer.current) clearTimeout(timer.current);
      kept1.current = false;
      if (way.part) {
        const next = takePart(state, way.part);
        if (next !== state) {
          setState(next);
          setPiece(pieceId, next);
        }
      }
      setAim(null);
      setAimDone(null);
      setFree(way.own ?? null);
      setJoint(way.part ? 'asked' : null);
      setModelOnce(false);
      setOptions(false);
      setVerdict(null);
      setAside(null);
      setTake(null);
      setReplay(null);
      setStage('play');
      setRun((r) => r + 1);
    },
    [pieceId, setPiece, state],
  );

  /** Leave it for today, before or after a try. */
  const leaveAim = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    setAim(null);
    setVerdict(null);
    setAside(null);
    setTake(null);
    setReplay(null);
    setEnding('aim');
    setStage('timeup');
  }, []);

  // The coach plays a phrase before asking for it, and so does practice of one's own that is set to listen.
  const hearing = stage === 'play' && !modelOnce && (free ? free.mode === 'listen' : !aim && !together && task?.mode === 'listen');
  const modelFrom = useRef(0);
  const hearModel = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    // It is being played already, so it starts over.
    if (hearing) {
      setRun((r) => r + 1);
      return;
    }
    // The button that started it stops it, and it is the learner's turn again.
    if (modelOnce) {
      if (performance.now() - modelFrom.current < TWICE_MS) return;
      setModelOnce(false);
      setRun((r) => r + 1);
      return;
    }
    modelFrom.current = performance.now();
    // Asked for in the pause after a run, it must not throw the run away. The reply comes first.
    if (pending.current) {
      const result = pending.current;
      pending.current = null;
      judgeNow.current(result);
      return;
    }
    setVerdict(null);
    setAside(null);
    setTake(null);
    setReplay(null);
    setModelOnce(true);
    setStage('play');
    setRun((r) => r + 1);
  }, [hearing, modelOnce]);

  /** On from a closing screen, for one who is not done yet. What was worked on is behind them, so the piece is played as it is. */
  const goOn = useCallback(() => {
    // Out of time is not out of tries, so what was being worked on goes on.
    if (ending === 'kept' || ending === 'aim') {
      setAimDone(null);
      aimTries.current = AIM_TRIES;
    }
    proceed();
  }, [ending, proceed]);

  /** Hear what was just played, or stop hearing it. The reply stays up until the learner moves on. */
  const hearMine = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    heardAt.current = performance.now();
    setHeard(true);
    setReplay((now) => (now || !take ? null : { take, key: Date.now() }));
  }, [take]);

  /** Keep a play through of the whole piece. The first is kept whatever it was like, so that there is something to look back on. After it, the good ones. */
  const keep = useCallback(
    (result: FlowResult, good: boolean) => {
      if (result.take && result.take.notes.length >= 3 && !result.cutShort && (good || !usePiano.getState().recordings[pieceId])) keepRecording(pieceId, result.take);
    },
    [keepRecording, pieceId],
  );

  const judge = useCallback(
    (result: FlowResult): boolean => {
      if (!task) return false;
      const out = applyResult(info, state, task, result);
      setState(out.state);
      setPiece(pieceId, out.state);
      setBack((b) => b && 'later');
      if (out.verdict.enough) enough.current = true;
      if (task.scope.type !== 'trial' && task.scope.type !== 'back') worked.current = true;
      if (task.scope.type === 'section' && isSecure(info, out.state, task.scope.index)) due.current = true;
      if (!out.verdict.learned && !state.learned && (task.scope.type === 'trial' || task.scope.type === 'whole')) keep(result, out.verdict.passed);
      // A learned piece's review is graded once a visit, on its first whole play through: that is the honest
      // test of what stayed. A miss is graded as forgotten, so the piece comes back soon, not in weeks.
      if (state.learned && task.scope.type === 'whole' && !result.cutShort && !graded.current) {
        graded.current = true;
        reviewCard(`piece:${pieceId}`, out.verdict.passed ? outcomeFromAccuracy(result.accuracy, result.clean) : 'again');
      }
      // A first play through that was stopped early is not a score to be shown.
      const stats = task.scope.type === 'back' || (task.scope.type === 'trial' && result.cutShort) ? '' : statsLine(result);
      setVerdict({ v: out.verdict, stats });
      if (out.verdict.learned) {
        addCards([`piece:${pieceId}`]);
        reviewCard(`piece:${pieceId}`, 'good');
        if (result.take) keepRecording(pieceId, result.take);
        instrument.chime();
        setStage('learned');
        return true;
      }
      // Each later play through of a learned piece replaces the last, so then and now can be compared.
      if (state.learned && out.verdict.passed && result.take) keepRecording(pieceId, result.take);
      // A learned piece played through and found in good order, or won back after going rusty. Once is enough.
      if (state.learned && out.verdict.passed && isKept(out.state)) kept1.current = true;
      if (out.verdict.passed && !out.verdict.plain) instrument.chime();
      setStage('verdict');
      timer.current = setTimeout(() => onward1.current(), readTime(`${out.verdict.message} ${out.verdict.aside ?? ''}`, out.verdict.passed));
      return false;
    },
    [addCards, info, keep, keepRecording, pieceId, reviewCard, setPiece, state, task],
  );
  judgeNow.current = judge;

  /** Open the plan. Nothing moves on underneath it. */
  const openOptions = useCallback(() => {
    // A run that has just ended gets its reply before anything covers the stand.
    if (pending.current) {
      const result = pending.current;
      pending.current = null;
      if (timer.current) clearTimeout(timer.current);
      // If that run finished the piece, the screen that says so is what to show.
      if (judgeNow.current(result)) return;
    }
    // A reply that is up stays up until the learner moves on, and their own playing stops sounding.
    if (timer.current) clearTimeout(timer.current);
    setReplay(null);
    setOptions(true);
  }, []);

  const onDone = useCallback(
    (result: FlowResult | null) => {
      // A result can only belong to the run on the stand. Once a reply is up there is no such run,
      // and nothing that arrives then may be judged against the step that comes after it.
      if (stageRef.current !== 'play') return;
      if (modelOnce) {
        setModelOnce(false);
        setRun((r) => r + 1);
        return;
      }
      // A timed run in which no key was touched, or only a note or two, is not an
      // attempt. Nothing is counted, and it waits at the gate until the learner is back.
      const idle = result ? notAttempted(result) : null;
      if (idle) {
        setAside(
          idle === 'nothing'
            ? 'Nothing was played, so nothing was counted. It will wait for you.'
            : 'Only a note or two was played, so nothing was counted. It will wait for you.',
        );
        setRun((r) => r + 1);
        return;
      }
      // A few stray notes are not worth hearing back.
      setTake(result?.take && result.take.notes.length >= 3 && !result.cutShort ? result.take : null);
      // What they opened for themselves and have now played is their song, and opens every session until it is learned.
      if (!session && !state.learned && result && result.correctNotes > 0 && isBookPiece(pieceId)) setProfile({ song: pieceId });
      if (free) {
        if (result && result.totalNotes === 0) {
          // A part where the chosen hand only rests.
          setVerdict({ v: { passed: true, plain: true, message: 'That hand has nothing to play in this phrase.', learned: false }, stats: 'Choose another phrase, or both hands.' });
        } else if (result) {
          notesPlayed.current += result.totalNotes;
          setVerdict({ v: { passed: result.accuracy >= 0.87, message: 'Your own practice. Nothing is recorded.', learned: false }, stats: statsLine(result) });
        } else {
          // Heard once. It does not go round again by itself.
          setVerdict({ v: { passed: true, message: 'That is how it goes.', learned: false }, stats: 'Continue to hear it again.' });
        }
        setStage('verdict');
        return;
      }
      if (together && joint) {
        if (!result) return;
        notesPlayed.current += result.totalNotes;
        setAside(null);
        const closing = joint === 'close';
        if (joint === 'open') openings.current += 1;
        const time = minutes === undefined || (performance.now() - startedAt.current) / 60000 < minutes;
        const more = joint === 'asked' || (joint === 'open' && !alone && time && openings.current < OPENINGS && together.seconds <= OPEN_TWICE);
        again.current = more;
        const out = applyTogether(state, together, result, { closing, more, beat: back === null });
        // On a first day back the piece goes on a step easier than it was left.
        const after = back === 'first' ? eased(info, out.state) : out.state;
        setState(after);
        setPiece(pieceId, after);
        setBack((b) => b && 'later');
        if (together.whole) keep(result, out.went);
        if (out.went) instrument.chime();
        setVerdict({ v: { passed: out.went, plain: !out.went || joint === 'back', message: joint === 'back' ? backMessage(info, out.state, after) : out.message, learned: false }, stats: result.take && !result.cutShort ? `Hear it back. ${LISTEN_FOR[together.part]}` : '' });
        // There is something to hear back, so nothing moves on until the learner does.
        setStage('verdict');
        return;
      }
      if (aim) {
        if (!result) return;
        notesPlayed.current += result.totalNotes;
        setAside(null);
        const out = judgeAim(aim, info, result);
        // Where nothing could be judged it was no try, but it does not go round for ever either.
        aimTries.current += out.void ? AIM_TRIES : 1;
        const next = applyAim(state, aim, out.passed);
        setState(next);
        setPiece(pieceId, next);
        if (out.passed) {
          setAimDone(aim);
          instrument.chime();
          if (result.take) keepRecording(pieceId, result.take);
        }
        const last = !out.passed && !out.void && aimTries.current >= AIM_TRIES;
        setVerdict({
          v: { passed: out.passed, message: out.message, learned: false, aside: last ? 'That is enough of it for today. It will be there when the piece comes back.' : undefined },
          stats: aim === 'heart' && !result.cutShort ? waitSummary(result) : '',
          picture: out.picture,
        });
        // There is something to look at, so nothing moves on until the learner does.
        setStage('verdict');
        return;
      }
      if (!task) return;
      if (!result) {
        const out = applyResult(info, state, task, null);
        setState(out.state);
        setPiece(pieceId, out.state);
        setRun((r) => r + 1);
        return;
      }
      notesPlayed.current += result.totalNotes;
      setAside(null);
      if (task.mode === 'tempo') {
        // A moment to judge it yourself before the verdict appears.
        setStage('reflect');
        pending.current = result;
        timer.current = setTimeout(() => {
          pending.current = null;
          judge(result);
        }, 1500);
      } else {
        judge(result);
      }
    },
    [aim, back, alone, free, info, joint, judge, keep, keepRecording, minutes, modelOnce, pieceId, session, setPiece, setProfile, state, task, together],
  );

  /** The learner says the piece is new. So they play a part of it that fits, with the app, and then it is taught from its beginning. */
  const teachFromStart = useCallback(() => {
    const next = skipTrial(state);
    setState(next);
    setPiece(pieceId, next);
    setAside(null);
    if (share) setJoint('open');
    setRun((r) => r + 1);
  }, [pieceId, setPiece, share, state]);

  /** The recording kept when the piece was learned, played from the screen that says so. */
  const hearEncore = useCallback(() => {
    const player = (encorePlayer.current ??= new TakePlayer());
    if (encore) {
      player.stop();
      setEncore(false);
      return;
    }
    const recording = kept?.latest ?? kept?.first;
    if (!recording) return;
    heardAt.current = performance.now();
    setEncore(true);
    setEncored(true);
    player.play(recording.take, { score: full, players: true, onDone: () => setEncore(false) });
  }, [encore, full, kept]);

  // Once they have asked to hear themselves, the way on stands where the finger has just been. A second tap is not a wish to leave.
  const once = (go: () => void) => () => {
    if (performance.now() - heardAt.current >= TWICE_MS) go();
  };
  const onwards = once(proceed);
  const finish = once(() => onClose(true));
  const passOver = () => onDone(null);
  const hints = useHints();
  // Their own playing comes first, the first time they have gone through a piece with the app.
  const hearFirst = stage === 'verdict' && together !== null && take !== null && !heard;
  // And so it does when a piece is learned: the play through that did it is the thing to hear.
  const encoreFirst = stage === 'learned' && kept !== undefined && !encored;
  // The first play through of a piece can be declined from the piano: the top key says it is new.
  const declines = trial && stage === 'play' && !modelOnce;
  const leaves = aim !== null && !free && stage === 'play' && !modelOnce;
  // While the plan is open in front, the piano's keys do nothing to what is behind it.
  useRemote(
    {
      // At time up the main choice is to stop, so the top key does that.
      primary: hearFirst ? hearMine : encoreFirst ? hearEncore : stage === 'verdict' ? onwards : stage === 'timeup' || stage === 'learned' ? finish : hearing ? passOver : declines ? teachFromStart : leaves ? leaveAim : undefined,
      // After a run the bottom key plays it back, since what they have just played is what a player most wants to hear.
      secondary: stage === 'timeup' ? goOn : stage === 'learned' ? (encoreFirst ? finish : kept ? hearEncore : undefined) : hearFirst ? proceed : stage === 'verdict' ? (take ? hearMine : undefined) : hearModel,
    },
    !options,
  );
  // The screens that close a piece are there to be seen before a press takes them away.
  // So is what a learned piece asks for next, since the key that led there is the one that leaves it.
  useQuietRemote(`${stage} ${aim ?? ''}`, undefined, stage === 'learned' || stage === 'timeup' || leaves);

  /** The close button. What it does depends on where things stand, and nothing played is ever thrown away by it. */
  const close = useCallback(() => {
    // A run that has just ended gets its reply first. If it finished the piece, the screen that says so is what to show.
    if (pending.current) {
      const result = pending.current;
      pending.current = null;
      if (timer.current) clearTimeout(timer.current);
      if (judgeNow.current(result)) return;
    }
    const at = stageRef.current;
    if (at === 'learned' || at === 'timeup') {
      // On a closing screen of a part of the day's session, closing means stopping for today. Going on has its own button.
      if (session) session.stop();
      else onClose(true);
      return;
    }
    // Once the time for this piece is up, or a learned piece has had its play through, the part is done.
    // Closing leads to the screen that says so, with the way on, and not to a part marked as left part way.
    const elapsed = (performance.now() - startedAt.current) / 60000;
    const timeIsUp = minutes !== undefined && (warned.current || elapsed >= minutes);
    if (kept1.current || aim !== null || timeIsUp) {
      if (timer.current) clearTimeout(timer.current);
      setVerdict(null);
      setAside(null);
      setTake(null);
      setReplay(null);
      setEnding(kept1.current ? 'kept' : aim ? 'aim' : 'time');
      setAim(null);
      setJoint(null);
      kept1.current = false;
      warned.current = true;
      setStage('timeup');
      return;
    }
    onClose(false);
  }, [aim, minutes, onClose, session]);

  const way: Way = free ? { kind: 'own' } : aim ? { kind: 'aim', id: aim } : together ? { kind: 'part', id: together.part } : { kind: 'coach' };
  // Until the lesson that explains it, a beat comes with a word on what it does.
  const asks = task && task.mode === 'tempo' && !lessons['steady-beat']?.done ? 'It counts you in, and you play along with the clicks. Keep going even if a note slips.' : task?.prompt;
  const everyNote = info.hands.length === 2 && isEveryNote(free);
  const title = free ? (everyNote ? 'Both hands' : 'Your own practice') : modelOnce ? 'Listen' : (words?.title ?? task?.title ?? '');
  const prompt = free
    ? everyNote
      ? 'All of it, as slowly as you like. The music waits for you.'
      : 'You choose what to play. The coach waits until you switch back.'
    : modelOnce
      ? aim === 'voice'
        ? 'Hear how the tune stands out from the other hand. Then it is your turn again.'
        : aim === 'shape'
          ? 'Hear each phrase grow and settle. Then it is your turn again.'
          : (info.sound ?? 'Hear how it goes, then it is your turn again.')
      : (words?.prompt ?? asks ?? '');

  // The ways on from the screens that close a piece. The one to take first is at the right, where the top key is.
  const hearIt = kept && (
    <Button variant={encoreFirst ? 'primary' : 'soft'} size="lg" onClick={hearEncore} icon={encore ? <Icon.Stop size={20} /> : <Icon.Ear size={22} />} hint={encoreFirst ? hints.top : hints.bottom}>
      {encore ? 'Stop' : 'Hear yourself'}
    </Button>
  );
  const goOnward = (
    <Button size="lg" variant={encoreFirst ? 'soft' : 'primary'} onClick={finish} hint={encoreFirst ? hints.bottom : hints.top}>
      {onward}
    </Button>
  );

  return (
    <div className="absolute inset-0 z-40 flex flex-col bg-mc-bg mc-safe-top mc-safe-bottom">
      {stage === 'learned' || stage === 'timeup' ? (
        <>
          <header className="flex h-16 shrink-0 items-center gap-2 px-3">
            {/* On the closing screen of a part of the day's session, closing means stopping for today. Going on has its own button. */}
            <IconButton label="Close" onClick={close}>
              <Icon.Close />
            </IconButton>
            {stage === 'timeup' && <span className="min-w-0 flex-1 truncate font-mc-serif text-[1.5rem]">{piece.title}</span>}
          </header>
          <div className="min-h-0 flex-1">
            {stage === 'learned' ? (
              <Moment
                tick
                over="Piece learned"
                title={piece.title}
                left={encoreFirst ? goOnward : hearIt}
                right={
                  <>
                    {aims.length > 0 && (
                      <Button variant="line" size="lg" onClick={() => begin(aims[0])}>
                        {aimCopy(aims[0], info).name}
                      </Button>
                    )}
                    {encoreFirst ? hearIt : goOnward}
                  </>
                }
              >
                <div className="mc-fade-up max-w-2xl space-y-2 text-[1.35rem] leading-relaxed text-mc-muted">
                  <p>{verdict?.v.message}</p>
                  {kept && <p>That last play through is kept under Progress</p>}
                </div>
              </Moment>
            ) : (
              <Moment
                title={ending === 'time' || ending === 'enough' ? 'A good place to stop' : aimDone ? aimCopy(aimDone, info).done : 'Still yours'}
                left={
                  <Button variant="soft" size="lg" onClick={goOn} hint={hints.bottom}>
                    {ending === 'time' || ending === 'enough' ? 'Keep going' : 'Play it again'}
                  </Button>
                }
                right={
                  <>
                    {ending === 'kept' && aims.length > 0 && (
                      <Button variant="line" size="lg" onClick={() => begin(aims[0])}>
                        {aimCopy(aims[0], info).name}
                      </Button>
                    )}
                    <Button size="lg" onClick={finish} className="min-w-[240px]" hint={hints.top}>
                      {session ? onward : 'Finish'}
                    </Button>
                  </>
                }
              >
                <p className="mc-fade-up max-w-2xl text-[1.35rem] leading-relaxed text-mc-muted">
                  {ending === 'time' || ending === 'enough'
                    ? 'It keeps settling after you stop, and a night of sleep helps it along. It will be easier tomorrow.'
                    : aimDone
                      ? `${AFTER[aimDone]} ${aims.length > 0 ? `Next time ${later(aims[0])}.` : ''}`
                      : 'It will come back now and then, so that it stays that way.'}
                </p>
              </Moment>
            )}
          </div>
        </>
      ) : (
        <>
          {/* What to do, and in the same place the reply to it. Its room does not change, so that the music never moves under it. */}
          <header className="flex shrink-0 items-start gap-2 pl-3 pr-8 pt-2 portrait:min-h-[9.25rem] landscape:min-h-[6.5rem]">
            <IconButton label="Close" onClick={close}>
              <Icon.Close />
            </IconButton>
            {stage === 'verdict' && verdict ? (
              <div className="mc-fade-up min-w-0 flex-1 pt-1.5">
                <div className={`text-[1.5rem] font-medium leading-tight ${verdict.v.plain ? 'text-mc-ink' : verdict.v.passed ? 'text-mc-ok-ink' : 'text-mc-hint-ink'}`}>{verdict.v.message}</div>
                {verdict.v.aside && <div className="mt-1 text-[1.15rem] leading-snug text-mc-ink">{verdict.v.aside}</div>}
                {verdict.stats && <div className="mt-1 text-[1.15rem] leading-snug text-mc-muted">{verdict.stats}</div>}
              </div>
            ) : stage === 'reflect' ? (
              <div className="mc-fade-up min-w-0 flex-1 pt-1.5 text-[1.5rem] leading-tight text-mc-muted">How did that go? Decide for yourself before you look.</div>
            ) : (
              <div className="min-w-0 flex-1">
                {/* Upright, what they play goes on a line of its own under the title. */}
                <div className="flex min-h-[3rem] items-center gap-x-4 portrait:flex-wrap">
                  <span className="min-w-0 truncate py-1.5 font-mc-serif text-[1.5rem] leading-tight portrait:flex-1">{piece.title}</span>
                  <div className="flex shrink-0 items-center gap-4 portrait:order-last portrait:basis-full">
                    <button
                      onClick={openOptions}
                      aria-label={`${title}. How do you want to play it?`}
                      className="flex min-h-[2.75rem] items-center gap-2 rounded-full bg-mc-raised pl-5 pr-4 text-left text-[1.25rem] font-semibold leading-snug text-mc-ink transition-transform active:scale-[0.98] portrait:-ml-4"
                    >
                      {title}
                      <Icon.Down size={20} className="text-mc-muted" />
                    </button>
                    {!free && !aim && !together && task && task.need > 1 && !modelOnce && <Dots have={task.have} of={task.need} label={`${task.have} of ${task.need} good passes`} />}
                  </div>
                  <span className="flex-1 portrait:hidden" />
                  {shown && shown.to - shown.from + 1 < info.measures && <Pill>{shown.from === shown.to ? `Measure ${shown.from + 1}` : `Measures ${shown.from + 1} to ${shown.to + 1}`}</Pill>}
                </div>
                <p className="pt-1 text-[1.25rem] leading-snug text-mc-ink/75">{aside ?? prompt}</p>
              </div>
            )}
          </header>
          <div className="min-h-0 flex-1">
            {shown && (
              <PlaySurface
                score={score}
                hands={shown.hands}
                mode={shown.mode}
                tempoPct={shown.tempoPct}
                display={display}
                hints={shown.hints}
                // Time to think. The music is said to wait, and a pause is not a mistake.
                hintMs={6000}
                only={shown.only}
                partner={shown.partner}
                tune={info.tune ?? null}
                pedal={info.pedal}
                clear
                runId={`${run}-${free ? 'free' : 'coach'}`}
                onDone={onDone}
                held={options}
                veil={stage === 'reflect'}
                players={joined}
                strength={strength}
                cover={stage === 'verdict' && verdict?.picture ? <TouchPicture picture={verdict.picture} score={full} /> : null}
                hiddenPrompt="By heart"
                stopAfter={shown.stopAfter}
                followOctave={shown.followOctave}
                // The coach's own demonstration leaves time to read what to listen for.
                leadIn={shown.mode === 'listen' && !modelOnce && !free ? readingMs(prompt) : 350}
                replay={stage === 'verdict' ? replay : null}
                onReplayDone={() => setReplay(null)}
                left={
                  stage === 'verdict' ? (
                    hearFirst ? (
                      <Button variant="soft" onClick={proceed} hint={hints.bottom}>
                        Go on
                      </Button>
                    ) : (
                      take && (
                        <Button variant="soft" onClick={hearMine} icon={replay ? <Icon.Stop size={18} /> : <Icon.Ear size={20} />} hint={hints.bottom}>
                          {replay ? 'Stop' : 'Hear yourself'}
                        </Button>
                      )
                    )
                  ) : (
                    stage === 'play' && (
                      <Button variant="soft" onClick={hearModel} icon={modelOnce ? <Icon.Stop size={18} /> : hearing ? <Icon.Repeat size={20} /> : <Icon.Ear size={20} />} hint={hints.bottom}>
                        {modelOnce ? 'Stop' : hearing ? 'Again' : 'Hear it'}
                      </Button>
                    )
                  )
                }
                right={
                  stage === 'verdict' ? (
                    hearFirst ? (
                      <Button onClick={hearMine} icon={<Icon.Ear size={20} />} hint={hints.top}>
                        Hear yourself
                      </Button>
                    ) : (
                      <Button onClick={onwards} hint={hints.top}>
                        {aim && !aimDone && aimTries.current < AIM_TRIES ? 'Try again' : 'Continue'}
                      </Button>
                    )
                  ) : hearing ? (
                    <Button variant="line" onClick={passOver} hint={hints.top}>
                      Skip
                    </Button>
                  ) : declines ? (
                    <Button variant="line" onClick={teachFromStart} hint={hints.top}>
                      It is new to me
                    </Button>
                  ) : (
                    leaves && (
                      <Button variant="line" onClick={leaveAim} hint={hints.top}>
                        Leave it for today
                      </Button>
                    )
                  )
                }
              />
            )}
          </div>
        </>
      )}

      <HowToPlay
        open={options}
        onClose={() => setOptions(false)}
        info={info}
        state={state}
        way={way}
        parts={parts}
        alone={alone}
        touchTaught={feels && lessons['touch']?.done === true}
        own={free}
        note={[piece.note, fitted && 'It is fitted to your keyboard, so notes beyond its ends are moved by an octave.'].filter(Boolean).join(' ') || undefined}
        strings={canJoin ? { on: playersOn, set: (on) => setSettings({ players: on }) } : null}
        onCoach={() => play({})}
        onPart={(part) => play({ part })}
        onAim={begin}
        onOwn={(choice) => play({ own: choice })}
      >
        {piece.own && (
          <OwnMusic
            piece={piece}
            onRemove={
              // Part of a day's session, it is wanted for the parts still to come.
              session
                ? undefined
                : () => {
                    onClose(false);
                    removeOwn(pieceId);
                  }
            }
          />
        )}
      </HowToPlay>
    </div>
  );
}
