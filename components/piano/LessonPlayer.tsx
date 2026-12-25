'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { instrument } from '@/lib/piano/audio/instrument';
import { jukebox } from '@/lib/piano/audio/jukebox';
import { allStages, getLesson, getPiece, lessonOrder, resolveMusic } from '@/lib/piano/content/catalog';
import type { Lesson, Step } from '@/lib/piano/content/types';
import { notAttempted, type FlowResult, type Take } from '@/lib/piano/engine/flow';
import { noteBus } from '@/lib/piano/input/bus';
import { ANSWER_KEYS, answerKeys } from '@/lib/piano/learn/answers';
import { diagnose, inWords, waitSummary } from '@/lib/piano/learn/coach';
import { judgeShape, judgeVoice, modelStrength, type Picture } from '@/lib/piano/learn/music';
import { endsOf } from '@/lib/piano/input/ends';
import { input, isRemoteKey } from '@/lib/piano/input/hub';
import { midi } from '@/lib/piano/input/midi';
import { usePiano } from '@/lib/piano/learn/store';
import type { Score } from '@/lib/piano/music/score';
import { countedFromLeft, midiLabel, pitchClass } from '@/lib/piano/music/theory';
import FigureView from './Figures';
import { playersCan, QUIET_AFTER_AUTO, quietRemote, readingMs, useHints, useInputMode, useJukebox, usePlaysAlong, usePracticeTimer, useQuietRemote, useRemote, useWakeLock } from './hooks';
import { Keyboard, flashKey } from './Keyboard';
import PlaySurface from './PlaySurface';
import TouchPicture from './TouchPicture';
import type { Activity } from './Screens';
import { useOnward } from './session';
import { Button, Dots, Foot, Icon, IconButton, Marks, Moment, Prose, Say, Sheet } from './ui';

type StepOf<K extends Step['kind']> = Extract<Step, { kind: K }>;

/** A way back to the step before, for the steps that offer it from the piano. Null on the first step. */
const BackContext = createContext<(() => void) | null>(null);

/** The last tune of the lesson that went well, as the learner played it, for hearing at the end. */
interface LastTune {
  take: Take;
  score: Score;
}
const LastTuneContext = createContext<{ current: LastTune | null }>({ current: null });

/** Why a step is taught the way it is: a small button that opens the answer, for whoever asks. */
function useWhy(text?: string): { open: boolean; button: ReactNode; sheet: ReactNode } {
  const [open, setOpen] = useState(false);
  if (!text) return { open: false, button: null, sheet: null };
  return {
    open,
    button: (
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)} icon={<Icon.Info size={20} />} className="!px-2 !text-mc-muted">
        Why
      </Button>
    ),
    sheet: (
      <Sheet open={open} onClose={() => setOpen(false)} title="Why it is taught this way">
        <p className="text-[1.35rem] leading-relaxed text-mc-ink/85">{text}</p>
      </Sheet>
    ),
  };
}

/** The way to the step before, beside the buttons of a step that is played. */
function StepBack() {
  const back = useContext(BackContext);
  if (!back) return null;
  return (
    <IconButton label="The step before" onClick={back} className="!h-14 !w-14 bg-mc-raised !text-mc-ink">
      <Icon.Left size={22} />
    </IconButton>
  );
}

/** A page of words in the middle of the screen, with the ways back and on at its foot. */
function TextStep({
  title,
  children,
  aside,
  onNext,
  nextLabel = 'Continue',
  pedal = true,
  why,
}: {
  title?: string;
  children: ReactNode;
  /** A picture that goes with the words. On a wide screen it stands beside them, so both are in view without scrolling. */
  aside?: ReactNode;
  onNext: () => void;
  nextLabel?: string;
  /** Whether the right pedal turns the page. Not on a page that asks for the pedal to be tried. */
  pedal?: boolean;
  why?: string;
}) {
  const back = useContext(BackContext);
  const reason = useWhy(why);
  // Nothing is being played on a page of words, so the bottom key is free to turn back a page.
  useRemote({ primary: onNext, secondary: back ?? undefined, pedal }, !reason.open);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="mc-scroll min-h-0 flex-1">
        {/* Set large and dark: this is read from the bench, at arm's length. */}
        <div
          className={`mc-fade-up mx-auto flex min-h-full w-full flex-col justify-center gap-8 px-10 py-6 ${
            aside ? 'max-w-2xl landscape:max-w-6xl landscape:flex-row landscape:items-center landscape:gap-14' : 'max-w-3xl'
          }`}
        >
          <div className={aside ? 'landscape:flex-1' : undefined}>
            {title && <h2 className="mb-5 font-mc-serif text-[2.8rem] leading-tight">{title}</h2>}
            {children}
            {reason.button && <div className="-ml-2 mt-4">{reason.button}</div>}
          </div>
          {aside && <div className="landscape:flex-1">{aside}</div>}
        </div>
      </div>
      <StepFoot onNext={onNext} nextLabel={nextLabel} pedal={pedal} />
      {reason.sheet}
    </div>
  );
}

