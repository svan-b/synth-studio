'use client';

/**
 * A song in the learner's own key.
 *
 * They sing one low note and one high one, once. From then on every song that
 * has a tune can say where the capo goes for them, play the tune where they
 * would sing it, and be moved a fret at a time until it feels right. The
 * chords stay as they are under the hand, which is what a capo is for.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { guitar } from '@/lib/guitar/audio/engine';
import { instrument, playSong } from '@/lib/guitar/audio/instrument';
import { stopSpeaking, whenQuiet } from '@/lib/guitar/audio/speech';
import { songCapo, songScore } from '@/lib/guitar/content/catalog';
import type { Song } from '@/lib/guitar/content/types';
import { listener } from '@/lib/guitar/input/listen';
import { HeldNote, LEAST_RANGE, TOP_CAPO, canSing, capoFor, fitAt, fitWords, tuneOf, type Voice } from '@/lib/guitar/learn/singing';
import { useGuitar } from '@/lib/guitar/learn/store';
import { parseScore, raised } from '@/lib/guitar/music/score';
import { dayKey } from '@/lib/guitar/util/emitter';
import { micTrouble, useListening } from './hooks';
import { useSpoken } from './Stage';
import { Button, Icon, Sheet } from './ui';

// ------------------------------------------------------------- the two notes

const LADDER = { from: 36, to: 82 };

/** The voice as it is heard: a dot that climbs and falls with it, and the notes already found. */
function Ladder({ at, held, low, high }: { at: number | null; held: number; low: number | null; high: number | null }) {
  const y = (m: number) => 300 - ((Math.min(LADDER.to, Math.max(LADDER.from, m)) - LADDER.from) / (LADDER.to - LADDER.from)) * 280;
  const round = 2 * Math.PI * 24;
  return (
    <svg viewBox="0 0 200 320" className="h-[min(20rem,38vh)] w-auto shrink-0" role="img" aria-label={at === null ? 'Waiting for a note' : 'Your voice is heard'}>
      <rect x={86} y={12} width={28} height={296} rx={14} fill="rgb(var(--os-raised))" />
      {low !== null && high !== null && <rect x={86} y={y(high)} width={28} height={y(low) - y(high)} fill="rgb(var(--os-ok))" opacity={0.35} />}
      {[
        { m: low, name: 'low' },
        { m: high, name: 'high' },
      ].map(
        (n) =>
          n.m !== null && (
            <g key={n.name}>
              <line x1={78} x2={122} y1={y(n.m)} y2={y(n.m)} stroke="rgb(var(--os-ok))" strokeWidth={6} strokeLinecap="round" />
              <text x={134} y={y(n.m) + 7} fontSize={20} fontWeight={600} fill="rgb(var(--os-ok-ink))">
                {n.name}
              </text>
            </g>
          ),
      )}
      {at !== null && (
        <g style={{ transform: `translateY(${y(at)}px)`, transition: 'transform 120ms ease-out' }}>
          <circle cx={100} cy={0} r={24} fill="rgb(var(--os-surface))" stroke="rgb(var(--os-line))" strokeWidth={7} />
          <circle cx={100} cy={0} r={24} fill="none" stroke="rgb(var(--os-ok))" strokeWidth={7} strokeLinecap="round" strokeDasharray={round} strokeDashoffset={round * (1 - held)} transform="rotate(-90 100 0)" style={{ transition: 'stroke-dashoffset 120ms linear' }} />
          <circle cx={100} cy={0} r={11} fill="rgb(var(--os-ink))" />
        </g>
      )}
    </svg>
  );
}

