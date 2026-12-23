'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { instrument } from '@/lib/piano/audio/instrument';
import { TakePlayer } from '@/lib/piano/audio/replay';
import { getPiece, pieceInfo, pieceScore } from '@/lib/piano/content/catalog';
import { notAttempted, type FlowResult, type Take } from '@/lib/piano/engine/flow';
import {
  applyResult,
  isKept,
  newPieceState,
  nextTask,
  pieceProgress,
  planOutline,
  skipTrial,
  waitSummary,
  type PieceState,
  type Task,
  type Verdict,
} from '@/lib/piano/learn/coach';
import { aimCopy, aimsOf, applyAim, judgeAim, modelStrength, openAims, type Aim, type Picture } from '@/lib/piano/learn/music';
import { readsStaff } from '@/lib/piano/learn/planner';
import { outcomeFromAccuracy } from '@/lib/piano/learn/srs';
import { usePiano } from '@/lib/piano/learn/store';
import { sliceScore } from '@/lib/piano/music/score';
import type { Hand } from '@/lib/piano/music/theory';
import { playersCan, readingMs, useHints, useInputMode, usePracticeTimer, useQuietRemote, useRemote, useWakeLock } from './hooks';
import PlaySurface from './PlaySurface';
import { useOnward } from './session';
import TouchPicture from './TouchPicture';
import { Button, Icon, IconButton, Pill, ProgressBar, Segmented, Sheet } from './ui';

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

interface Free {
  section: number;
  hands: 'both' | 'R' | 'L';
  mode: 'listen' | 'wait' | 'tempo';
  tempoPct: number;
}

type Stage = 'play' | 'reflect' | 'verdict' | 'learned' | 'timeup';

/** How often an aim is tried in one visit. After that it is left to settle until the piece comes round again. */
const AIM_TRIES = 3;

function statsLine(result: FlowResult): string {
  if (result.mode === 'wait') return waitSummary(result);
  const pct = Math.round(result.accuracy * 100);
  const timing = `${Math.round(result.onTime * 100)} percent on the beat`;
  return `${pct} percent of the notes, ${timing}`;
}

/** How long a reply stays up before the next run begins by itself. Longer replies get longer, and a miss gets time to look at the marks. */
function readTime(message: string, passed: boolean): number {
  const reading = 1400 + message.length * 42;
  return passed ? Math.min(7000, Math.max(2600, reading)) : Math.min(8500, Math.max(5500, reading));
}