/** The foot of a step that is read, not played. */
function StepFoot({ onNext, nextLabel = 'Continue', disabled, pedal }: { onNext: () => void; nextLabel?: string; disabled?: boolean; pedal?: boolean }) {
  const back = useContext(BackContext);
  const hints = useHints();
  return (
    <Foot
      left={
        back && (
          <Button variant="soft" onClick={back} hint={hints.bottom} icon={<Icon.Left size={20} />}>
            Back
          </Button>
        )
      }
      right={
        <Button size="lg" disabled={disabled} onClick={onNext} hint={disabled ? undefined : pedal ? hints.onward : hints.top} className="min-w-[260px]">
          {nextLabel}
        </Button>
      }
    />
  );
}

function SayStep({ step, onNext }: { step: StepOf<'say'>; onNext: () => void }) {
  return (
    <TextStep title={step.title} onNext={onNext} pedal={!/pedal/i.test(step.text)} aside={step.figure ? <FigureView figure={step.figure} /> : undefined} why={step.why}>
      <Prose text={step.text} className="text-[1.7rem] leading-normal text-mc-ink/85" />
    </TextStep>
  );
}

function CheckStep({ step, onNext }: { step: StepOf<'check'>; onNext: () => void }) {
  // On a page that asks the learner to try things at the piano, the pedal is a pedal.
  const pedal = !step.playing && !/pedal/i.test(`${step.text ?? ''} ${step.items.join(' ')}`);
  return (
    <TextStep title={step.title} onNext={onNext} nextLabel={step.button ?? 'Continue'} pedal={pedal}>
      {step.text && <Prose text={step.text} className="mb-6 text-[1.7rem] leading-normal text-mc-ink/85" />}
      <ul className="space-y-3">
        {step.items.map((item, i) => (
          <li key={i} className="flex min-h-[4.25rem] items-center gap-4 rounded-2xl border border-mc-line bg-mc-surface px-5 py-3 text-[1.45rem] leading-snug">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-mc-raised text-mc-ink">
              <Icon.Check size={18} />
            </span>
            {item}
          </li>
        ))}
      </ul>
    </TextStep>
  );
}

/** How long a finished demonstration stays up before the lesson goes on by itself. */
const FLOW_MS = 2600;

function ListenStep({ step, onNext, onAuto }: { step: StepOf<'listen'>; onNext: () => void; onAuto: () => void }) {
  const score = useMemo(() => resolveMusic(step.music), [step.music]);
  const [run, setRun] = useState(0);
  const [done, setDone] = useState(false);
  const hints = useHints();
  const again = useCallback(() => {
    setDone(false);
    setRun((r) => r + 1);
  }, []);
  // Once it has been heard it goes on by itself after a moment, so the hands can stay on the keys.
  // Asking to hear it again within that moment keeps it here.
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(onAuto, FLOW_MS);
    return () => clearTimeout(t);
  }, [done, onAuto]);
  useRemote({ primary: onNext, secondary: again });
  return (
    <div className="flex h-full min-h-0 flex-col">
      <Say text={step.text} />
      <div className="min-h-0 flex-1">
        <PlaySurface
          score={score}
          hands={step.hands}
          mode="listen"
          display={step.display ?? 'staff'}
          players={step.players}
          runId={run}
          onDone={() => setDone(true)}
          // The first time, leave time to read what to listen for. A longer line gets longer.
          leadIn={run === 0 ? readingMs(step.text) : 350}
          left={
            <>
              <StepBack />
              <Button variant="soft" onClick={again} icon={<Icon.Repeat size={20} />} hint={hints.bottom}>
                Again
              </Button>
            </>
          }
          right={
            <Button variant={done ? 'primary' : 'line'} onClick={onNext} className="relative overflow-hidden" hint={hints.top}>
              {done ? 'Go on' : 'Skip'}
              {done && <span className="mc-lead absolute bottom-0 left-0 h-1 bg-mc-bg/60" style={{ animationDuration: `${FLOW_MS}ms` }} aria-hidden="true" />}
            </Button>
          }
        />
      </div>
    </div>
  );
}

function describe(result: FlowResult): string {
  if (result.mode === 'wait') {
    if (result.clean) return result.totalNotes === 1 ? 'That is the one.' : 'Every note right the first time.';
    if (result.totalNotes === 1) return 'You found it on a later try.';
    return `${waitSummary(result)}.`;
  }
  const pct = Math.round(result.accuracy * 100);
  const timing = result.onTime >= 0.8 ? 'well in time' : result.biasMs > 25 ? 'a little behind the beat' : result.biasMs < -25 ? 'a little ahead of the beat' : 'a bit uneven';
  return `${pct} percent of the notes, ${timing}.`;
}

