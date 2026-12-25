'use client';

import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Accidental,
  Annotation,
  Barline,
  Beam,
  Dot,
  Formatter,
  GhostNote,
  Renderer,
  Stave,
  StaveConnector,
  StaveNote,
  StaveTie,
  Tuplet,
  Voice,
  type Note,
  type StemmableNote,
} from 'vexflow/bravura';
import { tiedOn, tupletTime, type Clef, type Score, type StaffEvent, type Step } from '@/lib/piano/music/score';
import { LETTERS, diatonicIndex, keyInfo, pitchLabel, signatureAccidentals, type Hand, type Pitch } from '@/lib/piano/music/theory';

export type NoteMark = 'ok' | 'warn' | 'bad';

export interface ScoreViewHandle {
  /** Move the cursor to a step, or hide it with null. */
  setCursor(stepIndex: number | null): void;
  mark(noteId: string, state: NoteMark | null): void;
  clearMarks(): void;
  /** Light a note while the app plays it for the learner, or let it fade again. */
  sound?(noteId: string, on: boolean): void;
  /** Turn back to the top of the music, for a run that is about to begin. Views that never scroll have no need of it. */
  rewind?(): void;
}

export interface ScoreViewProps {
  score: Score;
  /** Steps the cursor follows. Defaults to every step in the score. */
  steps?: Step[];
  showFingering?: boolean;
  showNames?: boolean;
  /** Dim the other hand so one hand stands out. */
  focusHand?: Hand | null;
  /** Dim every note but these, for a learner who plays one line of a piece while the app plays the rest. */
  focusNotes?: Set<string> | null;
  /** Fixed zoom. When omitted the view picks the largest size that fits. */
  zoom?: number;
  maxZoom?: number;
  minZoom?: number;
  /** How much of the foot of the page is covered just now, in pixels, by the keys that come up over it. */
  covered?: number;
  showMeasureNumbers?: boolean;
  /** Draw the time signature. Off for single notes shown as flash cards. */
  showTime?: boolean;
  /** Draw chord letters above the staff. Off until the course has explained them. */
  showChords?: boolean;
  /** Told the height the music needs once it is drawn, so a small frame can grow to hold it. */
  onHeight?: (height: number) => void;
  className?: string;
}

/** From the middle of a note to the edge of the box around it. It stays short of the finger number beyond. */
const CLEAR = 8.5;

interface NotePos {
  x: number;
  w: number;
  /** The middle of its head. */
  y: number;
  system: number;
  head: SVGElement | null;
  group: SVGElement | null;
}

interface SystemBox {
  top: number;
  bottom: number;
  /** Top of the room kept for this line, with its chord symbols and finger numbers. */
  page: number;
  /** Bottom of its lowest notes. The finger numbers under them are not counted. */
  foot: number;
  /** Bottom of all of it, with the finger numbers. */
  end: number;
}

interface SystemPlan {
  measures: number[];
  widths: number[];
  lead: number;
  offsetX: number;
  /** Where the line starts down the page, and the room it takes. Each line takes only what its own notes need. */
  y: number;
  height: number;
  /** From the top of the line's room to the bottom of its lowest notes, which is how much of it has to be seen to read ahead. */
  foot: number;
  /** From the top of the line's room to the top line of its upper staff. */
  staffTop: number;
  /** From the top line of the upper staff to the top line of the lower. */
  staffGap: number;
}

interface Plan {
  systems: SystemPlan[];
  /** The room two neighbouring lines take together, at most: the line being played, and the notes of the one read ahead. */
  pair: number;
  height: number;
}

/** The size from which music reads easily at the piano. Smaller is used only where it buys something. */
const COMFORTABLE = 1.3;

/** Empty room left under each line, between it and the next. */
const LINE_GAP = 14;

const LEFT_PAD = 16;
const RIGHT_PAD = 8;
const NOTE_SPACE = 36;
const DUR_MAP: Record<string, string> = { w: 'w', h: 'h', q: 'q', e: '8', s: '16', z: '32' };

function vexKey(p: Pitch): string {
  const acc = p.acc === 0 ? '' : p.acc > 0 ? '#'.repeat(p.acc) : 'b'.repeat(-p.acc);
  return `${LETTERS[p.letter].toLowerCase()}${acc}/${p.octave}`;
}

/** Where a rest sits. With two lines on a staff each keeps its rests to its own side. */
function restKey(sym: string, clef: Clef, line: 0 | 1 | 2): string {
  if (line === 1) return clef === 'treble' ? 'f/5' : 'a/3';
  if (line === 2) return clef === 'treble' ? 'e/4' : 'g/2';
  if (clef === 'treble') return sym === 'w' ? 'd/5' : 'b/4';
  return sym === 'w' ? 'f/3' : 'd/3';
}

/** The top line of a staff, F5 or A3, and its bottom line, E4 or G2, as steps of the scale. */
const topLine = (clef: Clef) => (clef === 'treble' ? 38 : 26);
const bottomLine = (clef: Clef) => (clef === 'treble' ? 30 : 18);

/** Which way the stems of notes that share a beam point, taken together, since the lowest of them may be far from the highest. */
function beamDirections(events: StaffEvent[], [top, bottom]: [number, number], start: number, middle: number): Map<StaffEvent, boolean> {
  const length = bottom === 8 ? (top % 3 === 0 ? 1.5 : 1) : 4 / bottom;
  const groups = new Map<number, StaffEvent[]>();
  for (const ev of events) {
    if (ev.kind !== 'note' || !(ev.sym === 'e' || ev.sym === 's' || ev.sym === 'z')) continue;
    const at = Math.floor((ev.start - start + 1e-3) / length);
    groups.set(at, [...(groups.get(at) ?? []), ev]);
  }
  const out = new Map<StaffEvent, boolean>();
  groups.forEach((group) => {
    const lean = group.reduce((a, ev) => a + ev.pitches.reduce((b, p) => b + diatonicIndex(p) - middle, 0), 0);
    for (const ev of group) out.set(ev, lean < 0);
  });
  return out;
}

