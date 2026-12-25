import { describe, expect, it } from 'vitest';
import { chordPitchClasses, easyShape, fingerCount, fullShape, hasShape, shapeFor } from '../music/chords';
import { changeRoom, parseChart, parseScore, type ScoreSource } from '../music/score';
import { changeSeconds, type HandLog } from '../learn/hands';
import { LAST_OF_COURSE, allLessons, allSongs, allStages, changeLoop, changeScore, chordsKnown, getLesson, getSong, lessonForChord, lessonOrder, lessonUnlocked, nextUp, plainStrum, resolveMusic, roads, setToHands, shelfOf, songBacking, songChords, songInfo, songScore, strumShown } from './catalog';
import { NOT_USED, PRINCIPLES, TIPS } from './method';
import type { Music, Step } from './types';

const order = lessonOrder();
const lessonIndex = (id: string) => order.indexOf(id);
/**
 * Has one lesson been done by the end of another? The course goes in order.
 * The roads after it can be taken in any order, so a lesson on one of them can
 * count on the course and on its own road, and on no other.
 */
const doneBy = (l: string, id: string) => lessonIndex(l) <= lessonIndex(id) && (getLesson(l).stage <= LAST_OF_COURSE || getLesson(l).stage === getLesson(id).stage);
/** Chords known once a lesson is done. */
const knownAfter = (id: string) => chordsKnown((l) => doneBy(l, id));

function chordsOfMusic(m: Music): string[] {
  const s = resolveMusic(m);
  const out = new Set<string>();
  for (const e of s.events) {
    if (e.kind === 'strum') out.add(e.chord);
    if (e.kind === 'note' && e.chord) out.add(e.chord);
  }
  return Array.from(out);
}

