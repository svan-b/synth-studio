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
import { allSongs, chordsKnown, lessonForSong, shelfOf, songChords, songInfo, songScore } from '@/lib/guitar/content/catalog';
import type { Shelf, Song } from '@/lib/guitar/content/types';
import { songProgress } from '@/lib/guitar/learn/coach';
import { pickedSong } from '@/lib/guitar/learn/planner';
import { canEdit, readSongs } from '@/lib/guitar/learn/mysongs';
import { ERAS, chordNote, chordsToCome, eraDistance, eraLabel, inSet, isOpen, ladder, missingChords, oneChord, readyTonight, setWords, songbook } from '@/lib/guitar/learn/songbook';
import { useGuitar } from '@/lib/guitar/learn/store';
import { isSmall, sayChord } from '@/lib/guitar/music/chords';
import { parseScore } from '@/lib/guitar/music/score';
import { dayKey } from '@/lib/guitar/util/emitter';
import { ChordDiagram } from './ChordDiagram';
import { ChordSheet } from './Shapes';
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

function SongCard({ song, onOpen, note, mark }: { song: Song; onOpen: () => void; note?: ReactNode; mark?: ReactNode }) {
  const lessons = useGuitar((s) => s.lessons);
  const known = useMemo(() => chordsKnown((id) => lessons[id]?.done === true), [lessons]);
  const state = useGuitar((s) => s.songs[song.id]);
  const play = useGuitar((s) => s.plays[song.id]);
  const speed = useGuitar((s) => s.speeds[song.id]);
  const mine = inSet(song.id, state ? { [song.id]: state } : {}, play ? { [song.id]: play } : {}, speed ? { [song.id]: speed } : {});
  // Through it with the band counts for something on the way: more with a strum on every beat than with one a bar.
  const p = mine ? 1 : Math.max(songProgress(songInfo(song.id), state), (play?.best ?? 0) / 100 / 1.2, play?.bar ? 0.35 : 0, speed ? (speed.best / song.tempo) * 0.9 : 0);
  const chords = song.kind === 'melody' ? [] : songChords(song.id);
  return (
    <button onClick={onOpen} className="text-left">
      <Card className="flex h-full items-center gap-4 p-5">
        <Ring value={p} size={56}>
          <span className="text-base">{mark ?? (mine ? <Icon.Check size={20} /> : p > 0 ? `${Math.round(p * 100)}` : <Icon.Songs size={20} />)}</span>
        </Ring>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[1.2rem] font-semibold">{song.title}</div>
          <div className="truncate text-[1.05rem] text-os-muted">{byLine(song)}</div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {song.kind === 'melody' ? <Chip>{song.loop ? 'Riff' : 'Tune'}</Chip> : chords.slice(0, 7).map((c) => (
              <Chip key={c} tone={known.includes(c) ? 'muted' : 'hint'}>
                {c}
              </Chip>
            ))}
            {song.kind === 'pick' && <Chip tone="accent">Picked</Chip>}
          </div>
          {note && <div className="mt-1 text-base text-os-faint">{note}</div>}
        </div>
      </Card>
    </button>
  );
}

