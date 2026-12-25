'use client';

/**
 * Bringing a song.
 *
 * The song a learner loves is seldom in anybody's songbook. Here it is put on
 * in the room, on whatever they have, or opened from a file they own. The app
 * listens to it once from end to end, finds the beat, the bars and the
 * chords, and writes it out with the capo where their own chords will play
 * it. From then on it is a song like any other, with one thing more: the
 * record itself to play along with, as slowly as their hands need.
 *
 * Everything happens on the device. The recording is the learner's own copy,
 * it stays here, and nothing about it is sent anywhere.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RecordPlayer, TooLong, decodeForEar, decodeSound, playRecord, secondsOf, wavOf } from '@/lib/guitar/audio/record';
import { chordsKnown } from '@/lib/guitar/content/catalog';
import { capoChoices, chartBars, hasSplitBars, heardSong, keyName, titleFrom, type Detail } from '@/lib/guitar/ear/chart';
import { Ending } from '@/lib/guitar/ear/ending';
import { resample } from '@/lib/guitar/ear/mel';
import { earWeights } from '@/lib/guitar/ear/net';
import { NothingHeard, hearSong, type HeardSong } from '@/lib/guitar/ear/song';
import { listener } from '@/lib/guitar/input/listen';
import { newSongId } from '@/lib/guitar/learn/mysongs';
import { saveRecord } from '@/lib/guitar/learn/records';
import { useGuitar } from '@/lib/guitar/learn/store';
import { parseScore } from '@/lib/guitar/music/score';
import { ChartView } from './ChartView';
import { ChordDiagram } from './ChordDiagram';
import { micTrouble, useListening, useWakeLock } from './hooks';
import { PrintedSleeve, Sleeve } from './Sleeve';
import { ActionBar } from './Stage';
import { Icon, IconButton } from './ui';

type Stage = 'choose' | 'room' | 'listening' | 'working' | 'heard' | 'failed';

/** The rate a song from the room is kept at: past the top of what the ear uses and of what a small speaker gives, at half the room on the device. */
const KEEP_RATE = 24000;

/** Measured on fifty mixes whose chords are known: under the first, some three beats in four had the right chord, between the two nine in ten, and over the second nineteen in twenty. */
const HARD = 0.74;
const CLEAR = 0.81;

/** The longest file taken, in seconds. All of it is unpacked into memory at once, and an hour of sound is more than an iPad gives one app. */
const LONGEST_FILE = 12 * 60;

const WORK: Array<{ until: number; text: string }> = [
  { until: 0.18, text: 'Listening to the whole song' },
  { until: 0.48, text: 'Finding the beat' },
  { until: 0.97, text: 'Finding the chords' },
  { until: 1.01, text: 'Writing it out for your hands' },
];

function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** What went wrong, in words that say what to do about it. */
function why(err: unknown, room: boolean): string {
  if (err instanceof TooLong) return 'That is longer than one song. Bring them one at a time, each up to twelve minutes long.';
  if (err instanceof NothingHeard) {
    if (err.message === 'Silent') return room ? 'Nothing came through. Turn the song up, or stand the iPad nearer to it.' : 'There is no sound in that file.';
    if (err.message === 'Too short') return 'That was too short to make out. Let it hear the song through, from beginning to end.';
    if (err.message === 'No beat') return 'No steady beat could be found. Songs with drums, or a guitar strummed in time, work best.';
    return 'No chords could be made out. Songs with a guitar, a piano or a band in them work best.';
  }
  return room
    ? 'Something went wrong while listening. Try it once more.'
    : 'That file would not open. Songs from a music service are often locked to it. A song you bought as a file, or copied from a CD, will open.';
}

