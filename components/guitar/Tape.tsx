'use client';

/**
 * A song's own recording, on the screens that play it: finding it on the
 * device, and putting right what the ear got wrong in the chart it wrote.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { RecordPlayer, decodeSound } from '@/lib/guitar/audio/record';
import { playStep } from '@/lib/guitar/audio/transport';
import { songCapo } from '@/lib/guitar/content/catalog';
import type { Song } from '@/lib/guitar/content/types';
import { barChoices, barChords, canCount, countSong, likeBar, moveCapo, setBar, shiftBars, timeOfBeat } from '@/lib/guitar/ear/edit';
import { loadRecord, saveRecord } from '@/lib/guitar/learn/records';
import { useGuitar } from '@/lib/guitar/learn/store';
import { parseScore } from '@/lib/guitar/music/score';
import { ChordDiagram } from './ChordDiagram';
import { Button, Icon, Sheet, Toggle } from './ui';

export type TapeState = 'none' | 'loading' | 'ready' | 'missing';

export interface Tape {
  state: TapeState;
  player: RecordPlayer | null;
  /** Give the song its recording again, from a file. */
  find: (file: Blob) => void;
}

/** The recording a song was written out from, taken off the shelf and made ready to play. */
export function useTape(song: Song): Tape {
  const map = song.record;
  const tuning = map?.tuning ?? 440;
  const [state, setState] = useState<TapeState>(map ? 'loading' : 'none');
  const [player, setPlayer] = useState<RecordPlayer | null>(null);
  const [turn, setTurn] = useState(0);
  const has = map !== undefined;
  useEffect(() => {
    if (!has) return;
    let gone = false;
    let made: RecordPlayer | null = null;
    setState('loading');
    void (async () => {
      const blob = await loadRecord(song.id);
      if (gone) return;
      if (!blob) {
        setState('missing');
        return;
      }
      try {
        const sound = await decodeSound(blob);
        if (gone) return;
        made = new RecordPlayer(sound, tuning);
        setPlayer(made);
        setState('ready');
      } catch {
        if (!gone) setState('missing');
      }
    })();
    return () => {
      gone = true;
      made?.stop();
      setPlayer(null);
    };
  }, [has, song.id, tuning, turn]);
  const find = useCallback(
    (file: Blob) => {
      setState('loading');
      void saveRecord(song.id, file).then(() => setTurn((t) => t + 1));
    },
    [song.id],
  );
  return { state, player, find };
}

const NOTES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const KINDS: Array<{ end: string; label: string }> = [
  { end: '', label: 'major' },
  { end: 'm', label: 'minor' },
  { end: '7', label: '7' },
  { end: 'm7', label: 'minor 7' },
  { end: 'sus4', label: 'sus4' },
];

/** Bars as they are listed for reading: "bars 3, 11 and 19". */
function barList(bars: number[]): string {
  const n = bars.map((b) => String(b + 1));
  if (n.length === 1) return `bar ${n[0]}`;
  if (n.length > 5) return `${n.length} other bars`;
  return `bars ${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`;
}

/** One bar of a heard song, to put its chord right. The bar can be heard on the record with any chord strummed over it, which settles most doubts. */
export function BarSheet({ song, bar, player, onClose }: { song: Song; bar: number | null; player: RecordPlayer | null; onClose: () => void }) {
  return (
    <Sheet open={bar !== null} onClose={onClose} title={bar !== null ? `Bar ${bar + 1}` : ''} wide>
      {bar !== null && <BarChoice key={bar} song={song} bar={bar} player={player} onClose={onClose} />}
    </Sheet>
  );
}

