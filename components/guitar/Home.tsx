'use client';

/**
 * The front page: a poster for what is on today.
 *
 * Every day leads to a song, and its sleeve, its title and its colours fill
 * the page the way a bill does outside a concert hall. The parts of the
 * session are the names on the bill, and one large button starts it. Under
 * the poster are the ways to just play, with no plan at all.
 */

import { useMemo, type ReactNode } from 'react';
import { chordsKnown, getLesson, hasSong, lessonUnlocked, getSong, songChords } from '@/lib/guitar/content/catalog';
import { TIPS } from '@/lib/guitar/content/method';
import { SHORT_SESSION, planDay, planMinutes, sessionLeft, type Block } from '@/lib/guitar/learn/planner';
import { billOf } from '@/lib/guitar/learn/concert';
import { oneChord, setWords, songbook } from '@/lib/guitar/learn/songbook';
import { daysAway, daysThisWeek, useGuitar } from '@/lib/guitar/learn/store';
import { ConcertCard } from './Concert';
import { useToday } from './hooks';
import type { Activity, View } from './Screens';
import { Players } from './Players';
import { Poster, PosterTitle } from './Poster';
import { Sleeve, inksOf, lampsOf } from './Sleeve';
import { SongChoice } from './Songbook';
import { Icon } from './ui';

const word = (n: number) => ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'][n] ?? String(n);

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

/** The song a session leads to: the one its lesson ends with, or the one being learned, or the first of the set. */
export function headline(blocks: Block[], from = 0): string {
  const left = blocks.slice(from);
  const night = left.find((b) => b.kind === 'concert');
  if (night?.kind === 'concert') return night.set[0] ?? night.id;
  for (const b of left) {
    if (b.kind !== 'lesson') continue;
    const l = getLesson(b.id);
    const band = l.steps.find((s) => s.kind === 'band');
    const id = band?.kind === 'band' ? band.music.song : l.songs?.[l.songs.length - 1];
    if (id && hasSong(id)) return id;
  }
  const song = left.find((b) => b.kind === 'song') ?? left.find((b) => b.kind === 'band');
  if (song && song.kind === 'band') return song.set?.[0] ?? song.id;
  return song?.kind === 'song' ? song.id : 'first-light';
}

/** What one part of a session opens. */
export function opens(b: Block): Activity {
  switch (b.kind) {
    case 'tune':
      return { kind: 'tune' };
    case 'lesson':
      return { kind: 'lesson', id: b.id };
    case 'song':
      return { kind: 'song', id: b.id, minutes: b.minutes };
    case 'band':
      return { kind: 'band', id: b.id, set: b.set };
    case 'jam':
      return { kind: 'jam', start: 'listen' };
    case 'concert':
      return { kind: 'concert', set: b.set };
    default:
      return { kind: 'drill', id: b.id };
  }
}

/** A way to just play, with no plan. */
function Tile({ title, text, art, onClick, stage }: { title: string; text: string; art: ReactNode; onClick: () => void; /** Drawn with the lights down. */ stage?: boolean }) {
  return (
    <button onClick={onClick} className={`relative flex h-[9.4rem] items-stretch overflow-hidden rounded-[1.6rem] text-left portrait:h-[15.5rem] portrait:flex-col ${stage ? 'os-stage ring-1 ring-inset ring-white/10 active:opacity-90' : 'bg-os-surface active:bg-os-raised'}`} style={stage ? lampsOf('open-road') : undefined}>
      <span className="flex min-w-0 flex-1 flex-col justify-between gap-2 py-5 pl-5 pr-2 portrait:justify-start portrait:pr-4">
        <span className="os-title block whitespace-nowrap text-[1.75rem] leading-none">{title}</span>
        <span className="block text-[1.05rem] leading-snug text-os-muted">{text}</span>
      </span>
      <span className="relative w-[40%] shrink-0 overflow-hidden portrait:h-[7rem] portrait:w-full">{art}</span>
    </button>
  );
}

