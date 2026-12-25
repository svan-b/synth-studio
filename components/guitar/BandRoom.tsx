'use client';

/**
 * Playing a song along with the band.
 *
 * This is the part people come back for: the song they know, a rhythm
 * section behind them, at a speed they choose. Nobody listens and nothing is
 * judged. The microphone is closed, so the band can play at full strength,
 * and the band never stops: a learner who loses their place keeps strumming
 * and joins in again at the next bar, which is the most useful habit a
 * player can have.
 *
 * One of the band plays the song's tune, so from the first time through it is
 * the song that is heard, and not only its chords. The learner can take the
 * tune for themselves, to sing it.
 *
 * What is strummed is set by the learner's hands. Where the chord changes take
 * them a while, it is one strum a bar, with the rest of the bar to move in.
 * How it went is their own word, asked once at the end. Feeling good brings a
 * strum on every beat, then the song's own strum, then more speed. Feeling
 * good at three quarters speed, strumming every beat, puts the song on their
 * set list.
 *
 * A song the learner brought can be played with the record itself in the
 * band's place, slowed to the same speeds. Everything else stays the same.
 *
 * A day at the guitar ends with a set: a few of the songs they can play, one
 * after another, each played once. A song left for some days gains most from
 * being called up again, and a set is how a player uses songs.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { applaud, warmApplause } from '@/lib/guitar/audio/applause';
import { instrument } from '@/lib/guitar/audio/instrument';
import { band } from '@/lib/guitar/audio/band';
import { guitar } from '@/lib/guitar/audio/engine';
import { playRecord } from '@/lib/guitar/audio/record';
import { getSong, plainStrum, simpleStrum, songBacking, songCapo, songChords, songFit, songMelody, songScore, strumShown } from '@/lib/guitar/content/catalog';
import { titleSaid } from '@/lib/guitar/content/spoken';
import type { SongPart } from '@/lib/guitar/content/types';
import { roomFor } from '@/lib/guitar/learn/hands';
import { capoWords } from '@/lib/guitar/learn/singing';
import { BAND_SOLID, BAND_STEPS, bandPlace, bandWords, grownIn, inSet, listOf, type BandPlace } from '@/lib/guitar/learn/songbook';
import { useGuitar } from '@/lib/guitar/learn/store';
import { sayChord } from '@/lib/guitar/music/chords';
import { parseScore, sliceScore, type StrumWay } from '@/lib/guitar/music/score';
import { useListening, usePracticeTimer, useShapes, useWakeLock } from './hooks';
import PlaySurface from './PlaySurface';
import { byLine } from './Songbook';
import { Players, stageFor, useStage } from './Players';
import { Yours } from './Poster';
import { Sleeve } from './Sleeve';
import { ActionBar, Said, StageMessage, VoiceButton, useFocus, useSpoken } from './Stage';
import { BarSheet, ChartTools, useTape } from './Tape';
import { Button, Icon, IconButton, Sheet } from './ui';

type Felt = 'rough' | 'nearly' | 'good';

const FELT: Array<{ value: Felt; label: string; sub: string }> = [
  { value: 'rough', label: 'Lost my place', sub: 'more than once' },
  { value: 'nearly', label: 'Hung on', sub: 'with a few slips' },
  { value: 'good', label: 'Felt good', sub: 'start to finish' },
];

/** The strum in a few words, for the line under the speed. */
function strumName(way: StrumWay, plain: boolean): string {
  return way === 'bar' ? 'one strum a bar' : way === 'beat' || plain ? 'one strum a beat' : "the song's strum";
}

/** How much strumming there is in each way, least first. */
const MUCH: StrumWay[] = ['bar', 'beat', 'song'];