/** How far one hand's notes reach beyond its staff in one measure, in steps of the scale. */
interface Reach {
  above: number;
  below: number;
  /** With the stems that point away from the staff, which carry the finger numbers of their notes. */
  aboveStem: number;
  belowStem: number;
}

/** The most finger numbers over one note of a measure, and under one, for each hand. 0 where there are none. */
type Stacks = Array<Record<Hand, { above: number; below: number }>>;

interface MeasureFacts {
  /** The width its music takes, before a line is stretched to fill the page. */
  natural: number;
  /** Room for a new key or meter where it begins, and for a new clef where it ends. */
  enter: number;
  leave: number;
  reach: Record<Hand, Reach>;
}

const factsOf = new WeakMap<Score, MeasureFacts[]>();

const signWidth = (key: string) => {
  const n = Math.abs(keyInfo(key).signature);
  return n > 0 ? n * 11 + 8 : 0;
};

/** What the layout needs to know of each measure. Worked out once for a score, however many sizes are tried. */
function measureFacts(score: Score): MeasureFacts[] {
  const known = factsOf.get(score);
  if (known) return known;
  const groups: Array<Record<Hand, StaffEvent[]>> = Array.from({ length: score.measureCount }, () => ({ R: [], L: [] }));
  for (const hand of score.hands) for (const ev of score.staff[hand]) groups[ev.measure][hand].push(ev);
  const facts = groups.map((group, m): MeasureFacts => {
    const sign = score.signs[m];
    const before = m > 0 ? score.signs[m - 1] : sign;
    const after = m + 1 < score.measureCount ? score.signs[m + 1] : sign;
    const sigAcc = signatureAccidentals(sign.key);
    const positions = new Set<number>();
    let accidentals = 0;
    let shortest = 4;
    const reach = {} as Record<Hand, Reach>;
    for (const hand of ['R', 'L'] as Hand[]) {
      const clef = sign.clefs[hand];
      const top = topLine(clef);
      const bottom = bottomLine(clef);
      const two = hasTwoLines(group[hand]);
      const beamed = two ? null : beamDirections(group[hand], sign.time, score.measureStarts[m], top - 4);
      const r: Reach = { above: 0, below: 0, aboveStem: 0, belowStem: 0 };
      for (const ev of group[hand]) {
        if (ev.kind === 'space') continue;
        positions.add(Math.round(ev.start * 960));
        if (ev.beats < shortest) shortest = ev.beats;
        if (ev.kind !== 'note') continue;
        for (const p of ev.pitches) if (p.acc !== sigAcc[p.letter]) accidentals++;
        const ds = ev.pitches.map(diatonicIndex);
        const hi = Math.max(...ds);
        const lo = Math.min(...ds);
        r.above = Math.max(r.above, hi - top);
        r.below = Math.max(r.below, bottom - lo);
        // A stem that points up carries its finger number above its tip, which stands higher than the note
        // itself. Notes below the middle line have such stems, and so has all of an upper line.
        const up = two ? ev.voice === 1 : (beamed?.get(ev) ?? (lo + hi) / 2 < top - 4);
        if (ev.sym !== 'w' && up) r.aboveStem = Math.max(r.aboveStem, hi + (ev.tuplet > 0 ? 10 : 7) - top);
        if (ev.sym !== 'w' && two && ev.voice === 2) r.belowStem = Math.max(r.belowStem, bottom - (lo - 7));
      }
      reach[hand] = r;
    }
    const n = Math.max(positions.size, 1);
    // Quick notes stand closer together, triplets among them, so that a line holds enough of them at a size that is easy to read.
    const space = shortest <= 0.34 ? NOTE_SPACE * 0.82 : NOTE_SPACE;
    const newKey = before.key !== sign.key ? Math.max(signWidth(sign.key), signWidth(before.key)) + 6 : 0;
    return {
      natural: Math.max(92, 30 + n * space + Math.min(accidentals, 6) * 9),
      enter: newKey + (sameTime(before.time, sign.time) ? 0 : 28),
      leave: score.hands.some((h) => after.clefs[h] !== sign.clefs[h]) ? 26 : 0,
      reach,
    };
  });
  factsOf.set(score, facts);
  return facts;
}

const sameTime = (a: [number, number], b: [number, number]) => a[0] === b[0] && a[1] === b[1];

/** The lines that are seen in these events of one measure. A line of nothing but unseen space is not, and the other is then drawn as if it were alone. */
function linesOf(events: StaffEvent[]): Array<1 | 2> {
  return ([1, 2] as const).filter((line) => events.some((ev) => ev.voice === line && ev.kind !== 'space'));
}

const hasTwoLines = (events: StaffEvent[]) => linesOf(events).length === 2;

/** How the finger numbers stack in each measure, given which of them are shown. */
function stacksOf(score: Score, fingersOf: (ev: StaffEvent) => number[]): Stacks {
  const out: Stacks = Array.from({ length: score.measureCount }, () => ({ R: { above: 0, below: 0 }, L: { above: 0, below: 0 } }));
  for (const hand of score.hands) {
    const measures: StaffEvent[][] = out.map(() => []);
    for (const ev of score.staff[hand]) measures[ev.measure].push(ev);
    measures.forEach((events, m) => {
      const two = hasTwoLines(events);
      for (const ev of events) {
        const side = (two ? ev.voice === 1 : hand === 'R') ? 'above' : 'below';
        out[m][hand][side] = Math.max(out[m][hand][side], fingersOf(ev).length);
      }
    });
  }
  return out;
}

