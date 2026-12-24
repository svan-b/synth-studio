'use client';

import { allSongs, shelfOf } from '@/lib/guitar/content/catalog';
import type { Activity } from './Screens';
import { Page } from './Screens';
import { SleeveCard } from './Songbook';

export function JamScreen({ onStart }: { onStart: (a: Activity) => void }) {
  return (
    <Page title="Jam">
      <div className="grid grid-cols-3 gap-6 landscape:grid-cols-5">
        {allSongs()
          .filter((s) => shelfOf(s) === 'jams')
          .map((s) => (
            <SleeveCard key={s.id} song={s} onOpen={() => onStart({ kind: 'band', id: s.id })} />
          ))}
      </div>
    </Page>
  );
}
