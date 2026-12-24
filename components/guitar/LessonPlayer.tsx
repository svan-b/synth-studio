'use client';

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { band } from '@/lib/guitar/audio/band';
import { guitar } from '@/lib/guitar/audio/engine';
import { instrument, playScore } from '@/lib/guitar/audio/instrument';
import { readyToSay, whenQuiet } from '@/lib/guitar/audio/speech';
import { changeScore, getLesson, getSong, plainStrum, resolveMusic, setToHands, songBacking, songFit, songMelody, songScore, strumShown } from '@/lib/guitar/content/catalog';
import { lessonLines } from '@/lib/guitar/content/spoken';
import type { Music, Step } from '@/lib/guitar/content/types';
import { Follower, notAttempted, type FollowEvent, type FollowResult } from '@/lib/guitar/engine/follow';
import { ACROSS, diagnose, inWords, slurWord } from '@/lib/guitar/learn/coach';
import { roomFor } from '@/lib/guitar/learn/hands';
import { CONCERT_SONGS, billChoices, billOf } from '@/lib/guitar/learn/concert';
import { bandStart, bandWords } from '@/lib/guitar/learn/songbook';
import { setTeaching, useGuitar } from '@/lib/guitar/learn/store';
import { isSmall, playedStrings, sayChord, shapeFor, shapeNoteOn } from '@/lib/guitar/music/chords';
import { changeAdvice, chordsUsed, parseScore, type StrumWay } from '@/lib/guitar/music/score';
import { OPEN_MIDI, STRING_NAME, noteLetter, noteName, sayLetter, type StringNo } from '@/lib/guitar/music/theory';
import { dayWords } from './Bill';
import { ChordDiagram, type StringMark } from './ChordDiagram';
import FigureView, { StringsFigure } from './Figures';
import { HandChanges } from './Hand';
import { readingMs, useHears, useListenStatus, useListening, usePracticeTimer, useShapes, useToday, useWakeLock, weighRun } from './hooks';
import PlaySurface from './PlaySurface';
import { ShapeSwitch, hasChoice, shapeOffer } from './Shapes';
import { ConcertPlan } from './Concert';
import JamRoom from './JamRoom';
import { Players, stageFor, useStage } from './Players';
import { soloLook, SoloStep } from './Solo';
import { Sleeve } from './Sleeve';
import { ActionBar, Said, StageMessage, VoiceButton, useFocus, useSpoken, type PrimaryAction, type Spoken } from './Stage';
import Tuner from './Tuner';
import { Button, Icon, IconButton, Pill, Prose, Scroll } from './ui';

type StepOf<K extends Step['kind']> = Extract<Step, { kind: K }>;

/** The way back to the step before, for whichever step is showing. */
const BackContext = createContext<(() => void) | null>(null);
const useBack = () => useContext(BackContext);

/** Seconds to leave a line on the screen before moving on by itself. */
function readSeconds(text: string): number {
  return Math.min(9, Math.max(3, 2 + text.length * 0.05));
}

function Why({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-5 w-full max-w-2xl rounded-2xl border border-os-line">
      <button className="flex h-14 w-full items-center gap-2 px-4 text-left text-[1.1rem] font-semibold text-os-muted" onClick={() => setOpen((o) => !o)}>
        <Icon.Info size={20} />
        Why it is taught this way
        <span className="ml-auto text-base">{open ? 'Hide' : 'Show'}</span>
      </button>
      {open && (
        <p className="px-4 pb-4 text-[1.2rem] leading-relaxed text-os-muted">
          <Said line={text} />
          {text}
        </p>
      )}
    </div>
  );
}

/** What the Jam looks like before there is one. */
const JAM_LOOK = 'open-road';

/** The kinds of step that are played, not read or heard. A lesson counts as taken when at least one of them was played through. */
const PLAYING = new Set(['play', 'band', 'solo', 'jam', 'strings', 'find', 'echo', 'changes']);

/** Start listening, when the browser needs a tap for it. Inside the iPad app it starts by itself. */
function MicStart({ start }: { start: () => void }) {
  const status = useListenStatus();
  if (status.state === 'denied' || status.state === 'error')
    return (
      <div className="flex h-full flex-col items-center justify-center gap-5 px-6 text-center">
        <Icon.Mic size={34} />
        <p className="os-say max-w-2xl">
          {status.state === 'denied'
            ? "The microphone is switched off for this app, so it cannot hear your guitar. Turn it on in the iPad's Settings, under Privacy and Security, Microphone, then come back."
            : `The microphone could not start. ${status.error ?? ''}`}
        </p>
        {status.state === 'error' && (
          <Button size="xl" onClick={start} icon={<Icon.Mic size={24} />}>
            Try again
          </Button>
        )}
      </div>
    );
  return (
    <div className="flex h-full items-center justify-center">
      <Button size="xl" onClick={start} icon={<Icon.Mic size={24} />}>
        {status.state === 'starting' ? 'Starting' : 'Start listening'}
      </Button>
    </div>
  );
}

/** A page to read: words on one side, a picture on the other where there is one. */
function TextStep({ title, children, figure, roomy = false, primary, skip, extras, say }: { title?: string; children: ReactNode; figure?: ReactNode; /** The picture is what this page is about, and has the larger half. */ roomy?: boolean; primary: PrimaryAction | null; skip?: { label: string; onClick: () => void } | null; extras?: Array<{ label: string; onClick: () => void; icon?: ReactNode }>; say?: Spoken }) {
  const back = useBack();
  useSpoken(say);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <Scroll className="min-h-0 flex-1">
        <div className="flex min-h-full items-center">
          <div className={`os-fade-up mx-auto grid w-full items-center gap-x-10 gap-y-6 px-8 py-5 ${!figure ? 'max-w-4xl' : roomy ? 'max-w-7xl landscape:grid-cols-[minmax(0,1fr)_minmax(0,1.12fr)]' : 'max-w-6xl landscape:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]'}`}>
            <div>
              {title && <h2 className="mb-4 os-title text-[2.7rem] leading-tight">{title}</h2>}
              {children}
            </div>
            {figure && <div className="flex w-full justify-center">{figure}</div>}
          </div>
        </div>
      </Scroll>
      <ActionBar back={back} extras={extras} skip={skip} primary={primary} />
    </div>
  );
}

function SayStep({ step, onNext }: { step: StepOf<'say'>; onNext: () => void }) {
  return (
    <TextStep title={step.title} primary={{ label: 'Continue', onClick: onNext }} figure={step.figure ? <FigureView figure={step.figure} large /> : undefined} roomy={step.figure?.kind === 'chord' || step.figure?.kind === 'chords'} say={[step.title, step.text]}>
      <Prose text={step.text} className="os-say" />
      {step.why && <Why text={step.why} />}
    </TextStep>
  );
}

