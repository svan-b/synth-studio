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
 * How it went is the learner's own word, asked once at the end. Feeling good
 * twice at a speed offers the next one up. Feeling good near full speed puts
 * the song on their set list.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { instrument } from '@/lib/guitar/audio/instrument';
import { band } from '@/lib/guitar/audio/band';
import { guitar } from '@/lib/guitar/audio/engine';
import { getSong, simpleStrum, songCapo, songScore } from '@/lib/guitar/content/catalog';
import type { SongPart } from '@/lib/guitar/content/types';
import { BAND_SOLID, BAND_STEPS, inSet } from '@/lib/guitar/learn/songbook';
import { useGuitar } from '@/lib/guitar/learn/store';
import { parseScore, sliceScore } from '@/lib/guitar/music/score';
import { useListening, usePracticeTimer, useWakeLock } from './hooks';
import PlaySurface from './PlaySurface';
import { byLine } from './Songbook';
import { ActionBar, StageMessage, useFocus } from './Stage';
import { Icon, IconButton, Sheet } from './ui';

type Felt = 'rough' | 'nearly' | 'good';

const FELT: Array<{ value: Felt; label: string; sub: string }> = [
  { value: 'rough', label: 'Lost my place', sub: 'more than once' },
  { value: 'nearly', label: 'Hung on', sub: 'with a few slips' },
  { value: 'good', label: 'Felt good', sub: 'start to finish' },
];

/** The step of speed nearest to one kept from before the band moved only in steps. */
function nearestStep(pct: number): number {
  return BAND_STEPS.reduce((a, b) => (Math.abs(b - pct) < Math.abs(a - pct) ? b : a));
}

