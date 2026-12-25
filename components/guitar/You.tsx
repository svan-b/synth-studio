'use client';

/**
 * What the learner has done, and how far their hands have come.
 *
 * At the top is a sleeve of their own. Every day they play prints one more
 * tile of it, and sixteen days fill it. A day missed takes nothing away, so
 * there is no streak to lose, only the next tile to come back for.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { allSongs, chordsKnown, getSong, hasSong } from '@/lib/guitar/content/catalog';
import { quicker, type Quicker } from '@/lib/guitar/learn/hands';
import { milestones } from '@/lib/guitar/learn/milestones';
import { inSet } from '@/lib/guitar/learn/songbook';
import { daysPlayed, totalMinutes, useGuitar } from '@/lib/guitar/learn/store';
import { exportTake, loadTake, playTake } from '@/lib/guitar/learn/takes';
import { isSmall } from '@/lib/guitar/music/chords';
import { PastConcerts } from './Concert';
import type { View } from './Screens';
import { PrintedSleeve, SLEEVE_TILES, Sleeve } from './Sleeve';
import { Button, Icon } from './ui';

function dayText(day: string): string {
  return new Date(day + 'T12:00:00').toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
}

function RecordingRow({ songId, label, rec }: { songId: string; label: string; rec: { on: string; key: string; seconds: number } }) {
  const [playing, setPlaying] = useState(false);
  // Progress restored from a backup knows of recordings that stayed behind on the other iPad.
  const [lost, setLost] = useState(false);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  const toggle = async () => {
    if (playing) {
      stop.current?.();
      setPlaying(false);
      return;
    }
    const blob = await loadTake(rec.key);
    if (!blob) {
      setLost(true);
      return;
    }
    setPlaying(true);
    stop.current = playTake(blob, () => setPlaying(false));
  };
  const share = async () => {
    const blob = await loadTake(rec.key);
    if (!blob) setLost(true);
    else void exportTake(getSong(songId).title, `${label.toLowerCase()}, ${rec.on}`, blob, true);
  };
  return (
    <div className="flex items-center gap-3 py-2">
      <Button size="sm" variant="soft" disabled={lost} onClick={() => void toggle()} icon={playing ? <Icon.Stop size={14} /> : <Icon.Play size={14} />}>
        {playing ? 'Stop' : 'Play'}
      </Button>
      <div className="min-w-0 flex-1">
        <div className="font-medium">{label}</div>
        <div className="text-[1.05rem] text-os-muted">{lost ? `${dayText(rec.on)}. The recording is not on this iPad.` : dayText(rec.on)}</div>
      </div>
      <Button size="sm" variant="ghost" disabled={lost} onClick={() => void share()} icon={<Icon.Share size={16} />}>
        Share
      </Button>
    </div>
  );
}


/** Which of their own sleeves the learner is on, and how many of its tiles are printed. */
export function ownSleeve(days: number): { id: string; volume: number; tiles: number } {
  const volume = days === 0 ? 1 : Math.ceil(days / SLEEVE_TILES);
  return { id: `volume-${volume}`, volume, tiles: days - (volume - 1) * SLEEVE_TILES };
}

const seconds = (s: number) => (s >= 9.95 ? String(Math.round(s)) : s.toFixed(1));