function CheckStep({ step, onNext }: { step: StepOf<'check'>; onNext: () => void }) {
  return (
    <TextStep title={step.title} primary={{ label: 'I am set', onClick: onNext }} say={[step.title, step.text, ...step.items]}>
      {step.text && <Prose text={step.text} className="os-say mb-4" />}
      <ul className="space-y-2.5 landscape:space-y-2">
        {step.items.map((item, i) => (
          <li key={i} className="flex items-center gap-4 rounded-2xl bg-os-surface px-5 py-4 text-[1.4rem] leading-snug landscape:py-2.5 landscape:text-[1.3rem]">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-os-ink/10 text-os-ink">
              <Icon.Check size={18} />
            </span>
            {item}
          </li>
        ))}
      </ul>
    </TextStep>
  );
}

function TuneStep({ step, onNext }: { step: StepOf<'tune'>; onNext: () => void }) {
  const back = useBack();
  return (
    <div className="flex h-full min-h-0 flex-col">
      <StageMessage text={step.text} />
      <Scroll className="min-h-0 flex-1 px-7 pb-2 pt-1">
        <div className="flex min-h-full flex-col justify-center">
          <Tuner onDone={onNext} bar />
        </div>
      </Scroll>
      <ActionBar back={back} primary={{ label: 'It is in tune', onClick: onNext, quiet: true }} />
    </div>
  );
}

function ListenStep({ step, onNext }: { step: StepOf<'listen'>; onNext: () => void }) {
  const back = useBack();
  const shapes = useShapes();
  const score = useMemo(() => {
    void shapes;
    return resolveMusic(step.music);
  }, [shapes, step.music]);
  const song = 'song' in step.music ? getSong(step.music.song) : null;
  const melody = useMemo(() => (step.tune === false ? null : songMelody(song?.id ?? null, score)), [score, song, step.tune]);
  // A strum worth seeing goes by above the chart as it sounds. One strum a beat needs no picture.
  const strum = strumOf(step.music, 'song');
  const pattern = strum && /[^D.]/.test(strum) ? strum : undefined;
  const [run, setRun] = useState(0);
  const [done, setDone] = useState(false);
  const again = useCallback(() => {
    setDone(false);
    setRun((r) => r + 1);
  }, []);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <StageMessage text={step.text} />
      <div className="min-h-0 flex-1">
        <PlaySurface
          score={score}
          melody={melody}
          mode="listen"
          display={step.display ?? 'chart'}
          runId={run}
          onDone={() => setDone(true)}
          leadIn={run === 0 ? readingMs(step.text) : 350}
          lyrics={song?.lyrics}
          pattern={pattern}
        />
      </div>
      {/* Once it has played, the lesson goes on by itself. Hands can stay on the guitar. */}
      <ActionBar back={back} extras={[{ label: 'Hear it', onClick: again, icon: <Icon.Ear size={20} /> }]} skip={done ? null : { label: 'Skip', onClick: onNext }} primary={done ? { label: 'My turn', onClick: onNext, auto: 3 } : null} />
    </div>
  );
}

function describe(result: FollowResult): string {
  if (result.mode === 'wait' && result.totalSteps === 1) return result.clean ? 'That is the one.' : result.accuracy > 0 ? 'You found it on a later try.' : 'Not quite yet.';
  return inWords(result);
}

/** The strum a lesson's music shows above it, for music that has one. */
function strumOf(music: Music, way: StrumWay): string | undefined {
  if ('song' in music) return getSong(music.song).kind === 'strum' ? strumShown(getSong(music.song), way) : undefined;
  return music.chart && music.strum ? strumShown({ time: music.time ?? [4, 4], strum: music.strum }, way) : music.strum;
}

/** What a passage asks for when there is less of the strum in it than the lesson planned, to give the changes time. */
function easedText(way: StrumWay): string {
  return way === 'bar' ? 'With the beat, and one strum a bar for now. Use the rest of the bar to move to the next chord.' : 'With the beat, and one plain strum on each click for now, to give your changes time.';
}

function PlayStep({ step, onNext, onPass }: { step: StepOf<'play'>; onNext: () => void; onPass: () => void }) {
  const back = useBack();
  const mode = step.mode ?? 'wait';
  const need = step.passes ?? 1;
  const noteHands = useGuitar((s) => s.noteHands);
  const [run, setRun] = useState(0);
  // With a beat, the music is set to the learner's own changes, as they were when this run began.
  const [stand, setStand] = useState(() => ({ run, hands: useGuitar.getState().hands }));
  if (stand.run !== run) setStand({ run, hands: useGuitar.getState().hands });
  const planned = step.way ?? 'song';
  const shapes = useShapes();
  const { score, way, pct } = useMemo(() => {
    void shapes;
    return mode === 'tempo' && !step.anyStrike ? setToHands(step.music, step.tempoPct ?? 100, stand.hands, planned, step.keep) : { score: resolveMusic(step.music), way: planned, pct: step.tempoPct ?? 100 };
  }, [mode, planned, shapes, stand.hands, step]);
  const less = way !== planned;
  const slower = !less && pct < (step.tempoPct ?? 100);
  const [have, setHave] = useState(0);
  const [fails, setFails] = useState(0);
  const [verdict, setVerdict] = useState<{ ok: boolean; text: string; more: boolean; news?: boolean } | null>(null);
  const [gate, setGate] = useState<(() => void) | null>(null);
  const onGate = useCallback((start: (() => void) | null) => setGate(() => start), []);
  const again = useCallback(() => {
    setVerdict(null);
    setRun((r) => r + 1);
  }, []);
  const onDone = useCallback(
    (raw: FollowResult | null) => {
      if (!raw) return;
      if (notAttempted(raw)) {
        again();
        return;
      }
      const { result, lag, found: delay } = weighRun(raw);
      // Every change the lesson hears says how quick these hands are, and sets the beat of what comes after.
      if (result.kind === 'strum' && lag === null) noteHands(result.changes);
      const ok =
        mode === 'wait'
          ? result.accuracy >= (score.kind === 'strum' ? 0.5 : 0.6) && result.hintedSteps <= Math.max(1, result.totalSteps * 0.5)
          : result.accuracy >= 0.7 && (result.chordsRight === null || result.chordsRight >= 0.5);
      const aside = result.across ? ACROSS : slurWord(result);
      const said = ok && aside ? `${describe(result)} ${aside}` : describe(result);
      const text = delay ? `${said} ${delay.words}` : said;
      if (ok) {
        const total = have + 1;
        setHave(total);
        setFails(0);
        instrument.chime();
        if (total >= need) onPass();
        setVerdict(total >= need ? { ok: true, text, more: false, news: delay !== undefined } : { ok: true, text: `${text} Once more to make it stick.`, more: true });
      } else {
        setHave(0);
        setFails((n) => n + 1);
        const found = diagnose(result);
        setVerdict({ ok: false, more: false, text: `${text} ${found ?? (mode === 'wait' ? 'Go slowly, and look at each shape before you play it.' : 'Try again, and keep the strumming hand going through any slip.')}` });
      }
    },
    [again, have, mode, need, noteHands, onPass, score.kind],
  );
  // Whatever happens next can happen without a touch: a pass moves on, and a miss sets up another try.
  const stuck = verdict !== null && !verdict.ok && fails >= 2;
  const primary: PrimaryAction | null = verdict
    ? verdict.ok
      ? verdict.more
        ? { label: 'Once more', onClick: again, auto: readSeconds(verdict.text) }
        : { label: 'Continue', onClick: onNext, auto: Math.min(verdict.news ? 9 : 4, readSeconds(verdict.text)) }
      : stuck
        ? { label: 'Move on', onClick: onNext }
        : { label: 'Try again', onClick: again, auto: readSeconds(verdict.text) }
    : gate
      ? { label: 'Start', onClick: gate, icon: <Icon.Play size={22} />, hint: 'or strum once' }
      : null;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <StageMessage
        text={verdict ? verdict.text : less ? easedText(way) : step.text}
        sub={stuck ? 'It will come. Move on for now, and open this lesson again another day to try it fresh.' : slower && !verdict ? 'A little slower than it is written, to give your changes time.' : null}
        tone={verdict ? (verdict.ok ? 'ok' : 'hint') : undefined}
        right={
          need > 1 ? (
            <Pill tone={have > 0 ? 'ok' : 'muted'}>
              <span className="px-1 text-base">
                {have} of {need}
              </span>
            </Pill>
          ) : undefined
        }
      />
      <div className="min-h-0 flex-1">
        <PlaySurface
          score={score}
          mode={mode}
          tempoPct={pct}
          way={way}
          display={step.display ?? 'chart'}
          hints={step.hints ?? 'delay'}
          anyStrike={step.anyStrike}
          changesOnly={step.changesOnly}
          confusers={chordsUsed(score)}
          pattern={strumOf(step.music, way)}
          runId={run}
          onDone={onDone}
          onGate={onGate}
          held={verdict !== null}
        />
      </div>
      <ActionBar
        back={back}
        again={stuck ? { label: 'Try again', onClick: again } : verdict && !verdict.ok ? null : { label: 'Again', onClick: again }}
        skip={verdict?.ok || stuck ? null : { label: verdict ? 'Move on' : 'Skip', onClick: onNext }}
        primary={primary}
        retry={verdict && !verdict.ok ? again : null}
      />
    </div>
  );
}

