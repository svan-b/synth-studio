/**
 * Four weeks with the app, for three pairs of hands.
 *
 * Every part of the course can do just what it says and the whole still be
 * wrong for a beginner: too quick on the fourth day, the same song for a
 * fortnight, nothing new until something is perfect. So this plays it
 * through. The app's own planner, coach, lessons and follower run day after
 * day in pretend time, with pretend hands doing the playing (see
 * beginner.ts), and what comes out is what a learner would have lived
 * through.
 *
 * Two shorter checks follow it: the same through a Bluetooth speaker, whose
 * sound comes late, and a long sitting with one song for hands that do not
 * get any quicker, which must come to an end all the same.
 *
 * To read every day of it:
 *
 *   REPORT=1 npx vitest run lib/guitar/dev/beginner.test.ts
 *
 * HANDS (slow, usual or quick, or several with commas), DAYS, SEED and
 * MINUTES change who is playing and for how long. BEHIND is how many
 * milliseconds late the click reaches them. EVERY=1 sits down with every
 * strummed song, not only a few of them.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { guitar } from '../audio/engine';
import { VOICE } from '../audio/voice-list';
import { piecesFor } from '../audio/words';
import { allSongs, changeLoop, changeScore, chordsKnown, getLesson, getSong, plainStrum, resolveMusic, setToHands, songChords, songFit, songInfo, songInfoFor, songScore } from '../content/catalog';
import { Follower, notAttempted, type FollowResult } from '../engine/follow';
import { emitNote, emitStrike, recentNotes, recentStrikes } from '../input/bus';
import { applyResult, fitState, newSongState, nextTask, songProgress } from '../learn/coach';
import { weighDelay } from '../learn/delay';
import { pairKey, roomFor } from '../learn/hands';
import { planDay, type Block, type PlanInput } from '../learn/planner';
import { bandPlace, bandStart, inSet } from '../learn/songbook';
import { outcomeFromAccuracy } from '../learn/srs';
import { setTeaching, useGuitar } from '../learn/store';
import { chordPitchClasses } from '../music/chords';
import { changesIn, chordsUsed, sliceScore, type Score } from '../music/score';
import { dayKey, mulberry32 } from '../util/emitter';
import { HANDS, Hands } from './beginner';

const pass = (seconds: number) => vi.advanceTimersByTime(seconds * 1000);
const at = (seconds: number, fn: () => void) => setTimeout(fn, Math.max(0, (seconds - guitar.now()) * 1000));

function chroma(pcs: number[], spill: number): number[] {
  const out = new Array(12).fill(spill / 12);
  for (const pc of pcs) out[pc] += (1 - spill) / pcs.length;
  return out;
}

/** A strum of a chord as the microphone hears it. With `muted`, most of its strings did not ring. */
function strum(chord: string, muted: boolean) {
  const pcs = chordPitchClasses(chord);
  emitStrike({ time: guitar.now(), strength: 0.7, novelty: 0.5, chroma: muted ? chroma(pcs.slice(0, 1), 0.7) : chroma(pcs, 0.06), source: 'mic' });
}

