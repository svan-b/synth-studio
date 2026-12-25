'use client';

/**
 * A song of the learner's own.
 *
 * The songbook cannot hold every song a person loves, and it must not copy
 * songs that belong to someone else. So here the learner writes in a song from
 * music they own, for their own playing: its chords bar by bar with words
 * typed underneath, or a tune note by note as tab. It is kept on this device
 * only, and plays like any other song: with the coach, or with the band.
 *
 * This is a screen to sit down at, not one to play from, so it may ask for
 * taps. Everything is still large enough to use at arm's length. Nothing
 * written here is thrown away without asking first.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { guitar } from '@/lib/guitar/audio/engine';
import { playScore } from '@/lib/guitar/audio/instrument';
import type { Song } from '@/lib/guitar/content/types';
import { SHAPES } from '@/lib/guitar/music/chords';
import { parseScore, type Score } from '@/lib/guitar/music/score';
import { OPEN_MIDI, STRING_LETTER, measureBeats, pulseBeats, pulsesPerMeasure, type DurSym, type StringNo, type TimeSig } from '@/lib/guitar/music/theory';
import { ROW, TIMES, canEdit, closeTune, draftProblem, draftToSong, emptyDraft, keepSong, noteBeats, songFile, songToDraft, strumsFor, tuneLine, type Draft, type TuneNote } from '@/lib/guitar/learn/mysongs';
import { useGuitar } from '@/lib/guitar/learn/store';
import { shareFile } from '@/lib/guitar/native/bridge';
import { ChordDiagram } from './ChordDiagram';
import { PatternView } from './Figures';
import { useKnownChords } from './hooks';
import { TabView } from './TabView';
import { Button, Card, Icon, IconButton, Segmented, Sheet } from './ui';

const PART_NAMES = ['Intro', 'Verse', 'Chorus', 'Bridge', 'Solo', 'Ending'];

const LENGTHS: Array<{ dur: DurSym; label: string }> = [
  { dur: 'w', label: 'Whole' },
  { dur: 'h', label: 'Half' },
  { dur: 'q', label: 'Quarter' },
  { dur: 'e', label: 'Eighth' },
  { dur: 's', label: 'Sixteenth' },
];

/** Every chord the app can draw, each once. */
const ALL_CHORDS = Array.from(new Set(SHAPES.map((s) => s.chord)));

const NUMBER_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];

/** A number of beats in words: "half a beat", "one and a half beats". */
function sayBeats(beats: number): string {
  const whole = Math.floor(beats + 1e-9);
  const quarters = Math.round((beats - whole) * 4);
  if (whole === 0) return ['no time', 'a quarter of a beat', 'half a beat', 'three quarters of a beat'][quarters];
  const count = NUMBER_WORDS[whole] ?? String(whole);
  if (quarters === 0) return whole === 1 ? 'one beat' : `${count} beats`;
  return `${count} and ${['', 'a quarter', 'a half', 'three quarter'][quarters]} beats`;
}

/** A heading over a control. A plain block, not a label: a label round buttons would press the first of them when its words are touched. */
function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <div>
        <span className="text-[1.05rem] font-semibold">{label}</span>
        {hint && <span className="ml-2 text-base text-os-muted">{hint}</span>}
      </div>
      <div className="mt-2">{children}</div>
    </div>
  );
}

function Stepper({ value, onChange, min, max, step = 1, unit, zero }: { value: number; onChange: (v: number) => void; min: number; max: number; step?: number; unit?: string; zero?: string }) {
  return (
    <div className="inline-flex items-center gap-2">
      <Button variant="soft" size="sm" className="w-12 px-0 text-2xl" onClick={() => onChange(Math.max(min, value - step))} disabled={value <= min} aria-label="Less">
        -
      </Button>
      <span className="min-w-[5.5rem] text-center text-[1.3rem] font-semibold tabular-nums">
        {value === 0 && zero ? zero : value}
        {unit && !(value === 0 && zero) ? ` ${unit}` : ''}
      </span>
      <Button variant="soft" size="sm" className="w-12 px-0 text-2xl" onClick={() => onChange(Math.min(max, value + step))} disabled={value >= max} aria-label="More">
        +
      </Button>
    </div>
  );
}

