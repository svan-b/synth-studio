'use client';

/**
 * The page to play from when there is nothing to learn: a band waiting, and
 * one large button. Under it are rounds of chords that belong to everyone,
 * with the ones the learner can already hold first, and the jams they kept.
 */

import { useMemo } from 'react';
import { allSongs, shelfOf } from '@/lib/guitar/content/catalog';
import type { Song } from '@/lib/guitar/content/types';
import { barsIn, chordsIn, newIn, roundOfSong, saidOnce } from '@/lib/guitar/jam/chords';
import { useKnownChords } from './hooks';
import { useOwnJams } from './JamRoom';
import { Players } from './Players';
import type { Activity } from './Screens';
import { inksOf, lampsOf } from './Sleeve';
import { Icon } from './ui';

/** A round on a card, its chords as large as they will go, in its own colours. */
function RoundCard({ song, known, onOpen }: { song: Song; known: string[]; onOpen: () => void }) {
  const [paper, ink] = inksOf(song.id);
  const round = roundOfSong(song);
  if (!round) return null;
  const bars = barsIn(round).map((b) => saidOnce(b).join(' '));
  // A long round is shown by its different chords, and a short one as it goes.
  const shown = bars.length > 4 ? chordsIn(round) : bars;
  const fresh = newIn(round.chords, known);
  const letters = shown.join(' ').length;
  return (
    <button onClick={onOpen} className="flex min-h-[11.5rem] flex-col justify-between gap-4 rounded-[1.6rem] p-5 text-left active:opacity-85" style={{ background: paper, color: ink, containerType: 'inline-size' }} aria-label={`${song.title}. ${shown.join(', ')}`}>
      <span className="os-poster flex flex-wrap gap-x-[0.34em]" style={{ fontSize: `min(3.7rem, ${(100 / (0.5 * Math.max(6, letters))).toFixed(1)}cqw)` }}>
        {shown.map((c, i) => (
          <span key={i}>{c}</span>
        ))}
      </span>
      <span>
        <span className="block text-[1.2rem] font-semibold leading-tight">{song.title}</span>
        <span className="mt-0.5 block text-[1.02rem] font-medium opacity-80">{fresh.length > 0 ? `${fresh.join(' and ')} ${fresh.length > 1 ? 'are' : 'is'} new to you` : `${song.tempo} beats a minute`}</span>
      </span>
    </button>
  );
}

export function JamScreen({ onStart }: { onStart: (a: Activity) => void }) {
  const known = useKnownChords();
  const own = useOwnJams();
  const rounds = useMemo(() => {
    const all = allSongs().filter((s) => shelfOf(s) === 'jams');
    const far = (s: Song) => newIn(roundOfSong(s)?.chords ?? [], known).length;
    return all.map((s, i) => ({ s, i, far: far(s) })).sort((a, b) => a.far - b.far || a.i - b.i);
  }, [known]);
  return (
    <div className="os-scroll h-full">
      <section className="os-stage flex min-h-[58vh] flex-col justify-between overflow-hidden landscape:relative portrait:min-h-[56vh]" style={lampsOf('open-road')}>
        <div className="relative z-10 px-8 pt-7 landscape:max-w-[62%] landscape:pb-7">
          <h1 className="os-poster max-w-[11ch] text-[5.6rem] portrait:max-w-none">Strum, and they join in</h1>
          <p className="os-say mt-3 max-w-[46ch] landscape:text-[1.4rem]">Go round a few chords twice. The band hears which they are and how fast, and comes in behind you.</p>
          <div className="mt-6 flex flex-wrap gap-3 landscape:flex-col landscape:items-start">
            <button onClick={() => onStart({ kind: 'jam', start: 'listen' })} className="flex h-[5rem] items-center gap-4 rounded-full bg-os-ink pl-8 pr-10 text-[1.65rem] font-bold text-os-bg active:opacity-80">
              <Icon.Mic size={28} />
              Start strumming
            </button>
            <button onClick={() => onStart({ kind: 'jam', start: 'choose' })} className="h-[5rem] rounded-full border-2 border-os-ink/70 px-8 text-[1.3rem] font-semibold active:bg-os-raised landscape:h-[4rem]">
              Choose the chords
            </button>
          </div>
        </div>
        <Players songId="open-road" playing={false} lights="up" className="landscape:absolute landscape:-bottom-1 landscape:right-3 landscape:h-[15rem] landscape:w-auto portrait:mx-auto portrait:mt-8 portrait:h-[15rem] portrait:w-auto" />
      </section>

      <div className="space-y-9 px-7 pb-16 pt-7">
        {own.length > 0 && (
          <section>
            <h2 className="os-title text-[1.6rem]">Your jams</h2>
            <div className="mt-3 grid grid-cols-2 gap-4 landscape:grid-cols-3">
              {own.map((s) => (
                <RoundCard key={s.id} song={s} known={known} onOpen={() => onStart({ kind: 'jam', start: s.id })} />
              ))}
            </div>
          </section>
        )}
        <section>
          <h2 className="os-title text-[1.6rem]">Rounds that belong to everyone</h2>
          <p className="mt-1 text-[1.1rem] text-os-muted">A few chords in a good order, and hundreds of songs stand on them. The band goes round for as long as you like.</p>
          <div className="mt-4 grid grid-cols-2 gap-4 landscape:grid-cols-3">
            {rounds.map(({ s }) => (
              <RoundCard key={s.id} song={s} known={known} onOpen={() => onStart({ kind: 'jam', start: s.id })} />
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