/** One change, and the line it has taken from the first day to now. */
function Line({ q }: { q: Quicker }) {
  const W = 260;
  const H = 56;
  const top = Math.max(...q.line.map((p) => p[1]));
  const x = (i: number) => 6 + (i / Math.max(1, q.line.length - 1)) * (W - 12);
  const y = (s: number) => 6 + (1 - s / top) * (H - 12);
  const named = (c: string, small: boolean, shape: string | undefined) => (shape?.startsWith('barre') ? `barre ${c}` : shape === 'big' ? `big ${c}` : small && !isSmall(c) ? `small ${c}` : c);
  const last = q.line.length - 1;
  return (
    <li className="flex items-center gap-6 py-4">
      <span className="os-title w-40 shrink-0 text-[1.7rem] leading-none">
        {named(q.from, q.small[0], q.shape[0])} and {named(q.to, q.small[1], q.shape[1])}
      </span>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-14 min-w-0 flex-1" preserveAspectRatio="none" aria-hidden>
        <path d={`M${x(0)} ${H}L${q.line.map((p, i) => `${x(i).toFixed(1)} ${y(p[1]).toFixed(1)}`).join('L')}L${x(last)} ${H}Z`} fill="rgb(var(--os-accent))" fillOpacity="0.14" />
        <path d={`M${q.line.map((p, i) => `${x(i).toFixed(1)} ${y(p[1]).toFixed(1)}`).join('L')}`} fill="none" stroke="rgb(var(--os-accent))" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        <path d={`M${x(last)} ${y(q.line[last][1])}h0.01`} stroke="rgb(var(--os-ink))" strokeWidth="13" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <span className="w-56 shrink-0 text-right text-[1.1rem] leading-snug text-os-muted">
        <span className="os-title text-[1.7rem] text-os-ink">{seconds(q.now)}</span> seconds
        <span className="block">It was {seconds(q.was)} at first</span>
      </span>
    </li>
  );
}

function Heading({ title, text }: { title: string; text?: string }) {
  return (
    <div className="mb-3 mt-11">
      <h2 className="os-title text-[1.8rem] leading-tight">{title}</h2>
      {text && <p className="mt-0.5 text-[1.1rem] text-os-muted">{text}</p>}
    </div>
  );
}