export default function BringSong({ onClose, onKept }: { onClose: () => void; onKept: (id: string) => void }) {
  const lessons = useGuitar((s) => s.lessons);
  const saveMySong = useGuitar((s) => s.saveMySong);
  const pickSong = useGuitar((s) => s.pickSong);
  const known = useMemo(() => chordsKnown((id) => lessons[id]?.done === true), [lessons]);
  const [stage, setStage] = useState<Stage>('choose');
  const [done, setDone] = useState(0);
  const [problem, setProblem] = useState('');
  const [heard, setHeard] = useState<HeardSong | null>(null);
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [capo, setCapo] = useState(0);
  const [detail, setDetail] = useState<Detail>('full');
  const [busy, setBusy] = useState(false);
  const id = useRef(newSongId());
  const kept = useRef<Blob | null>(null);
  const fromRoom = useRef(false);
  const run = useRef(0);
  const fileRef = useRef<HTMLInputElement>(null);
  useWakeLock(true);
  useEffect(
    () => () => {
      run.current++;
      listener.stopTape();
    },
    [],
  );

  // ---------------------------------------------------------- listening to it

  const study = useCallback(
    async (get: () => Promise<{ samples: Float32Array; rate: number }>) => {
      const mine = ++run.current;
      setDone(0);
      setStage('working');
      let shown = 0;
      try {
        // A moment for the screen to change before the work begins.
        await new Promise((r) => setTimeout(r, 60));
        const weights = await earWeights();
        const { samples, rate } = await get();
        if (mine !== run.current) return;
        const song = await hearSong(samples, rate, weights, {
          tick: async (d) => {
            const now = performance.now();
            if (now - shown > 70) {
              shown = now;
              setDone(d);
            }
            // The screen, and a finger on it, come first.
            await new Promise((r) => setTimeout(r, 0));
            if (mine !== run.current) throw new Error('Left');
          },
        });
        if (mine !== run.current) return;
        const best = capoChoices(song, known)[0];
        setCapo(best.capo);
        // With chords that change inside the bar and few chords known, one a bar comes first.
        setDetail(hasSplitBars(song) && best.fresh.length > 0 ? 'simple' : 'full');
        setHeard(song);
        setStage('heard');
      } catch (err) {
        if (mine !== run.current) return;
        setProblem(why(err, fromRoom.current));
        setStage('failed');
      }
    },
    [known],
  );

  const openFile = (file: File) => {
    fromRoom.current = false;
    kept.current = file;
    const named = titleFrom(file.name);
    setTitle(named.title);
    setArtist(named.artist);
    void study(async () => {
      // Looked at before it is unpacked. Where the length cannot be told, the size has to do.
      const long = await secondsOf(file);
      if (long === null ? file.size > 160e6 : long > LONGEST_FILE) throw new TooLong();
      return decodeForEar(file);
    });
  };

  const tapeOver = useCallback(() => {
    const tape = listener.stopTape();
    if (!tape) {
      setProblem(why(new NothingHeard('Silent'), true));
      setStage('failed');
      return;
    }
    fromRoom.current = true;
    void study(async () => {
      const samples = resample(tape.samples, tape.rate, KEEP_RATE);
      let peak = 0;
      for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
      const gain = peak > 1e-4 ? 0.9 / peak : 1;
      for (let i = 0; i < samples.length; i++) samples[i] *= gain;
      kept.current = wavOf(samples, KEEP_RATE);
      return { samples, rate: KEEP_RATE };
    });
  }, [study]);

  // -------------------------------------------------------------- keeping it

  const keep = async () => {
    if (!heard || busy) return;
    setBusy(true);
    const ok = kept.current ? await saveRecord(id.current, kept.current) : false;
    const song = heardSong(heard, { id: id.current, title, artist, capo, detail, kept: ok });
    saveMySong(song);
    useGuitar.getState().noteFirst('brought');
    // A song they went and fetched is one they want to play, so it comes up in their sessions as soon as they have its chords.
    if (capoChoices(heard, known).find((c) => c.capo === capo)?.fresh.length === 0) pickSong(song.id, true);
    onKept(song.id);
  };

  const head = (text: string) => (
    <header className="flex h-16 shrink-0 items-center gap-2 px-3">
      <IconButton label="Close" onClick={onClose} className="h-14 w-14">
        <Icon.Close size={26} />
      </IconButton>
      <div className="min-w-0 flex-1 truncate os-title text-[1.5rem]">{text}</div>
    </header>
  );

  return (
    <div className="absolute inset-0 z-40 flex flex-col bg-os-bg os-safe-top os-safe-bottom">
      {stage === 'choose' && (
        <>
          {head('Bring a song')}
          <div className="os-scroll min-h-0 flex-1">
            <div className="mx-auto flex min-h-full max-w-5xl flex-col justify-center gap-8 px-8 pb-10">
              <div className="text-center">
                <h1 className="os-title text-[3.2rem] leading-[1.1]">Any song you love</h1>
                <p className="os-say mx-auto mt-3 max-w-3xl">The iPad listens to it once, finds the beat and the chords, and writes it out for your hands. Then you play along with the record, as slowly as you like.</p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <button onClick={() => setStage('room')} className="flex flex-col items-start gap-4 rounded-[2rem] bg-os-ink p-8 text-left text-os-bg transition-transform active:scale-[0.99]">
                  <Icon.Record size={52} />
                  <span className="text-[1.9rem] font-semibold leading-tight">Play it in the room</span>
                  <span className="text-[1.2rem] leading-snug opacity-80">Put it on a record player, a phone or the radio, and the iPad listens.</span>
                </button>
                <button onClick={() => fileRef.current?.click()} className="flex flex-col items-start gap-4 rounded-[2rem] border border-os-line bg-os-surface p-8 text-left transition-transform active:scale-[0.99]">
                  <Icon.Songs size={52} />
                  <span className="text-[1.9rem] font-semibold leading-tight">Open it from a file</span>
                  <span className="text-[1.2rem] leading-snug text-os-muted">A song you have as a file on this iPad, bought or copied from a CD.</span>
                </button>
              </div>
              <p className="text-center text-[1.1rem] text-os-muted">The recording stays on this iPad, for your own playing. Nothing is sent anywhere.</p>
            </div>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="audio/*,.mp3,.m4a,.aac,.wav,.aif,.aiff,.flac"
            className="hidden"
            data-bring-file
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) openFile(f);
            }}
          />
        </>
      )}

      {(stage === 'room' || stage === 'listening') && <Room going={stage === 'listening'} onBegin={() => setStage('listening')} onBack={() => setStage('choose')} onAgain={() => setStage('room')} onOver={tapeOver} head={head('Bring a song')} />}

      {stage === 'working' && (
        <>
          {head('Bring a song')}
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-9 px-8 text-center">
            <PrintedSleeve id={id.current} done={done} className="w-[17rem]" />
            <div>
              <h2 className="os-title text-[2.8rem] leading-tight">{WORK.find((w) => done < w.until)?.text ?? WORK[WORK.length - 1].text}</h2>
              <p className="os-say mt-2">This takes a moment. Tune up while you wait.</p>
            </div>
          </div>
        </>
      )}

      {stage === 'failed' && (
        <>
          {head('Bring a song')}
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-5 px-8 text-center">
            <h2 className="os-title text-[2.8rem] leading-tight">Not this time</h2>
            <p className="os-say max-w-2xl">{problem}</p>
          </div>
          <ActionBar extras={[{ label: 'Close', onClick: onClose }]} primary={{ label: 'Try again', onClick: () => setStage(fromRoom.current ? 'room' : 'choose') }} />
        </>
      )}

      {stage === 'heard' && heard && (
        <Heard
          heard={heard}
          id={id.current}
          blob={kept.current}
          known={known}
          title={title}
          artist={artist}
          capo={capo}
          detail={detail}
          busy={busy}
          onTitle={setTitle}
          onArtist={setArtist}
          onCapo={setCapo}
          onDetail={setDetail}
          onKeep={() => void keep()}
          head={head('Here it is')}
        />
      )}
    </div>
  );
}