/**
 * A whole song along with the band, its tune over the chords. This is what
 * the lesson was for. Nobody listens and nothing is marked. What there is to
 * strum is set by the learner's own changes, so there is always a way through
 * to the last chord. A tune is the learner's to play, with the band's chords
 * under it, and so is the picking of a picked piece.
 */
function BandStep({ step, onNext, onPass }: { step: StepOf<'band'>; onNext: () => void; onPass: () => void }) {
  const back = useBack();
  const id = step.music.song;
  const song = getSong(id);
  const plain = plainStrum(song);
  const strummed = song.kind === 'strum';
  const guide = useGuitar((s) => s.settings.guide !== false);
  const sung = useGuitar((s) => s.settings.tune !== false);
  const lit = useStage() !== null;
  const [run, setRun] = useState(0);
  const [stage, setStage] = useState<'ready' | 'playing' | 'after'>('ready');
  const [hands] = useState(() => useGuitar.getState().hands);
  const shapes = useShapes();
  const place = useMemo(() => {
    void shapes;
    if (!strummed) return { way: 'song' as StrumWay, pct: step.tempoPct ?? 75 };
    const at = bandStart({ plain, fit: songFit(id, hands), way: step.way });
    return { way: at.way, pct: step.tempoPct ?? at.pct };
  }, [hands, id, plain, shapes, step.tempoPct, step.way, strummed]);
  const score = useMemo(() => {
    void shapes;
    const all = songScore(id, place.way);
    return strummed ? roomFor(all, hands, (song.tempo * place.pct) / 100) : all;
  }, [hands, id, place, shapes, song.tempo, strummed]);
  const melody = useMemo(() => (song.kind === 'melody' ? null : songMelody(id, score)), [id, score, song.kind]);
  const backing = useMemo(() => songBacking(song), [song]);
  const part = strummed ? bandWords(place.way, plain) : song.kind === 'melody' ? 'The tune is yours, and the band plays the chords under it.' : 'The picking is yours, and the band plays along.';
  // While it waits to begin, the app listens, so a strum can start the band. It lets the microphone go before the band comes in.
  const { status: hearing } = useListening(stage !== 'playing');
  const start = useCallback(() => {
    setStage('playing');
    setRun((r) => r + 1);
  }, []);
  const onDone = useCallback(() => {
    setStage((s) => (s === 'playing' ? 'after' : s));
    onPass();
    instrument.chime();
  }, [onPass]);
  // The band's sounds are made ready while the step is read.
  useEffect(() => {
    void guitar
      .unlock()
      .then(() => band.warm())
      .catch(() => undefined);
  }, []);
  // Put away in the middle, the band waits at Start again.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') setStage((s) => (s === 'playing' ? 'ready' : s));
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, []);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-end pr-7">
        <div className="min-w-0 flex-1 self-start">
          <StageMessage
            text={stage === 'after' ? `**${song.title}**, start to finish, with a band.` : step.text}
            sub={stage === 'after' ? 'If you lost your place and came back in, that counts too. It is what players do.' : `${part} Nobody is listening now.`}
            tone={stage === 'after' ? 'ok' : undefined}
          />
        </div>
        <Players songId={id} playing={stage === 'playing'} tune={sung && Boolean(melody)} day={!lit} className="h-[9.4rem] w-auto shrink-0 portrait:h-[7.6rem]" />
      </div>
      <div className="min-h-0 flex-1">
        <PlaySurface
          score={score}
          mode="listen"
          tempoPct={place.pct}
          way={place.way}
          display={strummed ? 'chart' : 'tab'}
          pattern={strummed ? strumShown(song, place.way) : undefined}
          lyrics={song.lyrics}
          words={Boolean(song.lyrics)}
          runId={run}
          onDone={onDone}
          held={stage !== 'playing'}
          leadIn={150}
          band={{ feel: song.feel, parts: backing ? undefined : song.parts, guide, backing, tune: sung ? melody : null }}
        />
      </div>
      {stage === 'playing' ? (
        <ActionBar skip={{ label: 'Stop', onClick: () => setStage('ready') }} />
      ) : (
        <ActionBar
          back={back}
          again={stage === 'after' ? { label: 'Again', onClick: start } : null}
          skip={stage === 'ready' ? { label: 'Skip', onClick: onNext } : null}
          primary={stage === 'ready' ? { label: 'Start', onClick: start, icon: <Icon.Play size={22} />, strum: hearing.state === 'listening' } : { label: 'Continue', onClick: onNext, auto: 7 }}
        />
      )}
    </div>
  );
}

