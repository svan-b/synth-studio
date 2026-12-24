'use client';

/**
 * A room with a band in it, and no song.
 *
 * Strum a few chords, go round them again, and the band works out which they
 * are and how fast they go, and joins in. Or choose the chords by touch. From
 * then on it goes round for as long as the player likes, slower or faster, in
 * another style, with a guitar in the band or without one. Nobody listens and
 * nothing is judged.
 *
 * At any time the notes that sound right over the round can be laid out on the
 * neck, to take a solo in turns with the band's lead guitar, or alone. When it
 * has been enough they play the round out and land together.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { FEEL_LABEL, band, bandBus, feelsFor, type Feel } from '@/lib/guitar/audio/band';
import { guitar } from '@/lib/guitar/audio/engine';
import { hold } from '@/lib/guitar/audio/instrument';
import { allSongs, getSong, hasSong } from '@/lib/guitar/content/catalog';
import { JamBand, wayIn, type LeadNote } from '@/lib/guitar/jam/band';
import { HOMES, LONGEST_ROUND, barOf, barsIn, chordAt, chordsIn, earOf, familyOf, feelOf, isBlues, keyOf, namesOf, roundOf, roundOfSong, rowsOf, saidOnce, sayKey, timeOf, withBar, type Round } from '@/lib/guitar/jam/chords';
import { JamEar, type JamHeard } from '@/lib/guitar/jam/hear';
import { jamTitle, songOfRound } from '@/lib/guitar/jam/keep';
import { priorFor, type HeardRound } from '@/lib/guitar/jam/round';
import { phrase, safeNotes, turnOf, type Flavour } from '@/lib/guitar/jam/solo';
import type { ListenStatus } from '@/lib/guitar/input/listen';
import { newSongId } from '@/lib/guitar/learn/mysongs';
import { useGuitar } from '@/lib/guitar/learn/store';
import { hasShape, playedStrings, shapeFor, shapeNoteOn } from '@/lib/guitar/music/chords';
import { clamp } from '@/lib/guitar/util/emitter';
import { ChordDiagram } from './ChordDiagram';
import { useKnownChords, useListening, usePracticeTimer, useShapes, useWakeLock } from './hooks';
import { Players, useStage } from './Players';
import { dayInks, litInks } from './Sleeve';
import { SoloNeck, type Lit } from './SoloNeck';
import { ActionBar, useSpoken } from './Stage';
import { Icon, IconButton, Segmented, Sheet } from './ui';

/** How a jam begins: by listening, by choosing chords, or on the round of a song, by its id. */
export type JamStart = 'listen' | 'choose' | string;

type Phase = 'listen' | 'choose' | 'ready' | 'playing' | 'after';
type Solo = 'turns' | 'mine';

/** What is showing of where the music is. It changes once a beat. */
interface Beat {
  bar: number;
  place: number;
  beat: number;
  chord: string;
  next: { chord: string; beats: number } | null;
}

/** The longest and shortest a quarter note may last, as beats a minute. */
const SLOWEST = 46;
const FASTEST = 184;
/** A step of speed: enough to feel, and not enough to trip over. */
const STEP = 0.07;
/** Where the count in is shorter than this, it is two bars. */
const SHORT_COUNT = 2.3;
/** Sound takes this long to be heard and taken down, besides any delay the app has learned to allow for. */
const HEARD_LATE = 0.06;

const list = (chords: string[]) => (chords.length > 1 ? `${chords.slice(0, -1).join(', ')} and ${chords[chords.length - 1]}` : (chords[0] ?? ''));
const COUNT = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

/** How long it went on for, as somebody would say it. */
function howLong(times: number, seconds: number): string {
  const minutes = Math.round(seconds / 60);
  const round = times < 1 ? 'A short one' : times === 1 ? 'Once round' : times === 2 ? 'Twice round' : `${times < COUNT.length ? COUNT[times][0].toUpperCase() + COUNT[times].slice(1) : times} times round`;
  return minutes < 1 ? `${round}.` : `${round}, ${minutes === 1 ? 'about a minute' : `${COUNT[minutes] ?? minutes} minutes`} of music.`;
}

/** Let a chord be heard, as when it is touched. */
function sound(chord: string): void {
  void guitar.unlock().then(() => {
    const shape = shapeFor(chord);
    const notes = playedStrings(shape).flatMap((string) => {
      const midi = shapeNoteOn(shape, string);
      return midi === null ? [] : [{ string, midi }];
    });
    guitar.strum(notes, guitar.now() + 0.01, { dir: 'down', velocity: 0.8 });
  });
}

/** Bars after which it has been a jam. */
const REAL_JAM = 8;

