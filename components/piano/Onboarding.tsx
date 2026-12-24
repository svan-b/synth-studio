'use client';

import { useEffect, useRef, useState } from 'react';
import { piano } from '@/lib/piano/audio/engine';
import { allStages } from '@/lib/piano/content/catalog';
import { markKnownThrough } from '@/lib/piano/learn/placement';
import { describeBackup, readBackup } from '@/lib/piano/learn/backup';
import { COURSE, usePiano, type Experience } from '@/lib/piano/learn/store';
import { isNative } from '@/lib/piano/native/bridge';
import ConnectionPanel from './Connection';
import EndKeys from './EndKeys';
import FirstMinute from './FirstMinute';
import { QUIET_ON_CLOSING, quietRemote, useHints, useInputMode, useRemote } from './hooks';
import { Button, Icon } from './ui';

const LEVELS: Array<{ value: Experience; title: string; text: string }> = [
  { value: 'new', title: 'No, this is new', text: 'We start from the very beginning.' },
  { value: 'some', title: 'A little', text: 'You know where the notes are and can pick out a tune.' },
  { value: 'returning', title: 'I used to play', text: 'You once read music and want it back.' },
];

/** Where someone who has played a little begins: they can find the notes and pick out a tune, which is what the first stage is about. */
const AFTER_A_LITTLE = 2;

/** How long the last page of setup stays once there is nothing left to ask, in milliseconds. */
const LINGER = 1900;

/** An answer. Giving it goes on to the next page, so there is nothing to confirm. */
function Choice({ title, text, onClick }: { title: string; text: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex w-full items-center gap-4 rounded-2xl border border-mc-line bg-mc-surface px-6 py-5 text-left transition-transform active:scale-[0.99]">
      <span className="min-w-0 flex-1">
        <span className="block text-[1.35rem] font-semibold leading-snug">{title}</span>
        <span className="mt-0.5 block text-[1.15rem] leading-snug text-mc-muted">{text}</span>
      </span>
      <Icon.Right size={22} className="shrink-0 text-mc-muted" />
    </button>
  );
}

/** The one question about them. It is asked where the first minute ends, or on a page of its own if they skipped that. */
function Levels({ onAnswer, abreast }: { onAnswer: (value: Experience) => void; abreast?: boolean }) {
  return (
    <div className={abreast ? 'grid gap-3 landscape:grid-cols-3' : 'space-y-3'}>
      {LEVELS.map((l) => (
        <Choice key={l.value} title={l.title} text={l.text} onClick={() => onAnswer(l.value)} />
      ))}
    </div>
  );
}

/** Where setup had got to, kept for this visit only, so that a reload part way does not start it again. */
const SETUP_KEY = 'middle-c-setup';

function setupPlace(): { index: number; startStage: number } {
  try {
    const kept = JSON.parse(sessionStorage.getItem(SETUP_KEY) ?? 'null') as { index?: unknown; startStage?: unknown } | null;
    const index = typeof kept?.index === 'number' ? kept.index : 0;
    const startStage = typeof kept?.startStage === 'number' ? kept.startStage : 1;
    return { index, startStage };
  } catch {
    return { index: 0, startStage: 1 };
  }
}

/** For a learner on a new iPad: bring in a backup before setup, rather than setting up and then replacing it all. */
function RestoreFirst() {
  const importData = usePiano((s) => s.importData);
  const [text, setText] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const choose = async (file: File | undefined) => {
    if (!file) return;
    try {
      const read = await file.text();
      const backup = readBackup(read, COURSE);
      if (!backup) {
        setText(null);
        setNote('That does not look like a Keyward backup.');
        return;
      }
      setText(read);
      setNote(`This backup holds ${describeBackup(backup)}.`);
    } catch {
      setNote('That file could not be read.');
    }
  };
  return (
    <div className="mt-8 text-[1.05rem] text-mc-muted">
      {text ? (
        <div className="flex flex-col items-center gap-3">
          <p className="text-mc-ink">{note}</p>
          <Button
            onClick={() => {
              if (!importData(text)) setNote('That does not look like a Keyward backup.');
              // A backup from a learner who had finished setup opens the app as they left it. Otherwise setup carries on.
              setText(null);
            }}
          >
            Restore it
          </Button>
        </div>
      ) : (
        <>
          <label className="inline-flex cursor-pointer items-center underline underline-offset-4">
            Coming from another iPad? Restore a backup
            <input type="file" accept=".json,application/json,text/plain" className="sr-only" onChange={(e) => void choose(e.target.files?.[0])} />
          </label>
          {note && <p className="mt-2">{note}</p>}
        </>
      )}
    </div>
  );
}

/**
 * Music first, and then only what the first session needs to know: whether
 * they have played before, and which piano they are at. The rest has a good
 * answer already and stands in Settings.
 */
