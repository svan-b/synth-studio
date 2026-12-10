'use client';

import { useMemo } from 'react';
import { bookShelves, bookSongs, chordsKnown, getSong, hasSong, songChords, songInfo } from '@/lib/guitar/content/catalog';
import type { Song } from '@/lib/guitar/content/types';
import { songProgress } from '@/lib/guitar/learn/coach';
import { chosenSong, songChoices, songOpen } from '@/lib/guitar/learn/planner';
import { useGuitar } from '@/lib/guitar/learn/store';
import { Button, Card, Icon, Pill, ProgressBar } from './ui';

/**
 * The songbook: songs the learner picks for themselves. Each opens once its
 * chords are taught. The one they pick becomes their song, with a place in
 * every session beside the course's own.
 */

type Open = (songId: string) => void;

/** Opens a song, and makes it the learner's own unless it is already learned. */
function useChoose(onOpen: Open): (id: string) => void {
  const songs = useGuitar((s) => s.songs);
  const setProfile = useGuitar((s) => s.setProfile);
  return (id) => {
    if (!songs[id]?.learned) setProfile({ song: id });
    onOpen(id);
  };
}

function kindWords(s: Song): string {
  return s.kind === 'strum' ? 'Strummed, with the words' : s.kind === 'pick' ? 'Picked chords' : 'A tune to pick';
}

/** The song the learner chose, at the head of the Songs page: how far it has come, and the way back into it. */
export function YourSong({ onOpen }: { onOpen: Open }) {
  const song = useGuitar((s) => s.profile.song);
  const songs = useGuitar((s) => s.songs);
  const id = chosenSong(song, songs);
  if (!id) return null;
  const s = getSong(id);
  const progress = songProgress(songInfo(id), songs[id]);
  return (
    <Card className="p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="text-xs font-semibold uppercase tracking-widest text-os-faint">Your song</div>
          <h2 className="mt-1 font-os-serif text-[2rem] leading-tight">{s.title}</h2>
          <div className="text-[1.05rem] text-os-muted">{s.origin}</div>
        </div>
        <Button onClick={() => onOpen(id)} icon={<Icon.Play size={20} />} className="shrink-0">
          {progress === 0 ? 'Start it' : 'Carry on'}
        </Button>
      </div>
      <div className="mt-4 flex items-center gap-3">
        <ProgressBar value={progress} tone="ok" />
        <span className="w-12 shrink-0 text-right text-[15px] tabular-nums text-os-muted">{Math.round(progress * 100)}%</span>
      </div>
      <p className="mt-3 text-[1.05rem] leading-snug text-os-muted">
        A few minutes of every session go to it until it is yours. Open another song from the book whenever you like and it takes this one&apos;s place. Your place in each is kept.
      </p>
    </Card>
  );
}