export default function BandRoom({ songId, minutes, onClose }: { songId: string; minutes?: number; onClose: () => void }) {
  const song = getSong(songId);
  const record = useGuitar((s) => s.plays[songId]);
  const wasMine = useGuitar((s) => inSet(songId, s.songs, s.plays));
  const guide = useGuitar((s) => s.settings.guide !== false);
  const setSettings = useGuitar((s) => s.setSettings);
  const recordPlay = useGuitar((s) => s.recordPlay);
  const logPractice = useGuitar((s) => s.logPractice);
  const pattern = useGuitar((s) => s.lessons['the-pattern']?.done === true);
  const away = useFocus();
  useWakeLock(true);
  usePracticeTimer((seconds, first) => logPractice(seconds, 0, first ? 1 : 0));

  // A song met before starts at the speed it reached. A new one starts gently.
  const [pct, setPct] = useState(() => (record ? nearestStep(record.pct) : wasMine ? 100 : BAND_STEPS[1]));
  const [stage, setStage] = useState<'ready' | 'playing' | 'after' | 'timeup'>('ready');
  const [run, setRun] = useState(0);
  const [plain, setPlain] = useState<boolean>(() => song.kind === 'strum' && !pattern && !record);
  // A tune with chords written under it: the band plays the chords and the tune is the learner's.
  const tune = song.kind === 'melody' && Boolean(song.backing);
  const [part, setPart] = useState<SongPart | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [said, setSaid] = useState<{ felt: Felt; text: string; next: number; joined: boolean } | null>(null);
  const startedAt = useRef(performance.now());
  const warned = useRef(false);
  // While it waits to begin, the app listens, so a strum can start the band. It lets the microphone go before the band comes in.
  const { status: hearing } = useListening(stage === 'ready' || stage === 'after');

  const score = useMemo(() => {
    const whole =
      song.kind === 'strum' && plain
        ? parseScore({ time: song.time, tempo: song.tempo, chart: song.chart, strum: simpleStrum(song.time), variants: song.variants, capo: songCapo(song) })
        : song.kind === 'strum' || tune
          ? songScore(songId)
          : parseScore({ time: song.time, tempo: song.tempo, chart: song.chart, strum: simpleStrum(song.time), variants: song.variants, capo: songCapo(song) });
    return part ? sliceScore(whole, part.from - 1, part.to - 1) : whole;
  }, [part, plain, song, songId, tune]);
  // Under a tune the band plays the chords written for it. Those begin at the tune's first full bar.
  const backing = useMemo(() => (tune ? parseScore({ time: song.time, tempo: song.tempo, chart: song.backing, strum: simpleStrum(song.time), variants: song.variants, capo: songCapo(song) }) : undefined), [song, tune]);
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

  const start = useCallback(() => {
    // Nothing in the sheet of choices can change once the band is playing.
    setChoosing(false);
    setSaid(null);
    setStage('playing');
    setRun((r) => r + 1);
  }, []);

  const onDone = useCallback(() => {
    setStage((s) => (s === 'playing' ? 'after' : s));
  }, []);

  const feel = useCallback(
    (felt: Felt) => {
      const before = wasMine;
      const rec = recordPlay(songId, pct, felt, whole);
      const joined = !before && whole && felt === 'good' && pct >= BAND_SOLID;
      if (joined) instrument.chime();
      const text =
        joined
          ? 'This one is yours now. It is on your set list.'
          : felt === 'good'
            ? rec.pct > pct
              ? `Twice at this speed, and it felt good. Next, ${rec.pct} percent.`
              : pct >= 100
                ? 'Full speed, and it felt good.'
                : 'Good. Once more like that and it moves up a step.'
            : felt === 'rough'
              ? rec.pct < pct
                ? `A step slower next, at ${rec.pct} percent. Keeping going is the thing, and you did.`
                : 'Losing the place is how everyone starts. Keep the strumming hand moving, and come back in on the next bar.'
              : 'Hanging on through the slips is exactly the skill. Same speed again.';
      setSaid({ felt, text, next: rec.pct, joined });
    },
    [pct, recordPlay, songId, wasMine, whole],
  );

  const again = useCallback(() => {
    // Moving on without saying how it felt counts as hanging on: nothing goes up or down.
    const next = said ? said.next : recordPlay(songId, pct, 'nearly', whole).pct;
    const elapsed = (performance.now() - startedAt.current) / 60000;
    if (minutes && elapsed >= minutes && !warned.current) {
      warned.current = true;
      setPct(next);
      setStage('timeup');
      return;
    }
    setPct(next);
    start();
  }, [minutes, pct, recordPlay, said, songId, start, whole]);

  const finish = useCallback(() => {
    if (stage === 'after' && !said) recordPlay(songId, pct, 'nearly', whole);
    onClose();
  }, [onClose, pct, recordPlay, said, songId, stage, whole]);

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

  const head = (
    <header className="flex h-16 shrink-0 items-center gap-2 px-3">
      <IconButton label="Close" onClick={finish} className="h-14 w-14">
        <Icon.Close size={26} />
      </IconButton>
      <div className={`min-w-0 flex-1 transition-opacity duration-300 ${away ? 'opacity-0' : ''}`}>
        <div className="truncate font-os-serif text-[1.5rem] leading-tight">{song.title}</div>
        <div className="truncate text-[14px] text-os-muted">{byLine(song)}</div>
      </div>
      <div className={`mr-3 text-right transition-opacity duration-300 ${away ? 'opacity-0' : ''}`}>
        <div className="font-os-serif text-[1.5rem] font-semibold leading-none tabular-nums">{pct} percent</div>
        <div className="text-[14px] text-os-muted">{bpm} beats a minute</div>
      </div>
    </header>
  );

  if (stage === 'timeup') {
    return (
      <div className="absolute inset-0 z-40 flex flex-col bg-os-bg os-safe-top os-safe-bottom">
        {head}
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6 px-8 text-center">
          <h2 className="os-fade-up font-os-serif text-[3.4rem] leading-tight">A good place to stop</h2>
          <p className="os-say os-fade-up max-w-2xl">That is the time set aside for this song today. It will be there tomorrow, and a night of sleep helps it along.</p>
        </div>
        <ActionBar again={{ label: 'Keep going', onClick: start }} primary={{ label: 'Finish', onClick: onClose, auto: 10 }} />
      </div>
    );
  }

  return (
    <div className="absolute inset-0 z-40 flex flex-col bg-os-bg os-safe-top os-safe-bottom">
      {head}
      {stage === 'after' ? (
        <>
          <StageMessage text={said ? said.text : 'How did that feel?'} tone={said ? (said.felt === 'rough' ? 'hint' : 'ok') : undefined} />
          <div className="flex min-h-0 flex-1 items-center justify-center gap-5 px-8">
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
          <ActionBar
            extras={[{ label: 'Done', onClick: finish }]}
            primary={{
              label: said && said.next > pct ? 'Again, a step faster' : said && said.next < pct ? 'Again, a step slower' : 'Again',
              onClick: again,
              // Before the question is answered, a strum may be the learner finishing the bar. It means Again only after.
              strum: said !== null && hearing.state === 'listening',
            }}
          />
        </>
      ) : (
        <>
          <StageMessage
            text={part ? `${part.name}, with the band.` : 'Play along with the band.'}
            sub={
              stage === 'ready'
                ? song.kind === 'strum'
                  ? 'If you lose your place, keep the hand moving and come back in at the next bar. The band will not stop.'
                  : tune
                    ? 'The band plays the chords under you. Pick the tune, and if you lose your place, come back in at the next bar.'
                    : 'The band plays the chords. Strum along, or pick over them.'
                : null
            }
          />
          <div className="min-h-0 flex-1">
            <PlaySurface
              score={score}
              mode="listen"
              tempoPct={pct}
              display={tune ? 'tab' : 'chart'}
              pattern={song.kind === 'strum' ? (plain ? simpleStrum(song.time) : song.strum) : undefined}
              lyrics={part ? undefined : song.lyrics}
              words={Boolean(song.lyrics) && !part}
              runId={run}
              onDone={onDone}
              held={stage !== 'playing'}
              leadIn={150}
              band={{ feel: song.feel, parts, guide, backing }}
            />
          </div>
          {stage === 'ready' ? (
            <ActionBar
              extras={[
                slower !== undefined && { label: 'Slower', onClick: () => setPct(slower) },
                faster !== undefined && { label: 'Faster', onClick: () => setPct(faster) },
                { label: 'More', onClick: () => setChoosing(true) },
              ]}
              // While the choices are open, a strum is trying a chord, not starting the band.
              primary={{ label: 'Start', onClick: start, icon: <Icon.Play size={22} />, strum: hearing.state === 'listening' && !choosing }}
            />
          ) : (
            <ActionBar skip={{ label: 'Stop', onClick: () => setStage('ready') }} />
          )}
        </>
      )}

      <Sheet open={choosing} onClose={() => setChoosing(false)} title="How to play it">
        <div className="space-y-6">
          {song.kind === 'strum' && (
            <div>
              <div className="text-[1.15rem] font-semibold">The strum</div>
              <div className="mt-2 flex flex-wrap gap-2">
                {[
                  { on: true, label: 'One strum a beat' },
                  { on: false, label: "The song's own strum" },
                ].map((o) => (
                  <button key={o.label} onClick={() => setPlain(o.on)} className={`h-14 rounded-full px-6 text-[1.1rem] font-semibold ${plain === o.on ? 'bg-os-ink text-os-bg' : 'bg-os-raised text-os-ink'}`}>
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div>
            <div className="text-[1.15rem] font-semibold">The guitar in the band</div>
            <p className="text-[1.05rem] text-os-muted">{tune ? 'It plays the tune with you, to follow. Turn it off, and the tune is yours alone.' : 'It strums the chords with you, to follow. Turn it off, and you are the only guitar.'}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {[
                { on: true, label: 'Plays along' },
                { on: false, label: 'Off: I am the guitar' },
              ].map((o) => (
                <button key={o.label} onClick={() => setSettings({ guide: o.on })} className={`h-14 rounded-full px-6 text-[1.1rem] font-semibold ${guide === o.on ? 'bg-os-ink text-os-bg' : 'bg-os-raised text-os-ink'}`}>
                  {o.label}
                </button>
              ))}
            </div>
          </div>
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
