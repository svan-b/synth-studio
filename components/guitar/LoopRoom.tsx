'use client';

/**
 * A short piece, played round and round, a little faster each clean time.
 *
 * This is the oldest practice game there is, and the one players of every
 * instrument cannot leave alone: a riff they can nearly play, a click, and
 * their own best speed to beat. The app keeps the count. A clean time through
 * moves the click up a few beats a minute. A time that falls apart stays where
 * it is, and two in a row step it back. Nothing is lost by a miss, and the
 * best speed is only ever raised.
 *
 * The first time, the notes are learned with no click at all: the music
 * waits. Then the speeds begin, well under the written one.
 */

import { useCallback, useMemo, useState } from 'react';
import { instrument } from '@/lib/guitar/audio/instrument';
import { getSong, songScore } from '@/lib/guitar/content/catalog';
import { notAttempted, type FollowResult } from '@/lib/guitar/engine/follow';
import { useGuitar } from '@/lib/guitar/learn/store';
import { useFocus } from './Stage';
import { readingMs, useListening, usePracticeTimer, useShapes, useWakeLock, weighRun } from './hooks';
import PlaySurface from './PlaySurface';
import { byLine } from './Songbook';
import { ActionBar, Said, StageMessage, VoiceButton, type PrimaryAction, type Spoken } from './Stage';
import { Icon, IconButton } from './ui';

/** Beats a minute added after a clean time through, and taken off after two that fell apart. */
const STEP = 4;

const OVERNIGHT = 'It will be a little easier tomorrow. Fingers learn a pattern overnight.';

type Verdict = { ok: boolean; text: string; sub: string | null; /** What is said aloud, where that is not just what is shown. A speed is there to read. */ say?: Spoken; /** What the button that carries on says. */ go: string };

