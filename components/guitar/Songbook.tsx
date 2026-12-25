'use client';

/**
 * The songbook, as the learner meets it.
 *
 * It leads with what is theirs: the songs they can play, then the ones they
 * are learning. Below that it offers a few songs ready to start tonight, not
 * the whole list, and names the one chord that would open each of the next
 * ones. The whole songbook is a touch away, shelf by shelf.
 *
 * A song opens onto a page of its own before any playing: what it is, the
 * chords it needs, and the ways to play it. The choice of what to play, and
 * how, is the learner's.
 */

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { guitar } from '@/lib/guitar/audio/engine';
import { playSong } from '@/lib/guitar/audio/instrument';
import { allSongs, chordsKnown, isBuiltIn, lessonForSong, shelfOf, songChords, songInfo, songScore, songTune } from '@/lib/guitar/content/catalog';
import type { Shelf, Song } from '@/lib/guitar/content/types';
import { roundOfSong } from '@/lib/guitar/jam/chords';
import { songProgress } from '@/lib/guitar/learn/coach';
import { pickedSong } from '@/lib/guitar/learn/planner';
import { canEdit, readSongs } from '@/lib/guitar/learn/mysongs';
import { ERAS, chordNote, chordsToCome, eraDistance, eraLabel, inSet, isOpen, ladder, missingChords, oneChord, readyTonight, setWords, songbook } from '@/lib/guitar/learn/songbook';
import { useGuitar } from '@/lib/guitar/learn/store';
import { isSmall, sayChord } from '@/lib/guitar/music/chords';
import { dayKey } from '@/lib/guitar/util/emitter';
import { ChordDiagram } from './ChordDiagram';
import { HandChanges } from './Hand';
import { ChordSheet } from './Shapes';
import { KeySheet } from './YourKey';
import { PosterTitle } from './Poster';
import { Sleeve, SleeveArt, inksOf } from './Sleeve';
import { useShapes, useToday } from './hooks';
import type { Activity } from './Screens';
import { Button, Card, Icon, Ring, Sheet } from './ui';

const SHELF_TITLE: Record<Shelf, [string, string]> = {
  jams: ['Jams with the band', 'The few rounds of chords that sit under hundreds of songs.'],
  records: ['Songs you know from records', 'The chords and the shape of each song. You bring the tune.'],
  folk: ['Old songs that belong to everyone', 'With their tunes and words.'],
  styles: ['New songs in the old styles', 'Written for this book, in the sound of the records, with tunes and words of their own.'],
  pieces: ['Pieces and riffs', 'Short things that sound like something, to play round and round.'],
  course: ['From the lessons', 'The songs the course teaches with.'],
  mine: ['Your own', 'Songs you added from music you own.'],
};

/** Who or where a song is from, in one line. */
export function byLine(song: Song): string {
  if (song.artist) return song.year ? `${song.artist}, ${song.year}` : song.artist;
  return song.origin;
}

/** A chord name, or the kind of piece, on a card: big enough to read from the chair. */
function Chip({ children, tone = 'muted' }: { children: ReactNode; tone?: 'muted' | 'hint' | 'accent' }) {
  const tones = { muted: 'bg-os-raised text-os-muted', hint: 'bg-os-hint/15 text-os-hint-ink', accent: 'bg-os-accent/10 text-os-accent' };
  return <span className={`inline-flex items-center rounded-full px-3 py-0.5 text-base font-semibold ${tones[tone]}`}>{children}</span>;
}