/** The way into the Jam from a lesson, and back out of it. The room itself opens over the whole lesson. */
function JamStep({ step, been, onOpen, onNext }: { step: StepOf<'jam'>; been: boolean; onOpen: () => void; onNext: () => void }) {
  const back = useBack();
  const lit = useStage() !== null;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <StageMessage text={been ? (step.after ?? 'That was you, with a band.') : step.text} tone={been ? 'ok' : undefined} />
      <div className="flex min-h-0 flex-1 items-center justify-center px-7">
        <Players songId={JAM_LOOK} playing={false} day={!lit} className="max-h-full w-full max-w-[38rem]" />
      </div>
      <ActionBar
        back={back}
        again={been ? { label: 'Another', onClick: onOpen } : null}
        skip={been ? null : { label: 'Skip', onClick: onNext }}
        primary={been ? { label: 'Continue', onClick: onNext } : { label: 'Open the Jam', onClick: onOpen, icon: <Icon.Play size={22} /> }}
      />
    </div>
  );
}

/**
 * A concert of their own, put on from the lesson. The plan opens over the
 * lesson, and once it is set the bill is what there is to look at. Whoever
 * has come here without three songs is told where to find it later on.
 */
function ConcertStep({ step, onOpen, onNext }: { step: StepOf<'concert'>; onOpen: () => void; onNext: () => void }) {
  const back = useBack();
  const today = useToday();
  const concert = useGuitar((s) => s.concert);
  const songs = useGuitar((s) => s.songs);
  const plays = useGuitar((s) => s.plays);
  const speeds = useGuitar((s) => s.speeds);
  const set = concert !== null && concert.on >= today;
  const theirs = useMemo(() => billChoices({ songs, plays, speeds }).slice(0, CONCERT_SONGS).map((s) => s.id), [plays, songs, speeds]);
  const enough = theirs.length >= CONCERT_SONGS;
  const bill = set ? billOf(concert) : enough ? theirs : ['hillside', 'amazing-grace', 'michael-row'];
  return (
    <div className="flex h-full min-h-0 flex-col">
      <StageMessage
        text={set ? (step.after ?? 'It has a date now.') : step.text}
        sub={set ? `${dayWords(concert.on, concert.at)}.` : enough ? undefined : 'Once there are three songs you are happy with, you will find this on the Today page.'}
        say={set ? (step.after ?? 'It has a date now.') : undefined}
        tone={set ? 'ok' : undefined}
      />
      <div className="flex min-h-0 flex-1 items-center justify-center px-7">
        {bill.map((id, i) => (
          <Sleeve key={id} song={id} disc={false} className="w-[min(17rem,25vw)]" round="rounded-[1.4rem]" style={{ transform: `translate(${(1 - i) * 22}px, ${i === 1 ? -14 : 0}px) rotate(${(i - 1) * 6}deg)` }} />
        ))}
      </div>
      <ActionBar
        back={back}
        again={set ? { label: 'Look at it', onClick: onOpen } : null}
        skip={set || !enough ? null : { label: 'Not yet', onClick: onNext }}
        primary={set || !enough ? { label: 'Continue', onClick: onNext } : { label: 'Put on a concert', onClick: onOpen }}
      />
    </div>
  );
}

/** A chord checked one string at a time: the app says which strings rang. */
function StringsStep({ step, onNext, onPass }: { step: StepOf<'strings'>; onNext: () => void; onPass: () => void }) {
  const passed = useRef(onPass);
  passed.current = onPass;
  const back = useBack();
  const shapes = useShapes();
  const choose = useGuitar((s) => s.chooseShape);
  const shape = useMemo(() => {
    void shapes;
    return shapeFor(step.chord, step.variant);
  }, [shapes, step.chord, step.variant]);
  // Too much for tonight, or more than enough of the small one: the way to hold it is theirs to choose, here as everywhere.
  const choice = !step.variant && hasChoice(step.chord) ? [{ label: shapeOffer(step.chord), onClick: () => choose(step.chord, isSmall(step.chord) ? 'full' : 'small'), icon: <Icon.Hand size={20} /> }] : undefined;
  const strings = useMemo(() => playedStrings(shape), [shape]);
  const score = useMemo(() => parseScore({ line: strings.map((s) => `${noteName(shapeNoteOn(shape, s) as number)}q@${s}`).join(' '), time: [strings.length, 4] as [number, number], tempo: 60 }), [shape, strings]);
  const { status, start, ask } = useListening(true);
  const hears = useHears(status);
  const [marks, setMarks] = useState<Partial<Record<StringNo, StringMark>>>({});
  const [index, setIndex] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const [tries, setTries] = useState<Record<number, number>>({});
  const [result, setResult] = useState<'all' | 'some' | null>(null);
  const [run, setRun] = useState(0);
  const triesRef = useRef(tries);
  triesRef.current = tries;

  useEffect(() => {
    if (!hears) return;
    setMarks({ [strings[0]]: 'now' });
    setIndex(0);
    setNote(null);
    setResult(null);
    setTries({});
    triesRef.current = {};
    // A string that will not ring is left after three tries, marked for another day, so the check always finishes.
    const f = new Follower(score, { mode: 'wait', hintDelayMs: Infinity, hintAfterWrong: 99, giveAfter: 3 });
    let missed = 0;
    const off = f.events.subscribe((ev: FollowEvent) => {
      if (ev.type !== 'step' && ev.type !== 'mark' && ev.type !== 'unclear' && ev.type !== 'wrong' && ev.type !== 'done') return;
      const s = strings[ev.type === 'done' ? 0 : ev.index] as StringNo;
      if (ev.type === 'step') {
        setIndex(ev.index);
        setMarks((m) => ({ ...m, [strings[ev.index]]: m[strings[ev.index]] === 'bad' ? 'bad' : 'now' }));
      } else if (ev.type === 'mark') {
        const bad = (triesRef.current[ev.index] ?? 0) > 0;
        if (bad) missed++;
        setMarks((m) => ({ ...m, [s]: bad ? 'bad' : 'ok' }));
        setNote(null);
      } else if (ev.type === 'unclear' || ev.type === 'wrong') {
        triesRef.current = { ...triesRef.current, [ev.index]: (triesRef.current[ev.index] ?? 0) + 1 };
        setTries(triesRef.current);
        setMarks((m) => ({ ...m, [s]: 'bad' }));
        const fret = shape.frets[6 - s] ?? 0;
        const finger = shape.fingers[6 - s];
        const want = sayLetter(noteLetter(shapeNoteOn(shape, s) as number));
        setNote(
          ev.type === 'unclear'
            ? fret === 0
              ? `The open ${STRING_NAME[s]} string did not ring. A finger is probably leaning on it. Arch your fingers a little more.`
              : `The ${STRING_NAME[s]} string did not ring clearly. Press with the tip of finger ${finger}, just behind the fret.`
            : ev.midi === undefined
              ? `Check the ${STRING_NAME[s]} string.`
              : fret === 0
                ? `That was ${sayLetter(noteLetter(ev.midi))}. The ${STRING_NAME[s]} string should ring open as ${want}, so check that no finger is pressing it.`
                : `That was ${sayLetter(noteLetter(ev.midi))}, not ${want}. Check that finger ${finger} is at fret ${fret} on the ${STRING_NAME[s]} string.`,
        );
      } else if (ev.type === 'done') {
        setResult(missed === 0 ? 'all' : 'some');
        passed.current();
        if (missed === 0) instrument.chime();
      }
    });
    f.start();
    return () => {
      off();
      f.stop();
    };
  }, [hears, run, score, shape, strings]);

  const message = result === 'all' ? `Every string rang. That is a clean ${sayChord(step.chord)}.` : result === 'some' ? 'Done. The red strings needed another try. They will ring more easily each day.' : (note ?? step.text);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <StageMessage text={message} tone={result === 'all' ? 'ok' : note || result === 'some' ? 'hint' : undefined} />
      <Scroll className="min-h-0 flex-1 px-7 pb-2">
        {ask ? (
          <MicStart start={start} />
        ) : (
          <div className="flex min-h-full flex-col items-center justify-center gap-2">
            <div className="grid items-center gap-x-10 gap-y-2 landscape:grid-cols-[auto_minmax(0,22rem)]">
              <ChordDiagram shape={shape} width={320} strings={marks} fretNumbers />
              <div className="text-center landscape:text-left">
                {!result && (
                  <>
                    <div className="text-[1.2rem] font-semibold uppercase tracking-widest text-os-muted">Now pick</div>
                    <div className="os-title text-[3.2rem] font-semibold leading-tight">The {STRING_NAME[strings[index]]} string</div>
                    <div className="text-[1.5rem] text-os-muted">
                      string {strings[index]}
                      {shape.frets[6 - strings[index]] === 0 ? ', open' : ''}
                    </div>
                  </>
                )}
                {step.why && !result && <Why text={step.why} />}
              </div>
            </div>
          </div>
        )}
      </Scroll>
      <ActionBar
        back={back}
        extras={choice}
        again={result ? { label: 'Again', onClick: () => setRun((r) => r + 1) } : null}
        skip={result ? null : { label: 'Skip', onClick: onNext }}
        primary={result ? { label: 'Continue', onClick: onNext, auto: result === 'all' ? 3 : readSeconds(message) } : null}
      />
    </div>
  );
}