function planLayout(score: Score, width: number, opts: { stacks: Stacks | null; names: boolean; chords: boolean; time: boolean }): Plan {
  const facts = measureFacts(score);
  const available = Math.max(200, width - LEFT_PAD - RIGHT_PAD);
  /** What stands before the first note of a line that begins at this measure: its clef, its key, and its meter where that is new. */
  const leadOf = (m: number) => {
    const sign = score.signs[m];
    const before = m > 0 ? score.signs[m - 1] : null;
    const key = Math.max(signWidth(sign.key), before && before.key !== sign.key ? signWidth(before.key) : 0);
    const time = m === 0 ? opts.time : before !== null && !sameTime(before.time, sign.time);
    return 40 + key + (time ? 30 : 0);
  };

  const systems: SystemPlan[] = [];
  let i = 0;
  while (i < score.measureCount) {
    const lead = leadOf(i);
    /** The room a measure takes, stretched or not: its signs do not stretch. */
    const fixed = (m: number) => (m === i ? 0 : facts[m].enter) + facts[m].leave;
    let sum = 0;
    let count = 0;
    while (i + count < score.measureCount && (count === 0 || sum + facts[i + count].natural + fixed(i + count) + lead <= available)) {
      sum += facts[i + count].natural + fixed(i + count);
      count++;
    }
    const remaining = score.measureCount - i;
    if (count < remaining) {
      // Break on phrase friendly counts so lines end where phrases tend to.
      const skip = systems.length === 0 && score.pickup > 0 ? 1 : 0;
      const body = count - skip;
      const nice = body >= 8 ? 8 : body >= 4 ? 4 : body >= 2 ? 2 : body;
      count = nice + skip;
    }
    const measures: number[] = [];
    for (let k = 0; k < count; k++) measures.push(i + k);
    const signs = measures.map(fixed);
    const signSum = signs.reduce((a, b) => a + b, 0);
    const raw = measures.map((m) => facts[m].natural);
    const rawSum = raw.reduce((a, b) => a + b, 0);
    const isLast = i + count >= score.measureCount;
    let stretch = (available - lead - signSum) / rawSum;
    const cap = systems.length === 0 && isLast ? 1.5 : 1.4;
    let offsetX = 0;
    if (isLast && stretch > cap) {
      stretch = cap;
      // A short single line looks best centred.
      if (systems.length === 0) offsetX = (available - lead - signSum - rawSum * stretch) / 2;
    }
    systems.push({ measures, widths: raw.map((w, k) => w * stretch + signs[k]), lead, offsetX, y: 0, height: 0, foot: 0, staffTop: 0, staffGap: 0 });
    i += count;
  }

  // Vertical room, line by line, from how far that line's own notes travel beyond the staves. One
  // high note or one stacked chord in the last measure does not make every line of the piece taller.
  const two = score.hands.length === 2;
  const topHand = score.hands[0];
  const bottomHand = score.hands[score.hands.length - 1];
  const nameRoom = opts.names ? 14 : 0;
  /** Finger numbers take one line, and a chord carries one for each of its notes, stacked. */
  const stacked = (n: number) => (n > 0 ? 16 + (n - 1) * 15 : 0);
  let y = 0;
  for (const sys of systems) {
    const most = (of: (r: MeasureFacts['reach']) => number) => Math.max(0, ...sys.measures.map((m) => of(facts[m].reach)));
    const above = most((r) => Math.max(r[topHand].above, r[topHand].aboveStem));
    const below = most((r) => Math.max(r[bottomHand].below, r[bottomHand].belowStem));
    // Between the staves there is room for a few notes beyond each before they need more.
    const middle = two ? most((r) => Math.max(r[topHand].below, r[bottomHand].above) - 3) : 0;
    const stems = two ? most((r) => Math.max(r[topHand].belowStem - 5, 0)) : 0;
    const tallest = (of: (s: Stacks[number]) => number) => (opts.stacks ? Math.max(0, ...sys.measures.map((m) => of(opts.stacks![m]))) : 0);
    // A hand with two lines has the numbers of one of them between the staves.
    const between = two ? tallest((s) => s[topHand].below + s[bottomHand].above) : 0;
    const padTop = 18 + above * 5 + nameRoom + stacked(tallest((s) => s[topHand].above)) + (opts.chords ? 20 : 0);
    const padBottom = 16 + below * 5 + nameRoom + stacked(tallest((s) => s[bottomHand].below));
    sys.staffTop = padTop;
    sys.staffGap = two ? 92 + Math.max(middle, stems) * 5 + (opts.stacks ? 12 : 0) + between * 13 : 0;
    sys.foot = padTop + sys.staffGap + 40 + below * 5 + 10;
    sys.height = padTop + 40 + sys.staffGap + padBottom + LINE_GAP;
    sys.y = y;
    y += sys.height;
  }
  let pair = 0;
  systems.forEach((sys, i) => {
    const next = systems[i + 1];
    pair = Math.max(pair, next ? next.y + next.foot - sys.y : sys.height - LINE_GAP);
  });
  return { systems, pair, height: y + 6 };
}

