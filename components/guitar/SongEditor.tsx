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
 * taps. Everything is still large enough to use at arm's length.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { guitar } from '@/lib/guitar/audio/engine';
import { playScore } from '@/lib/guitar/audio/instrument';
import { SHAPES } from '@/lib/guitar/music/chords';
import { parseScore, type Score } from '@/lib/guitar/music/score';
import { STRING_LETTER, measureBeats, pulsesPerMeasure, type DurSym, type StringNo, type TimeSig } from '@/lib/guitar/music/theory';
import { ROW, closeTune, draftProblem, draftToSong, emptyDraft, noteBeats, songFile, songToDraft, strumsFor, tuneLine, type Draft, type TuneNote } from '@/lib/guitar/learn/mysongs';
import { useGuitar } from '@/lib/guitar/learn/store';
import { shareFile } from '@/lib/guitar/native/bridge';
import { ChordDiagram } from './ChordDiagram';
import { PatternView } from './Figures';
import { useKnownChords } from './hooks';
import { TabView } from './TabView';
import { Button, Card, Icon, IconButton, Segmented } from './ui';

const TIMES: Array<{ value: string; label: string; time: TimeSig }> = [
  { value: '4/4', label: 'Four', time: [4, 4] },
  { value: '3/4', label: 'Three', time: [3, 4] },
  { value: '6/8', label: 'Six eight', time: [6, 8] },
];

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

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="text-[1.05rem] font-semibold">{label}</span>
      {hint && <span className="ml-2 text-[15px] text-os-muted">{hint}</span>}
      <div className="mt-2">{children}</div>
    </label>
  );
}

function Stepper({ value, onChange, min, max, step = 1, unit }: { value: number; onChange: (v: number) => void; min: number; max: number; step?: number; unit?: string }) {
  return (
    <div className="inline-flex items-center gap-2">
      <Button variant="soft" size="sm" className="w-12 px-0 text-2xl" onClick={() => onChange(Math.max(min, value - step))} aria-label="Less">
        -
      </Button>
      <span className="min-w-[5.5rem] text-center text-[1.3rem] font-semibold tabular-nums">
        {value}
        {unit ? ` ${unit}` : ''}
      </span>
      <Button variant="soft" size="sm" className="w-12 px-0 text-2xl" onClick={() => onChange(Math.min(max, value + step))} aria-label="More">
        +
      </Button>
    </div>
  );
}

const inputClass = 'h-14 w-full rounded-2xl border border-os-line bg-os-bg px-4 text-[1.2rem] outline-none focus:border-os-ink';