/** One run through the app's own follower, played as these hands would play it. */
function perform(score: Score, hands: Hands, opts: ConstructorParameters<typeof Follower>[1]): FollowResult | null {
  const f = new Follower(score, { ...opts, inputDelay: state().settings.latencyMs / 1000 });
  let result: FollowResult | null = null;
  f.events.subscribe((e) => {
    if (e.type === 'done') result = e.result;
  });
  let held: string | null = null;
  if (opts.mode === 'wait') {
    f.events.subscribe((e) => {
      if (e.type !== 'step') return;
      const st = f.steps[e.index];
      if (!st) return;
      const chord = st.strum?.chord;
      if (!chord) {
        at(guitar.now() + 1.2, () => st.notes.forEach((n) => emitNote({ midi: n.midi, velocity: 0.7, time: guitar.now(), source: 'mic', assisted: true })));
        return;
      }
      const takes = held === null ? 2.5 : held === chord ? 0.8 : hands.change(held, chord);
      held = chord;
      const go = () => {
        if (f.phase !== 'playing') return;
        const rang = hands.rings();
        strum(chord, !rang);
        // It did not ring, so they set the fingers again and have another go.
        if (!rang) at(guitar.now() + 1.8, go);
      };
      at(guitar.now() + takes + 0.3, go);
    });
    f.start();
  } else {
    f.start();
    const beat = 60 / (opts.bpm ?? 60);
    let ready = 0;
    let last = -9;
    f.steps.forEach((st, i) => {
      const due = f.timeOfStep(i) + hands.behind;
      const chord = st.strum?.chord;
      if (!chord) {
        at(due, () => st.notes.forEach((n) => emitNote({ midi: n.midi, velocity: 0.7, time: guitar.now(), source: 'mic', assisted: true })));
        return;
      }
      // The fingers leave a chord right after its last strum.
      if (held !== null && held !== chord) ready = last + hands.change(held, chord);
      held = chord;
      // Not there yet by a little, the strum comes late. By more, it is left out, and they come in on the next one.
      if (ready - due > 0.4 * beat) return;
      last = Math.max(due, ready);
      const rang = hands.rings();
      at(last + hands.wobble(), () => strum(chord, !rang));
    });
  }
  for (let i = 0; i < 4000 && result === null && f.phase !== 'stopped'; i++) pass(0.25);
  return result;
}

/** Along with the band, where nobody listens. Returns the share of the strums that did not come. */
function playAlong(score: Score, hands: Hands, bpm: number): number {
  const beat = 60 / bpm;
  let held: string | null = null;
  let ready = 0;
  let last = -9;
  let missed = 0;
  let asked = 0;
  for (const st of score.steps) {
    const chord = st.strum?.chord;
    if (!chord) continue;
    const due = st.start * beat;
    if (held !== null && held !== chord) ready = last + hands.change(held, chord);
    held = chord;
    asked++;
    if (ready - due > 0.4 * beat) missed++;
    else last = Math.max(due, ready);
  }
  pass(score.totalBeats * beat + 4);
  return missed / Math.max(1, asked);
}

let before: number | null = null;

/** A finished run, weighed for a delay in the sound as the screens do it. See `weighRun`. */
function weigh(r: FollowResult, d: Diary) {
  const s = state();
  const heard = weighDelay(r, before, s.settings.latencyMs);
  before = heard.before;
  if (heard.lag !== null) d.off++;
  if (heard.found) {
    s.setSettings({ latencyMs: heard.found.latencyMs });
    d.lines.push(`    the app allows for a delay of ${heard.found.latencyMs} milliseconds from here on`);
  }
  return heard;
}

interface Diary {
  /** Runs with the beat, and those that were good enough. */
  timed: number;
  held: number;
  /** Runs that came late, or early, all by the same amount. */
  off: number;
  /** Times through a song with the band, each with the share of the strums that did not come. */
  band: number[];
  songs: string[];
  lessons: string[];
  lines: string[];
}

const state = () => useGuitar.getState();

const RECORDED = new Set(VOICE.match(/.{8}/g));
/** What the coach said that there is no recording of. The voice of the device would have to step in there, in the middle of a lesson. */
const unsaid = new Set<string>();
const hear = (...parts: Array<string | null | undefined>) => {
  for (const line of parts) if (line && !piecesFor(line, (name) => RECORDED.has(name))) unsaid.add(line);
};

