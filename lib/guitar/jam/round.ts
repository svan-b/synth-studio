/**
 * From a few strums to a round of chords that a band can play.
 *
 * Somebody strums some chords, comes back to the first and goes round again.
 * Another player in the room would by then know the chords, how long each one
 * lasts and how fast it goes, and would come in at the top. This works out the
 * same three things.
 *
 * What makes it hard is the player. A beginner stops for a moment to find the
 * next chord, misses a strum, or touches the strings between two, so nothing
 * can be laid out on a fixed grid, as it can for a record. The order of the
 * chords does not care about any of that. So the order is found first: the
 * shortest row of chords that everything heard so far goes round in, with
 * every strum in the same place added together, so a chord misheard once is
 * put right by the next time through. Only then is the time measured, with
 * all the times each chord came round weighed together. People are late to a
 * chord and hardly ever early, and the count allows for that.
 */

/** Chords are counted as the ear counts them: majors from A, then minors from A. */
export const CHORDS = 24;

export interface Struck {
  /** Audio time in seconds. */
  time: number;
  /** For each chord, the log of its chance, averaged over the time this strum rang. */
  odds: ArrayLike<number>;
}

export interface HeardRound {
  /** The chord on each beat of one time round. */
  beats: number[];
  /** Beats to a bar. */
  per: 3 | 4;
  /** Beats a minute. */
  bpm: number;
  /** Audio time of the first beat of the bar being played when it was last heard, and that bar's place in the round. */
  bar: { time: number; place: number };
  /** Bars heard so far. */
  heard: number;
  /** It has gone round often enough to be sure of it. */
  sure: boolean;
}

/** A run of strums on one chord. */
export interface Span {
  chord: number;
  /** The strums it takes in, the last not included. */
  from: number;
  to: number;
}

// ------------------------------------------------------------- the order

/** The ear is a little surer than it says: measured on real guitars heard across a room. */
const HEAT = 0.7;
/** One strum misheard must not outweigh a whole round. */
const FLOOR = -6;
/** How long a strum has to ring to count in full, in seconds. Quick ones say less each, and there are more of them. */
const FULL = 0.9;
/** What it costs to say a chord was left out. */
const LEFT_OUT = 4;
/** About how long people stay on a chord, in seconds. */
const STAY = 2.6;

/** What each chord costs before a note is heard, as logs of chances. With nothing known they are all alike. */
export type Prior = ArrayLike<number>;
const EVEN: Prior = new Array<number>(CHORDS).fill(-Math.log(CHORDS));

/** Chords this player knows are likelier than the rest, but nothing is ruled out. */
export function priorFor(known: number[]): Prior {
  const own = new Set(known);
  return EVEN_ROW.map((c) => EVEN[c] - (own.size === 0 || own.has(c) ? 0 : NEW));
}
const NEW = 2.1;
const EVEN_ROW = Array.from({ length: CHORDS }, (_, c) => c);

function chances(odds: ArrayLike<number>, weight: number): Float64Array {
  const out = new Float64Array(CHORDS);
  let top = -Infinity;
  for (let c = 0; c < CHORDS; c++) top = Math.max(top, odds[c] / HEAT);
  let sum = 0;
  for (let c = 0; c < CHORDS; c++) sum += Math.exp(odds[c] / HEAT - top);
  const all = Math.log(sum);
  for (let c = 0; c < CHORDS; c++) out[c] = weight * Math.max(FLOOR, odds[c] / HEAT - top - all);
  return out;
}

/** The cost of a new chord on this strum, and of the same one going on. A long wait makes a change likelier. */
function turns(strums: Struck[]): { move: Float64Array; stay: Float64Array } {
  const move = new Float64Array(strums.length);
  const stay = new Float64Array(strums.length);
  for (let i = 1; i < strums.length; i++) {
    const p = Math.min(0.75, Math.max(0.05, (strums[i].time - strums[i - 1].time) / STAY));
    move[i] = -Math.log(p);
    stay[i] = -Math.log(1 - p);
  }
  return { move, stay };
}

interface Ear {
  n: number;
  odds: Float64Array[];
  move: Float64Array;
  stay: Float64Array;
  prior: Prior;
}