export function YouScreen({ onGo }: { onGo: (v: View) => void }) {
  const profile = useGuitar((s) => s.profile);
  const lessons = useGuitar((s) => s.lessons);
  const songs = useGuitar((s) => s.songs);
  const plays = useGuitar((s) => s.plays);
  const speeds = useGuitar((s) => s.speeds);
  const days = useGuitar((s) => s.days);
  const changes = useGuitar((s) => s.changes);
  const hands = useGuitar((s) => s.hands);
  const recordings = useGuitar((s) => s.recordings);
  const mySongs = useGuitar((s) => s.mySongs);
  const theirs = useMemo(() => allSongs().filter((s) => inSet(s.id, songs, plays, speeds)), [songs, plays, speeds, mySongs]); // eslint-disable-line react-hooks/exhaustive-deps
  const known = chordsKnown((id) => lessons[id]?.done === true);
  const concerts = useGuitar((s) => s.concerts);
  const firsts = useGuitar((s) => s.firsts);
  const path = useMemo(() => milestones(profile.startedOn, lessons, songs, changes, { concerts, firsts }), [changes, concerts, firsts, lessons, profile.startedOn, songs]);
  const quick = useMemo(() => quicker(hands), [hands]);
  const [allQuick, setAllQuick] = useState(false);
  const played = daysPlayed(days);
  const minutes = totalMinutes(days);
  const own = ownSleeve(played);
  const toGo = SLEEVE_TILES - own.tiles;
  const facts: Array<[string, string]> = [
    [String(played), played === 1 ? 'day played' : 'days played'],
    minutes < 120 ? [String(minutes), 'minutes at the guitar'] : [String(Math.round(minutes / 60)), 'hours at the guitar'],
    [String(known.length), known.length === 1 ? 'chord' : 'chords'],
    [String(theirs.length), theirs.length === 1 ? 'song that is yours' : 'songs that are yours'],
  ];

  return (
    <div className="os-scroll h-full">
      <div className="mx-auto w-full max-w-5xl px-7 pb-16 pt-8">
        <header className="mb-6 flex items-center justify-between gap-4">
          <h1 className="os-title text-[3.2rem] leading-none">You</h1>
          <Button variant="soft" onClick={() => onGo('settings')} icon={<Icon.Settings size={20} />}>
            Settings
          </Button>
        </header>

        <section className="grid gap-7 landscape:grid-cols-[19rem_1fr] portrait:grid-cols-[15rem_1fr]">
          <PrintedSleeve id={own.id} done={own.tiles / SLEEVE_TILES} className="w-full self-start" />
          <div className="flex flex-col justify-between gap-6">
            <div>
              <h2 className="os-title text-[1.8rem] leading-tight">Your own sleeve, volume {own.volume}</h2>
              <p className="mt-1 text-[1.15rem] leading-snug text-os-muted">
                {played === 0 ? 'Every day you play prints one more tile of it.' : toGo === 0 ? 'Finished. The next day you play starts a new one.' : `Every day you play prints one more tile. ${toGo === 1 ? 'One more day finishes it.' : `${toGo} more days finish it.`}`}
              </p>
            </div>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-5">
              {facts.map(([n, label]) => (
                <div key={label}>
                  <dd className="os-poster text-[4.2rem]">{n}</dd>
                  <dt className="mt-1 text-[1.1rem] text-os-muted">{label}</dt>
                </div>
              ))}
            </dl>
          </div>
        </section>
        {own.volume > 1 && (
          <div className="mt-6 flex flex-wrap gap-3" aria-label="Sleeves you have filled">
            {Array.from({ length: own.volume - 1 }, (_, i) => (
              <PrintedSleeve key={i} id={`volume-${i + 1}`} done={1} className="w-20 !rounded-lg !shadow-none" />
            ))}
          </div>
        )}

        {quick.length > 0 && (
          <section>
            <Heading title="Your hands are getting quicker" text="How long each change takes you, from the first time to now." />
            <ul className="divide-y divide-os-line rounded-[1.6rem] bg-os-surface px-6">
              {(allQuick ? quick : quick.slice(0, 4)).map((q) => (
                <Line key={`${q.from}${q.small[0]}|${q.to}${q.small[1]}`} q={q} />
              ))}
            </ul>
            {quick.length > 4 && !allQuick && (
              <Button variant="ghost" className="mt-2" onClick={() => setAllQuick(true)}>
                All {quick.length} changes
              </Button>
            )}
          </section>
        )}

        {theirs.length > 0 && (
          <section>
            <Heading title="Songs that are yours" />
            <div className="grid grid-cols-4 gap-4 landscape:grid-cols-6">
              {theirs.map((s) => (
                <div key={s.id}>
                  <Sleeve song={s} />
                  <div className="mt-2 text-[1.05rem] font-semibold leading-tight">{s.title}</div>
                </div>
              ))}
            </div>
          </section>
        )}

        {concerts.length > 0 && (
          <section>
            <Heading title={concerts.length === 1 ? 'Your concert' : 'Your concerts'} text="Touch a poster to send it to somebody." />
            <PastConcerts concerts={concerts} />
          </section>
        )}

        {Object.keys(recordings).length > 0 && (
          <section>
            <Heading title="Hear how far you have come" text="The first time through each learned song, kept with your latest." />
            <div className="divide-y divide-os-line rounded-[1.6rem] bg-os-surface px-6 py-2">
              {Object.entries(recordings)
                // A recording of a song this version does not have is passed over, not allowed to stop the page.
                .filter(([id]) => hasSong(id))
                .map(([id, r]) => (
                  <div key={id} className="py-3">
                    <div className="text-[1.2rem] font-semibold">{getSong(id).title}</div>
                    <RecordingRow songId={id} label="The first time" rec={r.first} />
                    {r.latest && <RecordingRow songId={id} label="Latest" rec={r.latest} />}
                  </div>
                ))}
            </div>
          </section>
        )}

        <section>
          <Heading title="The road so far" />
          <ol className="space-y-3">
            {path
              .slice()
              .reverse()
              .map((m, i) => (
                <li key={i} className="flex items-baseline gap-5">
                  <span className="w-36 shrink-0 text-[1.05rem] text-os-muted">{dayText(m.on)}</span>
                  <span className={`text-[1.15rem] ${m.kind === 'song' || m.kind === 'stage' ? 'font-semibold' : ''}`}>{m.title}</span>
                </li>
              ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