export default function JamRoom({ start, onClose }: { start: JamStart; onClose: () => void }) {
  const song = useMemo(() => (hasSong(start) ? getSong(start) : null), [start]);
  const written = useMemo(() => (song ? roundOfSong(song) : null), [song]);
  const [phase, setPhase] = useState<Phase>(written ? 'ready' : start === 'choose' ? 'choose' : 'listen');
  const [round, setRound] = useState<Round>(() => written ?? roundOf(['G', 'D', 'Em', 'C'], 4, 92));
  const [feel, setFeel] = useState<Feel>(() => song?.feel ?? feelOf(round));
  /** The chords came from the player's own hands, and not from a page. */
  const [own, setOwn] = useState(false);
  const settings = useGuitar((s) => s.settings);
  const [guide, setGuide] = useState(settings.guide !== false && start !== 'listen');
  const [shapes, setShapes] = useState(start !== 'listen');
  const [solo, setSolo] = useState<Solo | null>(null);
  const [flavour, setFlavour] = useState<Flavour>('sweet');
  const [now, setNow] = useState<Beat | null>(null);
  /** The bar on which everybody is in. */
  const [inAt, setInAt] = useState(0);
  const [ending, setEnding] = useState(false);
  const [played, setPlayed] = useState({ bars: 0, seconds: 0 });
  const [choosing, setChoosing] = useState(false);
  const [mending, setMending] = useState<number | null>(null);
  const [lit, setLit] = useState<Lit | null>(null);
  const [kept, setKept] = useState<string | null>(null);
  const mySongs = useGuitar((s) => s.mySongs);
  const saveMySong = useGuitar((s) => s.saveMySong);
  const logPractice = useGuitar((s) => s.logPractice);
  useShapes();
  useWakeLock(true);
  usePracticeTimer((seconds, first) => logPractice(seconds, 0, first ? 1 : 0));
  const { status, start: openMic, ask } = useListening(phase === 'listen' || phase === 'ready' || phase === 'after');

  // Every jam has a look of its own, dealt out from its chords.
  const look = phase === 'listen' || phase === 'choose' ? 'open-road' : (song?.id ?? `jam-${chordsIn(round).join('-')}`);
  const lights = useStage(look);
  const ink = (lights ? litInks(look) : dayInks(look))[1];

  const jam = useRef<JamBand | null>(null);
  const free = useRef<(() => void) | null>(null);
  const begun = useRef(0);
  const barsPlayed = useRef(0);

  // ---------------------------------------------------------------- the solo

  const key = useMemo(() => keyOf(round.chords), [round]);
  const notes = useMemo(() => safeNotes(key, flavour), [flavour, key]);
  // What the band asks for just before each bar is read from here, so that a change is heard at the next one.
  const live = useRef({ round, notes, solo });
  live.current = { round, notes, solo };
  const turnFrom = useRef<number | null>(null);
  const said = useRef<{ line: LeadNote[]; count: number }>({ line: [], count: 0 });
  const lead = useCallback((bar: number, place: number): LeadNote[] => {
    const { round: r, notes: n, solo: s } = live.current;
    if (s !== 'turns') {
      turnFrom.current = null;
      return [];
    }
    if (turnFrom.current === null) turnFrom.current = bar;
    const at = bar - turnFrom.current;
    if (turnOf(at) !== 'lead') return [];
    const long = barOf(r);
    const half = at % 2;
    // The first ones are plain, to be answered by somebody who has never done this.
    if (half === 0) said.current = { line: phrase(said.current.count + r.chords.length * 7 + r.bpm, n, r.per === 4 ? 4 : 3, (q) => chordAt(r, place, q), { plain: said.current.count < 3 }), count: said.current.count + 1 };
    return said.current.line.filter((x) => x.beat >= half * long - 1e-6 && x.beat < (half + 1) * long - 1e-6).map((x) => ({ ...x, beat: x.beat - half * long }));
  }, []);

  // ---------------------------------------------------------------- the band

  const halt = useCallback(() => {
    jam.current?.stop();
    jam.current = null;
    free.current?.();
    free.current = null;
  }, []);

  const recordDrill = useGuitar((s) => s.recordDrill);
  const noteFirst = useGuitar((s) => s.noteFirst);
  const over = useCallback(() => {
    // A jam counts once it has gone round for a while. One stopped at the first bar was only a try.
    if (barsPlayed.current >= REAL_JAM) {
      recordDrill('jam', true);
      noteFirst('jam');
    }
    setPlayed({ bars: barsPlayed.current, seconds: (performance.now() - begun.current) / 1000 });
    setSolo(null);
    setPhase('after');
  }, [noteFirst, recordDrill]);

  /** Have them play. `from` is a bar somebody is already playing, to come in on. */
  const play = useCallback(
    (r: Round, f: Feel, from?: { time: number; place: number }) => {
      halt();
      setRound(r);
      setFeel(f);
      setChoosing(false);
      setMending(null);
      setEnding(false);
      setNow(null);
      setKept(null);
      setPhase('playing');
      barsPlayed.current = 0;
      begun.current = performance.now();
      turnFrom.current = null;
      const wall = performance.now();
      const audio = guitar.now();
      free.current = hold((finished) => {
        const b = new JamBand(r, {
          feel: f,
          guitar: guide || live.current.solo !== null,
          lead,
          onLead: (n) => setLit({ string: n.string, fret: n.fret, key: performance.now() }),
          onBar: (bar) => {
            barsPlayed.current = bar + 1;
          },
          onDone: () => {
            finished();
            jam.current = null;
            over();
          },
        });
        jam.current = b;
        const long = (barOf(r) * 60) / r.bpm;
        if (from) {
          // Letting the microphone go can stop the iPad's sound clock for a moment. The player did not stop, so the time lost is taken off.
          const lost = (performance.now() - wall) / 1000 - (guitar.now() - audio);
          const late = HEARD_LATE + useGuitar.getState().settings.latencyMs / 1000;
          const way = wayIn(r, { time: from.time - lost - late, place: from.place }, guitar.now() + 0.05);
          setInAt(way.full);
          b.start(way);
        } else {
          const count = long < SHORT_COUNT ? 2 : 1;
          const at = guitar.now() + 0.3 + count * long;
          setInAt(0);
          b.start({ at, sticks: at - count * long - 0.02 });
        }
      });
    },
    [guide, halt, lead, over],
  );

  const stop = useCallback(() => {
    halt();
    over();
  }, [halt, over]);

  useEffect(() => () => halt(), [halt]);
  // When the iPad is put away the band stops, and waits at Start.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState !== 'hidden' || !jam.current) return;
      halt();
      setSolo(null);
      setPhase('ready');
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [halt]);
  useEffect(() => {
    void guitar
      .unlock()
      .then(() => band.warm())
      .catch(() => undefined);
  }, []);

  // The picture follows the sound, a beat at a time.
  useEffect(() => {
    if (phase !== 'playing') return;
    let frame = 0;
    const look = () => {
      const w = jam.current?.where();
      if (w) {
        const beat = Math.floor(w.beat);
        setNow((p) => (p && p.bar === w.bar && p.beat === beat && p.chord === w.chord ? p : { bar: w.bar, place: w.place, beat, chord: w.chord, next: w.next ? { chord: w.next.chord, beats: Math.ceil(w.next.beats) } : null }));
      }
      frame = requestAnimationFrame(look);
    };
    frame = requestAnimationFrame(look);
    return () => cancelAnimationFrame(frame);
  }, [phase]);

  // ---------------------------------------------------- what can be asked for

  const speed = (by: number) => {
    const bpm = Math.round(clamp(round.bpm * (1 + by), SLOWEST, FASTEST));
    setRound({ ...round, bpm });
    jam.current?.ask({ bpm });
  };
  const style = (f: Feel) => {
    setFeel(f);
    jam.current?.ask({ feel: f });
  };
  const strumming = (on: boolean) => {
    setGuide(on);
    jam.current?.ask({ guitar: on || solo !== null });
  };
  const soloing = (s: Solo | null) => {
    setSolo(s);
    setLit(null);
    if (s && solo === null) setFlavour(isBlues(round) && !key.minor ? 'blue' : 'sweet');
    jam.current?.ask({ guitar: guide || s !== null });
  };
  const mend = (bar: number, chord: string, everywhere: boolean) => {
    const was = round.chords[bar * round.per];
    const next = everywhere ? { ...round, chords: round.chords.map((c) => (c === was ? chord : c)) } : withBar(round, bar, chord);
    setRound(next);
    setKept(null);
    jam.current?.ask({ round: next });
    setMending(null);
  };
  /** Back to the strings, for a round of their own. They are the guitar now, and know what they are playing. */
  const another = () => {
    setGuide(false);
    setShapes(false);
    setPhase('listen');
  };
  const keep = () => {
    const id = newSongId();
    saveMySong(
      songOfRound(
        round,
        feel,
        jamTitle(
          round,
          Object.values(mySongs).map((s) => s.title),
        ),
        id,
      ),
    );
    setKept(id);
  };

  const title = song && !own ? song.title : phase === 'listen' || phase === 'choose' ? 'Jam' : `Jam in ${sayKey(key)}`;
  const feels = feelsFor(timeOf(round));
  const room = `absolute inset-0 z-40 flex flex-col os-safe-top os-safe-bottom ${lights?.className ?? 'bg-os-bg'}`;

  const head = (message?: ReactNode) => (
    <header className="grid shrink-0 grid-cols-[auto_minmax(0,1fr)_auto] gap-x-3 px-3 pt-2">
      <IconButton label="Close" onClick={onClose} className="h-14 w-14">
        <Icon.Close size={26} />
      </IconButton>
      <div className="min-w-0 pt-2.5 portrait:col-span-2">
        <div className="os-poster truncate pb-1 text-[2.7rem]">{title}</div>
        <div className="truncate text-[1.05rem] text-os-muted">
          <span className="font-semibold tabular-nums text-os-ink">{round.bpm} beats a minute</span>
          <span className="mx-2.5 text-os-faint">|</span>
          {FEEL_LABEL[feels.includes(feel) ? feel : feels[0]]}
        </div>
      </div>
      <div className="min-h-[3.4rem] min-w-0 pt-2 landscape:col-start-2 landscape:row-start-2 portrait:col-span-2 portrait:pl-4">{message}</div>
      <div className="self-end pr-5 landscape:col-start-3 landscape:row-span-2 landscape:row-start-1 portrait:pr-3">
        <Players songId={look} playing={phase === 'playing'} day={lights === null} className="h-[9.6rem] w-auto" />
      </div>
    </header>
  );

  if (phase === 'listen')
    return (
      <div className={room} style={lights?.style}>
        <Listen
          status={status}
          ask={ask}
          openMic={openMic}
          day={lights === null}
          look={look}
          ink={ink}
          onClose={onClose}
          onChoose={() => {
            setShapes(true);
            setGuide(settings.guide !== false);
            setPhase('choose');
          }}
          onRound={(r, bar) => {
            setOwn(true);
            play(r, feelOf(r), bar);
          }}
        />
      </div>
    );

  if (phase === 'choose')
    return (
      <div className={room} style={lights?.style}>
        <Choose
          from={own || written ? round : null}
          ink={ink}
          onClose={onClose}
          onDone={(r) => {
            setOwn(true);
            setRound(r);
            setFeel(feelOf(r));
            setPhase('ready');
          }}
        />
      </div>
    );

  const alone = now !== null && now.bar < inAt;
  const counting = now !== null && now.bar < 0;
  const turn = solo === 'turns' && now !== null && turnFrom.current !== null && now.bar >= turnFrom.current ? turnOf(now.bar - turnFrom.current) : null;
  const hearing = status.state === 'listening';
  const changed = own || (written !== null && round.chords.join() !== written.chords.join());

  const message =
    phase === 'ready' ? (
      <Line text={song && !own ? (song.about ?? song.note ?? '') : `${list(chordsIn(round))}, round and round. Slower, faster or another style, whenever you like.`} />
    ) : phase === 'after' ? (
      <Line big text={kept ? 'Kept. It is under Your jams.' : 'That was you, with a band.'} />
    ) : ending ? (
      <Line big text={`Last time round. Land on ${round.chords[0]}.`} />
    ) : counting && !own ? (
      <Counting beat={now.beat} per={round.per} ink={ink} />
    ) : now === null || alone ? (
      <Line big text={own && inAt >= 0 && phase === 'playing' ? `${list(chordsIn(round))}. Here they come.` : ''} />
    ) : null;

  const onNeck = phase === 'playing' && solo !== null;
  return (
    <div className={room} style={lights?.style}>
      {onNeck ? (
        <header className="flex shrink-0 items-center gap-3 px-3 pt-2">
          <IconButton label="Close" onClick={onClose} className="h-14 w-14 self-start">
            <Icon.Close size={26} />
          </IconButton>
          <div className="flex min-w-0 flex-1 items-center gap-6 portrait:flex-col portrait:items-start portrait:gap-2" aria-live="polite">
            <span className="os-poster shrink-0 text-[4.4rem] leading-[0.95]" style={turn === 'you' || solo === 'mine' ? { color: ink } : undefined}>
              {solo === 'mine' ? 'All yours' : turn === 'lead' ? 'Listen' : turn === 'you' ? 'Your turn' : 'Coming up'}
            </span>
            {turn && now && <Turn bar={(now.bar - (turnFrom.current ?? 0)) % 2} beat={now.beat} per={round.per} ink={turn === 'you' ? ink : 'rgb(var(--os-muted))'} />}
          </div>
          <Players songId={look} playing day={lights === null} className="h-[7.4rem] w-auto shrink-0 pr-3" />
        </header>
      ) : (
        head(message)
      )}
      {phase === 'after' ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-7 px-8 text-center">
          <div className="flex flex-wrap items-baseline justify-center gap-x-10 gap-y-2">
            {barsIn(round)
              .slice(0, 12)
              .map((b, i) => (
                <span key={i} className={`os-poster ${barsIn(round).length > 4 ? 'text-[4rem]' : 'text-[7rem]'}`} style={i % 2 ? { color: ink } : undefined}>
                  {saidOnce(b).join(' ')}
                </span>
              ))}
          </div>
          <p className="os-say">{howLong(Math.floor(played.bars / (round.chords.length / round.per)), played.seconds)}</p>
        </div>
      ) : onNeck ? (
        <div className="flex min-h-0 flex-1 flex-col gap-3 px-6 pb-1 pt-3">
          <Strip round={round} now={now} ink={ink} onBar={setMending} />
          <div className="flex min-h-0 flex-1 items-center justify-center">
            <SoloNeck notes={notes} chord={now?.chord ?? round.chords[0]} ink={ink} lit={turn === 'lead' ? lit : null} dim={turn === 'lead'} className="max-h-full w-full" />
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-3">
            <Segmented
              value={solo}
              onChange={(v) => soloing(v)}
              options={[
                { value: 'turns', label: 'Take turns' },
                { value: 'mine', label: 'All mine' },
              ]}
            />
            {!key.minor && (
              <Segmented
                value={flavour}
                onChange={setFlavour}
                options={[
                  { value: 'sweet', label: 'Sweet' },
                  { value: 'blue', label: 'Bluesy' },
                ]}
              />
            )}
            <p className="min-w-[18rem] flex-1 text-[1.1rem] leading-snug text-os-muted">Every note here sounds right. The full ones are in the chord, and good to land on.</p>
          </div>
        </div>
      ) : (
        <Tiles round={round} now={phase === 'playing' ? now : null} ink={ink} shapes={shapes} onBar={setMending} />
      )}

      {phase === 'ready' ? (
        <ActionBar
          extras={[
            { label: 'Slower', onClick: () => speed(-STEP), disabled: round.bpm <= SLOWEST },
            { label: 'Faster', onClick: () => speed(STEP), disabled: round.bpm >= FASTEST },
            { label: 'Style', onClick: () => setChoosing(true) },
            own && { label: 'Chords', onClick: () => setPhase('choose') },
          ]}
          primary={{ label: 'Start', onClick: () => play(round, feel), icon: <Icon.Play size={22} />, strum: hearing && !choosing && mending === null }}
        />
      ) : phase === 'after' ? (
        <ActionBar
          again={{ label: 'Done', onClick: onClose, icon: <Icon.Close size={20} /> }}
          extras={[changed && { label: kept ? 'Kept' : 'Keep this jam', onClick: keep, disabled: kept !== null, icon: kept ? <Icon.Check size={20} /> : undefined }, { label: 'Another', onClick: another, icon: <Icon.Mic size={20} /> }]}
          primary={{ label: 'Again', onClick: () => play(round, feel), icon: <Icon.Play size={22} />, strum: hearing }}
        />
      ) : (
        <ActionBar
          extras={[
            { label: 'Slower', onClick: () => speed(-STEP), disabled: round.bpm <= SLOWEST },
            { label: 'Faster', onClick: () => speed(STEP), disabled: round.bpm >= FASTEST },
            { label: 'Style', onClick: () => setChoosing(true) },
            solo ? { label: 'Chords', onClick: () => soloing(null) } : { label: 'Take a solo', onClick: () => soloing('turns'), icon: <Icon.Guitar size={22} />, disabled: ending },
          ]}
          skip={{ label: 'Stop', onClick: stop }}
          primary={{
            label: ending ? 'Landing' : 'Bring it home',
            disabled: ending || now === null,
            onClick: () => {
              jam.current?.finish();
              setEnding(true);
              if (solo) soloing(null);
            },
          }}
        />
      )}

      <Sheet open={choosing} onClose={() => setChoosing(false)} title="Style">
        <div className="space-y-6">
          {feels.length > 1 && (
            <Choice label="How the band plays" value={feels.includes(feel) ? feel : feels[0]} onChange={style} options={feels.map((f) => ({ value: f, label: FEEL_LABEL[f] }))} />
          )}
          <Choice
            label="A guitar in the band"
            value={guide ? 'on' : 'off'}
            onChange={(v) => strumming(v === 'on')}
            options={[
              { value: 'on', label: 'Strums along' },
              { value: 'off', label: 'Only me' },
            ]}
          />
          <Choice
            label="Chord pictures"
            value={shapes ? 'on' : 'off'}
            onChange={(v) => setShapes(v === 'on')}
            options={[
              { value: 'on', label: 'Show them' },
              { value: 'off', label: 'Names only' },
            ]}
          />
        </div>
      </Sheet>
      <Mend round={round} bar={mending} heard={own && start === 'listen'} onClose={() => setMending(null)} onChord={mend} />
    </div>
  );
}