/** A song as its sleeve, with its name under it. What there is to say about it is said in one short line. */
export function SleeveCard({ song, onOpen, note }: { song: Song; onOpen: () => void; note?: string }) {
  const state = useGuitar((s) => s.songs[song.id]);
  const play = useGuitar((s) => s.plays[song.id]);
  const speed = useGuitar((s) => s.speeds[song.id]);
  const mine = inSet(song.id, state ? { [song.id]: state } : {}, play ? { [song.id]: play } : {}, speed ? { [song.id]: speed } : {});
  // Through it with the band counts for something on the way: more with a strum on every beat than with one a bar.
  const p = mine ? 1 : Math.max(songProgress(songInfo(song.id), state), (play?.best ?? 0) / 100 / 1.2, play?.bar ? 0.35 : 0, speed ? (speed.best / song.tempo) * 0.9 : 0);
  const line = note ?? (song.kind === 'melody' ? (song.loop ? 'A riff' : 'A tune to pick') : songChords(song.id).slice(0, 6).join('  '));
  return (
    <button onClick={onOpen} className="group block w-full text-left active:opacity-80">
      <span className="relative block">
        <Sleeve song={song} className="w-full" round="rounded-2xl" disc={false} />
        {mine && (
          <span className="absolute -right-1.5 -top-1.5 flex h-9 w-9 items-center justify-center rounded-full border-[3px] border-os-bg bg-os-ok text-white">
            <Icon.Check size={18} />
          </span>
        )}
        {!mine && p > 0 && (
          <span className="absolute inset-x-3 bottom-3 h-2.5 overflow-hidden rounded-full bg-black/45" aria-hidden>
            <span className="block h-full rounded-full bg-white" style={{ width: `${Math.round(p * 100)}%` }} />
          </span>
        )}
      </span>
      <span className="mt-2.5 block text-[1.15rem] font-semibold leading-tight">{song.title}</span>
      <span className={`mt-0.5 block text-[1.05rem] leading-snug ${note ? 'text-os-hint-ink' : 'text-os-muted'}`}>{line}</span>
    </button>
  );
}

const SHELF = 'grid grid-cols-3 gap-x-5 gap-y-7 landscape:grid-cols-5';

function Heading({ title, text, right }: { title: string; text?: string; right?: ReactNode }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-4">
      <div>
        <h2 className="os-title text-[1.6rem] leading-tight">{title}</h2>
        {text && <p className="text-[1.05rem] text-os-muted">{text}</p>}
      </div>
      {right}
    </div>
  );
}