function cssColor(el: HTMLElement, name: string, alpha = 1): string {
  const v = getComputedStyle(el).getPropertyValue(name).trim();
  if (!v) return alpha === 1 ? '#1e1c19' : `rgba(30,28,25,${alpha})`;
  const [r, g, b] = v.split(/\s+/);
  return alpha === 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

const ScoreView = forwardRef<ScoreViewHandle, ScoreViewProps>(function ScoreView(
  {
    score,
    steps,
    showFingering = true,
    showNames = false,
    focusHand = null,
    focusNotes = null,
    zoom,
    maxZoom = 1.9,
    minZoom = 1.05,
    covered = 0,
    showMeasureNumbers = true,
    showTime = true,
    showChords = true,
    onHeight,
    className,
  },
  ref,
) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const positions = useRef(new Map<string, NotePos>());
  const systemBoxes = useRef<SystemBox[]>([]);
  const zoomRef = useRef(1);
  const cursorStep = useRef<number | null>(null);
  const coveredNow = useRef(covered);
  coveredNow.current = covered;
  /** How tall the music itself is on the page. */
  const tallRef = useRef(0);
  const marks = useRef(new Map<string, NoteMark>());
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [themeKey, setThemeKey] = useState(0);
  const activeSteps = useMemo(() => steps ?? score.steps, [steps, score]);
  const stepsRef = useRef(activeSteps);
  stepsRef.current = activeSteps;

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setSize((prev) => (Math.abs(prev.w - r.width) > 1 || Math.abs(prev.h - r.height) > 1 ? { w: r.width, h: r.height } : prev));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Redraw when the theme attribute on the app root changes.
  useEffect(() => {
    const root = wrapRef.current?.closest('.mc-root');
    if (!root) return;
    const mo = new MutationObserver(() => setThemeKey((k) => k + 1));
    mo.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    return () => mo.disconnect();
  }, []);

  /** Whether there is more of the music above and below, so that the page fades there and does not cut a line through. */
  const showMore = () => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    wrap.toggleAttribute('data-above', wrap.scrollTop > 2);
    const end = parseFloat(innerRef.current?.style.marginTop || '0') + tallRef.current;
    wrap.toggleAttribute('data-more', end - wrap.scrollTop - wrap.clientHeight > 12);
  };

  /** The music last drawn, so that new music can be told from the same music drawn again at a new size. */
  const drawn = useRef<Score | null>(null);

  const applyCursor = (index: number | null, smooth = true) => {
    const cur = cursorRef.current;
    const wrap = wrapRef.current;
    if (!cur || !wrap) return;
    if (index === null || index < 0 || index >= stepsRef.current.length) {
      cur.style.opacity = '0';
      return;
    }
    const step = stepsRef.current[index];
    let x0 = Infinity;
    let x1 = -Infinity;
    let high = Infinity;
    let low = -Infinity;
    let system = 0;
    for (const n of step.notes) {
      const p = positions.current.get(n.id);
      if (!p) continue;
      if (p.x < x0) x0 = p.x;
      if (p.x + p.w > x1) x1 = p.x + p.w;
      high = Math.min(high, p.y - CLEAR);
      low = Math.max(low, p.y + CLEAR);
      system = p.system;
    }
    if (!Number.isFinite(x0)) {
      cur.style.opacity = '0';
      return;
    }
    const z = zoomRef.current;
    const box = systemBoxes.current[system];
    const left = (x0 - 6) * z;
    // Over both staves, and as far beyond them as the notes to play are.
    const top = Math.min(box.top, high);
    cur.style.opacity = '1';
    cur.style.width = `${(x1 - x0 + 12) * z}px`;
    cur.style.height = `${(Math.max(box.bottom, low) - top) * z}px`;
    cur.style.transform = `translate(${left}px, ${top * z}px)`;
    // Keep the line being played in view, and the line after it too, so the
    // eye can read ahead. The page moves as the playing moves to a new line,
    // never in the middle of one.
    const viewTop = wrap.scrollTop;
    const viewBottom = viewTop + wrap.clientHeight;
    // The top of the line is the top of everything that belongs to it: chord
    // symbols, finger numbers and notes above the staff, not only the staff.
    const lift = innerRef.current ? parseFloat(innerRef.current.style.marginTop || '0') : 0;
    const sysTop = box.page * z + lift;
    const next = systemBoxes.current[system + 1];
    // Down to the lowest notes of the next line, and at the last line to the end of the page.
    const wantBottom = (next ? next.foot : box.end) * z + lift + (next ? 4 : 0);
    let to = viewTop;
    if (sysTop < viewTop || wantBottom > viewBottom) {
      // Clear of the edge, where what is left of the line before fades out.
      to = sysTop - 8;
      // Where the two lines are taller than the stand, the room above this line's upper staff gives way first,
      // so that the left hand of the next line can still be read ahead. The staff itself always stays in view.
      // It gives way only as far as brings the lower staff of the next line into view, not the numbers under it.
      const over = (next ? next.bottom : box.bottom) * z + lift + 4 - (to + wrap.clientHeight);
      if (over > 0) to = Math.min(to + over, box.top * z + lift - 8);
      to = Math.max(0, to);
    }
    // The keys come up when a learner hesitates, and they must not lie over the very line that is played. It moves
    // clear of them, and stays there when they go, so that the page is not up and down with them.
    const under = box.end * z + lift - (to + wrap.clientHeight - coveredNow.current);
    if (coveredNow.current > 0 && under > 0) {
      to = Math.max(to, Math.min(to + under, box.top * z + lift - 8));
      // At the end of the music there is room to be made for it first.
      const inner = innerRef.current;
      const short = inner ? to + wrap.clientHeight - (lift + inner.offsetHeight) : 0;
      if (inner && short > 0) inner.style.paddingBottom = `${parseFloat(inner.style.paddingBottom || '0') + Math.ceil(short)}px`;
    }
    if (Math.abs(to - viewTop) > 0.5) wrap.scrollTo({ top: to, behavior: smooth ? 'smooth' : 'auto' });
  };

  /**
   * Back to the top of the music. The page otherwise stays wherever the last
   * run left it, and the cursor's old place keeps it there even when the music
   * has changed to something shorter: the stand would then be showing nothing.
   */
  const rewind = () => {
    const cur = cursorRef.current;
    if (cur) {
      cur.style.opacity = '0';
      cur.style.height = '0px';
      cur.style.transform = 'translate(0px, 0px)';
    }
    cursorStep.current = null;
    if (wrapRef.current) wrapRef.current.scrollTop = 0;
  };

  const applyMark = (id: string, state: NoteMark | null) => {
    const p = positions.current.get(id);
    const el = p?.head ?? p?.group;
    if (!el) return;
    el.classList.remove('mc-note-ok', 'mc-note-warn', 'mc-note-bad');
    if (state) el.classList.add(`mc-note-${state}`);
  };

  useImperativeHandle(ref, () => ({
    setCursor(stepIndex) {
      cursorStep.current = stepIndex;
      applyCursor(stepIndex);
    },
    mark(noteId, state) {
      if (state) marks.current.set(noteId, state);
      else marks.current.delete(noteId);
      applyMark(noteId, state);
    },
    clearMarks() {
      marks.current.forEach((_, id) => applyMark(id, null));
      marks.current.clear();
      hostRef.current?.querySelectorAll('.mc-note-heard').forEach((el) => el.classList.remove('mc-note-heard'));
    },
    sound(noteId, on) {
      const p = positions.current.get(noteId);
      p?.group?.classList.toggle('mc-note-heard', on);
      p?.head?.classList.toggle('mc-note-heard', on);
    },
    rewind,
  }));

  useLayoutEffect(() => {
    const host = hostRef.current;
    const wrap = wrapRef.current;
    if (!host || !wrap || size.w < 40) return;
    host.innerHTML = '';
    positions.current.clear();
    systemBoxes.current = [];

    const hasFingering = showFingering && score.notes.some((n) => n.finger !== undefined);
    /** The finger numbers to print for an event: those of the notes the learner plays. What someone else plays needs none. */
    const fingersOf = (ev: StaffEvent): number[] => {
      if (!hasFingering || ev.kind !== 'note' || !ev.fingers || (focusHand && ev.hand !== focusHand)) return [];
      if (!focusNotes || ev.noteIds.every((id) => focusNotes.has(id))) return ev.fingers;
      return ev.fingers.length === ev.noteIds.length ? ev.fingers.filter((_, i) => focusNotes.has(ev.noteIds[i])) : [];
    };
    const withChords = showChords && score.chords.length > 0;
    const planOpts = { stacks: hasFingering ? stacksOf(score, fingersOf) : null, names: showNames, chords: withChords, time: showTime };

    // Pick the largest zoom whose layout fits the available height.
    let z = zoom ?? minZoom;
    let plan = planLayout(score, size.w / z, planOpts);
    if (zoom === undefined) {
      const candidates = [maxZoom, 1.75, 1.6, 1.45, 1.3, 1.18, 1.05, 0.95, minZoom].filter(
        (c, i, all) => c <= maxZoom && c >= minZoom && all.indexOf(c) === i,
      );
      const tried = candidates.map((c) => {
        const p = planLayout(score, size.w / c, planOpts);
        return {
          c,
          p,
          whole: p.height * c <= size.h - 4 || size.h < 60,
          // The line being played and the notes of the line after it, in view together.
          fits: p.pair * c + 8 <= size.h,
          perLine: score.measureCount / Math.max(1, p.systems.length),
          // How long a line lasts as it is played.
          seconds: (score.totalBeats * 60) / score.tempo / Math.max(1, p.systems.length),
        };
      });
      // The whole of it in view, as large as that allows.
      const whole = tried.find((t) => t.whole);
      // Or with pages turned as it is played: as large as still leaves two lines in view. A line also has to
      // hold enough of a phrase to read, some measures of it or some seconds of slow music, and not one measure
      // to a line however tall the page. Where no size gives such lines, as with wide measures on a narrow page,
      // the largest size that gives the longest lines to be had, since smaller would gain nothing.
      const fitting = tried.filter((t) => t.fits);
      const best = Math.max(0, ...fitting.map((t) => t.perLine));
      const paged = fitting.find((t) => t.perLine >= 2.5 || (t.perLine >= 1.75 && t.seconds >= 6)) ?? fitting.find((t) => t.perLine >= best - 1e-6);
      // Seeing all of a piece at once is worth having, but not at the price of notes too small to read
      // from the bench. Below a comfortable size, turning pages at a larger one is the better stand.
      const pick = whole && (whole.c >= COMFORTABLE || !paged || paged.c <= whole.c) ? whole : (paged ?? whole ?? tried[tried.length - 1]);
      z = pick.c;
      plan = pick.p;
    }
    zoomRef.current = z;
    // Labels do not shrink with the music all the way: at the smaller sizes they are set a little larger, to stay readable.
    const label = (base: number, most: number) => Math.max(base, Math.min(most, Math.round((base * 1.3) / z)));
    const fingerFont = label(11, 13);
    const nameFont = label(10, 12);
    const barFont = label(9, 11);
    const chordFont = label(13, 15);
    const logicalW = size.w / z;

    const ink = cssColor(host, '--mc-ink');
    const lineColor = cssColor(host, '--mc-ink', 0.5);
    const mutedColor = cssColor(host, '--mc-muted');

    const renderer = new Renderer(host, Renderer.Backends.SVG);
    renderer.resize(size.w, Math.ceil(plan.height * z));
    const ctx = renderer.getContext();
    ctx.scale(z, z);
    ctx.setFillStyle(ink);
    ctx.setStrokeStyle(ink);

    const eventNotes = new Map<StaffEvent, StaveNote | GhostNote>();
    const eventOf = new Map<Note, StaffEvent>();
    const noteSystem = new Map<StaffEvent, number>();
    const byMeasure: Record<Hand, StaffEvent[][]> = { R: [], L: [] };
    /** How far across the page each measure reaches. */
    const measureEnds: number[] = [];
    // A run of the same tuplet is numbered where it begins, and again at the head of each new line. Printed over
    // every group, a 3 is soon taken for a finger.
    const numbered = new Map<string, { tuplet: number; system: number; until: number }>();
    for (const hand of score.hands) {
      const groups: StaffEvent[][] = Array.from({ length: score.measureCount }, () => []);
      for (const ev of score.staff[hand]) groups[ev.measure].push(ev);
      byMeasure[hand] = groups;
    }

    /** The finger numbers as they come onto the page, and how many of them have been looked at. */
    const fingers = host.getElementsByClassName('vf-annotation');
    let looked = 0;
    plan.systems.forEach((sys, si) => {
      const sysY = sys.y;
      const yTop = sysY + sys.staffTop - 40;
      const staveY: Record<Hand, number> = { R: yTop, L: yTop };
      if (score.hands.length === 2) staveY.L = yTop + sys.staffGap;
      let x = LEFT_PAD + sys.offsetX;
      let firstStaves: Stave[] = [];
      let lastStaves: Stave[] = [];

      sys.measures.forEach((m, mi) => {
        const first = mi === 0;
        const width = sys.widths[mi] + (first ? sys.lead : 0);
        const staves: Partial<Record<Hand, Stave>> = {};
        const sign = score.signs[m];
        const before = m > 0 ? score.signs[m - 1] : null;
        const after = m + 1 < score.measureCount ? score.signs[m + 1] : null;
        const timeSpec = `${sign.time[0]}/${sign.time[1]}`;
        const newKey = before !== null && before.key !== sign.key;
        const newTime = before === null ? showTime : !sameTime(before.time, sign.time);
        for (const hand of score.hands) {
          const stave = new Stave(x, staveY[hand], width);
          if (first) stave.addClef(sign.clefs[hand]);
          else stave.setBegBarType(Barline.type.NONE);
          if (first || newKey) stave.addKeySignature(sign.key, newKey ? before.key : undefined);
          if (newTime) stave.addTimeSignature(timeSpec);
          // A new clef is written small, at the end of the measure before it, so that the hand is ready for it.
          if (after && after.clefs[hand] !== sign.clefs[hand]) stave.addEndClef(after.clefs[hand], 'small');
          if (m === score.measureCount - 1) stave.setEndBarType(Barline.type.END);
          stave.setStyle({ strokeStyle: lineColor, fillStyle: lineColor });
          stave.setContext(ctx).draw();
          staves[hand] = stave;
        }
        const list = score.hands.map((h) => staves[h]!);
        if (first) firstStaves = list;
        lastStaves = list;

        const startX = Math.max(...list.map((s) => s.getNoteStartX()));
        list.forEach((s) => s.setNoteStartX(startX));

        const byStaff: Voice[][] = [];
        const beams: Beam[] = [];
        const tuplets: Tuplet[] = [];
        const beamGroups = Beam.getDefaultBeamGroups(timeSpec);

        for (const hand of score.hands) {
          const clef = sign.clefs[hand];
          const here = byMeasure[hand][m];
          const seen = linesOf(here);
          const voices: Voice[] = [];
          for (const line of seen.length === 2 ? ([1, 2] as const) : ([0] as const)) {
            const events = here.filter((ev) => ev.voice === (line === 0 ? (seen[0] ?? 1) : line));
            // Finger numbers go outside the notes: over the right hand and under the left, and each side of a hand with two lines.
            const above = line === 0 ? hand === 'R' : line === 1;
            const stems = line === 0 ? {} : { stem_direction: line === 1 ? 1 : -1 };
            const notes: StemmableNote[] = [];
            const onlyRest = line === 0 && events.length === 1 && events[0].kind === 'rest';
            let run: { notes: StemmableNote[]; events: StaffEvent[]; beats: number } = { notes: [], events: [], beats: 0 };
            for (const ev of events) {
              const duration = DUR_MAP[ev.sym] + (ev.kind === 'rest' ? 'r' : '');
              const note =
                ev.kind === 'space'
                  ? new GhostNote({ duration: DUR_MAP[ev.sym], dots: ev.dots })
                  : new StaveNote({
                      keys: ev.kind === 'rest' ? [restKey(ev.sym, clef, line)] : ev.pitches.map(vexKey),
                      duration,
                      dots: ev.dots,
                      clef,
                      ...(line === 0 ? { auto_stem: true } : stems),
                      align_center: onlyRest,
                    });
              if (note instanceof StaveNote) {
                // The short lines above and below the staff are part of reading the note, so they are drawn in full ink.
                note.setLedgerLineStyle({ strokeStyle: ink, lineWidth: 1.4 });
                if (ev.dots > 0) for (let d = 0; d < ev.dots; d++) Dot.buildAndAttach([note], { all: true });
              }
              if (ev.kind === 'note') {
                const justify = above ? Annotation.VerticalJustify.TOP : Annotation.VerticalJustify.BOTTOM;
                const fingers = fingersOf(ev);
                if (fingers.length > 0) {
                  // Stack so the number nearest the staff belongs to the nearest note.
                  const order = above ? fingers.slice() : fingers.slice().reverse();
                  for (const f of order) {
                    const a = new Annotation(String(f)).setVerticalJustification(justify);
                    a.setFont('Arial', fingerFont, 'bold');
                    note.addModifier(a, 0);
                  }
                }
                if (showNames) {
                  const text = ev.pitches.map((p) => pitchLabel(p)).join(' ');
                  const a = new Annotation(text).setVerticalJustification(
                    above ? Annotation.VerticalJustify.BOTTOM : Annotation.VerticalJustify.TOP,
                  );
                  a.setFont('Arial', nameFont, 'normal');
                  note.addModifier(a, 0);
                }
              }
              if (run.notes.length > 0 && run.events[0].tuplet !== ev.tuplet) run = { notes: [], events: [], beats: 0 };
              if (ev.tuplet > 0) {
                run.notes.push(note);
                run.events.push(ev);
                run.beats += ev.beats;
                // A group is whole when it comes out at a plain length: three eighths, or a quarter and an eighth, in the time of two.
                if (Math.abs(run.beats * 4 - Math.round(run.beats * 4)) < 1e-4) {
                  // The tuplet sets the notes' length, so it is always made. Its number is drawn only where nothing else sits
                  // above the notes: stacked over finger numbers it floats far from its notes, and on a later line looks
                  // as if it belongs to the line before. The groups around it carry the number.
                  const tuplet = new Tuplet(run.notes, { num_notes: ev.tuplet, notes_occupied: tupletTime(ev.tuplet), ...(line === 2 ? { location: -1 } : {}) });
                  const crowded = run.events.some((e) => e.kind === 'note' && (above ? fingersOf(e).length > 0 : showNames));
                  const last = run.events[run.events.length - 1];
                  const line_ = `${hand}${line === 2 ? 2 : 1}`;
                  const had = numbered.get(line_);
                  const goesOn = had !== undefined && had.tuplet === ev.tuplet && had.system === si && Math.abs(had.until - run.events[0].start) < 1e-3;
                  const shown = goesOn || (!crowded && run.events.every((e) => e.kind !== 'space'));
                  if (shown && !goesOn) tuplets.push(tuplet);
                  if (shown) numbered.set(line_, { tuplet: ev.tuplet, system: si, until: last.start + last.beats });
                  run = { notes: [], events: [], beats: 0 };
                }
              }
              notes.push(note);
              eventNotes.set(ev, note);
              eventOf.set(note, ev);
              noteSystem.set(ev, si);
            }
            if (notes.length === 0) continue;
            const voice = new Voice({ num_beats: sign.time[0], beat_value: sign.time[1] });
            voice.setMode(Voice.Mode.SOFT);
            voice.addTickables(notes);
            beams.push(...Beam.generateBeams(notes, { groups: beamGroups, ...stems }));
            voices.push(voice);
          }
          if (voices.length > 0) Accidental.applyAccidentals(voices, sign.key);
          byStaff.push(voices);
        }

        const all = byStaff.flat();
        if (all.length > 0) {
          const formatter = new Formatter();
          // The lines of one staff make way for each other, so that a second between them does not print one note over another.
          byStaff.forEach((v) => v.length > 0 && formatter.joinVoices(v));
          const room = Math.min(...list.map((s) => s.getNoteEndX())) - startX - 12;
          formatter.format(all, Math.max(40, room));
          // A beam sets how far its stems reach, and a finger number goes by the stem of its note. So the beams are
          // worked out before anything is drawn. Otherwise the numbers under a slanted beam are printed on top of it.
          byStaff.forEach((v, k) => v.forEach((voice) => voice.getTickables().forEach((t) => (t as Note).setStave(list[k]))));
          beams.forEach((b) => {
            // As on a printed page, a beam over many notes lies almost flat, so that it does not climb away from the staff.
            const under = b.getNotes();
            const across = Math.abs(under[under.length - 1].getAbsoluteX() - under[0].getAbsoluteX());
            const slope = Math.min(0.25, 14 / Math.max(1, across));
            b.render_options.max_slope = slope;
            b.render_options.min_slope = -slope;
            b.postFormat();
          });
          byStaff.forEach((v, k) => v.forEach((voice) => voice.draw(ctx, list[k])));
          // What belongs only to notes that someone else plays is as faint as they are.
          const faint = (list: Note[]) =>
            list.length > 0 &&
            list.every((n) => {
              const ev = eventOf.get(n);
              return ev !== undefined && (focusHand ? ev.hand !== focusHand : focusNotes ? !ev.noteIds.some((id) => focusNotes.has(id)) : false);
            });
          const inGroup = (of: Note[], draw: () => void) => {
            const group = ctx.openGroup() as SVGElement | undefined;
            draw();
            ctx.closeGroup();
            if (faint(of)) group?.classList?.add('mc-beam-dim');
          };
          beams.forEach((b) => inGroup(b.getNotes(), () => b.setContext(ctx).draw()));
          tuplets.forEach((t) => inGroup(t.getNotes(), () => t.setContext(ctx).draw()));
        }

        if (score.hands.length === 2) {
          new StaveConnector(list[0], list[1]).setType(StaveConnector.type.SINGLE_RIGHT).setContext(ctx).draw();
        }
        if (showMeasureNumbers && first && si > 0) {
          ctx.save();
          ctx.setFont('Arial', barFont, 'normal');
          ctx.setFillStyle(mutedColor);
          ctx.fillText(String(m + 1 + score.measureOffset), x + 2, list[0].getYForLine(0) - 8);
          ctx.restore();
        }
        x += width;
        measureEnds[m] = x;
      });

      if (score.hands.length === 2 && firstStaves.length === 2) {
        new StaveConnector(firstStaves[0], firstStaves[1]).setType(StaveConnector.type.BRACE).setContext(ctx).draw();
        new StaveConnector(firstStaves[0], firstStaves[1]).setType(StaveConnector.type.SINGLE_LEFT).setContext(ctx).draw();
      }
      const topStave = lastStaves[0];
      const bottomStave = lastStaves[lastStaves.length - 1];
      // Under a beam or a long stem the numbers reach lower than was planned for, so the line ends where the last of them stands.
      let end = sysY + sys.height - LINE_GAP;
      for (; looked < fingers.length; looked++) end = Math.max(end, Number(fingers[looked].querySelector('text')?.getAttribute('y') ?? 0) + 2);
      systemBoxes.current.push({ top: topStave.getYForLine(0) - 16, bottom: bottomStave.getYForLine(4) + 16, page: sysY, foot: sysY + sys.foot, end });
    });

    // Ties, including ties that cross from one system to the next.
    for (const hand of score.hands) {
      for (const a of score.staff[hand]) {
        if (!a.tieToNext || a.kind !== 'note') continue;
        // The note it goes on to begins as this one ends, in this measure or the next, and mostly in the same line.
        const end = a.start + a.beats;
        const next = [...byMeasure[hand][a.measure], ...(byMeasure[hand][a.measure + 1] ?? [])]
          .filter((e) => e.kind === 'note' && Math.abs(e.start - end) < 1e-3)
          .sort((x, y) => Math.abs(x.voice - a.voice) - Math.abs(y.voice - a.voice));
        const holds = (e: StaffEvent) => a.pitches.some((p, pi) => tiedOn(a, pi) && e.pitches.some((q) => q.letter === p.letter && q.octave === p.octave && q.acc === p.acc));
        const b = next.find(holds);
        if (!b) continue;
        const na = eventNotes.get(a);
        const nb = eventNotes.get(b);
        if (!(na instanceof StaveNote) || !(nb instanceof StaveNote)) continue;
        const firstIdx: number[] = [];
        const lastIdx: number[] = [];
        a.pitches.forEach((p, pi) => {
          if (!tiedOn(a, pi)) return;
          const j = b.pitches.findIndex((q) => q.letter === p.letter && q.octave === p.octave && q.acc === p.acc);
          if (j >= 0) {
            firstIdx.push(pi);
            lastIdx.push(j);
          }
        });
        if (firstIdx.length === 0) continue;
        // With two lines on the staff each keeps its ties to its own side.
        const side = hasTwoLines(byMeasure[hand][a.measure]) ? (a.voice === 1 ? -1 : 1) : 0;
        const draw = (tie: StaveTie) => {
          if (side !== 0) tie.setDirection(side);
          tie.setContext(ctx).draw();
        };
        if (noteSystem.get(a) === noteSystem.get(b)) {
          draw(new StaveTie({ first_note: na, last_note: nb, first_indices: firstIdx, last_indices: lastIdx }));
        } else {
          // Each half of a tie split by the line break still names every note it ties. Left to itself the library
          // fills the missing list with a single note, and a tied chord of two or more notes then fails to draw.
          draw(new StaveTie({ first_note: na, first_indices: firstIdx, last_indices: firstIdx }));
          draw(new StaveTie({ last_note: nb, first_indices: lastIdx, last_indices: lastIdx }));
        }
      }
    }

    // Chord symbols above the top staff.
    if (withChords) {
      ctx.save();
      ctx.setFont('Arial', chordFont, 'bold');
      ctx.setFillStyle(ink);
      /** Where the last symbol ended, so that two close together do not print over each other. */
      let end = { system: -1, x: 0 };
      for (const mark of score.chords) {
        // Over the note that sounds with it, in either hand. Where neither has one just then, between the notes around it.
        let from: { at: number; x: number; si: number } | null = null;
        let to: { at: number; x: number } | null = null;
        for (const hand of score.hands) {
          for (const ev of byMeasure[hand][mark.measure]) {
            const note = eventNotes.get(ev);
            if (!note) continue;
            const x = note.getAbsoluteX();
            if (ev.start <= mark.start + 1e-6 && (!from || ev.start > from.at + 1e-6)) from = { at: ev.start, x, si: noteSystem.get(ev) ?? 0 };
            if (ev.start > mark.start + 1e-6 && (!to || ev.start < to.at - 1e-6)) to = { at: ev.start, x };
          }
        }
        if (!from) continue;
        let x = from.x;
        if (mark.start > from.at + 1e-6) {
          const close = to ?? { at: score.measureStarts[mark.measure] + score.measureLengths[mark.measure], x: measureEnds[mark.measure] - 10 };
          x += ((close.x - from.x) * (mark.start - from.at)) / Math.max(1e-6, close.at - from.at);
        }
        const text = mark.symbol.replace(/b/g, '♭').replace(/#/g, '♯');
        if (end.system === from.si && x < end.x + 6) x = end.x + 6;
        // At the top of the room kept for this line: above the finger numbers, however many are
        // stacked, and above the highest note. One height for every line, so they read as a row.
        ctx.fillText(text, x, systemBoxes.current[from.si].page + 20);
        end = { system: from.si, x: x + ctx.measureText(text).width };
      }
      ctx.restore();
    }

    // Remember where every note landed, for the cursor and for colouring.
    eventNotes.forEach((note, ev) => {
      if (ev.kind !== 'note' || !(note instanceof StaveNote)) return;
      const group = note.getSVGElement() ?? null;
      const x = note.getNoteHeadBeginX();
      const w = Math.max(8, note.getNoteHeadEndX() - x);
      const ys = note.getYs();
      const system = noteSystem.get(ev) ?? 0;
      ev.noteIds.forEach((id, idx) => {
        const head = (note.noteHeads[idx]?.getSVGElement() as SVGElement | undefined) ?? null;
        positions.current.set(id, { x, w, y: ys[idx] ?? ys[0], system, head, group });
      });
      if (group && focusHand && ev.hand !== focusHand) group.classList.add('mc-note-dim');
      else if (group && focusNotes && !ev.noteIds.every((id) => focusNotes.has(id))) {
        // Where only some notes of a chord are the learner's, the others fade by themselves and the stem stays.
        if (!ev.noteIds.some((id) => focusNotes.has(id))) group.classList.add('mc-note-dim');
        else ev.noteIds.forEach((id) => !focusNotes.has(id) && positions.current.get(id)?.head?.classList.add('mc-note-dim'));
      }
    });
    // Rests of the hand that is not being played fade too.
    const idle = (hand: Hand) => (focusHand ? hand !== focusHand : focusNotes ? !score.notes.some((n) => n.hand === hand && focusNotes.has(n.id)) : false);
    if (focusHand || focusNotes) {
      eventNotes.forEach((note, ev) => {
        if (ev.kind === 'rest' && idle(ev.hand)) note.getSVGElement()?.classList.add('mc-note-dim');
      });
    }

    const svg = host.querySelector('svg');
    if (svg) {
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', 'Sheet music');
    }
    void logicalW;
    const tall = plan.height * z;
    tallRef.current = tall;
    if (innerRef.current) {
      // A short score sits a little above the middle of the stand, not pressed against the top.
      innerRef.current.style.marginTop = `${Math.max(0, Math.round((size.h - tall) * 0.3))}px`;
      // The last page starts at the top of a line as every other does, with room under the end of the music. Without it the
      // page could not turn that far, and would cut the line before in half.
      const lastPage = plan.systems[plan.systems.length - 2];
      innerRef.current.style.paddingBottom = `${tall > size.h && lastPage ? Math.max(0, Math.ceil(lastPage.y * z - 4 + size.h - tall)) : 0}px`;
    }

    marks.current.forEach((state, id) => applyMark(id, state));
    if (drawn.current !== score) {
      drawn.current = score;
      rewind();
    }
    applyCursor(cursorStep.current, false);
    showMore();
    onHeight?.(Math.ceil(tall));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [score, size.w, size.h, showFingering, showNames, focusHand, focusNotes, zoom, maxZoom, minZoom, showMeasureNumbers, showTime, showChords, themeKey]);

  // The cursor follows a different step list when the active hands change.
  useEffect(() => {
    applyCursor(cursorStep.current, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSteps]);
  // The page makes way as the keys come up over it.
  useEffect(() => {
    if (covered > 0) applyCursor(cursorStep.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [covered]);

  return (
    <div ref={wrapRef} onScroll={showMore} className={`mc-score mc-scroll h-full w-full ${className ?? ''}`}>
      <div ref={innerRef} className="relative">
        <div ref={hostRef} />
        <div ref={cursorRef} className="mc-cursor" style={{ opacity: 0 }} />
      </div>
    </div>
  );
});

export default ScoreView;