/** The likeliest chords when nothing is known of the round, and how likely that is. */
function freePath(ear: Ear): { path: number[]; score: number } {
  const { n, odds, move, stay, prior } = ear;
  let score = new Float64Array(CHORDS);
  const back: Int8Array[] = [];
  for (let c = 0; c < CHORDS; c++) score[c] = prior[c] + odds[0][c];
  for (let i = 1; i < n; i++) {
    let best = 0;
    for (let c = 1; c < CHORDS; c++) if (score[c] > score[best]) best = c;
    const next = new Float64Array(CHORDS);
    const from = new Int8Array(CHORDS);
    for (let c = 0; c < CHORDS; c++) {
      const same = score[c] - stay[i];
      const other = score[best] - move[i] + prior[c];
      from[c] = other > same && best !== c ? best : c;
      next[c] = Math.max(same, best !== c ? other : -Infinity) + odds[i][c];
    }
    back.push(from);
    score = next;
  }
  let at = 0;
  for (let c = 1; c < CHORDS; c++) if (score[c] > score[at]) at = c;
  const total = score[at];
  const path = new Array<number>(n);
  for (let i = n - 1; i >= 0; i--) {
    path[i] = at;
    if (i > 0) at = back[i - 1][at];
  }
  return { path, score: total };
}

function spansOf(path: number[]): Span[] {
  const spans: Span[] = [];
  path.forEach((chord, i) => {
    const last = spans[spans.length - 1];
    if (last && last.chord === chord) last.to = i + 1;
    else spans.push({ chord, from: i, to: i + 1 });
  });
  return spans;
}

function earOf(strums: Struck[], prior: Prior): Ear {
  const odds = strums.map((s, i) => chances(s.odds, Math.min(1, Math.max(0.35, ((strums[i + 1]?.time ?? Infinity) - s.time) / FULL))));
  return { n: strums.length, odds, ...turns(strums), prior };
}

/** The chord of each strum, for showing while they are played. */
export function chordSpans(strums: Struck[], prior: Prior = EVEN): Span[] {
  return strums.length === 0 ? [] : spansOf(freePath(earOf(strums, prior)).path);
}

/** One stay on a chord of the round. */
interface Stay {
  /** Which chord of the round, from 0. */
  at: number;
  /** The chord before it in the round was not played. */
  leapt: boolean;
  from: number;
  to: number;
}

interface Ring {
  chords: number[];
  stays: Stay[];
  /** How likely all that was heard is, if this is the round. */
  score: number;
}

/** Lay the strums along a round of these chords, and say how well they fit. */
function lay(ear: Ear, chords: number[]): Ring {
  const { n, odds, move, stay, prior } = ear;
  const m = chords.length;
  let score = new Float64Array(m).fill(-1e9);
  score[0] = odds[0][chords[0]];
  const back: Int8Array[] = [];
  for (let i = 1; i < n; i++) {
    const next = new Float64Array(m);
    const from = new Int8Array(m);
    for (let k = 0; k < m; k++) {
      let best = score[k] - stay[i];
      let step = 0;
      const one = score[(k - 1 + m) % m] - move[i];
      if (m > 1 && one > best) {
        best = one;
        step = 1;
      }
      const two = score[(k - 2 + m) % m] - move[i] - LEFT_OUT;
      if (m > 2 && two > best) {
        best = two;
        step = 2;
      }
      next[k] = best + odds[i][chords[k]];
      from[k] = step;
    }
    back.push(from);
    score = next;
  }
  let at = 0;
  for (let k = 1; k < m; k++) if (score[k] > score[at]) at = k;
  let total = score[at];
  for (const c of chords) total += prior[c];
  const stays: Stay[] = [{ at, leapt: false, from: 0, to: n }];
  for (let i = n - 1; i > 0; i--) {
    const step = back[i - 1][at];
    if (step === 0) continue;
    stays[0].from = i;
    stays[0].leapt = step > 1;
    at = (at - step + m) % m;
    stays.unshift({ at, leapt: false, from: 0, to: i });
  }
  return { chords, stays, score: total };
}

