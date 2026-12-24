'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { guitar } from '@/lib/guitar/audio/engine';
import { strikeBus } from '@/lib/guitar/input/bus';
import { canSpeak, speak, stopSpeaking } from '@/lib/guitar/audio/speech';
import { SAMPLE } from '@/lib/guitar/content/spoken';
import { NEWS, textSizeOf, useGuitar, type Experience } from '@/lib/guitar/learn/store';
import { isNative, setReminder } from '@/lib/guitar/native/bridge';
import { ASKED, lessonsKnown } from '@/lib/guitar/learn/placing';
import { ChordDiagram } from './ChordDiagram';
import { useListening } from './hooks';
import { GlassGuitar, type GlassStage } from './GlassGuitar';
import { SplitPage } from './Poster';
import { SoundCheck } from './Screens';
import { Said, VoiceButton } from './Stage';
import { Button, Icon, Toggle } from './ui';

const LEVELS: Array<{ value: Experience; title: string; text: string }> = [
  { value: 'new', title: 'I am new to the guitar', text: 'Start from the very beginning, with how to hold it and your first chord.' },
  { value: 'some', title: 'I know a few chords', text: 'You can strum some chords, if not always cleanly.' },
  { value: 'returning', title: 'I used to play', text: 'You played once and want it back.' },
];

const MINUTES = [5, 10, 15, 20, 30];

const SIZES: Array<{ value: 0 | 1 | 2; title: string; px: number }> = [
  { value: 0, title: 'Standard', px: 16 },
  { value: 1, title: 'Large', px: 18 },
  { value: 2, title: 'Largest', px: 20 },
];

const TIMES: Array<{ value: string; title: string }> = [
  { value: '08:30', title: 'In the morning' },
  { value: '12:30', title: 'Around lunch' },
  { value: '17:30', title: 'Before dinner' },
  { value: '19:30', title: 'In the evening' },
];

function Dot({ on }: { on: boolean }) {
  return <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-[3px] ${on ? 'border-os-ink bg-os-ink text-os-bg' : 'border-os-line'}`}>{on && <Icon.Check size={18} />}</span>;
}

function Choice({ selected, title, text, onClick }: { selected: boolean; title: string; text?: string; onClick: () => void }) {
  return (
    <button onClick={onClick} aria-pressed={selected} className={`flex w-full items-center gap-4 rounded-[1.4rem] border-[3px] bg-os-surface px-5 py-4 text-left transition-colors ${selected ? 'border-os-ink' : 'border-transparent'}`}>
      <Dot on={selected} />
      <span>
        <span className="block text-[1.3rem] font-semibold leading-tight">{title}</span>
        {text && <span className="mt-0.5 block text-[1.1rem] leading-snug text-os-muted">{text}</span>}
      </span>
    </button>
  );
}

/** What is said on each page of the welcome. */
const WELCOME = {
  from: ['Welcome to Fretward. I will talk you through it, so that your eyes can stay on your hands.', 'First, where are you starting from?'],
  chords: 'Which of these can you play? Touch the ones you know.',
  read: 'Can you read this from your chair? Stand the iPad in front of you, and sit back as you will with the guitar.',
};

/** The microphone, and a first strum heard. */
function Hearing() {
  const { status, start, ask } = useListening(true);
  const [strums, setStrums] = useState(0);
  useEffect(() => strikeBus.subscribe(() => setStrums((n) => n + 1)), []);
  const level = Math.max(0, Math.min(1, (status.level + 70) / 55));
  if (ask)
    return (
      <div className="rounded-3xl bg-os-surface p-6">
        <p className="text-[1.1rem] leading-relaxed text-os-muted">
          {status.state === 'denied'
            ? "The microphone is switched off for this app. You can turn it on in the iPad's Settings, under Privacy and Security, Microphone. Until then the app can still teach and play for you, but cannot hear you."
            : status.state === 'error'
              ? `The microphone could not start. ${status.error ?? ''}`
              : 'The iPad will ask whether the app may use the microphone. It only listens while you play, and nothing you play leaves the iPad.'}
        </p>
        {status.state !== 'denied' && (
          <Button className="mt-4" onClick={start} icon={<Icon.Mic size={18} />}>
            {status.state === 'starting' ? 'Starting' : 'Let it listen'}
          </Button>
        )}
      </div>
    );
  return (
    <div className="space-y-5">
      <Said line={strums > 0 ? 'I can hear you. You are ready to start.' : "Now take your guitar, and have the iPad about an arm's length away. Strum all six strings once, any way you like."} />
      <div className="rounded-3xl bg-os-surface p-6">
        <div className="flex items-center gap-4">
          <span className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-full ${strums > 0 ? 'os-pop bg-os-ok text-white' : 'bg-os-raised text-os-muted'}`}>
            {strums > 0 ? <Icon.Check size={28} /> : <Icon.Mic size={26} />}
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[1.2rem] font-semibold">{strums > 0 ? 'Heard you' : 'Strum all six strings once'}</div>
            <div className="text-os-muted">{strums > 0 ? 'The app can hear your guitar. You can strum again, or carry on.' : 'Any way you like. It does not need to be a chord.'}</div>
          </div>
        </div>
        <div className="mt-5 h-3 overflow-hidden rounded-full bg-os-raised" aria-hidden>
          <div className="h-full rounded-full bg-os-accent transition-[width] duration-100" style={{ width: `${Math.round(level * 100)}%` }} />
        </div>
      </div>
      <div className="rounded-3xl bg-os-surface p-6">
        <div className="text-[1.15rem] font-semibold">Is the iPad loud enough?</div>
        <p className="mb-4 mt-1 text-os-muted">The app plays examples for you to copy, and a click to play along with. Hear each one now, and turn the iPad up until it is easy to hear from your chair.</p>
        <SoundCheck />
      </div>
    </div>
  );
}