function PlayStep({ step, onNext, onAuto }: { step: StepOf<'play'>; onNext: () => void; onAuto: () => void }) {
  const score = useMemo(() => resolveMusic(step.music), [step.music]);
  const mode = step.mode ?? 'wait';
  const need = step.passes ?? 1;
  // For the steps about shaping and balance: the hand with the tune, and the music on the stand as one phrase.
  const tune = step.hands?.length === 1 ? step.hands[0] : 'R';
  const phrases = useMemo<Array<[number, number]>>(() => [[score.measureOffset, score.measureOffset + score.measureCount - 1]], [score]);
  const strength = useMemo(() => {
    if (step.touch !== 'shape' && step.touch !== 'balance') return undefined;
    return modelStrength(step.touch === 'shape' ? 'shape' : 'voice', tune, [[0, score.measureCount - 1]], score.measureStarts, score.totalBeats);
  }, [score, step.touch, tune]);
  const [run, setRun] = useState(0);
  const [have, setHave] = useState(0);
  const [verdict, setVerdict] = useState<{ ok: boolean; text: string; picture?: Picture } | null>(null);
  // Hearing the music played first, between attempts. Not where it is to be played from memory or only tapped.
  const [hearing, setHearing] = useState(false);
  const canHear = step.display !== 'hidden' && !step.anyKey;
  const inputMode = useInputMode();
  // The players are only spoken of where they will be heard.
  const playersOn = usePiano((s) => s.settings.players);
  const along = usePlaysAlong();
  const text = typeof step.players === 'string' && playersOn && playersCan(mode, along) ? step.players : step.text;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const keep = useContext(LastTuneContext);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  // How many times the right pedal went down in this run, for the steps that are about it.
  const pedalPresses = useRef(0);
  useEffect(() => {
    if (!step.pedal) return;
    let down = false;
    return midi.pedals.subscribe((ev) => {
      if (ev.pedal !== 'sustain') return;
      const now = down ? ev.value > 0.3 : ev.value >= 0.6;
      if (now && !down) pedalPresses.current++;
      down = now;
    });
  }, [step.pedal]);

  const again = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    setHearing(false);
    pedalPresses.current = 0;
    setVerdict(null);
    setRun((r) => r + 1);
  }, []);

  /** Play the music through once, then the learner's turn comes back as it was. */
  const hear = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    setVerdict(null);
    setHearing(true);
    setRun((r) => r + 1);
  }, []);

  const onDone = useCallback(
    (result: FlowResult | null) => {
      if (hearing) {
        setHearing(false);
        setRun((r) => r + 1);
        return;
      }
      if (!result) return;
      // A timed run in which no key was touched is not an attempt. It waits at the gate again.
      if (notAttempted(result)) {
        again();
        return;
      }
      // Without a beat, most of it has to come with no wrong key, and no more than half with the key shown.
      let ok = mode === 'wait' ? result.accuracy >= 0.6 && result.hintedSteps <= Math.max(1, result.totalSteps * 0.5) : result.accuracy >= 0.7;
      let text = describe(result);
      // A keyboard without touch sends every key alike, and what cannot be heard is not judged.
      if (ok && step.touch && inputMode === 'midi' && midi.touchless) {
        setHave(need);
        setVerdict({ ok: true, text: 'Right notes. Every key of your keyboard reaches the app equally loud, so it cannot tell soft from firm. If there is a setting for touch, switch it on.' });
        instrument.chime();
        return;
      }
      if (ok && (step.touch === 'shape' || step.touch === 'balance') && inputMode === 'midi') {
        const out = step.touch === 'shape' ? judgeShape(result, tune, phrases) : judgeVoice(result, tune);
        text = out.message;
        if (!out.passed) {
          setHave(0);
          setVerdict({ ok: false, text, picture: out.picture });
          return;
        }
        // There is something to look at, so it stays until the learner goes on.
        setHave(need);
        setVerdict({ ok: true, text, picture: out.picture });
        instrument.chime();
        return;
      }
      if (ok && step.touch && result.velocity !== null) {
        if (step.touch === 'soft' && result.velocity > 0.45) {
          ok = false;
          text = 'Right notes, but louder than soft. Let the keys down gently.';
        } else if (step.touch === 'loud' && result.velocity < 0.6) {
          ok = false;
          text = 'Right notes, but not yet full. Let the weight of your arm fall into the keys.';
        }
        // The notes were right, so there is nothing to slow down for. Only the touch is to be put right.
        if (!ok) {
          setHave(0);
          setVerdict({ ok: false, text });
          return;
        }
      }
      // Where the step is about the pedal, the notes alone are not the point. Only a piano over MIDI reports its pedal.
      if (ok && step.pedal && inputMode === 'midi') {
        const presses = pedalPresses.current;
        if (presses === 0) {
          ok = false;
          text =
            result.totalSteps >= 3
              ? 'Right notes, but the pedal stayed up. Press the right pedal after the first chord, and change it after each new one.'
              : 'Right notes, but the pedal stayed up. Put the right pedal down and play it again.';
          if (!midi.pedalSeen) text += ' If your keyboard has no pedal, move on.';
        } else if (presses === 1 && result.totalSteps >= 3) {
          ok = false;
          text = 'The pedal went down and stayed down, so the chords ran into each other. Let it up and straight back down just after each new chord.';
        }
        if (!ok) {
          setHave(0);
          setVerdict({ ok: false, text });
          return;
        }
      }
      // Where the step is about holding long notes, letting them go early is the thing to put right.
      if (ok && step.hold && result.held !== null && result.held < 0.75) {
        ok = false;
        text = 'The rhythm was right, but the long notes were let go early. Keep each key down for all of its beats.';
        setHave(0);
        setVerdict({ ok: false, text });
        return;
      }
      if (ok) {
        if (step.players !== undefined && result.take) keep.current = { take: result.take, score };
        const total = have + 1;
        setHave(total);
        if (total >= need) {
          setVerdict({ ok: true, text });
          instrument.chime();
          timer.current = setTimeout(onAuto, 1700);
        } else {
          setVerdict({ ok: true, text: `${text} Once more to make it stick.` });
          timer.current = setTimeout(again, 1700);
        }
      } else {
        setHave(0);
        // Say what went wrong where the playing shows it, and fall back on general advice where it does not.
        const found = diagnose(result);
        setVerdict({
          ok: false,
          text:
            mode !== 'wait'
              ? `${text} ${found ?? 'Try again and keep going through any slip.'}`
              : result.totalNotes === 1
                ? `${text} Have another look at where it sits, then play it once more.`
                : `${text} ${found ? `${found} Go slower there.` : 'Go slower and look at each note before you play it.'}`,
        });
      }
    },
    [again, have, hearing, inputMode, keep, mode, need, onAuto, phrases, score, step.hold, step.pedal, step.players, step.touch, tune],
  );

  const reason = useWhy(step.why);
  // The same two keys mean the same two things all the way through: the top key goes on, the bottom key plays it again.
  useRemote({ primary: onNext, secondary: again }, !reason.open);
  const hints = useHints();

  return (
    <div className="flex h-full min-h-0 flex-col">
      <Say text={verdict ? verdict.text : text} tone={verdict ? (verdict.ok ? 'ok' : 'hint') : undefined}>
        {!verdict && reason.button}
        {need > 1 && <Dots have={have} of={need} label={`${have} of ${need} good times through`} />}
      </Say>
      <div className="min-h-0 flex-1">
        <PlaySurface
          score={score}
          hands={step.hands}
          mode={hearing ? 'listen' : mode}
          tempoPct={step.tempoPct ?? 100}
          display={step.display ?? 'staff'}
          hints={step.hints ?? 'delay'}
          // With nothing on the stand the learner is recalling, so the key waits longer before it shows itself.
          hintMs={step.display === 'hidden' ? 9000 : undefined}
          fingering={step.fingering ?? true}
          names={step.names ?? false}
          anyKey={step.anyKey}
          sustain={step.hold}
          contourLabel={step.anyKey ? 'none' : 'finger'}
          players={step.players !== undefined}
          strength={strength}
          cover={verdict?.picture ? <TouchPicture picture={verdict.picture} score={score} /> : null}
          runId={run}
          onDone={onDone}
          held={reason.open}
          left={
            <>
              <StepBack />
              <Button variant={verdict && !verdict.ok ? 'primary' : 'soft'} onClick={again} hint={hints.bottom} icon={<Icon.Repeat size={20} />}>
                {verdict && !verdict.ok ? 'Try again' : 'Again'}
              </Button>
              {canHear && (
                <Button variant="soft" onClick={hearing ? again : hear} icon={hearing ? <Icon.Stop size={18} /> : <Icon.Ear size={20} />}>
                  {hearing ? 'Stop' : 'Hear it'}
                </Button>
              )}
            </>
          }
          right={
            <Button variant={verdict?.ok ? 'primary' : 'line'} onClick={onNext} hint={hints.top}>
              {!verdict ? 'Skip' : verdict.ok ? 'Go on' : 'Move on'}
            </Button>
          }
        />
      </div>
      {reason.sheet}
    </div>
  );
}