export default function Onboarding({ onDone }: { onDone: () => void }) {
  const profile = usePiano((s) => s.profile);
  const setProfile = usePiano((s) => s.setProfile);
  const [index, setIndex] = useState(() => setupPlace().index);
  // Where the course begins, for a learner who has played before. Nothing is marked until setup ends, so it can be changed freely.
  const [startStage, setStartStage] = useState(() => setupPlace().startStage);
  useEffect(() => {
    try {
      sessionStorage.setItem(SETUP_KEY, JSON.stringify({ index, startStage }));
    } catch {
      /* without it a reload starts setup again, which is all */
    }
  }, [index, startStage]);
  const mode = useInputMode();
  // Only someone who used to read music is asked where to begin. For the others their answer says it. The last
  // page is about the piano: connecting it, and once it is connected, by itself, the two keys at its ends.
  const returning = profile.experience === 'returning';
  const pages = ['first', 'level', ...(returning ? ['place'] : []), mode === 'midi' ? 'ends' : 'connect'];
  const at = Math.min(index, pages.length - 1);
  const step = pages[at];
  const from = returning ? startStage : profile.experience === 'some' ? AFTER_A_LITTLE : 1;
  // Whether the end keys have been found on this visit to the page.
  const [found, setFound] = useState(false);

  const next = () => {
    void piano.unlock();
    setIndex(at + 1);
  };
  const back = () => setIndex(Math.max(0, at - 1));
  const answer = (value: Experience) => {
    void piano.unlock();
    setProfile({ experience: value });
    setIndex(pages.indexOf('level') + 1);
  };
  const left = useRef(false);
  const finish = () => {
    if (left.current) return;
    left.current = true;
    try {
      sessionStorage.removeItem(SETUP_KEY);
    } catch {
      /* nothing kept */
    }
    if (from > 1) markKnownThrough(from - 1);
    setProfile({ onboarded: true });
    // Music follows at once. A second press hard on the first does not turn its first page.
    quietRemote(QUIET_ON_CLOSING);
    onDone();
  };
  const hints = useHints();
  // The end keys go on as soon as the learner knows them. Until then a key is a key.
  useRemote({ primary: step === 'ends' && found ? finish : undefined, secondary: undefined }, step !== 'first');
  // Once both are known there is nothing left to ask, so the music follows by itself.
  const leave = useRef(finish);
  leave.current = finish;
  useEffect(() => {
    if (step !== 'ends' || !found) return;
    const timer = setTimeout(() => leave.current(), LINGER);
    return () => clearTimeout(timer);
  }, [found, step]);

  if (step === 'first') {
    return (
      <FirstMinute onDone={next}>
        <h2 className="mb-4 text-[1.45rem] font-semibold leading-snug">Have you played before?</h2>
        <Levels abreast onAnswer={answer} />
        <button onClick={next} className="mt-3 min-h-[2.75rem] px-4 text-[1.1rem] text-mc-muted underline underline-offset-4 active:opacity-60">
          Coming from another iPad?
        </button>
      </FirstMinute>
    );
  }
  return (
    <div className="absolute inset-0 z-50 flex flex-col bg-mc-bg mc-safe-top mc-safe-bottom">
      <div className="mc-scroll min-h-0 flex-1">
        <div key={step} className={`mc-fade-up mx-auto flex min-h-full w-full flex-col justify-center px-8 py-10 ${step === 'place' || step === 'ends' ? 'max-w-4xl' : 'max-w-2xl'}`}>
          {step === 'level' && (
            <>
              <h2 className="mb-7 font-mc-serif text-[2.6rem] leading-tight">Have you played before?</h2>
              <Levels onAnswer={answer} />
              <RestoreFirst />
            </>
          )}
          {step === 'place' && (
            <>
              <h2 className="font-mc-serif text-[2.6rem] leading-tight">Where should we begin?</h2>
              <p className="mb-6 mt-2 text-[1.2rem] text-mc-muted">
                Pick the first stage with something new in it. If you are unsure, begin one early. Easy lessons go by quickly, and the Learn page can
                always change this.
              </p>
              <div className="grid gap-3 landscape:grid-cols-2">
                {allStages().map((stage) => (
                  <Choice
                    key={stage.id}
                    title={stage.id === 1 ? 'From the beginning' : `Stage ${stage.id}, ${stage.title}`}
                    text={stage.goal}
                    onClick={() => {
                      setStartStage(stage.id);
                      next();
                    }}
                  />
                ))}
              </div>
            </>
          )}
          {step === 'connect' && (
            <>
              <h2 className="font-mc-serif text-[2.6rem] leading-tight">Connect your piano</h2>
              <p className="mb-6 mt-2 text-[1.2rem] text-mc-muted">
                {isNative()
                  ? 'Through a cable the app sees exactly which keys you press, how firmly, and the pedals. Plug in now, or carry on and do it later.'
                  : 'The app works best when it can see exactly which keys you press. You can change this later in Settings.'}
              </p>
              <ConnectionPanel compact />
            </>
          )}
          {step === 'ends' && <EndKeys onDone={() => setFound(true)} last="Now the music." />}
        </div>
      </div>
      <div className="flex shrink-0 items-center justify-between px-8 pb-7 pt-3">
        <Button variant="ghost" size="lg" onClick={back}>
          Back
        </Button>
        {(step === 'connect' || step === 'ends') && (
          // Going on without a cable is what most people do on the first evening, and it is as good a way to begin as any.
          // Going on without the two end keys is the lesser choice, and looks it.
          <Button
            size="lg"
            onClick={finish}
            className="min-w-[220px]"
            variant={step === 'ends' && !found ? 'soft' : 'primary'}
            hint={found ? hints.top : undefined}
          >
            {step === 'ends' && !found ? 'Skip' : mode === 'touch' ? 'Play on the screen for now' : 'Start'}
          </Button>
        )}
      </div>
    </div>
  );
}
