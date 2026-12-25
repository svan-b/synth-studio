'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { guitar } from '@/lib/guitar/audio/engine';
import { call, readyWords, speaking, stopSpeaking, whenQuiet } from '@/lib/guitar/audio/speech';
import { instrument, playAlong, playSong } from '@/lib/guitar/audio/instrument';
import type { SongFeel, SongPart } from '@/lib/guitar/content/types';
import { Follower, type FollowEvent, type FollowResult } from '@/lib/guitar/engine/follow';
import { ringingBus, strikeBus } from '@/lib/guitar/input/bus';
import { listener } from '@/lib/guitar/input/listen';
import { clearedBy } from '@/lib/guitar/learn/delay';
import { useGuitar } from '@/lib/guitar/learn/store';
import { sayChord, shapeFor } from '@/lib/guitar/music/chords';
import { changeSteps, chordOf, heldAt, movesIn, strumsIn, type Score, type Step, type StrumWay } from '@/lib/guitar/music/score';
import { STRING_NAME, noteLetter, pulseBeats, pulsesPerMeasure, sayLetter } from '@/lib/guitar/music/theory';
import { ChartView, WordsLine, WordsView } from './ChartView';
import { ChordDiagram, LiveChord, whereWords, type Sweep } from './ChordDiagram';
import { ShapeSwitch } from './Shapes';
import { Neck, PatternView } from './Figures';
import { HandChanges } from './Hand';
import { micTrouble, remNow, useDeviceVolume, useHears, useListening, useSize, useSpeaking } from './hooks';
import { TabView, type StepMark } from './TabView';
import { setFocus, useRemoteKey } from './Stage';
import { Button, Icon, Scroll, Segmented } from './ui';

export type SurfaceMode = 'listen' | 'wait' | 'tempo';
export type Display = 'chord' | 'chart' | 'tab' | 'hidden';

export interface SurfaceProps {
  score: Score;
  mode: SurfaceMode;
  display?: Display;
  /** Percent of the written tempo, with a beat. */
  tempoPct?: number;
  hints?: 'always' | 'delay' | 'never';
  /** Milliseconds before help is shown, when the music waits. */
  hintMs?: number;
  anyStrike?: boolean;
  changesOnly?: boolean;
  /** Chords a strum may be mistaken for, beyond the one before it. */
  confusers?: string[];
  stopAfter?: { hints: number; wrong: number } | null;
  /** Changes whenever a fresh run should begin. */
  runId: string | number;
  onDone: (result: FollowResult | null) => void;
  /** Milliseconds to wait before a demonstration begins, to read what to listen for. */
  leadIn?: number;
  /** Hide the marks while the learner judges a run. */
  veil?: boolean;
  /** Paused: nothing starts. */
  held?: boolean;
  /** Words to sing along to, shown in place of the chart when asked. */
  lyrics?: Array<[number, string]>;
  words?: boolean;
  /** The strum pattern, to show above the chart. */
  pattern?: string;
  /** How much of the strum is asked for. At one strum a bar, what is played in between is the learner's own business. */
  way?: StrumWay;
  /** Record the learner during a run with the beat. */
  record?: boolean;
  onTake?: (blob: Blob, seconds: number) => void;
  /** Something extra in the header row, such as buttons. */
  extra?: ReactNode;
  /** One change on its own, back and forth: a hand shows it and goes along with the learner. */
  change?: { from: string; to: string } | null;
  /** A tune the app plays over the chords when listening. */
  melody?: Score | null;
  /**
   * Play along with the band, when listening. The band counts in, plays the
   * chords of the score in a feel, and lands an ending. `guide` has the app's
   * own guitar strum along, and `tune` has one of the band play the song's
   * tune over it. Nothing is listened to or judged.
   */
  band?: {
    feel?: SongFeel;
    parts?: SongPart[];
    guide: boolean;
    backing?: Score;
    tune?: Score | null;
    /** Plays something else in the band's place, such as the song's own recording, and tells of it in the same way. */
    drive?: (follow: { onStep: (index: number) => void; onPulse: (n: number, accent: boolean, countIn: boolean) => void; onDone: () => void; call?: (chord: string, when: number) => void }) => () => void;
  };
  /** Let a bar of the chart be touched while nothing plays. It is told the bar, from 0 at the start of the song. */
  onMeasure?: (measure: number) => void;
  /** Bars of the song the ear was not sure of. */
  unsure?: number[];
  /** Name the parts of the song on the chart. */
  parts?: SongPart[];
  /** Told the way to start a timed run while it waits to be started, and null otherwise, so the screen's own bar can offer it. */
  onGate?: (start: (() => void) | null) => void;
  /** When the music waits: tries at one step before it is let go. 0 for never. */
  giveAfter?: number;
}

interface Note {
  tone: 'ok' | 'hint' | 'bad';
  text: string;
}