// --------------------------------------------------------------- listening

function Listen({
  status,
  ask,
  openMic,
  day,
  look,
  ink,
  onClose,
  onChoose,
  onRound,
}: {
  status: ListenStatus;
  ask: boolean;
  openMic: () => void;
  day: boolean;
  look: string;
  ink: string;
  onClose: () => void;
  onChoose: () => void;
  onRound: (r: Round, bar: { time: number; place: number }) => void;
}) {
  const known = useKnownChords();
  const [heard, setHeard] = useState<JamHeard | null>(null);
  const [strums, setStrums] = useState(0);
  const [puzzled, setPuzzled] = useState(false);
  const ear = useRef<JamEar | null>(null);
  const open = status.state === 'listening';

  const take = useCallback(
    (r: HeardRound) => {
      ear.current?.stop();
      onRound({ chords: namesOf(r.beats), per: r.per, bpm: Math.round(clamp(r.bpm, SLOWEST, FASTEST)) }, r.bar);
    },
    [onRound],
  );
  const taking = useRef(take);
  taking.current = take;

  useEffect(() => {
    if (!open) return;
    const e = new JamEar(
      priorFor(known.map(earOf).filter((c) => c >= 0)),
      (h) => {
        setHeard(h);
        if (h.round) taking.current(h.round);
      },
      () => {
        setStrums((n) => n + 1);
        // They nod along while they work it out.
        bandBus.emit({ voice: 'stick', when: guitar.now(), velocity: 0.6 });
        bandBus.emit({ voice: 'guitar', when: guitar.now(), velocity: 0.7 });
      },
    );
    ear.current = e;
    void e.start();
    return () => {
      e.stop();
      ear.current = null;
    };
  }, [known, open]);

  const chords = useMemo(() => namesOf((heard?.chords ?? []).map((c) => c.chord)), [heard]);
  const { rows, whole } = useMemo(() => rowsOf(chords), [chords]);
  const last = heard?.chords[heard.chords.length - 1]?.strums ?? 0;
  const many = rows[0]?.length ?? 0;
  const turnsRound = whole ? chords.length / many : 0;
  const bringIn = () => {
    const r = ear.current?.call();
    if (r) take(r);
    else setPuzzled(true);
  };
  const again = () => {
    ear.current?.again();
    setStrums(0);
    setPuzzled(false);
  };

  const text = !open
    ? ''
    : chords.length === 0
      ? 'Any chords you like. Go round them twice, and the band joins in.'
      : puzzled || (last > 40 && chords.length < 2)
        ? 'They need a little more to go on. Go round the chords once more.'
        : turnsRound > 3
          ? 'Not quite sure yet. Keep the chords the same each time, or bring them in now.'
          : whole
            ? 'Round again, and they join in.'
            : chords.length === 1
              ? 'Stay as long as you like, then go on to the next.'
              : 'Now the next one, or back to the first.';
  useSpoken(chords.length === 0 ? text : null);

  return (
    <>
      <div className="flex shrink-0 items-center px-3 pt-2">
        <IconButton label="Close" onClick={onClose} className="h-14 w-14">
          <Icon.Close size={26} />
        </IconButton>
      </div>
      <div className="flex min-h-0 flex-1 flex-col items-center px-8 text-center">
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3">
          {ask ? (
            <MicAsk status={status} openMic={openMic} />
          ) : chords.length === 0 ? (
            <>
              <h1 className="os-poster max-w-[14ch] text-[5.6rem] portrait:text-[4.8rem]">Strum a few chords</h1>
              <p className="os-say max-w-2xl">{text}</p>
            </>
          ) : (
            <>
              <div className="flex flex-col items-center" aria-live="polite">
                {rows.map((row, r) => (
                  <div key={r} className="flex items-baseline justify-center gap-x-9">
                    {row.map((c, i) => {
                      const latest = r === rows.length - 1 && i === row.length - 1;
                      return (
                        <span key={latest ? `now-${strums}` : i} className={`os-poster leading-[1.02] ${many > 4 ? 'text-[4.6rem] portrait:text-[3.6rem]' : 'text-[7.4rem] portrait:text-[5.4rem]'} ${latest ? 'os-count' : 'opacity-45'}`} style={latest ? { color: ink } : undefined}>
                          {c}
                        </span>
                      );
                    })}
                  </div>
                ))}
              </div>
              <p className="os-say mt-2 max-w-2xl">{text}</p>
            </>
          )}
        </div>
        <Players songId={look} playing day={day} lights="up" className="h-[clamp(9rem,28vh,17rem)] w-auto shrink-0" />
      </div>
      <ActionBar
        again={strums > 0 ? { label: 'Start over', onClick: again } : null}
        extras={[{ label: 'Choose the chords', onClick: onChoose, icon: <Icon.Hand size={20} /> }]}
        primary={{ label: 'Bring them in', onClick: bringIn, disabled: !open || (heard?.strums ?? 0) < 4 }}
      />
    </>
  );
}