function EchoStep({ step, onNext, onAuto }: { step: StepOf<'echo'>; onNext: () => void; onAuto: () => void }) {
  const scores = useMemo(
    () => step.motifs.map((m) => resolveMusic(step.hand === 'L' ? { lh: m, key: step.key, tempo: 88 } : { rh: m, key: step.key, tempo: 88 })),
    [step],
  );
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<'listen' | 'play'>('listen');
  const [run, setRun] = useState(0);
  const [tries, setTries] = useState(0);
  // The reply above the stand, with the few words shown on the stand itself to match it.
  const [note, setNote] = useState<{ ok: boolean; text: string; stand: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hints = useHints();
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

  const advance = useCallback((auto?: boolean) => {
    if (timer.current) clearTimeout(timer.current);
    if (index + 1 >= scores.length) {
      if (auto === true) onAuto();
      else onNext();
      return;
    }
    // Moved on by itself: a press already on its way is not a wish to skip the pattern that follows.
    if (auto === true) quietRemote(QUIET_AFTER_AUTO);
    setIndex((i) => i + 1);
    setTries(0);
    setNote(null);
    setPhase('listen');
    setRun((r) => r + 1);
  }, [index, onAuto, onNext, scores.length]);

  const onDone = useCallback(
    (result: FlowResult | null) => {
      if (phase === 'listen') {
        timer.current = setTimeout(() => {
          setPhase('play');
          setRun((r) => r + 1);
        }, 120);
        return;
      }
      if (!result) return;
      if (result.clean) {
        setNote({ ok: true, text: 'Yes, that is it.', stand: 'That is it' });
        timer.current = setTimeout(() => advance(true), 1100);
      } else if (tries < 1) {
        setTries((t) => t + 1);
        setNote({ ok: false, text: 'Not quite. Listen once more.', stand: 'Listen again' });
        timer.current = setTimeout(hear, 1300);
      } else {
        setNote({ ok: false, text: 'You found it in the end. On to the next.', stand: 'On to the next' });
        timer.current = setTimeout(() => advance(true), 1500);
      }
    },
    [advance, hear, phase, tries],
  );

  const reason = useWhy(step.why);
  useRemote({ primary: () => advance(), secondary: hear }, !reason.open);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <Say text={note ? note.text : step.text} tone={note ? (note.ok ? 'ok' : 'hint') : undefined}>
        {!note && reason.button}
        <Dots have={index} of={scores.length} label={`${index + 1} of ${scores.length}`} />
      </Say>
      <div className="min-h-0 flex-1">
        <PlaySurface
          score={scores[index]}
          mode={phase === 'listen' ? 'listen' : 'wait'}
          display="hidden"
          hints="never"
          // While a reply is up, the stand does not go on asking for the same thing.
          hiddenPrompt={note ? note.stand : 'Now play what you heard'}
          catchUp={2.2}
          runId={`${index}-${run}`}
          onDone={onDone}
          held={reason.open}
          left={
            <>
              <StepBack />
              <Button variant="soft" onClick={hear} icon={<Icon.Ear size={20} />} hint={hints.bottom}>
                Hear it
              </Button>
            </>
          }
          right={
            <Button variant="line" onClick={() => advance()} hint={hints.top}>
              Skip
            </Button>
          }
        />
      </div>
      {reason.sheet}
    </div>
  );
}