function takeLesson(id: string, hands: Hands, d: Diary): void {
  const lesson = getLesson(id);
  d.lessons.push(id);
  // The lesson shows each chord the way it teaches it.
  setTeaching(id);
  for (const step of lesson.steps) {
    if (step.kind === 'changes') {
      const r = perform(changeScore(step.from, step.to, step.times), hands, { mode: 'wait', hintDelayMs: Infinity, giveAfter: 3 });
      if (r) state().noteHands(r.changes);
    } else if (step.kind === 'band') {
      const song = getSong(step.music.song);
      const place = { ...bandStart({ plain: plainStrum(song), fit: songFit(song.id, state().hands), way: step.way }), ...(step.tempoPct && { pct: step.tempoPct }) };
      const bpm = (song.tempo * place.pct) / 100;
      const share = playAlong(roomFor(songScore(song.id, place.way), state().hands, bpm), hands, bpm);
      d.band.push(share);
      d.songs.push(song.id);
      d.lines.push(`lesson ${id}, ${song.id} with the band, ${place.way} at ${place.pct}: ${Math.round(share * 100)} percent left out`);
    } else if (step.kind === 'play') {
      const mode = step.mode ?? 'wait';
      for (let tries = 0; tries < 3; tries++) {
        const way = step.way ?? 'song';
        const set = mode === 'tempo' && !step.anyStrike ? setToHands(step.music, step.tempoPct ?? 100, state().hands, way) : { score: resolveMusic(step.music), way, pct: step.tempoPct ?? 100 };
        const bpm = Math.max(30, Math.round((set.score.tempo * (mode === 'tempo' ? set.pct : 100)) / 100));
        const played = perform(set.score, hands, { mode, bpm, hintDelayMs: 4500, confusers: chordsUsed(set.score), anyStrike: step.anyStrike, giveAfter: mode === 'wait' ? 3 : 0, spare: set.way === 'bar' });
        if (!played) continue;
        const { result: r, lag } = weigh(played, d);
        if (r.kind === 'strum' && lag === null) state().noteHands(r.changes);
        const ok = mode === 'wait' ? r.accuracy >= (r.kind === 'strum' ? 0.5 : 0.6) : r.accuracy >= 0.7 && (r.chordsRight === null || r.chordsRight >= 0.5);
        if (mode === 'tempo') {
          d.timed++;
          if (ok) d.held++;
          else d.lines.push(`lesson ${id}, ${set.way} at ${set.pct}: fell short, ${Math.round(r.accuracy * 100)} percent`);
        }
        pass(5);
        if (ok) break;
      }
    } else pass(25);
  }
  state().completeLesson(id, true);
  setTeaching(null);
  state().addCards([...(lesson.small ?? []), ...(lesson.chords ?? [])].map((c) => `chord:${c}`));
}

function workOnSong(id: string, minutes: number, hands: Hands, d: Diary): void {
  const began = guitar.now();
  sitting(id, hands, d, () => guitar.now() - began >= minutes * 60);
}

/** The coach with one song until the coach ends it, or until it is `enough`. Says whether it was the coach. */
function sitting(id: string, hands: Hands, d: Diary, enough: () => boolean): boolean {
  const song = getSong(id);
  let own = state().songs[id] ? fitState(songInfo(id), state().songs[id]) : newSongState(songInfo(id));
  d.songs.push(id);
  while (!enough()) {
    const info = songInfoFor(id, state().hands);
    const task = nextTask(info, own, dayKey());
    if (!task) return true;
    hear(task.title, task.prompt);
    pass(4);
    const whole = task.change ? (task.mode === 'tempo' ? changeLoop(task.change.from, task.change.to, task.way, song) : changeScore(task.change.from, task.change.to, 4, 60, song)) : sliceScore(songScore(id, task.way), task.from, task.to);
    const timed = task.mode === 'tempo' || task.mode === 'band';
    const bpm = Math.max(30, Math.round((whole.tempo * (timed ? task.tempoPct : 100)) / 100));
    const score = timed ? roomFor(whole, state().hands, bpm) : whole;
    if (task.mode === 'listen' || task.mode === 'band') {
      if (task.mode === 'band') {
        const share = playAlong(score, hands, bpm);
        d.band.push(share);
        d.lines.push(`${id} with the band, ${task.way} at ${task.tempoPct}: ${Math.round(share * 100)} percent left out`);
      } else pass((score.totalBeats * 60) / bpm);
      const out = applyResult(info, own, task, null, dayKey());
      hear(out.verdict.message, out.verdict.aside);
      own = out.state;
      state().setSong(id, own);
      if (out.verdict.over) return true;
      continue;
    }
    const played = perform(score, hands, { mode: task.mode, bpm, hintDelayMs: 6500, confusers: songChords(id), stopAfter: task.stopAfter ?? null, giveAfter: 3, spare: task.way === 'bar' });
    if (!played || notAttempted(played)) continue;
    const { result: r, lag } = weigh(played, d);
    if (lag === null) state().noteHands(r.changes);
    const out = applyResult(songInfoFor(id, state().hands), own, task, r, dayKey());
    hear(out.verdict.message, out.verdict.aside);
    if (task.mode === 'tempo') {
      d.timed++;
      if (out.verdict.passed) d.held++;
      d.lines.push(`${id}, ${task.title}, ${task.way} at ${task.tempoPct}: ${Math.round(r.accuracy * 100)} percent, ${out.verdict.passed ? 'held' : 'fell short'}. ${out.verdict.message}`);
    }
    if (own.learned && task.scope.type === 'kept') state().reviewCard(`song:${id}`, out.verdict.passed ? outcomeFromAccuracy(r.accuracy, r.clean) : 'again');
    own = out.state;
    state().setSong(id, own);
    pass(6);
    if (out.verdict.learned) {
      state().addCards([`song:${id}`]);
      state().reviewCard(`song:${id}`, 'good');
      return true;
    }
    if (out.verdict.over) return true;
  }
  return false;
}