function MicAsk({ status, openMic }: { status: ListenStatus; openMic: () => void }) {
  if (status.state === 'denied')
    return <p className="os-say max-w-2xl">The microphone is switched off for this app, so they cannot hear you. Turn it on in the iPad&apos;s Settings, under Privacy and Security, Microphone. Or choose the chords yourself, below.</p>;
  return (
    <>
      <h1 className="os-poster max-w-[14ch] text-[5.6rem] portrait:text-[4.8rem]">Strum a few chords</h1>
      <p className="os-say max-w-2xl">Any chords you like. Go round them twice, and the band joins in.</p>
      <button onClick={openMic} className="mt-3 flex h-[4.5rem] items-center gap-3 rounded-full bg-os-ink px-10 text-[1.45rem] font-semibold text-os-bg active:opacity-80">
        <Icon.Mic size={24} />
        {status.state === 'starting' ? 'Starting' : status.state === 'error' ? 'Try again' : 'Let them hear me'}
      </button>
    </>
  );
}

// ----------------------------------------------------- choosing the chords

function Choose({ from, ink, onClose, onDone }: { from: Round | null; ink: string; onClose: () => void; onDone: (r: Round) => void }) {
  const known = useKnownChords();
  const mine = useMemo(() => new Set(known.map(earOf)), [known]);
  const can = (c: string) => mine.has(earOf(c));
  const [bars, setBars] = useState<string[]>(() => (from ? barsIn(from).map((b) => b[0]) : []));
  const [per, setPer] = useState<Round['per']>(from?.per ?? 4);
  const [home, setHome] = useState(() => from?.chords[0] ?? HOMES.find((h) => mine.has(earOf(h))) ?? 'G');
  const family = familyOf(home);
  const homes = HOMES.includes(home) ? HOMES : [home, ...HOMES];
  const add = (c: string) => {
    sound(c);
    if (bars.length < LONGEST_ROUND) setBars([...bars, c]);
  };
  return (
    <>
      <div className="flex shrink-0 items-start gap-3 px-3 pt-2">
        <IconButton label="Close" onClick={onClose} className="h-14 w-14">
          <Icon.Close size={26} />
        </IconButton>
        <div className="min-w-0 pt-2.5">
          <div className="os-poster text-[2.7rem]">Choose your chords</div>
          <p className="mt-1 text-[1.15rem] text-os-muted">Touch them in the order you want them. Each one lasts a bar.</p>
        </div>
      </div>
      <div className="os-scroll min-h-0 flex-1 px-8 pt-4">
        <div className="flex min-h-full flex-col justify-between gap-5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="mr-2 text-[1.2rem] text-os-muted">Chords that go well with</span>
            {homes.map((h) => (
              <button key={h} onClick={() => setHome(h)} aria-pressed={h === home} className={`h-14 min-w-[4.2rem] rounded-full px-5 text-[1.3rem] font-bold ${h === home ? 'bg-os-ink text-os-bg' : 'bg-os-raised text-os-ink'}`}>
                {h}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-6 gap-3 portrait:grid-cols-3">
            {family.map((c) => (
              <button key={c} onClick={() => add(c)} aria-label={`Add ${c}`} className="flex flex-col items-center gap-1 rounded-[1.6rem] bg-os-surface px-2 pb-3 pt-4 active:bg-os-raised">
                <span className="os-poster text-[3.2rem]">{c}</span>
                <ChordDiagram chord={c} width={128} name={false} letters={false} />
                <span className={`text-[1rem] font-semibold ${can(c) ? 'text-transparent' : 'text-os-hint-ink'}`} aria-hidden={can(c)}>
                  new to you
                </span>
              </button>
            ))}
          </div>
          <div className="min-h-[8.5rem] pb-2">
            {bars.length === 0 ? (
              <p className="os-say pt-4">Four is a good number to begin with.</p>
            ) : (
              <ol className="grid grid-cols-8 gap-2.5 portrait:grid-cols-4" aria-label="Your round">
                {bars.map((c, i) => (
                  <li key={i}>
                    <button onClick={() => setBars(bars.filter((_, k) => k !== i))} aria-label={`Bar ${i + 1}, ${c}. Take it out`} className="os-pop relative flex h-[4.4rem] w-full items-center justify-center rounded-2xl border-[3px] active:opacity-60" style={{ borderColor: ink }}>
                      <span className="os-poster text-[2.1rem]">{c}</span>
                      <Icon.Close size={15} className="absolute right-1.5 top-1.5 text-os-muted" />
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      </div>
      <ActionBar
        extras={[
          { label: 'Take one off', onClick: () => setBars(bars.slice(0, -1)), disabled: bars.length === 0 },
          { label: per === 3 ? 'Three in a bar' : 'Four in a bar', onClick: () => setPer(per === 3 ? 4 : 3), icon: <Icon.Pulse size={20} /> },
        ]}
        primary={{ label: 'Play these', disabled: bars.length === 0, onClick: () => onDone(roundOf(bars, per, from?.bpm ?? (per === 3 ? 100 : 92))) }}
      />
    </>
  );
}

// ------------------------------------------------------------ the round

/** So many tiles to a row, lying down and standing up. */
function across(n: number): [number, number] {
  if (n <= 3) return [n, n];
  if (n === 4) return [4, 2];
  if (n === 5 || n === 10) return [5, 5];
  if (n % 3 === 0 && n % 4 !== 0) return [3, 3];
  return [4, 4];
}

const grid = (n: number): CSSProperties => ({ '--across': across(n)[0], '--upright': across(n)[1] }) as CSSProperties;
const GRID = 'grid [grid-auto-rows:minmax(0,1fr)] [grid-template-columns:repeat(var(--across),minmax(0,1fr))] portrait:[grid-template-columns:repeat(var(--upright),minmax(0,1fr))]';

/** The round as tiles large enough to read across a room, the one being played lit. */
function Tiles({ round, now, ink, shapes, onBar }: { round: Round; now: Beat | null; ink: string; shapes: boolean; onBar: (bar: number) => void }) {
  const bars = barsIn(round);
  const few = bars.length <= 4;
  const pictured = shapes && few;
  const at = now?.place ?? -1;
  const soon = now && now.bar >= 0 ? (now.place + 1) % bars.length : -1;
  const chord = now?.chord ?? round.chords[0];
  const after = now?.next?.chord ?? chordsIn(round)[1];
  return (
    <div className="flex min-h-0 flex-1 gap-4 px-6 pb-1 pt-3 portrait:flex-col">
      <ol className={`min-h-0 min-w-0 flex-1 gap-3 ${GRID}`} style={grid(bars.length)} aria-label="The round">
        {bars.map((bar, i) => {
          const said = saidOnce(bar);
          const on = i === at;
          const letters = said.join('').length + said.length - 1;
          const size = `min(${pictured ? 32 : 50}cqh, ${(86 / (0.52 * Math.max(1.7, letters))).toFixed(1)}cqw)`;
          return (
            <li key={i} className="min-h-0 min-w-0">
              <button
                onClick={() => onBar(i)}
                aria-label={`Bar ${i + 1}, ${said.join(' and ')}. Change it`}
                aria-current={on}
                className={`relative h-full w-full overflow-hidden rounded-[1.7rem] border-[5px] transition-[opacity,background-color] duration-150 ${on ? 'bg-os-raised' : now ? `border-transparent bg-os-surface ${i === soon ? 'opacity-85' : 'opacity-55'}` : 'border-transparent bg-os-surface'}`}
                style={on ? { borderColor: ink } : undefined}
              >
                <span className="absolute inset-0 flex flex-col items-center pb-5" style={{ containerType: 'size' }}>
                  <span className="os-poster flex min-h-0 flex-1 items-center gap-[0.25em] leading-none" style={{ fontSize: size }}>
                    {said.map((c, k) => (
                      <span key={k} className={on && said.length > 1 && now && now.chord !== c ? 'opacity-45' : ''}>
                        {c}
                      </span>
                    ))}
                  </span>
                  {pictured && hasShape(said[0]) && (
                    <span className="mb-[4cqh] flex h-[54cqh] items-center justify-center gap-2 [&>svg]:h-full [&>svg]:w-auto [&>svg]:max-w-full">
                      {said.slice(0, 2).map((c) => (
                        <ChordDiagram key={c} chord={c} width={180} name={false} letters={false} />
                      ))}
                    </span>
                  )}
                  <span className="flex shrink-0 gap-[2.4cqw]" aria-hidden>
                    {bar.map((_, k) => (
                      <span key={k} className={`h-3 w-3 rounded-full ${on && now && k <= now.beat ? '' : 'bg-os-line'}`} style={on && now && k <= now.beat ? { background: ink } : undefined} />
                    ))}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      {shapes && !few && (
        <div className="flex shrink-0 flex-col items-center justify-center gap-5 landscape:w-[15rem] portrait:h-[13.5rem] portrait:flex-row portrait:gap-12">
          <ChordDiagram chord={chord} width={200} letters={false} />
          {after && (
            <div className="flex flex-col items-center opacity-60">
              <span className="text-[1rem] font-semibold tabular-nums text-os-muted">{now?.next && now.next.beats <= round.per ? `in ${now.next.beats}` : 'then'}</span>
              <ChordDiagram chord={after} width={118} letters={false} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** The round in one line, over the neck. */
function Strip({ round, now, ink, onBar }: { round: Round; now: Beat | null; ink: string; onBar: (bar: number) => void }) {
  const bars = barsIn(round);
  return (
    <ol className="flex h-[4.4rem] shrink-0 gap-2" aria-label="The round">
      {bars.map((bar, i) => {
        const on = i === now?.place;
        return (
          <li key={i} className="min-w-0 flex-1">
            <button onClick={() => onBar(i)} aria-current={on} aria-label={`Bar ${i + 1}, ${saidOnce(bar).join(' and ')}`} className={`flex h-full w-full items-center justify-center rounded-2xl border-4 ${on ? 'bg-os-raised' : 'border-transparent bg-os-surface opacity-60'}`} style={on ? { borderColor: ink } : undefined}>
              <span className={`os-poster truncate ${bars.length > 8 ? 'text-[1.5rem]' : 'text-[2.1rem]'}`}>{saidOnce(bar).join(' ')}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** How much of a turn is gone: two bars, beat by beat. */
function Turn({ bar, beat, per, ink }: { bar: number; beat: number; per: number; ink: string }) {
  return (
    <span className="flex gap-2" aria-hidden>
      {Array.from({ length: 2 * per }, (_, i) => (
        <span key={i} className={`h-4 rounded-full ${i % per === 0 ? 'w-7' : 'w-4'} ${i <= bar * per + beat ? '' : 'bg-os-line'}`} style={i <= bar * per + beat ? { background: ink } : undefined} />
      ))}
    </span>
  );
}

/** The sticks counting, as numbers. */
function Counting({ beat, per, ink }: { beat: number; per: number; ink: string }) {
  // Six eight is counted in two.
  const counts = per === 6 ? 2 : per;
  const at = per === 6 ? Math.floor(beat / 3) : beat;
  return (
    <div className="flex items-baseline gap-7" aria-hidden>
      {Array.from({ length: counts }, (_, i) => (
        <span key={i} className={`os-poster text-[3.4rem] ${i === at ? 'os-count' : i < at ? 'opacity-50' : 'opacity-20'}`} style={i === at ? { color: ink } : undefined}>
          {i + 1}
        </span>
      ))}
    </div>
  );
}

function Line({ text, big = false }: { text: string; big?: boolean }) {
  useSpoken(text || null);
  if (!text) return null;
  return (
    <p key={text} className={`os-fade-up ${big ? 'os-title text-[2.1rem] leading-tight' : 'text-[1.25rem] leading-snug'}`} aria-live="polite">
      {text}
    </p>
  );
}

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Array<{ value: T; label: string }>; onChange: (v: T) => void }) {
  return (
    <div>
      <div className="text-[1.15rem] font-semibold">{label}</div>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map((o) => (
          <button key={o.value} onClick={() => onChange(o.value)} aria-pressed={o.value === value} className={`h-14 rounded-full px-6 text-[1.1rem] font-semibold ${o.value === value ? 'bg-os-ink text-os-bg' : 'bg-os-raised text-os-ink'}`}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Another chord for a bar: one that was heard wrong, or one to try. */
function Mend({ round, bar, heard, onClose, onChord }: { round: Round; bar: number | null; heard: boolean; onClose: () => void; onChord: (bar: number, chord: string, everywhere: boolean) => void }) {
  const known = useKnownChords();
  const was = bar === null ? '' : round.chords[bar * round.per];
  const more = bar !== null && round.chords.some((c, i) => c === was && Math.floor(i / round.per) !== bar);
  const [all, setAll] = useState(true);
  const key = keyOf(round.chords);
  // The chords of the key, then the ones this player knows. For one that was heard, its own major or minor comes first, which is the slip the ear most often makes.
  const offers = useMemo(() => {
    const m = /^([A-G](?:#|b)?)(m?)$/.exec(was);
    const twin = heard && m ? [`${m[1]}${m[2] ? '' : 'm'}`] : [];
    const home = round.chords.find((c) => earOf(c) % 12 === (key.tonic + 3) % 12) ?? round.chords[0];
    return Array.from(new Set([...twin, ...familyOf(home), ...chordsIn(round), ...known])).filter((c) => c !== was && hasShape(c));
  }, [heard, key.tonic, known, round, was]);
  return (
    <Sheet open={bar !== null} onClose={onClose} title={bar === null ? '' : `Bar ${bar + 1}, ${was}`} wide>
      <p className="text-[1.15rem] text-os-muted">{heard ? 'If it was heard wrong, touch the right one. The band changes at the next bar.' : 'Try another in its place. The band changes at the next bar.'}</p>
      <div className="mt-4 flex flex-wrap gap-2.5">
        {offers.map((c) => (
          <button key={c} onClick={() => bar !== null && onChord(bar, c, more && all)} className="h-[4.2rem] min-w-[5.4rem] rounded-2xl bg-os-raised px-5 active:opacity-70">
            <span className="os-poster text-[1.9rem]">{c}</span>
          </button>
        ))}
      </div>
      {more && (
        <div className="mt-6">
          <Choice
            label="Where"
            value={all ? 'all' : 'one'}
            onChange={(v) => setAll(v === 'all')}
            options={[
              { value: 'all', label: `Every ${was}` },
              { value: 'one', label: 'Only this bar' },
            ]}
          />
        </div>
      )}
    </Sheet>
  );
}

/** The learner's own jams, the newest first. */
export function useOwnJams() {
  const mySongs = useGuitar((s) => s.mySongs);
  return useMemo(() => {
    void mySongs;
    return allSongs()
      .filter((s) => s.shelf === 'mine' && s.loop === true && roundOfSong(s) !== null)
      .reverse();
  }, [mySongs]);
}