function FindStep({ step, onNext, onAuto }: { step: StepOf<'find'>; onNext: () => void; onAuto: () => void }) {
  const kbRef = useRef<HTMLDivElement>(null);
  const found = useRef(new Set<number>());
  const [count, setCount] = useState(0);
  // Where one very key is asked for, what to say to another of the same name.
  const [said, setSaid] = useState<string | null>(null);
  const mode = useInputMode();
  const settings = usePiano((s) => s.settings);
  const ends = endsOf(settings);
  // Once the size of their piano is known, it can be said which one of its name a key is.
  const lowest = (settings.byEar ? settings.heardKeys : settings.lowKey) === undefined ? undefined : ends.low;
  // One very key is shown where it lies on the whole of their piano. On the screen there are only the keys that fit.
  const whole = step.key !== undefined && mode !== 'touch';
  const low = whole ? ends.low : (step.low ?? 48);
  const high = whole ? ends.high : (step.high ?? 83);
  const text = useMemo(() => {
    if (step.key === undefined) return step.text;
    const where =
      mode === 'touch'
        ? 'It is the one that is lit.'
        : lowest !== undefined
          ? `On your piano it is **${countedFromLeft(step.key, lowest)}**.`
          : `It is the ${midiLabel(step.key)} nearest the middle of your piano.`;
    return step.text.replace('{where}', where);
  }, [lowest, mode, step]);
  const back = useContext(BackContext);
  // On a full piano the top key is a C and the bottom key an A. Where the step asks for that note,
  // the key is an answer like any other. Where it does not, the key keeps its usual meaning.
  const wanted = useCallback((midi: number) => (step.key === undefined ? step.pitchClasses.includes(pitchClass(midi)) : midi === step.key), [step]);
  const topSkips = !wanted(input.highKey);
  useRemote({ primary: topSkips ? onNext : undefined, secondary: wanted(input.lowKey) ? undefined : (back ?? undefined) });
  const hints = useHints();

  useEffect(() => {
    found.current = new Set();
    setCount(0);
    setSaid(null);
    let finished = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsub = noteBus.subscribe((ev) => {
      if (ev.type !== 'on' || finished) return;
      if (ev.source === 'midi' && isRemoteKey(ev.midi) && !wanted(ev.midi)) return;
      if (wanted(ev.midi)) {
        flashKey(kbRef.current, ev.midi, 'ok', 700);
        setSaid(null);
        if (!found.current.has(ev.midi)) {
          found.current.add(ev.midi);
          setCount(found.current.size);
          if (found.current.size >= step.count) {
            finished = true;
            instrument.chime();
            timer = setTimeout(onAuto, 1000);
          }
        }
      } else {
        flashKey(kbRef.current, ev.midi, 'bad');
        if (step.key !== undefined && step.pitchClasses.includes(pitchClass(ev.midi))) {
          const name = midiLabel(step.key);
          setSaid(ev.midi > step.key ? `That is a ${name} too, and a higher one. Look further to the left.` : `That is a ${name} too, and a lower one. Look further to the right.`);
        }
      }
    });
    return () => {
      unsub();
      if (timer) clearTimeout(timer);
    };
  }, [step, onAuto, wanted]);
  const backByKey = !wanted(input.lowKey);
  const shown = useMemo(() => (step.show === undefined ? undefined : { [step.show]: { kind: 'target' as const } }), [step.show]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6 px-10 text-center">
        <Prose text={text} className="mc-fade-up max-w-3xl font-mc-serif text-[2.2rem] leading-snug text-mc-ink" />
        {step.key !== undefined ? (
          <p role="status" className="min-h-[2rem] text-[1.35rem] leading-snug text-mc-hint-ink">
            {said}
          </p>
        ) : (
          <Dots have={count} of={step.count} label={`${count} of ${step.count} found`} />
        )}
        {/* Where an end key is one of the notes asked for, it is an answer, so it is said. */}
        {hints.top && !topSkips && <p className="text-[1.05rem] text-mc-muted">The top key of the piano is one of them too.</p>}
      </div>
      <Foot
        left={
          back && (
            <Button variant="soft" onClick={back} hint={backByKey ? hints.bottom : undefined} icon={<Icon.Left size={20} />}>
              Back
            </Button>
          )
        }
        right={
          <Button variant="line" onClick={onNext} hint={topSkips ? hints.top : undefined}>
            Skip
          </Button>
        }
      />
      <div ref={kbRef} className="shrink-0">
        <Keyboard
          low={low}
          high={high}
          height={mode === 'touch' ? 200 : 130}
          labels={step.labels ?? 'none'}
          marks={shown}
          interactive={mode === 'touch'}
          sound={mode === 'touch'}
        />
      </div>
    </div>
  );
}