/** One song with the band until its time is up, or a set of them, each played once. */
function withTheBand(block: Extract<Block, { kind: 'band' }>, hands: Hands, d: Diary): void {
  const began = guitar.now();
  const set = block.set?.slice() ?? null;
  let id = block.id;
  do {
    id = set?.shift() ?? id;
    const song = getSong(id);
    const s = state();
    const { way, pct } = bandPlace(song, { play: s.plays[id], state: s.songs[id], mine: inSet(id, s.songs, s.plays), pattern: s.lessons['the-pattern']?.done === true }, songFit(id, s.hands));
    const bpm = (song.tempo * pct) / 100;
    const score = songScore(id, way);
    const share = playAlong(song.kind === 'strum' ? roomFor(score, s.hands, bpm) : score, hands, bpm);
    d.songs.push(id);
    d.band.push(share);
    d.lines.push(`${id} with the band, ${way} at ${pct}: ${Math.round(share * 100)} percent left out`);
    s.recordPlay(id, pct, share < 0.08 ? 'good' : share < 0.25 ? 'nearly' : 'rough', true, way);
    pass(15);
  } while (set ? set.length > 0 : guitar.now() - began < block.minutes * 60);
}

function drill(kind: string, hands: Hands): void {
  const s = state();
  if (kind === 'changes') {
    // As the screen does it: the change in their songs with the fewest so far.
    const known = chordsKnown((id) => s.lessons[id]?.done === true);
    const pairs = Object.keys(s.songs)
      .flatMap((id) => changesIn(songScore(id)))
      .filter((c) => known.includes(c.from) && known.includes(c.to))
      .sort((a, b) => (s.changes[pairKey(a.from, a.to)]?.best ?? -1) - (s.changes[pairKey(b.from, b.to)]?.best ?? -1));
    if (pairs.length > 0) {
      const { from, to } = pairs[0];
      let count = 0;
      let now = from;
      for (let left = 60; left > 0; ) {
        const next = now === from ? to : from;
        left -= hands.change(now, next) + 0.3;
        if (left > 0 && hands.rings()) count++;
        now = next;
      }
      s.recordChanges(from, to, count);
    }
    pass(80);
  } else pass(170);
  s.recordDrill(kind, true);
}