export function TodayScreen({ onStart, onGo }: { onStart: (a: Activity) => void; onGo: (v: View) => void }) {
  const today = useToday();
  const profile = useGuitar((s) => s.profile);
  const lessons = useGuitar((s) => s.lessons);
  const songs = useGuitar((s) => s.songs);
  const cards = useGuitar((s) => s.cards);
  const days = useGuitar((s) => s.days);
  const drills = useGuitar((s) => s.drills);
  const picked = useGuitar((s) => s.picked);
  const plays = useGuitar((s) => s.plays);
  const speeds = useGuitar((s) => s.speeds);
  const mySongs = useGuitar((s) => s.mySongs);
  const concert = useGuitar((s) => s.concert);
  const sessionDoneOn = useGuitar((s) => s.sessionDoneOn);
  const sessionAt = useGuitar((s) => s.sessionAt);
  const doneToday = sessionDoneOn === today;
  const isDone = (id: string) => lessons[id]?.done === true;
  // A session begun earlier today and left part way is carried on from where it stopped.
  const resume = doneToday ? null : sessionLeft(sessionAt, today, isDone);
  // The plan is made again when the day changes, as when the iPad has sat overnight with the app open.
  const { day, quick } = useMemo(() => {
    const input = { minutes: profile.minutes, lessons, songs, cards, days, drills, picked, plays, speeds, concert, now: new Date(today + 'T12:00:00') };
    return { day: planDay({ ...input, again: doneToday }), quick: planDay({ ...input, short: true }) };
  }, [profile.minutes, lessons, songs, cards, days, drills, picked, plays, speeds, concert, doneToday, today]);
  // It is shown as it was begun, so the poster and the button speak of the same parts.
  const plan = resume ? resume.blocks : day.blocks;
  const nextPart = resume ? resume.index : 0;
  const toGo = planMinutes(plan.slice(nextPart));
  const week = daysThisWeek(days);
  const played = week.filter(Boolean).length;
  const away = daysAway(days);
  const firstTime = Object.keys(lessons).length === 0 && Object.keys(days).length === 0;
  const tip = TIPS[Math.floor(new Date(today + 'T12:00:00').getTime() / 86400000) % TIPS.length];
  const upNext = day.upNext;
  const offerLesson = upNext !== undefined && day.held !== null && !firstTime;
  const tonight = !doneToday && plan.some((b) => b.kind === 'concert');
  // A day with no time in it still has five minutes, and five minutes are worth having.
  const inBrief = !doneToday && !resume && !firstTime && !tonight && profile.minutes > SHORT_SESSION && toGo > SHORT_SESSION + 1 && quick.blocks.length > 0;
  const session: Activity = resume ? { kind: 'session', blocks: resume.blocks, from: resume.index, opened: resume.opened } : { kind: 'session', blocks: plan };

  const songId = headline(plan, nextPart);
  const song = getSong(songId);
  const [paper, ink] = inksOf(songId);

  // The songs they can play with the band, the ones left longest first.
  const few = useMemo(() => {
    const known = chordsKnown((id) => lessons[id]?.done === true);
    const book = songbook({ known, lessons, songs, plays, speeds, picked, twentyIn: profile.twentyIn });
    const rested = book.set.filter((s) => s.kind === 'strum').map((s) => s.id).reverse();
    return [...rested.filter((id) => !oneChord(id)), ...rested.filter(oneChord)].slice(0, 3);
  }, [lessons, songs, plays, speeds, picked, profile.twentyIn, mySongs]); // eslint-disable-line react-hooks/exhaustive-deps

  const line = doneToday
    ? 'That was today. Rest is part of learning, and there is more here if you want it.'
    : tonight
      ? `${concert?.name || 'Your concert'}. ${setWords(billOf(concert))}. Tune up now, or come back when they are all sitting down.`
      : firstTime
      ? `Your first session. In a few minutes you will be playing this one with a band.`
      : resume
        ? `Begun earlier today, with about ${toGo} ${toGo === 1 ? 'minute' : 'minutes'} to go.`
        : away !== null && away >= 2
          ? `Welcome back. It has been ${word(away)} days, and what you learned is still there.`
          : `${song.kind === 'strum' ? `${songChords(songId).join(', ')}, with the band.` : (song.about ?? song.origin)}`;
  const label = doneToday ? 'Play some more' : tonight ? 'To the stage' : resume ? 'Carry on' : firstTime ? 'Begin' : 'Start session';

  return (
    <div className="os-scroll h-full">
      <Poster
        songId={songId}
        className="min-h-[64vh] portrait:min-h-[60vh]"
        top={
          <span className="flex items-center gap-4">
            {greeting()}
            <span className="opacity-75">{new Date(today + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</span>
          </span>
        }
        bottom={
          <>
            {/* The bill: each part of the session, to be opened on its own by whoever wants just that one. */}
            <ol className="flex flex-wrap gap-2" aria-label="The parts of this session">
              {plan.map((b, i) => {
                const behind = i < nextPart;
                const done = behind && !b.skipped;
                const waits = !behind && b.kind === 'lesson' && !lessonUnlocked(b.id, isDone);
                return (
                  <li key={`${b.kind}-${b.id}-${i}`}>
                    <button
                      disabled={waits}
                      // The part the session is at carries the session on.
                      onClick={() => onStart(resume && i === nextPart ? session : opens(b))}
                      aria-label={`Part ${i + 1}, ${b.title}, ${done ? 'done' : behind ? 'skipped' : `${b.minutes} ${b.minutes === 1 ? 'minute' : 'minutes'}`}`}
                      className={`flex h-11 items-center gap-2 rounded-full border-2 px-4 text-[1.05rem] font-semibold ${behind && !done ? 'opacity-55' : ''}`}
                      style={done ? { background: ink, color: paper, borderColor: ink } : { background: paper, borderColor: ink }}
                    >
                      {done && <Icon.Check size={18} />}
                      {b.title}
                    </button>
                  </li>
                );
              })}
            </ol>
            <div className="mt-4 flex flex-wrap items-center gap-x-7 gap-y-3">
              {plan.length > 0 && (
                <button onClick={() => onStart(session)} className="flex h-[5rem] items-center gap-4 rounded-full pl-8 pr-9 text-[1.65rem] font-bold active:opacity-80" style={{ background: ink, color: paper }}>
                  <Icon.Play size={28} />
                  {label}
                  <span className="ml-1 border-l-2 pl-5 text-[1.25rem] font-semibold tabular-nums" style={{ borderColor: paper }}>
                    {toGo} min
                  </span>
                </button>
              )}
              {inBrief && (
                <button onClick={() => onStart({ kind: 'session', blocks: quick.blocks })} className="min-h-[3.5rem] text-[1.2rem] font-semibold underline decoration-2 underline-offset-[6px] active:opacity-60">
                  Only five minutes?
                </button>
              )}
            </div>
          </>
        }
      >
        <PosterTitle>{tonight ? 'Tonight' : song.title}</PosterTitle>
        <p className="mt-3 text-[1.3rem] font-medium leading-snug">{line}</p>
      </Poster>

      <div className="px-7 pb-14 pt-5">
        <div className="mb-3 flex items-center justify-between gap-4">
          <h2 className="os-title text-[1.6rem]">Or just play</h2>
          <div className="flex items-center gap-2" role="img" aria-label={`Played on ${word(played)} of the last seven days`}>
            <span className="mr-1 text-[1.05rem] text-os-muted">This week</span>
            {week.map((p, i) => (
              <span key={i} className={`h-4 w-4 rounded-full ${p ? 'bg-os-ok' : i === 6 ? 'border-2 border-os-faint' : 'bg-os-line'}`} />
            ))}
          </div>
        </div>
        <div className="grid grid-cols-3 gap-4">
          <Tile stage title="Jam" text="Strum a few chords, and a band joins in." onClick={() => onGo('jam')} art={<Players songId="open-road" playing={false} you={false} lights="up" className="absolute -bottom-1 -left-2 h-[86%] w-auto max-w-none portrait:left-2 portrait:h-full" />} />
          <Tile
            title={few.length > 1 ? 'Your set' : few.length === 1 ? 'Your song' : 'Pick a song'}
            text={few.length > 0 ? `${setWords(few)}.` : 'See what you can play already.'}
            onClick={() => (few.length > 0 ? onStart({ kind: 'band', id: few[0], set: few.length > 1 ? few : undefined }) : onGo('songs'))}
            art={
              <span className="absolute left-5 top-1/2 block h-20 w-20 -translate-y-1/2 portrait:left-1/2 portrait:h-24 portrait:w-24 portrait:-ml-12 portrait:top-[42%]">
                {(few.length > 0 ? few : ['headlights', 'slow-train-home', 'first-light']).map((id, i, all) => (
                  <Sleeve key={id} song={id} className="!absolute left-0 top-0 w-full" round="rounded-lg" style={{ transform: `translate(${(i - (all.length - 1) / 2) * 22}px, ${(i - (all.length - 1) / 2) * 5}px) rotate(${(i - (all.length - 1) / 2) * 9}deg)` }} />
                ))}
              </span>
            }
          />
          <Tile title="Bring a song" text="Play it a record. It writes out the chords." onClick={() => onStart({ kind: 'bring' })} art={<Sleeve song={song} disc className="!absolute left-1 top-1/2 w-24 -translate-y-1/2 portrait:left-1/2 portrait:-ml-14 portrait:top-[42%]" round="rounded-lg" />} />
        </div>

        <div className="mt-5 grid items-start gap-4 landscape:grid-cols-2">
          {!tonight && <ConcertCard onStart={onStart} />}
          {offerLesson && upNext && (
            <div className="flex items-center justify-between gap-5 rounded-[1.6rem] bg-os-surface p-6">
              <div className="min-w-0">
                <div className="os-title text-[1.5rem] leading-tight">{getLesson(upNext).title}</div>
                <p className="mt-1 text-[1.05rem] leading-snug text-os-muted">
                  {day.held === 'concert' ? 'The next lesson waits until after your concert, unless you want it now.' : day.held === 'songs' ? `The next lesson is ready. You have ${word(day.waiting.length)} songs under way, so today is for them, unless you want it now.` : 'The next lesson. It comes tomorrow, or now if you want it.'}
                </p>
              </div>
              <button onClick={() => onStart({ kind: 'lesson', id: upNext })} className="h-14 shrink-0 rounded-full bg-os-raised px-6 text-[1.1rem] font-semibold active:opacity-80">
                Take it now
              </button>
            </div>
          )}
          {!firstTime && <SongChoice onSeeAll={() => onGo('songs')} />}
          <p className="rounded-[1.6rem] px-2 py-3 text-[1.1rem] leading-relaxed text-os-muted">{tip}</p>
        </div>
      </div>
    </div>
  );
}