/** How long a question is up before the piano can answer it, so a note still sounding from the music before is not taken as one. */
const ARM_MS = 900;

function QuizStep({ step, onNext }: { step: StepOf<'quiz'>; onNext: () => void }) {
  const [picked, setPicked] = useState<number | null>(null);
  const mode = useInputMode();
  const back = useContext(BackContext);
  const answered = picked !== null;
  const keys = useMemo(() => (mode === 'midi' ? answerKeys(step.choices) : null), [mode, step.choices]);
  // A question about the pedal may have the learner try it, so there the pedal stays a pedal.
  const pedal = !/pedal/i.test(`${step.question} ${step.choices.join(' ')}`);
  useRemote({ primary: answered ? onNext : undefined, secondary: back ?? undefined, pedal });
  // Answered from the piano, so the hands stay where they are.
  useEffect(() => {
    if (!keys || answered) return;
    const from = performance.now() + ARM_MS;
    const down = new Set<number>();
    // Keys still held from the step before have to come up first.
    let clear = false;
    return noteBus.subscribe((ev) => {
      if (ev.source !== 'midi' || isRemoteKey(ev.midi)) return;
      if (ev.type === 'off') {
        down.delete(ev.midi);
        return;
      }
      const ready = performance.now() >= from && (clear || down.size === 0);
      down.add(ev.midi);
      if (!ready) return;
      clear = true;
      const i = keys.pcs.indexOf(pitchClass(ev.midi));
      if (i >= 0) setPicked(i);
    });
  }, [answered, keys]);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="mc-scroll min-h-0 flex-1">
        <div className="mc-fade-up mx-auto flex min-h-full w-full max-w-3xl flex-col justify-center px-8 py-6">
          <h2 className="font-mc-serif text-[2.4rem] leading-tight">{step.question}</h2>
          {/* It keeps its place once answered, so that the answers do not move under the finger that chose. */}
          {keys && <p className={`mt-2 text-[1.25rem] text-mc-muted ${answered ? 'invisible' : ''}`}>{keys.byNote ? 'Play the note, or tap it' : 'Play the key beside it, or tap it'}</p>}
          {step.figure && (
            <div className="mt-5">
              <FigureView figure={step.figure} />
            </div>
          )}
          <div className="mt-6 space-y-3">
            {step.choices.map((choice, i) => {
              const isAnswer = i === step.answer;
              const state = !answered ? 'idle' : isAnswer ? 'right' : i === picked ? 'wrong' : 'dim';
              return (
                <button
                  key={i}
                  disabled={answered}
                  onClick={() => setPicked(i)}
                  className={`flex w-full items-center gap-4 rounded-2xl border px-5 py-4 text-left text-[1.5rem] font-medium transition-colors ${
                    state === 'idle'
                      ? 'border-mc-line bg-mc-surface active:bg-mc-raised'
                      : state === 'right'
                        ? 'border-mc-ok bg-mc-ok/10 text-mc-ok-ink'
                        : state === 'wrong'
                          ? 'border-mc-bad bg-mc-bad/10 text-mc-bad'
                          : 'border-mc-line bg-mc-surface opacity-50'
                  }`}
                >
                  {/* A key to press is shown only where the choice does not name its own. */}
                  {keys && !keys.byNote && (
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-mc-line bg-mc-bg font-mc-serif text-[1.3rem] text-mc-ink" aria-hidden="true">
                      {ANSWER_KEYS[i].name}
                    </span>
                  )}
                  <span className="min-w-0 flex-1">{choice}</span>
                  {state === 'right' && <Icon.Check size={24} />}
                  {state === 'wrong' && <Icon.Close size={24} />}
                </button>
              );
            })}
          </div>
          {answered && step.explain && (
            <p className="mc-fade-up mt-5 text-[1.45rem] leading-normal text-mc-ink/85">
              {picked === step.answer ? 'Right. ' : 'Not quite. '}
              {step.explain}
            </p>
          )}
        </div>
      </div>
      <StepFoot onNext={onNext} disabled={!answered} pedal={pedal} />
    </div>
  );
}