/** Taking a song out, asked twice. The second question sits on a row of its own, so a double tap cannot answer it, and its yes waits a moment before it can be pressed. */
function RemoveSong({ song, onGone }: { song: Song; onGone: () => void }) {
  const deleteMySong = useGuitar((s) => s.deleteMySong);
  const [asking, setAsking] = useState(false);
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    setArmed(false);
    if (!asking) return;
    const t = setTimeout(() => setArmed(true), 700);
    return () => clearTimeout(t);
  }, [asking]);
  return (
    <>
      <Button variant="ghost" size="lg" onClick={() => setAsking(true)}>
        Remove this song
      </Button>
      {asking && (
        <div className="w-full rounded-2xl bg-os-bad/10 px-5 py-4">
          <p className="text-[1.1rem] leading-relaxed">Remove {song.title} for good? What you have learned of it goes too.</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <Button variant="soft" size="lg" onClick={() => setAsking(false)}>
              No, keep it
            </Button>
            <Button
              variant="danger"
              size="lg"
              disabled={!armed}
              onClick={() => {
                deleteMySong(song.id);
                onGone();
              }}
            >
              Yes, remove it
            </Button>
          </div>
        </div>
      )}
    </>
  );
}

const inputClass = 'h-14 w-full rounded-2xl border border-os-line bg-os-bg px-4 text-[1.2rem] outline-none focus:border-os-ink';

export default function SongEditor({ id, kind = 'strum', onClose }: { id?: string; kind?: 'strum' | 'melody'; onClose: (savedId?: string) => void }) {
  const existing = useGuitar((s) => (id ? s.mySongs[id] : undefined));
  // A song from a file may hold more than this page can show. Such a song is played as it is, and not opened here, so keeping it cannot cut it short.
  const [editable] = useState(() => !existing || canEdit(existing));
  if (existing && !editable) return <CannotChange song={existing} onClose={onClose} />;
  return <Editor existing={existing} kind={kind} onClose={onClose} />;
}

function CannotChange({ song, onClose }: { song: Song; onClose: (savedId?: string) => void }) {
  return (
    <div className="absolute inset-0 z-40 flex flex-col bg-os-bg os-safe-top os-safe-bottom" data-os-sheet>
      <header className="flex h-16 shrink-0 items-center gap-2 px-3">
        <IconButton label="Close" onClick={() => onClose()} className="h-14 w-14">
          <Icon.Close size={26} />
        </IconButton>
        <div className="min-w-0 flex-1 truncate os-title text-[1.5rem]">{song.title}</div>
      </header>
      <div className="os-scroll min-h-0 flex-1">
        <div className="mx-auto w-full max-w-3xl space-y-5 px-6 pb-16 pt-2">
          <Card className="p-6">
            <p className="text-[1.2rem] leading-relaxed">This song came in from a file, and cannot be changed here. It plays just as it came, with the coach and with the band.</p>
          </Card>
          <div className="flex flex-wrap items-center gap-3">
            <Button size="lg" onClick={() => onClose()}>
              Back to the songs
            </Button>
            <RemoveSong song={song} onGone={() => onClose()} />
          </div>
        </div>
      </div>
    </div>
  );
}