/** The best round of `m` chords, found by laying the strums along a first guess and asking each place again what was heard there. */
function ringOf(ear: Ear, spans: Span[], m: number): Ring | null {
  if (spans.length < m) return null;
  let found: Ring | null = null;
  const starts = [0];
  if (spans.length >= 2 * m) starts.push(m);
  for (const start of starts) {
    let chords = spans.slice(start, start + m).map((s) => s.chord);
    let best: Ring | null = null;
    for (let turn = 0; turn < 4; turn++) {
      // Two chords the same side by side are one chord, and a shorter round will say so.
      if (chords.some((c, k) => c === chords[(k + 1) % m])) break;
      const ring = lay(ear, chords);
      if (best && ring.score <= best.score + 1e-9) break;
      best = ring;
      const heard = chords.map((_, k) => {
        const sum = Float64Array.from(ear.prior);
        for (const s of ring.stays) if (s.at === k) for (let i = s.from; i < s.to; i++) for (let c = 0; c < CHORDS; c++) sum[c] += ear.odds[i][c];
        return sum;
      });
      chords = heard.map((sum) => {
        let top = 0;
        for (let c = 1; c < CHORDS; c++) if (sum[c] > sum[top]) top = c;
        return top;
      });
    }
    if (best && (!found || best.score > found.score)) found = best;
  }
  return found;
}

/** How many changes there must have been before a round of `m` is believed. The last chord of the second time round is soon enough to come in at the top. */
function enough(m: number): number {
  return m === 2 ? 5 : m <= 4 ? 2 * m - 1 : Math.ceil(1.5 * m);
}

/** How much likelier the round must be than no round at all, and than the next best round, in logs. */
const PROOF = 4;
const LEAD = 3;

/** A chord this far from the length it had before is a reason to listen for longer. */
const ODD = 1.9;
/** After this many times round there is no more to be learned by waiting. */
const PLENTY = 4.4;

/** The most chords in a round, counting a chord that lasts for several bars once. */
const MOST = 12;

// -------------------------------------------------------------- the time

/** The slowest and quickest beat looked for, in seconds. */
const SLOWEST = 1.3;
const QUICKEST = 0.38;
/** The commonest beat of somebody trying chords out, and how widely they differ. */
const USUAL = 0.68;
const SPREAD = 0.34;

const sq = (x: number) => x * x;

/** How a gap between two strums on one chord may sit against the beat, and what each way costs. */
const GAPS: Array<[number, number]> = [
  [1, 0],
  [0.5, 0.3],
  [2, 0.35],
  [1.5, 1.3],
  [4, 0.6],
  [3, 0.8],
  [8, 1.2],
  [0.25, 2.2],
];

/** How many beats a chord may last, and what each length costs before anything is measured. */
const LASTS: Record<3 | 4, Array<[number, number]>> = {
  4: [
    [4, 0],
    [8, 0.4],
    [2, 1.2],
    [16, 0.9],
    [12, 1.4],
    [24, 2],
    [6, 2.4],
  ],
  3: [
    [3, 0],
    [6, 0.4],
    [12, 0.9],
    [9, 1.8],
    [24, 2],
  ],
};

/** What it costs a round to be this many bars long. Nearly all of them are two, four, eight or twelve. */
function whole(bars: number): number {
  if (Math.abs(bars - Math.round(bars)) > 1e-6) return 5;
  if (bars === 4 || bars === 8 || bars === 2) return 0;
  if (bars === 12 || bars === 16 || bars === 1) return 0.4;
  if (bars === 3 || bars === 6) return 1.2;
  return bars % 2 === 0 ? 1.6 : 3;
}

function gapFit(gap: number, beat: number): { beats: number; cost: number } {
  let best = { beats: 1, cost: 3 };
  for (const [k, cost] of GAPS) {
    const c = sq(Math.log(gap / (k * beat)) / 0.09) / 2 + cost;
    if (c < best.cost) best = { beats: k, cost: c };
  }
  return best;
}

/**
 * What it costs to believe a chord that rang for `beats` was meant to last
 * `n`. Late costs little and early costs more, but no single time costs so
 * much that it could overrule the others: a strum misheard at a change moves
 * the change, and that says nothing about the bar.
 */
function lateCost(beats: number, n: number): number {
  const x = beats - n;
  const give = 0.12 + 0.035 * n;
  return Math.min(2.6, x < 0 ? sq(x / give) / 2 : Math.max(0, x - give) / 0.62);
}

interface Time {
  beat: number;
  per: 3 | 4;
  /** Beats each chord of the round lasts. */
  lasts: number[];
  /** Beats of the first chord that were played before the second one, which is less where the player began part way through it. */
  first: number;
  cost: number;
}

