'use client';

/**
 * Taking a solo with the band, for the jam and for the lessons.
 *
 * The lead guitar plays two bars, and the next two are the learner's. The
 * notes that sound right are laid out on the neck, and the ones in the chord
 * of the moment are full, so there is always somewhere to land. In a lesson
 * the notes are found first, one by one, each lighting up as it is heard.
 * From the moment the band comes in nobody listens and nothing is marked.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { band } from '@/lib/guitar/audio/band';
import { guitar } from '@/lib/guitar/audio/engine';
import { hold, instrument } from '@/lib/guitar/audio/instrument';
import type { Step } from '@/lib/guitar/content/types';
import { noteBus } from '@/lib/guitar/input/bus';
import { JamBand, type LeadNote } from '@/lib/guitar/jam/band';
import { barOf, barsIn, chordAt, chordsIn, feelOf, keyOf, roundOf, saidOnce, type Round } from '@/lib/guitar/jam/chords';
import { boxAt, boxNotes, phrase, safeNotes, turnOf, type SafeNote } from '@/lib/guitar/jam/solo';
import { useHears, useListening } from './hooks';
import { Players, useStage } from './Players';
import { dayInks, lettersOn, litInks } from './Sleeve';
import { SoloNeck, type Lit } from './SoloNeck';
import { ActionBar, StageMessage } from './Stage';
import { Icon } from './ui';

/** What is showing of where the music is. It changes once a beat. */
export interface Beat {
  bar: number;
  place: number;
  beat: number;
  chord: string;
  next: { chord: string; beats: number } | null;
}

/** Follow a band with the picture, a beat at a time, while it plays. */
export function useBeat(jam: { current: JamBand | null }, on: boolean, set: (fn: (p: Beat | null) => Beat | null) => void): void {
  useEffect(() => {
    if (!on) return;
    let frame = 0;
    const look = () => {
      const w = jam.current?.where();
      if (w) {
        const beat = Math.floor(w.beat);
        set((p) => (p && p.bar === w.bar && p.beat === beat && p.chord === w.chord ? p : { bar: w.bar, place: w.place, beat, chord: w.chord, next: w.next ? { chord: w.next.chord, beats: Math.ceil(w.next.beats) } : null }));
      }
      frame = requestAnimationFrame(look);
    };
    frame = requestAnimationFrame(look);
    return () => cancelAnimationFrame(frame);
  }, [jam, on, set]);
}

/**
 * The lead guitar's side of a trade: what it plays in each bar, made up as
 * the bar is asked for, and whose turn a bar is. What the band asks for is
 * read from `live` at that moment, so a change is heard at the next bar.
 */
export function useTrade(live: { round: Round; notes: SafeNote[]; on: boolean }) {
  const now = useRef(live);
  now.current = live;
  const from = useRef<number | null>(null);
  const said = useRef<{ line: LeadNote[]; count: number }>({ line: [], count: 0 });
  const lead = useCallback((bar: number, place: number): LeadNote[] => {
    const { round: r, notes, on } = now.current;
    if (!on) {
      from.current = null;
      return [];
    }
    if (from.current === null) from.current = bar;
    const at = bar - from.current;
    if (turnOf(at) !== 'lead') return [];
    const long = barOf(r);
    const half = at % 2;
    // The first ones are plain, to be answered by somebody who has never done this.
    if (half === 0) said.current = { line: phrase(said.current.count + r.chords.length * 7 + r.bpm, notes, r.per === 4 ? 4 : 3, (q) => chordAt(r, place, q), { plain: said.current.count < 3 }), count: said.current.count + 1 };
    return said.current.line.filter((x) => x.beat >= half * long - 1e-6 && x.beat < (half + 1) * long - 1e-6).map((x) => ({ ...x, beat: x.beat - half * long }));
  }, []);
  /** Whose turn a bar is, and whether it is the first or the second of the turn. */
  const turn = useCallback((bar: number): { whose: 'lead' | 'you'; half: number } | null => (from.current === null || bar < from.current ? null : { whose: turnOf(bar - from.current), half: (bar - from.current) % 2 }), []);
  const begin = useCallback(() => {
    from.current = null;
  }, []);
  return { lead, turn, begin };
}