export default function LoopRoom({ songId, onClose }: { songId: string; onClose: () => void }) {
  const song = getSong(songId);
  const shapes = useShapes();
  const score = useMemo(() => {
    void shapes;
    return songScore(songId);
  }, [shapes, songId]);
  const record = useGuitar((s) => s.speeds[songId]);
  const recordSpeed = useGuitar((s) => s.recordSpeed);
  const logPractice = useGuitar((s) => s.logPractice);
  const away = useFocus();
  useWakeLock(true);
  // Where the app cannot hear, it says so itself, above the microphone's own message.
  const { ask } = useListening(true);
  usePracticeTimer((seconds, first) => logPractice(seconds, 0, first ? 1 : 0));

  // A jam is chords, a riff is notes. The words follow what is on the screen.
  const strummed = song.kind === 'strum';
  const what = strummed ? 'chords' : 'notes';
  const slow = Math.round(song.slow ?? song.tempo * 0.6);
  // The best speed is held to the written one, as the ladder is, even where an older version or a backup kept a faster one.
  const kept = Math.min(song.tempo, record?.best ?? 0);
  // A piece met before starts a little under the best speed, to warm up into it. A new one starts with the notes alone.
  const [bpm, setBpm] = useState(() => (record ? Math.min(song.tempo, Math.max(slow, kept - 2 * STEP)) : slow));
  const [stage, setStage] = useState<'notes' | 'speed'>(record ? 'speed' : 'notes');
  const [run, setRun] = useState(0);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [misses, setMisses] = useState(0);
  const [today, setToday] = useState(0);
  const [startBest] = useState(kept);
  const [gate, setGate] = useState<(() => void) | null>(null);
  const [hearing, setHearing] = useState(false);
  const [stopped, setStopped] = useState(false);
  const onGate = useCallback((start: (() => void) | null) => setGate(() => start), []);

  const next = useCallback(() => {
    setVerdict(null);
    setRun((r) => r + 1);
  }, []);

  const onDone = useCallback(
    (raw: FollowResult | null) => {
      if (hearing) {
        setHearing(false);
        setRun((r) => r + 1);
        return;
      }
      if (!raw) return;
      if (notAttempted(raw)) {
        setRun((r) => r + 1);
        return;
      }
      const { result, found: delay } = weighRun(raw);
      const also = (sub: string | null) => [sub, delay?.words].filter(Boolean).join(' ') || null;
      if (stage === 'notes') {
        const ok = result.accuracy >= 0.7;
        if (ok) instrument.chime();
        setVerdict(
          ok
            ? { ok: true, text: `Those are the ${what}. Now with the click, slowly.`, sub: `It starts at ${slow} beats a minute, and goes up a little each clean time through.`, say: `Those are the ${what}. Now with the click, slowly. It goes up a little each clean time through.`, go: 'Go on' }
            : { ok: false, text: `Once more in your own time. The music waits for each ${strummed ? 'chord' : 'note'}.`, sub: null, go: 'Again' },
        );
        if (ok) setStage('speed');
        return;
      }
      // A strum in a rest is the commonest slip in a pattern. A long loop of strums is allowed a few more of them than a short riff.
      const extrasOk = result.extraStrikes <= Math.max(2, Math.round(result.totalSteps * 0.05));
      // A note taken on trust, a pluck in time that could not be made out, is fine now and then. Most of a run on trust is not yet clean.
      const heardOk = result.stoodIn <= Math.floor(result.totalSteps / 4);
      const clean = result.accuracy >= 0.9 && result.onTime >= 0.7 && extrasOk && heardOk;
      if (clean) {
        const { best, before } = recordSpeed(songId, bpm);
        instrument.chime();
        setMisses(0);
        setToday((t) => Math.max(t, bpm));
        // It never goes past the speed the piece is written at. Reaching that is the goal, and it is then one of the learner's own.
        const top = bpm >= song.tempo;
        const up = Math.min(song.tempo, bpm + STEP);
        const reached = top && before < song.tempo;
        setVerdict({
          ok: true,
          text: reached ? `Clean at ${bpm}. That is the speed it is written at.` : top ? `Clean again at ${bpm}, its full speed.` : best && before > 0 ? `Clean at ${bpm}. A new best, up from ${before}.` : `Clean at ${bpm}.`,
          sub: also(reached ? 'It is yours now, and on your set list.' : top ? null : `Next, ${up}.`),
          say: [reached ? 'Clean. That is the speed it is written at. It is yours now, and on your set list.' : top ? 'Clean again, at its full speed.' : best && before > 0 ? 'Clean. A new best.' : 'Clean.', top ? null : 'A little quicker now.', delay?.words],
          go: up > bpm ? 'Again, faster' : 'Again',
        });
        setBpm(up);
      } else {
        const twice = misses + 1 >= 2;
        const down = twice ? Math.max(slow, bpm - STEP) : bpm;
        setMisses(twice ? 0 : misses + 1);
        setVerdict({
          ok: false,
          text:
            result.accuracy < 0.9
              ? `Not quite clean at ${bpm}.`
              : !extrasOk
                ? `The ${what} were all there at ${bpm}, with a few extra strums.`
                : !heardOk
                  ? `You were in time at ${bpm}, but I could not make out every note. Pick each one a little more firmly.`
                  : `The ${what} were there at ${bpm}, a little off the click.`,
          sub: also(down < bpm ? `Back to ${down} for a moment.` : 'Same speed again.'),
          say: [
            result.accuracy < 0.9
              ? 'Not quite clean.'
              : !extrasOk
                ? `The ${what} were all there, with a few extra strums.`
                : !heardOk
                  ? 'You were in time, but I could not make out every note. Pick each one a little more firmly.'
                  : `The ${what} were there, a little off the click.`,
            down < bpm ? 'A step slower for a moment.' : 'Same speed again.',
            delay?.words,
          ],
          go: 'Again',
        });
        setBpm(down);
      }
    },
    [bpm, hearing, misses, recordSpeed, slow, song.tempo, songId, stage, strummed, what],
  );

  const best = Math.max(kept, today);
  const primary: PrimaryAction | null = verdict
    ? { label: verdict.go, onClick: next, auto: Math.max(3, readingMs(`${verdict.text} ${verdict.sub ?? ''}`) / 1000) }
    : gate && !hearing
      ? { label: 'Start', onClick: gate, icon: <Icon.Play size={22} />, hint: strummed ? 'or strum once' : 'or play one note' }
      : null;

  if (stopped) {
    return (
      <div className="absolute inset-0 z-40 flex flex-col bg-os-bg os-safe-top os-safe-bottom">
        <Said
          line={
            today === 0
              ? ask
                ? null
                : OVERNIGHT
              : today > startBest && startBest > 0
                ? 'That is your fastest clean time through yet.'
                : startBest > today
                  ? 'That was your fastest clean time through today.'
                  : 'That is your speed to beat next time.'
          }
        />
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-5 px-8 text-center">
          <div className="text-[1.15rem] font-semibold uppercase tracking-widest text-os-muted">{song.title}</div>
          {today > 0 ? (
            <>
              <div className="os-pop os-title text-[7rem] font-semibold leading-none tabular-nums">{today}</div>
              <p className="os-say max-w-2xl">
                {today > startBest && startBest > 0 ? `Your fastest clean time through today, up from ${startBest}.` : startBest > today ? `Your fastest clean time through today. Your best is ${startBest}.` : 'Beats a minute, clean. That is your speed to beat next time.'}
              </p>
            </>
          ) : (
            <p className="os-say max-w-2xl">
              {ask ? 'Nothing was heard this time. Let the app use the microphone, and it can keep your speed.' : OVERNIGHT}
            </p>
          )}
        </div>
        <ActionBar
          again={{
            label: 'Keep going',
            onClick: () => {
              setStopped(false);
              next();
            },
          }}
          primary={{ label: 'Done', onClick: onClose, auto: 10 }}
        />
      </div>
    );
  }

  return (
    <div className="absolute inset-0 z-40 flex flex-col bg-os-bg os-safe-top os-safe-bottom">
      <header className="flex h-16 shrink-0 items-center gap-2 px-3">
        <IconButton label="Close" onClick={onClose} className="h-14 w-14">
          <Icon.Close size={26} />
        </IconButton>
        <div className={`min-w-0 flex-1 transition-opacity duration-300 ${away ? 'opacity-0' : ''}`}>
          <div className="truncate os-title text-[1.5rem] leading-tight">{song.title}</div>
          <div className="truncate text-[1.05rem] text-os-muted">{byLine(song)}</div>
        </div>
        <VoiceButton className={`transition-opacity duration-300 ${away ? 'opacity-0' : ''}`} />
        {stage === 'speed' && (
          <div className="mr-3 flex items-baseline gap-4">
            {best > 0 && <span className="text-[1.05rem] text-os-muted">best {best}</span>}
            <span className="os-title text-[2.6rem] font-semibold leading-none tabular-nums">{bpm}</span>
          </div>
        )}
      </header>
      <StageMessage
        text={
          verdict
            ? verdict.text
            : hearing
              ? 'Listen.'
              : ask
                ? 'The app cannot hear your guitar yet. It needs the microphone.'
                : stage === 'notes'
                  ? `First the ${what}, in your own time. The music waits for you.`
                  : `Round again at ${bpm} beats a minute.`
        }
        sub={verdict ? verdict.sub : stage === 'speed' && !hearing && !ask ? (song.note ?? null) : null}
        say={verdict ? (verdict.say ?? undefined) : hearing || ask ? null : stage === 'notes' ? undefined : 'Now with the click.'}
        tone={verdict ? (verdict.ok ? 'ok' : 'hint') : undefined}
      />
      <div className="min-h-0 flex-1">
        <PlaySurface
          score={score}
          mode={hearing ? 'listen' : stage === 'notes' ? 'wait' : 'tempo'}
          tempoPct={hearing ? Math.round((Math.max(bpm, slow) / song.tempo) * 100) : (bpm / song.tempo) * 100}
          display={song.kind === 'strum' ? 'chart' : 'tab'}
          hints={stage === 'notes' ? 'delay' : 'never'}
          pattern={song.strum}
          runId={`${stage}-${run}-${hearing ? 'h' : 'p'}`}
          onDone={onDone}
          onGate={onGate}
          held={verdict !== null}
        />
      </div>
      <ActionBar
        extras={[
          {
            // Its own words while the example plays, so it is never taken for the Stop that ends the visit.
            label: hearing ? 'Back to playing' : 'Hear it',
            icon: hearing ? undefined : <Icon.Ear size={20} />,
            onClick: () => {
              setVerdict(null);
              setHearing((h) => !h);
              setRun((r) => r + 1);
            },
          },
          stage === 'speed' && bpm > slow ? { label: 'Slower', onClick: () => { setVerdict(null); setBpm((b) => Math.max(slow, b - STEP)); setRun((r) => r + 1); } } : null,
          stage === 'notes' && !ask ? { label: `I know the ${what}`, onClick: () => { setVerdict(null); setStage('speed'); setRun((r) => r + 1); } } : null,
        ]}
        // Stopping ends any example too, so Keep going returns to playing.
        skip={{
          label: 'Stop',
          onClick: () => {
            setHearing(false);
            setStopped(true);
          },
        }}
        primary={primary}
        retry={verdict && !verdict.ok ? next : null}
      />
    </div>
  );
}