function SongCard({ song, onOpen }: { song: Song; onOpen: Open }) {
  const lessons = useGuitar((s) => s.lessons);
  const songs = useGuitar((s) => s.songs);
  const chosen = useGuitar((s) => s.profile.song);
  const choose = useChoose(onOpen);
  const known = useMemo(() => chordsKnown((id) => lessons[id]?.done === true), [lessons]);
  const chords = songChords(song.id);
  const missing = chords.filter((c) => !known.includes(c));
  const state = songs[song.id];
  const learned = state?.learned === true;
  // A song already begun stays open, whatever the lessons say.
  const open = learned || state !== undefined || songOpen(song.id, lessons, known);
  const mine = chosenSong(chosen, songs) === song.id;
  const progress = songProgress(songInfo(song.id), state);
  return (
    <button
      disabled={!open}
      onClick={() => choose(song.id)}
      className={`flex w-[19rem] shrink-0 snap-start flex-col rounded-2xl border bg-os-surface p-5 text-left transition-transform active:scale-[0.99] ${mine ? 'border-os-ink' : 'border-os-line'} ${open ? '' : 'opacity-60'}`}
    >
      <div className="flex w-full items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-os-serif text-[1.45rem] leading-tight">{song.title}</div>
          <div className="mt-0.5 truncate text-[15px] text-os-muted">{song.origin}</div>
        </div>
        {learned ? (
          <span className="shrink-0">
            <Pill tone="ok">Learned</Pill>
          </span>
        ) : mine ? (
          <span className="shrink-0">
            <Pill tone="accent">Your song</Pill>
          </span>
        ) : !open ? (
          <Icon.Lock size={18} className="mt-1 shrink-0 text-os-faint" />
        ) : null}
      </div>
      <p className="mt-3 text-[1.05rem] leading-snug text-os-muted">{song.blurb}</p>
      <div className="mt-auto w-full pt-4">
        {progress > 0 && !learned && (
          <div className="mb-2 flex items-center gap-3">
            <ProgressBar value={progress} tone="ok" />
            <span className="w-10 shrink-0 text-right text-[13px] tabular-nums text-os-muted">{Math.round(progress * 100)}%</span>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-1">
          {chords.length === 0 ? (
            <span className="text-[15px] text-os-muted">{kindWords(song)}</span>
          ) : (
            chords.map((c) => (
              <Pill key={c} tone={known.includes(c) ? 'muted' : 'hint'}>
                {c}
              </Pill>
            ))
          )}
        </div>
        {!open && (
          <div className="mt-1.5 text-[13px] leading-snug text-os-faint">
            {missing.length > 0 ? `Opens once the lessons have taught ${missing.join(' and ')}` : `Opens in stage ${song.stage}`}
          </div>
        )}
      </div>
    </button>
  );
}

/** The shelves of the songbook, each a row to swipe along. */
export function Shelves({ onOpen }: { onOpen: Open }) {
  const book = bookSongs();
  return (
    <div className="space-y-7">
      {bookShelves().map((shelf) => (
        <div key={shelf.id}>
          <h3 className="text-[1.25rem] font-semibold">{shelf.title}</h3>
          <p className="mb-3 text-[1.05rem] text-os-muted">{shelf.note}</p>
          {/* The row runs to the edge of the page, so the card cut off at the right says there is more. */}
          <div className="-mx-7 flex snap-x scroll-px-7 gap-3 overflow-x-auto px-7 pb-2">
            {book
              .filter((s) => s.shelf === shelf.id)
              .sort((a, b) => a.stage - b.stage)
              .map((s) => (
                <SongCard key={s.id} song={s} onOpen={onOpen} />
              ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * On the Today page, for a learner with no song of their own: three to choose between, the nearest to
 * what they can play. Choosing is offered, never pressed. "Not now" puts it away.
 */
export function SongChoice({ onOpen, onSeeAll }: { onOpen: Open; onSeeAll: () => void }) {
  const lessons = useGuitar((s) => s.lessons);
  const songs = useGuitar((s) => s.songs);
  const song = useGuitar((s) => s.profile.song);
  const setProfile = useGuitar((s) => s.setProfile);
  const choose = useChoose(onOpen);
  const choices = useMemo(() => songChoices(lessons, songs), [lessons, songs]);
  if (song === 'none' || chosenSong(song, songs) !== null || choices.length === 0) return null;
  const finished = song && hasSong(song) && songs[song]?.learned ? getSong(song) : undefined;
  return (
    <Card className="p-5">
      <div className="text-xs font-semibold uppercase tracking-widest text-os-faint">{finished ? 'Your next song' : 'A song of your own'}</div>
      <p className="mt-2 text-[1.05rem] leading-snug text-os-muted">
        {finished ? `You learned ${finished.title}. ` : ''}Choose one and a few minutes of every session go to it, beside the course.
      </p>
      <div className="mt-3 space-y-2">
        {choices.map((s) => (
          <button key={s.id} onClick={() => choose(s.id)} className="block w-full rounded-xl bg-os-bg px-4 py-3 text-left active:bg-os-raised">
            <div className="font-semibold leading-snug">{s.title}</div>
            <div className="truncate text-[15px] text-os-muted">{s.kind === 'strum' ? songChords(s.id).join(' ') : kindWords(s)}</div>
          </button>
        ))}
      </div>
      <div className="mt-2 flex items-center justify-between gap-3">
        <button onClick={onSeeAll} className="min-h-11 text-[1.05rem] font-semibold underline underline-offset-4">
          See them all
        </button>
        <button onClick={() => setProfile({ song: 'none' })} className="min-h-11 text-[1.05rem] font-semibold text-os-muted underline underline-offset-4">
          Not now
        </button>
      </div>
    </Card>
  );
}