/**
 * The first minutes. A guitar to strum on the glass comes before any
 * question, then three short ones, and then the first session itself. How
 * long and at what time of day they mean to play is asked when they have
 * played, and know what they are answering.
 */
export default function Onboarding({ onDone }: { onDone: () => void }) {
  const profile = useGuitar((s) => s.profile);
  const settings = useGuitar((s) => s.settings);
  const setProfile = useGuitar((s) => s.setProfile);
  const setSettings = useGuitar((s) => s.setSettings);
  const [step, setStep] = useState(0);
  const [glass, setGlass] = useState<GlassStage>('new');
  const [strums, setStrums] = useState(0);
  // The chords someone who has played before says they can play.
  const [chords, setChords] = useState<string[]>([]);
  const played = profile.experience !== 'new';
  const skipLesson = useGuitar((s) => s.skipLesson);
  const pages: Array<'glass' | 'from' | 'chords' | 'read' | 'hear'> = played ? ['glass', 'from', 'chords', 'read', 'hear'] : ['glass', 'from', 'read', 'hear'];
  const page = pages[Math.min(step, pages.length - 1)];
  const last = pages.length - 1;
  const size = textSizeOf(settings);
  const onGlass = useCallback((s: GlassStage, n: number) => {
    setGlass(s);
    setStrums(n);
  }, []);

  const next = () => {
    void guitar.unlock();
    setStep((s) => Math.min(last, s + 1));
  };
  const finish = () => {
    if (played) lessonsKnown(chords).forEach(skipLesson);
    setProfile({ onboarded: true, planAsked: false });
    onDone();
  };

  if (page === 'glass') {
    const line =
      glass === 'band'
        ? 'That is a band, and you are the guitar.'
        : glass === 'over'
          ? 'Now with a guitar in your hands.'
          : strums === 0
            ? 'Run a finger down the strings.'
            : strums < 3
              ? 'And again. Each strum is the next chord.'
              : 'Keep going, and keep it steady.';
    return (
      <div className="absolute inset-0 z-50 text-[#F7EFDD]">
        <GlassGuitar onStage={onGlass} />
        <div className="pointer-events-none absolute inset-x-0 top-0 os-safe-top">
          <h1 className="os-poster px-10 pt-8" style={{ fontSize: 'clamp(5.4rem, 15vw, 10.5rem)' }}>
            Fretward
          </h1>
          <p key={line} className="os-fade-up mt-2 px-10 text-[1.8rem] font-semibold leading-tight" aria-live="polite">
            {line}
          </p>
        </div>
        <div className="absolute bottom-0 right-0 os-safe-bottom">
          <button onClick={next} className={`m-8 flex h-[5.4rem] items-center rounded-full bg-[#F7EFDD] px-12 text-[1.8rem] font-bold text-[#1C1D1B] shadow-2xl active:opacity-80 ${glass === 'band' || glass === 'over' ? 'os-pop' : ''}`}>
            Begin
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="absolute inset-0 z-50 flex flex-col bg-os-bg os-safe-top os-safe-bottom">
      {/* The voice begins here, after the first touch, with the way to quiet it beside the button from the start. */}
      {page !== 'hear' && <Said line={WELCOME[page]} />}
      <div key={step} className="os-fade-up flex min-h-0 flex-1 flex-col">
        {page === 'from' && (
          <SplitPage songId="slow-train-home" title="Where are you starting from?" text="The course is the same for everyone. It begins with what is new to you.">
            {LEVELS.map((l) => (
              <Choice key={l.value} selected={profile.experience === l.value} title={l.title} text={l.text} onClick={() => setProfile({ experience: l.value })} />
            ))}
          </SplitPage>
        )}
        {page === 'chords' && (
          <SplitPage songId="open-road" title="Which of these can you play?" text="Touch the ones you know. The course will begin with what is new to you.">
            <div className="grid grid-cols-3 gap-4">
              {ASKED.map((c) => {
                const on = chords.includes(c);
                return (
                  <button
                    key={c}
                    aria-pressed={on}
                    onClick={() => setChords((list) => (on ? list.filter((x) => x !== c) : [...list, c]))}
                    className={`flex flex-col items-center gap-1 rounded-[1.4rem] border-[3px] px-3 pb-2 pt-3 ${on ? 'border-os-ink bg-os-surface' : 'border-transparent bg-os-surface/70'}`}
                  >
                    <span className="flex w-full items-center justify-between pl-1">
                      <span className="os-title text-[2.2rem] leading-none">{c}</span>
                      <Dot on={on} />
                    </span>
                    <ChordDiagram chord={c} width={128} name={false} letters={false} />
                  </button>
                );
              })}
            </div>
          </SplitPage>
        )}
        {page === 'read' && (
          <SplitPage songId="headlights" title="Can you read this from your chair?" text="Stand the iPad in front of you, and sit back as you will with the guitar.">
            {SIZES.map((o) => (
              <button
                key={o.value}
                onClick={() => setSettings({ textSize: o.value })}
                aria-pressed={size === o.value}
                className={`flex w-full items-center gap-4 rounded-[1.4rem] border-[3px] px-5 py-4 text-left transition-colors ${size === o.value ? 'border-os-ink bg-os-surface' : 'border-transparent bg-os-surface'}`}
              >
                <Dot on={size === o.value} />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold leading-tight" style={{ fontSize: o.px * 1.6 }}>
                    Strum once on each beat.
                  </span>
                  <span className="block text-os-muted" style={{ fontSize: 16 }}>
                    {o.title}
                  </span>
                </span>
              </button>
            ))}
            {canSpeak() && (
              <div className="mt-2 flex items-center justify-between gap-4 rounded-[1.4rem] bg-os-surface px-5 py-4">
                <div>
                  <div className="text-[1.15rem] font-semibold">Read the lessons aloud</div>
                  <div className="text-[1.05rem] text-os-muted">So your eyes can stay on your hands. A button at the top of every lesson turns it on and off.</div>
                </div>
                <Toggle
                  label="Read the lessons aloud"
                  value={settings.speak === true}
                  onChange={(v) => {
                    setSettings({ speak: v });
                    if (v) speak(SAMPLE);
                    else stopSpeaking();
                  }}
                />
              </div>
            )}
          </SplitPage>
        )}
        {page === 'hear' && (
          <SplitPage songId="over-to-the-light" title="Let it hear you" text="Take your guitar, and have the iPad about an arm's length away.">
            <Hearing />
          </SplitPage>
        )}
      </div>
      <div className="flex shrink-0 items-center justify-between px-8 pb-7 pt-4">
        <Button variant="ghost" size="lg" onClick={() => setStep((s) => s - 1)}>
          Back
        </Button>
        <div className="flex items-center gap-4">
          <VoiceButton className="bg-os-surface" />
          <Button size="xl" onClick={step < last ? next : finish} className="min-w-[15rem]">
            {step < last ? 'Continue' : 'Start playing'}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Asked once the first session is behind them: how long, when, and where the guitar will live. */
export function PlanAhead({ onDone }: { onDone: () => void }) {
  const profile = useGuitar((s) => s.profile);
  const settings = useGuitar((s) => s.settings);
  const setProfile = useGuitar((s) => s.setProfile);
  const setSettings = useGuitar((s) => s.setSettings);
  const native = isNative();
  const finish = () => {
    if (native && settings.reminder && profile.playAt) {
      const [h, m] = profile.playAt.split(':').map(Number);
      setReminder(true, h, m, true, 'A few minutes with your guitar? Your session is ready.');
    }
    setProfile({ planAsked: true });
    onDone();
  };
  return (
    <div className="absolute inset-0 z-50 flex flex-col bg-os-bg os-safe-top os-safe-bottom">
      <SplitPage songId="porch-swing" title="When will you play tomorrow?" text="People who pick a time and a place keep going far more often than those who wait to feel like it.">
        <div className="grid grid-cols-2 gap-3">
          {TIMES.map((t) => (
            <Choice key={t.value} selected={profile.playAt === t.value} title={t.title} onClick={() => setProfile({ playAt: t.value })} />
          ))}
        </div>
        <label className="flex items-center justify-between gap-4 rounded-[1.4rem] bg-os-surface px-5 py-3">
          <span className="text-[1.15rem] font-semibold">Or choose a time</span>
          <input type="time" value={profile.playAt ?? ''} onChange={(e) => setProfile({ playAt: e.target.value || null })} className="h-12 rounded-2xl border border-os-line bg-os-bg px-3 text-[1.1rem]" />
        </label>
        {native && (
          <div className="flex items-center justify-between gap-4 rounded-[1.4rem] bg-os-surface px-5 py-4">
            <div>
              <div className="text-[1.15rem] font-semibold">Remind me then</div>
              <div className="text-[1.05rem] text-os-muted">Only on days you have not played yet.</div>
            </div>
            <Toggle
              label="Remind me"
              value={settings.reminder}
              onChange={(v) => {
                setSettings({ reminder: v });
                if (v && !profile.playAt) setProfile({ playAt: '19:30' });
              }}
            />
          </div>
        )}
        <div>
          <h3 className="os-title mb-2 mt-2 text-[1.5rem]">For how many minutes?</h3>
          <div className="flex flex-wrap gap-2">
            {MINUTES.map((m) => (
              <button
                key={m}
                onClick={() => setProfile({ minutes: m })}
                aria-label={`${m} minutes`}
                aria-pressed={profile.minutes === m}
                className={`h-14 min-w-[5rem] rounded-full px-6 text-[1.25rem] font-semibold tabular-nums ${profile.minutes === m ? 'bg-os-ink text-os-bg' : 'bg-os-surface'}`}
              >
                {m}
              </button>
            ))}
          </div>
          <p className="mt-2 text-[1.05rem] text-os-muted">A little on most days does more than a lot now and then.</p>
        </div>
        <div>
          <h3 className="os-title mb-2 mt-2 text-[1.5rem]">Where will the guitar live?</h3>
          <div className="flex flex-wrap gap-2">
            {[
              { out: true, label: 'Out, where I can see it' },
              { out: false, label: 'In its case' },
            ].map((o) => (
              <button key={o.label} onClick={() => setProfile({ guitarOut: o.out })} aria-pressed={profile.guitarOut === o.out} className={`h-14 rounded-full px-6 text-[1.15rem] font-semibold ${profile.guitarOut === o.out ? 'bg-os-ink text-os-bg' : 'bg-os-surface'}`}>
                {o.label}
              </button>
            ))}
          </div>
        </div>
      </SplitPage>
      <div className="flex shrink-0 justify-end px-8 pb-7 pt-4">
        <Button size="xl" onClick={finish} className="min-w-[15rem]">
          {profile.playAt ? 'See you then' : 'Not sure yet'}
        </Button>
      </div>
    </div>
  );
}

/** Shown once to whoever comes from an earlier version: what the app can do now that it could not before. */
export function WhatsNew({ onDone }: { onDone: () => void }) {
  const speaks = useGuitar((s) => s.settings.speak === true);
  const setProfile = useGuitar((s) => s.setProfile);
  const setSettings = useGuitar((s) => s.setSettings);
  const rows: Array<{ icon: ReactNode; title: string; text: string }> = [
    { icon: <Icon.Record size={28} />, title: 'Any song you own', text: 'Choose a recording from Files, and the app works out its chords and teaches you to play along with it.' },
    { icon: <Icon.Guitar size={28} />, title: 'A real band', text: 'Recorded drums and bass in every song. Or open the Jam, strum any chords you like, and they join in.' },
    { icon: <Icon.Hand size={28} />, title: 'Smaller chords', text: 'Any chord that is too much for tonight has a small one beside it, with a finger or two.' },
    { icon: <Icon.Steps size={28} />, title: 'The course goes on', text: 'Four roads after the first stages, from the sound of the records to a guitar on its own.' },
  ];
  return (
    <div className="absolute inset-0 z-50 flex flex-col bg-os-bg os-safe-top os-safe-bottom">
      <SplitPage songId="open-road" title="A lot is new" text="Everything you have learned is as you left it.">
        {canSpeak() && (
          <div className="flex items-center gap-5 rounded-[1.4rem] bg-os-surface px-5 py-4">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-os-accent text-white">
              <Icon.Volume size={28} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[1.3rem] font-semibold leading-tight">It can talk you through it</div>
              <div className="mt-0.5 text-[1.1rem] leading-snug text-os-muted">A voice says what to do and how it went, so your eyes can stay on your hands.{speaks ? '' : ' Turn it on to hear it.'}</div>
            </div>
            <Toggle
              label="Read the lessons aloud"
              value={speaks}
              onChange={(v) => {
                setSettings({ speak: v });
                if (v) speak(SAMPLE);
                else stopSpeaking();
              }}
            />
          </div>
        )}
        {rows.map((r) => (
          <div key={r.title} className="flex items-center gap-5 px-5 py-1">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-os-raised">{r.icon}</span>
            <div className="min-w-0">
              <div className="text-[1.3rem] font-semibold leading-tight">{r.title}</div>
              <div className="mt-0.5 text-[1.1rem] leading-snug text-os-muted">{r.text}</div>
            </div>
          </div>
        ))}
      </SplitPage>
      <div className="flex shrink-0 justify-end px-8 pb-7 pt-4">
        <Button
          size="xl"
          onClick={() => {
            stopSpeaking();
            setProfile({ news: NEWS });
            onDone();
          }}
          className="min-w-[15rem]"
        >
          Continue
        </Button>
      </div>
    </div>
  );
}