function placeWords(step: Step | undefined): string {
  const n = step?.notes[0];
  if (!n) return '';
  if (n.slur === 'hammer') return `Do not pluck this one. Bring the finger down on fret ${n.place.fret}, fast.`;
  if (n.slur === 'pull') return `Do not pluck this one. Pull the finger off, so that ${n.place.fret === 0 ? 'the open string' : `fret ${n.place.fret}`} rings.`;
  if (n.slur === 'slide') return `Do not pluck this one. Keep pressing, and slide to fret ${n.place.fret}.`;
  const where = n.place.fret === 0 ? `the open ${STRING_NAME[n.place.string]} string` : `the ${STRING_NAME[n.place.string]} string, fret ${n.place.fret}`;
  return `${sayLetter(noteLetter(n.midi))} is ${where}.`;
}

export default function PlaySurface(props: SurfaceProps) {
  const { score, mode, display = 'chart', tempoPct = 100, hints = 'delay', runId, onDone, held = false } = props;
  const latencyMs = useGuitar((s) => s.settings.latencyMs);
  const metronome = useGuitar((s) => s.settings.metronome);
  const callChords = useGuitar((s) => s.settings.callChords === true);
  const { status, start: startListening, ask } = useListening(mode !== 'listen');
  const deviceVolume = useDeviceVolume();
  const listening = status.state === 'listening';
  // A run that waits for the learner goes on where it was after a line is read out or a chord is played to them, though the microphone rests for that on an iPad.
  // A run with the beat cannot: what is played while the microphone rests would count as missed.
  const heardOnce = useHears(status);
  const hears = mode === 'wait' ? heardOnce : listening;
  const talking = useSpeaking();
  const [current, setCurrent] = useState<number | null>(null);
  const [marks, setMarks] = useState<Map<number, StepMark>>(new Map());
  const [hint, setHint] = useState<number | null>(null);
  const [note, setNote] = useState<Note | null>(null);
  const [phase, setPhase] = useState<'gate' | 'countin' | 'playing' | 'done' | 'listening'>('gate');
  const [count, setCount] = useState<number | null>(null);
  const [pulse, setPulse] = useState<{ n: number; accent: boolean } | null>(null);
  const [heard, setHeard] = useState(0);
  // What the last strum was judged to be, shown on the chord itself.
  const [flash, setFlash] = useState<{ key: number; tone: StepMark } | null>(null);
  const [heardAs, setHeardAs] = useState<string | null>(null);
  // Where in the strum pattern the music is.
  const [slot, setSlot] = useState<number | null>(null);
  // A strum sounding now, the app's or the learner's, for the chord picture to show.
  const [strumPulse, setStrumPulse] = useState<Sweep | null>(null);
  const pulseKey = useRef(0);
  const showStrum = useCallback((st: Step | undefined) => {
    if (!st?.strum) return;
    pulseKey.current += 1;
    setStrumPulse({ key: pulseKey.current, dir: st.strum.dir });
  }, []);
  // When a song has a tune, the app can play the learner's part alone, so it is plain which part is theirs.
  const [tuneOn, setTuneOn] = useState(true);
  const tuneChanged = useRef(false);
  const hasTune = mode === 'listen' && Boolean(props.melody) && !props.band;
  // The example has played through, so the picture can be tried by touch.
  const [exampleOver, setExampleOver] = useState(false);
  const flashKey = useRef(0);
  const onGateRef = useRef(props.onGate);
  onGateRef.current = props.onGate;
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const onTakeRef = useRef(props.onTake);
  onTakeRef.current = props.onTake;
  const followRef = useRef<Follower | null>(null);
  const startedRef = useRef(false);
  // The run just finished, and the delay that was allowed for while it was played.
  const finished = useRef<{ result: FollowResult; latencyMs: number } | null>(null);
  /** The run that was last played to its end. */
  const ended = useRef<{ runId: SurfaceProps['runId']; mode: SurfaceProps['mode']; score: Score } | null>(null);
  const givenRef = useRef<number | null>(null);
  const phaseRef = useRef<'gate' | 'countin' | 'playing' | 'done' | 'listening'>('gate');
  const [restart, setRestart] = useState(0);
  const carryNote = useRef<Note | null>(null);

  const bpm = Math.max(30, Math.round((score.tempo * (mode === 'tempo' ? tempoPct : mode === 'listen' ? tempoPct : 100)) / 100));
  // When the music waits on a strummed score, it waits for each new chord: those are the steps shown.
  const changesOnly = props.changesOnly ?? (mode === 'wait' && score.kind === 'strum');
  const steps = useMemo(() => (changesOnly && score.kind === 'strum' ? changeSteps(score) : score.steps), [changesOnly, score]);
  const stepNow = current !== null ? steps[current] : steps[0];
  const nextUp = useMemo(() => {
    const here = stepNow ? chordOf(stepNow) : null;
    if (!stepNow || !here) return null;
    for (let i = (current ?? 0) + 1; i < steps.length; i++) {
      const c = chordOf(steps[i]);
      // Within a beat of the change, the next chord is the thing to look at.
      // So it is from the last strum of this chord on, however long that leaves: the hand is free to go.
      // It is drawn the way this music holds it, which a song may ask for in its own way.
      if (c && c !== here) return { chord: c, shape: heldAt(score, steps[i].start).now?.shape ?? shapeFor(c), soon: steps[i].start - stepNow.start <= 1 || i === (current ?? 0) + 1 };
    }
    return null;
  }, [current, score, stepNow, steps]);
  // How each chord is held in this music. Where that is also the learner's own way, it is theirs to change.
  const asHeld = useMemo(() => Object.fromEntries(score.chords.map((c) => [c.symbol, c.shape.variant ?? ''])), [score]);
  const theirs = (chord: string) => !(chord in asHeld) || asHeld[chord] === (shapeFor(chord).variant ?? '');
  // In picked music, and in a tune played inside a chord, the hand holds a chord while the strings are plucked one by one.
  const holding = useMemo(() => (display === 'tab' && score.chords.length > 0 ? heldAt(score, stepNow?.start ?? 0) : null), [display, score, stepNow]);

  // A strike heard anywhere, to show the app is listening.
  useEffect(() => strikeBus.subscribe(() => setHeard((h) => h + 1)), []);

  const reset = useCallback(() => {
    finished.current = null;
    setCurrent(null);
    setMarks(new Map());
    setHint(null);
    setNote(null);
    setCount(null);
    setPulse(null);
    setFlash(null);
    setHeardAs(null);
    setSlot(null);
    setStrumPulse(null);
  }, []);

  // A new run starts with a clean page, even while it waits to begin.
  useEffect(() => reset(), [reset, runId]);

  // A run can show that the sound is late in reaching the app. It is then marked again with that allowed for, so the marks agree with what is said of it.
  useEffect(() => {
    const ran = finished.current;
    if (!ran || ran.latencyMs === latencyMs) return;
    const cleared = clearedBy(ran.result, latencyMs - ran.latencyMs);
    setMarks((m) => {
      const again = new Map(m);
      cleared.forEach((i) => again.set(i, 'ok'));
      return again;
    });
  }, [latencyMs]);

  // ------------------------------------------------------------- listening

  useEffect(() => {
    if (mode !== 'listen' || held) return;
    reset();
    setPhase('listening');
    setExampleOver(false);
    let stop: (() => void) | null = null;
    let cancelled = false;
    const lead = tuneChanged.current ? 350 : (props.leadIn ?? 350);
    tuneChanged.current = false;
    const band = props.band;
    // The chords called out ahead, for eyes that are on the hands. The words are unpacked first, so that they fall on the beat.
    const calling = Boolean(band) && callChords && score.kind !== 'notes';
    const calls: Array<() => void> = [];
    if (calling) readyWords(Array.from(new Set(score.chords.map((c) => sayChord(c.symbol)))));
    const t = setTimeout(() => {
      void guitar
        .unlock()
        // Where the instruction is being read aloud, the example waits for the voice to finish.
        .then(() => whenQuiet())
        .then(() => {
          // Sound may take a moment to wake. If this run was left meanwhile, it does not play.
          if (cancelled) return;
          if (band) {
            const follow = {
              onStep: (i: number) => {
                setCurrent(i);
                setCount(null);
                const st = score.steps[i];
                if (st) setSlot(Math.round((st.start - (score.measureStarts[st.measure] ?? 0)) * 2));
                showStrum(st);
              },
              onPulse: (n: number, accent: boolean, countIn: boolean) => {
                setPulse({ n, accent });
                setCount(countIn ? n : null);
                // The place in the bar goes on through the counts with no strum in them.
                if (!countIn) setSlot(Math.round((n - 1) * pulseBeats(score.time) * 2));
              },
              onDone: () => {
                setExampleOver(true);
                onDoneRef.current(null);
              },
              call: calling ? (chord: string, when: number) => void calls.push(call(sayChord(chord), when)) : undefined,
            };
            stop = band.drive ? band.drive(follow) : playAlong(score, { bpm, feel: band.feel, parts: band.parts, guide: band.guide, backing: band.backing, tune: band.tune, ...follow });
            return;
          }
          stop = playSong(score, tuneOn ? (props.melody ?? null) : null, {
            bpm,
            onStep: (i) => {
              setCurrent(i);
              showStrum(score.steps[i]);
            },
            onSlot: props.pattern ? setSlot : undefined,
            onDone: () => {
              setExampleOver(true);
              setSlot(null);
              onDoneRef.current(null);
            },
          });
        });
    }, lead);
    return () => {
      cancelled = true;
      clearTimeout(t);
      stop?.();
      calls.forEach((takeBack) => takeBack());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId, mode, held, tuneOn]);

  // --------------------------------------------------------------- playing

  const begin = useCallback(() => {
    const f = followRef.current;
    if (!f || startedRef.current) return;
    startedRef.current = true;
    stopSpeaking();
    void guitar.unlock();
    f.start();
  }, []);

  useEffect(() => {
    if (mode === 'listen' || held || !hears) return;
    // A run played to its end is over until the next one. On an iPad the microphone rests while the app speaks of it, and comes back:
    // what was played stays to be seen through that, and a strum meanwhile starts nothing.
    if (ended.current?.runId === runId && ended.current.mode === mode && ended.current.score === score) return;
    reset();
    if (carryNote.current) {
      setNote(carryNote.current);
      carryNote.current = null;
    }
    startedRef.current = false;
    const f = new Follower(score, {
      mode,
      bpm,
      hintDelayMs: hints === 'always' ? 0 : hints === 'never' ? Infinity : (props.hintMs ?? 4500),
      metronome: metronome || mode === 'tempo',
      changesOnly,
      anyStrike: props.anyStrike,
      confusers: props.confusers,
      stopAfter: props.stopAfter ?? null,
      inputDelay: 0.06 + latencyMs / 1000,
      // A chord the microphone keeps mishearing is let go after three tries, so nobody is left stranded.
      giveAfter: mode === 'wait' ? (props.giveAfter ?? 3) : 0,
      spare: props.way === 'bar',
    });
    followRef.current = f;
    let gone = false;
    let recording = false;
    let recStart = 0;
    let cleanupGate: (() => void) | null = null;
    const off = f.events.subscribe((ev: FollowEvent) => {
      switch (ev.type) {
        case 'phase':
          if (ev.phase === 'countin') setPhase('countin');
          if (ev.phase === 'playing') {
            setPhase('playing');
            setCount(null);
            if (mode === 'tempo' && props.record && listener.canRecord) {
              recording = listener.startRecording();
              recStart = performance.now();
            }
          }
          break;
        case 'pulse':
          setPulse({ n: ev.number, accent: ev.accent });
          if (ev.countIn) setCount(ev.number);
          // The place in the bar goes on through the counts with no strum in them.
          else setSlot(Math.round((ev.number - 1) * pulseBeats(score.time) * 2));
          break;
        case 'step': {
          setCurrent(ev.index);
          if (mode === 'wait') setHint(null);
          const st = f.steps[ev.index];
          if (mode === 'tempo' && st) {
            setSlot(Math.round((st.start - (score.measureStarts[st.measure] ?? 0)) * 2));
            // With the beat, the picture shows each strum as it falls due.
            showStrum(st);
          }
          break;
        }
        case 'given':
          // Said as the music moves on, and left up until the next thing is played.
          givenRef.current = ev.index;
          setNote({
            tone: 'hint',
            text: 'Near enough for now. On to the next one.',
          });
          break;
        case 'mark':
          flashKey.current += 1;
          setFlash({ key: flashKey.current, tone: ev.state });
          if (ev.state !== 'bad') setHeardAs(null);
          // When the music waits, the picture answers a strum that was taken.
          if (mode === 'wait' && ev.state !== 'bad') showStrum(f.steps[ev.index]);
          setMarks((m) => new Map(m).set(ev.index, ev.state));
          if (mode === 'wait' && ev.state !== 'bad' && givenRef.current !== ev.index) setNote(null);
          break;
        case 'hint':
          setHint(ev.index);
          break;
        case 'wrong': {
          if (mode !== 'wait') break;
          const want = steps[ev.index];
          flashKey.current += 1;
          setFlash({ key: flashKey.current, tone: 'warn' });
          if (ev.heard && want?.strum) {
            setHeardAs(ev.heard);
            setNote({
              tone: 'hint',
              text: `That sounded more like ${sayChord(ev.heard)}. Check the picture for ${sayChord(want.strum.chord)}.`,
            });
          } else if (ev.midi !== undefined)
            setNote({
              tone: 'hint',
              text: `That was ${sayLetter(noteLetter(ev.midi))}. ${placeWords(want)}`,
            });
          break;
        }
        case 'unclear': {
          if (mode !== 'wait') break;
          const want = steps[ev.index];
          flashKey.current += 1;
          setFlash({ key: flashKey.current, tone: 'warn' });
          if (want?.strum) {
            setNote({
              tone: 'hint',
              text:
                ev.missing && ev.missing.length > 0
                  ? `Not every string rang. ${ev.missing.map((pc) => sayLetter(noteLetter(pc))).join(' and ')} ${ev.missing.length === 1 ? 'was' : 'were'} hard to hear. Arch your fingers and press just behind the frets.`
                  : 'That strum sounded muted. Press a little firmer, just behind the frets.',
            });
          } else
            setNote({
              tone: 'hint',
              text: 'That note did not ring clearly. Press with the fingertip, just behind the fret.',
            });
          break;
        }
        case 'soft': {
          const how = f.steps[ev.index]?.notes[0]?.slur;
          setNote({
            tone: 'hint',
            text: how === 'pull' ? 'That pull was too soft to hear. Flick the finger down a little as it leaves the string.' : how === 'slide' ? 'That slide was too soft to hear. Press firmly all the way along.' : 'That one was too soft to hear. Bring the finger down faster.',
          });
          break;
        }
        case 'false-start':
          // This run has stopped itself. A fresh one waits for the learner, with the reason shown.
          carryNote.current = {
            tone: 'hint',
            text: 'You started before the count in finished. Wait for the clicks, then come in.',
          };
          setRestart((r) => r + 1);
          break;
        case 'done':
          setPhase('done');
          if (recording) {
            const seconds = (performance.now() - recStart) / 1000;
            void listener.stopRecording().then((blob) => {
              if (blob && onTakeRef.current) onTakeRef.current(blob, seconds);
            });
          }
          finished.current = { result: ev.result, latencyMs };
          ended.current = { runId, mode, score };
          onDoneRef.current(ev.result);
          break;
      }
    });
    if (mode === 'wait') {
      setPhase('playing');
      startedRef.current = true;
      // The time to help is counted from when the learner can begin, once the instruction has been read out.
      if (speaking()) void whenQuiet().then(() => !gone && f.start());
      else f.start();
    } else {
      // The run waits until the learner strums once, so their hands never leave the guitar. A button does the same.
      setPhase('gate');
      const go = () => {
        cleanupGate?.();
        begin();
      };
      // One played as the voice was finishing, before the microphone was back, counts as well.
      const subs = [ringingBus.subscribe(go)];
      const t = setTimeout(() => subs.push(strikeBus.subscribe(go)), 400);
      cleanupGate = () => {
        clearTimeout(t);
        subs.forEach((u) => u());
      };
    }
    return () => {
      gone = true;
      off();
      cleanupGate?.();
      if (recording) void listener.stopRecording();
      f.stop();
      if (followRef.current === f) followRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId, mode, held, hears, score, restart]);

  useEffect(
    () => () => {
      instrument.stop();
    },
    [],
  );

  // A run with the beat that is cut into, by the iPad being put away or another app coming up, is not a run
  // to be judged. It is dropped, and a fresh one waits for the learner when they come back.
  phaseRef.current = phase;
  useEffect(() => {
    if (mode !== 'tempo') return;
    const onHide = () => {
      if (document.visibilityState !== 'hidden') return;
      if (phaseRef.current === 'countin' || phaseRef.current === 'playing') setRestart((r) => r + 1);
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [mode]);

  // --------------------------------------------------------------- drawing

  const pulses = pulsesPerMeasure(score.time);
  // The chart counts every strum. When the music waits it moves chord by chord, so the place is found by time.
  const chartCurrent = current !== null && steps[current] ? score.steps.findIndex((x) => Math.abs(x.start - steps[current].start) < 1e-6) : null;
  const showHint = hint !== null && hint === current;
  const notesHint = display !== 'chart' && stepNow && !stepNow.strum && (showHint || hints === 'always') ? stepNow.notes[0] : null;

  const micBlock =
    mode !== 'listen' && ask ? (
      <div className="flex flex-col items-center gap-3 rounded-3xl bg-os-surface p-6 text-center">
        <Icon.Mic size={30} />
        <div className="max-w-md text-[1.1rem] text-os-muted">{micTrouble(status) ?? 'The app listens to your guitar through the microphone.'}</div>
        {status.state !== 'denied' && (
          <Button onClick={startListening} icon={<Icon.Mic size={18} />}>
            {status.state === 'starting' ? 'Starting' : status.state === 'error' ? 'Try again' : 'Start listening'}
          </Button>
        )}
      </div>
    ) : null;

  // The screen's own bar offers Start while a timed run waits to begin. The pedal starts it too.
  const gateOpen = mode === 'tempo' && phase === 'gate' && listening && !held;
  useEffect(() => {
    onGateRef.current?.(gateOpen ? begin : null);
    return () => onGateRef.current?.(null);
  }, [begin, gateOpen, runId, restart]);
  useRemoteKey('forward', gateOpen ? begin : null, 5);

  // While a run with the beat is under way, everything but the music steps back.
  const withBand = mode === 'listen' && props.band !== undefined && !held;
  const underWay = (mode === 'tempo' && (phase === 'countin' || phase === 'playing')) || withBand;
  // Which part of the song is playing, where the song has named parts: the verse, the chorus.
  // Under a tune the parts are counted in the band's bars, which begin at the tune's first full bar, after any pickup.
  const barShift = props.band?.backing && score.pickup > 0 ? 1 : 0;
  const barNow = current !== null && score.steps[current] ? Math.max(1, score.steps[current].measure + 1 - barShift) : null;
  const partNow = withBand && props.band?.parts && barNow !== null ? (props.band.parts.find((p) => barNow >= p.from && barNow <= p.to)?.name ?? null) : null;
  useEffect(() => {
    setFocus(underWay);
    return () => setFocus(false);
  }, [underWay]);

  // The stretch of neck this music is played on, so that the picture of it stays still from note to note.
  const reach = useMemo(() => {
    const down = score.steps.flatMap((s) => s.notes.map((n) => n.place.fret)).filter((f) => f > 0);
    const high = Math.max(0, ...down);
    const from = high <= 5 ? 1 : Math.max(1, Math.min(...down) - 1);
    return { from, frets: Math.max(5, high - from + 1) };
  }, [score]);
  // Where the words above take more of the screen, the chord picture is drawn a little smaller, so that all of it can be seen.
  const [room, roomSize] = useSize<HTMLDivElement>();
  const pictureWidth = roomSize.h > 0 ? Math.max(190, Math.min(310, Math.floor((roomSize.h - 38) / 1.14))) : 310;
  // The same beside a tab: the name, the picture and the next chord, one above the other, and the next chord is the one to go where there is no room for all three.
  const [tabRow, tabRowSize] = useSize<HTMLDivElement>();
  const upright = tabRowSize.w > 0 && tabRowSize.w < 800;
  const tabRoom = tabRowSize.h > 0 ? tabRowSize.h - 3.6 * remNow() : 340;
  const nextBeside = upright || tabRoom - 104 - 0.75 * remNow() >= 150;
  const heldWidth = upright ? 214 : Math.max(130, Math.min(214, Math.floor(nextBeside && holding?.next ? tabRoom - 104 - 0.75 * remNow() : tabRoom)));
  // The chord to hold now. Where a bar begins on a bass note, it is plucked inside the chord the hand is holding, and that string is lit.
  const chordNow = useMemo(() => {
    if (display !== 'chord' && display !== 'chart') return null;
    if (stepNow?.strum) return { chord: stepNow.strum.chord, shape: stepNow.strum.shape };
    const held = score.kind === 'strum' ? heldAt(score, stepNow?.start ?? 0).now : null;
    return held ? { chord: held.symbol, shape: held.shape } : null;
  }, [display, score, stepNow]);
  const pluck = chordNow && stepNow && !stepNow.strum && (current !== null || mode === 'wait') ? stepNow.notes.map((n) => n.place.string) : undefined;
  const big = display === 'chord';
  // The picture can be touched to hear it whenever the learner is not playing in time and the app is not playing.
  const canHear = mode === 'listen' ? exampleOver : mode === 'wait' ? hears && !held : phase === 'gate' && listening && !held;
  const flashClass = flash ? (flash.tone === 'ok' ? 'os-flash-ok' : 'os-flash-warn') : '';
  const wrongNow = heardAs !== null && mode === 'wait';
  const beatNow = current !== null && steps[current] ? steps[current].start : null;
  const changeSoon = Boolean(nextUp?.soon) && ((mode === 'tempo' && phase === 'playing') || withBand) && current !== null;
  // The strum shown is the one for the bar being played, with the counts that are free to move in. Before the start it is a bar that has some.
  const bar = useMemo(() => {
    if (current !== null && score.steps[current]) return score.steps[current].measure;
    for (let m = 0; m < score.measureCount; m++) if (movesIn(score, m, props.way === 'bar').size > 0) return m;
    return 0;
  }, [current, props.way, score]);
  const move = useMemo(() => (mode === 'tempo' || props.band ? movesIn(score, bar, props.way === 'bar') : undefined), [bar, mode, props.band, props.way, score]);
  const strums = props.pattern && props.way === 'bar' ? strumsIn(score, bar) : props.pattern;
  const chart = <ChartView score={score} current={chartCurrent} marks={changesOnly ? remap(marks, steps, score) : marks} parts={props.parts} unsure={props.unsure} onMeasure={held ? props.onMeasure : undefined} />;

  return (
    <div className={`relative flex h-full min-h-0 flex-col ${props.veil ? 'os-veil' : ''}`}>
      {/* What is happening now: the beat, and what was heard. */}
      <div className="flex min-h-[3.25rem] shrink-0 items-center gap-4 px-7">
        {((mode === 'tempo' && phase !== 'gate') || withBand) && (
          <div className="flex items-center gap-3" aria-hidden>
            {Array.from({ length: pulses }, (_, i) => (
              <span key={i} className={`os-beat-dot ${pulse && pulse.n === i + 1 ? 'is-on' : ''} ${i === 0 ? 'is-accent' : ''}`} />
            ))}
          </div>
        )}
        <div className="min-w-0 flex-1">
          {partNow && <div className="text-[1.55rem] font-semibold leading-tight">{partNow}</div>}
          {/* Waiting to begin: one plain line, large, and a strum is all it takes. */}
          {gateOpen && !note && !talking && (
            <div className="os-fade-up inline-flex items-center gap-3 rounded-full bg-os-accent py-1.5 pl-1.5 pr-6 text-white">
              <span className="os-pulse flex h-9 w-9 items-center justify-center rounded-full bg-white/20">
                <Icon.Guitar size={22} />
              </span>
              <span className="text-[1.5rem] font-semibold leading-tight">{score.steps.some((st) => st.strum) ? 'Strum once to begin' : 'Play one note to begin'}</span>
            </div>
          )}
          {note && <div className={`os-fade-up text-[1.35rem] font-medium leading-snug ${note.tone === 'ok' ? 'text-os-ok-ink' : note.tone === 'bad' ? 'text-os-bad' : 'text-os-hint-ink'}`}>{note.text}</div>}
          {!note && mode === 'listen' && deviceVolume !== null && deviceVolume < 0.5 && (
            <div className="text-[1.25rem] leading-snug text-os-hint-ink">The iPad is turned down low. Turn it up with the buttons on its side to hear this clearly.</div>
          )}
          {!note && hasTune && chordNow && !(deviceVolume !== null && deviceVolume < 0.5) && (
            <div className="text-[1.25rem] leading-snug text-os-ink">
              {tuneOn ? (
                <>
                  The single notes are the app&apos;s tune. Your part is the chord, <strong>{chordNow.chord}</strong>.
                </>
              ) : (
                <>
                  Your part on its own: <strong>{chordNow.chord}</strong>, strummed each time the picture lights up.
                </>
              )}
            </div>
          )}
          {!note && mode === 'wait' && notesHint && <div className="text-[1.35rem] text-os-ink">{placeWords(stepNow)}</div>}
        </div>
        {mode !== 'listen' && listening && (
          <span className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-os-raised text-os-muted" title="Listening">
            <Icon.Mic size={22} />
            <span key={heard} className={heard > 0 ? 'os-heard absolute inset-0 rounded-full border-[3px] border-os-accent' : ''} />
          </span>
        )}
        {hasTune && (
          <Segmented
            value={tuneOn ? 'tune' : 'part'}
            options={[
              { value: 'tune', label: 'With the tune' },
              { value: 'part', label: 'My part only' },
            ]}
            onChange={(v) => {
              if ((v === 'tune') === tuneOn) return;
              tuneChanged.current = true;
              setTuneOn(v === 'tune');
            }}
            className="shrink-0"
          />
        )}
        {props.extra}
      </div>

      <div ref={room} className="min-h-0 flex-1 px-7 pb-3 pt-2">
        {micBlock ?? (
          <div className="flex h-full min-h-0 flex-col gap-4">
            {chordNow && (
              <div className={`grid min-h-0 flex-1 gap-x-7 gap-y-4 ${big ? '' : 'landscape:grid-cols-[auto_minmax(0,1fr)] landscape:grid-rows-[minmax(0,1fr)] portrait:grid-rows-[auto_minmax(0,1fr)]'}`}>
                {/* The chord to play now, the largest thing in view: its picture, and beside it its name, where the fingers go, and the chord after it. */}
                <div className={`flex justify-center ${big ? 'h-full items-center' : 'items-start'}`}>
                  <div className={`relative rounded-[2rem] px-3 py-2 ${wrongNow ? 'ring-[6px] ring-os-hint' : ''}`}>
                    {flash && <div key={flash.key} className={`pointer-events-none absolute inset-0 rounded-[2rem] ${flashClass}`} />}
                    {props.change ? (
                      <div className="w-[calc(100vw-5rem)] max-w-3xl">
                        <HandChanges chords={[props.change.from, props.change.to]} at={chordNow.chord === props.change.from ? 0 : 1} variants={asHeld} tip={false} large taken={26} className="mx-auto" />
                        {/* A change that is hard for now can be made easier here. */}
                        <div className="mt-3 flex flex-wrap justify-center gap-3">
                          {theirs(props.change.from) && <ShapeSwitch chord={props.change.from} named />}
                          {theirs(props.change.to) && <ShapeSwitch chord={props.change.to} named />}
                        </div>
                      </div>
                    ) : (
                    <LiveChord
                      shape={chordNow.shape}
                      pluck={pluck}
                      capo={score.capo}
                      width={big ? 320 : pictureWidth}
                      pulse={strumPulse}
                      canHear={canHear}
                      well={mode === 'listen'}
                      onNote={(text) => setNote({ tone: 'hint', text })}
                      under={theirs(chordNow.chord) ? <ShapeSwitch chord={chordNow.chord} /> : undefined}
                      heading={
                        <div>
                          <div className={`os-title leading-none ${big ? 'text-[6rem]' : 'text-[5rem]'}`}>{chordNow.chord}</div>
                          {wrongNow && <div className="os-fade-up mt-1 text-[1.5rem] font-semibold text-os-hint-ink">Heard {heardAs}</div>}
                        </div>
                      }
                      aside={
                        nextUp ? (
                          <div className={`flex items-center gap-3 rounded-[1.25rem] py-1 pl-3 pr-1 transition-colors duration-150 ${changeSoon ? 'bg-os-accent/20 ring-4 ring-os-accent' : 'bg-os-surface'}`}>
                            <div>
                              <div className={`text-[1rem] font-semibold uppercase tracking-widest ${changeSoon ? 'text-os-ink' : 'text-os-muted'}`}>{changeSoon ? 'Move to' : 'Next'}</div>
                              <div className="os-title text-[2.6rem] font-semibold leading-tight">{nextUp.chord}</div>
                              {whereWords(nextUp.shape) && <div className="-mt-0.5 whitespace-nowrap text-[1.1rem] font-medium">{whereWords(nextUp.shape)}</div>}
                            </div>
                            <ChordDiagram shape={nextUp.shape} width={132} name={false} letters={false} />
                          </div>
                        ) : undefined
                      }
                    />
                    )}
                  </div>
                </div>
                {!big && (
                  <div className="flex min-h-0 flex-col gap-4">
                    {strums && mode !== 'wait' && (
                      <div className="flex shrink-0 justify-center landscape:justify-start">
                        <PatternView pattern={strums} time={score.time} now={(mode === 'tempo' && phase === 'playing') || mode === 'listen' ? slot : null} move={move} large />
                      </div>
                    )}
                    <Scroll className="min-h-0 flex-1">
                      {props.words && props.lyrics ? (
                        <WordsView lyrics={props.lyrics} measure={current !== null && stepNow ? stepNow.measure + score.measureOffset : null} score={score} beat={beatNow} />
                      ) : (
                        chart
                      )}
                    </Scroll>
                  </div>
                )}
              </div>
            )}
            {display === 'chart' && !chordNow && (
              <Scroll className="min-h-0 flex-1">{chart}</Scroll>
            )}
            {display === 'chord' && stepNow && !stepNow.strum && (
              <div className="flex justify-center">
                <Neck
                  marks={stepNow.notes.map((n) => ({
                    string: n.place.string,
                    fret: n.place.fret,
                    label: noteLetter(n.midi),
                  }))}
                  frets={5}
                />
              </div>
            )}
            {display === 'tab' && (
              <>
                <div ref={tabRow} className="flex min-h-0 flex-1 gap-5 portrait:flex-col">
                  {/* The chord to hold, with the string to pluck lit on it, and the one after it. */}
                  {holding?.now && (
                    <div className="flex shrink-0 items-start gap-6 landscape:w-[15.5rem] landscape:flex-col landscape:items-center landscape:gap-3">
                      <div className="flex flex-col items-center">
                        <div className="os-title text-[3.6rem] leading-none">{holding.now.symbol}</div>
                        <ChordDiagram shape={holding.now.shape} width={heldWidth} name={false} fretNumbers strings={current !== null || mode === 'wait' ? Object.fromEntries((stepNow?.strum ? stepNow.strum.strings : (stepNow?.notes ?? []).map((n) => n.place.string)).map((s) => [s, 'now' as const])) : undefined} />
                      </div>
                      {holding.next && nextBeside && (
                        <div className={`flex items-center gap-3 rounded-[1.25rem] py-1 pl-3 pr-1 transition-colors duration-150 ${holding.next.start - (stepNow?.start ?? 0) <= 1 && current !== null ? 'bg-os-accent/20 ring-4 ring-os-accent' : 'bg-os-surface'}`}>
                          <div>
                            <div className="text-[1rem] font-semibold uppercase tracking-widest text-os-muted">Next</div>
                            <div className="os-title text-[2.2rem] font-semibold leading-tight">{holding.next.symbol}</div>
                            {whereWords(holding.next.shape) && <div className="-mt-0.5 whitespace-nowrap text-[1.05rem] font-medium">{whereWords(holding.next.shape)}</div>}
                          </div>
                          <ChordDiagram shape={holding.next.shape} width={104} name={false} letters={false} />
                        </div>
                      )}
                    </div>
                  )}
                  <div className="min-h-0 min-w-0 flex-1 rounded-3xl bg-os-surface py-2">
                    <TabView score={score} current={current} marks={marks} hint={showHint ? current : null} />
                  </div>
                </div>
                {props.words && props.lyrics && <WordsLine lyrics={props.lyrics} measure={current !== null && stepNow ? stepNow.measure + score.measureOffset : null} />}
                {notesHint && !holding?.now && (
                  <div className="flex shrink-0 justify-center">
                    <div className="w-full max-w-[420px]">
                      <Neck
                        marks={[
                          {
                            string: notesHint.place.string,
                            fret: notesHint.place.fret,
                            label: notesHint.finger ? String(notesHint.finger) : noteLetter(notesHint.midi),
                          },
                        ]}
                        from={reach.from}
                        frets={reach.frets}
                        highlight={{
                          string: notesHint.place.string,
                          fret: notesHint.place.fret,
                        }}
                      />
                    </div>
                  </div>
                )}
              </>
            )}
            {display === 'hidden' && <div className="flex-1" />}
          </div>
        )}
      </div>

      {/* The count in, in the middle of everything, where the eyes already are. */}
      {(phase === 'countin' || withBand) && count !== null && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden>
          <span key={count} className="os-count-big flex h-[15rem] w-[15rem] items-center justify-center rounded-full bg-os-ink/90 os-title text-[10rem] font-semibold leading-none text-os-bg shadow-2xl">
            {count}
          </span>
        </div>
      )}
    </div>
  );
}

/** Marks given against the chord changes, moved onto the full score's steps so the chart can colour its measures. */
function remap(marks: Map<number, StepMark>, steps: Step[], score: Score): Map<number, StepMark> {
  const out = new Map<number, StepMark>();
  marks.forEach((m, i) => {
    const s = steps[i];
    if (!s) return;
    const j = score.steps.findIndex((x) => Math.abs(x.start - s.start) < 1e-6);
    if (j >= 0) out.set(j, m);
  });
  return out;
}

export function chordWords(chord: string): string {
  return `${sayChord(chord)}${shapeFor(chord).tip ? `. ${shapeFor(chord).tip}` : ''}`;
}