/** Strings asked for by name. */
function FindStep({ step, onNext, onPass }: { step: StepOf<'find'>; onNext: () => void; onPass: () => void }) {
  const passed = useRef(onPass);
  passed.current = onPass;
  const back = useBack();
  const score = useMemo(() => parseScore({ line: step.strings.map((s) => `${noteName(OPEN_MIDI[s])}q@${s}`).join(' '), time: [step.strings.length, 4] as [number, number], tempo: 60 }), [step.strings]);
  const [run, setRun] = useState(0);
  const [at, setAt] = useState(0);
  const [done, setDone] = useState(false);
  const { status, start, ask } = useListening(true);
  const hears = useHears(status);
  const [note, setNote] = useState<string | null>(null);
  const [hinted, setHinted] = useState(false);
  useEffect(() => {
    if (!hears) return;
    setAt(0);
    setDone(false);
    setNote(null);
    const f = new Follower(score, { mode: 'wait', hintDelayMs: 6000, hintAfterWrong: 2 });
    const off = f.events.subscribe((ev) => {
      if (ev.type === 'step') {
        setAt(ev.index);
        setHinted(false);
      } else if (ev.type === 'hint') setHinted(true);
      else if (ev.type === 'mark') setNote(null);
      else if (ev.type === 'wrong' && ev.midi !== undefined) {
        const s = ([6, 5, 4, 3, 2, 1] as StringNo[]).find((x) => OPEN_MIDI[x] === ev.midi);
        setNote(s ? `That was the ${STRING_NAME[s]} string.` : `That was ${sayLetter(noteLetter(ev.midi))}. Play the string open, with no fingers on it.`);
      } else if (ev.type === 'done') {
        setDone(true);
        passed.current();
        instrument.chime();
      }
    });
    f.start();
    return () => {
      off();
      f.stop();
    };
  }, [hears, run, score]);
  const s = step.strings[Math.min(at, step.strings.length - 1)];
  return (
    <div className="flex h-full min-h-0 flex-col">
      <StageMessage text={done ? 'Every string, found by name.' : (note ?? step.text)} tone={done ? 'ok' : note ? 'hint' : undefined} />
      <Scroll className="min-h-0 flex-1 px-7 pb-2">
        {ask ? (
          <MicStart start={start} />
        ) : (
          <div className="flex min-h-full flex-col items-center justify-center gap-3">
            {!done && (
              <div className="text-center">
                <div className="os-title text-[4.2rem] font-semibold leading-none">The {STRING_NAME[s]} string</div>
                <div className="mt-2 text-[1.5rem] text-os-muted">string {s}</div>
              </div>
            )}
            <StringsFigure highlight={hinted || done ? (done ? undefined : [s]) : undefined} />
            {step.why && !done && <Why text={step.why} />}
          </div>
        )}
      </Scroll>
      <ActionBar back={back} again={done ? { label: 'Again', onClick: () => setRun((r) => r + 1) } : null} skip={done ? null : { label: 'Skip', onClick: onNext }} primary={done ? { label: 'Continue', onClick: onNext, auto: 3 } : null} />
    </div>
  );
}