/** One song, before any playing: what it is, what it needs, and the ways to play it. */
function SongSheet({ song, onClose, onStart }: { song: Song; onClose: () => void; onStart: (a: Activity) => void }) {
  const lessons = useGuitar((s) => s.lessons);
  const state = useGuitar((s) => s.songs[song.id]);
  const play = useGuitar((s) => s.plays[song.id]);
  const speed = useGuitar((s) => s.speeds[song.id]);
  const recordings = useGuitar((s) => s.recordings[song.id]);
  const picked = useGuitar((s) => s.picked.includes(song.id));
  const pickSong = useGuitar((s) => s.pickSong);
  const known = useMemo(() => chordsKnown((id) => lessons[id]?.done === true), [lessons]);
  const chords = song.kind === 'melody' ? [] : songChords(song.id);
  const missing = missingChords(song, known);
  const comes = useMemo(() => chordsToCome(lessons), [lessons]);
  const open = isOpen(song, { known, lessons });
  const from = lessonForSong(song.id);
  const shelf = shelfOf(song);
  const steps = ladder(song, state, play, recordings);
  // A chord loop is for going round with the band for as long as one likes.
  const jam = song.loop === true && roundOfSong(song) !== null;
  const [hearing, setHearing] = useState(false);
  const [looking, setLooking] = useState<string | null>(null);
  const [watching, setWatching] = useState(false);
  const [keying, setKeying] = useState(false);
  const capo = useGuitar((s) => s.capos[song.id]);
  // A song that is sung can be moved to where the learner sings it. One of their own has its capo in its own page.
  const sung = song.kind === 'strum' && isBuiltIn(song.id) && !song.loop && !jam && chords.length > 1;
  useShapes();
  const stop = useRef<(() => void) | null>(null);
  useEffect(
    () => () => {
      stop.current?.();
    },
    [],
  );
  const hear = () => {
    if (hearing) {
      stop.current?.();
      stop.current = null;
      setHearing(false);
      return;
    }
    setHearing(true);
    void guitar.unlock().then(() => {
      const score = songScore(song.id);
      const tune = song.kind === 'strum' ? songTune(song) : null;
      stop.current = playSong(score, tune, { onDone: () => setHearing(false) });
    });
  };
  const go = (a: Activity) => {
    stop.current?.();
    onClose();
    onStart(a);
  };
  const [paper, ink] = inksOf(song.id);
  const about = song.about ?? song.note;
  // The first way to play it leads, and the others stand beside it.
  const ways: ReactNode[] = [];
  if (song.kind === 'strum') {
    if (jam)
      ways.push(
        <Button key="jam" size="xl" onClick={() => go({ kind: 'jam', start: song.id })} icon={<Icon.Play size={24} />} className="w-full">
          Jam on it with the band
        </Button>,
        <Button key="loop" variant="soft" size="lg" onClick={() => go({ kind: 'loop', id: song.id })} icon={<Icon.Repeat size={20} />}>
          Play it round, a little faster
        </Button>,
      );
    else
      ways.push(
        <Button key="band" size="xl" onClick={() => go({ kind: 'band', id: song.id })} icon={<Icon.Play size={24} />} className="w-full">
          {song.record ? 'Play it with the record' : 'Play it with the band'}
        </Button>,
      );
    ways.push(
      <Button key="learn" variant="soft" size="lg" onClick={() => go({ kind: 'song', id: song.id })} icon={<Icon.Steps size={20} />}>
        Learn it, step by step
      </Button>,
    );
  } else {
    ways.push(
      song.loop ? (
        <Button key="loop" size="xl" onClick={() => go({ kind: 'loop', id: song.id })} icon={<Icon.Repeat size={24} />} className="w-full">
          Play it round, a little faster
        </Button>
      ) : (
        <Button key="learn" size="xl" onClick={() => go({ kind: 'song', id: song.id })} icon={<Icon.Steps size={24} />} className="w-full">
          Learn it, step by step
        </Button>
      ),
    );
    if (song.loop)
      ways.push(
        <Button key="notes" variant="soft" size="lg" onClick={() => go({ kind: 'song', id: song.id })} icon={<Icon.Steps size={20} />}>
          Learn the notes first
        </Button>,
      );
    if (song.chart || song.backing)
      ways.push(
        <Button key="band" variant="soft" size="lg" onClick={() => go({ kind: 'band', id: song.id })} icon={<Icon.Play size={20} />}>
          Play it with the band
        </Button>,
      );
  }
  ways.push(
    <Button key="hear" variant="soft" size="lg" onClick={hear} icon={<Icon.Ear size={20} />}>
      {hearing ? 'Stop' : song.kind === 'strum' && !song.melody ? 'Hear the chords' : 'Hear it'}
    </Button>,
  );
  if (!isBuiltIn(song.id))
    ways.push(
      <Button key="edit" variant="soft" size="lg" onClick={() => go({ kind: 'edit', id: song.id })}>
        {canEdit(song) ? 'Change it' : 'Remove it'}
      </Button>,
    );
  return (
    <>
      <div className="absolute inset-0 z-40 flex bg-os-bg portrait:flex-col" role="dialog" aria-label={song.title} data-os-sheet>
        <div className="os-safe-top relative flex shrink-0 flex-col overflow-hidden landscape:w-[42%] portrait:h-[31%] portrait:flex-row" style={{ background: paper, color: ink }}>
          <div className="flex min-w-0 flex-1 flex-col px-8 pb-6 pt-5">
            <button onClick={onClose} aria-label="Close" className="-ml-3 flex h-14 w-14 shrink-0 items-center justify-center rounded-full active:opacity-60">
              <Icon.Close size={28} />
            </button>
            <div className="mt-3 portrait:mt-1">
              <PosterTitle max={6}>{song.title}</PosterTitle>
              <p className="mt-3 text-[1.25rem] font-semibold leading-snug">{byLine(song)}</p>
            </div>
          </div>
          <div className="shrink-0 landscape:h-[48%] portrait:w-[38%]">
            <SleeveArt song={song} print />
          </div>
        </div>
        <div className="os-safe-bottom flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="os-scroll min-h-0 flex-1">
            <div className="flex min-h-full flex-col justify-center gap-6 px-9 py-7">
              {about && <p className="text-[1.3rem] leading-relaxed">{about}</p>}
              {shelf === 'records' && <p className="text-[1.1rem] leading-relaxed text-os-muted">Here are its chords and the shape of the song. The tune and the words are yours to bring. Sing it, hum it, or play along with your own copy.</p>}
              {capo ? (
                <p className="text-[1.1rem] font-semibold">Capo at fret {capo}, to suit your voice.</p>
              ) : song.capo ? (
                <p className="text-[1.1rem] text-os-muted">{shelf === 'records' ? `With a capo at fret ${song.capo} it sounds in the key of the record.` : `Put a capo at fret ${song.capo}.`}</p>
              ) : null}

              {chords.length > 0 && (
                <div className="-ml-3 flex flex-wrap items-end gap-x-3 gap-y-4">
                  {chords.map((c) => (
                    <button key={c} onClick={() => setLooking(c)} aria-label={`${sayChord(c)}, see it large`} className="flex flex-col items-center rounded-2xl px-1 pt-1 active:bg-os-raised">
                      <ChordDiagram chord={c} variant={song.variants?.[c]} width={chords.length > 6 ? 108 : 128} letters={false} />
                      <span className={`text-base font-semibold ${known.includes(c) ? 'text-os-muted' : 'text-os-hint-ink'}`}>{!known.includes(c) ? 'new to you' : !song.variants?.[c] && isSmall(c) ? 'small' : '\u00a0'}</span>
                    </button>
                  ))}
                </div>
              )}
              {song.kind === 'strum' && chords.length > 1 && (
                <div className="-mt-2 flex flex-wrap gap-3">
                  {chords.length <= 6 && (
                    <button onClick={() => setWatching(true)} className="inline-flex min-h-[3.25rem] items-center gap-2.5 rounded-full border-2 border-os-line bg-os-surface px-5 text-[1.1rem] font-semibold active:bg-os-raised">
                      <Icon.Hand size={20} />
                      Watch a hand play them
                    </button>
                  )}
                  {sung && (
                    <button onClick={() => setKeying(true)} className="inline-flex min-h-[3.25rem] items-center gap-2.5 rounded-full border-2 border-os-line bg-os-surface px-5 text-[1.1rem] font-semibold active:bg-os-raised">
                      <Icon.Mic size={20} />
                      Sing it in your key
                    </button>
                  )}
                </div>
              )}
              {song.parts && song.parts.length > 1 && (
                <p className="text-[1.1rem] text-os-muted">{song.parts.map((p) => `${p.name}, ${p.to === p.from ? 'one bar' : `${p.to - p.from + 1} bars`}`).join('. ')}.</p>
              )}
              {(!open || (shelf === 'mine' && missing.length > 0)) && (
                <p className="rounded-2xl bg-os-hint/10 px-5 py-4 text-[1.1rem] text-os-hint-ink">
                  {missing.length > 0
                    ? chordNote(missing, comes, (c) => !song.variants?.[c] && isSmall(c))
                    : from
                      ? `It comes with the lesson ${from.title}. You can try it now all the same.`
                      : 'It is a step ahead of the lessons so far. You can try it now all the same.'}
                </p>
              )}

              <div>
                <ol className="flex gap-1.5">
                  {steps.map((st) => (
                    <li key={st.name} className="min-w-0 flex-1">
                      <span className={`block h-2.5 rounded-full ${st.done ? '' : 'bg-os-line'}`} style={st.done ? { background: ink } : undefined} aria-hidden />
                      <span className={`mt-2 block text-[1.05rem] leading-tight ${st.done ? 'font-semibold' : 'text-os-muted'}`}>
                        {st.name}
                        <span className="sr-only">{st.done ? ', done' : ', to come'}</span>
                      </span>
                    </li>
                  ))}
                </ol>
                {speed && <p className="mt-3 text-[1.05rem] text-os-muted">Best speed, {speed.best} beats a minute.</p>}
              </div>

              <button role="checkbox" aria-checked={picked} onClick={() => pickSong(song.id, !picked)} className="flex min-h-[3.5rem] w-full items-center gap-3 text-left text-[1.15rem] font-medium active:opacity-70">
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 ${picked ? 'border-os-ok bg-os-ok text-white' : 'border-os-line'}`}>{picked && <Icon.Check size={18} />}</span>
                Have it come up in my sessions
              </button>
            </div>
          </div>
          <div className="shrink-0 space-y-3 px-9 pb-7 pt-3">
            {ways[0]}
            <div className="flex gap-3 [&>*]:min-w-0 [&>*]:flex-1 [&>*]:px-3">{ways.slice(1)}</div>
          </div>
        </div>
      </div>
      {looking && <ChordSheet chord={looking} variant={song.variants?.[looking]} onClose={() => setLooking(null)} />}
      {sung && <KeySheet song={song} open={keying} onClose={() => setKeying(false)} />}
      {watching && (
        <Sheet open onClose={() => setWatching(false)} title="The changes" wide>
          <HandChanges chords={wayRound(song, chords)} variants={song.variants} talk className="mx-auto max-w-2xl py-2" />
        </Sheet>
      )}
    </>
  );
}

/** The chords of a song in the order the hand meets them: once round where the song goes round, or else each chord once. */
function wayRound(song: Song, chords: string[]): string[] {
  const beats = roundOfSong(song)?.chords ?? [];
  const round = beats.filter((c, i) => i === 0 || c !== beats[i - 1]);
  if (round.length > 2 && round[0] === round[round.length - 1]) round.pop();
  return round.length > 1 && round.length <= 6 ? round : chords;
}

/** What kind of playing a song asks for, in a few words, for a song with no chords to show. */
function kindWords(song: Song): string {
  return song.kind === 'pick' ? 'Picked chords' : song.loop ? 'A riff to play round' : 'A tune to pick';
}

/**
 * On the Today page, for a learner with no song of their own under way: three
 * ready tonight to choose between, from different shelves. Choosing is
 * offered, never pressed. The one chosen comes up in every session until it is
 * theirs, and "Not now" puts the offer away for a week.
 */
export function SongChoice({ onSeeAll }: { onSeeAll: () => void }) {
  const today = useToday();
  const lessons = useGuitar((s) => s.lessons);
  const songs = useGuitar((s) => s.songs);
  const plays = useGuitar((s) => s.plays);
  const speeds = useGuitar((s) => s.speeds);
  const picked = useGuitar((s) => s.picked);
  const mySongs = useGuitar((s) => s.mySongs);
  const twentyIn = useGuitar((s) => s.profile.twentyIn);
  const offerFrom = useGuitar((s) => s.profile.songOfferFrom);
  const setProfile = useGuitar((s) => s.setProfile);
  const pickSong = useGuitar((s) => s.pickSong);
  const known = useMemo(() => chordsKnown((id) => lessons[id]?.done === true), [lessons]);
  const choices = useMemo(
    () => readyTonight(songbook({ known, lessons, songs, plays, speeds, picked, twentyIn }), 3),
    [known, lessons, songs, plays, speeds, picked, twentyIn, mySongs], // eslint-disable-line react-hooks/exhaustive-deps
  );
  if ((offerFrom && offerFrom > today) || pickedSong(picked, songs, plays, speeds) !== null || choices.length === 0) return null;
  // The last song they chose, now one they can play.
  const last = picked.length > 0 ? allSongs().find((s) => s.id === picked[picked.length - 1]) : undefined;
  const later = () => {
    const d = new Date(today + 'T12:00:00');
    d.setDate(d.getDate() + 7);
    setProfile({ songOfferFrom: dayKey(d) });
  };
  return (
    <Card className="p-5">
      <div className="text-xs font-semibold uppercase tracking-widest text-os-faint">{last ? 'Your next song' : 'A song of your own'}</div>
      <p className="mt-2 text-[1.05rem] leading-snug text-os-muted">
        {last ? `You can play ${last.title} now. ` : ''}Choose one and it comes up in every session, beside the course, until it is yours.
      </p>
      <div className="mt-3 space-y-2">
        {choices.map((s) => (
          <button key={s.id} onClick={() => pickSong(s.id, true)} className="block w-full rounded-xl bg-os-bg px-4 py-3 text-left active:bg-os-raised">
            <div className="font-semibold leading-snug">{s.title}</div>
            <div className="truncate text-[1.05rem] text-os-muted">{s.kind === 'melody' ? kindWords(s) : songChords(s.id).join(' ')}</div>
          </button>
        ))}
      </div>
      <div className="mt-2 flex items-center justify-between gap-3">
        <button onClick={onSeeAll} className="min-h-11 text-[1.05rem] font-semibold underline underline-offset-4">
          See them all
        </button>
        <button onClick={later} className="min-h-11 text-[1.05rem] font-semibold text-os-muted underline underline-offset-4">
          Not now
        </button>
      </div>
    </Card>
  );
}

/** The Songs screen. `show` opens one song's page, as when a song has just been written in, and `onShown` says it has been. */
export function SongsScreen({ onStart, show, onShown }: { onStart: (a: Activity) => void; show?: string | null; onShown?: () => void }) {
  const lessons = useGuitar((s) => s.lessons);
  const songs = useGuitar((s) => s.songs);
  const plays = useGuitar((s) => s.plays);
  const picked = useGuitar((s) => s.picked);
  const mySongs = useGuitar((s) => s.mySongs);
  const twentyIn = useGuitar((s) => s.profile.twentyIn);
  const setProfile = useGuitar((s) => s.setProfile);
  const saveMySong = useGuitar((s) => s.saveMySong);
  const speeds = useGuitar((s) => s.speeds);
  const known = useMemo(() => chordsKnown((id) => lessons[id]?.done === true), [lessons]);
  // The learner's own songs are part of the list, so it is made again when they change.
  const book = useMemo(() => songbook({ known, lessons, songs, plays, speeds, picked, twentyIn }), [known, lessons, songs, plays, speeds, picked, twentyIn, mySongs]); // eslint-disable-line react-hooks/exhaustive-deps
  const tonight = useMemo(() => readyTonight(book, 5), [book]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [adding, setAdding] = useState(false);
  const [fileNote, setFileNote] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // When were you twenty: put off for this visit, or just answered here, so a wrong touch can be put right at once.
  const [askLater, setAskLater] = useState(false);
  const [justSaid, setJustSaid] = useState<number | null>(null);
  useEffect(() => {
    if (!show) return;
    setOpenId(show);
    onShown?.();
  }, [show]); // eslint-disable-line react-hooks/exhaustive-deps
  const open = openId ? allSongs().find((s) => s.id === openId) : undefined;
  const shelves = useMemo(() => {
    const out: Record<Shelf, Song[]> = { jams: [], records: [], folk: [], styles: [], pieces: [], course: [], mine: [] };
    for (const s of allSongs()) out[shelfOf(s)].push(s);
    // The songs of the learner's youth lead each shelf. The course keeps its own order.
    for (const k of Object.keys(out) as Shelf[]) if (k !== 'course') out[k].sort((a, b) => eraDistance(a, twentyIn) - eraDistance(b, twentyIn));
    return out;
  }, [mySongs, twentyIn]); // eslint-disable-line react-hooks/exhaustive-deps
  // Ask when the learner was twenty only if some song carries the year of its record.
  const hasYears = useMemo(() => allSongs().some((s) => s.year !== undefined), [mySongs]); // eslint-disable-line react-hooks/exhaustive-deps
  const sayTwenty = (y: number) => {
    setProfile({ twentyIn: y });
    setJustSaid(y);
  };
  // A set to play now: up to three of the songs they can play, the ones left longest first.
  const few = useMemo(() => {
    const rested = book.set.filter((s) => s.kind === 'strum').map((s) => s.id).reverse();
    return [...rested.filter((id) => !oneChord(id)), ...rested.filter(oneChord)].slice(0, 3);
  }, [book]);

  return (
    <div className="os-scroll h-full">
      <div className="mx-auto w-full max-w-5xl space-y-9 px-7 pb-16 pt-8">
        <header className="flex items-end justify-between gap-4">
          <div>
            <h1 className="os-title text-[3.2rem] leading-none">Songs</h1>
          </div>
          <Button onClick={() => setAdding(true)} icon={<Icon.Record size={22} />}>
            Bring a song
          </Button>
        </header>

        {hasYears && twentyIn === undefined && !askLater && (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-[1.4rem] bg-os-surface py-4 pl-6 pr-4">
            <div className="min-w-[15rem] flex-1">
              <div className="os-title text-[1.4rem] leading-tight">When were you twenty?</div>
              <p className="mt-0.5 text-[1.05rem] leading-snug text-os-muted">Songs from those years will come first.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {ERAS.map((y, i) => (
                <button key={y} onClick={() => sayTwenty(y)} aria-label={eraLabel(y)} className="h-12 rounded-full bg-os-raised px-3.5 text-[1.05rem] font-semibold tabular-nums active:opacity-70">
                  {i === ERAS.length - 1 ? `${y} on` : `${y}s`}
                </button>
              ))}
              <button onClick={() => setAskLater(true)} className="h-12 px-3 text-[1.05rem] font-semibold text-os-muted">
                Not now
              </button>
            </div>
          </div>
        )}
        {justSaid !== null && twentyIn === justSaid && (
          <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
            <p className="min-w-0 flex-1 text-[1.05rem] text-os-muted">
              {justSaid ? `You said ${eraLabel(justSaid).toLowerCase()}. Songs from those years now come first.` : 'Left out. The songs keep their usual order.'} You can change it in Settings.
            </p>
            <Button
              variant="soft"
              size="sm"
              onClick={() => {
                setProfile({ twentyIn: undefined });
                setJustSaid(null);
                setAskLater(false);
              }}
            >
              Change it
            </Button>
          </Card>
        )}

        {book.set.length > 0 && (
          <section>
            <Heading
              title={book.set.length === 1 ? 'One song you can play' : `${book.set.length} songs you can play`}
              text={few.length > 1 ? `Your set list. Next up, ${setWords(few)}.` : 'Your set list.'}
              right={
                few.length > 0 ? (
                  <Button onClick={() => onStart({ kind: 'band', id: few[0], set: few })} icon={<Icon.Play size={18} />} className="shrink-0 whitespace-nowrap">
                    {few.length === 1 ? 'Play it with the band' : 'Play a set'}
                  </Button>
                ) : undefined
              }
            />
            <div className={SHELF}>
              {book.set.map((s) => (
                <SleeveCard key={s.id} song={s} onOpen={() => setOpenId(s.id)} />
              ))}
            </div>
          </section>
        )}

        {book.learning.length > 0 && (
          <section>
            <Heading title="Learning now" />
            <div className={SHELF}>
              {book.learning.map((s) => (
                <SleeveCard key={s.id} song={s} onOpen={() => setOpenId(s.id)} />
              ))}
            </div>
          </section>
        )}

        {tonight.length > 0 && (
          <section>
            <Heading title="Ready for you now" text="You can start any of these today." />
            <div className={SHELF}>
              {tonight.map((s) => (
                <SleeveCard key={s.id} song={s} onOpen={() => setOpenId(s.id)} />
              ))}
            </div>
          </section>
        )}

        {book.near.length > 0 && (
          <section>
            <Heading title="One chord away" text="Each of these needs one more chord, and a lesson ahead teaches it." />
            <div className={SHELF}>
              {book.near.slice(0, 5).map(({ song, chord }) => (
                <SleeveCard key={song.id} song={song} onOpen={() => setOpenId(song.id)} note={`Needs ${chord}`} />
              ))}
            </div>
          </section>
        )}

        <section>
          {!all ? (
            <Button variant="soft" size="lg" className="w-full" onClick={() => setAll(true)}>
              The whole songbook, {allSongs().length} songs
            </Button>
          ) : (
            <div className="space-y-8">
              {(['mine', 'records', 'folk', 'styles', 'jams', 'pieces', 'course'] as Shelf[])
                .filter((k) => shelves[k].length > 0)
                .map((k) => (
                  <div key={k}>
                    <Heading title={SHELF_TITLE[k][0]} text={SHELF_TITLE[k][1]} />
                    <div className={SHELF}>
                      {shelves[k].map((s) => {
                        const missing = missingChords(s, known);
                        return <SleeveCard key={s.id} song={s} onOpen={() => setOpenId(s.id)} note={isOpen(s, { known, lessons }) || missing.length === 0 ? undefined : `Needs ${missing.join(', ')}`} />;
                      })}
                    </div>
                  </div>
                ))}
            </div>
          )}
        </section>
      </div>

      {open && <SongSheet song={open} onClose={() => setOpenId(null)} onStart={onStart} />}

      <Sheet open={adding} onClose={() => setAdding(false)} title="Add a song of your own">
        <Button
          size="lg"
          className="h-20 w-full"
          icon={<Icon.Record size={26} />}
          onClick={() => {
            setAdding(false);
            onStart({ kind: 'bring' });
          }}
        >
          Let the app hear it
        </Button>
        <p className="mt-2 text-[1.1rem] leading-relaxed text-os-muted">Play a record in the room, or open a song from a file. The app finds the chords and writes it out for you.</p>
        <p className="mt-6 text-[1.1rem] leading-relaxed text-os-muted">Or write one in yourself, from music you own. It stays on this iPad, and the band and the coach play it with you like any other song.</p>
        <div className="mt-3 grid gap-3">
          <Button
            variant="soft"
            size="lg"
            onClick={() => {
              setAdding(false);
              onStart({ kind: 'edit', as: 'strum' });
            }}
          >
            Chords to strum, with words
          </Button>
          <Button
            variant="soft"
            size="lg"
            onClick={() => {
              setAdding(false);
              onStart({ kind: 'edit', as: 'melody' });
            }}
          >
            A tune to pick, as tab
          </Button>
          <Button variant="soft" size="lg" onClick={() => fileRef.current?.click()} icon={<Icon.Share size={20} />}>
            From a file of songs
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              void f
                .text()
                .then((t) => {
                  const found = readSongs(t);
                  if (!found || found.songs.length === 0) {
                    setFileNote('That file holds no songs for Fretward. Nothing was added.');
                    return;
                  }
                  for (const song of found.songs) saveMySong(song);
                  setAll(true);
                  const added = found.songs.length;
                  const left = found.skipped;
                  if (left > 0) {
                    // Some of the file could not be read. The sheet stays to say so, so no song goes missing without a word.
                    setFileNote(`${added === 1 ? 'One song was added' : `${added} songs were added`}. ${left === 1 ? 'One more in the file could not be read, so it was left out.' : `${left} more in the file could not be read, so they were left out.`}`);
                    return;
                  }
                  setFileNote(null);
                  setAdding(false);
                  if (added === 1) setOpenId(found.songs[0].id);
                })
                .catch(() => setFileNote('That file could not be opened. Nothing was added.'));
            }}
          />
          {fileNote && <p className="text-[1.05rem] text-os-hint-ink">{fileNote}</p>}
        </div>
      </Sheet>
    </div>
  );
}