/** Two taps closer together than this are one. */
const TWICE_MS = 500;

function Complete({ lesson, onDone }: { lesson: Lesson; onDone: (then?: Activity) => void }) {
  const hints = useHints();
  const { label, session } = useOnward();
  const lessons = usePiano((s) => s.lessons);
  const pieces = usePiano((s) => s.pieces);
  // Opened by itself, a finished lesson still leads somewhere: to the piece it brought, or to the lesson after it.
  const follow = useMemo<{ label: string; to: Activity } | null>(() => {
    if (session) return null;
    const piece = lesson.pieces?.find((id) => !pieces[id]?.learned);
    if (piece) return { label: `Practise ${getPiece(piece).title}`, to: { kind: 'piece', id: piece } };
    const order = lessonOrder();
    const after = order.slice(order.indexOf(lesson.id) + 1).find((id) => !lessons[id]?.done);
    return after ? { label: `Next lesson: ${getLesson(after).title}`, to: { kind: 'lesson', id: after } } : null;
  }, [lesson, lessons, pieces, session]);
  // The tune the lesson ended on, as the learner played it. Hearing it from the outside is the reward for it.
  const mine = useContext(LastTuneContext).current;
  const now = useJukebox();
  // Until it has been heard once it is the main thing to do here, for the piano's keys as well.
  const [heard, setHeard] = useState(false);
  const heardAt = useRef(0);
  const hear = useCallback(() => {
    if (!mine) return;
    heardAt.current = performance.now();
    setHeard(true);
    jukebox.take('lesson', mine.take, mine.score);
  }, [mine]);
  const hearFirst = mine !== null && !heard;
  const onward = useCallback(() => {
    // The way on comes to where the finger has just asked to hear the tune. A second tap is not a wish to leave.
    if (performance.now() - heardAt.current < TWICE_MS) return;
    onDone(follow?.to);
  }, [follow, onDone]);
  useRemote({ primary: hearFirst ? hear : onward, secondary: hearFirst ? onward : mine ? hear : undefined, pedal: true });
  // The last lesson of a stage closes more than itself.
  const stage = allStages().find((s) => s.lessons[s.lessons.length - 1] === lesson.id && s.lessons.every((id) => id === lesson.id || lessons[id]?.done));
  // The screen that closes a lesson is there to be seen. A second press hard on the first does not take it away.
  useQuietRemote();
  useEffect(() => {
    instrument.chime();
  }, []);
  const listen = mine && (
    <Button
      variant={hearFirst ? 'primary' : 'soft'}
      size="lg"
      onClick={hear}
      icon={now === 'lesson' ? <Icon.Stop size={20} /> : <Icon.Ear size={22} />}
      hint={hearFirst ? hints.onward : hints.bottom}
    >
      {now === 'lesson' ? 'Stop' : 'Hear yourself'}
    </Button>
  );
  const go = (
    <Button size="lg" variant={hearFirst ? 'soft' : 'primary'} onClick={onward} hint={hearFirst ? hints.bottom : hints.onward}>
      {follow ? follow.label : label}
    </Button>
  );
  return (
    <Moment
      tick
      over={stage ? `The end of stage ${inWords(stage.id)}` : 'Lesson complete'}
      title={lesson.title}
      left={
        <>
          {session
            ? // After the last part there is nothing left to stop before.
              session.next && (
                <Button variant="ghost" size="lg" onClick={session.stop}>
                  Stop for today
                </Button>
              )
            : follow && (
                <Button variant="ghost" size="lg" onClick={() => onDone()}>
                  Done
                </Button>
              )}
          {hearFirst ? go : listen}
        </>
      }
      right={hearFirst ? listen : go}
    >
      {(lesson.pieces?.length || lesson.cards?.length) && (
        <div className="mc-fade-up max-w-2xl space-y-2 text-[1.35rem] text-mc-muted">
          {lesson.pieces && lesson.pieces.length > 0 && (
            <p>
              Added to your practice: <strong className="text-mc-ink">{lesson.pieces.map((id) => getPiece(id).title).join(', ')}</strong>
            </p>
          )}
          {lesson.cards && lesson.cards.length > 0 && <p>{lesson.cards.length === 1 ? 'One new note to read' : `${lesson.cards.length} new notes to read`}</p>}
        </div>
      )}
    </Moment>
  );
}

