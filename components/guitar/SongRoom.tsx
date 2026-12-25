'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { applaud } from '@/lib/guitar/audio/applause';
import { band } from '@/lib/guitar/audio/band';
import { guitar } from '@/lib/guitar/audio/engine';
import { instrument } from '@/lib/guitar/audio/instrument';
import { whenQuiet } from '@/lib/guitar/audio/speech';
import { changeLoop, changeScore, getSong, songCapo, songChords, songInfoFor, songMelody, songScore, strumShown } from '@/lib/guitar/content/catalog';
import { notAttempted, type FollowResult } from '@/lib/guitar/engine/follow';
import {
  applyResult,
  fitState,
  jumpTo,
  newSongState,
  nextTask,
  planOutline,
  skipTask,
  skipTrial,
  songProgress,
  tempoSummary,
  waitSummary,
  type PlanPlace,
  type SongState,
  type Task,
  type Verdict,
} from '@/lib/guitar/learn/coach';
import { roomFor, type HandLog } from '@/lib/guitar/learn/hands';
import { capoWords } from '@/lib/guitar/learn/singing';
import { outcomeFromAccuracy } from '@/lib/guitar/learn/srs';
import { useGuitar } from '@/lib/guitar/learn/store';
import { deleteTake, exportTake, loadTake, playTake, saveTake } from '@/lib/guitar/learn/takes';
import { sliceScore, type StrumWay } from '@/lib/guitar/music/score';
import { dayKey } from '@/lib/guitar/util/emitter';
import { readingMs, useListening, usePracticeTimer, useShapes, useWakeLock, weighRun } from './hooks';
import PlaySurface from './PlaySurface';
import { Yours } from './Poster';
import { ActionBar, Said, StageMessage, VoiceButton, useFocus } from './Stage';
import { Button, Icon, IconButton, ProgressBar, Segmented, Sheet } from './ui';

interface Free {
  section: number;
  mode: 'listen' | 'wait' | 'tempo';
  tempoPct: number;
  way: StrumWay;
}

/** One run as it stands on the screen: what is played, how much of the strum, how fast. */
interface View {
  from: number;
  to: number;
  mode: Task['mode'];
  tempoPct: number;
  way: StrumWay;
  change: Task['change'] | null;
  stopAfter: Task['stopAfter'] | null;
}

type Stage = 'play' | 'reflect' | 'verdict' | 'learned' | 'timeup';

function statsLine(result: FollowResult): string {
  return result.mode === 'wait' ? waitSummary(result) : tempoSummary(result);
}

function readTime(message: string, passed: boolean): number {
  const reading = 1400 + message.length * 45;
  return passed ? Math.min(7500, Math.max(2800, reading)) : Math.min(9000, Math.max(5500, reading));
}

const FOR_SOMEONE = 'Now play it for someone. A song played for a person, even once, is the best practice there is.';

const ENDINGS = {
  kept: 'This song is safe in your fingers. It will come back now and then, so it stays there.',
  rest: 'That is what this song needed today. Hands go on learning after you put the guitar down, and most of all overnight, so the next step will be easier when it comes round again.',
  time: 'That is the time set aside for this song today. What you practised keeps settling after you stop, and a night of sleep helps it along. It will be easier tomorrow.',
};