/** Day after day of the app's own sessions. Returns what each day was. */
function practise(hands: Hands, days: number, minutes: number): Diary[] {
  const from = new Date('2026-11-02T10:00:00');
  recentNotes.length = 0;
  recentStrikes.length = 0;
  before = null;
  vi.setSystemTime(from);
  state().resetAll();
  state().setProfile({ minutes, onboarded: true });
  state().setSettings({ latencyMs: 0 });
  const out: Diary[] = [];
  for (let n = 0; n < days; n++) {
    const now = new Date(from.getTime() + n * 86400000);
    vi.setSystemTime(now);
    const s = state();
    const input: PlanInput = { minutes, lessons: s.lessons, songs: s.songs, cards: s.cards, days: s.days, drills: s.drills, picked: s.picked, plays: s.plays, speeds: s.speeds, now };
    const d: Diary = { timed: 0, held: 0, off: 0, band: [], songs: [], lessons: [], lines: [] };
    const blocks: Block[] = planDay(input).blocks;
    d.lines.push(blocks.map((b) => (b.kind === 'tune' ? 'tune up' : b.kind === 'band' && b.set ? `set ${b.set.join(' and ')}` : `${b.kind} ${b.id}`)).join(', '));
    for (const b of blocks) {
      if (b.kind === 'tune') pass(60);
      else if (b.kind === 'lesson') takeLesson(b.id, hands, d);
      else if (b.kind === 'song') workOnSong(b.id, b.minutes, hands, d);
      else if (b.kind === 'band') withTheBand(b, hands, d);
      else drill(b.id, hands);
    }
    state().logPractice(blocks.reduce((a, b) => a + b.minutes, 0) * 60, 1, 1);
    state().finishSession();
    out.push(d);
  }
  return out;
}

const sum = (xs: number[]) => xs.reduce((a, x) => a + x, 0);

/** The longest run of days for which something was so. */
function longest(days: Diary[], so: (d: Diary) => boolean): number {
  let best = 0;
  let now = 0;
  for (const d of days) best = Math.max(best, (now = so(d) ? now + 1 : 0));
  return best;
}