export default function LessonPlayer({ lessonId, onClose }: { lessonId: string; onClose: (completed: boolean, then?: Activity) => void }) {
  const lesson = useMemo(() => getLesson(lessonId), [lessonId]);
  const stored = usePiano((s) => s.lessons[lessonId]);
  const setLessonStep = usePiano((s) => s.setLessonStep);
  const completeLesson = usePiano((s) => s.completeLesson);
  const addCards = usePiano((s) => s.addCards);
  // A lesson left part way opens where it was left. So does one marked as known and then opened to look through.
  const resumable = stored && (!stored.done || stored.skipped);
  const [index, setIndex] = useState(() => (resumable ? Math.min(stored.step, lesson.steps.length - 1) : 0));
  const [finished, setFinished] = useState(false);
  useWakeLock(true);
  usePracticeTimer();

  const indexRef = useRef(index);
  indexRef.current = index;

  const lastTune = useRef<LastTune | null>(null);
  const lastNext = useRef(0);
  const quiet = useRef(0);
  const next = useCallback((auto?: boolean) => {
    const now = performance.now();
    if (auto === true) {
      // The lesson has moved on by itself. A press that was already on its way is not a wish to skip what comes next.
      quiet.current = now + QUIET_AFTER_AUTO;
      quietRemote(QUIET_AFTER_AUTO);
    } else {
      if (now < quiet.current) return;
      // Two quick taps on Continue are one wish to go on, not two.
      if (now - lastNext.current < 400) return;
    }
    lastNext.current = now;
    const n = indexRef.current + 1;
    if (n >= lesson.steps.length) {
      setFinished(true);
      completeLesson(lessonId);
      if (lesson.cards) addCards(lesson.cards);
      return;
    }
    indexRef.current = n;
    setLessonStep(lessonId, n);
    setIndex(n);
  }, [addCards, completeLesson, lesson, lessonId, setLessonStep]);

  /**
   * Go straight to any step, back or ahead. Nothing in a lesson is locked.
   * Looking ahead does not move the place the lesson is kept at: only going
   * on from a step does.
   */
  const jump = useCallback(
    (to: number) => {
      const n = Math.max(0, Math.min(lesson.steps.length - 1, to));
      indexRef.current = n;
      setIndex(n);
    },
    [lesson.steps.length],
  );
  const onward = useCallback(() => next(), [next]);
  const moveOn = useCallback(() => next(true), [next]);
  const { session } = useOnward();
  const back = useCallback(() => jump(indexRef.current - 1), [jump]);
  const step = lesson.steps[index];
  // How far the lesson has got. Turning back to look at something does not lose the place.
  const reached = Math.max(index, resumable ? stored.step : 0);

  return (
    <div className="absolute inset-0 z-40 flex flex-col bg-mc-bg mc-safe-top mc-safe-bottom">
      <header className="flex h-16 shrink-0 items-center gap-2 pl-3 pr-8">
        {/* On the closing screen of a part of the day's session, closing means stopping for today. Going on has its own button. */}
        <IconButton label="Close lesson" onClick={() => (finished && session ? session.stop() : onClose(finished))}>
          <Icon.Close />
        </IconButton>
        <div className="mr-4 max-w-[18rem] shrink-0 truncate font-mc-serif text-[1.5rem]">{lesson.title}</div>
        {/* Where the learner is, what is behind, what is ahead, and a way to any of them. Nothing in a lesson is locked. */}
        {!finished && <Marks at={index} done={reached} of={lesson.steps.length} onGo={jump} />}
      </header>
      <div className="min-h-0 flex-1">
        <LastTuneContext.Provider value={lastTune}>
          {finished ? (
            <Complete lesson={lesson} onDone={(then) => onClose(true, then)} />
          ) : (
            <BackContext.Provider value={index > 0 ? back : null}>
              <StepView key={`${lessonId}-${index}`} step={step} onNext={onward} onAuto={moveOn} />
            </BackContext.Provider>
          )}
        </LastTuneContext.Provider>
      </div>
    </div>
  );
}

export function StepView({ step, onNext, onAuto }: { step: Step; onNext: () => void; /** The step has finished and moves on by itself. */ onAuto: () => void }) {
  switch (step.kind) {
    case 'say':
      return <SayStep step={step} onNext={onNext} />;
    case 'check':
      return <CheckStep step={step} onNext={onNext} />;
    case 'listen':
      return <ListenStep step={step} onNext={onNext} onAuto={onAuto} />;
    case 'play':
      return <PlayStep step={step} onNext={onNext} onAuto={onAuto} />;
    case 'echo':
      return <EchoStep step={step} onNext={onNext} onAuto={onAuto} />;
    case 'find':
      return <FindStep step={step} onNext={onNext} onAuto={onAuto} />;
    case 'quiz':
      return <QuizStep step={step} onNext={onNext} />;
  }
}
