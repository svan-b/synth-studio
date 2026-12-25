'use client';

import { useMemo, type ReactNode } from 'react';
import { jukebox } from '@/lib/piano/audio/jukebox';
import { bookEntries, bookShelves, currentStage, entryOf, getPiece, ownEntries, partLabel, pieceInfo, pieceScore, type BookEntry } from '@/lib/piano/content/catalog';
import { newPieceState, pieceProgress, standing, type PieceState } from '@/lib/piano/learn/coach';
import { musicDone } from '@/lib/piano/learn/music';
import { currentSong, nextPart } from '@/lib/piano/learn/planner';
import { usePiano, type LessonProgress } from '@/lib/piano/learn/store';
import { PART_NAME, togetherOf } from '@/lib/piano/learn/together';
import { useJukebox, usePlaysAlong } from './hooks';
import OpenMusic from './OpenMusic';
import { Button, Card, Icon, IconButton } from './ui';

/**
 * The songbook: music the learner chooses for themselves. Nothing in it is
 * locked. Every piece can be heard with one touch, and says what the learner
 * could play of it today. The one they play becomes their song, and opens
 * every session until it is learned.
 */

type Open = (pieceId: string) => void;

/**
 * The one play button. It plays the piece from its beginning, and a second
 * touch stops it. Around it stands how far the learner has come with it.
 */
export function Hear({ name, title, now, progress = 0, onHear }: { name: string; title: string; now: string | null; progress?: number; onHear: () => void }) {
  const on = now === name;
  const round = 2 * Math.PI * 27;
  return (
    <span className="relative flex h-[3.75rem] w-[3.75rem] shrink-0 items-center justify-center">
      {progress > 0 && (
        <svg viewBox="0 0 60 60" className="absolute inset-0 -rotate-90" aria-hidden="true">
          <circle cx="30" cy="30" r="27" fill="none" strokeWidth="4" className="stroke-mc-line" />
          <circle cx="30" cy="30" r="27" fill="none" strokeWidth="4" strokeLinecap="round" strokeDasharray={`${round * Math.min(1, progress)} ${round}`} className="stroke-mc-ok" />
        </svg>
      )}
      <button
        onClick={onHear}
        aria-label={on ? `Stop ${title}` : `Hear ${title}`}
        className={`relative flex items-center justify-center rounded-full transition-transform active:scale-95 ${progress > 0 ? 'h-11 w-11' : 'h-[3.25rem] w-[3.25rem]'} ${on ? 'bg-mc-ink text-mc-bg' : 'bg-mc-raised text-mc-ink'}`}
      >
        {on ? <Icon.Stop size={20} /> : <Icon.Play size={20} />}
      </button>
    </span>
  );
}

function size(id: string): string {
  const info = pieceInfo(id);
  return `${info.hands.length === 2 ? 'Both hands' : info.hands[0] === 'R' ? 'Right hand' : 'Left hand'}, ${info.measures} measures`;
}

/**
 * What the learner could do with a piece now: where they are in it, or for one that leans on lessons
 * still ahead, the part of it they can play today while the app plays the rest.
 */
function useWithin(): (id: string, needs: string[]) => string {
  const lessons = usePiano((s) => s.lessons);
  const pieces = usePiano((s) => s.pieces);
  const along = usePlaysAlong();
  const stage = useMemo(() => currentStage((id) => lessons[id]?.done === true), [lessons]);
  return (id, needs) => {
    const state = pieces[id];
    const info = pieceInfo(id);
    if (state) return musicDone(info, state)[0] ?? standing(info, state);
    const ahead = needs.some((n) => !(lessons as Record<string, LessonProgress>)[n]?.done);
    const share = ahead && along ? togetherOf(info, newPieceState(info), pieceScore(id), stage) : null;
    return share ? `You play ${PART_NAME[share.part]}` : size(id);
  };
}