function BarChoice({ song, bar, player, onClose }: { song: Song; bar: number; player: RecordPlayer | null; onClose: () => void }) {
  const saveMySong = useGuitar((s) => s.saveMySong);
  const now = useMemo(() => barChords(song, bar), [bar, song]);
  const choices = useMemo(() => barChoices(song, bar), [bar, song]);
  const like = useMemo(() => likeBar(song, bar), [bar, song]);
  const [chord, setChord] = useState(now[0] ?? choices[0]);
  const [also, setAlso] = useState(true);
  const [other, setOther] = useState(false);
  const [hearing, setHearing] = useState(false);
  const list = choices.includes(chord) ? choices : [...choices, chord];

  const stop = useCallback(() => {
    player?.stop();
    setHearing(false);
  }, [player]);
  useEffect(() => stop, [stop]);

  /** The bar round and round, off the record, with the chord strummed on its first beat and its third. */
  const hear = useCallback(
    (with_: string) => {
      const map = song.record;
      if (!player || !map) return;
      const per = song.time[0];
      const score = parseScore({ chart: with_, time: song.time, tempo: song.tempo, strum: per === 3 ? 'D.....' : 'D...D...', capo: songCapo(song) });
      const at = bar * per;
      setHearing(true);
      player.play({
        from: timeOfBeat(map, at),
        to: timeOfBeat(map, at + per),
        speed: 0.75,
        loop: true,
        cues: score.steps.map((s) => ({ place: timeOfBeat(map, at + s.start) + 0.001, run: (when: number) => void playStep(s, when, 0.8, 0.7) })),
      });
    },
    [bar, player, song],
  );
  const choose = (c: string) => {
    setChord(c);
    if (hearing) hear(c);
  };
  const root = /^[A-G](?:#|b)?/.exec(chord)?.[0] ?? 'C';
  const end = chord.slice(root.length);
  const changed = now.length > 1 || chord !== now[0];

  return (
    <div className="space-y-5">
      <p className="text-[1.1rem] leading-snug text-os-muted">
        {now.length > 1 ? `Written as ${now.join(' then ')}. Choose one chord for the whole bar.` : `Written as ${now[0]}. Choose what it should be. The app thought of these first.`}
      </p>
      <div className="flex flex-wrap gap-3">
        {list.slice(0, 6).map((c) => (
          <button key={c} onClick={() => choose(c)} aria-pressed={c === chord} className={`flex flex-col items-center rounded-2xl border-[3px] px-2 pb-1 pt-2 ${c === chord ? 'border-os-ink bg-os-accent/10' : 'border-os-line bg-os-bg'}`}>
            <ChordDiagram chord={c} width={96} />
          </button>
        ))}
      </div>
      {!other ? (
        <button onClick={() => setOther(true)} className="min-h-11 text-[1.05rem] font-semibold underline underline-offset-4">
          Another chord
        </button>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {NOTES.map((n) => (
              <button key={n} onClick={() => choose(n + end)} className={`h-12 min-w-[3.1rem] rounded-xl px-2 text-[1.1rem] font-semibold ${n === root ? 'bg-os-ink text-os-bg' : 'bg-os-raised text-os-ink'}`}>
                {n}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {KINDS.map((k) => (
              <button key={k.label} onClick={() => choose(root + k.end)} className={`h-12 rounded-xl px-4 text-[1.1rem] font-semibold ${k.end === end ? 'bg-os-ink text-os-bg' : 'bg-os-raised text-os-ink'}`}>
                {k.label}
              </button>
            ))}
          </div>
        </div>
      )}
      {like.length > 0 && (
        <label className="flex items-center justify-between gap-4 rounded-2xl bg-os-bg px-4 py-3">
          <span className="text-[1.1rem]">Change {barList(like)} the same way</span>
          <Toggle value={also} onChange={setAlso} label="Change the same bars elsewhere in the song" />
        </label>
      )}
      <div className="flex flex-wrap justify-between gap-3">
        {player ? (
          <Button variant="soft" size="lg" onClick={() => (hearing ? stop() : hear(chord))} icon={hearing ? <Icon.Stop size={20} /> : <Icon.Ear size={20} />}>
            {hearing ? 'Stop' : `Hear the record with ${chord}`}
          </Button>
        ) : (
          <span />
        )}
        <Button
          size="lg"
          disabled={!changed}
          onClick={() => {
            stop();
            saveMySong(setBar(song, bar, chord, also ? like : []));
            onClose();
          }}
        >
          Make it {chord}
        </Button>
      </div>
    </div>
  );
}

/** Putting the whole chart right: where the bars begin, how fast it is counted, and where the capo goes. */
export function ChartTools({ song }: { song: Song }) {
  const saveMySong = useGuitar((s) => s.saveMySong);
  const capo = song.capo ?? 0;
  const per = song.time[0];
  const change = (next: Song) => {
    if (next === song) return;
    saveMySong(next);
  };
  return (
    <div className="space-y-5">
      <div>
        <div className="text-[1.15rem] font-semibold">Where the bars begin</div>
        <p className="text-[1.05rem] text-os-muted">If the count of one falls in the wrong place, move every bar along a beat until it feels right.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button variant="soft" onClick={() => change(shiftBars(song, 1))}>
            One beat later
          </Button>
          <Button variant="soft" onClick={() => change(shiftBars(song, per - 1))}>
            One beat earlier
          </Button>
        </div>
      </div>
      {(canCount(song, 'half') || canCount(song, 'double')) && (
        <div>
          <div className="text-[1.15rem] font-semibold">How fast it is counted</div>
          <p className="text-[1.05rem] text-os-muted">Now {song.tempo} beats a minute. Tap your foot to the record. If your foot goes half as fast, or twice as fast, change it here.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {canCount(song, 'half') && (
              <Button variant="soft" onClick={() => change(countSong(song, 'half'))}>
                Half as fast
              </Button>
            )}
            {canCount(song, 'double') && (
              <Button variant="soft" onClick={() => change(countSong(song, 'double'))}>
                Twice as fast
              </Button>
            )}
          </div>
        </div>
      )}
      <div>
        <div className="text-[1.15rem] font-semibold">The capo</div>
        <p className="text-[1.05rem] text-os-muted">The song sounds the same, and the shapes change.</p>
        <div className="mt-2 flex items-center gap-3">
          <Button variant="soft" disabled={capo <= 0} onClick={() => change(moveCapo(song, capo - 1))}>
            Down a fret
          </Button>
          <span className="min-w-[8rem] text-center text-[1.15rem] font-semibold">{capo ? `Capo at fret ${capo}` : 'No capo'}</span>
          <Button variant="soft" disabled={capo >= 9} onClick={() => change(moveCapo(song, capo + 1))}>
            Up a fret
          </Button>
        </div>
      </div>
    </div>
  );
}
