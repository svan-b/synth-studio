'use client';

import { useMemo } from 'react';
import { bookEntries, bookShelves, entryOf, getLesson, partLabel, pieceInfo, type BookEntry } from '@/lib/piano/content/catalog';
import { pieceProgress, type PieceState } from '@/lib/piano/learn/coach';
import { currentSong, nextPart, songChoices } from '@/lib/piano/learn/planner';
import { usePiano, type LessonProgress } from '@/lib/piano/learn/store';
import { Button, Card, Icon, Pill, ProgressBar } from './ui';

/**
 * The songbook: music the learner chooses for themselves. Nothing in it is
 * locked. A song says which lessons it leans on, and the choice is theirs.
 * The one they choose becomes their song, with a place in every session.
 */

type Open = (pieceId: string) => void;

/** Lessons a song leans on that the learner has not taken, by title. */
function stillAhead(entry: BookEntry, lessons: Record<string, LessonProgress>): string[] {
  return entry.needs.filter((id) => !lessons[id]?.done).map((id) => getLesson(id).title);
}

/** How much of a song is learned, over all its parts. */
function entryProgress(entry: BookEntry, pieces: Record<string, PieceState>): number {
  const each = entry.parts.map((id) => pieceProgress(pieceInfo(id), pieces[id]));
  return each.reduce((a, b) => a + b, 0) / Math.max(1, each.length);
}

function size(id: string): string {
  const info = pieceInfo(id);
  return `${info.hands.length === 2 ? 'Both hands' : info.hands[0] === 'R' ? 'Right hand' : 'Left hand'}, ${info.measures} measures`;
}

/** Opens a song, and makes it the learner's own song unless it is already learned. */
function useChoose(onOpen: Open): (entry: BookEntry, part?: string) => void {
  const pieces = usePiano((s) => s.pieces);
  const setProfile = usePiano((s) => s.setProfile);
  return (entry, part) => {
    const id = part ?? nextPart(entry, pieces) ?? entry.parts[entry.parts.length - 1];
    // The part that is opened is kept as the song. Once it is learned the song moves on to the next part by itself.
    if (!pieces[id]?.learned) setProfile({ song: id });
    onOpen(id);
  };
}

/** The song the learner chose, at the head of the page: what it is, how far it has come, and the way back into it. */
export function YourSong({ onOpen }: { onOpen: Open }) {
  const song = usePiano((s) => s.profile.song);
  const pieces = usePiano((s) => s.pieces);
  const id = currentSong(song, pieces);
  if (!id) return null;
  const entry = entryOf(id);
  if (!entry) return null;
  const progress = pieceProgress(pieceInfo(id), pieces[id]);
  const label = partLabel(entry, id);
  const left = entry.parts.filter((p) => !pieces[p]?.learned).length;
  return (
    <Card className="p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="text-[0.95rem] font-semibold uppercase tracking-widest text-mc-muted">Your song</div>
          <h2 className="mt-1 font-mc-serif text-[2rem] leading-tight">{entry.title}</h2>
          <div className="text-[1.05rem] text-mc-muted">
            {entry.composer ?? 'Written for this course'}
            {label === '' ? '' : label === 'Whole' ? ', the whole of it' : `, ${label.toLowerCase()} of ${entry.parts.length - 1}`}
          </div>
        </div>
        <Button onClick={() => onOpen(id)} icon={<Icon.Play size={20} />} className="shrink-0">
          {progress === 0 ? 'Start it' : 'Carry on'}
        </Button>
      </div>
      <div className="mt-4 flex items-center gap-3">
        <ProgressBar value={progress} tone="ok" />
        <span className="w-12 shrink-0 text-right text-[0.95rem] tabular-nums text-mc-muted">{Math.round(progress * 100)}%</span>
      </div>
      <p className="mt-3 text-[1.05rem] leading-snug text-mc-muted">
        A few minutes of every session go to it until it is yours{left > 1 ? ', a part at a time' : ''}. Open another song whenever you like and it takes this one&apos;s place. Your
        place in each is kept.
      </p>
    </Card>
  );
}