/** The beat, the bar, and how long each chord of the round was meant to last. */
function timeOf(strums: Struck[], stays: Stay[], m: number): Time | null {
  const inner: number[] = [];
  for (const s of stays) for (let i = s.from + 1; i < s.to; i++) inner.push(strums[i].time - strums[i - 1].time);
  const seen = stays.slice(0, -1).map((s, j) => ({ at: s.at, first: j === 0, seconds: strums[stays[j + 1].from].time - strums[s.from].time, strums: s.to - s.from }));
  const last = stays[stays.length - 1];
  const open = { at: last.at, seconds: strums[strums.length - 1].time - strums[last.from].time };
  if (inner.length + seen.length < 2) return null;
  const share = Math.min(0.5, 6 / Math.max(1, inner.length));
  // The hand plays about as many strums a second whatever the chord, which tells a late change from a longer chord.
  const rates = seen.map((s) => s.strums / s.seconds).sort((x, y) => x - y);
  const rate = seen.length >= 3 ? rates[Math.floor(rates.length / 2)] : 0;

  const solve = (beat: number, per: 3 | 4, most: number): Time | null => {
    const options = LASTS[per];
    const cost: number[][] = [];
    const began: number[][] = [];
    for (let k = 0; k < m; k++) {
      cost.push(options.map(([n, own]) => own + (open.at === k ? Math.min(3, Math.max(0, open.seconds / beat - n - 0.6)) : 0)));
      began.push(options.map(([n]) => n));
    }
    const count = (s: number, n: number) => (rate > 0 ? 0.5 * Math.min(2, sq((s - rate * n * beat) / Math.max(0.9, 0.3 * rate * n * beat)) / 2) : 0);
    for (const s of seen) {
      const beats = s.seconds / beat;
      options.forEach(([n], o) => {
        let c = lateCost(beats, n) + count(s.strums, n);
        if (s.first && m > 1) {
          // The player may have begun part way through a chord that is longer in the round, as when it ends on the chord it starts on.
          for (const [part] of options) {
            if (part >= n) continue;
            const less = lateCost(beats, part) + count(s.strums, part) + 1.1;
            if (less < c) {
              c = less;
              began[s.at][o] = part;
            }
          }
        }
        cost[s.at][o] += c;
      });
    }
    let gaps = 0;
    for (const g of inner) gaps += gapFit(g, beat).cost;
    const rest = gaps * share + sq(Math.log(beat / USUAL) / SPREAD) / 2 + (per === 3 ? 1 : 0);
    // Even with every chord free to last as it likes, this speed cannot be the best.
    if (rest + cost.reduce((a, c) => a + Math.min(...c), 0) >= most) return null;
    // Each chord takes the length that suits it, held to a round that comes out as a sensible number of bars.
    const size = 16 * per + 1;
    let best = new Float64Array(size).fill(Infinity);
    best[0] = 0;
    const taken: Int8Array[] = [];
    for (let k = 0; k < m; k++) {
      const next = new Float64Array(size).fill(Infinity);
      const from = new Int8Array(size).fill(-1);
      for (let b = 0; b < size; b++) {
        if (best[b] === Infinity) continue;
        options.forEach(([n], o) => {
          const to = b + n;
          if (to < size && best[b] + cost[k][o] < next[to]) {
            next[to] = best[b] + cost[k][o];
            from[to] = o;
          }
        });
      }
      taken.push(from);
      best = next;
    }
    let at = 0;
    let least = Infinity;
    for (let b = 1; b < size; b++) {
      const c = best[b] + whole(b / per);
      if (c < least) {
        least = c;
        at = b;
      }
    }
    const lasts = new Array<number>(m).fill(per);
    let first: number = per;
    if (least < Infinity) {
      for (let k = m - 1; k >= 0; k--) {
        const o = taken[k][at];
        lasts[k] = options[o][0];
        if (k === 0) first = began[0][o];
        at -= options[o][0];
      }
    }
    return { beat, per, lasts, first, cost: least + rest };
  };

  let best: Time | null = null;
  const look = (from: number, to: number, step: number) => {
    for (let beat = from; beat <= to; beat *= step) {
      for (const per of [4, 3] as Array<3 | 4>) {
        const t = solve(beat, per, best?.cost ?? Infinity);
        if (t && (!best || t.cost < best.cost)) best = t;
      }
    }
  };
  look(QUICKEST, SLOWEST, 1.035);
  const near = (best as Time | null)?.beat ?? USUAL;
  look(near * 0.97, near * 1.03, 1.01);
  const found = best as Time | null;
  if (!found) return null;
  // The gaps between strums on one chord say exactly how fast the hand was going. Without them, the chords that were least late do.
  const { beat } = found;
  const fine = inner
    .map((g) => ({ g, beats: gapFit(g, beat).beats }))
    .filter(({ g, beats }) => Math.abs(Math.log(g / (beats * beat))) < 0.16)
    .map(({ g, beats }) => g / beats)
    .sort((a, b) => a - b);
  if (fine.length >= 3) {
    const cut = Math.floor(fine.length / 4);
    const middle = fine.slice(cut, fine.length - cut);
    found.beat = middle.reduce((a, b) => a + b, 0) / middle.length;
  } else if (seen.length > 0) {
    const each = seen
      .map((s) => s.seconds / (s.first ? found.first : found.lasts[s.at]))
      .filter((x) => Math.abs(Math.log(x / beat)) < 0.3)
      .sort((a, b) => a - b);
    if (each.length > 0) found.beat = each[Math.floor((each.length - 1) * 0.35)];
  }
  return found;
}