/** Listening to a song in the room. */
function Room({ going, onBegin, onBack, onAgain, onOver, head }: { going: boolean; onBegin: () => void; onBack: () => void; onAgain: () => void; onOver: () => void; head: JSX.Element }) {
  const { status, start, ask } = useListening(true);
  const [seconds, setSeconds] = useState(0);
  const [level, setLevel] = useState(-60);
  const [faint, setFaint] = useState(false);
  const over = useRef(onOver);
  over.current = onOver;
  const open = status.state === 'listening';
  // Pressed before the microphone was ready: it begins as soon as it is. If the microphone did not start, it can be pressed again.
  const [pressed, setWaiting] = useState(false);
  const waiting = pressed && !ask;

  const begin = useCallback(() => {
    if (listener.startTape()) {
      setWaiting(false);
      onBegin();
      return;
    }
    setWaiting(true);
    start();
  }, [onBegin, start]);
  useEffect(() => {
    if (pressed && open) begin();
  }, [begin, open, pressed]);

  useEffect(() => {
    if (!going) return;
    const ending = new Ending();
    const t = setInterval(() => {
      const db = listener.getStatus().level;
      const s = listener.taped;
      setSeconds(s);
      setLevel((l) => (db > l ? db : l + (db - l) * 0.25));
      setFaint(s > 8 && ending.usual < -58);
      if (ending.feed(db, s)) over.current();
    }, 100);
    return () => clearInterval(t);
  }, [going]);

  // From a whisper to a full room.
  const loud = Math.max(0, Math.min(1, (level + 62) / 44));
  return (
    <>
      {head}
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-8 px-8 text-center">
        <div className="relative flex h-[17rem] w-[17rem] items-center justify-center">
          <span className="absolute inset-0 rounded-full bg-os-accent/20 transition-transform duration-100" style={{ transform: `scale(${going ? 1 + loud * 0.32 : 1})` }} aria-hidden />
          <Disc spinning={going} />
        </div>
        <div>
          <h2 className="os-title text-[2.9rem] leading-tight">{going ? `Listening, ${clock(seconds)}` : 'Get the song ready'}</h2>
          <p className="os-say mx-auto mt-2 max-w-2xl">
            {going
              ? faint
                ? 'It is very quiet. Turn the song up, or bring the iPad closer.'
                : 'Let it play to the end. It stops by itself when the song is over.'
              : 'Stand the iPad near the speaker. Press Start listening, then play the song from the beginning.'}
          </p>
          {!going && ask && micTrouble(status) && <p className="mx-auto mt-3 max-w-2xl text-[1.15rem] text-os-hint-ink">{micTrouble(status)}</p>}
        </div>
      </div>
      {going ? (
        <ActionBar
          again={{
            label: 'Start over',
            onClick: () => {
              listener.stopTape();
              setSeconds(0);
              onAgain();
            },
          }}
          primary={{ label: 'That was the end', onClick: onOver, disabled: seconds < 15 }}
        />
      ) : (
        <ActionBar back={onBack} primary={{ label: waiting ? 'Getting ready' : 'Start listening', onClick: begin, icon: <Icon.Mic size={24} />, disabled: waiting }} />
      )}
    </>
  );
}