function EntryCard({ entry, onOpen }: { entry: BookEntry; onOpen: Open }) {
  const lessons = usePiano((s) => s.lessons);
  const pieces = usePiano((s) => s.pieces);
  const song = usePiano((s) => s.profile.song);
  const choose = useChoose(onOpen);
  const now = currentSong(song, pieces);
  const mine = now !== null && entry.parts.includes(now);
  const learned = nextPart(entry, pieces) === null;
  const progress = entryProgress(entry, pieces);
  const ahead = stillAhead(entry, lessons);
  const last = entry.parts[entry.parts.length - 1];
  return (
    <div className={`flex w-[19.5rem] shrink-0 snap-start flex-col rounded-2xl border bg-mc-surface ${mine ? 'border-mc-ink' : 'border-mc-line'}`}>
      <button onClick={() => choose(entry)} className="flex flex-1 flex-col p-5 text-left transition-transform active:scale-[0.99]">
        <div className="flex w-full items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="font-mc-serif text-[1.45rem] leading-tight">{entry.title}</div>
            <div className="mt-0.5 truncate text-[1rem] text-mc-muted">{entry.composer ?? 'Written for this course'}</div>
          </div>
          {learned ? (
            <span className="shrink-0">
              <Pill tone="ok">Learned</Pill>
            </span>
          ) : mine ? (
            <span className="shrink-0">
              <Pill tone="accent">Your song</Pill>
            </span>
          ) : null}
        </div>
        <p className="mt-3 text-[1.05rem] leading-snug text-mc-muted">{entry.blurb}</p>
        <div className="mt-auto w-full pt-4">
          {progress > 0 && !learned && (
            <div className="mb-2 flex items-center gap-3">
              <ProgressBar value={progress} tone="ok" />
              <span className="w-10 shrink-0 text-right text-[0.85rem] tabular-nums text-mc-muted">{Math.round(progress * 100)}%</span>
            </div>
          )}
          <div className="text-[0.95rem] text-mc-muted">{size(last)}</div>
          {ahead.length > 0 && !learned && (
            <div className="mt-1 text-[0.95rem] leading-snug text-mc-muted">
              Leans on {ahead.length === 1 ? 'a lesson' : 'lessons'} still ahead: {ahead.slice(0, 2).join(', ')}
              {ahead.length > 2 ? ` and ${ahead.length - 2} more` : ''}.
            </div>
          )}
        </div>
      </button>
      {entry.parts.length > 1 && (
        <div className="flex gap-2 border-t border-mc-line px-4 py-3">
          {entry.parts.map((id) => {
            const state = pieces[id];
            const done = state?.learned === true;
            const here = now === id;
            return (
              <button
                key={id}
                onClick={() => choose(entry, id)}
                aria-label={`${entry.title}, ${partLabel(entry, id)}${done ? ', learned' : ''}`}
                className={`flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl px-2 text-[0.95rem] font-semibold ${
                  done ? 'bg-mc-ok/15 text-mc-ok' : here ? 'bg-mc-ink text-mc-bg' : 'bg-mc-bg text-mc-muted'
                }`}
              >
                {done && <Icon.Check size={16} />}
                {partLabel(entry, id)}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** The shelves of the songbook, each a row to swipe along. */
export function Shelves({ onOpen }: { onOpen: Open }) {
  const entries = bookEntries();
  return (
    <div className="space-y-7">
      {bookShelves()
        .filter((shelf) => entries.some((e) => e.shelf === shelf.id))
        .map((shelf) => (
          <div key={shelf.id}>
            <h3 className="text-[1.25rem] font-semibold">{shelf.title}</h3>
            <p className="mb-3 text-[1.05rem] text-mc-muted">{shelf.note}</p>
            {/* The row runs to the edge of the page, so the card cut off at the right says there is more. */}
            <div className="-mx-8 flex snap-x scroll-px-8 gap-3 overflow-x-auto px-8 pb-2">
              {entries
                .filter((e) => e.shelf === shelf.id)
                .map((e) => (
                  <EntryCard key={e.id} entry={e} onOpen={onOpen} />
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
  const lessons = usePiano((s) => s.lessons);
  const pieces = usePiano((s) => s.pieces);
  const song = usePiano((s) => s.profile.song);
  const setProfile = usePiano((s) => s.setProfile);
  const choose = useChoose(onOpen);
  const choices = useMemo(() => songChoices(lessons, pieces), [lessons, pieces]);
  if (song === 'none' || currentSong(song, pieces) !== null || choices.length === 0) return null;
  // Both hands have to have met before a song for two hands is a fair offer.
  if (!lessons['hands-together']?.done) return null;
  const finished = song ? entryOf(song) : undefined;
  return (
    <Card className="p-5">
      <div className="text-[0.9rem] font-semibold uppercase tracking-widest text-mc-muted">{finished ? 'Your next song' : 'A song of your own'}</div>
      <p className="mt-2 text-[1.05rem] leading-snug text-mc-muted">
        {finished ? `You learned ${finished.title}. ` : ''}Choose one and a few minutes of every session go to it, beside the course.
      </p>
      <div className="mt-3 space-y-2">
        {choices.map((e) => (
          <button key={e.id} onClick={() => choose(e)} className="block w-full rounded-xl bg-mc-bg px-4 py-3 text-left active:bg-mc-raised">
            <div className="font-semibold leading-snug">{e.title}</div>
            <div className="truncate text-[1rem] text-mc-muted">{e.composer ?? 'Written for this course'}</div>
          </button>
        ))}
      </div>
      <div className="mt-2 flex items-center justify-between gap-3">
        <button onClick={onSeeAll} className="min-h-11 text-[1.05rem] font-semibold underline underline-offset-4">
          See them all
        </button>
        <button onClick={() => setProfile({ song: 'none' })} className="min-h-11 text-[1.05rem] font-semibold text-mc-muted underline underline-offset-4">
          Not now
        </button>
      </div>
    </Card>
  );
}