// ------------------------------------------------------------- the round

/** What a twelve bar blues does, in steps above its key and the bars each chord lasts: the usual one, and the one that goes to the second chord early. */
const BLUES: Array<Array<[number, number]>> = [
  [[0, 4], [5, 2], [0, 2], [7, 1], [5, 1], [0, 2]],
  [[0, 1], [5, 1], [0, 2], [5, 2], [0, 2], [7, 1], [5, 1], [0, 2]],
];

/**
 * How badly each finished chord fits the length the round gives it. A strum
 * misheard at a change makes one chord longer and the next one shorter, so a
 * chord that comes out right together with a neighbour is right.
 */
function oddness(strums: Struck[], ring: Ring, time: Time): number[] {
  const done = ring.stays.slice(0, -1).map((s, j) => ({
    beats: (strums[ring.stays[j + 1].from].time - strums[s.from].time) / time.beat,
    lasts: j === 0 ? time.first : time.lasts[s.at],
  }));
  const pair = (j: number) => (j >= 0 && j + 1 < done.length ? lateCost(done[j].beats + done[j + 1].beats, done[j].lasts + done[j + 1].lasts) : Infinity);
  return done.map((d, j) => Math.min(lateCost(d.beats, d.lasts), pair(j - 1), pair(j)));
}

/**
 * Whether what was played went as the round says, with nothing left out and
 * every chord about as long as it should be. When something did not fit, it
 * takes two times round without a hitch to be believed. A song in two halves
 * that end differently goes wrong every second time, and so is not taken for
 * its first half.
 */
function agrees(ring: Ring, odd: number[]): boolean {
  const m = ring.chords.length;
  if (ring.stays.length > PLENTY * m) return true;
  let clean = 0;
  while (clean < odd.length && odd[odd.length - 1 - clean] <= ODD && !ring.stays[ring.stays.length - 1 - clean].leapt) clean++;
  return clean === odd.length || clean >= 2 * m - 1;
}

function built(strums: Struck[], ring: Ring, time: Time, now: number, sure: boolean): HeardRound {
  const { per, beat, lasts, first } = time;
  const total = lasts.reduce((a, b) => a + b, 0);
  const starts: number[] = [];
  lasts.reduce((a, b, k) => ((starts[k] = a), a + b), 0);
  // The round begins where the player began, which may be part way through a chord that also ends it.
  const offset = lasts[0] - first;
  const row = ring.chords.flatMap((c, k) => new Array<number>(lasts[k]).fill(c));
  const beats = row.slice(offset).concat(row.slice(0, offset));
  const last = ring.stays[ring.stays.length - 1];
  const begun = strums[last.from].time;
  const at = (starts[last.at] - (ring.stays.length === 1 ? 0 : offset) + total) % total;
  const into = at % per;
  const since = Math.max(0, Math.floor((now - begun + into * beat) / (beat * per)));
  let played = 0;
  ring.stays.forEach((s, j) => (played += j === 0 ? first : j < ring.stays.length - 1 ? lasts[s.at] : 0));
  return {
    beats,
    per,
    bpm: Math.round(60 / beat),
    bar: { time: begun - into * beat + since * per * beat, place: (Math.floor(at / per) + since) % (total / per) },
    heard: Math.floor(played / per) + since,
    sure,
  };
}

/**
 * The round in what has been strummed so far, or null while there is no
 * being sure of it. `call` is for when the player says to come in now: then
 * the best guess is given, and if it has not gone round yet, all of it is
 * the round.
 */