export default function SongRoom({ songId, minutes, onClose }: { songId: string; minutes?: number; onClose: () => void }) {
  const song = useMemo(() => getSong(songId), [songId]);
  // How long each chord change takes this learner sets the beat of everything here.
  const hands = useGuitar((s) => s.hands);
  const noteHands = useGuitar((s) => s.noteHands);
  const shapes = useShapes();
  const info = useMemo(() => {
    void shapes;
    return songInfoFor(songId, hands);
  }, [hands, shapes, songId]);
  const stored = useGuitar((s) => s.songs[songId]);
  const kept = useGuitar((s) => s.recordings[songId]);
  const setSong = useGuitar((s) => s.setSong);
  const keepRecording = useGuitar((s) => s.keepRecording);
  const reviewCard = useGuitar((s) => s.reviewCard);
  const guide = useGuitar((s) => s.settings.guide !== false);
  const sung = useGuitar((s) => s.settings.tune !== false);
  const addCards = useGuitar((s) => s.addCards);
  const logPractice = useGuitar((s) => s.logPractice);
  // The likely slips in a song are its other chords.
  const songChordList = useMemo(() => songChords(songId), [songId]);

  const [state, setState] = useState<SongState>(() => (stored ? fitState(info, stored) : newSongState(info)));
  const [run, setRun] = useState(0);
  const [stage, setStage] = useState<Stage>('play');
  const stageRef = useRef<Stage>('play');
  stageRef.current = stage;
  const [verdict, setVerdict] = useState<{ v: Verdict; stats: string; auto?: number } | null>(null);
  // The way to start a timed run while it waits to be started, for the bar.
  const [gate, setGate] = useState<(() => void) | null>(null);
  const onGate = useCallback((start: (() => void) | null) => setGate(() => start), []);
  const [free, setFree] = useState<Free | null>(null);
  const [options, setOptions] = useState(false);
  // A step of the plan behind the place reached, tapped in the plan: going back to it is asked about first.
  const [goBack, setGoBack] = useState<{ place: PlanPlace; name: string } | null>(null);
  const [modelOnce, setModelOnce] = useState(false);
  const [words, setWords] = useState(Boolean(song.lyrics));
  const [aside, setAside] = useState<string | null>(null);
  const [take, setTake] = useState<Blob | null>(null);
  const [playing2, setPlaying] = useState<'mine' | 'kept' | null>(null);
  /** The recording meant to be kept is not there: the iPad had no room for it. */
  const [lost, setLost] = useState(false);
  const stopPlay = useRef<(() => void) | null>(null);
  const [ending, setEnding] = useState<'time' | 'kept' | 'rest'>('time');
  // The coach has said that is all for today, for one reason or another. It is acted on once its words have been read.
  const over = useRef<'kept' | 'rest' | null>(null);
  // The band waits for the learner to be ready, as in its own room.
  const [bandOn, setBandOn] = useState(false);
  const pending = useRef<FollowResult | null>(null);
  const judgeNow = useRef<(result: FollowResult) => boolean>(() => false);
  const startedAt = useRef(performance.now());
  const played = useRef(0);
  const reported = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const warned = useRef(false);
  const latestTake = useRef<Blob | null>(null);
  // The run each recording belongs to, so a take from an earlier run is never heard or kept for a later one.
  const takeRun = useRef(-1);
  const runRef = useRef(0);

  const away = useFocus();
  useWakeLock(true);
  // The microphone is held while the song is open. It still steps aside for every example.
  const { status: hearing } = useListening(true);
  usePracticeTimer((seconds, first) => {
    // Strums and notes heard since the last report.
    const heard = played.current - reported.current;
    reported.current = played.current;
    logPractice(seconds, heard, first ? 1 : 0);
  });
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      stopPlay.current?.();
      // A run that ended a moment before the song was closed still counts: it is judged and saved on the way out.
      if (pending.current) {
        const result = pending.current;
        pending.current = null;
        judgeNow.current(result);
      }
    },
    [],
  );

  runRef.current = run;

  const task: Task | null = useMemo(() => nextTask(info, state), [info, state]);
  const trial = !free && task?.scope.type === 'trial';

  const view = useMemo((): View | null => {
    if (free) {
      const [from, to] = free.section < 0 ? [0, info.measures - 1] : info.sections[free.section];
      return { from, to, mode: free.mode, tempoPct: free.tempoPct, way: free.way, change: null, stopAfter: null };
    }
    if (!task) return null;
    return {
      from: task.from,
      to: task.to,
      mode: modelOnce ? 'listen' : task.mode,
      tempoPct: task.mode === 'wait' ? 90 : task.tempoPct,
      way: task.way,
      change: task.change ?? null,
      stopAfter: modelOnce ? null : (task.stopAfter ?? null),
    };
  }, [free, info, modelOnce, task]);

  // The stand changes only when a run begins, so a verdict still shows the music just played, set as it was for the hands then.
  const [stand, setStand] = useState<{ run: number; view: View | null; hands: HandLog }>({ run, view, hands });
  if (stand.run !== run) setStand({ run, view, hands });
  const shown = stand.run === run ? stand.view : view;
  const handsThen = stand.run === run ? stand.hands : hands;

  const score = useMemo(() => {
    void shapes;
    if (!shown) return songScore(songId);
    const timed = shown.mode === 'tempo' || shown.mode === 'band';
    const base = shown.change ? (timed ? changeLoop(shown.change.from, shown.change.to, shown.way, song) : changeScore(shown.change.from, shown.change.to, 4, 60, song)) : sliceScore(songScore(songId, shown.way), shown.from, shown.to);
    // With a beat, each change is given the room these hands need for it.
    return timed ? roomFor(base, handsThen, (base.tempo * shown.tempoPct) / 100) : base;
  }, [handsThen, shapes, shown, song, songId]);
  const melody = useMemo(() => ((shown?.mode === 'listen' || shown?.mode === 'band') && !shown.change ? songMelody(songId, score) : null), [score, shown, songId]);
  const display = shown?.change ? (shown.mode === 'tempo' ? 'chart' : 'chord') : song.kind === 'strum' ? 'chart' : 'tab';
  const withBand = shown?.mode === 'band';
  // The band's sounds are made ready while it waits for the learner to begin.
  useEffect(() => {
    if (!withBand) return;
    void guitar
      .unlock()
      .then(() => band.warm())
      .catch(() => undefined);
  }, [withBand]);
  // When the iPad is put away, or another app comes up, the band waits at Start, as it does in its own room.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') setBandOn(false);
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, []);

  const stopPlayback = () => {
    stopPlay.current?.();
    stopPlay.current = null;
    setPlaying(null);
  };

  const proceed = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    stopPlayback();
    setVerdict(null);
    setAside(null);
    setTake(null);
    if (over.current) {
      setEnding(over.current);
      over.current = null;
      warned.current = true;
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
  }, [minutes]);

  const hearModel = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    if (pending.current) {
      const result = pending.current;
      pending.current = null;
      judgeNow.current(result);
      return;
    }
    stopPlayback();
    setVerdict(null);
    setAside(null);
    setTake(null);
    setModelOnce(true);
    setStage('play');
    setRun((r) => r + 1);
  }, []);

  const hearMine = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    if (playing2) {
      stopPlayback();
      return;
    }
    if (!take) return;
    setPlaying('mine');
    stopPlay.current = playTake(take, () => setPlaying(null));
  }, [playing2, take]);

  /** Keep a recording of the learner: the first time through a learned song, and the latest since. */
  const keep = useCallback(
    async (blob: Blob, seconds: number) => {
      const day = dayKey();
      const key = `${songId}:${Date.now()}`;
      const first = !useGuitar.getState().recordings[songId];
      // In the Files app: the first time through under its date, and the latest, which replaces the one before.
      // This copy is made whether or not the one inside the app can be, so a full store does not lose the recording.
      void exportTake(song.title, first ? `first time, ${day}` : 'latest', blob, false);
      if (!(await saveTake(key, blob))) return;
      // The latest recording replaces the one before it. The first is kept for good.
      for (const old of keepRecording(songId, { on: day, key, seconds: Math.round(seconds) })) void deleteTake(old.key);
    },
    [keepRecording, song.title, songId],
  );

  const judge = useCallback(
    (raw: FollowResult): boolean => {
      if (!task) return false;
      const { result, lag, found: delay } = weighRun(raw);
      // What the run says about the hands is taken in first, so the next step is set by them as they are now.
      if (info.kind === 'strum' && lag === null) noteHands(result.changes);
      const out = applyResult(songInfoFor(songId, useGuitar.getState().hands), state, task, result);
      if (delay) out.verdict.aside = delay.words;
      setState(out.state);
      setSong(songId, out.state);
      over.current = out.verdict.over ?? null;
      // How well a learned song is remembered is told by playing the whole of it at the speed it is held at.
      if (state.learned && task.scope.type === 'kept') reviewCard(`song:${songId}`, out.verdict.passed ? outcomeFromAccuracy(result.accuracy, result.clean) : 'again');
      const stats = task.scope.type === 'trial' && result.cutShort ? '' : statsLine(result);
      setVerdict({ v: out.verdict, stats, auto: readTime(`${out.verdict.message} ${out.verdict.aside ?? ''} ${stats}`, out.verdict.passed) / 1000 });
      const blob = takeRun.current === runRef.current ? latestTake.current : null;
      if (out.verdict.learned) {
        addCards([`song:${songId}`]);
        reviewCard(`song:${songId}`, 'good');
        if (blob) void keep(blob, result.seconds);
        setStage('learned');
        return true;
      }
      // The song itself, and not a change or an easier way of playing it.
      if (state.learned && (task.scope.type === 'kept' || task.scope.type === 'whole') && out.verdict.passed && blob) void keep(blob, result.seconds);
      if (out.verdict.passed && !out.verdict.plain) instrument.chime();
      setStage('verdict');
      return false;
    },
    [addCards, info.kind, keep, noteHands, reviewCard, setSong, songId, state, task],
  );
  judgeNow.current = judge;

  const openOptions = useCallback(() => {
    if (pending.current) {
      const result = pending.current;
      pending.current = null;
      if (timer.current) clearTimeout(timer.current);
      if (judgeNow.current(result)) return;
    }
    if (timer.current) clearTimeout(timer.current);
    stopPlayback();
    // The band does not burst back in when the choices are closed. It waits at Start.
    setBandOn(false);
    setOptions(true);
  }, []);

  const onDone = useCallback(
    (result: FollowResult | null) => {
      if (stageRef.current !== 'play') return;
      if (modelOnce) {
        setModelOnce(false);
        setRun((r) => r + 1);
        return;
      }
      const idle = result ? notAttempted(result) : null;
      if (idle) {
        setAside(idle === 'nothing' ? 'Nothing was heard, so nothing was counted. It will wait for you.' : 'Only a strum or two was heard, so nothing was counted. It will wait for you.');
        setRun((r) => r + 1);
        return;
      }
      // This run's recording arrives a moment after the run ends, through onTake.
      setTake(result?.mode === 'tempo' && takeRun.current === runRef.current ? latestTake.current : null);
      if (free) {
        if (result) {
          const { result: heard, found: delay } = weighRun(result);
          played.current += heard.totalSteps;
          setVerdict({ v: { passed: heard.accuracy >= 0.85, message: 'Your own practice. Nothing is recorded.', aside: delay?.words, learned: false }, stats: statsLine(heard) });
        } else {
          setVerdict({ v: { passed: true, message: 'That is how it goes.', learned: false }, stats: 'Continue to hear it again, or choose what to play in Plan and options.' });
        }
        setStage('verdict');
        return;
      }
      if (!task) return;
      if (!result) {
        const out = applyResult(info, state, task, null);
        setState(out.state);
        setSong(songId, out.state);
        setBandOn(false);
        if (task.mode === 'band') {
          played.current += score.steps.length;
          setVerdict({ v: out.verdict, stats: '', auto: 6 });
          over.current = out.verdict.over ?? null;
          setStage('verdict');
          return;
        }
        setRun((r) => r + 1);
        return;
      }
      played.current += result.totalSteps;
      setAside(null);
      if (task.mode === 'tempo') {
        // A moment to judge it yourself before the verdict appears.
        setStage('reflect');
        pending.current = result;
        timer.current = setTimeout(() => {
          // Where the question is read out, it is heard to its end before the answer comes.
          void whenQuiet(6000).then(() => {
            if (pending.current !== result) return;
            pending.current = null;
            judge(result);
          });
        }, 1600);
      } else {
        judge(result);
      }
    },
    [free, info, judge, modelOnce, score, setSong, songId, state, task],
  );

  const onTake = useCallback((blob: Blob) => {
    latestTake.current = blob;
    takeRun.current = runRef.current;
    if (stageRef.current === 'verdict' || stageRef.current === 'reflect') setTake(blob);
  }, []);

  const goOn = useCallback(
    (next: SongState | null) => {
      if (!next) return;
      if (timer.current) clearTimeout(timer.current);
      pending.current = null;
      stopPlayback();
      setState(next);
      setSong(songId, next);
      setFree(null);
      setVerdict(null);
      setAside(null);
      setTake(null);
      setModelOnce(false);
      setOptions(false);
      setBandOn(false);
      over.current = null;
      setStage('play');
      setRun((r) => r + 1);
    },
    [setSong, songId],
  );
  const skippable = useMemo(() => !free && skipTask(info, state) !== null, [free, info, state]);

  const teachFromStart = useCallback(() => {
    const next = skipTrial(state);
    setState(next);
    setSong(songId, next);
    setAside(null);
    setRun((r) => r + 1);
  }, [setSong, songId, state]);

  const hearKept = useCallback(async () => {
    if (playing2) {
      stopPlayback();
      return;
    }
    const rec = kept?.latest ?? kept?.first;
    if (!rec) return;
    const blob = await loadTake(rec.key);
    if (!blob) {
      setLost(true);
      return;
    }
    clapping.current?.();
    setPlaying('kept');
    stopPlay.current = playTake(blob, () => setPlaying(null));
  }, [kept, playing2]);

  const shareKept = useCallback(async () => {
    const rec = kept?.latest ?? kept?.first;
    if (!rec) return;
    const blob = await loadTake(rec.key);
    if (!blob) setLost(true);
    else void exportTake(song.title, `${kept?.latest ? 'latest' : 'first time'}, ${rec.on}`, blob, true);
  }, [kept, song.title]);

  useGuitar((s) => s.capos[songId]);
  const capo = songCapo(song) ?? 0;
  const own = song.rights === 'own';
  const toCapo = capoWords(capo);
  // A song learned is worth a hand. It dies away as soon as there is something else to hear.
  const clapping = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (stage !== 'learned') return;
    clapping.current = applaud('song');
    return () => {
      clapping.current?.();
      clapping.current = null;
    };
  }, [stage]);

  const progress = songProgress(info, state);
  const plan = useMemo(() => planOutline(info, state), [info, state]);
  const title = free ? 'Your own practice' : modelOnce ? 'Listen' : (task?.title ?? '');
  const prompt = free ? 'You choose what to play. The coach waits until you switch back.' : modelOnce ? 'Hear how it goes, then it is your turn again.' : (task?.prompt ?? '');
  const pattern = song.kind === 'strum' && shown ? strumShown(song, shown.way) : song.strum;
  // Now with the band, once more, for a song just learned, at the speed it was learned at.
  const celebrate = useCallback(() => {
    stopPlayback();
    goOn({ ...state, band: { way: 'song', pct: state.held ?? 75 } });
  }, [goOn, state]);

  const playing = stage === 'play' || stage === 'reflect' || stage === 'verdict';
  const wordsToggle = song.lyrics && song.kind === 'strum' && !shown?.change ? { label: words ? 'Chords' : 'Words', onClick: () => setWords((w) => !w) } : null;
  const verdictTone = verdict && !verdict.v.plain ? (verdict.v.passed ? ('ok' as const) : ('hint' as const)) : undefined;
  const pips =
    !free && task && task.need > 1 && stage === 'play' && !modelOnce ? (
      <div className="flex items-center gap-2" aria-label={`${task.have} of ${task.need} good runs`}>
        {Array.from({ length: task.need }, (_, i) => (
          <span key={i} className={`h-5 w-5 rounded-full ${i < task.have ? 'bg-os-ok' : 'bg-os-line'}`} />
        ))}
      </div>
    ) : null;
  const where = shown && !shown.change && shown.to - shown.from + 1 < info.measures && stage === 'play' ? (shown.from === shown.to ? `Measure ${shown.from + 1}` : `Measures ${shown.from + 1} to ${shown.to + 1}`) : null;

  return (
    <div className="absolute inset-0 z-40 flex flex-col bg-os-bg os-safe-top os-safe-bottom">
      <header className="flex h-16 shrink-0 items-center gap-2 px-3">
        <IconButton label="Close" onClick={onClose} className="h-14 w-14">
          <Icon.Close size={26} />
        </IconButton>
        <div className={`min-w-0 flex-1 transition-opacity duration-300 ${away ? 'opacity-0' : ''}`}>
          <div className="truncate os-title text-[1.5rem] leading-tight">{song.title}</div>
          <ProgressBar value={progress} tone="ok" className="mt-1 max-w-sm" />
        </div>
        <VoiceButton className={`transition-opacity duration-300 ${away ? 'opacity-0' : ''}`} />
        {capo > 0 && <span className={`shrink-0 whitespace-nowrap rounded-full bg-os-raised px-4 py-2 text-[1.05rem] font-semibold transition-opacity duration-300 ${away ? 'opacity-0' : ''}`}>Capo at fret {capo}</span>}
      </header>

      {stage === 'learned' ? (
        <>
          <Said line={[verdict?.v.message, FOR_SOMEONE]} />
          <Yours songId={songId}>
            <p className="text-os-ink">{verdict?.v.message}</p>
            <p>{FOR_SOMEONE}</p>
            {kept && !lost && <p>Your recording is kept on the You page, so you can hear it again later.</p>}
          </Yours>
          <ActionBar
            extras={kept && lost ? [{ label: 'The recording was not kept', onClick: () => undefined, disabled: true }] : kept ? [{ label: playing2 === 'kept' ? 'Stop' : 'Hear yours', onClick: () => void hearKept(), icon: <Icon.Ear size={20} /> }, { label: 'Share it', onClick: () => void shareKept(), icon: <Icon.Share size={20} /> }] : []}
            skip={song.kind === 'strum' ? { label: 'Done', onClick: onClose } : null}
            primary={song.kind === 'strum' ? { label: 'Now with the band', onClick: celebrate, icon: <Icon.Play size={22} /> } : { label: 'Done', onClick: onClose, auto: 15 }}
          />
        </>
      ) : stage === 'timeup' ? (
        <>
          <Said line={ending === 'kept' ? ['Still yours.', ENDINGS.kept] : ['A good place to stop.', ENDINGS[ending === 'rest' ? 'rest' : 'time']]} />
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6 px-8 text-center">
            <h2 className="os-fade-up os-title text-[3.4rem] leading-tight">{ending === 'kept' ? 'Still yours' : 'A good place to stop'}</h2>
            <p className="os-say os-fade-up max-w-2xl">{ENDINGS[ending === 'kept' || ending === 'rest' ? ending : 'time']}</p>
          </div>
          <ActionBar again={{ label: ending === 'kept' ? 'Play it again' : 'Keep going', onClick: proceed }} primary={{ label: 'Finish', onClick: onClose, auto: 10 }} />
        </>
      ) : (
        <>
          {stage === 'reflect' ? (
            <StageMessage text="How did that go? Decide for yourself before you look." />
          ) : stage === 'verdict' && verdict ? (
            <StageMessage text={verdict.v.message} sub={[verdict.v.aside, verdict.stats].filter(Boolean).join(' ') || null} say={[verdict.v.message, verdict.v.aside]} tone={verdictTone} />
          ) : (
            <StageMessage
              text={title}
              sub={aside ?? (run === 0 && toCapo && !free ? `${toCapo} ${prompt}` : prompt)}
              // The title of a song of their own has no recording, so it is called just that.
              say={[own ? title.replace(song.title, 'Your song') : title, !aside && run === 0 && !free ? toCapo : null, aside ?? prompt]}
              right={
                pips || where ? (
                  <>
                    {where && <span className="whitespace-nowrap rounded-full bg-os-raised px-4 py-2 text-[1.1rem] font-semibold text-os-muted">{where}</span>}
                    {pips}
                  </>
                ) : undefined
              }
            />
          )}
          <div className="min-h-0 flex-1">
            {shown && (
              <PlaySurface
                score={score}
                melody={melody}
                mode={shown.mode === 'band' ? 'listen' : shown.mode}
                tempoPct={shown.tempoPct}
                way={shown.way}
                display={display}
                hints="delay"
                hintMs={6500}
                confusers={songChordList}
                stopAfter={shown.stopAfter}
                runId={`${run}-${free ? 'free' : 'coach'}`}
                onDone={onDone}
                onGate={onGate}
                held={options || (withBand && !bandOn)}
                band={withBand ? { feel: song.feel, parts: song.parts, guide, tune: sung ? melody : null } : undefined}
                veil={stage === 'reflect'}
                lyrics={song.lyrics}
                words={words && !shown.change}
                change={shown.mode === 'wait' ? shown.change : null}
                pattern={pattern}
                record={shown.mode === 'tempo'}
                onTake={onTake}
                leadIn={withBand ? 150 : shown.mode === 'listen' && !modelOnce && !free ? readingMs(prompt) : 350}
              />
            )}
          </div>
          {/* Everything to touch is here, in the same places every time. The next thing happens by itself where it can. */}
          {playing && (
            <ActionBar
              extras={[
                withBand && stage === 'play' ? null : { label: 'Hear it', onClick: hearModel, icon: <Icon.Ear size={20} /> },
                stage === 'verdict' && take ? { label: playing2 === 'mine' ? 'Stop' : 'Hear yours', onClick: hearMine, icon: <Icon.Record size={20} /> } : null,
                wordsToggle,
                { label: free ? 'Own practice' : 'Plan', onClick: openOptions, icon: <Icon.Steps size={20} /> },
              ]}
              skip={
                stage !== 'play' || modelOnce
                  ? null
                  : trial
                    ? { label: 'It is new to me', onClick: teachFromStart }
                    : skippable
                      ? { label: 'Next step', onClick: () => goOn(skipTask(info, state)) }
                      : null
              }
              primary={
                stage === 'verdict'
                  ? { label: 'Continue', onClick: proceed, auto: free ? undefined : verdict?.auto }
                  : stage === 'play' && withBand && !bandOn && !options
                    ? { label: 'Start', onClick: () => setBandOn(true), icon: <Icon.Play size={22} />, strum: hearing.state === 'listening' }
                    : stage === 'play' && gate
                    ? { label: 'Start', onClick: gate, icon: <Icon.Play size={22} />, hint: song.kind === 'melody' ? 'or play one note' : 'or strum once' }
                    : null
              }
            />
          )}
        </>
      )}

      <Sheet open={options} onClose={() => setOptions(false)} title="Plan and options" wide>
        {!free && (
          <>
            <div className="text-xs font-semibold uppercase tracking-widest text-os-faint">The plan for this song</div>
            <div className="mt-3 space-y-2.5">
              {plan.map((row) => (
                <div key={row.title} className="flex items-center gap-4">
                  <div className="w-44 shrink-0">
                    <div className="text-[1.1rem] font-medium leading-tight">{row.title}</div>
                    {row.detail && <div className="text-[1.05rem] text-os-muted">{row.detail}</div>}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {row.steps.map((st) => (
                      <button
                        key={st.label}
                        disabled={!st.place || state.learned}
                        onClick={() => {
                          if (!st.place) return;
                          // Forward is taken at once. Back gives up steps already held, so it is asked about first.
                          if (st.state === 'done') setGoBack({ place: st.place, name: `${row.title}, ${st.label}` });
                          else {
                            setGoBack(null);
                            goOn(jumpTo(info, state, st.place));
                          }
                        }}
                        className={`inline-flex h-12 items-center gap-1.5 rounded-full px-4 text-[1.05rem] font-semibold ${
                          st.state === 'done' ? 'bg-os-ok/15 text-os-ok-ink' : st.state === 'now' ? 'bg-os-ink text-os-bg' : 'bg-os-raised text-os-muted'
                        }`}
                      >
                        {st.state === 'done' && <Icon.Check size={16} />}
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            {goBack ? (
              <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl bg-os-raised px-5 py-4">
                <p className="min-w-0 flex-1 text-[1.15rem] leading-snug">Go back to {goBack.name}? The steps after it will be played again.</p>
                <Button variant="soft" onClick={() => setGoBack(null)}>
                  Stay here
                </Button>
                <Button
                  onClick={() => {
                    const place = goBack.place;
                    setGoBack(null);
                    goOn(jumpTo(info, state, place));
                  }}
                >
                  Go back
                </Button>
              </div>
            ) : (
              <p className="mt-4 text-[1.1rem] leading-relaxed text-os-muted">
                {info.kind === 'strum' ? 'The beat for each step is set from how long your chord changes take, and quickens as they do. ' : ''}Tap any step to go straight to it, and what comes before it is taken as known.
              </p>
            )}
          </>
        )}
        <div className={free ? '' : 'mt-6 border-t border-os-line pt-5'}>
          <p className="mb-5 text-os-muted">To work on something of your own choosing, set it here. Your own practice is not recorded.</p>
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-4">
              <span className="font-medium">Who decides</span>
              <Segmented
                value={free ? 'me' : 'coach'}
                onChange={(v) => {
                  setFree(v === 'me' ? { section: -1, mode: 'wait', tempoPct: 70, way: song.kind === 'strum' ? 'beat' : 'song' } : null);
                  setVerdict(null);
                  setTake(null);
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
                  <Segmented value={free.section} onChange={(v) => setFree({ ...free, section: v })} options={[{ value: -1, label: 'All' }, ...info.sections.map((_, i) => ({ value: i, label: `${i + 1}` }))]} />
                </div>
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
                {song.kind === 'strum' && free.mode !== 'wait' && (
                  <div className="flex items-center justify-between gap-4">
                    <span className="font-medium">Strum</span>
                    <Segmented
                      value={free.way === 'beat' && info.plain ? 'song' : free.way}
                      onChange={(v) => setFree({ ...free, way: v })}
                      options={[
                        { value: 'bar' as StrumWay, label: 'Once a bar' },
                        ...(info.plain ? [] : [{ value: 'beat' as StrumWay, label: 'Every beat' }]),
                        { value: 'song' as StrumWay, label: info.plain ? 'Every beat' : "The song's strum" },
                      ]}
                    />
                  </div>
                )}
                {free.mode !== 'wait' && (
                  <div className="flex items-center justify-between gap-4">
                    <span className="font-medium">Speed, {free.tempoPct} percent</span>
                    <input type="range" className="os-range w-64" min={40} max={110} step={5} value={free.tempoPct} onChange={(e) => setFree({ ...free, tempoPct: Number(e.target.value) })} />
                  </div>
                )}
                <Button
                  className="w-full"
                  onClick={() => {
                    setOptions(false);
                    setVerdict(null);
                    setTake(null);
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
        {song.note && <p className="mt-6 rounded-2xl bg-os-raised px-4 py-3 text-[1rem] leading-relaxed text-os-muted">{song.note}</p>}
      </Sheet>
    </div>
  );
}