/** What to say when the band offers a different strum for the next time through. */
function strumSaid(next: BandPlace, now: BandPlace, plain: boolean): string {
  if (MUCH.indexOf(next.way) < MUCH.indexOf(now.way))
    return next.way === 'bar' ? 'Next, one strum a bar, with the rest of the bar to change chord in. Keeping going is the thing, and you did.' : 'Next, one plain strum on each beat, so there is less to think about. Keeping going is the thing, and you did.';
  const slower = next.pct < now.pct ? ', a little slower' : '';
  return next.way === 'song' && !plain ? `Twice through, and it felt good. Next, the song's own strum${slower}.` : `Good. You are ready for more of it. Next, one strum on every beat${slower}.`;
}

/** Where a song comes in a set, and the one after it. */
interface SetPlace {
  at: number;
  of: number;
  before: string | null;
  next: string | null;
}

/** On a concert night nobody is asked how it felt. The room claps, unless there is a real one, and after the last song there is a bow. */
interface Night {
  clap: boolean;
  onBow: () => void;
}

const COUNT = ['No songs', 'One song', 'Two songs', 'Three songs', 'Four songs', 'Five songs'];

const TIME_UP = 'That is the time set aside for this song today. It will be there tomorrow, and a night of sleep helps it along.';

/** One song with the band, or a set of them, one after another. */
export default function BandRoom({ songId, set, minutes, concert, onClose }: { songId: string; set?: string[]; minutes?: number; concert?: Night; onClose: () => void }) {
  const [at, setAt] = useState(0);
  const onNext = useCallback(() => setAt((i) => i + 1), []);
  if (!set || (set.length < 2 && !concert)) return <BandSong songId={songId} minutes={minutes} onClose={onClose} />;
  const here = Math.min(at, set.length - 1);
  return <BandSong key={here} songId={set[here]} inSetAt={{ at: here, of: set.length, before: set[here - 1] ?? null, next: set[here + 1] ?? null }} concert={concert} onNext={onNext} onClose={onClose} />;
}

const capoOf = (id: string | null | undefined) => (id ? (songCapo(getSong(id)) ?? 0) : 0);

