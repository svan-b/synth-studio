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
import { readSongs } from '@/lib/guitar/learn/mysongs';
import { inSet, isOpen, ladder, missingChords, readyTonight, songbook } from '@/lib/guitar/learn/songbook';
import { useGuitar } from '@/lib/guitar/learn/store';
import { parseScore } from '@/lib/guitar/music/score';
import { ChordDiagram } from './ChordDiagram';
import type { Activity } from './Screens';
import { Button, Card, Icon, Pill, Ring, Sheet } from './ui';

const SHELF_TITLE: Record<Shelf, [string, string]> = {
  jams: ['Chord loops with the band', 'The few progressions that sit under hundreds of songs.'],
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

const ERAS = [1950, 1960, 1970, 1980, 1990, 2000];

function SongCard({ song, onOpen, note, mark }: { song: Song; onOpen: () => void; note?: ReactNode; mark?: ReactNode }) {
  const lessons = useGuitar((s) => s.lessons);
  const known = useMemo(() => chordsKnown((id) => lessons[id]?.done === true), [lessons]);
  const state = useGuitar((s) => s.songs[song.id]);
  const play = useGuitar((s) => s.plays[song.id]);
  const speed = useGuitar((s) => s.speeds[song.id]);
  const mine = inSet(song.id, state ? { [song.id]: state } : {}, play ? { [song.id]: play } : {}, speed ? { [song.id]: speed } : {});
  const p = mine ? 1 : Math.max(songProgress(songInfo(song.id), state), (play?.best ?? 0) / 100 / 1.2, speed ? (speed.best / song.tempo) * 0.9 : 0);
  const chords = song.kind === 'melody' ? [] : songChords(song.id);
  return (
    <button onClick={onOpen} className="text-left">
      <Card className="flex h-full items-center gap-4 p-5">
        <Ring value={p} size={56}>
          {mark ?? (mine ? <Icon.Check size={20} /> : p > 0 ? `${Math.round(p * 100)}` : <Icon.Songs size={20} />)}
        </Ring>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[1.2rem] font-semibold">{song.title}</div>
          <div className="truncate text-[15px] text-os-muted">{byLine(song)}</div>
          <div className="mt-1.5 flex flex-wrap gap-1">
            {song.kind === 'melody' ? <Pill>{song.loop ? 'Riff' : 'Tune'}</Pill> : chords.slice(0, 7).map((c) => (
              <Pill key={c} tone={known.includes(c) ? 'muted' : 'hint'}>
                {c}
              </Pill>
            ))}
            {song.kind === 'pick' && <Pill tone="accent">Picked</Pill>}
          </div>
          {note && <div className="mt-1 text-[14px] text-os-faint">{note}</div>}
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
  const open = isOpen(song, { known, lessons });
  const from = lessonForSong(song.id);
  const shelf = shelfOf(song);
  const steps = ladder(song, state, play, recordings);
  const [hearing, setHearing] = useState(false);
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
    <Sheet open onClose={onClose} wide>
      <div className="space-y-5">
        <div>
          <h2 className="font-os-serif text-[2.4rem] leading-tight">{song.title}</h2>
          <div className="text-[1.2rem] text-os-muted">{byLine(song)}</div>
        </div>
        {(song.about || song.note) && <p className="text-[1.2rem] leading-relaxed">{song.about ?? song.note}</p>}
        {shelf === 'records' && <p className="text-[1.05rem] leading-relaxed text-os-muted">Here are its chords and its shape, in a key that suits the chords you know. The tune and the words are yours to bring: sing it, hum it, or play along with your own copy.</p>}
        {song.capo ? <p className="text-[1.05rem] text-os-muted">With a capo at fret {song.capo} it sounds in the key of the record.</p> : null}

        {chords.length > 0 && (
          <div className="flex flex-wrap items-end gap-4">
            {chords.map((c) => (
              <div key={c} className="flex flex-col items-center">
                <ChordDiagram chord={c} variant={song.variants?.[c]} width={104} />
                {!known.includes(c) && <span className="text-[13px] font-semibold text-os-hint-ink">new to you</span>}
              </div>
            ))}
          </div>
        )}
        {song.parts && song.parts.length > 1 && (
          <div className="flex flex-wrap gap-1.5">
            {song.parts.map((p, i) => (
              <span key={`${p.name}-${i}`} className="rounded-full bg-os-raised px-3 py-1.5 text-[15px] font-semibold text-os-muted">
                {p.name} <span className="font-normal text-os-faint">{p.to - p.from + 1}</span>
              </span>
            ))}
          </div>
        )}
        {!open && (
          <p className="rounded-2xl bg-os-hint/10 px-4 py-3 text-[1.05rem] text-os-hint-ink">
            {missing.length > 0
              ? `It uses ${missing.join(' and ')}, which ${missing.length === 1 ? 'is' : 'are'} still to come in the lessons. You can try it now all the same.`
              : from
                ? `It comes with the lesson ${from.title}. You can try it now all the same.`
                : 'It is a step ahead of the lessons so far. You can try it now all the same.'}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {steps.map((st) => (
            <span key={st.name} className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[15px] font-semibold ${st.done ? 'bg-os-ok/15 text-os-ok-ink' : 'bg-os-raised text-os-faint'}`}>
              {st.done && <Icon.Check size={15} />}
              {st.name}
            </span>
          ))}
          {speed && <span className="rounded-full bg-os-raised px-3 py-1.5 text-[15px] font-semibold text-os-muted">Best speed {speed.best}</span>}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {song.loop ? (
            <Button size="lg" onClick={() => go({ kind: 'loop', id: song.id })} icon={<Icon.Repeat size={20} />}>
              Play it round, a little faster
            </Button>
          ) : song.kind === 'strum' ? (
            <Button size="lg" onClick={() => go({ kind: 'band', id: song.id })} icon={<Icon.Play size={20} />}>
              Play it with the band
            </Button>
          ) : (
            <Button size="lg" onClick={() => go({ kind: 'song', id: song.id })} icon={<Icon.Steps size={20} />}>
              Learn it, step by step
            </Button>
          )}
          {(song.loop || song.kind === 'strum') && (
            <Button variant="soft" size="lg" onClick={() => go({ kind: 'song', id: song.id })} icon={<Icon.Steps size={20} />}>
              {song.loop ? 'Learn the notes first' : 'Learn it, step by step'}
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
              Change it
            </Button>
          )}
        </div>
        <button onClick={() => pickSong(song.id, !picked)} className="flex items-center gap-3 text-[1.1rem] font-medium text-os-muted">
          <span className={`flex h-7 w-7 items-center justify-center rounded-full border-2 ${picked ? 'border-os-ok bg-os-ok text-white' : 'border-os-line'}`}>{picked && <Icon.Check size={16} />}</span>
          {picked ? 'On your list. It will come up in your sessions.' : 'Put it on my list, so it comes up in my sessions'}
        </button>
      </div>
    </Sheet>
  );
}

export function SongsScreen({ onStart }: { onStart: (a: Activity) => void }) {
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
  const open = openId ? allSongs().find((s) => s.id === openId) : undefined;
  const shelves = useMemo(() => {
    const out: Record<Shelf, Song[]> = { jams: [], records: [], folk: [], styles: [], pieces: [], course: [], mine: [] };
    for (const s of allSongs()) out[shelfOf(s)].push(s);
    return out;
  }, [mySongs]); // eslint-disable-line react-hooks/exhaustive-deps
  const playSomething = () => {
    // Any one of the songs they can play, with the band, and not the one played last.
    const pool = book.set.filter((s) => s.kind === 'strum');
    if (pool.length === 0) return;
    const pick = pool.length > 1 ? pool.slice(1)[Math.floor(Math.random() * (pool.length - 1))] : pool[0];
    onStart({ kind: 'band', id: pick.id });
  };
  const hasRecords = shelves.records.length > 0;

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

        {hasRecords && twentyIn === undefined && (
          <Card className="p-6">
            <div className="text-[1.25rem] font-semibold">When were you twenty?</div>
            <p className="mt-1 text-[1.05rem] text-os-muted">People know the songs of their own youth best. Say when that was, and those songs come first.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {ERAS.map((y) => (
                <Button key={y} variant="soft" size="sm" onClick={() => setProfile({ twentyIn: y })}>
                  The {y === 2000 ? '2000s or later' : `${y}s`}
                </Button>
              ))}
            </div>
          </Card>
        )}

        {book.set.length > 0 && (
          <section>
            <Heading
              title={book.set.length === 1 ? 'One song you can play' : `${book.set.length} songs you can play`}
              text="Your set list."
              right={
                book.set.some((s) => s.kind === 'strum') ? (
                  <Button onClick={playSomething} icon={<Icon.Play size={18} />}>
                    Play something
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
            <Heading title="Ready for you now" text="You know every chord in these." />
            <div className="grid gap-3 sm:grid-cols-2">
              {tonight.map((s) => (
                <SongCard key={s.id} song={s} onOpen={() => setOpenId(s.id)} />
              ))}
            </div>
          </section>
        )}

        {book.near.length > 0 && (
          <section>
            <Heading title="One chord away" text="Each of these opens with one more chord." />
            <div className="grid gap-3 sm:grid-cols-2">
              {book.near.slice(0, 4).map(({ song, chord }) => (
                <SongCard key={song.id} song={song} onOpen={() => setOpenId(song.id)} mark={<span className="font-os-serif text-[1.05rem] font-semibold">{chord}</span>} note={`Opens with ${chord}`} />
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
        <p className="text-[1.1rem] leading-relaxed text-os-muted">Write in a song from music you own, for your own playing. It stays on this iPad. The app then plays it with you like any other: the band follows your chords, and the coach listens to you play.</p>
        <div className="mt-5 grid gap-3">
          <Button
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
              void f.text().then((t) => {
                const found = readSongs(t);
                if (!found || found.songs.length === 0) {
                  setFileNote('That file holds no songs for Open String. Nothing was added.');
                  return;
                }
                for (const song of found.songs) saveMySong(song);
                setFileNote(null);
                setAdding(false);
                setAll(true);
                if (found.songs.length === 1) setOpenId(found.songs[0].id);
              });
            }}
          />
          {fileNote && <p className="text-[1.05rem] text-os-hint-ink">{fileNote}</p>}
        </div>
      </Sheet>
    </div>
  );
}