function Disc({ spinning }: { spinning: boolean }) {
  return (
    <svg viewBox="0 0 100 100" className={`relative h-[13.5rem] w-[13.5rem] ${spinning ? 'os-spin' : ''}`} aria-hidden>
      <circle cx="50" cy="50" r="49" fill="#161514" />
      {[45, 41, 37, 33, 29, 25].map((r) => (
        <circle key={r} cx="50" cy="50" r={r} fill="none" stroke="#3a3733" strokeWidth="0.6" />
      ))}
      <path d="M50 3A47 47 0 0 1 90 25L74 36A28 28 0 0 0 50 22Z" fill="#fff" opacity="0.07" />
      <circle cx="50" cy="50" r="18" fill="#EC6B4B" />
      <path d="M50 32a18 18 0 0 1 0 36z" fill="#F0AE33" />
      <circle cx="50" cy="50" r="2.2" fill="#161514" />
    </svg>
  );
}

/** The song, written out: what it is called, the chords to play it with, and the chart to try against the record. */
function Heard({
  heard,
  id,
  blob,
  known,
  title,
  artist,
  capo,
  detail,
  busy,
  onTitle,
  onArtist,
  onCapo,
  onDetail,
  onKeep,
  head,
}: {
  heard: HeardSong;
  id: string;
  blob: Blob | null;
  known: string[];
  title: string;
  artist: string;
  capo: number;
  detail: Detail;
  busy: boolean;
  onTitle: (t: string) => void;
  onArtist: (t: string) => void;
  onCapo: (c: number) => void;
  onDetail: (d: Detail) => void;
  onKeep: () => void;
  head: JSX.Element;
}) {
  const choices = useMemo(() => {
    const all = capoChoices(heard, known);
    const few = all.slice(0, 3);
    // Where the song is on the neck without a capo is always worth a look.
    const plain = all.find((c) => c.capo === 0);
    return plain && !few.includes(plain) ? [...few.slice(0, 2), plain] : few;
  }, [heard, known]);
  const chosen = choices.find((c) => c.capo === capo) ?? choices[0];
  const song = useMemo(() => heardSong(heard, { id, title: title || 'My song', artist, capo, detail, kept: true, bars: chartBars(heard, capo, detail) }), [artist, capo, detail, heard, id, title]);
  const score = useMemo(() => parseScore({ chart: song.chart, time: song.time, tempo: song.tempo, strum: song.time[0] === 3 ? 'D.....' : 'D.......', capo: song.capo }), [song]);
  const [playing, setPlaying] = useState<'no' | 'opening' | 'yes'>('no');
  const [at, setAt] = useState<number | null>(null);
  const player = useRef<Promise<RecordPlayer> | null>(null);
  const halt = useRef<(() => void) | null>(null);
  const alive = useRef(true);
  /** Counts the times it was asked for or stopped, so that a record still being opened when it was stopped does not start afterwards. */
  const asked = useRef(0);
  const stop = useCallback(() => {
    asked.current++;
    halt.current?.();
    halt.current = null;
    setPlaying('no');
    setAt(null);
  }, []);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      halt.current?.();
    };
  }, []);
  // What is heard is the chart on the screen, so a new choice of chords starts again.
  useEffect(() => stop(), [capo, detail, stop]);
  const hear = async () => {
    if (playing !== 'no') {
      stop();
      return;
    }
    if (!blob) return;
    const mine = ++asked.current;
    setPlaying('opening');
    let record: RecordPlayer | null = null;
    try {
      player.current ??= decodeSound(blob).then((sound) => new RecordPlayer(sound, heard.tuning));
      record = await player.current;
    } catch {
      player.current = null;
    }
    if (!alive.current || mine !== asked.current) return;
    if (!record) {
      setPlaying('no');
      return;
    }
    setPlaying('yes');
    halt.current = playRecord(record, song.record, score, { guide: true, onStep: setAt, onDone: stop });
  };

  return (
    <>
      {head}
      <div className="grid min-h-0 flex-1 gap-7 px-7 landscape:grid-cols-[19rem_minmax(0,1fr)] portrait:grid-rows-[auto_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4 portrait:flex-row landscape:pt-1">
          <Sleeve song={song} className="w-[13.5rem] portrait:w-[9rem]" />
          <div className="min-w-0 flex-1 space-y-3">
            <input
              value={title}
              onChange={(e) => onTitle(e.target.value)}
              placeholder="Name of the song"
              aria-label="Name of the song"
              className="os-selectable h-14 w-full rounded-2xl border border-os-line bg-os-surface px-4 text-[1.3rem] font-semibold outline-none placeholder:font-normal placeholder:text-os-faint focus:border-os-ink"
            />
            <input
              value={artist}
              onChange={(e) => onArtist(e.target.value)}
              placeholder="Who sings it"
              aria-label="Who sings it"
              className="os-selectable h-12 w-full rounded-2xl border border-os-line bg-os-surface px-4 text-[1.1rem] outline-none placeholder:text-os-faint focus:border-os-ink"
            />
            <p className="text-[1.05rem] leading-snug text-os-muted">
              On the record it is in {keyName(heard.key)}, {heard.per === 3 ? 'three beats to the bar, ' : ''}
              {song.tempo} beats a minute.
            </p>
          </div>
        </div>
        <div className="flex min-h-0 min-w-0 flex-col gap-4">
          <div className="shrink-0">
            <div className="flex flex-wrap items-end gap-3">
              {chosen.chords.slice(0, 7).map((c) => (
                <div key={c} className="flex flex-col items-center">
                  <ChordDiagram chord={c} width={92} />
                  <span className={`text-[1rem] font-semibold ${known.includes(c) ? 'text-transparent' : 'text-os-hint-ink'}`}>{known.includes(c) ? '.' : 'new'}</span>
                </div>
              ))}
            </div>
            <div className="mt-1 flex flex-wrap gap-2">
              {choices.map((c) => (
                <button key={c.capo} onClick={() => onCapo(c.capo)} aria-pressed={c.capo === capo} className={`min-h-[3.25rem] rounded-2xl px-4 py-1.5 text-left ${c.capo === capo ? 'bg-os-ink text-os-bg' : 'bg-os-raised text-os-ink'}`}>
                  <span className="block text-[1.05rem] font-semibold leading-tight">{c.capo ? `Capo at fret ${c.capo}` : 'No capo'}</span>
                  <span className="block text-[0.95rem] leading-tight opacity-75">{c.chords.slice(0, 6).join('  ')}</span>
                </button>
              ))}
              {hasSplitBars(heard) && (
                <button onClick={() => onDetail(detail === 'full' ? 'simple' : 'full')} className="min-h-[3.25rem] rounded-2xl border border-os-line px-4 text-[1.05rem] font-semibold">
                  {detail === 'full' ? 'Make it one chord a bar' : 'Show every chord'}
                </button>
              )}
            </div>
            <p className="mt-2 text-[1.05rem] leading-snug text-os-muted">
              {heard.sure < HARD ? 'This one was hard to hear, so expect some wrong chords. ' : heard.sure < CLEAR ? 'Most of it came through clearly. A chord here and there may be wrong. ' : 'It came through clearly. '}
              {heard.sure < CLEAR ? 'Once it is kept, touch any bar to put it right.' : 'If a chord is ever wrong, touch its bar to put it right.'}
            </p>
          </div>
          <div className="os-scroll min-h-0 flex-1 pb-3">
            <ChartView score={score} current={at} parts={song.parts} />
          </div>
        </div>
      </div>
      <ActionBar
        extras={[{ label: playing === 'no' ? 'Hear it with these chords' : playing === 'opening' ? 'One moment' : 'Stop', onClick: () => void hear(), icon: playing === 'yes' ? <Icon.Stop size={20} /> : <Icon.Ear size={20} />, disabled: playing === 'opening' || !blob }]}
        primary={{ label: busy ? 'Keeping it' : 'Keep it and play', onClick: onKeep, disabled: busy, icon: <Icon.Play size={22} /> }}
      />
    </>
  );
}