/** The round in one line, over the neck. */
export function Strip({ round, now, ink, onBar }: { round: Round; now: Beat | null; ink: string; /** Left out, the chords are only there to be read. */ onBar?: (bar: number) => void }) {
  const bars = barsIn(round);
  return (
    <ol className="flex h-[4.4rem] shrink-0 gap-2" aria-label="The round">
      {bars.map((bar, i) => {
        const on = i === now?.place;
        return (
          <li key={i} className="min-w-0 flex-1">
            <button
              onClick={() => onBar?.(i)}
              disabled={!onBar}
              aria-current={on}
              aria-label={`Bar ${i + 1}, ${saidOnce(bar).join(' and ')}`}
              className={`flex h-full w-full items-center justify-center rounded-2xl border-4 ${on ? 'bg-os-raised' : 'border-transparent bg-os-surface opacity-60'}`}
              style={on ? { borderColor: ink } : undefined}
            >
              <span className={`os-poster truncate ${bars.length > 8 ? 'text-[1.5rem]' : 'text-[2.1rem]'}`}>{saidOnce(bar).join(' ')}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** How much of a turn is gone: two bars, beat by beat. */
export function Turn({ bar, beat, per, ink }: { bar: number; beat: number; per: number; ink: string }) {
  return (
    <span className="flex gap-2" aria-hidden>
      {Array.from({ length: 2 * per }, (_, i) => (
        <span key={i} className={`h-4 rounded-full ${i % per === 0 ? 'w-7' : 'w-4'} ${i <= bar * per + beat ? '' : 'bg-os-line'}`} style={i <= bar * per + beat ? { background: ink } : undefined} />
      ))}
    </span>
  );
}

/** Whose turn it is, in words large enough to catch from the corner of an eye. The learner's own turn stands on its colour. */
export function Cue({ ink, mine, children }: { ink: string; mine: boolean; children: string }) {
  return (
    <span className="os-poster -ml-4 shrink-0 rounded-[1.25rem] px-4 pb-2 pt-1.5 text-[4.4rem]" style={mine ? { background: ink, color: lettersOn(ink) } : undefined}>
      {children}
    </span>
  );
}

const LAND = 'Every note here sounds right. The full ones are in the chord, and good to land on.';

/** Which of the notes on the picture were heard from the learner's own guitar, and the last of them. */
function useFound(on: boolean, notes: SafeNote[]) {
  const [found, setFound] = useState<SafeNote[]>([]);
  const [lit, setLit] = useState<Lit | null>(null);
  useEffect(() => setFound([]), [notes]);
  useEffect(() => {
    if (!on) return;
    return noteBus.subscribe((ev) => {
      const n = notes.find((x) => x.midi === ev.midi);
      if (!n) return;
      setLit({ string: n.string, fret: n.fret, key: performance.now() });
      setFound((had) => (had.includes(n) ? had : [...had, n]));
    });
  }, [notes, on]);
  return { found, lit };
}

/** Turns the learner has, where a lesson does not say how many times round it goes. */
const TURNS = 4;

/** What a round's colours are taken from: the same chords have the same colours here and in the jam. */
export function soloLook(chords: string[]): string {
  return `jam-${chordsIn(roundOf(chords, 4, 100)).join('-')}`;
}

export function SoloStep({ step, back, onNext, onPass }: { step: Extract<Step, { kind: 'solo' }>; back: (() => void) | null; onNext: () => void; onPass: () => void }) {
  const round = useMemo(() => roundOf(step.round, 4, step.bpm), [step.bpm, step.round]);
  const feel = step.feel ?? feelOf(round);
  const bars = step.round.length;
  const times = step.times ?? Math.max(1, Math.ceil((TURNS * 4) / bars));
  const look = soloLook(step.round);
  const day = useStage() === null;
  const ink = (day ? dayInks(look) : litInks(look))[1];
  const key = useMemo(() => keyOf(round.chords), [round]);
  const flavour = step.flavour ?? 'sweet';
  const high = step.up ? boxAt(key, flavour) : null;
  const notes = useMemo(() => (high === null ? safeNotes(key, flavour) : boxNotes(key, flavour)), [flavour, high, key]);

  const [stage, setStage] = useState<'ready' | 'playing' | 'after'>('ready');
  const [now, setNow] = useState<Beat | null>(null);
  const [lit, setLit] = useState<Lit | null>(null);
  const [landed, setLanded] = useState(false);
  const { status, ask } = useListening(stage !== 'playing');
  const heard = useHears(status);
  const hears = stage === 'ready' && heard;
  const { found, lit: mine } = useFound(hears, notes);
  const all = found.length === notes.length;
  useEffect(() => {
    if (all) instrument.chime();
  }, [all]);
  /** The band has been brought in once. After Stop it waits to be asked. */
  const [begun, setBegun] = useState(false);

  const jam = useRef<JamBand | null>(null);
  const free = useRef<(() => void) | null>(null);
  const { lead, turn: turnAt, begin } = useTrade({ round, notes, on: true });
  const halt = useCallback(() => {
    jam.current?.stop();
    jam.current = null;
    free.current?.();
    free.current = null;
  }, []);
  useEffect(() => () => halt(), [halt]);
  useEffect(() => {
    void guitar
      .unlock()
      .then(() => band.warm())
      .catch(() => undefined);
  }, []);
  // Put away in the middle, the band waits at Start again.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState !== 'hidden' || !jam.current) return;
      halt();
      setStage('ready');
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [halt]);
  useBeat(jam, stage === 'playing', setNow);

  const start = useCallback(() => {
    halt();
    begin();
    setBegun(true);
    setNow(null);
    setLit(null);
    setLanded(false);
    setStage('playing');
    // In a long round they land at the end of a line of four, so that is when they are asked.
    const line = bars > 8 ? 4 : bars;
    free.current = hold((finished) => {
      const b = new JamBand(round, {
        feel,
        guitar: true,
        lead,
        onLead: (n) => setLit({ string: n.string, fret: n.fret, key: performance.now() }),
        onBar: (bar) => {
          if (bar >= times * bars - line) b.finish();
        },
        onLand: () => setLanded(true),
        onDone: () => {
          finished();
          jam.current = null;
          setStage('after');
          onPass();
        },
      });
      jam.current = b;
      const long = (barOf(round) * 60) / round.bpm;
      const count = long < 2.3 ? 2 : 1;
      const at = guitar.now() + 0.3 + count * long;
      b.start({ at, sticks: at - count * long - 0.02 });
    });
  }, [bars, begin, feel, halt, lead, onPass, round, times]);
  const stop = useCallback(() => {
    halt();
    setStage('ready');
  }, [halt]);

  const turn = now && now.bar >= 0 ? turnAt(now.bar) : null;
  const yours = turn?.whose === 'you' && !landed;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-end pr-7">
        {stage === 'playing' ? (
          <div className="flex min-h-[7.4rem] min-w-0 flex-1 items-center gap-7 px-7 portrait:flex-col portrait:items-start portrait:justify-center portrait:gap-2" aria-live="polite">
            <Cue ink={ink} mine={Boolean(yours)}>
              {landed ? 'And land' : !turn ? 'Listen first' : yours ? 'Your turn' : 'Listen'}
            </Cue>
            {turn && now && !landed && <Turn bar={turn.half} beat={now.beat} per={round.per} ink={yours ? ink : 'rgb(var(--os-muted))'} />}
          </div>
        ) : (
          <div className="min-w-0 flex-1 self-start">
            <StageMessage
              text={stage === 'after' ? (step.after ?? 'That was a solo, and you made up every note of it.') : all ? 'That is all of them. Now bring in the band.' : step.text}
              sub={stage === 'after' ? 'Again, if you like. It will come out different every time.' : all || ask ? null : 'Pluck them on your guitar first, and each one fills in as it is heard.'}
              tone={stage === 'after' || all ? 'ok' : undefined}
            />
          </div>
        )}
        <Players songId={look} playing={stage === 'playing'} day={day} className="h-[8.4rem] w-auto shrink-0 portrait:h-[7rem]" />
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 px-7 pb-1 pt-2">
        <Strip round={round} now={stage === 'playing' ? now : null} ink={ink} />
        <div className="flex min-h-0 flex-1 items-center justify-center">
          <SoloNeck
            notes={notes}
            chord={now && stage === 'playing' && !landed ? now.chord : round.chords[0]}
            full={hears ? found : undefined}
            ink={ink}
            lit={stage === 'playing' ? (yours ? null : lit) : hears ? mine : null}
            dim={stage === 'playing' && !yours && !landed}
            from={high ?? 1}
            className="max-h-full w-full"
          />
        </div>
        <p className="shrink-0 text-center text-[1.15rem] leading-snug text-os-muted">{stage === 'playing' ? 'Two or three notes are plenty. Leave some room between them.' : hears && !all ? `${found.length} of ${notes.length} found` : LAND}</p>
      </div>
      {stage === 'playing' ? (
        <ActionBar skip={{ label: 'Stop', onClick: stop }} />
      ) : (
        <ActionBar
          back={back}
          again={stage === 'after' ? { label: 'Again', onClick: start } : null}
          skip={stage === 'ready' ? { label: 'Skip', onClick: onNext } : null}
          primary={stage === 'ready' ? { label: 'Bring in the band', onClick: start, icon: <Icon.Play size={22} />, auto: all && !begun ? 8 : undefined } : { label: 'Continue', onClick: onNext, auto: 9 }}
        />
      )}
    </div>
  );
}
