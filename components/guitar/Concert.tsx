'use client';

/**
 * A concert of the learner's own.
 *
 * There is a day, there are three songs, and there is a poster to send to
 * whoever should come. Until the day the sessions rehearse the bill. On the
 * night the lights go down, the band plays the songs one after another, and
 * nobody asks how it felt until the applause is over.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { applaud, warmApplause } from '@/lib/guitar/audio/applause';
import { guitar } from '@/lib/guitar/audio/engine';
import { instrument } from '@/lib/guitar/audio/instrument';
import { getSong, hasSong } from '@/lib/guitar/content/catalog';
import { CONCERT_SONGS, billChoices, billOf, dayAfter, daysTo, eveningsFrom, inOrder, numberWord, readyFor, toGoWords, type Concert, type ConcertPlayed } from '@/lib/guitar/learn/concert';
import { capoWords } from '@/lib/guitar/learn/singing';
import { useGuitar } from '@/lib/guitar/learn/store';
import { shareImage } from '@/lib/guitar/learn/takes';
import BandRoom from './BandRoom';
import { BILL_H, BILL_W, billType, dayWords, drawBill, type BillWords } from './Bill';
import { useListening, useToday, useWakeLock } from './hooks';
import { stageFor } from './Players';
import type { Activity } from './Screens';
import { Sleeve, inksOf } from './Sleeve';
import { ActionBar, useSpoken } from './Stage';
import { Button, Icon, IconButton, Segmented } from './ui';

/** The poster on the screen, drawn as it will be sent. */
function BillPicture({ words, className, onCanvas }: { words: BillWords; className?: string; onCanvas?: (c: HTMLCanvasElement | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [typeReady, setTypeReady] = useState(false);
  useEffect(() => {
    let gone = false;
    void billType().then(() => {
      if (!gone) setTypeReady(true);
    });
    return () => {
      gone = true;
    };
  }, []);
  const key = JSON.stringify(words);
  useEffect(() => {
    if (ref.current) drawBill(ref.current, JSON.parse(key) as BillWords);
    onCanvas?.(ref.current);
  }, [key, onCanvas, typeReady]);
  return <canvas ref={ref} width={BILL_W} height={BILL_H} className={className} role="img" aria-label={`A poster. ${words.name}. ${words.when}. ${words.songs.map((id) => getSong(id).title).join(', ')}.`} />;
}

const HOURS = ['16:00', '18:00', '19:00', '20:00'];
const hourWords = (at: string) => new Date(2000, 0, 1, Number(at.slice(0, 2))).toLocaleTimeString(undefined, { hour: 'numeric' });

function Part({ title, text, children }: { title: string; text?: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="os-title text-[1.5rem] leading-tight">{title}</h3>
      {text && <p className="mt-0.5 text-[1.05rem] leading-snug text-os-muted">{text}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** Where a concert is put on, looked at, moved or called off. */
export function ConcertPlan({ onClose }: { onClose: () => void }) {
  const today = useToday();
  const concert = useGuitar((s) => s.concert);
  const setConcert = useGuitar((s) => s.setConcert);
  const past = useGuitar((s) => s.concerts);
  const songs = useGuitar((s) => s.songs);
  const plays = useGuitar((s) => s.plays);
  const speeds = useGuitar((s) => s.speeds);
  const kept = useMemo(() => ({ songs, plays, speeds }), [songs, plays, speeds]);
  const choices = useMemo(() => billChoices(kept).slice(0, 12), [kept]);
  const [draft, setDraft] = useState<Concert>(() => {
    const had = billOf(concert);
    const bill = had.length > 0 ? had : inOrder(choices.slice(0, CONCERT_SONGS).map((s) => s.id), kept);
    const toLearn = bill.filter((id) => readyFor(id, kept) !== 'yours').length;
    const evenings = eveningsFrom(today, toLearn);
    return concert ? { ...concert, songs: bill, on: concert.on < today ? evenings[0] : concert.on } : { on: evenings[0], at: '19:00', songs: bill, name: past[past.length - 1]?.name ?? '' };
  });
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const onCanvas = useCallback((c: HTMLCanvasElement | null) => {
    canvas.current = c;
  }, []);
  const toLearn = draft.songs.filter((id) => readyFor(id, kept) !== 'yours').length;
  const evenings = eveningsFrom(today, toLearn);
  const set = concert !== null && concert.on >= today;
  // Its day went by without it.
  const missed = concert !== null && !set;
  const changed = !concert || JSON.stringify(concert) !== JSON.stringify(draft);
  const full = draft.songs.length === CONCERT_SONGS;
  const other = !evenings.includes(draft.on);

  const toggle = (id: string) =>
    setDraft((d) => {
      if (d.songs.includes(id)) return { ...d, songs: d.songs.filter((x) => x !== id) };
      // A fourth takes the place of the one before the last, so that the bill stays at three.
      return { ...d, songs: inOrder([...d.songs.slice(-(CONCERT_SONGS - 1)), id], kept) };
    });
  const share = () => canvas.current && void shareImage(canvas.current, `${draft.name.trim() || 'A concert'}, ${dayWords(draft.on, null, false)}`);
  const words: BillWords = { name: draft.name, when: dayWords(draft.on, draft.at), songs: draft.songs };

  return (
    <div className="absolute inset-0 z-40 flex flex-col bg-os-bg os-safe-top os-safe-bottom">
      <header className="flex h-16 shrink-0 items-center gap-2 px-3">
        <IconButton label="Close" onClick={onClose} className="h-14 w-14">
          <Icon.Close size={26} />
        </IconButton>
        <div className="min-w-0 flex-1 truncate os-title text-[1.5rem]">{set ? 'Your concert' : 'Put on a concert'}</div>
      </header>
      <div className="flex min-h-0 flex-1 landscape:flex-row portrait:flex-col">
        <div className="flex shrink-0 items-center justify-center landscape:w-[42%] landscape:px-8 portrait:h-[40%] portrait:py-3">
          <BillPicture words={words} onCanvas={onCanvas} className="max-h-full rounded-2xl shadow-2xl landscape:w-full portrait:h-full" />
        </div>
        <div className="os-scroll min-h-0 min-w-0 flex-1">
          <div className="space-y-8 px-8 pb-8 pt-2">
            {!set && (
              <p className="text-[1.25rem] leading-relaxed">
                {missed ? 'The day of your concert has gone by. Choose another, and the songs are rehearsed until then.' : 'Three songs, one evening, and somebody to hear them. A date does more for playing than any exercise. From now until then your sessions rehearse the bill.'}
              </p>
            )}
            <Part title="Three songs" text={full ? 'They open with a safe one and end on the one you are surest of.' : `Choose ${CONCERT_SONGS - draft.songs.length === 1 ? 'one more' : `${CONCERT_SONGS - draft.songs.length} more`}.`}>
              <ul className="grid grid-cols-4 gap-x-4 gap-y-4 portrait:grid-cols-5">
                {choices.map((s) => {
                  const at = draft.songs.indexOf(s.id);
                  return (
                    <li key={s.id}>
                      <button onClick={() => toggle(s.id)} aria-pressed={at >= 0} className="relative block w-full text-left">
                        <Sleeve song={s} disc={false} className={`w-full ${at >= 0 ? '' : 'opacity-60'}`} round="rounded-xl" />
                        {at >= 0 && <span className="absolute -right-2 -top-2 flex h-9 w-9 items-center justify-center rounded-full border-[3px] border-os-bg bg-os-ink text-[1.1rem] font-bold text-os-bg">{at + 1}</span>}
                        <span className="mt-1.5 block text-[1.02rem] font-semibold leading-tight">{s.title}</span>
                        {readyFor(s.id, kept) !== 'yours' && <span className="block text-[0.98rem] leading-tight text-os-hint-ink">to be learned</span>}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </Part>
            <Part title="An evening" text={toLearn > 0 ? 'There is time in these to learn what is not yours yet.' : undefined}>
              <div className="flex flex-wrap gap-2.5">
                {evenings.map((day) => (
                  <button key={day} aria-pressed={draft.on === day} onClick={() => setDraft((d) => ({ ...d, on: day }))} className={`min-h-[3.5rem] rounded-full px-6 text-[1.1rem] font-semibold ${draft.on === day ? 'bg-os-ink text-os-bg' : 'bg-os-raised text-os-ink'}`}>
                    {dayWords(day, null)}
                  </button>
                ))}
                <label className={`relative flex min-h-[3.5rem] items-center rounded-full px-6 text-[1.1rem] font-semibold ${other ? 'bg-os-ink text-os-bg' : 'bg-os-raised text-os-ink'}`}>
                  {other ? dayWords(draft.on, null) : 'Another day'}
                  <input
                    type="date"
                    value={draft.on}
                    min={today}
                    max={dayAfter(today, 365)}
                    onChange={(e) => {
                      const on = e.target.value;
                      if (/^\d{4}-\d\d-\d\d$/.test(on) && on >= today) setDraft((d) => ({ ...d, on }));
                    }}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    aria-label="Another day"
                  />
                </label>
              </div>
              <div className="mt-3">
                <Segmented value={draft.at ?? ''} onChange={(at) => setDraft((d) => ({ ...d, at }))} options={HOURS.map((h) => ({ value: h, label: hourWords(h) }))} />
              </div>
            </Part>
            <Part title="The name on the poster">
              <input
                type="text"
                value={draft.name}
                maxLength={28}
                placeholder="Your name, or the name of the band"
                onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                className="h-16 w-full rounded-2xl border-2 border-os-line bg-os-surface px-5 text-[1.3rem] font-semibold outline-none focus:border-os-ink"
              />
            </Part>
            {concert && (
              <Button variant="danger" onClick={() => { setConcert(null); onClose(); }}>
                {missed ? 'No concert for now' : 'Call it off'}
              </Button>
            )}
          </div>
        </div>
      </div>
      <ActionBar
        extras={[{ label: 'Send the poster', onClick: share, icon: <Icon.Share size={22} />, disabled: !full }]}
        primary={{
          label: changed ? (set ? 'Keep the changes' : 'Put it on') : 'Done',
          disabled: !full,
          onClick: () => {
            if (changed) {
              setConcert({ ...draft, name: draft.name.trim() });
              // The first word of it is worth a moment, so the page stays, with the poster there to be sent.
              if (!set) {
                instrument.chime();
                return;
              }
            }
            onClose();
          },
        }}
      />
    </div>
  );
}

/** On the Today page: a concert to look forward to, or the thought of one. */
export function ConcertCard({ onStart }: { onStart: (a: Activity) => void }) {
  const today = useToday();
  const concert = useGuitar((s) => s.concert);
  const concerts = useGuitar((s) => s.concerts);
  const songs = useGuitar((s) => s.songs);
  const plays = useGuitar((s) => s.plays);
  const speeds = useGuitar((s) => s.speeds);
  const theirs = useMemo(() => {
    const kept = { songs, plays, speeds };
    return billChoices(kept).filter((s) => readyFor(s.id, kept) === 'yours');
  }, [songs, plays, speeds]);
  const bill = billOf(concert);
  const open = () => onStart({ kind: 'concert' });
  if (concert && bill.length > 0) {
    const days = daysTo(concert, today);
    const missed = days < 0;
    const [paper, ink] = inksOf(bill[0]);
    return (
      <button onClick={days === 0 ? () => onStart({ kind: 'concert', set: bill }) : open} className="relative flex min-h-[9.5rem] w-full items-stretch overflow-hidden rounded-[1.6rem] text-left active:opacity-85" style={{ background: paper, color: ink }}>
        <span className="flex min-w-0 flex-1 flex-col justify-between gap-3 p-6">
          <span className="os-poster block text-[2.9rem]">{missed ? 'Another evening' : toGoWords(days)}</span>
          <span className="block text-[1.1rem] font-semibold leading-snug">
            {missed ? 'The day of your concert has gone by. It only needs a new one.' : days === 0 ? `Your concert is ready when you are. ${bill.map((id) => getSong(id).title).join(', ')}.` : `Your concert, ${dayWords(concert.on, concert.at)}.`}
          </span>
        </span>
        <span className="relative w-[10.5rem] shrink-0" aria-hidden>
          {bill.map((id, i) => (
            <Sleeve key={id} song={id} disc={false} round="rounded-lg" className="!absolute left-3 top-1/2 w-[5.6rem]" style={{ transform: `translate(${i * 22}px, calc(-50% + ${(i - 1) * 9}px)) rotate(${(i - 1) * 8}deg)` }} />
          ))}
        </span>
      </button>
    );
  }
  // The thought of one, once there are songs enough, and not on the heels of the last.
  const last = concerts[concerts.length - 1];
  if (theirs.length < CONCERT_SONGS || (last && dayAfter(last.on, 14) > today)) return null;
  return (
    <div className="flex items-center justify-between gap-5 rounded-[1.6rem] bg-os-surface p-6">
      <div className="min-w-0">
        <div className="os-title text-[1.5rem] leading-tight">{concerts.length > 0 ? 'Time for another concert?' : `You have ${numberWord(theirs.length)} songs. That is a concert.`}</div>
        <p className="mt-1 text-[1.05rem] leading-snug text-os-muted">Pick an evening, and somebody to play for. There is a poster to send them.</p>
      </div>
      <Button variant="soft" size="lg" onClick={open} className="shrink-0">
        Plan it
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------- the night

/** So many songs on the bill, in words: a song of their own may have been taken away since it was printed. */
const billWords = (n: number, one: string, more: string) => (n === 1 ? one : `${numberWord(n)[0].toUpperCase()}${numberWord(n).slice(1)} ${more}`);

/** The evening itself: a door, the songs, and a bow. `onPlan` goes back to the plan of it, to choose another evening. */
export default function ConcertRoom({ set, onClose, onPlan }: { set: string[]; onClose: () => void; onPlan?: () => void }) {
  const concert = useGuitar((s) => s.concert);
  const playedConcert = useGuitar((s) => s.playedConcert);
  const capos = useGuitar((s) => s.capos);
  const bill = useMemo(() => set.filter(hasSong), [set]);
  const [at, setAt] = useState<'door' | 'on' | 'bow' | 'encore'>('door');
  const [crowd, setCrowd] = useState<'app' | 'real'>('app');
  const name = useRef(concert?.name ?? '');
  const lights = stageFor(bill[0] ?? 'first-light');
  const { status: hearing } = useListening(at === 'door');
  const counted = useRef(false);
  useWakeLock(true);
  useEffect(() => warmApplause(), []);

  // The bow: the whole room, once. The concert goes into the book the first time.
  useEffect(() => {
    if (at !== 'bow') return;
    if (!counted.current) {
      counted.current = true;
      playedConcert(bill);
    }
    if (crowd === 'real') return;
    return applaud('night');
  }, [at, bill, crowd, playedConcert]);

  const doorWords = `${capoWords(capos[bill[0]] ?? 0) ?? ''} ${billWords(bill.length, 'One song, from the first bar to the last.', 'songs, one after another.')} If a chord slips, leave it behind and catch the next one. Nobody in the room will know, and the band will not stop.`.trim();
  useSpoken(at === 'door' ? doorWords : null);

  if (at === 'on' || at === 'encore') {
    const songs = at === 'on' ? bill : bill.slice(-1);
    return <BandRoom key={at} songId={songs[0]} set={songs} concert={{ clap: crowd === 'app', onBow: () => setAt('bow') }} onClose={onClose} />;
  }

  return (
    <div className={`absolute inset-0 z-40 flex flex-col os-safe-top os-safe-bottom ${lights.className}`} style={lights.style}>
      <header className="flex h-16 shrink-0 items-center px-3">
        <IconButton label="Close" onClick={onClose} className="h-14 w-14">
          <Icon.Close size={26} />
        </IconButton>
      </header>
      {at === 'door' ? (
        <>
          <div className="flex min-h-0 flex-1 items-center gap-14 px-14 portrait:flex-col portrait:justify-center portrait:gap-10">
            <div className="min-w-0 flex-1 portrait:w-full portrait:flex-none">
              <div className="text-[1.5rem] font-semibold text-os-muted">Tonight</div>
              <h1 className="os-poster os-fade-up mt-1 text-[min(7.5rem,13vw)]">{name.current || 'One night only'}</h1>
              <p className="mt-6 max-w-xl text-[1.35rem] leading-relaxed">{doorWords}</p>
              <div className="mt-7 flex flex-wrap items-center gap-4">
                <span className="text-[1.15rem] font-semibold">Who is listening?</span>
                <Segmented
                  value={crowd}
                  onChange={setCrowd}
                  options={[
                    { value: 'app', label: 'The room in the iPad' },
                    { value: 'real', label: 'Real people' },
                  ]}
                />
              </div>
            </div>
            <ol className="shrink-0 space-y-4 landscape:w-[34%] portrait:w-full">
              {bill.map((id, i) => (
                <li key={id} className="os-fade-up flex items-center gap-5" style={{ animationDelay: `${200 + i * 160}ms` }}>
                  <Sleeve song={id} disc={false} className="w-[5.6rem]" round="rounded-xl" />
                  <span className="os-title min-w-0 text-[1.75rem] leading-tight">{getSong(id).title}</span>
                </li>
              ))}
            </ol>
          </div>
          <ActionBar extras={[{ label: 'Not yet', onClick: onClose }, onPlan && { label: 'Another evening', onClick: onPlan }]} primary={{ label: 'Walk on', onClick: () => void guitar.unlock().then(() => setAt('on')), icon: <Icon.Play size={22} />, strum: hearing.state === 'listening' }} />
        </>
      ) : (
        <>
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-7 px-10 text-center">
            <h1 className="os-poster os-fade-up text-[min(9rem,15vw)]">Take a bow</h1>
            <p className="os-fade-up max-w-2xl text-[1.5rem] leading-snug" style={{ animationDelay: '300ms' }}>
              You played a concert. {billWords(bill.length, 'One song', 'songs')} with a band, from the first bar to the last. Not many people who own a guitar can say that.
            </p>
            <div className="os-fade-up flex gap-5" style={{ animationDelay: '600ms' }}>
              {bill.map((id, i) => (
                <Sleeve key={id} song={id} disc={false} className="w-[8.5rem]" round="rounded-2xl" style={{ transform: `rotate(${(i - 1) * 4}deg)` }} />
              ))}
            </div>
          </div>
          <ActionBar extras={[{ label: 'An encore', onClick: () => setAt('encore') }]} primary={{ label: 'Good night', onClick: onClose }} />
        </>
      )}
    </div>
  );
}

/** The concerts they have played, each with its poster to keep or to send. */
export function PastConcerts({ concerts }: { concerts: ConcertPlayed[] }) {
  return (
    <ul className="flex flex-wrap gap-5">
      {concerts
        .slice()
        .reverse()
        .map((c) => (
          <li key={c.on}>
            <PastBill concert={c} />
          </li>
        ))}
    </ul>
  );
}

function PastBill({ concert }: { concert: ConcertPlayed }) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const onCanvas = useCallback((c: HTMLCanvasElement | null) => {
    canvas.current = c;
  }, []);
  const songs = concert.songs.filter(hasSong);
  if (songs.length === 0) return null;
  return (
    <button onClick={() => canvas.current && void shareImage(canvas.current, `${concert.name || 'A concert'}, ${dayWords(concert.on, null, false)}`)} aria-label={`Send the poster of ${dayWords(concert.on, null)}`} className="block active:opacity-80">
      <BillPicture words={{ name: concert.name, when: dayWords(concert.on, null), songs, over: 'Played live, with a band' }} onCanvas={onCanvas} className="h-[17rem] w-auto rounded-xl shadow-lg" />
    </button>
  );
}