function Editor({ existing, kind, onClose }: { existing?: Song; kind: 'strum' | 'melody'; onClose: (savedId?: string) => void }) {
  const saveMySong = useGuitar((s) => s.saveMySong);
  const known = useKnownChords();
  // The draft as it was opened, to tell whether anything has been written since.
  const [start] = useState<Draft>(() => (existing ? songToDraft(existing) : emptyDraft(kind)));
  const [draft, setDraft] = useState<Draft>(start);
  const [bar, setBar] = useState(0);
  const [slot, setSlot] = useState(0);
  const [split, setSplit] = useState(false);
  const [string, setString] = useState<StringNo>(1);
  const [length, setLength] = useState<DurSym>('q');
  const [dotted, setDotted] = useState(false);
  const [tried, setTried] = useState(false);
  const [askTime, setAskTime] = useState<TimeSig | null>(null);
  const [leaving, setLeaving] = useState(false);
  /** Kept as it is now, the song would lose its recording. */
  const [parting, setParting] = useState(false);
  const [hearing, setHearing] = useState(false);
  const [nudge, setNudge] = useState(0);
  const stopHear = useRef<(() => void) | null>(null);
  const hearTurn = useRef(0);
  const problemRef = useRef<HTMLDivElement>(null);
  const taps = useRef<number[]>([]);
  useEffect(() => () => stopHear.current?.(), []);

  const set = useCallback((patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch })), []);
  const pulses = pulsesPerMeasure(draft.time);
  const problem = useMemo(() => draftProblem(draft), [draft]);
  const strums = strumsFor(draft.time);

  // When keeping fails, what is wrong is brought into view, wherever the page is scrolled to.
  useEffect(() => {
    if (nudge > 0) problemRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [nudge]);
  const showProblem = () => {
    setTried(true);
    setNudge((n) => n + 1);
  };

  // ------------------------------------------------------------------ chords

  /** Would a change of time throw away something written? A tune is cleared, and in a chord song each bar keeps only its first chord. */
  const timeLoses = draft.kind === 'melody' ? draft.notes.length > 0 : draft.bars.some((b) => b.slice(1).some((x) => x !== '.' && x !== ''));

  const applyTime = (time: TimeSig) => {
    setAskTime(null);
    const n = pulsesPerMeasure(time);
    set({ time, bars: draft.bars.map((b) => [b[0], ...Array.from({ length: n - 1 }, () => '.')]), strum: strumsFor(time)[0].pattern, feel: null, notes: [], pickup: 0 });
    setSplit(false);
    setSlot(0);
  };

  const chooseTime = (time: TimeSig) => {
    if (time[0] === draft.time[0] && time[1] === draft.time[1]) {
      setAskTime(null);
      return;
    }
    if (timeLoses) setAskTime(time);
    else applyTime(time);
  };

  /** Write a chord into the marked bar. The mark may sit just past the last bar, where the chord starts a new one. */
  const putChord = (chord: string) => {
    const whole = [chord, ...Array.from({ length: pulses - 1 }, () => '.')];
    const fresh = bar >= draft.bars.length;
    setDraft((d) => {
      const bars = d.bars.map((b) => b.slice());
      if (bar >= bars.length) bars.push(whole);
      else if (split) bars[bar][slot] = chord;
      else bars[bar] = whole;
      return { ...d, bars };
    });
    if (!split) setBar(bar + 1);
    else if (fresh) setSlot(0);
  };

  const removeBar = () => {
    if (draft.bars.length <= 1 || bar >= draft.bars.length) return;
    const bars = draft.bars.filter((_, i) => i !== bar);
    const parts: Record<number, string> = {};
    for (const key of Object.keys(draft.parts)) {
      const i = Number(key);
      if (i === bar) continue;
      parts[i > bar ? i - 1 : i] = draft.parts[i];
    }
    set({ bars, parts });
    setBar(Math.min(bar, bars.length - 1));
  };

  const copied = Math.min(ROW, draft.bars.length);
  const copyRow = () => {
    set({ bars: [...draft.bars, ...draft.bars.slice(draft.bars.length - copied).map((b) => b.slice())] });
    setBar(draft.bars.length + copied);
    setSlot(0);
  };

  const namePart = (name: string | null) => {
    const parts = { ...draft.parts };
    if (name) parts[bar] = name;
    else delete parts[bar];
    set({ parts });
  };

  // One more place after the last bar, where the next bar is written.
  const rows = Math.ceil((draft.bars.length + 1) / ROW);
  const here = draft.bars[bar];
  const chordHere = here ? (split ? here[slot] : here[0]) : null;
  const palette = useMemo(() => [...known.filter((c) => ALL_CHORDS.includes(c)), ...ALL_CHORDS.filter((c) => !known.includes(c))], [known]);

  // -------------------------------------------------------------------- tune

  const tune = useMemo(() => tuneLine(draft.notes, draft.time, draft.pickup), [draft.notes, draft.time, draft.pickup]);
  const room = tune.left > 0 ? tune.left : tune.measures === 0 && draft.pickup > 0 ? draft.pickup : measureBeats(draft.time);
  const tuneScore: Score | null = useMemo(() => {
    if (draft.kind !== 'melody' || draft.notes.length === 0) return null;
    try {
      const line = tuneLine(closeTune(draft.notes, draft.time, draft.pickup), draft.time, draft.pickup, draft.capo).line;
      return parseScore({ line, time: draft.time, tempo: draft.tempo, pickup: draft.pickup || undefined, capo: draft.capo || undefined });
    } catch {
      return null;
    }
  }, [draft.kind, draft.notes, draft.pickup, draft.tempo, draft.time, draft.capo]);
  const fits = (dur: DurSym, dot: boolean) => noteBeats({ dur, dotted: dot }) <= room + 1e-9;
  // When what is left of a bar is shorter than the length chosen, the longest length that still fits is chosen instead, so the frets never go dead.
  useEffect(() => {
    if (noteBeats({ dur: length, dotted }) <= room + 1e-9) return;
    const next = (dotted ? LENGTHS.find((l) => l.dur !== 's' && noteBeats({ dur: l.dur, dotted: true }) <= room + 1e-9) : undefined) ?? LENGTHS.find((l) => noteBeats({ dur: l.dur, dotted: false }) <= room + 1e-9);
    if (!next) return;
    setLength(next.dur);
    setDotted(dotted && next.dur !== 's' && noteBeats({ dur: next.dur, dotted: true }) <= room + 1e-9);
  }, [room, length, dotted]);
  const greyed = LENGTHS.some((l) => !fits(l.dur, dotted && l.dur !== 's'));
  const addNote = (fret: number, rest = false) => {
    if (!fits(length, dotted)) return;
    const n: TuneNote = { string, fret, dur: length, dotted, rest: rest || undefined };
    set({ notes: [...draft.notes, n] });
    if (!rest) {
      // Each note sounds as it is written, so a wrong fret is heard at once. A capo raises it as it would on the guitar.
      void guitar.unlock().then(() => guitar.pluck(OPEN_MIDI[string] + draft.capo + fret, undefined, { string, seconds: 0.8 }));
    }
  };

  // ------------------------------------------------------------------- whole

  const stopHearing = () => {
    hearTurn.current++;
    stopHear.current?.();
    stopHear.current = null;
    setHearing(false);
  };

  const hear = () => {
    if (hearing) {
      stopHearing();
      return;
    }
    stopHearing();
    let score: Score;
    try {
      const song = draftToSong(draft, 'my-draft');
      score = parseScore({ time: song.time, tempo: song.tempo, chart: song.chart, strum: song.strum, line: song.line, pickup: song.pickup, capo: song.capo });
    } catch {
      // Nothing can be played yet. The message says what is missing.
      showProblem();
      return;
    }
    const turn = hearTurn.current;
    setHearing(true);
    void guitar.unlock().then(() => {
      if (turn !== hearTurn.current) return;
      stopHear.current = playScore(score, {
        onDone: () => {
          if (turn === hearTurn.current) setHearing(false);
        },
      });
    });
  };

  const tapTempo = () => {
    const now = performance.now();
    const last = taps.current[taps.current.length - 1];
    // A pause of more than two seconds starts the counting again.
    taps.current = last !== undefined && now - last > 2000 ? [now] : [...taps.current, now].slice(-5);
    if (taps.current.length >= 3) {
      const gaps = taps.current.slice(1).map((t, i) => t - taps.current[i]);
      // The taps are the beats counted in a bar. Speed is kept in quarter notes a minute, which in six eight is half as many again.
      const bpm = Math.round((60000 / (gaps.reduce((a, g) => a + g, 0) / gaps.length)) * pulseBeats(draft.time));
      set({ tempo: Math.max(40, Math.min(200, bpm)) });
    }
  };

  const save = (sure = false) => {
    if (problem) {
      showProblem();
      return;
    }
    stopHearing();
    const song = keepSong(draft, existing);
    if (existing?.record && !song.record && !sure) {
      setParting(true);
      return;
    }
    saveMySong(song);
    onClose(song.id);
  };

  const leave = () => {
    if (JSON.stringify(draft) === JSON.stringify(start)) onClose();
    else setLeaving(true);
  };

  const share = () => {
    if (problem) {
      showProblem();
      return;
    }
    const song = existing ? keepSong(draft, existing) : draftToSong(draft, 'my-shared');
    const text = songFile(song);
    const name = `${song.title.replace(/[^A-Za-z0-9 ,.'-]/g, '').trim() || 'My song'}.openstring.json`;
    if (!shareFile(name, text)) {
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    }
  };

  return (
    <div className="absolute inset-0 z-40 flex flex-col bg-os-bg os-safe-top os-safe-bottom" data-os-sheet>
      <header className="flex h-16 shrink-0 items-center gap-2 px-3">
        <IconButton label="Close" onClick={leave} className="h-14 w-14">
          <Icon.Close size={26} />
        </IconButton>
        <div className="min-w-0 flex-1 truncate os-title text-[1.5rem]">{existing ? 'Change this song' : draft.kind === 'melody' ? 'A tune of your own' : 'A song of your own'}</div>
        <Button variant="soft" size="sm" onClick={hear} icon={hearing ? <Icon.Stop size={18} /> : <Icon.Ear size={18} />}>
          {hearing ? 'Stop' : 'Hear it'}
        </Button>
        <Button size="sm" onClick={() => save()} className="mr-2">
          Keep it
        </Button>
      </header>
      <div className="os-scroll min-h-0 flex-1">
        <div className="mx-auto w-full max-w-5xl space-y-5 px-6 pb-16 pt-2">
          <p className="text-[1.1rem] leading-relaxed text-os-muted">
            Write in a song from music you own, for your own playing. It stays on this iPad, and plays like any other song in the app.
          </p>
          {tried && problem && (
            <div ref={problemRef} className="rounded-2xl bg-os-hint/15 px-5 py-4 text-[1.15rem] font-medium text-os-hint-ink">
              {problem}
            </div>
          )}

          <Card className="grid gap-5 p-6 landscape:grid-cols-2">
            <Field label="Name">
              <input className={inputClass} value={draft.title} onChange={(e) => set({ title: e.target.value })} placeholder="The name of the song" aria-label="Name" />
            </Field>
            <Field label="By" hint="if you like">
              <input className={inputClass} value={draft.artist} onChange={(e) => set({ artist: e.target.value })} placeholder="Who made it known" aria-label="By" />
            </Field>
            <Field label="Beats in a bar">
              <Segmented value={`${draft.time[0]}/${draft.time[1]}`} onChange={(v) => chooseTime(TIMES.find((t) => t.value === v)!.time)} options={TIMES.map((t) => ({ value: t.value, label: t.label }))} />
              {askTime && (
                <div className="mt-3 rounded-2xl bg-os-hint/10 px-4 py-3">
                  <p className="text-[1.05rem] text-os-hint-ink">{draft.kind === 'melody' ? 'Changing this clears the tune you have written.' : 'Changing this keeps only the first chord of each bar.'}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button variant="soft" size="sm" onClick={() => setAskTime(null)}>
                      Leave it as it is
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => applyTime(askTime)}>
                      {draft.kind === 'melody' ? 'Change it and start the tune again' : 'Change it'}
                    </Button>
                  </div>
                </div>
              )}
            </Field>
            <Field label="Speed" hint="beats a minute">
              <div className="flex flex-wrap items-center gap-3">
                <Stepper value={draft.tempo} onChange={(tempo) => set({ tempo })} min={40} max={200} step={4} />
                <Button variant="soft" size="sm" onClick={tapTempo}>
                  Tap the beat
                </Button>
              </div>
            </Field>
            <Field label="Capo" hint="the fret it sits at, or none">
              <Stepper value={draft.capo} onChange={(capo) => set({ capo })} min={0} max={7} zero="None" />
            </Field>
          </Card>

          {draft.kind === 'strum' ? (
            <>
              <Card className="p-6">
                <h2 className="os-title text-[1.6rem]">The chords, bar by bar</h2>
                <p className="mt-1 text-[1.05rem] text-os-muted">Tap a chord to write it into the bar that is marked. The mark then moves to the next bar.</p>
                <div className="mt-4 space-y-3">
                  {Array.from({ length: rows }, (_, r) => {
                    const from = r * ROW;
                    const to = Math.min(draft.bars.length, from + ROW);
                    const next = draft.bars.length >= from && draft.bars.length < from + ROW;
                    return (
                      <div key={r}>
                        <div className="grid grid-cols-4 gap-2">
                          {draft.bars.slice(from, to).map((b, k) => {
                            const i = from + k;
                            const on = i === bar;
                            return (
                              <button
                                key={i}
                                onClick={() => {
                                  setBar(i);
                                  setSlot(0);
                                  setSplit(b.slice(1).some((x) => x !== '.' && x !== ''));
                                }}
                                className={`relative h-[5.2rem] rounded-2xl border-2 px-3 text-left ${on ? 'border-os-ink bg-os-accent/15' : 'border-os-line bg-os-bg'}`}
                              >
                                <span className="absolute left-3 top-1.5 text-base font-semibold leading-tight text-os-faint">
                                  {i + 1}
                                  {draft.parts[i] ? `, ${draft.parts[i]}` : ''}
                                </span>
                                <span className="mt-5 block truncate os-title text-[1.7rem] font-semibold leading-none">{b.filter((x) => x !== '.' && x !== '').join('  ') || '.'}</span>
                              </button>
                            );
                          })}
                          {next && (
                            <button
                              onClick={() => {
                                setBar(draft.bars.length);
                                setSlot(0);
                              }}
                              className={`h-[5.2rem] rounded-2xl border-2 border-dashed px-3 text-[1.05rem] font-semibold ${bar >= draft.bars.length ? 'border-os-ink bg-os-accent/15 text-os-ink' : 'border-os-line text-os-muted'}`}
                            >
                              Next bar
                            </button>
                          )}
                        </div>
                        {to > from && (
                          <input
                            className="mt-2 h-12 w-full rounded-xl border border-os-line bg-os-bg px-4 text-[1.05rem] outline-none focus:border-os-ink"
                            value={draft.words[r] ?? ''}
                            onChange={(e) => {
                              const words = draft.words.slice();
                              while (words.length <= r) words.push('');
                              words[r] = e.target.value;
                              set({ words });
                            }}
                            placeholder={to === from + 1 ? `Words for bar ${to}, if you like` : `Words for bars ${from + 1} to ${to}, if you like`}
                            aria-label={to === from + 1 ? `Words for bar ${to}` : `Words for bars ${from + 1} to ${to}`}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="mt-5 flex flex-wrap items-center gap-2.5">
                  <Segmented
                    value={split ? 'beats' : 'bar'}
                    onChange={(v) => {
                      setSplit(v === 'beats');
                      setSlot(0);
                    }}
                    options={[
                      { value: 'bar', label: 'One chord for the bar' },
                      { value: 'beats', label: 'A change inside the bar' },
                    ]}
                  />
                  {split && here && (
                    <Segmented value={slot} onChange={(v) => setSlot(Number(v))} options={Array.from({ length: pulses }, (_, i) => ({ value: i, label: `Beat ${i + 1}` }))} />
                  )}
                  {split && slot > 0 && here && here[slot] !== '.' && (
                    <Button
                      variant="soft"
                      size="sm"
                      onClick={() =>
                        setDraft((d) => {
                          const bars = d.bars.map((b) => b.slice());
                          bars[bar][slot] = '.';
                          return { ...d, bars };
                        })
                      }
                    >
                      Clear this beat
                    </Button>
                  )}
                </div>

                <div className="mt-4 grid gap-5 landscape:grid-cols-[minmax(0,1fr)_auto]">
                  <div className="flex flex-wrap gap-2">
                    {palette.map((c, i) => (
                      <button
                        key={c}
                        onClick={() => putChord(c)}
                        className={`h-14 min-w-[4rem] rounded-2xl px-4 os-title text-[1.35rem] font-semibold ${c === chordHere ? 'bg-os-ink text-os-bg' : i < known.length ? 'bg-os-raised text-os-ink' : 'border border-os-line bg-os-bg text-os-muted'}`}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                  {chordHere && chordHere !== '.' && ALL_CHORDS.includes(chordHere) && (
                    <div className="hidden justify-self-center landscape:block">
                      <ChordDiagram chord={chordHere} width={150} />
                    </div>
                  )}
                </div>

                <div className="mt-5 flex flex-wrap items-center gap-2.5">
                  <Button variant="soft" size="sm" onClick={copyRow}>
                    {copied === 1 ? 'Copy this bar' : `Copy the last ${copied} bars`}
                  </Button>
                  <Button variant="soft" size="sm" onClick={removeBar} disabled={draft.bars.length <= 1 || !here}>
                    {here ? `Take out bar ${bar + 1}` : 'Take out bar'}
                  </Button>
                  {here && (
                    <>
                      <span className="ml-2 text-[1.05rem] text-os-muted">Bar {bar + 1} starts the</span>
                      {PART_NAMES.map((n) => (
                        <button key={n} onClick={() => namePart(draft.parts[bar] === n ? null : n)} className={`h-11 rounded-full px-4 text-base font-semibold ${draft.parts[bar] === n ? 'bg-os-ink text-os-bg' : 'bg-os-raised text-os-muted'}`}>
                          {n}
                        </button>
                      ))}
                    </>
                  )}
                </div>
              </Card>

              <Card className="p-6">
                <h2 className="os-title text-[1.6rem]">The strum</h2>
                <div className="mt-3 flex flex-wrap items-center gap-6">
                  <div className="flex flex-col gap-2">
                    {strums.map((s) => (
                      <button key={s.pattern} onClick={() => set({ strum: s.pattern })} className={`h-12 rounded-full px-5 text-left text-[1.05rem] font-semibold ${draft.strum === s.pattern ? 'bg-os-ink text-os-bg' : 'bg-os-raised text-os-ink'}`}>
                        {s.label}
                      </button>
                    ))}
                  </div>
                  <PatternView pattern={draft.strum} time={draft.time} />
                </div>
              </Card>
            </>
          ) : (
            <Card className="p-6">
              <h2 className="os-title text-[1.6rem]">The tune, note by note</h2>
              <p className="mt-1 text-[1.05rem] text-os-muted">Choose the string and how long the note lasts, then tap its fret. It is written as tab, the way guitar songbooks print it.</p>
              <div className="mt-4 min-h-[9rem] rounded-2xl bg-os-bg p-3">{tuneScore ? <TabView score={tuneScore} fingers={false} compact /> : <div className="flex h-[8rem] items-center justify-center text-os-faint">The tune will appear here.</div>}</div>
              <div className="mt-2 text-[1.05rem] text-os-muted">
                {draft.notes.length === 0
                  ? draft.pickup > 0
                    ? `Start with the first note. There is room for ${sayBeats(draft.pickup)} before the first full bar.`
                    : 'Start with the first note.'
                  : `Room left in this bar: ${sayBeats(room)}.`}
              </div>

              <div className="mt-4 grid gap-5 landscape:grid-cols-[auto_minmax(0,1fr)]">
                <div>
                  <div className="mb-2 text-[1.05rem] font-semibold">String</div>
                  <div className="flex flex-col gap-1.5">
                    {([1, 2, 3, 4, 5, 6] as StringNo[]).map((s) => (
                      <button key={s} onClick={() => setString(s)} className={`flex h-11 w-28 items-center justify-between rounded-xl px-4 text-[1.05rem] font-semibold ${string === s ? 'bg-os-ink text-os-bg' : 'bg-os-raised text-os-ink'}`}>
                        <span>{s}</span>
                        <span className="opacity-70">{STRING_LETTER[s]}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="mb-2 text-[1.05rem] font-semibold">How long</div>
                  <div className="flex flex-wrap items-center gap-2">
                    {LENGTHS.map((l) => (
                      <button
                        key={l.dur}
                        disabled={!fits(l.dur, dotted && l.dur !== 's')}
                        onClick={() => {
                          setLength(l.dur);
                          // A dotted sixteenth leaves a sliver of a beat no note can fill, so it is not offered.
                          if (l.dur === 's') setDotted(false);
                        }}
                        className={`h-12 rounded-full px-5 text-[1.05rem] font-semibold disabled:opacity-35 ${length === l.dur ? 'bg-os-ink text-os-bg' : 'bg-os-raised text-os-ink'}`}
                      >
                        {l.label}
                      </button>
                    ))}
                    <button
                      disabled={!dotted && (length === 's' || !fits(length, true))}
                      onClick={() => setDotted((d) => !d)}
                      className={`h-12 rounded-full px-5 text-[1.05rem] font-semibold disabled:opacity-35 ${dotted ? 'bg-os-ink text-os-bg' : 'bg-os-raised text-os-ink'}`}
                    >
                      Dotted
                    </button>
                  </div>
                  {greyed && <div className="mt-2 text-base text-os-muted">The greyed lengths are too long for what is left of this bar.</div>}
                  <div className="mb-2 mt-4 text-[1.05rem] font-semibold">Fret{draft.capo > 0 ? ', counted from the capo' : ''}</div>
                  <div className="flex flex-wrap gap-2">
                    {Array.from({ length: 13 }, (_, f) => (
                      <button key={f} disabled={!fits(length, dotted)} onClick={() => addNote(f)} className="h-14 w-14 rounded-2xl bg-os-raised text-[1.3rem] font-semibold active:bg-os-accent/30 disabled:opacity-35">
                        {f}
                      </button>
                    ))}
                  </div>
                  <div className="mt-4 flex flex-wrap items-center gap-2.5">
                    <Button variant="soft" size="sm" disabled={!fits(length, dotted)} onClick={() => addNote(0, true)}>
                      A rest
                    </Button>
                    <Button variant="soft" size="sm" disabled={draft.notes.length === 0} onClick={() => set({ notes: draft.notes.slice(0, -1) })}>
                      Take the last one back
                    </Button>
                  </div>
                </div>
              </div>

              {draft.notes.length === 0 && (
                <div className="mt-5">
                  <div className="mb-2 text-[1.05rem] font-semibold">Does the tune start a little before the first full bar?</div>
                  <Segmented
                    value={draft.pickup}
                    onChange={(v) => set({ pickup: Number(v) })}
                    options={[
                      { value: 0, label: 'No' },
                      { value: 0.5, label: 'Half a beat' },
                      { value: 1, label: 'One beat' },
                      { value: 1.5, label: 'One and a half' },
                      { value: 2, label: 'Two beats' },
                    ]}
                  />
                </div>
              )}
            </Card>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Button size="lg" onClick={() => save()}>
              Keep it
            </Button>
            <Button variant="soft" size="lg" onClick={share} icon={<Icon.Share size={20} />}>
              Send it as a file
            </Button>
            {existing && <RemoveSong song={existing} onGone={() => onClose()} />}
          </div>
        </div>
      </div>

      <Sheet open={parting} onClose={() => setParting(false)} title="Keep it without its recording?">
        <p className="text-[1.1rem] leading-relaxed text-os-muted">
          This song was written out from a recording. Bars can be changed, taken off the end or added there. With other bars gone or come, the chords no longer line up with it. You would play the song with the band from then on, and not with the record.
        </p>
        <div className="mt-5 grid gap-3">
          <Button size="lg" onClick={() => setParting(false)}>
            Go back to the bars
          </Button>
          <Button
            variant="ghost"
            size="lg"
            onClick={() => {
              setParting(false);
              save(true);
            }}
          >
            Keep it without the recording
          </Button>
        </div>
      </Sheet>
      <Sheet open={leaving} onClose={() => setLeaving(false)} title={existing ? 'Keep your changes?' : 'Keep this song?'}>
        <p className="text-[1.1rem] leading-relaxed text-os-muted">{existing ? 'They are not kept yet. If you leave now, the song stays as it was.' : 'It is not kept yet. If you leave now, what you have written is lost.'}</p>
        <div className="mt-5 grid gap-3">
          <Button
            size="lg"
            onClick={() => {
              setLeaving(false);
              save();
            }}
          >
            Keep it
          </Button>
          <Button variant="soft" size="lg" onClick={() => setLeaving(false)}>
            Go on writing
          </Button>
          <Button variant="ghost" size="lg" onClick={() => onClose()}>
            Leave without keeping it
          </Button>
        </div>
      </Sheet>
    </div>
  );
}