export function findRound(strums: Struck[], now: number, opts: { call?: boolean; prior?: Prior } = {}): HeardRound | null {
  if (strums.length < 2) return null;
  const ear = earOf(strums, opts.prior ?? EVEN);
  const free = freePath(ear);
  const spans = spansOf(free.path);

  if (spans.length === 1) {
    // One chord, and the band can play on one chord. It might yet change, so it takes a while to be believed.
    if (!opts.call && now - strums[0].time < 8) return null;
    const ring: Ring = { chords: [spans[0].chord], stays: [{ at: 0, leapt: false, from: 0, to: strums.length }], score: free.score };
    const time = timeOf(strums, ring.stays, 1);
    if (!time) return null;
    time.lasts = [time.per];
    time.first = time.per;
    const r = built(strums, ring, time, now, false);
    r.heard = Math.floor((now - strums[0].time) / (time.beat * time.per));
    r.bar = { time: strums[0].time + r.heard * time.per * time.beat, place: 0 };
    return r.heard >= 8 || opts.call ? { ...r, sure: r.heard >= 8 } : null;
  }

  const rings: Ring[] = [];
  for (let m = 2; m <= MOST && m <= spans.length; m++) {
    const ring = ringOf(ear, spans, m);
    if (ring) rings.push(ring);
  }
  rings.sort((a, b) => b.score - a.score);
  const ready = (r: Ring) => r.stays.length > (opts.call ? r.chords.length : enough(r.chords.length));
  const first = rings.find(ready);
  // How long the chords last can only count against a round, so one well behind on the chords alone is out of it.
  const weighed = (first ? rings.filter((r) => r === first || r.score > first.score - 9).slice(0, 5) : []).flatMap((ring) => {
    const time = timeOf(strums, ring.stays, ring.chords.length);
    if (!time) return [];
    const odd = oddness(strums, ring, time);
    return [{ ring, time, odd, score: ring.score - odd.reduce((a, b) => a + b, 0) }];
  });
  weighed.sort((a, b) => b.score - a.score);
  const best = weighed.find((w) => ready(w.ring));
  if (best && best.ring.score - free.score > (opts.call ? 0 : PROOF)) {
    // A longer round that fits nearly as well may yet turn out to be the one, when a chord comes round that is not the same as before.
    const rival = weighed.find((w) => w !== best);
    if (opts.call || ((!rival || best.score - rival.score > LEAD) && agrees(best.ring, best.odd))) return built(strums, best.ring, best.time, now, true);
  }

  // A twelve bar blues gives itself away before it has gone round, when it starts down from the third chord.
  const root = spans[0].chord;
  for (const shape of BLUES) {
    const turn = shape.length - 2;
    if (root >= 12 || spans.length < turn + 1 || spans.length > shape.length + 1) continue;
    if (!spans.slice(0, shape.length).every((s, k) => s.chord === (root + shape[k][0]) % 12)) continue;
    const seen = spans.slice(0, turn).map((s, k) => (strums[spans[k + 1].from].time - strums[s.from].time) / shape[k][1]);
    const bar = seen.slice().sort((a, b) => a - b)[Math.floor(seen.length / 2)];
    if (seen.some((x) => Math.abs(Math.log(x / bar)) > 0.45)) continue;
    const stays = spans.map((s, k) => ({ at: k % shape.length, leapt: false, from: s.from, to: s.to }));
    const time = timeOf(strums, stays, shape.length);
    if (!time || time.per !== 4) continue;
    time.beat = Math.abs(Math.log((time.beat * 4) / bar)) < 0.2 ? time.beat : bar / 4;
    time.lasts = shape.map(([, bars]) => bars * 4);
    time.first = time.lasts[0];
    return built(strums, { chords: shape.map(([step]) => (root + step) % 12), stays, score: 0 }, time, now, true);
  }

  if (!opts.call) return null;

  // It has not gone round yet. What was played is the round, without the last chord if that was the first one coming back.
  const back = spans.length >= 3 && spans[spans.length - 1].chord === spans[0].chord;
  const m = back ? spans.length - 1 : spans.length;
  if (m > MOST) return null;
  const stays = spans.map((s, k) => ({ at: k % m, leapt: false, from: s.from, to: s.to }));
  const time = timeOf(strums, stays, m);
  if (!time) return null;
  if (stays[0].at === 0) time.first = time.lasts[0];
  return built(strums, { chords: spans.slice(0, m).map((s) => s.chord), stays, score: 0 }, time, now, false);
}