/** Hear a short pattern, then play it back. */
function EchoStep({ step, onNext, onPass }: { step: StepOf<'echo'>; onNext: () => void; onPass: () => void }) {
  const back = useBack();
  const scores = useMemo(() => step.motifs.map((m) => parseScore({ line: m, tempo: 84 })), [step.motifs]);
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<'listen' | 'play'>('listen');
  const [run, setRun] = useState(0);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [tries, setTries] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const hear = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    setNote(null);
    setPhase('listen');
    setRun((r) => r + 1);
  }, []);
  const advance = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    if (index + 1 >= scores.length) {
      onPass();
      onNext();
      return;
    }
    setIndex((i) => i + 1);
    setTries(0);
    setNote(null);
    setPhase('listen');
    setRun((r) => r + 1);
  }, [index, onNext, onPass, scores.length]);
  const onDone = useCallback(
    (result: FollowResult | null) => {
      if (phase === 'listen') {
        timer.current = setTimeout(() => {
          setPhase('play');
          setRun((r) => r + 1);
        }, 400);
        return;
      }
      if (!result) return;
      if (result.wrongTries === 0 && result.hintedSteps === 0) {
        setNote({ ok: true, text: 'Exactly right.' });
        instrument.chime();
        timer.current = setTimeout(advance, 1500);
      } else {
        const t = tries + 1;
        setTries(t);
        setNote({ ok: false, text: t >= 2 ? 'Close. Listen once more, then on to the next.' : 'Not quite. Listen again.' });
        timer.current = setTimeout(t >= 2 ? advance : hear, 1800);
      }
    },
    [advance, hear, phase, tries],
  );
  const listening = phase === 'listen' && !note;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <StageMessage text={step.text} />
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 px-7">
        {/* Whose turn it is, large enough to know without reading. */}
        <div key={`${phase}-${note?.text ?? ''}`} className="os-fade-up flex flex-col items-center gap-3 text-center">
          <span className={`flex h-36 w-36 items-center justify-center rounded-full ${note ? (note.ok ? 'bg-os-ok text-white' : 'bg-os-hint text-white') : listening ? 'bg-os-raised text-os-ink' : 'os-pulse bg-os-accent text-white'}`}>
            {note ? note.ok ? <Icon.Check size={76} /> : <Icon.Repeat size={68} /> : listening ? <Icon.Ear size={72} /> : <Icon.Guitar size={76} />}
          </span>
          <div className="os-title text-[3.4rem] font-semibold leading-tight">{note ? note.text : listening ? 'Listen' : 'Your turn'}</div>
        </div>
        <div className="flex items-center gap-3" aria-label={`${index + 1} of ${scores.length}`}>
          {scores.map((_, i) => (
            <span key={i} className={`h-5 rounded-full ${i < index ? 'w-5 bg-os-ok' : i === index ? 'w-12 bg-os-ink' : 'w-5 bg-os-line'}`} />
          ))}
        </div>
        <div className="h-16 w-full">
          <PlaySurface score={scores[index]} mode={phase === 'listen' ? 'listen' : 'wait'} display="hidden" hints="delay" hintMs={7000} runId={`${index}-${run}-${phase}`} onDone={onDone} leadIn={phase === 'listen' ? 500 : 0} />
        </div>
        {step.why && <Why text={step.why} />}
      </div>
      <ActionBar back={back} extras={[{ label: 'Hear it', onClick: hear, icon: <Icon.Ear size={20} /> }]} skip={{ label: 'Skip', onClick: onNext }} retry={hear} />
    </div>
  );
}

const SECONDS = ['', 'one second', 'two seconds', 'three seconds', 'four seconds', 'five seconds', 'six seconds', 'seven seconds', 'eight seconds', 'nine seconds'];

/** How long a change takes, as it is said aloud. */
export function secondsSaid(s: number): string {
  if (s < 0.75) return 'Less than a second for each change.';
  return Math.round(s) < SECONDS.length ? `About ${SECONDS[Math.round(s)]} for each change.` : 'About ten seconds for each change, or a little more.';
}

/** Back and forth between two chords, one strum each, with how quick the changes were. */
function ChangesStep({ step, onNext, onPass }: { step: StepOf<'changes'>; onNext: () => void; onPass: () => void }) {
  const passed = useRef(onPass);
  passed.current = onPass;
  const back = useBack();
  const shapes = useShapes();
  const score = useMemo(() => {
    void shapes;
    return changeScore(step.from, step.to, step.times, 60, step.variants && { variants: step.variants });
  }, [shapes, step.from, step.to, step.times, step.variants]);
  const [run, setRun] = useState(0);
  const [current, setCurrent] = useState(0);
  const [took, setTook] = useState(0);
  const [verdict, setVerdict] = useState<string | null>(null);
  const { status, start, ask } = useListening(true);
  const hears = useHears(status);
  const [note, setNote] = useState<string | null>(null);
  const [flash, setFlash] = useState(0);
  useEffect(() => {
    if (!hears) return;
    setCurrent(0);
    setVerdict(null);
    setNote(null);
    // Back and forth between two chords: the chord just left is the slip to listen for, and the follower knows it.
    const f = new Follower(score, { mode: 'wait', hintDelayMs: Infinity, hintAfterWrong: 99, giveAfter: 3 });
    const off = f.events.subscribe((ev) => {
      if (ev.type === 'step') setCurrent(ev.index);
      else if (ev.type === 'mark') {
        setNote(null);
        setFlash((n) => n + 1);
      } else if (ev.type === 'wrong' && ev.heard) setNote(`That sounded like ${sayChord(ev.heard)}.`);
      else if (ev.type === 'unclear') setNote('Not every string rang. Settle the fingers, then strum again.');
      else if (ev.type === 'done') {
        const times = ev.result.changes.map((c) => c.seconds ?? 0).filter((x) => x > 0);
        const avg = times.length ? times.reduce((a, x) => a + x, 0) / times.length : 0;
        const best = times.length ? Math.min(...times) : 0;
        useGuitar.getState().noteHands(ev.result.changes);
        passed.current();
        instrument.chime();
        setTook(avg);
        setVerdict(avg > 0 ? `Your changes took about ${avg.toFixed(1)} seconds each, the quickest ${best.toFixed(1)}. With practice they shrink toward a single beat.` : 'Done.');
      }
    });
    f.start();
    return () => {
      off();
      f.stop();
    };
  }, [hears, run, score]);
  const now = current % 2 === 0 ? step.from : step.to;
  // A chord asked for in a shape by name is held that way here. Any other is theirs to choose.
  const free = [step.from, step.to].filter((c) => !step.variants?.[c] && hasChoice(c));
  return (
    <div className="flex h-full min-h-0 flex-col">
      <StageMessage
        text={verdict ?? note ?? step.text}
        sub={verdict || note || /finger/i.test(step.text) ? null : changeAdvice(step.from, step.to, step.variants)}
        say={verdict && took > 0 ? [secondsSaid(took), 'With practice they shrink toward a single beat.'] : undefined}
        tone={verdict ? 'ok' : note ? 'hint' : undefined}
        right={
          !verdict ? (
            <span className="whitespace-nowrap rounded-full bg-os-raised px-4 py-2 text-[1.3rem] font-semibold tabular-nums">
              {Math.max(0, current)} of {step.times}
            </span>
          ) : undefined
        }
      />
      <Scroll className="min-h-0 flex-1 px-7 pb-2">
        {ask ? (
          <MicStart start={start} />
        ) : (
          <div className="flex min-h-full flex-col items-center justify-center gap-4">
            {/* The hand goes on to the next chord as soon as this one is heard, so there is always somebody to follow. */}
            <HandChanges key={run} chords={[step.from, step.to]} at={now === step.from ? 0 : 1} flash={flash} tip={false} variants={step.variants} large taken={free.length > 0 ? 26 : 22} />
            {!verdict && free.length > 0 && (
              <div className="flex flex-wrap justify-center gap-3">
                {free.map((c) => (
                  <ShapeSwitch key={c} chord={c} named />
                ))}
              </div>
            )}
            {step.why && <Why text={step.why} />}
          </div>
        )}
      </Scroll>
      <ActionBar
        back={back}
        again={verdict ? { label: 'Again', onClick: () => setRun((r) => r + 1) } : null}
        skip={verdict ? null : { label: 'Skip', onClick: onNext }}
        primary={verdict ? { label: 'Continue', onClick: onNext, auto: readSeconds(verdict) } : null}
      />
    </div>
  );
}