/** What it was like: the few numbers that say whether this was a good month. */
function lived(days: Diary[]) {
  const s = state();
  const band = days.flatMap((d) => d.band);
  const met = Array.from(new Set(days.flatMap((d) => d.songs)));
  const theirs = met.filter((id) => inSet(id, s.songs, s.plays, s.speeds));
  return {
    /** Share of the runs with a beat that came off. */
    cameOff: sum(days.map((d) => d.held)) / Math.max(1, sum(days.map((d) => d.timed))),
    /** Runs taken to be off by the same amount from end to end, and the delay the app allows for at the end of it. */
    off: sum(days.map((d) => d.off)),
    delay: s.settings.latencyMs,
    /** Share of the times with the band when they stayed with it nearly all the way. */
    keptUp: band.filter((x) => x < 0.25).length / Math.max(1, band.length),
    /** Songs that are theirs. */
    theirs: theirs.length,
    /** Of those, the ones played in the last ten days: learned, and not left to fade. */
    fresh: theirs.filter((id) => days.slice(-10).some((d) => d.songs.includes(id))).length,
    met: met.length,
    lessons: days.flatMap((d) => d.lessons).length,
    /** The most days in a row with no new lesson. */
    noLesson: longest(days, (d) => d.lessons.length === 0),
    /** The most days in a row that one song was on the plan. */
    sameSong: Math.max(0, ...met.map((id) => longest(days, (d) => d.songs.includes(id)))),
    /** Days with music along with the band. */
    bandDays: days.filter((d) => d.band.length > 0).length,
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

const DAYS = Number(process.env.DAYS ?? 28);
const MINUTES = Number(process.env.MINUTES ?? 15);
const SEED = Number(process.env.SEED ?? 7);
const BEHIND = Number(process.env.BEHIND ?? 0);
const WHO = (process.env.HANDS ?? 'slow,usual,quick').split(',') as Array<keyof typeof HANDS>;
/** Looked at by hand, with other settings, a month is only described. The numbers below are for the settings as they stand. */
const ASKED = !process.env.DAYS && !process.env.MINUTES;

/** The least a month may be, for each pair of hands. */
const LEAST = {
  slow: { cameOff: 0.8, keptUp: 0.85, theirs: 4, met: 9, lessons: 12 },
  usual: { cameOff: 0.9, keptUp: 0.9, theirs: 7, met: 11, lessons: 13 },
  quick: { cameOff: 0.95, keptUp: 0.95, theirs: 11, met: 13, lessons: 15 },
};

describe('four weeks with the app', () => {
  it.each(WHO)('go well with %s hands', (who) => {
    const hands = new Hands(HANDS[who], mulberry32(SEED), BEHIND / 1000);
    const days = practise(hands, DAYS, MINUTES);
    const got = lived(days);
    if (process.env.REPORT) {
      const s = state();
      const songs = Object.keys(s.songs).map((id) => `${id} ${s.songs[id].learned ? 'learned' : `${Math.round(songProgress(songInfo(id), s.songs[id]) * 100)} percent`}`);
      console.log([`${who} hands, ${DAYS} days, seed ${SEED}`, ...days.flatMap((d, i) => [`day ${i + 1}: ${d.lines[0]}`, ...d.lines.slice(1).map((x) => `    ${x}`)]), songs.join(', '), JSON.stringify(got)].join('\n'));
    }
    if (!ASKED) return;
    const least = LEAST[who];
    expect(got.cameOff, 'runs with a beat that came off').toBeGreaterThanOrEqual(least.cameOff);
    expect(got.keptUp, 'times they kept up with the band').toBeGreaterThanOrEqual(least.keptUp);
    expect(got.theirs, 'songs that are theirs').toBeGreaterThanOrEqual(least.theirs);
    expect(got.fresh, 'songs that are theirs and have not been left').toBeGreaterThanOrEqual(got.theirs - 2);
    expect(got.met, 'different songs played').toBeGreaterThanOrEqual(least.met);
    expect(got.lessons, 'lessons taken').toBeGreaterThanOrEqual(least.lessons);
    expect(got.noLesson, 'days in a row with no new lesson').toBeLessThanOrEqual(4);
    expect(got.sameSong, 'days in a row with one song').toBeLessThanOrEqual(6);
    expect(got.bandDays, 'days with the band').toBeGreaterThanOrEqual(DAYS * 0.6);
  });
});

describe('two weeks through Bluetooth', () => {
  it('go as well as any others, since the app finds the delay by itself', () => {
    const got = lived(practise(new Hands(HANDS.usual, mulberry32(SEED), 0.18), 14, 15));
    expect(Math.abs(got.delay - 180)).toBeLessThan(40);
    expect(got.off).toBeLessThanOrEqual(2);
    expect(got.cameOff).toBeGreaterThanOrEqual(LEAST.usual.cameOff);
    expect(got.keptUp).toBeGreaterThanOrEqual(LEAST.usual.keptUp);
  });
});

/** Hands that change chord at one speed, and get no quicker however long they practise. */
class OneSpeed extends Hands {
  constructor(
    readonly each: number,
    rnd: () => number,
  ) {
    super({ ...HANDS.usual, clean: 1 }, rnd);
  }
  change(): number {
    return this.each * (0.92 + 0.16 * this.rnd());
  }
  rings(): boolean {
    return true;
  }
}

describe('a long sitting with one song', () => {
  const songs = allSongs().filter((s) => s.kind === 'strum' && songChords(s.id).length > 1);
  const some = process.env.EVERY ? songs : songs.filter((_, i) => i % 6 === 0);

  it.each([1.2, 2.5, 3, 3.5, 4, 5])('comes to an end for hands that take %s seconds to change', (seconds) => {
    const open: string[] = [];
    let most = 0;
    for (const song of some) {
      vi.setSystemTime(new Date('2026-11-02T10:00:00'));
      recentNotes.length = 0;
      recentStrikes.length = 0;
      before = null;
      state().resetAll();
      const d: Diary = { timed: 0, held: 0, off: 0, band: [], songs: [], lessons: [], lines: [] };
      const hands = new OneSpeed(seconds, mulberry32(11));
      let runs = 0;
      const ended = sitting(song.id, hands, d, () => ++runs > 24);
      most = Math.max(most, runs);
      if (!ended) open.push(`${song.id}: ${d.lines.slice(-6).join(' / ')}`);
    }
    if (process.env.REPORT) console.log(`${seconds} seconds, ${some.length} songs, the longest in ${most} runs`);
    expect(open).toEqual([]);
  });
});

describe('the coach', () => {
  // Last of all, so that everything said in the weeks and the sittings above has been heard.
  it('said nothing that the voice has no recording of', () => {
    expect(Array.from(unsaid)).toEqual([]);
  });
});