describe('the songbook', () => {
  it('parses every song, with sensible tempos and phrases', () => {
    for (const song of allSongs()) {
      const score = songScore(song.id);
      expect(score.measureCount, song.id).toBeGreaterThan(0);
      expect(song.tempo, song.id).toBeGreaterThanOrEqual(50);
      expect(song.tempo, song.id).toBeLessThanOrEqual(shelfOf(song) === 'course' ? 130 : 184);
      const info = songInfo(song.id);
      for (const [a, b] of info.sections) {
        expect(a, song.id).toBeGreaterThanOrEqual(0);
        expect(b, song.id).toBeLessThan(score.measureCount);
        expect(a <= b, song.id).toBe(true);
      }
      // Phrases cover the song once, in order.
      expect(info.sections[0][0]).toBe(0);
      expect(info.sections[info.sections.length - 1][1]).toBe(score.measureCount - 1);
      for (let i = 1; i < info.sections.length; i++) expect(info.sections[i][0]).toBe(info.sections[i - 1][1] + 1);
    }
  });

  it('holds only what it may: songs written for the course, and songs out of copyright everywhere, each with its proof', () => {
    for (const s of allSongs()) {
      // A song still in copyright is never part of the app, not even as chords. Nor is anything a learner added.
      expect(['original', 'public-domain'], `${s.id} rights`).toContain(s.rights);
      if (s.rights !== 'public-domain') continue;
      expect(s.source, `${s.id} needs a source`).toBeTruthy();
      const years = (s.source!.match(/\b1[5-9]\d\d\b/g) ?? []).map(Number);
      const traditional = /traditional/i.test(s.source!);
      // First printed in 1930 or earlier, which makes it free in the United States.
      expect(traditional || years.length > 0, `${s.id} source needs a year, or to be traditional`).toBe(true);
      for (const y of years) expect(y, `${s.id} printed ${y}`).toBeLessThanOrEqual(1930);
      // Every writer dead by 1955, which makes it free where the rule is seventy years after death.
      for (const w of s.writers ?? []) expect(w.died, `${s.id}: ${w.name} died ${w.died}`).toBeLessThanOrEqual(1955);
      // With no writer named and no claim to be traditional, it must be old enough that any writer is long gone.
      if (!s.writers && !traditional) expect(Math.max(...years), `${s.id} has no writers named`).toBeLessThanOrEqual(1885);
    }
  });

  it('has ids that are unique', () => {
    const ids = allSongs().map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('gives strummed songs a chart, and tunes a line', () => {
    for (const s of allSongs()) {
      if (s.kind === 'melody') expect(s.line, s.id).toBeTruthy();
      else expect(s.chart, s.id).toBeTruthy();
      if (s.kind === 'pick') expect(s.pick, s.id).toBeTruthy();
    }
  });

  it('keeps every melody of the course in the first position, with each finger on its own fret', () => {
    // Pieces on the other shelves may climb the neck, with the string written for each note that does.
    for (const s of allSongs().filter((x) => x.kind === 'melody' && shelfOf(x) === 'course' && x.stage <= LAST_OF_COURSE)) {
      for (const e of songScore(s.id).events) {
        if (e.kind !== 'note') continue;
        expect(e.place.fret, `${s.id} note ${e.midi}`).toBeLessThanOrEqual(4);
        if (e.finger !== undefined && e.place.fret > 0) expect(e.finger, `${s.id} note ${e.midi}`).toBe(e.place.fret);
        if (e.place.fret === 0) expect(e.finger ?? 0, `${s.id} open note ${e.midi}`).toBe(0);
      }
    }
  });

  it('says which finger to use wherever a road goes above the fourth fret', () => {
    for (const s of allSongs().filter((x) => x.kind === 'melody' && shelfOf(x) === 'course' && x.stage > LAST_OF_COURSE)) {
      for (const e of songScore(s.id).events) {
        if (e.kind !== 'note' || e.chord) continue;
        expect(e.place.fret, `${s.id} note ${e.midi}`).toBeLessThanOrEqual(9);
        if (e.place.fret > 4) expect(e.finger, `${s.id} note ${e.midi}`).toBeGreaterThan(0);
        if (e.place.fret === 0) expect(e.finger ?? 0, `${s.id} open note ${e.midi}`).toBe(0);
      }
    }
  });

  it('gives the band the right number of bars under a tune, and chords that fit it', () => {
    for (const s of allSongs().filter((x) => x.kind === 'melody' && x.backing)) {
      const line = songScore(s.id);
      const back = songBacking(s)!;
      const pickup = line.pickup > 0 ? 1 : 0;
      expect(back.measureCount, s.id).toBe(line.measureCount - pickup);
      const from = pickup ? line.measureStarts[1] : 0;
      const down = line.steps.filter((st) => st.notes.length > 0 && st.start >= from - 1e-6 && Math.abs(st.start - from - Math.round(st.start - from)) < 1e-6);
      const fits = down.filter((st) => {
        const c = back.chords.find((x) => st.start - from >= x.start - 1e-6 && st.start - from < x.start + x.beats - 1e-6);
        return c && st.notes.some((n) => chordPitchClasses(c.symbol).includes(n.midi % 12));
      });
      // A dance from another shelf may lean on the note beside the chord's, bar after bar.
      expect(fits.length / down.length, s.id).toBeGreaterThan(shelfOf(s) === 'course' ? 0.6 : 0.45);
    }
  });

  it('lines a demo melody up with the chart, bar for bar', () => {
    for (const s of allSongs().filter((x) => x.melody)) {
      const tune = parseScore({ line: s.melody, time: s.time, pickup: s.pickup });
      const chart = songScore(s.id);
      const bars = tune.measureCount - (s.pickup ? 1 : 0);
      expect(bars, s.id).toBe(chart.measureCount);
    }
  });

  it('has tunes that fit their chords: on the beat, the note is most often one of the chord', () => {
    for (const s of allSongs().filter((x) => x.melody)) {
      const tune = parseScore({ line: s.melody, time: s.time, pickup: s.pickup });
      const chart = songScore(s.id);
      const under = (beat: number) => chart.chords.find((c) => beat >= c.start - 1e-6 && beat < c.start + c.beats - 1e-6);
      const down = tune.steps.filter((st) => st.start >= tune.pickup - 1e-6 && Math.abs(st.start - tune.pickup - Math.round(st.start - tune.pickup)) < 1e-6);
      const fits = down.filter((st) => {
        const c = under(st.start - tune.pickup);
        return c && chordPitchClasses(c.symbol).includes(st.notes[0].midi % 12);
      });
      // Notes that pass between two of the chord's are the salt of a tune, so not all of them, but a wrong chart shows at once.
      expect(fits.length / down.length, s.id).toBeGreaterThan(0.6);
    }
  });

  it('has lyrics that agree with the chart, line by line', () => {
    for (const s of allSongs().filter((x) => x.lyrics)) {
      const bars = parseChart(s.chart!, s.time);
      const total = s.lyrics!.reduce((a, [n]) => a + n, 0);
      expect(total, `${s.id} lyric bars`).toBe(bars.length);
      let at = 0;
      for (const [n, text] of s.lyrics!) {
        const inChart: string[] = [];
        for (const bar of bars.slice(at, at + n)) for (const c of bar) if (inChart[inChart.length - 1] !== c.symbol) inChart.push(c.symbol);
        const marked = Array.from(text.matchAll(/\[([^\]]+)\]/g)).map((m) => m[1]);
        for (const c of marked) expect(hasShape(c), `${s.id}: ${c}`).toBe(true);
        // The marks are the chart's chords for these bars, perhaps without the one carried over from the line before.
        const tail = inChart.slice(inChart.length - marked.length);
        expect(marked, `${s.id}: "${text}"`).toEqual(tail);
        expect(inChart.length - marked.length, `${s.id}: "${text}"`).toBeLessThanOrEqual(1);
        at += n;
      }
    }
  });
});

describe('the course', () => {
  it('has unique lessons, each in a stage', () => {
    const ids = allLessons().map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(order).toHaveLength(ids.length);
    for (const st of allStages()) expect(st.lessons.length, `stage ${st.id}`).toBeGreaterThan(0);
  });

  it('brings each song in from one lesson of its own stage', () => {
    const seen = new Map<string, string>();
    for (const l of allLessons()) {
      for (const id of l.songs ?? []) {
        expect(seen.has(id), `${id} brought twice`).toBe(false);
        seen.set(id, l.id);
        expect(getSong(id).stage, id).toBe(l.stage);
      }
    }
    // The songs the course teaches with each come in with a lesson. The other shelves are open to choose from.
    for (const s of allSongs().filter((x) => shelfOf(x) === 'course')) expect(seen.has(s.id), `${s.id} is never brought in`).toBe(true);
  });

  it('gives every song off the course shelf what the songbook needs to show and play it', () => {
    for (const s of allSongs().filter((x) => shelfOf(x) !== 'course')) {
      expect(['jams', 'folk', 'styles', 'pieces'], `${s.id} shelf`).toContain(shelfOf(s));
      expect(s.level, `${s.id} level`).toBeGreaterThanOrEqual(1);
      expect(s.level, `${s.id} level`).toBeLessThanOrEqual(5);
      expect(s.about ?? s.note, `${s.id} needs a line about it`).toBeTruthy();
      // Every chord has a shape the app can draw.
      if (s.kind !== 'melody') for (const c of songChords(s.id)) expect(hasShape(c), `${s.id} uses ${c}`).toBe(true);
      // Named parts cover the song once, in order.
      if (s.parts) {
        const bars = songScore(s.id).measureCount;
        expect(s.parts[0].from, `${s.id} parts`).toBe(1);
        expect(s.parts[s.parts.length - 1].to, `${s.id} parts`).toBe(bars);
        for (let i = 1; i < s.parts.length; i++) expect(s.parts[i].from, `${s.id} part ${i}`).toBe(s.parts[i - 1].to + 1);
      }
      // A piece to play round and round is short, and starts well under its written speed.
      if (s.loop) {
        expect(songScore(s.id).measureCount, `${s.id} is a loop`).toBeLessThanOrEqual(16);
        expect(s.slow ?? s.tempo * 0.6, `${s.id} slow speed`).toBeLessThan(s.tempo);
      }
    }
  });

  it('never asks for a chord before it is taught', () => {
    for (const l of allLessons()) {
      const known = knownAfter(l.id);
      for (const id of l.songs ?? []) for (const c of songChords(id)) expect(known, `${l.id} brings ${id}, which needs ${c}`).toContain(c);
      for (const step of l.steps) {
        const need: string[] = [];
        if (step.kind === 'strings') need.push(step.chord);
        if (step.kind === 'changes') need.push(step.from, step.to);
        if (step.kind === 'play' || step.kind === 'band') need.push(...chordsOfMusic(step.music));
        for (const c of need) expect(known, `${l.id}, ${step.kind} step, needs ${c}`).toContain(c);
      }
    }
  });

  it('builds every piece of music a lesson plays', () => {
    for (const l of allLessons()) {
      for (const step of l.steps as Step[]) {
        if (step.kind === 'listen' || step.kind === 'play' || step.kind === 'band') expect(() => resolveMusic(step.music), `${l.id}`).not.toThrow();
        if (step.kind === 'quiz' && step.hear) expect(() => resolveMusic(step.hear!)).not.toThrow();
        if (step.kind === 'echo') for (const m of step.motifs) expect(() => parseScore({ line: m }), `${l.id}`).not.toThrow();
        if (step.kind === 'quiz') expect(step.answer).toBeLessThan(step.choices.length);
        if (step.kind === 'solo') {
          for (const c of step.round) expect(hasShape(c), `${l.id}, ${c}`).toBe(true);
          expect(step.bpm, l.id).toBeGreaterThanOrEqual(60);
        }
        if (step.kind === 'changes') expect(changeScore(step.from, step.to, step.times, 60, { variants: step.variants }).steps, l.id).toHaveLength(step.times + 1);
        if (step.kind === 'say' && step.figure?.kind === 'tab') expect(() => parseScore((step.figure as { music: ScoreSource }).music), `${l.id}, ${step.title}`).not.toThrow();
        // A shape asked for by name is one there is.
        const named: Array<[string, string]> = [];
        if (step.kind === 'strings' && step.variant) named.push([step.chord, step.variant]);
        if (step.kind === 'changes') named.push(...Object.entries(step.variants ?? {}));
        if (step.kind === 'play' && !('song' in step.music)) named.push(...Object.entries(step.music.variants ?? {}));
        if (step.kind === 'say' && step.figure?.kind === 'chord' && step.figure.variant) named.push([step.figure.chord, step.figure.variant]);
        if (step.kind === 'say' && step.figure?.kind === 'chords') named.push(...Object.entries(step.figure.variants ?? {}));
        for (const [chord, variant] of named) if (!['full', 'small', 'open'].includes(variant)) expect(shapeFor(chord, variant).variant, `${l.id}, ${chord} as ${variant}`).toBe(variant);
      }
    }
  });

  it('opens with a chord and a band, and has three chords and a whole song in the second lesson', () => {
    expect(order[0]).toBe('meet-guitar');
    expect(getLesson(order[0]).small).toEqual(['Em']);
    expect(getLesson(order[0]).steps.some((s) => s.kind === 'band')).toBe(true);
    expect(getLesson(order[1]).small).toEqual(['G', 'C']);
    // Each of them is one finger.
    for (const c of ['Em', 'G', 'C']) expect(fingerCount(easyShape(c)!), c).toBe(1);
  });

  it('brings a chord small only when a later lesson teaches the whole of it, and keeps the fingers of the small one in their places', () => {
    for (const l of allLessons()) {
      for (const c of l.small ?? []) {
        const whole = lessonForChord(c);
        expect(whole, `${c} is never taught whole`).not.toBeNull();
        expect(lessonIndex(whole!.id), c).toBeGreaterThan(lessonIndex(l.id));
        const small = easyShape(c)!;
        const full = fullShape(c);
        small.fingers.forEach((f, i) => {
          if (f) expect([full.fingers[i], full.frets[i]], `${c}, string ${6 - i}`).toEqual([f, small.frets[i]]);
        });
      }
    }
  });

  it('opens a shelf of songs with the four small chords', () => {
    const known = knownAfter('fourth-chord');
    const open = allSongs().filter((s) => s.kind === 'strum' && songChords(s.id).every((c) => known.includes(c)));
    expect(open.length).toBeGreaterThanOrEqual(15);
    expect(open.map((s) => s.id)).toContain('whiskey-in-the-jar');
    expect(open.map((s) => s.id)).toContain('auld-lang-syne');
  });

  it('plays with the band in every lesson that brings a strummed song', () => {
    for (const l of allLessons()) {
      const strummed = (l.songs ?? []).filter((id) => getSong(id).kind === 'strum');
      const band = l.steps.filter((s): s is Extract<Step, { kind: 'band' }> => s.kind === 'band');
      if (strummed.length > 0) expect(band.some((s) => strummed.includes(s.music.song)), `${l.id} brings ${strummed.join(' and ')}`).toBe(true);
      for (const s of band) {
        // The whole song, not a piece of it, and one that this lesson or an earlier one has brought.
        expect(s.music.from ?? s.music.to, `${l.id}, ${s.music.song}`).toBeUndefined();
        const from = allLessons().find((x) => x.songs?.includes(s.music.song));
        expect(from && doneBy(from.id, l.id), `${l.id} plays ${s.music.song}`).toBe(true);
        // The band has something to play under it.
        const song = getSong(s.music.song);
        expect(Boolean(song.chart ?? song.backing), `${l.id} plays ${s.music.song}`).toBe(true);
      }
    }
  });

  it('ends every road in music of the learner\'s own making', () => {
    expect(roads().map((r) => r.id)).toEqual([7, 8, 9, 10]);
    for (const road of roads()) {
      for (const id of road.lessons) {
        const kinds = getLesson(id).steps.map((s) => s.kind);
        expect(kinds.some((k) => k === 'band' || k === 'solo' || k === 'jam' || k === 'play'), id).toBe(true);
        // No lesson is a page after page of reading: something is played within three steps, and again within every three after it.
        let reading = 0;
        for (const k of kinds) {
          reading = k === 'say' || k === 'check' || k === 'quiz' ? reading + 1 : 0;
          expect(reading, id).toBeLessThanOrEqual(2);
        }
      }
    }
  });
});

describe('the four roads', () => {
  const core = allStages()
    .filter((s) => s.id <= LAST_OF_COURSE)
    .flatMap((s) => s.lessons);
  const last = core[core.length - 1];

  it('open together once the course is done, and not before', () => {
    const almost = new Set(core.slice(0, -1));
    for (const r of roads()) expect(lessonUnlocked(r.lessons[0], (id) => almost.has(id)), r.title).toBe(false);
    expect(lessonUnlocked(last, (id) => almost.has(id))).toBe(true);
    // A lesson taken before others were put in front of it stays open.
    expect(lessonUnlocked(last, (id) => id === last)).toBe(true);
    const all = new Set(core);
    for (const r of roads()) {
      expect(lessonUnlocked(r.lessons[0], (id) => all.has(id)), r.title).toBe(true);
      // And within a road, one lesson after another.
      expect(lessonUnlocked(r.lessons[1], (id) => all.has(id)), r.title).toBe(false);
    }
  });

  it('are taken one at a time: the plan stays on the one begun last', () => {
    const [records, solo, alone] = roads();
    const done = new Set(core);
    expect(nextUp((id) => id !== last && done.has(id))).toBe(last);
    // Nothing begun: the first of them.
    expect(nextUp((id) => done.has(id))).toBe(records.lessons[0]);
    done.add(solo.lessons[0]);
    const days: Record<string, string> = { [solo.lessons[0]]: '2026-12-01' };
    const touched = (id: string) => days[id] ?? '';
    expect(nextUp((id) => done.has(id), touched)).toBe(solo.lessons[1]);
    // Another begun after it is the one to go on with, even part way through its first lesson.
    days[alone.lessons[0]] = '2026-12-05';
    expect(nextUp((id) => done.has(id), touched)).toBe(alone.lessons[0]);
    // A road walked to its end leads back to the one left waiting, and then to the ones not begun.
    alone.lessons.forEach((id) => done.add(id));
    expect(nextUp((id) => done.has(id), touched)).toBe(solo.lessons[1]);
    solo.lessons.forEach((id) => done.add(id));
    expect(nextUp((id) => done.has(id), touched)).toBe(records.lessons[0]);
    roads().forEach((r) => r.lessons.forEach((id) => done.add(id)));
    expect(nextUp((id) => done.has(id), touched)).toBeNull();
  });
});

describe('music set to the hands that play it', () => {
  const slow: HandLog = {};
  const quick: HandLog = Object.fromEntries(['A|D', 'A|E7', 'A|E', 'D|E7', 'D|G', 'C|G', 'Am|E', 'Am|G', 'Am|C', 'C|D', 'D|Em', 'Em|G'].map((k) => [k, { s: 0.35, n: 50, on: '2026-12-01' }]));

  it('is as it was written for quick hands', () => {
    const set = setToHands({ song: 'skip-to-my-lou' }, 100, quick);
    expect(set).toMatchObject({ way: 'song', pct: 100 });
    expect(set.score.steps).toHaveLength(songScore('skip-to-my-lou').steps.length);
  });

  it('gives slow hands time in every lesson: slower first, and then fewer strums', () => {
    for (const l of allLessons()) {
      for (const step of l.steps as Step[]) {
        if (step.kind !== 'play' || (step.mode ?? 'tempo') !== 'tempo') continue;
        const pct = step.tempoPct ?? 100;
        const set = setToHands(step.music, pct, slow, step.way, step.keep);
        const at = `${l.id}, ${set.way} at ${set.pct}`;
        expect(set.pct, at).toBeLessThanOrEqual(pct);
        expect(set.pct, at).toBeGreaterThanOrEqual(Math.min(pct, 50));
        // A strum that is what the lesson is about is never thinned out.
        if (step.keep) expect(set.way, at).toBe(step.way ?? 'song');
        // Never more of the strum than the lesson asks for.
        if (step.way === 'bar') expect(set.way, at).toBe('bar');
        if (step.way === 'beat') expect(set.way, at).not.toBe('song');
        expect(set.score.measureCount, at).toBe(resolveMusic(step.music).measureCount);
        if (set.score.kind !== 'strum') continue;
        // Most of its changes can be made in the time there is, by hands that have never made them. Where they cannot, it is as gentle as it goes.
        const beat = 60 / ((set.score.tempo * set.pct) / 100);
        const rooms = changeRoom(set.score);
        const made = rooms.filter((c) => c.beats * beat >= changeSeconds(slow, c.from, c.to, c.held) * 0.94).length;
        if (rooms.length > 0 && set.way !== 'bar' && !step.keep) expect(made / rooms.length, at).toBeGreaterThanOrEqual(0.5);
        // Kept as it is, it still leaves the two beats before a change free.
        if (step.keep && rooms.length > 0) expect(Math.min(...rooms.map((c) => c.beats)), at).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('leaves a tune and a picked part as they are, and keeps its place in the song', () => {
    expect(setToHands({ song: 'aura-lee' }, 60, slow)).toMatchObject({ way: 'song', pct: 60 });
    const line = setToHands({ song: 'skip-to-my-lou', from: 3, to: 4 }, 80, slow);
    expect(line.score.measureCount).toBe(2);
    expect(line.score.measureOffset).toBe(2);
  });

  it('puts one change on its own as a loop of two bars, twice round', () => {
    const song = getSong('porch-swing');
    const loop = changeLoop('A', 'D', 'bar', song);
    expect(loop.steps.map((s) => s.strum?.chord)).toEqual(['A', 'D', 'A', 'D', 'A']);
    expect(changeLoop('A', 'D', 'beat', song).steps).toHaveLength(20);
    expect(changeLoop('A', 'D', 'song', song).tempo).toBe(song.tempo);
  });

  it('takes a change out of a song as it is played there, above its capo and with its shapes', () => {
    const own = { ...getSong('porch-swing'), rights: 'own' as const, capo: 3, variants: { D: 'high' } };
    const low = { ...own, capo: undefined };
    for (const make of [(s: typeof own | typeof low) => changeLoop('A', 'G', 'bar', s), (s: typeof own | typeof low) => changeScore('A', 'G', 4, 60, s)]) {
      expect(make(own).capo).toBe(3);
      expect(make(own).steps.map((s) => s.strum?.midis)).toEqual(make(low).steps.map((s) => s.strum?.midis.map((m) => m + 3)));
    }
    // A songbook song names a capo only as a way to the key of the record, and is played without one.
    expect(changeLoop('A', 'G', 'bar', { ...own, rights: 'original' }).capo).toBe(0);
    // And with no song behind it, as in the lessons, the usual shapes.
    expect(changeScore('A', 'G', 4).steps).toHaveLength(5);
    // Four strings of Bm in a song are four strings of Bm in its drill.
    const four = { id: 'one', rights: 'original' as const, variants: { Bm: 'small' } };
    const whole = { id: 'other', rights: 'original' as const, variants: { Bm: 'full' } };
    expect(changeScore('A', 'Bm', 2, 60, four).steps[1].strum?.midis).toHaveLength(4);
    expect(changeScore('A', 'Bm', 2, 60, whole).steps[1].strum?.midis.length).toBeGreaterThan(4);
  });

  it('shows one strum a bar as a strum and then room to move', () => {
    expect(strumShown(getSong('porch-swing'), 'bar')).toBe('D.......');
    expect(strumShown(getSong('amazing-grace'), 'bar')).toBe('D.....');
    expect(plainStrum(getSong('skip-to-my-lou'))).toBe(true);
    expect(plainStrum(getSong('porch-swing'))).toBe(false);
  });
});

describe('the words', () => {
  it('uses no long dashes anywhere a learner reads', () => {
    const texts: string[] = [];
    for (const l of allLessons()) {
      texts.push(l.title, l.summary);
      for (const s of l.steps) texts.push(JSON.stringify(s));
    }
    for (const s of allSongs()) texts.push(s.title, s.origin, s.note ?? '', ...(s.lyrics ?? []).map(([, t]) => t));
    for (const p of PRINCIPLES) texts.push(p.title, p.what, p.evidence);
    for (const n of NOT_USED) texts.push(n.title, n.why);
    texts.push(...TIPS);
    for (const t of texts) {
      expect(t.includes('—'), t.slice(0, 60)).toBe(false);
      expect(t.includes(' -- '), t.slice(0, 60)).toBe(false);
    }
  });
});