function QuizStep({ step, onNext }: { step: StepOf<'quiz'>; onNext: () => void }) {
  const [picked, setPicked] = useState<number | null>(null);
  const hear = useMemo(() => (step.hear ? resolveMusic(step.hear) : null), [step.hear]);
  const stopHear = useRef<(() => void) | null>(null);
  const play = useCallback(() => {
    if (!hear) return;
    stopHear.current?.();
    let cancelled = false;
    stopHear.current = () => {
      cancelled = true;
    };
    void guitar
      .unlock()
      .then(() => whenQuiet())
      .then(() => {
        if (cancelled) return;
        stopHear.current = playScore(hear, {});
      });
  }, [hear]);
  useEffect(() => {
    if (!hear) return;
    const t = setTimeout(play, 500);
    return () => {
      clearTimeout(t);
      // The example stops when the lesson moves on.
      stopHear.current?.();
      stopHear.current = null;
    };
  }, [hear, play]);
  const right = picked === step.answer;
  return (
    <TextStep
      title={step.question}
      skip={picked === null ? { label: 'Skip', onClick: onNext } : null}
      primary={picked === null ? null : { label: 'Continue', onClick: onNext, auto: right ? 4 : undefined }}
      extras={hear ? [{ label: 'Hear it', onClick: play, icon: <Icon.Ear size={20} /> }] : undefined}
      figure={step.figure ? <FigureView figure={step.figure} large /> : undefined}
      say={picked === null ? step.question : [right ? 'Right.' : null, step.explain]}
    >
      <div className="space-y-3">
        {step.choices.map((c, i) => {
          const chosen = picked === i;
          const show = picked !== null && (i === step.answer || chosen);
          return (
            <button
              key={i}
              disabled={picked !== null}
              onClick={() => {
                setPicked(i);
                if (i === step.answer) instrument.chime();
              }}
              className={`flex min-h-[5rem] w-full items-center justify-between rounded-2xl border-2 px-6 py-4 text-left text-[1.6rem] font-medium transition-colors ${
                show ? (i === step.answer ? 'border-os-ok bg-os-ok/15' : 'border-os-bad bg-os-bad/10') : 'border-os-line bg-os-surface'
              }`}
            >
              {c}
              {show && i === step.answer && <Icon.Check size={30} />}
            </button>
          );
        })}
      </div>
      {picked !== null && step.explain && <p className={`mt-5 text-[1.5rem] leading-relaxed ${right ? 'text-os-ok-ink' : 'text-os-ink'}`}>{right ? `Right. ${step.explain}` : step.explain}</p>}
    </TextStep>
  );
}