/** A piece on a shelf or in a list: the button to hear it, its name, and what the learner can do with it today. */
function PieceCard({
  id,
  title,
  composer,
  line,
  progress,
  mine,
  now,
  onOpen,
  children,
  className,
}: {
  id: string;
  title: string;
  composer: string;
  line: string;
  /** How far along it is, from 0 to 1. */
  progress?: number;
  /** The song the learner chose, which stands at the head of the page as well. */
  mine?: boolean;
  now: string | null;
  onOpen: () => void;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex flex-col rounded-2xl border bg-mc-surface ${mine ? 'border-mc-ink' : 'border-mc-line'} ${className ?? ''}`}>
      {/* All of the card opens the piece, except the play button that lies over it. */}
      <div className="relative flex min-h-[7rem] flex-1 items-center gap-3.5 py-4 pl-4 pr-5">
        <button onClick={onOpen} aria-label={`Open ${title}`} className="absolute inset-0 rounded-2xl active:bg-mc-ink/5" />
        <div className="relative">
          <Hear name={id} title={title} now={now} progress={progress} onHear={() => jukebox.piece(id)} />
        </div>
        <div className="pointer-events-none relative min-w-0 flex-1">
          <div className="font-mc-serif text-[1.4rem] leading-tight">{title}</div>
          <div className="mt-0.5 truncate text-[1.05rem] text-mc-muted">{composer}</div>
          <div className="mt-1 text-[1.05rem] font-medium leading-snug">{line}</div>
        </div>
      </div>
      {children}
    </div>
  );
}

const credit = (id: string) => {
  const p = getPiece(id);
  return p.composer ?? (p.own ? 'Your own music' : p.shelf ? 'Written for this course' : 'A study written for this course');
};

/** The song the learner chose, at the head of the page: how far it has come, and the way back into it. */
export function YourSong({ now, onOpen }: { now: string | null; onOpen: Open }) {
  const song = usePiano((s) => s.profile.song);
  const pieces = usePiano((s) => s.pieces);
  const id = currentSong(song, pieces);
  const entry = id ? entryOf(id) : undefined;
  const along = usePlaysAlong();
  if (!id || !entry) {
    return (
      <p className="text-[1.25rem] leading-snug text-mc-muted">
        {along ? 'Pick anything you love. You play a part you can, and the app plays the rest.' : 'Pick anything you love. We take it a phrase at a time.'}
      </p>
    );
  }
  const info = pieceInfo(id);
  const progress = pieceProgress(info, pieces[id]);
  const label = partLabel(entry, id);
  return (
    <Card className="flex flex-wrap items-center gap-5 px-6 py-5">
      <Hear name={id} title={entry.title} now={now} progress={progress} onHear={() => jukebox.piece(id)} />
      <div className="min-w-0 flex-1">
        <div className="text-[1.05rem] font-semibold text-mc-muted">Your song</div>
        <h2 className="font-mc-serif text-[2rem] leading-tight">{entry.title}</h2>
        <div className="mt-0.5 text-[1.15rem] text-mc-muted">
          {label ? `${label}. ` : ''}
          {standing(info, pieces[id])}
        </div>
      </div>
      <Button onClick={() => onOpen(id)} className="shrink-0">
        {progress === 0 ? 'Start it' : 'Carry on'}
      </Button>
    </Card>
  );
}

function EntryCard({ entry, now, onOpen, within }: { entry: BookEntry; now: string | null; onOpen: Open; within: (id: string, needs: string[]) => string }) {
  const pieces = usePiano((s) => s.pieces);
  const song = usePiano((s) => s.profile.song);
  const current = currentSong(song, pieces);
  const mine = current !== null && entry.parts.includes(current);
  const next = nextPart(entry, pieces);
  const at = next ?? entry.parts[entry.parts.length - 1];
  const last = entry.parts[entry.parts.length - 1];
  const each = entry.parts.map((id) => pieceProgress(pieceInfo(id), pieces[id]));
  const progress = each.reduce((a, b) => a + b, 0) / each.length;
  // The parts of a longer work appear once one of them has been played. Until then there is one thing to open.
  const parts = entry.parts.length > 1 && entry.parts.some((id) => pieces[id]);
  return (
    <PieceCard
      id={last}
      title={entry.title}
      composer={entry.composer ?? (entry.shelf === 'own' ? 'Your own music' : 'Written for this course')}
      line={within(at, entry.needs)}
      progress={progress}
      mine={mine}
      now={now}
      onOpen={() => onOpen(at)}
      className="w-[19.5rem] shrink-0 snap-start"
    >
      {parts && (
        <div className="flex gap-2 border-t border-mc-line px-4 py-3">
          {entry.parts.map((id) => {
            const learned = pieces[id]?.learned === true;
            return (
              <button
                key={id}
                onClick={() => onOpen(id)}
                aria-label={`${entry.title}, ${partLabel(entry, id)}${learned ? ', learned' : ''}`}
                className={`flex min-h-11 flex-auto items-center justify-center gap-1 whitespace-nowrap rounded-xl px-1.5 text-[1rem] font-semibold ${
                  learned ? 'bg-mc-ok/15 text-mc-ok-ink' : id === at ? 'bg-mc-ink text-mc-bg' : 'bg-mc-bg text-mc-muted'
                }`}
              >
                {learned && <Icon.Check size={16} />}
                {partLabel(entry, id)}
              </button>
            );
          })}
        </div>
      )}
    </PieceCard>
  );
}

/** The learner's own music and the songbook, shelf by shelf, each a row to swipe along. */
export function Shelves({ now, onOpen }: { now: string | null; onOpen: Open }) {
  const own = usePiano((s) => s.own);
  const within = useWithin();
  const shelves = useMemo(() => {
    void own;
    return [{ id: 'own', title: 'Yours', entries: ownEntries() }, ...bookShelves().map((s) => ({ id: s.id as string, title: s.title, entries: bookEntries().filter((e) => e.shelf === s.id) }))];
  }, [own]);
  return (
    <>
      {shelves
        .filter((s) => s.entries.length > 0)
        .map((shelf) => (
          <section key={shelf.id}>
            <h2 className="mb-3 font-mc-serif text-[1.75rem] leading-tight">{shelf.title}</h2>
            {/* The row runs to the edge of the page, so the card cut off at the right says there is more. */}
            <div className="mc-bleed flex snap-x gap-3 overflow-x-auto pb-2">
              {shelf.entries.map((e) => (
                <EntryCard key={e.id} entry={e} now={now} onOpen={onOpen} within={within} />
              ))}
            </div>
          </section>
        ))}
    </>
  );
}

/**
 * The first evening, after the first tune: the learner picks the piece they
 * want most, and plays a part of it there and then.
 */
export function ChoosePiece({ onPick, onLessons, onClose }: { onPick: Open; onLessons: () => void; onClose: () => void }) {
  const now = useJukebox();
  return (
    <div className="absolute inset-0 z-40 flex flex-col bg-mc-bg mc-safe-top mc-safe-bottom">
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 px-4">
        <IconButton label="Close" onClick={onClose}>
          <Icon.Close />
        </IconButton>
        <Button variant="ghost" onClick={onLessons}>
          Go on with the lessons
        </Button>
      </header>
      <div className="mc-scroll mc-page min-h-0 flex-1">
        <div className="mx-auto w-full max-w-5xl px-8 pb-16 pt-2">
          <div className="mb-8 flex items-end justify-between gap-6">
            <div>
              <h1 className="font-mc-serif text-[3rem] leading-none">Choose your piece</h1>
              <p className="mt-3 max-w-2xl text-[1.25rem] leading-snug text-mc-muted">You play a part you can. The app plays the rest, and waits for you.</p>
            </div>
            <OpenMusic onOpen={onPick} />
          </div>
          <div className="space-y-9">
            <Shelves now={now} onOpen={onPick} />
          </div>
        </div>
      </div>
    </div>
  );
}

/** Pieces of the course in a grid, with the same button to hear each of them. */
export function PieceGrid({ ids, now, onOpen }: { ids: string[]; now: string | null; onOpen: Open }) {
  const pieces = usePiano((s) => s.pieces) as Record<string, PieceState>;
  const within = useWithin();
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {ids.map((id) => (
        <PieceCard
          key={id}
          id={id}
          title={getPiece(id).title}
          composer={credit(id)}
          line={within(id, [])}
          progress={pieceProgress(pieceInfo(id), pieces[id])}
          now={now}
          onOpen={() => onOpen(id)}
        />
      ))}
    </div>
  );
}
