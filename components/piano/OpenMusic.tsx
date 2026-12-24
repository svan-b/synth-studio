'use client';

import { useRef, useState } from 'react';
import { CannotOpen, openMusic } from '@/lib/piano/import/open';
import { pieceFrom } from '@/lib/piano/import/keep';
import { defaultChoice, type Choice, type Sheet as Music } from '@/lib/piano/import/sheet';
import { MOST_OWN } from '@/lib/piano/content/own';
import { usePiano } from '@/lib/piano/learn/store';
import { Button, Sheet } from './ui';

/** Let the page draw itself before something that keeps it busy. */
const breathe = () => new Promise((done) => setTimeout(done, 30));

/**
 * The learner's own music, from a file. It goes straight onto the stand. Only
 * music for more than two staves, such as a song with a singer or a string
 * quartet, asks which of them the two hands are to play.
 */
export default function OpenMusic({ onOpen }: { onOpen: (pieceId: string) => void }) {
  const addOwn = usePiano((s) => s.addOwn);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [asking, setAsking] = useState<{ music: Music; choice: Choice } | null>(null);

  const keep = async (music: Music, choice?: Choice) => {
    setBusy(true);
    await breathe();
    try {
      const piece = pieceFrom(music, choice);
      setAsking(null);
      if (addOwn(piece)) onOpen(piece.id);
      else setTrouble(`There is room for ${MOST_OWN} pieces of your own. Take one away first, from the page where you play it.`);
    } catch {
      setAsking(null);
      setTrouble('This music could not be set out for two hands. If it is one part of something larger, try a file with the piano part alone.');
    } finally {
      setBusy(false);
    }
  };

  const read = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const music = await openMusic(file.name, new Uint8Array(await file.arrayBuffer()));
      if (music.staves.filter((s) => s.notes > 0).length > 2) {
        setAsking({ music, choice: defaultChoice(music) });
        setBusy(false);
      } else await keep(music);
    } catch (e) {
      setTrouble(e instanceof CannotOpen ? e.message : 'This file could not be read.');
      setBusy(false);
    }
  };

  const staves = asking?.music.staves.filter((s) => s.notes > 0) ?? [];
  const hand = (which: 'right' | 'left', title: string) => (
    <div className="min-w-0 flex-1">
      <div className="mb-2 font-semibold">{title}</div>
      <div className="space-y-2">
        {[...staves.map((s) => ({ id: s.id as string | null, name: s.name })), { id: null, name: 'Nothing' }].map((s) => {
          const on = asking?.choice[which] === s.id;
          return (
            <button
              key={s.id ?? 'none'}
              aria-pressed={on}
              onClick={() => asking && setAsking({ ...asking, choice: { ...asking.choice, [which]: s.id, leftFromChords: 'none' } })}
              className={`block min-h-12 w-full truncate rounded-xl px-4 py-2.5 text-left text-[1.1rem] font-medium ${on ? 'bg-mc-ink text-mc-bg' : 'bg-mc-raised text-mc-ink'}`}
            >
              {s.name}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <>
      <Button variant="soft" onClick={() => input.current?.click()} disabled={busy}>
        {busy ? 'Opening it' : 'Open your own music'}
      </Button>
      {/* Every kind of file can be picked: the iPad greys out kinds it has no name for, and these are among them. What cannot be opened is answered in words. */}
      <input
        ref={input}
        type="file"
        className="hidden"
        aria-label="A file of sheet music"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          void read(file);
        }}
      />
      <Sheet open={trouble !== null} onClose={() => setTrouble(null)} title="That did not open">
        <p className="text-[1.2rem] leading-relaxed">{trouble}</p>
        <div className="mt-6 flex justify-end">
          <Button onClick={() => setTrouble(null)}>All right</Button>
        </div>
      </Sheet>
      <Sheet open={asking !== null} onClose={() => setAsking(null)} title="What will your hands play?" wide>
        <p className="mb-5 text-[1.15rem] leading-snug text-mc-muted">This music has more parts than two hands can hold.</p>
        <div className="flex gap-5">
          {hand('left', 'Left hand')}
          {hand('right', 'Right hand')}
        </div>
        <Button className="mt-6 w-full" disabled={busy || !asking || (asking.choice.left === null && asking.choice.right === null)} onClick={() => asking && void keep(asking.music, asking.choice)}>
          Open it
        </Button>
      </Sheet>
    </>
  );
}