/** A lesson, with each of its chords held the way it teaches them for as long as it is open. */
export default function LessonPlayer({ lessonId, minutes, onClose }: { lessonId: string; /** Where the day has room for a part of the lesson only: how long that part is. */ minutes?: number; onClose: (paused?: boolean) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  useLayoutEffect(() => {
    setTeaching(lessonId);
    setOpen(lessonId);
    return () => setTeaching(null);
  }, [lessonId]);
  return open === lessonId ? <LessonSteps key={lessonId} lessonId={lessonId} minutes={minutes} onClose={onClose} /> : null;
}

function LessonSteps({ lessonId, minutes, onClose: leave }: { lessonId: string; minutes?: number; onClose: (paused?: boolean) => void }) {
  const onClose = useCallback(() => leave(), [leave]);
  const lesson = getLesson(lessonId);
  const progress = useGuitar((s) => s.lessons[lessonId]);
  const setLessonStep = useGuitar((s) => s.setLessonStep);
  const completeLesson = useGuitar((s) => s.completeLesson);
  const passLessonStep = useGuitar((s) => s.passLessonStep);
  const addCards = useGuitar((s) => s.addCards);
  const logPractice = useGuitar((s) => s.logPractice);
  const [index, setIndex] = useState(() => Math.min(progress?.done ? 0 : (progress?.step ?? 0), lesson.steps.length - 1));
  const [finished, setFinished] = useState(false);
  // A lesson taken in parts stops between two steps once its time is up. Asked to go on, it goes on to the end.
  const [paused, setPaused] = useState(false);
  const begun = useRef(performance.now());
  const partOver = useRef(false);
  const away = useFocus();
  const lit = useStage() !== null;
  useWakeLock(true);
  // The microphone is held for the whole lesson, not opened and closed at each step. It still steps aside for every example.
  useListening(true);
  usePracticeTimer((seconds, first) => logPractice(seconds, 0, first ? 1 : 0));
  // With the voice on, the lesson's lines are made ready while the first is being said.
  const speaks = useGuitar((s) => s.settings.speak === true);
  useEffect(() => {
    if (speaks) readyToSay(lessonLines(lesson));
  }, [lesson, speaks]);
  const step = lesson.steps[index];
  const goTo = useCallback(
    (i: number) => {
      setFinished(false);
      setIndex(i);
      setLessonStep(lessonId, i);
    },
    [lessonId, setLessonStep],
  );
  const onPass = useCallback(() => passLessonStep(lessonId, index), [index, lessonId, passLessonStep]);
  const next = useCallback(() => {
    if (index + 1 >= lesson.steps.length) {
      // A lesson is taken by playing it. One whose playing was all skipped, or jumped past, is kept as known:
      // done, but with no date, no chords put into review, and nothing said to have been learned today.
      const playing = lesson.steps.map((st, i) => (PLAYING.has(st.kind) ? i : -1)).filter((i) => i >= 0);
      const passed = useGuitar.getState().lessons[lessonId]?.passed ?? [];
      const taken = playing.length === 0 || playing.some((i) => passed.includes(i));
      completeLesson(lessonId, taken);
      if (taken) {
        addCards([...(lesson.small ?? []), ...(lesson.chords ?? [])].map((c) => `chord:${c}`));
        instrument.chime();
      }
      setFinished(true);
      return;
    }
    goTo(index + 1);
    // Not with only the last step to go.
    if (minutes && !partOver.current && lesson.steps.length - index > 2 && (performance.now() - begun.current) / 60000 >= minutes - 0.5) {
      partOver.current = true;
      setPaused(true);
    }
  }, [addCards, completeLesson, goTo, index, lesson, lessonId, minutes]);
  const [jam, setJam] = useState<{ step: number; open: boolean } | null>(null);
  const [planning, setPlanning] = useState(false);
  const known = progress?.skipped === true;
  const back = useMemo(() => (index > 0 && !finished ? () => goTo(index - 1) : null), [finished, goTo, index]);

  if (jam?.open)
    return (
      <JamRoom
        start="listen"
        inLesson
        onClose={() => {
          setJam({ step: index, open: false });
          onPass();
        }}
      />
    );

  if (planning) return <ConcertPlan onClose={() => setPlanning(false)} />;

  let body: JSX.Element;
  if (paused) {
    body = (
      <div className="flex h-full min-h-0 flex-col">
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6 px-8 text-center">
          <Said line={['A good place to stop.', 'That is a part of this lesson, and enough of it for one day. The rest comes next time, from right here.']} />
          <h2 className="os-fade-up os-title text-[3.4rem] leading-tight">A good place to stop</h2>
          <p className="os-say os-fade-up max-w-2xl">That is a part of this lesson, and enough of it for one day. The rest comes next time, from right here.</p>
        </div>
        <ActionBar again={{ label: 'Keep going', onClick: () => setPaused(false) }} primary={{ label: 'Finish', onClick: () => leave(true), auto: 10 }} />
      </div>
    );
  } else if (finished) {
    const songs = (lesson.songs ?? []).map((id) => getSong(id).title);
    const chords = [...(lesson.small ?? []), ...(lesson.chords ?? [])];
    body = (
      <div className="flex h-full min-h-0 flex-col">
        <Said line={known ? null : ['Lesson done.', songs.length === 0 ? null : songs.length === 1 ? 'A new song has joined your songs.' : 'New songs have joined your songs.']} />
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6 px-8 text-center">
          <div className="os-pop flex h-24 w-24 items-center justify-center rounded-full bg-os-ok text-white">
            <Icon.Check size={54} />
          </div>
          <div className="os-fade-up">
            <div className="text-[1.15rem] font-semibold uppercase tracking-widest text-os-muted">{known ? 'Kept as known' : 'Lesson done'}</div>
            <h2 className="mt-2 os-title text-[3.4rem] leading-tight">{lesson.title}</h2>
            {known && <p className="os-say mx-auto mt-4 max-w-2xl">The playing in this lesson was passed over, so it is kept as one you already know. Open it again any time to play it through.</p>}
            {!known && (chords.length > 0 || songs.length > 0) && (
              <p className="os-say mx-auto mt-4 max-w-2xl">
                {chords.length > 0 ? `New ${chords.length === 1 ? 'chord' : 'chords'}, ${chords.join(' and ')}. ` : ''}
                {songs.length ? `${songs.join(' and ')} ${songs.length === 1 ? 'has' : 'have'} joined your songs.` : ''}
              </p>
            )}
          </div>
        </div>
        <ActionBar primary={{ label: 'Finish', onClick: onClose, auto: 8 }} />
      </div>
    );
  } else {
    switch (step.kind) {
      case 'say':
        body = <SayStep key={index} step={step} onNext={next} />;
        break;
      case 'check':
        body = <CheckStep key={index} step={step} onNext={next} />;
        break;
      case 'tune':
        body = <TuneStep key={index} step={step} onNext={next} />;
        break;
      case 'listen':
        body = <ListenStep key={index} step={step} onNext={next} />;
        break;
      case 'play':
        body = <PlayStep key={index} step={step} onNext={next} onPass={onPass} />;
        break;
      case 'band':
        body = <BandStep key={index} step={step} onNext={next} onPass={onPass} />;
        break;
      case 'solo':
        body = <SoloStep key={index} step={step} back={back} onNext={next} onPass={onPass} />;
        break;
      case 'jam':
        body = <JamStep key={index} step={step} been={jam?.step === index} onOpen={() => setJam({ step: index, open: true })} onNext={next} />;
        break;
      case 'concert':
        body = <ConcertStep key={index} step={step} onOpen={() => setPlanning(true)} onNext={next} />;
        break;
      case 'strings':
        body = <StringsStep key={index} step={step} onNext={next} onPass={onPass} />;
        break;
      case 'find':
        body = <FindStep key={index} step={step} onNext={next} onPass={onPass} />;
        break;
      case 'echo':
        body = <EchoStep key={index} step={step} onNext={next} onPass={onPass} />;
        break;
      case 'changes':
        body = <ChangesStep key={index} step={step} onNext={next} onPass={onPass} />;
        break;
      case 'quiz':
        body = <QuizStep key={index} step={step} onNext={next} />;
        break;
    }
  }

  // Where the band plays, the lights go down, in the colours of its song.
  const lights = finished || paused || !lit ? null : step.kind === 'band' ? stageFor(step.music.song) : step.kind === 'solo' ? stageFor(soloLook(step.round)) : step.kind === 'jam' ? stageFor(JAM_LOOK) : null;

  return (
    <div className={`absolute inset-0 z-40 flex flex-col os-safe-top os-safe-bottom ${lights?.className ?? 'bg-os-bg'}`} style={lights?.style}>
      <header className="flex h-16 shrink-0 items-center gap-2 px-3">
        <IconButton label="Close" onClick={onClose} className="h-14 w-14">
          <Icon.Close size={26} />
        </IconButton>
        <div className={`flex min-w-0 flex-1 items-center gap-5 transition-opacity duration-300 ${away ? 'pointer-events-none opacity-0' : ''}`}>
          <div className="min-w-0 shrink truncate os-title text-[1.5rem]">{lesson.title}</div>
          {/* Every step of the lesson. Any of them can be gone to with a tap, forward or back. */}
          <nav className="flex shrink-0 items-center" aria-label="Steps of this lesson">
            {lesson.steps.map((_, i) => (
              <button key={i} onClick={() => goTo(i)} aria-label={`Step ${i + 1} of ${lesson.steps.length}`} aria-current={i === index && !finished ? 'step' : undefined} className="flex h-12 items-center px-[3px]">
                <span className={`block h-3 rounded-full transition-all ${finished || i < index ? 'w-6 bg-os-ok' : i === index ? 'w-11 bg-os-ink' : 'w-6 bg-os-line'}`} />
              </button>
            ))}
          </nav>
        </div>
        <VoiceButton />
      </header>
      <BackContext.Provider value={back}>
        <div className="min-h-0 flex-1">{body}</div>
      </BackContext.Provider>
    </div>
  );
}