function Heading({ title, text, right }: { title: string; text?: string; right?: ReactNode }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-4">
      <div>
        <h2 className="font-os-serif text-[1.6rem] leading-tight">{title}</h2>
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
  // A chord loop is for playing round with the band, so the band comes first for it, as for any strummed song.
  const jam = song.kind === 'strum' && song.loop === true;
  const [hearing, setHearing] = useState(false);
  const [looking, setLooking] = useState<string | null>(null);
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
      const tune = song.kind === 'strum' && song.melody ? parseScore({ line: song.melody, time: song.time, tempo: song.tempo, pickup: song.pickup }) : null;
      stop.current = playSong(score, tune, { onDone: () => setHearing(false) });
    });
  };
  const go = (a: Activity) => {
    stop.current?.();
    onClose();
    onStart(a);
  };
  return (
    <>
    <Sheet open onClose={onClose} wide>
      <div className="space-y-5">
        <div>
          <h2 className="font-os-serif text-[2.4rem] leading-tight">{song.title}</h2>
          <div className="text-[1.2rem] text-os-muted">{byLine(song)}</div>
        </div>
        {(song.about || song.note) && <p className="text-[1.2rem] leading-relaxed">{song.about ?? song.note}</p>}
        {shelf === 'records' && <p className="text-[1.05rem] leading-relaxed text-os-muted">Here are its chords and the shape of the song. The tune and the words are yours to bring. Sing it, hum it, or play along with your own copy.</p>}
        {song.capo ? (
          <p className="text-[1.05rem] text-os-muted">{shelf === 'records' ? `With a capo at fret ${song.capo} it sounds in the key of the record.` : `Put a capo at fret ${song.capo}.`}</p>
        ) : null}

        {chords.length > 0 && (
          <div className="flex flex-wrap items-end gap-4">
            {chords.map((c) => (
              <button key={c} onClick={() => setLooking(c)} aria-label={`${sayChord(c)}, see it large`} className="flex flex-col items-center rounded-2xl px-1 pt-1 active:bg-os-raised">
                <ChordDiagram chord={c} variant={song.variants?.[c]} width={104} />
                <span className={`text-base font-semibold ${known.includes(c) ? 'text-os-faint' : 'text-os-hint-ink'}`}>{!known.includes(c) ? 'new to you' : !song.variants?.[c] && isSmall(c) ? 'small' : ' '}</span>
              </button>
            ))}
          </div>
        )}
        {song.parts && song.parts.length > 1 && (
          <div className="flex flex-wrap gap-1.5">
            {song.parts.map((p, i) => (
              <span key={`${p.name}-${i}`} className="rounded-full bg-os-raised px-3 py-1.5 text-base font-semibold text-os-muted">
                {p.name}, <span className="font-normal">{p.to === p.from ? 'one bar' : `${p.to - p.from + 1} bars`}</span>
              </span>
            ))}
          </div>
        )}
        {(!open || (shelf === 'mine' && missing.length > 0)) && (
          <p className="rounded-2xl bg-os-hint/10 px-4 py-3 text-[1.05rem] text-os-hint-ink">
            {missing.length > 0
              ? chordNote(missing, comes, (c) => !song.variants?.[c] && isSmall(c))
              : from
                ? `It comes with the lesson ${from.title}. You can try it now all the same.`
                : 'It is a step ahead of the lessons so far. You can try it now all the same.'}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {steps.map((st) => (
            <span key={st.name} className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-base font-semibold ${st.done ? 'bg-os-ok/15 text-os-ok-ink' : 'bg-os-raised text-os-faint'}`}>
              {st.done && <Icon.Check size={16} />}
              {st.name}
            </span>
          ))}
          {speed && <span className="rounded-full bg-os-raised px-3 py-1.5 text-base font-semibold text-os-muted">Best speed, {speed.best} beats a minute</span>}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {song.kind === 'strum' ? (
            <Button size="lg" onClick={() => go({ kind: 'band', id: song.id })} icon={<Icon.Play size={20} />}>
              {song.record ? 'Play it with the record' : 'Play it with the band'}
            </Button>
          ) : song.loop ? (
            <Button size="lg" onClick={() => go({ kind: 'loop', id: song.id })} icon={<Icon.Repeat size={20} />}>
              Play it round, a little faster
            </Button>
          ) : (
            <Button size="lg" onClick={() => go({ kind: 'song', id: song.id })} icon={<Icon.Steps size={20} />}>
              Learn it, step by step
            </Button>
          )}
          {jam && (
            <Button variant="soft" size="lg" onClick={() => go({ kind: 'loop', id: song.id })} icon={<Icon.Repeat size={20} />}>
              Play it round, a little faster
            </Button>
          )}
          {(song.loop || song.kind === 'strum') && (
            <Button variant="soft" size="lg" onClick={() => go({ kind: 'song', id: song.id })} icon={<Icon.Steps size={20} />}>
              {song.kind === 'strum' ? 'Learn it, step by step' : 'Learn the notes first'}
            </Button>
          )}
          {song.kind !== 'strum' && (song.chart || song.backing) && (
            <Button variant="soft" size="lg" onClick={() => go({ kind: 'band', id: song.id })} icon={<Icon.Play size={20} />}>
              Play it with the band
            </Button>
          )}
          <Button variant="soft" size="lg" onClick={hear} icon={<Icon.Ear size={20} />}>
            {hearing ? 'Stop' : song.kind === 'strum' && !song.melody ? 'Hear the chords' : 'Hear it'}
          </Button>
          {shelf === 'mine' && (
            <Button variant="soft" size="lg" onClick={() => go({ kind: 'edit', id: song.id })}>
              {canEdit(song) ? 'Change it' : 'Remove it'}
            </Button>
          )}
        </div>
        <button
          role="checkbox"
          aria-checked={picked}
          onClick={() => pickSong(song.id, !picked)}
          className="flex min-h-[3.5rem] w-full items-center gap-3 rounded-2xl px-2 text-left text-[1.1rem] font-medium text-os-muted active:bg-os-raised"
        >
          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 ${picked ? 'border-os-ok bg-os-ok text-white' : 'border-os-line'}`}>{picked && <Icon.Check size={18} />}</span>
          Have it come up in my sessions
        </button>
      </div>
    </Sheet>
    {looking && <ChordSheet chord={looking} variant={song.variants?.[looking]} onClose={() => setLooking(null)} />}
    </>
  );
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
            <div className="truncate text-[15px] text-os-muted">{s.kind === 'melody' ? kindWords(s) : songChords(s.id).join(' ')}</div>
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
  const tonight = useMemo(() => readyTonight(book), [book]);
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
            <h1 className="font-os-serif text-[2.8rem] leading-none">Songs</h1>
            <p className="mt-2 text-[1.1rem] text-os-muted">Yours to choose. The songs here never go away.</p>
          </div>
          <Button variant="soft" onClick={() => setAdding(true)}>
            Add a song of your own
          </Button>
        </header>

        {hasYears && twentyIn === undefined && !askLater && (
          <Card className="p-6">
            <div className="text-[1.25rem] font-semibold">When were you twenty?</div>
            <p className="mt-1 text-[1.05rem] text-os-muted">People know the songs of their own youth best. Say when that was, and songs from those years come first. You can change it in Settings.</p>
            <div className="mt-4 flex flex-wrap gap-3">
              {ERAS.map((y) => (
                <Button key={y} variant="soft" onClick={() => sayTwenty(y)}>
                  {eraLabel(y)}
                </Button>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-3">
              <Button variant="ghost" size="sm" onClick={() => setAskLater(true)}>
                Ask me another time
              </Button>
              <Button variant="ghost" size="sm" onClick={() => sayTwenty(0)}>
                I would rather not say
              </Button>
            </div>
          </Card>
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
                  <Button onClick={() => onStart({ kind: 'band', id: few[0], set: few })} icon={<Icon.Play size={18} />}>
                    {few.length === 1 ? 'Play it with the band' : 'Play a set with the band'}
                  </Button>
                ) : undefined
              }
            />
            <div className="grid gap-3 sm:grid-cols-2">
              {book.set.map((s) => (
                <SongCard key={s.id} song={s} onOpen={() => setOpenId(s.id)} />
              ))}
            </div>
          </section>
        )}

        {book.learning.length > 0 && (
          <section>
            <Heading title="Learning now" />
            <div className="grid gap-3 sm:grid-cols-2">
              {book.learning.map((s) => (
                <SongCard key={s.id} song={s} onOpen={() => setOpenId(s.id)} />
              ))}
            </div>
          </section>
        )}

        {tonight.length > 0 && (
          <section>
            <Heading title="Ready for you now" text="You can start any of these today." />
            <div className="grid gap-3 sm:grid-cols-2">
              {tonight.map((s) => (
                <SongCard key={s.id} song={s} onOpen={() => setOpenId(s.id)} />
              ))}
            </div>
          </section>
        )}

        {book.near.length > 0 && (
          <section>
            <Heading title="One chord away" text="Each of these needs one more chord, and a lesson ahead teaches it." />
            <div className="grid gap-3 sm:grid-cols-2">
              {book.near.slice(0, 4).map(({ song, chord }) => (
                <SongCard key={song.id} song={song} onOpen={() => setOpenId(song.id)} mark={<span className="font-os-serif text-[1.05rem] font-semibold">{chord}</span>} note={`Needs ${chord}, from a lesson ahead`} />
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
                    <div className="grid gap-3 sm:grid-cols-2">
                      {shelves[k].map((s) => {
                        const missing = missingChords(s, known);
                        return <SongCard key={s.id} song={s} onOpen={() => setOpenId(s.id)} note={isOpen(s, { known, lessons }) ? undefined : missing.length > 0 ? `Needs ${missing.join(', ')}` : 'A step ahead of the lessons'} />;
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