function BandSong({ songId, inSetAt, minutes, concert, onNext, onClose }: { songId: string; /** Left out for a song on its own. */ inSetAt?: SetPlace; minutes?: number; concert?: Night; onNext?: () => void; onClose: () => void }) {
  // A song of the learner's own can be changed while it is open here, and is read again when it is.
  useGuitar((s) => s.mySongs[songId]);
  const song = getSong(songId);
  const record = useGuitar((s) => s.plays[songId]);
  const wasMine = useGuitar((s) => inSet(songId, s.songs, s.plays));
  const guide = useGuitar((s) => s.settings.guide !== false);
  const sung = useGuitar((s) => s.settings.tune !== false);
  const over = useGuitar((s) => s.settings.overRecord === true);
  const calls = useGuitar((s) => s.settings.callChords === true);
  const hands = useGuitar((s) => s.hands);
  const setSettings = useGuitar((s) => s.setSettings);
  const dimmed = useStage(songId);
  // On a concert night the lights go down whatever the page is set to.
  const lights = concert ? stageFor(songId) : dimmed;
  useGuitar((s) => s.capos[songId]);
  const capo = capoOf(songId);
  const toCapo = capoWords(capo, capoOf(inSetAt?.before));
  const recordPlay = useGuitar((s) => s.recordPlay);
  const logPractice = useGuitar((s) => s.logPractice);
  const pattern = useGuitar((s) => s.lessons['the-pattern']?.done === true);
  const away = useFocus();
  useWakeLock(true);
  usePracticeTimer((seconds, first) => logPractice(seconds, 0, first ? 1 : 0));

  const strummed = song.kind === 'strum';
  const plain = plainStrum(song);
  // A song met before is taken up where it was left. A new one starts at what these hands can keep up with.
  const [{ way, pct }, setPlace] = useState<BandPlace>(() => bandPlace(song, { play: record, state: useGuitar.getState().songs[songId], mine: wasMine, pattern }, songFit(songId, hands)));
  const setPct = (to: number) => setPlace((at) => ({ ...at, pct: to }));
  const [stage, setStage] = useState<'ready' | 'playing' | 'after' | 'timeup'>('ready');
  const [run, setRun] = useState(0);
  // A tune with chords written under it: the band plays the chords and the tune is the learner's.
  const tune = song.kind === 'melody' && Boolean(song.backing);
  // A picked song is there to be picked. Its chords can be strummed in place of that.
  const picked = song.kind === 'pick';
  const [strumIt, setStrumIt] = useState(false);
  const inTab = tune || (picked && !strumIt);
  const [part, setPart] = useState<SongPart | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [said, setSaid] = useState<{ felt: Felt; text: string; next: BandPlace; joined: boolean } | null>(null);
  const startedAt = useRef(performance.now());
  const warned = useRef(false);
  // The song's own recording, where it was written out from one, and whether it is that which plays.
  const tape = useTape(song);
  const [withBand, setWithBand] = useState(false);
  const onTape = song.record !== undefined && !withBand;
  const [bar, setBar] = useState<number | null>(null);
  const [mending, setMending] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  // While it waits to begin, the app listens, so a strum can start the band. It lets the microphone go before the band comes in.
  const { status: hearing } = useListening(stage === 'ready' || stage === 'after');

  const shapes = useShapes();
  const score = useMemo(() => {
    void shapes;
    const all = strummed || inTab ? songScore(songId, way) : parseScore({ time: song.time, tempo: song.tempo, chart: song.chart, strum: simpleStrum(song.time), variants: song.variants, capo: songCapo(song) });
    const cut = part ? sliceScore(all, part.from - 1, part.to - 1) : all;
    // Each change is given the room these hands need for it, as it is with the coach.
    return strummed ? roomFor(cut, hands, (song.tempo * pct) / 100) : cut;
  }, [hands, inTab, part, pct, shapes, song, songId, strummed, way]);
  // The song's tune, for the band to play over the chords or the picking, unless the learner would sooner sing it.
  const melody = useMemo(() => (tune ? null : songMelody(songId, score)), [score, songId, tune]);
  // Under a tune the band plays the chords written for it.
  const backing = useMemo(() => songBacking(song), [song]);
  const parts = useMemo(() => {
    if (!song.parts) return undefined;
    if (part) return [{ name: part.name, from: 1, to: part.to - part.from + 1 }];
    if (!tune || !song.pickup) return song.parts;
    return song.parts.map((p) => ({ name: p.name, from: Math.max(1, p.from - 1), to: p.to - 1 })).filter((p) => p.to >= p.from);
  }, [part, song.parts, song.pickup, tune]);
  const bpm = Math.round((song.tempo * pct) / 100);
  const slower = BAND_STEPS.filter((p) => p < pct).pop();
  const faster = BAND_STEPS.find((p) => p > pct);
  // One part played is not the whole song: it moves the speed, but does not put the song on the set list.
  const whole = part === null;

  const clapping = useRef<(() => void) | null>(null);
  const hush = useCallback(() => {
    clapping.current?.();
    clapping.current = null;
  }, []);
  useEffect(() => hush, [hush]);
  useEffect(() => warmApplause(), []);
  // The end of a song on a concert night. It is noted as played, nothing goes up or down, and the room claps.
  const closing = useRef(() => undefined as void);
  closing.current = () => {
    if (!concert) return;
    recordPlay(songId, pct, 'nearly', true, way);
    if (!inSetAt?.next) concert.onBow();
    else if (concert.clap) clapping.current = applaud('song');
  };
  useEffect(() => {
    if (stage === 'after') closing.current();
  }, [stage]);

  const start = useCallback(() => {
    if (onTape && tape.state !== 'ready') return;
    hush();
    // Nothing in the sheet of choices can change once the band is playing.
    setChoosing(false);
    setSaid(null);
    setStage('playing');
    setRun((r) => r + 1);
  }, [hush, onTape, tape.state]);

  const onDone = useCallback(() => {
    setStage((s) => (s === 'playing' ? 'after' : s));
  }, []);

  const feel = useCallback(
    (felt: Felt) => {
      const before = wasMine;
      const rec = recordPlay(songId, pct, felt, whole, way);
      const next: BandPlace = { way: rec.way ?? way, pct: rec.pct };
      const joined = !before && whole && felt === 'good' && way !== 'bar' && pct >= BAND_SOLID;
      if (joined) clapping.current = applaud('song');
      const text = joined
        ? 'This one is yours now.'
        : next.way !== way
          ? strumSaid(next, { way, pct }, plain)
          : felt === 'good'
            ? next.pct > pct
              ? `${way === 'bar' ? 'Good.' : 'Twice at this speed, and it felt good.'} Next, ${next.pct} percent.`
              : pct >= 100
                ? 'Full speed, and it felt good.'
                : 'Good. Once more like that and it moves up a step.'
            : felt === 'rough'
              ? next.pct < pct
                ? `A step slower next, at ${next.pct} percent. Keeping going is the thing, and you did.`
                : `Losing the place is how everyone starts. Keep ${strummed ? 'the strumming hand' : 'your eyes'} moving, and come back in on the next bar.`
              : 'Hanging on through the slips is exactly the skill. The same again.';
      setSaid({ felt, text, next, joined });
    },
    [pct, plain, recordPlay, songId, strummed, wasMine, way, whole],
  );

  const again = useCallback(() => {
    // Moving on without saying how it felt counts as hanging on: nothing goes up or down.
    if (!said) recordPlay(songId, pct, 'nearly', whole, way);
    if (said) setPlace(said.next);
    const elapsed = (performance.now() - startedAt.current) / 60000;
    if (minutes && elapsed >= minutes && !warned.current) {
      warned.current = true;
      setStage('timeup');
      return;
    }
    start();
  }, [minutes, pct, recordPlay, said, songId, start, way, whole]);

  const finish = useCallback(() => {
    if (stage === 'after' && !said && !concert) recordPlay(songId, pct, 'nearly', whole, way);
    onClose();
  }, [concert, onClose, pct, recordPlay, said, songId, stage, way, whole]);

  /** On to the next song of the set. */
  const goOn = useCallback(() => {
    if (!said) recordPlay(songId, pct, 'nearly', whole, way);
    onNext?.();
  }, [onNext, pct, recordPlay, said, songId, way, whole]);

  // What to do, in a line or two.
  const grown = strummed ? grownIn(record) : [];
  const nowFull = grown.length > 0 ? `This time with the full ${listOf(grown)}. ` : '';
  const brief = onTape
    ? tape.state === 'missing'
      ? 'The recording is not on this iPad. Choose the file again, or play it with the band.'
      : `${bandWords(way, plain)} If you lose your place, come back in at the next bar. If a chord sounds wrong, touch its bar to change it.`
    : strummed
      ? `${nowFull}${bandWords(way, plain)} If you lose your place, come back in at the next bar. The band will not stop.`
      : tune
        ? 'The band plays the chords under you. Pick the tune, and if you lose your place, come back in at the next bar.'
        : inTab
          ? 'The band plays along. Pick your way through the chords, and if you lose your place, come back in at the next bar.'
          : 'One strum on each beat. If you lose your place, come back in at the next bar.';
  useSpoken(
    stage === 'ready'
      ? [
          toCapo,
          `Play along with the ${onTape ? 'record' : 'band'}.`,
          grown.length === 0 ? null : grown.length === 1 ? `This time with the full ${sayChord(grown[0])}.` : 'This time with the full chords.',
          nowFull ? brief.slice(nowFull.length) : brief,
        ]
      : null,
  );

  // The band stops when the screen is left.
  useEffect(() => () => instrument.stop(), []);
  // And when the iPad is put away, or another app comes up: the band waits at Start, and does not burst back in mid bar.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') setStage((s) => (s === 'playing' ? 'ready' : s));
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, []);
  // The band's sounds are made ready while the learner looks the song over.
  useEffect(() => {
    void guitar
      .unlock()
      .then(() => band.warm())
      .catch(() => undefined);
  }, []);

  /** The top of the stage: what is on, and the band. Whatever there is to say stands with the title, so the band keeps its place through it all. */
  const head = (message?: ReactNode) => (
    <header className="relative grid shrink-0 grid-cols-[auto_minmax(0,1fr)_auto] gap-x-3 px-3 pt-2">
      <IconButton label="Close" onClick={finish} className="h-14 w-14">
        <Icon.Close size={26} />
      </IconButton>
      <div className={`min-w-0 pt-2.5 transition-opacity duration-500 portrait:col-span-2 portrait:pr-14 ${away ? 'opacity-45' : ''}`}>
        <div className="truncate os-poster pb-1 text-[2.7rem]">{song.title}</div>
        <div className="truncate text-[1.05rem] text-os-muted">
          <span className="font-semibold tabular-nums text-os-ink">{pct} percent</span>
          {strummed ? `, ${strumName(way, plain)}` : `, ${bpm} beats a minute`}
          <span className="mx-2.5 text-os-faint">|</span>
          {capo > 0 && (
            <>
              <span className="font-semibold text-os-ink">Capo at fret {capo}</span>
              <span className="mx-2.5 text-os-faint">|</span>
            </>
          )}
          {concert ? (inSetAt && inSetAt.of > 1 ? `Your concert, song ${inSetAt.at + 1} of ${inSetAt.of}` : 'The encore') : inSetAt ? `Your set, song ${inSetAt.at + 1} of ${inSetAt.of}` : byLine(song)}
        </div>
      </div>
      <VoiceButton className={`self-start transition-opacity duration-500 landscape:col-start-1 landscape:row-start-2 portrait:absolute portrait:right-3 portrait:top-2 ${away ? 'opacity-0' : ''}`} />
      <div className="min-w-0 pt-2 landscape:col-start-2 landscape:row-start-2 portrait:col-span-2">{message}</div>
      <div className="self-end pr-5 landscape:col-start-3 landscape:row-span-2 landscape:row-start-1 portrait:pr-3">
        <Players songId={songId} playing={stage === 'playing'} record={onTape} tune={sung && Boolean(melody)} day={lights === null} className="h-[min(9.6rem,21dvh)] w-auto" />
      </div>
    </header>
  );
  // The lights go down for the band, unless the learner has asked for a light page.
  const room = `absolute inset-0 z-40 flex flex-col os-safe-top os-safe-bottom ${lights?.className ?? 'bg-os-bg'}`;

  if (stage === 'timeup') {
    return (
      <div className={room} style={lights?.style}>
        <Said line={['A good place to stop.', TIME_UP]} />
        {head()}
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6 px-8 text-center">
          <h2 className="os-fade-up os-title text-[3.4rem] leading-tight">A good place to stop</h2>
          <p className="os-say os-fade-up max-w-2xl">{TIME_UP}</p>
        </div>
        <ActionBar again={{ label: 'Keep going', onClick: start }} primary={{ label: 'Finish', onClick: onClose, auto: 10 }} />
      </div>
    );
  }

  if (concert && stage === 'after' && inSetAt?.next) {
    const next = getSong(inSetAt.next);
    const move = capoWords(capoOf(next.id), capo);
    return (
      <div className={room} style={lights?.style}>
        {head()}
        <div className="flex min-h-0 flex-1 items-center justify-center gap-14 px-10 portrait:flex-col">
          <h2 className="os-poster os-fade-up text-[min(8rem,14vw)]">{['Thank you', 'They want more', 'Listen to that'][inSetAt.at % 3]}</h2>
          <div className="os-fade-up flex items-center gap-6" style={{ animationDelay: '500ms' }}>
            <Sleeve song={next} disc={false} className="w-[8rem]" round="rounded-2xl" />
            <div className="max-w-xs">
              <div className="text-[1.2rem] text-os-muted">{inSetAt.at + 2 === inSetAt.of ? 'And to finish' : 'Next'}</div>
              <div className="os-title text-[1.9rem] leading-tight">{next.title}</div>
              {move && <div className="mt-2 text-[1.2rem] font-semibold">{move}</div>}
            </div>
          </div>
        </div>
        <ActionBar
          extras={[{ label: 'Stop here', onClick: onClose }]}
          primary={{
            label: 'Next song',
            onClick: () => {
              hush();
              onNext?.();
            },
            strum: hearing.state === 'listening',
          }}
        />
      </div>
    );
  }

  return (
    <div className={room} style={lights?.style}>
      {stage === 'after' ? (
        <>
          {/* A song that has just become theirs says so itself, below. */}
          {head(
            said?.joined && !inSetAt ? undefined : (
              <div className="-mx-7 portrait:-ml-3">
                <StageMessage
                  text={said ? said.text : 'How did that feel?'}
                  sub={!said || !inSetAt ? null : inSetAt.next ? `Next in your set, ${getSong(inSetAt.next).title}.` : `That was your set. ${COUNT[inSetAt.of] ?? `${inSetAt.of} songs`}, one after another.`}
                  say={!said || !inSetAt ? undefined : [said.text, inSetAt.next ? `Next in your set, ${titleSaid(inSetAt.next)}.` : `That was your set. ${COUNT[inSetAt.of] ?? 'All of them'}, one after another.`]}
                  tone={said ? (said.felt === 'rough' ? 'hint' : 'ok') : undefined}
                />
              </div>
            ),
          )}
          {said?.joined ? (
            <Yours songId={songId}>
              <Said line="This one is yours now. You can play it with a band. It is on your set list from today." />
              You can play {song.title} with a band. It is on your set list from today.
            </Yours>
          ) : (
          <div className="flex min-h-0 flex-1 items-center justify-center gap-5 px-8 portrait:flex-col">
            {FELT.map((f) => (
              <button
                key={f.value}
                disabled={said !== null}
                onClick={() => feel(f.value)}
                className={`h-44 w-72 rounded-[2rem] border-[3px] text-[2.1rem] font-semibold transition-opacity active:bg-os-raised ${
                  said ? (said.felt === f.value ? 'border-os-ink bg-os-accent/15' : 'border-os-line bg-os-surface opacity-40') : 'border-os-line bg-os-surface'
                }`}
              >
                {f.label}
                <span className="block text-[1.25rem] font-normal text-os-muted">{f.sub}</span>
              </button>
            ))}
          </div>
          )}
          {inSetAt ? (
            <ActionBar
              again={{ label: 'Again', onClick: again }}
              extras={[inSetAt.next !== null && { label: 'Stop here', onClick: finish }]}
              primary={
                inSetAt.next !== null
                  ? { label: 'Next song', onClick: goOn, strum: said !== null && hearing.state === 'listening' }
                  : // The set is over. Once they have said how it went, the hands can stay on the guitar.
                    { label: 'Finish', onClick: finish, auto: said ? 12 : undefined }
              }
            />
          ) : (
            <ActionBar
              extras={[{ label: 'Done', onClick: finish }]}
              primary={{
                label: !said ? 'Again' : said.next.way !== way ? `Again, ${said.next.way === 'bar' ? 'once a bar' : said.next.way === 'beat' || plain ? 'once a beat' : 'its own strum'}` : said.next.pct > pct ? 'Again, a step faster' : said.next.pct < pct ? 'Again, a step slower' : 'Again',
                onClick: again,
                // Before the question is answered, a strum may be the learner finishing the bar. It means Again only after.
                strum: said !== null && hearing.state === 'listening',
              }}
            />
          )}
        </>
      ) : (
        <>
          {head(
            // While the band plays there is nothing to read here. The band itself is what there is to see.
            <div className={`text-[1.25rem] leading-snug transition-opacity duration-500 portrait:pl-4 ${away ? 'opacity-0' : ''}`} aria-live="polite">
              {toCapo && <strong className="font-bold">{toCapo} </strong>}
              {brief}
            </div>,
          )}
          <div className="min-h-0 flex-1">
            <PlaySurface
              score={score}
              mode="listen"
              tempoPct={pct}
              way={way}
              display={inTab ? 'tab' : 'chart'}
              pattern={strummed ? strumShown(song, way) : undefined}
              lyrics={part ? undefined : song.lyrics}
              words={Boolean(song.lyrics) && !part}
              runId={run}
              onDone={onDone}
              held={stage !== 'playing'}
              leadIn={150}
              band={{
                feel: song.feel,
                parts,
                guide,
                backing,
                tune: sung ? melody : null,
                drive: onTape && tape.player && song.record ? (follow) => playRecord(tape.player!, song.record!, score, { pct, guide: over, ...follow }) : undefined,
              }}
              parts={song.record ? song.parts : undefined}
              unsure={song.record?.unsure}
              onMeasure={song.record ? setBar : undefined}
            />
          </div>
          {stage === 'ready' && onTape && tape.state === 'missing' ? (
            <ActionBar extras={[{ label: 'Find the recording', onClick: () => fileRef.current?.click(), icon: <Icon.Record size={22} /> }]} primary={{ label: 'Play it with the band', onClick: () => setWithBand(true) }} />
          ) : stage === 'ready' ? (
            <ActionBar
              extras={[
                slower !== undefined && { label: 'Slower', onClick: () => setPct(slower) },
                faster !== undefined && { label: 'Faster', onClick: () => setPct(faster) },
                { label: 'More', onClick: () => setChoosing(true) },
              ]}
              // While the choices are open, a strum is trying a chord, not starting the band.
              primary={
                onTape && tape.state === 'loading'
                  ? { label: 'Getting the record', onClick: start, disabled: true }
                  : { label: 'Start', onClick: start, icon: <Icon.Play size={22} />, strum: hearing.state === 'listening' && !choosing && bar === null && !mending }
              }
            />
          ) : (
            <ActionBar skip={{ label: 'Stop', onClick: () => setStage('ready') }} />
          )}
        </>
      )}

      <input
        ref={fileRef}
        type="file"
        accept="audio/*,.mp3,.m4a,.aac,.wav,.aif,.aiff,.flac"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) tape.find(f);
        }}
      />
      <BarSheet song={song} bar={bar} player={tape.player} onClose={() => setBar(null)} />
      <Sheet open={mending} onClose={() => setMending(false)} title="Put the chart right">
        <ChartTools song={song} />
      </Sheet>
      <Sheet open={choosing} onClose={() => setChoosing(false)} title="How to play it">
        <div className="space-y-6">
          {song.record && (
            <div>
              <div className="text-[1.15rem] font-semibold">Play it with</div>
              <div className="mt-2 flex flex-wrap gap-2">
                {[
                  { band: false, label: 'The record' },
                  { band: true, label: 'The band' },
                ].map((o) => (
                  <button key={o.label} onClick={() => setWithBand(o.band)} className={`h-14 rounded-full px-6 text-[1.1rem] font-semibold ${withBand === o.band ? 'bg-os-ink text-os-bg' : 'bg-os-raised text-os-ink'}`}>
                    {o.label}
                  </button>
                ))}
                <Button
                  variant="ghost"
                  onClick={() => {
                    setChoosing(false);
                    setPart(null);
                    setMending(true);
                  }}
                >
                  Put the chart right
                </Button>
              </div>
            </div>
          )}
          {strummed && (
            <div>
              <div className="text-[1.15rem] font-semibold">The strum</div>
              <div className="mt-2 flex flex-wrap gap-2">
                {[
                  { to: 'bar' as StrumWay, label: 'One strum a bar' },
                  ...(plain ? [] : [{ to: 'beat' as StrumWay, label: 'One strum a beat' }]),
                  { to: 'song' as StrumWay, label: plain ? 'One strum a beat' : "The song's own strum" },
                ].map((o) => (
                  <button key={o.to} onClick={() => setPlace((at) => ({ ...at, way: o.to }))} className={`h-14 rounded-full px-6 text-[1.1rem] font-semibold ${way === o.to ? 'bg-os-ink text-os-bg' : 'bg-os-raised text-os-ink'}`}>
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
          )}
          {picked && (
            <div>
              <div className="text-[1.15rem] font-semibold">Your part</div>
              <div className="mt-2 flex flex-wrap gap-2">
                {[
                  { strum: false, label: 'Pick it' },
                  { strum: true, label: 'Strum the chords' },
                ].map((o) => (
                  <button key={o.label} onClick={() => setStrumIt(o.strum)} className={`h-14 rounded-full px-6 text-[1.1rem] font-semibold ${strumIt === o.strum ? 'bg-os-ink text-os-bg' : 'bg-os-raised text-os-ink'}`}>
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
          )}
          {melody && (
            <div>
              <div className="text-[1.15rem] font-semibold">The tune</div>
              <p className="text-[1.05rem] text-os-muted">One of the band plays it over your chords. Turn it off to sing it yourself.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {[
                  { on: true, label: 'The band plays it' },
                  { on: false, label: 'Off: I sing it' },
                ].map((o) => (
                  <button key={o.label} onClick={() => setSettings({ tune: o.on })} className={`h-14 rounded-full px-6 text-[1.1rem] font-semibold ${sung === o.on ? 'bg-os-ink text-os-bg' : 'bg-os-raised text-os-ink'}`}>
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div>
            <div className="text-[1.15rem] font-semibold">{onTape ? 'A guitar over the record' : 'The guitar in the band'}</div>
            <p className="text-[1.05rem] text-os-muted">{onTape ? 'The app strums your chords over the record, to follow.' : tune ? 'It plays the tune with you, to follow. Turn it off, and the tune is yours alone.' : inTab ? 'It picks along with you, to follow. Turn it off, and you are the only guitar.' : 'It strums the chords with you, to follow. Turn it off, and you are the only guitar.'}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {[
                { on: true, label: 'Plays along' },
                { on: false, label: 'Off: I am the guitar' },
              ].map((o) => (
                <button key={o.label} onClick={() => setSettings(onTape ? { overRecord: o.on } : { guide: o.on })} className={`h-14 rounded-full px-6 text-[1.1rem] font-semibold ${(onTape ? over : guide) === o.on ? 'bg-os-ink text-os-bg' : 'bg-os-raised text-os-ink'}`}>
                  {o.label}
                </button>
              ))}
            </div>
          </div>
          {!tune && songChords(songId).length > 1 && (
            <div>
              <div className="text-[1.15rem] font-semibold">A voice that calls the chords</div>
              <p className="text-[1.05rem] text-os-muted">It names each one just before it comes, so your eyes can stay on your hands.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {[
                  { on: true, label: 'Call them out' },
                  { on: false, label: 'Off' },
                ].map((o) => (
                  <button key={o.label} onClick={() => setSettings({ callChords: o.on })} className={`h-14 rounded-full px-6 text-[1.1rem] font-semibold ${calls === o.on ? 'bg-os-ink text-os-bg' : 'bg-os-raised text-os-ink'}`}>
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
          )}
          {song.parts && song.parts.length > 1 && !tune && (
            <div>
              <div className="text-[1.15rem] font-semibold">How much of it</div>
              <div className="mt-2 flex flex-wrap gap-2">
                <button onClick={() => setPart(null)} className={`h-14 rounded-full px-6 text-[1.1rem] font-semibold ${part === null ? 'bg-os-ink text-os-bg' : 'bg-os-raised text-os-ink'}`}>
                  The whole song
                </button>
                {song.parts
                  .filter((p, i, all) => all.findIndex((q) => q.name === p.name) === i)
                  .map((p) => (
                    <button key={p.name} onClick={() => setPart(p)} className={`h-14 rounded-full px-6 text-[1.1rem] font-semibold ${part?.name === p.name ? 'bg-os-ink text-os-bg' : 'bg-os-raised text-os-ink'}`}>
                      {p.name}
                    </button>
                  ))}
              </div>
            </div>
          )}
        </div>
      </Sheet>
    </div>
  );
}