export default function PracticeRoom({ pieceId, minutes, onClose }: { pieceId: string; minutes?: number; onClose: (finished?: boolean) => void }) {
  const piece = useMemo(() => getPiece(pieceId), [pieceId]);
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

  const [state, setState] = useState<PieceState>(() => stored ?? newPieceState(info));
  const [run, setRun] = useState(0);
  const [stage, setStage] = useState<Stage>('play');
  const stageRef = useRef<Stage>('play');
  stageRef.current = stage;
  const [verdict, setVerdict] = useState<{ v: Verdict; stats: string; picture?: Picture } | null>(null);
  const [free, setFree] = useState<Free | null>(null);
  const [options, setOptions] = useState(false);
  const [modelOnce, setModelOnce] = useState(false);
  // A quiet word in place of the task's prompt, as after a run in which nothing was played.
  const [aside, setAside] = useState<string | null>(null);
  // What was just played, kept so that it can be heard back.
  const [take, setTake] = useState<Take | null>(null);
  const [replay, setReplay] = useState<{ take: Take; key: number } | null>(null);
  // The learned piece, heard back from the screen that says so.
  const [encore, setEncore] = useState(false);
  const encorePlayer = useRef<TakePlayer | null>(null);
  // A learned piece has been played through and is still there. Once is enough.
  const kept1 = useRef(false);
  /** Whether this visit has graded the review of a learned piece yet. */
  const graded = useRef(false);
  const [ending, setEnding] = useState<'time' | 'kept' | 'aim'>('time');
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

  useWakeLock(true);
  usePracticeTimer(() => notesPlayed.current);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      encorePlayer.current?.stop();
    },
    [],
  );

  const task: Task | null = useMemo(() => nextTask(info, state), [info, state]);
  const trial = !free && task?.scope.type === 'trial';
  const aims = useMemo(() => openAims(info, state, { lessons, midi: inputMode === 'midi' }), [info, inputMode, lessons, state]);
  const words = aim ? aimCopy(aim, info) : null;

  // What is on the stand right now: the coach's task, or the learner's own choice.
  const view = useMemo(() => {
    if (free) {
      const [from, to] = free.section < 0 ? [0, info.measures - 1] : info.sections[free.section];
      const hands: Hand[] = free.hands === 'both' ? info.hands : [free.hands];
      return { from, to, hands, mode: free.mode, tempoPct: free.tempoPct, stopAfter: null, followOctave: false, accompanied: true };
    }
    if (aim) {
      return {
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
    return {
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
  }, [aim, free, info, modelOnce, task]);

  // The stand changes only when a run begins. While a verdict is on screen it
  // still shows the music that was just played, marks and all, and the next
  // run does not start underneath it.
  const [stand, setStand] = useState({ run, view });
  if (stand.run !== run) setStand({ run, view });
  const shown = stand.run === run ? stand.view : view;

  // The strings and bass play with the learner, except where the notes themselves are the question: in the
  // first play through, and in a trouble spot taken out to be mended.
  const joined = shown !== null && (shown.mode === 'listen' || shown.accompanied);
  const canJoin = full.players.length > 0 && inputMode !== 'listen';

  const score = useMemo(() => (shown ? sliceScore(full, shown.from, shown.to) : full), [full, shown]);
  // Early pieces are shown as a picture of their shape until reading has been taught.
  // A piece from the first stage is shown as its shape until the learner reads what it is written in:
  // the treble staff for the right hand alone, the bass clef for the left, both staves for both hands.
  const reads =
    info.hands.length === 2 ? lessons['grand-staff']?.done === true : info.hands[0] === 'L' ? lessons['bass-clef']?.done === true : readsStaff(lessons);
  const page = piece.stage === 1 && !reads ? ('contour' as const) : ('staff' as const);
  // By heart means without the page. It comes back with the reply, to see what slipped away.
  const display = !free && aim === 'heart' && stage === 'play' && !modelOnce ? ('hidden' as const) : page;
  const strength = useMemo(
    () => (aim && !free && info.tune ? modelStrength(aim, info.tune, info.sections, full.measureStarts, full.totalBeats) : undefined),
    [aim, free, full, info],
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
    if (minutes && elapsed >= minutes && !warned.current) {
      warned.current = true;
      setEnding('time');
      setStage('timeup');
      return;
    }
    setStage('play');
    setRun((r) => r + 1);
  }, [aim, aimDone, aims, minutes]);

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
    setModelOnce(false);
    setOptions(false);
    setVerdict(null);
    setAside(null);
    setTake(null);
    setReplay(null);
    setStage('play');
    setRun((r) => r + 1);
  }, []);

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

  const hearModel = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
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
  }, []);

  /** On from a closing screen, for one who is not done yet. What was worked on is behind them, so the piece is played as it is. */
  const goOn = useCallback(() => {
    // Out of time is not out of tries, so what was being worked on goes on.
    if (ending !== 'time') {
      setAimDone(null);
      aimTries.current = AIM_TRIES;
    }
    proceed();
  }, [ending, proceed]);

  /** Hear what was just played, or stop hearing it. The reply stays up until the learner moves on. */
  const hearMine = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    setReplay((now) => (now || !take ? null : { take, key: Date.now() }));
  }, [take]);

  const judge = useCallback(
    (result: FlowResult): boolean => {
      if (!task) return false;
      const out = applyResult(info, state, task, result);
      setState(out.state);
      setPiece(pieceId, out.state);
      // A learned piece's review is graded once a visit, on its first whole play through: that is the honest
      // test of what stayed. A miss is graded as forgotten, so the piece comes back soon, not in weeks.
      if (state.learned && task.scope.type === 'whole' && !result.cutShort && !graded.current) {
        graded.current = true;
        reviewCard(`piece:${pieceId}`, out.verdict.passed ? outcomeFromAccuracy(result.accuracy, result.clean) : 'again');
      }
      // A first play through that was stopped early is not a score to be shown.
      const stats = task.scope.type === 'trial' && result.cutShort ? '' : statsLine(result);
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
      timer.current = setTimeout(proceed, readTime(`${out.verdict.message} ${out.verdict.aside ?? ''}`, out.verdict.passed));
      return false;
    },
    [addCards, info, keepRecording, pieceId, proceed, reviewCard, setPiece, state, task],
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
      if (free) {
        if (result && result.totalNotes === 0) {
          // A part where the chosen hand only rests.
          setVerdict({ v: { passed: true, plain: true, message: 'That hand has nothing to play in this part.', learned: false }, stats: 'Choose another part or both hands in Plan and options.' });
        } else if (result) {
          notesPlayed.current += result.totalNotes;
          setVerdict({ v: { passed: result.accuracy >= 0.87, message: 'Your own practice. Nothing is recorded.', learned: false }, stats: statsLine(result) });
        } else {
          // Heard once. It does not go round again by itself.
          setVerdict({ v: { passed: true, message: 'That is how it goes.', learned: false }, stats: 'Continue to hear it again, or choose what to play in Plan and options.' });
        }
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
    [aim, free, info, judge, keepRecording, modelOnce, pieceId, setPiece, state, task],
  );

  /** The learner says the piece is new, so it is taught from its beginning. */
  const teachFromStart = useCallback(() => {
    const next = skipTrial(state);
    setState(next);
    setPiece(pieceId, next);
    setAside(null);
    setRun((r) => r + 1);
  }, [pieceId, setPiece, state]);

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
    setEncore(true);
    player.play(recording.take, { score: full, players: inputMode !== 'listen', onDone: () => setEncore(false) });
  }, [encore, full, inputMode, kept]);

  // Inside the day's session, the way out of a finished piece is the way on to the next part.
  const { label: onward, session } = useOnward('Done');
  const finish = useCallback(() => onClose(true), [onClose]);
  const hints = useHints();
  // The first play through of a piece can be declined from the piano: the top key says it is new.
  const declines = trial && stage === 'play' && !modelOnce;
  const leaves = aim !== null && !free && stage === 'play' && !modelOnce;
  // While the plan is open in front, the piano's keys do nothing to what is behind it.
  useRemote(
    {
      // At time up the main choice is to stop, so the top key does that.
      primary: stage === 'verdict' ? proceed : stage === 'timeup' || stage === 'learned' ? finish : declines ? teachFromStart : leaves ? leaveAim : undefined,
      secondary: stage === 'timeup' ? goOn : stage === 'learned' ? undefined : hearModel,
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
      kept1.current = false;
      warned.current = true;
      setStage('timeup');
      return;
    }
    onClose(false);
  }, [aim, minutes, onClose, session]);

  const progress = pieceProgress(info, state);
  const plan = useMemo(() => planOutline(info, state), [info, state]);
  const title = free ? 'Your own practice' : modelOnce ? 'Listen' : (words?.title ?? task?.title ?? '');
  const prompt = free
    ? 'You choose what to play. The coach waits until you switch back.'
    : modelOnce
      ? aim === 'voice'
        ? 'Hear how the tune stands out from the other hand. Then it is your turn again.'
        : aim === 'shape'
          ? 'Hear each phrase grow and settle. Then it is your turn again.'
          : 'Hear how it goes, then it is your turn again.'
      : (words?.prompt ?? task?.prompt ?? '');

  return (
    <div className="absolute inset-0 z-40 flex flex-col bg-mc-bg mc-safe-top mc-safe-bottom">
      <header className="flex h-14 shrink-0 items-center gap-3 px-4">
        {/* On the closing screen of a part of the day's session, closing means stopping for today. Going on has its own button. */}
        <IconButton label="Close" onClick={close}>
          <Icon.Close />
        </IconButton>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-3">
            <span className="truncate font-mc-serif text-xl">{piece.title}</span>
            {piece.composer && <span className="truncate text-[1.05rem] text-mc-muted portrait:hidden">{piece.composer}</span>}
          </div>
          <ProgressBar value={progress} tone="ok" className="mt-1 max-w-xs" />
        </div>
        {/* The screens that close a piece have their own buttons, and nothing on the stand to hear or plan. */}
        {stage !== 'learned' && stage !== 'timeup' && (
          <>
            {canJoin && joined && playersCan(shown?.mode ?? 'wait', inputMode) && (
              <Button
                variant={playersOn ? 'soft' : 'ghost'}
                size="sm"
                onClick={() => setSettings({ players: !playersOn })}
                icon={<Icon.Strings size={16} />}
                aria-pressed={playersOn}
              >
                {playersOn ? 'Strings on' : 'Strings off'}
              </Button>
            )}
            <Button variant="soft" size="sm" onClick={hearModel} icon={<Icon.Ear size={16} />} hint={hints.bottom}>
              Hear it
            </Button>
            <Button variant={free ? 'primary' : 'soft'} size="sm" onClick={openOptions}>
              {free ? 'Own practice' : 'Plan and options'}
            </Button>
          </>
        )}
      </header>

      {stage === 'learned' ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6 px-8 text-center">
          <div className="mc-pop flex h-20 w-20 items-center justify-center rounded-full bg-mc-ok text-white">
            <Icon.Check size={44} />
          </div>
          <div className="mc-fade-up">
            <div className="text-[1.1rem] font-semibold uppercase tracking-widest text-mc-muted">Piece learned</div>
            <h2 className="mt-2 font-mc-serif text-5xl">{piece.title}</h2>
          </div>
          <p className="mc-fade-up max-w-2xl text-[1.3rem] leading-relaxed text-mc-muted">{verdict?.v.message}</p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            {session?.next && (
              <Button variant="ghost" size="lg" onClick={session.stop}>
                Stop for today
              </Button>
            )}
            {aims.length > 0 && (
              <Button variant="soft" size="lg" onClick={() => begin(aims[0])}>
                {aimCopy(aims[0], info).name}
              </Button>
            )}
            {kept && (
              <Button variant="soft" size="lg" onClick={hearEncore} icon={<Icon.Ear size={20} />}>
                {encore ? 'Stop' : 'Hear how you played it'}
              </Button>
            )}
            <Button size="lg" onClick={finish} className="min-w-[240px]" hint={hints.top}>
              {onward}
            </Button>
          </div>
          {kept && <p className="mc-fade-up max-w-xl text-[1.1rem] text-mc-muted">That last play through is kept on the Progress page, so you can hear it again later.</p>}
        </div>
      ) : stage === 'timeup' ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6 px-8 text-center">
          <h2 className="mc-fade-up font-mc-serif text-5xl">{ending === 'time' ? 'A good place to stop' : aimDone ? aimCopy(aimDone, info).done : 'Still yours'}</h2>
          <p className="mc-fade-up max-w-2xl text-[1.3rem] leading-relaxed text-mc-muted">
            {ending !== 'time'
              ? aimDone
                ? `${AFTER[aimDone]} ${aims.length > 0 ? `Next time ${later(aims[0])}.` : 'There is nothing left to add but the pleasure of playing it.'}`
                : 'This piece is safe in your fingers. It will come back now and then, so that it stays there.'
              : 'That is the time set aside for this piece today. What you practised keeps settling after you stop, and a night of sleep helps it along. It will be easier tomorrow.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            {session?.next && (
              <Button variant="ghost" size="lg" onClick={session.stop}>
                Stop for today
              </Button>
            )}
            {ending === 'kept' && aims.length > 0 && (
              <Button variant="soft" size="lg" onClick={() => begin(aims[0])}>
                {aimCopy(aims[0], info).name}
              </Button>
            )}
            <Button variant="soft" size="lg" onClick={goOn} hint={hints.bottom}>
              {ending === 'time' ? 'Keep going' : 'Play it again'}
            </Button>
            <Button size="lg" onClick={finish} className="min-w-[240px]" hint={hints.top}>
              {session ? onward : 'Finish'}
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex min-h-[4.25rem] shrink-0 items-center gap-4 px-7 pb-2">
            <div className="min-w-0 flex-1">
              {stage === 'reflect' ? (
                <div className="mc-fade-up text-[1.35rem] text-mc-muted">How did that go? Decide for yourself before you look.</div>
              ) : stage === 'verdict' && verdict ? (
                <div className="mc-fade-up">
                  <div className={`text-[1.35rem] font-medium leading-snug ${verdict.v.plain ? 'text-mc-ink' : verdict.v.passed ? 'text-mc-ok-ink' : 'text-mc-hint-ink'}`}>
                    {verdict.v.message}
                  </div>
                  {verdict.v.aside && <div className="text-[1.15rem] leading-snug text-mc-ink">{verdict.v.aside}</div>}
                  {verdict.stats && <div className="text-[1.1rem] text-mc-muted">{verdict.stats}</div>}
                </div>
              ) : (
                <>
                  <div className="text-[1.35rem] font-semibold leading-snug text-mc-ink">{title}</div>
                  <div className="text-[1.2rem] leading-snug text-mc-ink/75">{aside ?? prompt}</div>
                </>
              )}
            </div>
            {!free && !aim && task && task.need > 1 && stage === 'play' && !modelOnce && (
              <div className="flex items-center gap-1.5" aria-label={`${task.have} of ${task.need} good passes`}>
                {Array.from({ length: task.need }, (_, i) => (
                  <span key={i} className={`h-3 w-3 rounded-full ${i < task.have ? 'bg-mc-ok' : 'bg-mc-line'}`} />
                ))}
              </div>
            )}
            {trial && stage === 'play' && !modelOnce && (
              <Button variant="ghost" onClick={teachFromStart} hint={hints.top}>
                It is new to me
              </Button>
            )}
            {leaves && (
              <Button variant="ghost" onClick={leaveAim} hint={hints.top}>
                Leave it for today
              </Button>
            )}
            {stage === 'verdict' && take && (
              <Button variant="soft" onClick={hearMine} icon={<Icon.Ear size={18} />}>
                {replay ? 'Stop' : 'Hear yours'}
              </Button>
            )}
            {stage === 'verdict' && (
              <Button onClick={proceed} hint={hints.top}>
                {aim && !aimDone && aimTries.current < AIM_TRIES ? 'Try again' : 'Continue'}
              </Button>
            )}
            {shown && shown.to - shown.from + 1 < info.measures && stage === 'play' && (
              <Pill>{shown.from === shown.to ? `Measure ${shown.from + 1}` : `Measures ${shown.from + 1} to ${shown.to + 1}`}</Pill>
            )}
          </div>
          <div className="min-h-0 flex-1">
            {shown && (
              <PlaySurface
                score={score}
                hands={shown.hands}
                mode={shown.mode}
                tempoPct={shown.tempoPct}
                display={display}
                hints="delay"
                // Time to think. The music is said to wait, and a pause is not a mistake.
                hintMs={6000}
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
              />
            )}
          </div>
        </>
      )}

      <Sheet open={options} onClose={() => setOptions(false)} title="Plan and options" wide>
        {/* While the learner decides, the coach's plan steps aside, so their own controls are all in view. */}
        {!free && (
          <>
            <div className="text-[0.9rem] font-semibold uppercase tracking-widest text-mc-muted">The plan for this piece</div>
            <div className="mt-3 space-y-2.5">
              {plan.map((row) => (
                <div key={row.title} className="flex items-center gap-4">
                  <div className="w-44 shrink-0">
                    <div className="font-medium leading-tight">{row.title}</div>
                    {row.detail && <div className="text-[0.85rem] text-mc-muted">{row.detail}</div>}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {row.steps.map((step) => (
                      <span
                        key={step.label}
                        className={`inline-flex h-7 items-center gap-1 rounded-full px-3 text-[0.95rem] font-semibold ${
                          step.state === 'done' ? 'bg-mc-ok/15 text-mc-ok-ink' : step.state === 'now' ? 'bg-mc-ink text-mc-bg' : 'bg-mc-raised text-mc-muted'
                        }`}
                      >
                        {step.state === 'done' && <Icon.Check size={13} />}
                        {step.label}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-2.5 flex items-center gap-4">
              <div className="w-44 shrink-0 font-medium leading-tight">Make it music</div>
              <div className="flex flex-wrap items-center gap-1.5">
                {aimsOf(info).map((a) => {
                  const done = Boolean(state.music?.[a]);
                  const { name } = aimCopy(a, info);
                  const label = (
                    <>
                      {done && <Icon.Check size={13} />}
                      {name}
                    </>
                  );
                  const look = `inline-flex items-center gap-1 rounded-full font-semibold ${
                    done ? 'bg-mc-ok/15 text-mc-ok-ink' : aim === a ? 'bg-mc-ink text-mc-bg' : 'bg-mc-raised text-mc-muted'
                  }`;
                  // Once the piece is learned these are the learner's to choose from, so they are buttons and as large as one.
                  const can = isKept(state) && (a === 'heart' || (inputMode === 'midi' && lessons['touch']?.done === true));
                  return can ? (
                    <button key={a} onClick={() => begin(a)} className={`${look} min-h-[2.75rem] px-4 text-[1.05rem] active:scale-[0.97] ${done || aim === a ? '' : '!text-mc-ink'}`}>
                      {label}
                    </button>
                  ) : (
                    <span key={a} className={`${look} h-7 px-3 text-[0.95rem]`}>
                      {label}
                    </span>
                  );
                })}
              </div>
            </div>
            <p className="mt-4 text-[1.1rem] leading-relaxed text-mc-muted">
              {isKept(state) && inputMode !== 'midi' && aimsOf(info).length > 1
                ? 'Bringing out a tune and shaping a phrase need a piano on a cable or Bluetooth, which tells the app how hard you play each key. '
                : ''}
              The coach moves you along this as each step holds. A clean pass moves on at once, and anything you already know is skipped.
            </p>
          </>
        )}

        <div className={free ? '' : 'mt-6 border-t border-mc-line pt-5'}>
          <p className="mb-5 text-mc-muted">If you would rather work on something specific, set it here. Your own practice is not recorded.</p>
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-4">
              <span className="font-medium">Who decides</span>
              <Segmented
                value={free ? 'me' : 'coach'}
                onChange={(v) => {
                  setFree(v === 'me' ? { section: -1, hands: 'both', mode: 'wait', tempoPct: 70 } : null);
                  setVerdict(null);
                  setTake(null);
                  setReplay(null);
                  setStage('play');
                  setRun((r) => r + 1);
                }}
                options={[
                  { value: 'coach', label: 'The coach' },
                  { value: 'me', label: 'I do' },
                ]}
              />
            </div>
            {free && (
              <>
                <div className="flex items-center justify-between gap-4">
                  <span className="font-medium">Part</span>
                  <Segmented
                    value={free.section}
                    onChange={(v) => setFree({ ...free, section: v })}
                    options={[{ value: -1, label: 'All' }, ...info.sections.map((_, i) => ({ value: i, label: `${i + 1}` }))]}
                  />
                </div>
                {info.hands.length === 2 && (
                  <div className="flex items-center justify-between gap-4">
                    <span className="font-medium">Hands</span>
                    <Segmented
                      value={free.hands}
                      onChange={(v) => setFree({ ...free, hands: v })}
                      options={[
                        { value: 'both', label: 'Both' },
                        { value: 'R', label: 'Right' },
                        { value: 'L', label: 'Left' },
                      ]}
                    />
                  </div>
                )}
                <div className="flex items-center justify-between gap-4">
                  <span className="font-medium">How</span>
                  <Segmented
                    value={free.mode}
                    onChange={(v) => setFree({ ...free, mode: v })}
                    options={[
                      { value: 'listen', label: 'Listen' },
                      { value: 'wait', label: 'No beat' },
                      { value: 'tempo', label: 'With beat' },
                    ]}
                  />
                </div>
                {/* Without a beat the music goes at the learner's own speed, so there is nothing to set. */}
                {free.mode !== 'wait' && (
                  <div className="flex items-center justify-between gap-4">
                    <span className="font-medium">Speed, {free.tempoPct} percent</span>
                    <input
                      type="range"
                      className="mc-range w-64"
                      min={40}
                      max={110}
                      step={5}
                      value={free.tempoPct}
                      onChange={(e) => setFree({ ...free, tempoPct: Number(e.target.value) })}
                    />
                  </div>
                )}
                <Button
                  className="w-full"
                  onClick={() => {
                    setOptions(false);
                    setVerdict(null);
                    setTake(null);
                    setReplay(null);
                    setStage('play');
                    setRun((r) => r + 1);
                  }}
                >
                  Play this
                </Button>
              </>
            )}
          </div>
        </div>
        {piece.note && <p className="mt-6 rounded-2xl bg-mc-raised px-4 py-3 text-[1.1rem] leading-relaxed text-mc-muted">{piece.note}</p>}
      </Sheet>
    </div>
  );
}