export default function SongEditor({ id, kind = 'strum', onClose }: { id?: string; kind?: 'strum' | 'melody'; onClose: (savedId?: string) => void }) {
  const existing = useGuitar((s) => (id ? s.mySongs[id] : undefined));
  const saveMySong = useGuitar((s) => s.saveMySong);
  const deleteMySong = useGuitar((s) => s.deleteMySong);
  const known = useKnownChords();
  const [draft, setDraft] = useState<Draft>(() => (existing ? songToDraft(existing) : emptyDraft(kind)));
  const [bar, setBar] = useState(0);
  const [slot, setSlot] = useState(0);
  const [split, setSplit] = useState(false);
  const [string, setString] = useState<StringNo>(1);
  const [length, setLength] = useState<DurSym>('q');
  const [dotted, setDotted] = useState(false);
  const [tried, setTried] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [shared, setShared] = useState(false);
  const stopHear = useRef<(() => void) | null>(null);
  const taps = useRef<number[]>([]);
  useEffect(() => () => stopHear.current?.(), []);

  const set = useCallback((patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch })), []);
  const pulses = pulsesPerMeasure(draft.time);
  const problem = useMemo(() => draftProblem(draft), [draft]);
  const strums = strumsFor(draft.time);

  // ------------------------------------------------------------------ chords

  const setTime = (time: TimeSig) => {
    const n = pulsesPerMeasure(time);
    // Each bar keeps its first chord. A change inside a bar is dropped, since the beats no longer line up.
    set({ time, bars: draft.bars.map((b) => [b[0], ...Array.from({ length: n - 1 }, () => '.')]), strum: strumsFor(time)[0].pattern, feel: null, notes: [], pickup: 0 });
    setSplit(false);
    setSlot(0);
  };

  const putChord = (chord: string) => {
    setDraft((d) => {
      const bars = d.bars.map((b) => b.slice());
      if (!bars[bar]) return d;
      if (split) bars[bar][slot] = chord;
      else bars[bar] = [chord, ...Array.from({ length: pulses - 1 }, () => '.')];
      // Writing a whole bar moves on to the next one, and makes it if there is none, so a song can be tapped in chord after chord.
      if (!split && bar === bars.length - 1) bars.push([chord, ...Array.from({ length: pulses - 1 }, () => '.')]);
      return { ...d, bars };
    });
    if (!split) setBar((b) => b + 1);
  };

  const removeBar = () => {
    if (draft.bars.length <= 1) return;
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

  const copyRow = () => {
    const from = Math.max(0, draft.bars.length - ROW);
    set({ bars: [...draft.bars, ...draft.bars.slice(from).map((b) => b.slice())] });
  };

  const namePart = (name: string | null) => {
    const parts = { ...draft.parts };
    if (name) parts[bar] = name;
    else delete parts[bar];
    set({ parts });
  };

  const rows = Math.ceil(draft.bars.length / ROW);
  const here = draft.bars[bar];
  const chordHere = here ? (split ? here[slot] : here[0]) : null;
  const palette = useMemo(() => [...known.filter((c) => ALL_CHORDS.includes(c)), ...ALL_CHORDS.filter((c) => !known.includes(c))], [known]);

  // -------------------------------------------------------------------- tune

  const tune = useMemo(() => tuneLine(draft.notes, draft.time, draft.pickup), [draft.notes, draft.time, draft.pickup]);
  const room = tune.left > 0 ? tune.left : tune.measures === 0 && draft.pickup > 0 ? draft.pickup : measureBeats(draft.time);
  const tuneScore: Score | null = useMemo(() => {
    if (draft.kind !== 'melody' || draft.notes.length === 0) return null;
    try {
      const line = tuneLine(closeTune(draft.notes, draft.time, draft.pickup), draft.time, draft.pickup).line;
      return parseScore({ line, time: draft.time, tempo: draft.tempo, pickup: draft.pickup || undefined });
    } catch {
      return null;
    }
  }, [draft.kind, draft.notes, draft.pickup, draft.tempo, draft.time]);
  const fits = (dur: DurSym, dot: boolean) => noteBeats({ dur, dotted: dot }) <= room + 1e-9;
  const addNote = (fret: number, rest = false) => {
    if (!fits(length, dotted)) return;
    const n: TuneNote = { string, fret, dur: length, dotted, rest: rest || undefined };
    set({ notes: [...draft.notes, n] });
    if (!rest) {
      // Each note sounds as it is written, so a wrong fret is heard at once.
      void guitar.unlock().then(() => guitar.pluck(40 + [24, 19, 15, 10, 5, 0][string - 1] + fret, undefined, { string, seconds: 0.8 }));
    }
  };

  // ------------------------------------------------------------------- whole

  const hear = () => {
    stopHear.current?.();
    stopHear.current = null;
    try {
      const song = draftToSong(draft, 'my-draft');
      const score = parseScore({ time: song.time, tempo: song.tempo, chart: song.chart, strum: song.strum, line: song.line, pickup: song.pickup });
      void guitar.unlock().then(() => {
        stopHear.current = playScore(score, {});
      });
    } catch {
      /* the message under the buttons says what is wrong */
    }
  };

  const tapTempo = () => {
    const now = performance.now();
    taps.current = [...taps.current.filter((t) => now - t < 2500), now].slice(-5);
    if (taps.current.length >= 3) {
      const gaps = taps.current.slice(1).map((t, i) => t - taps.current[i]);
      const bpm = Math.round(60000 / (gaps.reduce((a, g) => a + g, 0) / gaps.length));
      set({ tempo: Math.max(40, Math.min(200, bpm)) });
    }
  };

  const save = () => {
    setTried(true);
    if (problem) return;
    stopHear.current?.();
    const song = draftToSong(draft);
    saveMySong(song);
    onClose(song.id);
  };

  const share = () => {
    if (problem) {
      setTried(true);
      return;
    }
    const song = draftToSong(draft, draft.id ?? 'my-shared');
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
    setShared(true);
  };

  return (
    <div className="absolute inset-0 z-40 flex flex-col bg-os-bg os-safe-top os-safe-bottom" data-os-sheet>
      <header className="flex h-16 shrink-0 items-center gap-2 px-3">
        <IconButton label="Close" onClick={() => onClose()} className="h-14 w-14">
          <Icon.Close size={26} />
        </IconButton>
        <div className="min-w-0 flex-1 truncate font-os-serif text-[1.5rem]">{existing ? 'Change this song' : draft.kind === 'melody' ? 'A tune of your own' : 'A song of your own'}</div>
        <Button variant="soft" size="sm" onClick={hear} icon={<Icon.Ear size={18} />}>
          Hear it
        </Button>
        <Button size="sm" onClick={save} className="mr-2">
          Keep it
        </Button>
      </header>
      <div className="os-scroll min-h-0 flex-1">
        <div className="mx-auto w-full max-w-5xl space-y-5 px-6 pb-16 pt-2">
          <p className="text-[1.1rem] leading-relaxed text-os-muted">
            Write in a song from music you own, for your own playing. It stays on this iPad, and plays like any other song in the app.
          </p>
          {tried && problem && <div className="rounded-2xl bg-os-hint/15 px-5 py-4 text-[1.15rem] font-medium text-os-hint-ink">{problem}</div>}

          <Card className="grid gap-5 p-6 landscape:grid-cols-2">
            <Field label="Name">
              <input className={inputClass} value={draft.title} onChange={(e) => set({ title: e.target.value })} placeholder="The name of the song" />
            </Field>
            <Field label="By" hint="if you like">
              <input className={inputClass} value={draft.artist} onChange={(e) => set({ artist: e.target.value })} placeholder="Who made it known" />
            </Field>
            <Field label="Beats in a bar">
              <Segmented value={`${draft.time[0]}/${draft.time[1]}`} onChange={(v) => setTime(TIMES.find((t) => t.value === v)!.time)} options={TIMES.map((t) => ({ value: t.value, label: t.label }))} />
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
              <Stepper value={draft.capo} onChange={(capo) => set({ capo })} min={0} max={7} />
            </Field>
          </Card>

          {draft.kind === 'strum' ? (
            <>
              <Card className="p-6">
                <h2 className="font-os-serif text-[1.6rem]">The chords, bar by bar</h2>
                <p className="mt-1 text-[1.05rem] text-os-muted">Tap a chord to write it into the bar that is marked. It moves on to the next bar by itself.</p>
                <div className="mt-4 space-y-3">
                  {Array.from({ length: rows }, (_, r) => (
                    <div key={r}>
                      <div className="grid grid-cols-4 gap-2">
                        {draft.bars.slice(r * ROW, r * ROW + ROW).map((b, k) => {
                          const i = r * ROW + k;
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
                              <span className="absolute left-3 top-1.5 text-[12px] font-semibold text-os-faint">
                                {i + 1}
                                {draft.parts[i] ? ` · ${draft.parts[i]}` : ''}
                              </span>
                              <span className="mt-4 block truncate font-os-serif text-[1.7rem] font-semibold leading-none">{b.filter((x) => x !== '.' && x !== '').join('  ') || '.'}</span>
                            </button>
                          );
                        })}
                      </div>
                      <input
                        className="mt-2 h-12 w-full rounded-xl border border-os-line bg-os-bg px-4 text-[1.05rem] outline-none focus:border-os-ink"
                        value={draft.words[r] ?? ''}
                        onChange={(e) => {
                          const words = draft.words.slice();
                          while (words.length <= r) words.push('');
                          words[r] = e.target.value;
                          set({ words });
                        }}
                        placeholder={`Words for bars ${r * ROW + 1} to ${Math.min(draft.bars.length, r * ROW + ROW)}, if you like`}
                      />
                    </div>
                  ))}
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
                  {split && (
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
                        className={`h-14 min-w-[4rem] rounded-2xl px-4 font-os-serif text-[1.35rem] font-semibold ${c === chordHere ? 'bg-os-ink text-os-bg' : i < known.length ? 'bg-os-raised text-os-ink' : 'border border-os-line bg-os-bg text-os-muted'}`}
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
                    Copy the last {Math.min(ROW, draft.bars.length)} bars
                  </Button>
                  <Button variant="soft" size="sm" onClick={removeBar} disabled={draft.bars.length <= 1}>
                    Take out bar {bar + 1}
                  </Button>
                  <span className="ml-2 text-[1.05rem] text-os-muted">Bar {bar + 1} starts the</span>
                  {PART_NAMES.map((n) => (
                    <button key={n} onClick={() => namePart(draft.parts[bar] === n ? null : n)} className={`h-11 rounded-full px-4 text-[15px] font-semibold ${draft.parts[bar] === n ? 'bg-os-ink text-os-bg' : 'bg-os-raised text-os-muted'}`}>
                      {n}
                    </button>
                  ))}
                </div>
              </Card>

              <Card className="p-6">
                <h2 className="font-os-serif text-[1.6rem]">The strum</h2>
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
              <h2 className="font-os-serif text-[1.6rem]">The tune, note by note</h2>
              <p className="mt-1 text-[1.05rem] text-os-muted">Choose the string and how long the note lasts, then tap its fret. It is written as tab, the way guitar songbooks print it.</p>
              <div className="mt-4 min-h-[9rem] rounded-2xl bg-os-bg p-3">{tuneScore ? <TabView score={tuneScore} fingers={false} compact /> : <div className="flex h-[8rem] items-center justify-center text-os-faint">The tune will appear here.</div>}</div>
              <div className="mt-2 text-[1.05rem] text-os-muted">
                {tune.measures === 0 && draft.notes.length === 0 ? 'Start with the first note.' : `Room left in this bar: ${room} ${room === 1 ? 'beat' : 'beats'}.`}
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
                        disabled={!fits(l.dur, dotted)}
                        onClick={() => setLength(l.dur)}
                        className={`h-12 rounded-full px-5 text-[1.05rem] font-semibold disabled:opacity-35 ${length === l.dur ? 'bg-os-ink text-os-bg' : 'bg-os-raised text-os-ink'}`}
                      >
                        {l.label}
                      </button>
                    ))}
                    <button onClick={() => setDotted((d) => !d)} className={`h-12 rounded-full px-5 text-[1.05rem] font-semibold ${dotted ? 'bg-os-ink text-os-bg' : 'bg-os-raised text-os-ink'}`}>
                      Dotted
                    </button>
                  </div>
                  <div className="mb-2 mt-4 text-[1.05rem] font-semibold">Fret</div>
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
            <Button size="lg" onClick={save}>
              Keep it
            </Button>
            <Button variant="soft" size="lg" onClick={share} icon={<Icon.Share size={20} />}>
              {shared ? 'Sent as a file' : 'Send it as a file'}
            </Button>
            {existing &&
              (confirmDelete ? (
                <Button
                  variant="danger"
                  size="lg"
                  onClick={() => {
                    deleteMySong(existing.id);
                    onClose();
                  }}
                >
                  Yes, remove it
                </Button>
              ) : (
                <Button variant="ghost" size="lg" onClick={() => setConfirmDelete(true)}>
                  Remove this song
                </Button>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
}