/** One easy low note and one easy high one, sung and held. Nobody has to sing: `onByHand` goes on without. */
export function VoiceFinder({ onDone, onByHand }: { onDone: (voice: Voice) => void; onByHand: () => void }) {
  const { status, start, ask } = useListening(true);
  const listening = status.state === 'listening';
  const [low, setLow] = useState<number | null>(null);
  const [high, setHigh] = useState<number | null>(null);
  const [heard, setHeard] = useState<{ midi: number | null; held: number }>({ midi: null, held: 0 });
  const [close, setClose] = useState(false);
  const note = useRef(new HeldNote());
  const lowRef = useRef<number | null>(null);
  const found = useRef(false);
  const done = useRef(onDone);
  done.current = onDone;
  // After a note is taken, the voice has to come to rest before the next one is begun.
  const restUntil = useRef(0);

  useEffect(() => {
    if (!listening) return;
    const release = listener.wantPitch();
    const off = listener.pitch.subscribe((p) => {
      const now = performance.now() / 1000;
      if (now < restUntil.current || found.current) return;
      const h = note.current.hear(p ? p.freq : null, p ? p.clarity : 0, now);
      setHeard(h);
      if (h.midi === null || h.held < 1) return;
      const got = Math.round(h.midi);
      note.current.reset();
      setHeard({ midi: null, held: 0 });
      if (lowRef.current === null) {
        lowRef.current = got;
        setLow(got);
        restUntil.current = now + 1.6;
        instrument.chime();
        return;
      }
      if (got - lowRef.current < LEAST_RANGE) {
        setClose(true);
        restUntil.current = now + 1.2;
        return;
      }
      found.current = true;
      setHigh(got);
      instrument.chime();
    });
    return () => {
      off();
      release();
    };
  }, [listening]);

  // Both are found. The page goes on once that has been said, and by itself: on an iPad the microphone rests while the voice speaks, so this must not hang on the listening above.
  useEffect(() => {
    if (low === null || high === null) return;
    let gone = false;
    const t = setTimeout(() => {
      void whenQuiet(6000).then(() => {
        if (!gone) done.current({ low, high, on: dayKey() });
      });
    }, 1200);
    return () => {
      gone = true;
      clearTimeout(t);
    };
  }, [low, high]);

  const words = ask
    ? 'Two notes are enough to know where a song should sit for you.'
    : high !== null
      ? 'That is your voice.'
      : low === null
        ? 'Sing “ah” on a low note, as low as is easy, and hold it until the ring is full.'
        : close
          ? 'That was near the low one. Go up higher, to the top of what is easy, and hold it.'
          : 'Good. Now a high one, as high as is easy, with no strain. Hold it the same way.';
  useSpoken(words);

  return (
    <div className="flex items-center gap-8">
      <Ladder at={heard.midi} held={heard.held} low={low} high={high} />
      <div className="min-w-0 flex-1">
        <p className="text-[1.45rem] font-medium leading-snug" aria-live="polite">
          {words}
        </p>
        {ask ? (
          <Button size="lg" onClick={start} icon={<Icon.Mic size={22} />} className="mt-6">
            Start listening
          </Button>
        ) : (
          low === null && <p className="mt-4 text-[1.1rem] leading-relaxed text-os-muted">There is no wrong note here. The app only wants to know where your voice is at home, and it asks once.</p>
        )}
        {micTrouble(status) && <p className="mt-3 text-[1.1rem] text-os-hint-ink">{micTrouble(status)} Until then you can still move the capo by hand.</p>}
        {high === null && (
          <div className="-ml-6 mt-4 flex flex-wrap">
            {low !== null && (
              <Button
                variant="ghost"
                onClick={() => {
                  lowRef.current = null;
                  note.current.reset();
                  setLow(null);
                  setClose(false);
                }}
              >
                The low note again
              </Button>
            )}
            <Button variant="ghost" onClick={onByHand}>
              Move the capo by hand instead
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------ the capo itself

/** The first frets of the neck, with a capo where it goes. */
export function CapoNeck({ fret, className }: { fret: number; className?: string }) {
  const left = useGuitar((s) => s.settings.leftHanded);
  // Frets grow narrower up the neck, as they do on the guitar.
  const wire = (n: number) => 26 + (690 * (1 - Math.pow(2, -n / 12))) / (1 - Math.pow(2, -10 / 12));
  const strings = [0, 1, 2, 3, 4, 5].map((i) => 24 + i * 15.2);
  const at = fret > 0 ? wire(fret) - 13 : 0;
  return (
    <svg viewBox="0 0 740 150" className={className} role="img" aria-label={fret > 0 ? `A capo at fret ${fret}` : 'No capo'}>
      <g transform={left ? 'translate(740 0) scale(-1 1)' : undefined}>
        <rect x={20} y={12} width={702} height={100} rx={6} fill="#5b4636" />
        <rect x={20} y={12} width={9} height={100} rx={2} fill="#efe7d6" />
        {Array.from({ length: 10 }, (_, i) => (
          <rect key={i} x={wire(i + 1) - 2} y={12} width={4} height={100} fill="#c9c4ba" />
        ))}
        {[3, 5, 7, 9].map((n) => (
          <circle key={n} cx={(wire(n - 1) + wire(n)) / 2} cy={62} r={7} fill="#e9e1d1" />
        ))}
        {strings.map((y, i) => (
          <rect key={y} x={20} y={y - (1.3 + i * 0.28) / 2} width={702} height={1.3 + i * 0.28} fill="#d8cfbf" />
        ))}
        {fret > 0 && (
          <g style={{ transform: `translateX(${at}px)`, transition: 'transform 260ms cubic-bezier(.3,.9,.3,1)' }}>
            <rect x={-12} y={2} width={24} height={120} rx={12} fill="rgb(var(--os-ink))" />
            <rect x={-7} y={12} width={6} height={100} rx={3} fill="rgb(var(--os-bg))" opacity={0.28} />
          </g>
        )}
      </g>
      {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => {
        const x = (wire(n - 1) + wire(n)) / 2;
        return (
          <text key={n} x={left ? 740 - x : x} y={142} fontSize={20} fontWeight={n === fret ? 700 : 500} textAnchor="middle" fill={n === fret ? 'rgb(var(--os-ink))' : 'rgb(var(--os-muted))'}>
            {n}
          </text>
        );
      })}
    </svg>
  );
}

// ------------------------------------------------------------- the song's page

/** Where the capo goes for one song: worked out from their voice, or found by ear, and heard before it is kept. */
export function KeySheet({ song, open, onClose }: { song: Song; open: boolean; onClose: () => void }) {
  const voice = useGuitar((s) => s.voice);
  const setVoice = useGuitar((s) => s.setVoice);
  const chosen = useGuitar((s) => s.capos[song.id]);
  const setCapo = useGuitar((s) => s.setCapo);
  const noteFirst = useGuitar((s) => s.noteFirst);
  const tuned = canSing(song);
  const [measuring, setMeasuring] = useState(false);
  /** They would rather not sing, now or ever, and move the capo themselves. */
  const [byHand, setByHand] = useState(false);
  const [moved, setMoved] = useState<number | null>(null);
  const [hearing, setHearing] = useState(false);
  const stop = useRef<(() => void) | null>(null);
  const best = useMemo(() => (voice && tuned ? capoFor(tuneOf(song), voice) : null), [song, tuned, voice]);
  const fret = moved ?? chosen ?? best?.capo ?? 0;
  const here = voice && tuned ? fitAt(tuneOf(song), voice, fret) : null;

  const quiet = useCallback(() => {
    stop.current?.();
    stop.current = null;
    setHearing(false);
  }, []);
  useEffect(() => {
    if (!open) {
      quiet();
      setMoved(null);
      setMeasuring(false);
      setByHand(false);
    }
  }, [open, quiet]);
  useEffect(() => () => stop.current?.(), []);

  const hear = (at: number) => {
    quiet();
    // The song has the floor now, and they may want to sing to it.
    stopSpeaking();
    setHearing(true);
    void guitar.unlock().then(() => {
      const score = raised(songScore(song.id), at - (songCapo(song) ?? 0));
      const tune = tuned && song.melody ? raised(parseScore({ line: song.melody, time: song.time, tempo: song.tempo, pickup: song.pickup }), at + 12 * (here?.octave ?? 0)) : null;
      stop.current = playSong(score, tune, { onDone: () => setHearing(false) });
    });
  };
  const move = (to: number) => {
    setMoved(to);
    if (hearing) hear(to);
  };

  const asks = tuned && (measuring || (!voice && !byHand && chosen === undefined));
  const said = asks
    ? null
    : here
      ? fitWords(here, best?.capo === fret)
      : song.capo
        ? `${fret === song.capo ? 'This is the key of the record.' : `At fret ${song.capo} it is in the key of the record.`} Sing the first line over the chords. If it is too low for you, go up a fret. If it is too high, try fret 5, and sing it lower down.`
        : 'Sing the first line over the chords. If it is too low for you, go up a fret. If it is too high, try fret 5, and sing it lower down.';
  useSpoken(open && !asks && !hearing ? said : null, true);

  return (
    <Sheet open={open} onClose={onClose} title={asks ? 'First, your voice' : 'In your key'} wide>
      {asks ? (
        <VoiceFinder
          onDone={(v) => {
            setVoice(v);
            setMeasuring(false);
            setMoved(null);
          }}
          onByHand={() => {
            setMeasuring(false);
            setByHand(true);
          }}
        />
      ) : (
        <div>
          <div className="flex flex-wrap items-baseline gap-x-4">
            <div className="os-poster text-[4rem]">{fret > 0 ? `Capo at fret ${fret}` : 'No capo'}</div>
            {best && best.capo === fret && <span className="text-[1.1rem] font-semibold text-os-ok-ink">best for your voice</span>}
          </div>
          <CapoNeck fret={fret} className="mt-5 w-full" />
          <p className="mt-4 text-[1.2rem] leading-relaxed" aria-live="polite">
            {here ? fitWords(here, best?.capo === fret).replace(/^[^.]*\. /, '') : said}
          </p>
          {fret > 0 && <p className="mt-1 text-[1.1rem] leading-relaxed text-os-muted">Clamp it just behind the wire of that fret. The chords keep their shapes and are counted from the capo.{fret >= 6 ? ' This high up a guitar sounds a little like a mandolin, and that has its charm.' : ''}</p>}
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Button variant="soft" size="lg" disabled={fret <= 0} onClick={() => move(fret - 1)}>
              Lower
            </Button>
            <Button variant="soft" size="lg" disabled={fret >= TOP_CAPO} onClick={() => move(fret + 1)}>
              Higher
            </Button>
            <Button variant="soft" size="lg" onClick={() => (hearing ? quiet() : hear(fret))} icon={hearing ? <Icon.Stop size={20} /> : <Icon.Ear size={20} />}>
              {hearing ? 'Stop' : 'Hear it here'}
            </Button>
            {best && best.capo !== fret && (
              <Button variant="ghost" onClick={() => move(best.capo)}>
                Back to the best place
              </Button>
            )}
          </div>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            {tuned ? (
              <Button variant="ghost" className="-ml-6" onClick={() => setMeasuring(true)}>
                {voice ? 'Measure my voice again' : 'Find it from my voice'}
              </Button>
            ) : (
              <span />
            )}
            <Button
              size="xl"
              onClick={() => {
                quiet();
                setCapo(song.id, fret);
                noteFirst('sung');
                onClose();
              }}
            >
              {fret > 0 ? 'Keep it here' : 'Keep it without'}
            </Button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
