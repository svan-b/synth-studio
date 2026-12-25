/** The coach: what is asked for next, and what is made of each run. */

import { describe, expect, it } from 'vitest';
import { allSongs, songInfo, songInfoFor } from '../content/catalog';
import { result } from '../dev/runs';
import type { ChangeStat, FollowResult } from '../engine/follow';
import { mulberry32 } from '../util/emitter';
import { applyResult, changesMade, fitState, jumpTo, levelPct, newSongState, nextTask, passes, planOutline, skipTask, slowest, songProgress, type SongInfo, type SongState, type Task } from './coach';

const DAY = '2026-12-01';
const NEXT = '2026-12-02';

/** A run that held, though not without a slip. */
const held = (task: Task) => result({ mode: task.mode === 'tempo' ? 'tempo' : 'wait', clean: false, accuracy: 0.9, onTime: 0.85 });
/** A run that fell short, with one change late each time. */
const short = (changes: ChangeStat[] = []) => result({ mode: 'tempo', clean: false, accuracy: 0.6, onTime: 0.5, changes });
const late: ChangeStat[] = [
  { from: 'A', to: 'E7', measure: 2, state: 'late' },
  { from: 'E7', to: 'A', measure: 4, state: 'ok' },
  { from: 'A', to: 'E7', measure: 6, state: 'late' },
];

/** A strummed song of three chords with a strum of its own, for hands that can keep the shares of its speed given. */
const porch = (fit?: SongInfo['fit'], hard?: SongInfo['hard']): SongInfo => ({ ...songInfo('porch-swing'), fit, hard });
const SLOW = { bar: 62, beat: 34, song: 34 };
const FAIR = { bar: 100, beat: 62, song: 62 };

/** Every line's changes known, and the whole song still to come. */
function ready(info: SongInfo, over: Partial<SongState> = {}): SongState {
  return { ...newSongState(info, DAY), trial: 'done', sections: info.sections.map(() => ({ rung: info.kind === 'strum' ? 2 : 4, streak: 0, fails: 0 })), joined: info.sections.length - 1, ...over };
}

/** Do what the coach asks until it has no more to ask today, each run going the same way. */
function goOn(info: SongInfo, from: SongState, run: (task: Task) => FollowResult, day = DAY, most = 30): { state: SongState; tasks: Task[]; said: string[] } {
  let state = from;
  const tasks: Task[] = [];
  const said: string[] = [];
  for (let i = 0; i < most; i++) {
    const task = nextTask(info, state, day);
    if (!task) break;
    tasks.push(task);
    const out = applyResult(info, state, task, task.mode === 'listen' || task.mode === 'band' ? null : run(task), day);
    state = out.state;
    said.push(out.verdict.message);
    if (out.verdict.learned || out.verdict.over) break;
  }
  return { state, tasks, said };
}

const shape = (t: Task) => (t.mode === 'tempo' ? `${t.scope.type} ${t.way} ${t.tempoPct}` : `${t.scope.type} ${t.mode}`);

describe('the coach, with a strummed song', () => {
  it('starts with a play through, and does not drill what is already known', () => {
    const info = songInfo('skip-to-my-lou');
    const state = newSongState(info, DAY);
    const task = nextTask(info, state, DAY)!;
    expect(task.scope.type).toBe('trial');
    const out = applyResult(info, state, task, result(), DAY);
    expect(out.verdict.message).toMatch(/already/);
    expect(nextTask(info, out.state, DAY)?.scope.type).toBe('whole');
  });

  it('goes from the changes, to one strum a bar, to one a beat, to the song as it is strummed, and then it is learned', () => {
    const info = porch(FAIR);
    const { tasks, state, said } = goOn(info, { ...newSongState(info, DAY), trial: 'done' }, held);
    const lines = info.sections.length;
    expect(tasks.map(shape)).toEqual([
      ...Array.from({ length: lines }, () => ['section listen', 'section wait']).flat(),
      // As near its speed as one strum a bar starts, and the band straight after the first time through.
      'whole bar 80',
      'band band',
      'whole beat 60',
      'whole song 60',
      'whole song 60',
    ]);
    expect(state.learned).toBe(true);
    expect(state.held).toBe(60);
    expect(said[said.length - 1]).toMatch(/You have learned this song/);
    expect(songProgress(info, state)).toBe(1);
  });

  it('sets the beat from the hands, and never so slow that it cannot be felt', () => {
    for (const bar of [20, 48, 62, 71, 90, 109]) {
      const info = porch({ bar, beat: 40, song: 40 });
      const pct = levelPct(info, ready(info));
      expect(pct).toBeGreaterThanOrEqual(slowest(info));
      expect(pct).toBeLessThanOrEqual(80);
      if (bar >= slowest(info)) expect(pct).toBeLessThanOrEqual(bar);
    }
    // A beat every second and a half is as far apart as they come.
    expect(((songInfo('porch-swing').pulse ?? 0) * slowest(porch())) / 100).toBeGreaterThanOrEqual(39);
  });

  it('starts quick hands at a strum on every beat, and nearer full speed the more room they have', () => {
    const start = (fit: number) => {
      const info = porch({ bar: fit * 2, beat: fit, song: fit });
      const s = applyResult(info, newSongState(info, DAY), nextTask(info, newSongState(info, DAY), DAY)!, result(), DAY).state;
      return shape(nextTask(info, s, DAY)!);
    };
    expect(start(60)).toMatch(/^whole bar/);
    expect(start(75)).toBe('whole beat 70');
    expect(start(115)).toBe('whole beat 85');
    expect(start(140)).toBe('whole beat 100');
    // The strum itself is new to the other hand, so it is held back a little.
    const info = porch({ bar: 300, beat: 200, song: 200 });
    expect(levelPct(info, ready(info, { wholeRung: 2, through: true }))).toBe(85);
  });

  it('goes on at one strum a bar, nearer its speed each time, while a strum on every beat is out of reach', () => {
    const info = porch(SLOW, { from: 'A', to: 'D', seconds: 4 });
    const first = goOn(info, ready(info), held);
    // Sixty two percent is the hands. The coach goes a little past it, and then it is the change that needs the time.
    expect(first.tasks.map(shape)).toEqual(['whole bar 60', 'band band', 'whole bar 75', 'focus wait', 'whole bar 75', 'focus wait', 'whole bar 75', 'band band']);
    // Then it is put by, and the day closes with the band.
    expect(first.said[first.said.length - 2]).toMatch(/Tomorrow it will go further/);
    expect(first.state.restOn).toBe(DAY);
  });

  it('warms up the hardest change before any beat, when no beat is slow enough, and leaves it after three rounds', () => {
    const info = porch({ bar: 30, beat: 15, song: 15 }, { from: 'A', to: 'D', seconds: 8 });
    const { tasks, state } = goOn(info, ready(info), held);
    expect(tasks.map(shape)).toEqual(['warm wait', 'warm wait', 'warm wait']);
    expect(tasks[0].change).toEqual({ from: 'A', to: 'D' });
    expect(tasks[0].prompt).toMatch(/about 8 seconds/);
    expect(state.restOn).toBe(DAY);
    // Quicker by the next day, so in comes the beat.
    const quicker = porch({ bar: 55, beat: 28, song: 28 }, { from: 'A', to: 'D', seconds: 4 });
    expect(nextTask(quicker, state, NEXT)?.scope.type).toBe('whole');
    // No quicker after a second day of it: the beat comes in all the same. Nobody is held at a gate.
    expect(nextTask(info, state, NEXT)?.scope.type).toBe('warm');
    const second = goOn(info, state, held, NEXT);
    expect(second.tasks.map(shape)).toEqual(['warm wait', 'warm wait', 'warm wait']);
    expect(nextTask(info, second.state, '2026-12-03')).toMatchObject({ scope: { type: 'whole' }, way: 'bar', tempoPct: slowest(info) });
  });

  it('takes out a change that comes late, works on it in time where the hands can make it, and goes back', () => {
    const info = porch(FAIR, { from: 'A', to: 'D', seconds: 2 });
    let state = ready(info, { wholeRung: 1, through: true });
    const out = applyResult(info, state, nextTask(info, state, DAY)!, short(late), DAY);
    expect(out.verdict.message).toMatch(/A to E7/);
    state = out.state;
    const drill = nextTask(info, state, DAY)!;
    expect(drill).toMatchObject({ scope: { type: 'focus' }, mode: 'tempo', way: 'beat', change: { from: 'A', to: 'E7' } });
    state = applyResult(info, state, drill, held(drill), DAY).state;
    expect(state.focus).toBeNull();
    expect(nextTask(info, state, DAY)?.scope.type).toBe('whole');
    // Hands that could not make it in that time get no beat to make it to.
    const slow = porch(SLOW, { from: 'A', to: 'D', seconds: 4 });
    const s = applyResult(slow, ready(slow, { wholeRung: 1, through: true }), nextTask(slow, ready(slow, { wholeRung: 1, through: true }), DAY)!, short(late), DAY).state;
    expect(nextTask(slow, s, DAY)).toMatchObject({ scope: { type: 'focus' }, mode: 'wait', change: { from: 'A', to: 'E7' } });
  });

  it('puts a step by after three runs that fall short, ends the day with the band, and takes it up again tomorrow', () => {
    const info = porch(FAIR);
    const { tasks, state, said } = goOn(info, ready(info, { wholeRung: 2, through: true }), () => short());
    // Slower once, where there is slower to go, and then enough is enough.
    expect(tasks.filter((t) => t.scope.type === 'whole').length).toBeLessThanOrEqual(3);
    expect(said.some((m) => /can wait/.test(m))).toBe(true);
    expect(tasks.some((t) => t.scope.type === 'band')).toBe(true);
    expect(state.restOn).toBe(DAY);
    expect(state.learned).toBe(false);
    // Asked for more the same day, it offers something within reach.
    expect(nextTask(info, state, DAY)).toMatchObject({ scope: { type: 'easy' }, way: 'bar' });
    expect(nextTask(info, state, NEXT)?.scope.type).toBe('whole');
  });

  it('ends the day on the speed that held, once the next one has been missed twice', () => {
    const info = songInfo('skip-to-my-lou');
    const at50 = ready(info, { wholeRung: 2, through: true, pct: 50, short: { on: DAY, by: { 'whole 2': { n: 2, at: [60, 60] } } } });
    const task = nextTask(info, at50, DAY)!;
    expect(task.tempoPct).toBe(50);
    const out = applyResult(info, at50, task, held(task), DAY);
    expect(out.verdict.message).toMatch(/a good place to leave it/);
    expect(nextTask(info, out.state, DAY)).toMatchObject({ scope: { type: 'band' }, tempoPct: 50 });
    expect(out.state.restOn).toBe(DAY);
    // Tomorrow the quicker one gets its turn.
    const after = applyResult(info, out.state, nextTask(info, out.state, DAY)!, null, DAY).state;
    expect(nextTask(info, after, NEXT)).toMatchObject({ scope: { type: 'whole' }, tempoPct: 60 });
    // On a day with no misses it goes straight on.
    const calm = { ...at50, short: undefined };
    expect(applyResult(info, calm, nextTask(info, calm, DAY)!, held(task), DAY).verdict.message).toMatch(/A little quicker now/);
  });

  it('counts a song as learned at an easy pace: twice through, or once with nothing wrong in it, and never under sixty percent', () => {
    const info = porch(FAIR);
    const start = ready(info, { wholeRung: 2, through: true });
    const task = nextTask(info, start, DAY)!;
    const once = applyResult(info, start, task, held(task), DAY);
    expect(once.verdict.learned).toBe(false);
    expect(once.verdict.message).toMatch(/Once more/);
    expect(applyResult(info, once.state, nextTask(info, once.state, DAY)!, held(task), DAY).verdict.learned).toBe(true);
    expect(applyResult(info, start, task, result({ mode: 'tempo' }), DAY).verdict.learned).toBe(true);
    const under = { ...start, pct: 50 };
    expect(applyResult(info, under, nextTask(info, under, DAY)!, result({ mode: 'tempo' }), DAY).verdict.learned).toBe(false);
  });

  it('brings a learned song back at the speed it is held at, then offers one try as much faster as the hands have room for', () => {
    const at = (fit: number | undefined, heldAt: number) => {
      const info = porch(fit === undefined ? undefined : { bar: fit * 2, beat: fit, song: fit });
      const learned: SongState = ready(info, { learned: true, learnedOn: DAY, held: heldAt, keptOn: DAY, triedOn: DAY, wholeRung: heldAt < 85 ? 3 : heldAt < 100 ? 4 : 5, through: true });
      const kept = nextTask(info, learned, NEXT)!;
      expect(kept).toMatchObject({ scope: { type: 'kept' }, tempoPct: heldAt });
      const out = applyResult(info, learned, kept, held(kept), NEXT);
      return { info, state: out.state, next: nextTask(info, out.state, NEXT)! };
    };
    expect(at(62, 60).next.tempoPct).toBe(70);
    expect(at(78, 60).next.tempoPct).toBe(75);
    expect(at(200, 60).next.tempoPct).toBe(85);
    expect(at(undefined, 60).next.tempoPct).toBe(75);
    expect(at(86, 85).next.tempoPct).toBe(95);
    expect(at(200, 85).next.tempoPct).toBe(100);
    // A miss takes nothing away. A run that holds moves the speed it is held at.
    const { info, state, next } = at(78, 60);
    const missed = applyResult(info, state, next, short(late), NEXT);
    expect(missed.state).toMatchObject({ learned: true, held: 60 });
    expect(missed.verdict.over).toBe('kept');
    const made = applyResult(info, state, next, held(next), NEXT);
    expect(made.state).toMatchObject({ learned: true, held: 75, wholeRung: 3 });
    // One try a day.
    expect(nextTask(info, made.state, NEXT)?.scope.type).toBe('kept');
  });

  it('goes a step slower with a learned song that has gone rusty, and never takes it away', () => {
    const info = porch();
    let state = ready(info, { learned: true, learnedOn: DAY, held: 85, keptOn: DAY, wholeRung: 4, through: true });
    for (let i = 0; i < 2; i++) state = applyResult(info, { ...state, focus: null }, nextTask(info, { ...state, focus: null }, NEXT)!, short(late), NEXT).state;
    expect(state.learned).toBe(true);
    expect(state.held).toBe(70);
    expect(nextTask(info, { ...state, focus: null }, NEXT)).toMatchObject({ scope: { type: 'kept' }, tempoPct: 70 });
  });

  it('judges the changes, not only the easy strums between them', () => {
    const task = { mode: 'tempo', way: 'beat', tempoPct: 60 } as Task;
    const steps = (states: Array<'ok' | 'off' | 'missed' | 'lifted' | 'wrong'>) => states.map((state, i) => ({ index: i, measure: i >> 2, start: i, kind: 'strum' as const, chord: (i >> 2) % 2 ? 'D' : 'A', state }));
    const fine = result({ mode: 'tempo', accuracy: 0.85, detail: steps(['ok', 'ok', 'ok', 'lifted', 'ok', 'ok', 'ok', 'lifted', 'ok', 'ok', 'ok', 'ok']) });
    expect(changesMade(fine)).toBe(1);
    expect(passes(task, fine, 'strum')).toBe(true);
    // Most strums right, and both changes missed.
    const thin = result({ mode: 'tempo', accuracy: 0.85, detail: steps(['ok', 'ok', 'ok', 'ok', 'missed', 'ok', 'ok', 'ok', 'wrong', 'ok', 'ok', 'ok']) });
    expect(changesMade(thin)).toBe(0);
    expect(passes(task, thin, 'strum')).toBe(false);
  });
});

describe('hands that only go so fast', () => {
  /** Runs that hold up to a speed, by how much is strummed, and fall short above it. */
  const upTo = (bar: number, beat: number) => (task: Task) => (task.mode === 'tempo' && task.tempoPct > (task.way === 'bar' ? bar : beat) ? short(late) : held(task));
  const slowHands = (id: string, share: number): SongInfo => {
    const info = songInfoFor(id, {});
    return { ...info, fit: info.fit && { bar: info.fit.bar * share, beat: info.fit.beat * share, song: info.fit.song * share }, hard: info.hard && { ...info.hard, seconds: info.hard.seconds / share } };
  };
  const over = (out: { state: SongState; said: string[] }) => out.state.learned || out.state.restOn === DAY;

  it('are never sent up and down between the same two speeds', () => {
    // One strum a bar holds at 70 and no quicker, and more was tried twice. The day ends on 70, with the band.
    const info = porch({ bar: 70, beat: 35, song: 35 }, { from: 'A', to: 'D', seconds: 4 });
    const out = goOn(info, ready(info, { through: true }), upTo(70, 30));
    expect(out.tasks.map(shape)).toEqual(['whole bar 70', 'whole bar 80', 'focus wait', 'focus wait', 'whole bar 80', 'whole bar 70', 'band band']);
    expect(out.said[5]).toMatch(/Tomorrow it will go further. Now with the band/);
    expect(out.state.restOn).toBe(DAY);
  });

  it('say what comes next when a step is put by, whether or not the song has been played through', () => {
    // Quick hands begin at a strum on every beat, and may find today that it does not come.
    const quick = porch({ bar: 100, beat: 100, song: 100 });
    for (const state of [ready(quick, { wholeRung: 1 }), ready(quick, { wholeRung: 0 })]) {
      const task = nextTask(quick, state, DAY)!;
      let now = state;
      let last = '';
      for (let i = 0; i < 12 && now.restOn !== DAY; i++) {
        const t = nextTask(quick, now, DAY)!;
        const out = applyResult(quick, now, t, t.scope.type === 'whole' ? short() : held(t), DAY);
        now = out.state;
        last = out.verdict.message;
      }
      expect(task.scope.type).toBe('whole');
      expect(now.restOn).toBe(DAY);
      const then = nextTask(quick, now, DAY)!;
      if (/with the band/.test(last)) expect(then.mode).toBe('band');
      else if (/one strum a bar, to finish/.test(last)) expect(then).toMatchObject({ mode: 'tempo', way: 'bar' });
      else {
        expect(last).toMatch(/in your own time, to finish/);
        expect(then.mode).toBe('wait');
      }
    }
  });

  it('find the end of the day in every song, and never miss one step more than a few times', () => {
    for (const s of allSongs()) {
      for (const share of [0.6, 1, 2, 4]) {
        for (const bar of [45, 60, 75, 100]) {
          for (const beat of [30, 50, 60, 70, 100]) {
            const info = slowHands(s.id, share);
            const said = `${s.id}, hands ${share}, one a bar to ${bar}, beats to ${beat}`;
            const out = goOn(info, { ...newSongState(info, DAY), trial: 'done' }, upTo(bar, beat), DAY, 80);
            expect(over(out), said).toBe(true);
            // The whole of it, and any part of it taken out, with the beat.
            const steps = out.tasks.map((t, i) => ({ name: `${t.scope.type === 'focus' ? 'whole' : t.scope.type} ${t.way}`, missed: t.mode === 'tempo' && t.tempoPct > (t.way === 'bar' ? bar : beat), i }));
            for (const name of Array.from(new Set(steps.map((x) => x.name)))) expect(steps.filter((x) => x.name === name && x.missed).length, `${said}, ${name}`).toBeLessThanOrEqual(4);
            // A learned song that has gone rusty is let go in the same way.
            const rusty: SongState = { ...newSongState(info, DAY), trial: 'done', learned: true, learnedOn: '2026-10-01', held: 100, through: true, wholeRung: 5, sections: info.sections.map(() => ({ rung: 9, streak: 0, fails: 0 })) };
            const back = goOn(info, rusty, upTo(bar, beat), DAY, 30);
            expect(back.tasks.length, said).toBeLessThanOrEqual(7);
            expect(back.state.learned, said).toBe(true);
          }
        }
      }
    }
  });

  it('find it as well when some runs hold and some do not, with nothing to say which', () => {
    const rnd = mulberry32(11);
    for (const s of allSongs()) {
      for (const share of [0, 0.3, 0.5, 0.8]) {
        for (let k = 0; k < 6; k++) {
          const info = slowHands(s.id, [0.6, 1.4, 3][k % 3]);
          const out = goOn(info, { ...newSongState(info, DAY), trial: 'done' }, (t) => (rnd() < share ? held(t) : t.mode === 'tempo' ? short(rnd() < 0.7 ? late : []) : result({ clean: false, accuracy: 0.5, changes: late })), DAY, 150);
          expect(over(out), `${s.id}, ${share}`).toBe(true);
        }
      }
    }
  });

  it('end a hard day on something that works', () => {
    // Got through before: with the band. Not yet: in their own time.
    const info = porch(FAIR);
    const been = goOn(info, ready(info, { wholeRung: 1, through: true }), upTo(100, 0));
    expect(shape(been.tasks[been.tasks.length - 1])).toBe('band band');
    const slow = porch({ bar: 50, beat: 25, song: 25 }, { from: 'A', to: 'D', seconds: 5 });
    const not = goOn(slow, ready(slow), upTo(0, 0));
    expect(shape(not.tasks[not.tasks.length - 1])).toBe('easy wait');
    // Asked for once more, the step itself starts afresh.
    const again = skipTask(slow, not.state, DAY)!;
    expect(nextTask(slow, again, DAY)?.scope.type).toBe('whole');
    expect(again.short).toBeUndefined();
  });

  it('take the song slower after a drill that would not come', () => {
    const info = porch(FAIR);
    const out = goOn(info, ready(info, { wholeRung: 1, through: true }), (t) => (t.mode === 'tempo' ? short(late) : held(t)));
    expect(out.tasks.map(shape).slice(0, 4)).toEqual(['whole beat 60', 'focus tempo', 'focus tempo', 'whole beat 50'].map((x) => (x.startsWith('focus') ? 'focus beat 60' : x)));
    expect(out.said[2]).toMatch(/a little slower/);
  });

  it('start the next step from what was held today, when more would not come', () => {
    const info = porch({ bar: 130, beat: 66, song: 78 }, { from: 'A', to: 'D', seconds: 2 });
    const out = goOn(info, ready(info, { wholeRung: 1, through: true }), upTo(100, 55));
    const song = out.tasks.filter((t) => t.way === 'song' && t.scope.type === 'whole');
    expect(song.map((t) => t.tempoPct)).toEqual([55]);
    expect(out.said[out.said.length - 2]).toMatch(/a good place to leave it/);
  });

  it('go on to the beat when they would sooner, and nothing says the song has been played through', () => {
    const info = porch({ bar: 30, beat: 15, song: 15 }, { from: 'A', to: 'D', seconds: 8 });
    const state = ready(info);
    expect(nextTask(info, state, DAY)?.scope.type).toBe('warm');
    const next = skipTask(info, state, DAY)!;
    expect(next.through).toBeFalsy();
    expect(nextTask(info, next, DAY)).toMatchObject({ scope: { type: 'whole' }, way: 'bar' });
    // Held after all, it is the first time through, and the band says so.
    const out = applyResult(info, next, nextTask(info, next, DAY)!, held(nextTask(info, next, DAY)!), DAY);
    expect(out.verdict.message).toMatch(/You played the whole song, in time. Now with the band/);
  });
});

describe('the plan of a song', () => {
  it('lays out the chords, the whole song in time, and what comes after it is theirs', () => {
    const info = porch(FAIR);
    const rows = planOutline(info, { ...newSongState(info, DAY), trial: 'done' }, DAY);
    expect(rows.map((r) => r.title)).toEqual(['The chords', 'The whole song, in time', 'Up to speed']);
    expect(rows[0].steps.map((s) => s.label)).toEqual(info.sections.map((_, i) => `Line ${i + 1}`));
    expect(rows[0].steps[0].state).toBe('now');
    expect(rows[1].steps.map((s) => s.label)).toEqual(['One strum a bar', 'One strum a beat', "The song's strum"]);
    expect(rows[2].steps.map((s) => s.label)).toEqual(['85 percent', 'Full speed']);
    // Where the song's strum is one a beat, that step does not come twice.
    const plain = planOutline(songInfo('skip-to-my-lou'), { ...newSongState(songInfo('skip-to-my-lou'), DAY), trial: 'done' }, DAY);
    expect(plain[1].steps.map((s) => s.label)).toEqual(['One strum a bar', 'One strum a beat']);
  });

  it('passes over a step with no credit, down to the run that makes the song theirs, which must be played', () => {
    const info = porch(FAIR);
    let state = newSongState(info, DAY);
    const seen: string[] = [];
    for (let i = 0; i < 40; i++) {
      seen.push(shape(nextTask(info, state, DAY)!));
      const next = skipTask(info, state, DAY);
      if (!next) break;
      state = next;
    }
    expect(seen[0]).toBe('trial wait');
    expect(seen.slice(-3).map((s) => s.replace(/ \d+$/, ''))).toEqual(['whole bar', 'whole beat', 'whole song']);
    expect(state.learned).toBe(false);
    expect(skipTask(info, state, DAY)).toBeNull();
  });

  it('goes straight to any place on it, taking what comes before as known', () => {
    const info = porch(FAIR);
    const state = newSongState(info, DAY);
    const rows = planOutline(info, { ...state, trial: 'done' }, DAY);
    const beat = jumpTo(info, state, rows[1].steps[1].place!);
    expect(nextTask(info, beat, DAY)).toMatchObject({ scope: { type: 'whole' }, way: 'beat' });
    const fast = jumpTo(info, state, rows[2].steps[0].place!);
    expect(nextTask(info, fast, DAY)).toMatchObject({ scope: { type: 'whole' }, way: 'song', tempoPct: 85 });
    // Held there, it is learned at that speed.
    const made = applyResult(info, fast, nextTask(info, fast, DAY)!, held(nextTask(info, fast, DAY)!), DAY);
    expect(made.verdict.learned).toBe(true);
    expect(made.state.held).toBe(85);
    // And back again, to the second line's changes.
    const back = nextTask(info, jumpTo(info, fast, rows[0].steps[1].place!), DAY)!;
    expect(back).toMatchObject({ scope: { type: 'section', index: 1 }, mode: 'wait' });
  });
});

describe('the coach, with a tune', () => {
  const info = songInfo('aura-lee');

  it('learns the notes line by line with a beat set to the pace they were played at, joins the lines, then the whole of it', () => {
    const { tasks, state } = goOn(info, { ...newSongState(info, DAY), trial: 'done' }, (t) => ({ ...held(t), kind: 'notes', pace: 0.5 }), DAY, 60);
    expect(state.learned).toBe(true);
    const beats = tasks.filter((t) => t.scope.type === 'section' && t.mode === 'tempo');
    expect(beats[0].tempoPct).toBeLessThan(beats[2].tempoPct);
    if (info.sections.length > 1) expect(tasks.some((t) => t.scope.type === 'join')).toBe(true);
    expect(tasks[tasks.length - 1].tempoPct).toBeGreaterThanOrEqual(60);
    expect(tasks[tasks.length - 1].tempoPct).toBeLessThanOrEqual(70);
  });

  it('does not ask for a speed on the next line that would not come on this one today', () => {
    const upTo = (most: number) => (t: Task) => ({ ...(t.mode === 'tempo' && t.tempoPct > most ? short() : held(t)), kind: 'notes' as const, pace: 0.8 });
    const beats = (most: number) => goOn(info, { ...newSongState(info, DAY), trial: 'done' }, upTo(most), DAY, 60);
    const sixty = beats(60);
    expect(sixty.state.learned).toBe(true);
    expect(sixty.tasks.filter((t) => t.mode === 'tempo' && t.tempoPct > 60).map(shape)).toEqual(['section song 75', 'section song 75', 'whole song 70']);
    const fifty = beats(50);
    expect(fifty.state.learned).toBe(false);
    expect(fifty.tasks.filter((t) => t.mode === 'tempo' && t.tempoPct > 50).length).toBeLessThanOrEqual(3);
    expect(fifty.said[fifty.said.length - 1]).toMatch(/holds, at 50 percent of its speed\. It is a good place to leave it/);
    // The lines are joined at the speed they were held at.
    expect(sixty.tasks.find((t) => t.scope.type === 'join')?.tempoPct).toBe(60);
    expect(fifty.tasks.find((t) => t.scope.type === 'join')?.tempoPct).toBe(50);
  });

  it('never sends a tune to the band in the middle of learning it', () => {
    const { tasks } = goOn(info, ready(info), () => short(), DAY, 12);
    expect(tasks.some((t) => t.scope.type === 'band')).toBe(false);
  });
});

describe('progress from an older version', () => {
  const strum = songInfo('porch-swing');
  const old = (over: Partial<SongState>): SongState => {
    const { v, ...rest } = newSongState(strum, DAY);
    void v;
    return { ...rest, trial: 'done', ...over };
  };

  it('keeps a learned song learned, at full speed', () => {
    const now = fitState(strum, old({ learned: true, learnedOn: DAY, wholeRung: 2, sections: strum.sections.map(() => ({ rung: 4, streak: 0, fails: 0 })) }));
    expect(now).toMatchObject({ v: 2, learned: true, held: 100, through: true });
    expect(nextTask(strum, now, NEXT)).toMatchObject({ scope: { type: 'kept' }, tempoPct: 100 });
    expect(songProgress(strum, now)).toBe(1);
  });

  it('leaves a song held at 70 percent one good run from learned', () => {
    const now = fitState(strum, old({ wholeRung: 1, sections: strum.sections.map(() => ({ rung: 4, streak: 0, fails: 0 })) }));
    const task = nextTask(strum, now, NEXT)!;
    expect(task).toMatchObject({ scope: { type: 'whole' }, way: 'song', have: 1 });
    expect(applyResult(strum, now, task, held(task), NEXT).verdict.learned).toBe(true);
  });

  it('loses nobody a step, and never moves a song back', () => {
    for (const rung of [0, 1, 2, 3, 4]) {
      const now = fitState(strum, old({ sections: strum.sections.map(() => ({ rung, streak: 1, fails: 2 })) }));
      const task = nextTask(strum, now, NEXT)!;
      if (rung < 2) expect(task.scope.type).toBe('section');
      else expect(task.scope.type).toBe('whole');
      expect(task.way).toBe(rung >= 4 ? 'song' : rung === 3 ? 'beat' : rung === 2 ? 'bar' : 'song');
      // Read twice, it is the same.
      expect(fitState(strum, now)).toEqual(now);
    }
  });

  it('keeps a strum on every beat for a song whose strum is just that', () => {
    const plain = songInfo('skip-to-my-lou');
    const { v, ...was } = newSongState(plain, DAY);
    void v;
    const now = fitState(plain, { ...was, trial: 'done', sections: plain.sections.map(() => ({ rung: 3, streak: 0, fails: 0 })) });
    expect(nextTask(plain, now, NEXT)).toMatchObject({ scope: { type: 'whole' }, way: 'song' });
  });

  it('brings a tune across too', () => {
    const tune = songInfo('aura-lee');
    const { v, ...was } = newSongState(tune, DAY);
    void v;
    const now = fitState(tune, { ...was, trial: 'done', wholeRung: 2, joined: tune.sections.length - 1, sections: tune.sections.map(() => ({ rung: 4, streak: 0, fails: 0 })) });
    expect(now).toMatchObject({ v: 2, wholeRung: 0, wholeStreak: 1, learned: false });
  });
});

describe('every song in the book', () => {
  const songs = ['first-light', 'skip-to-my-lou', 'happy-birthday', 'porch-swing', 'amazing-grace', 'lantern-waltz', 'shady-grove', 'evening-song', 'hillside', 'aura-lee', 'minuet-in-g'];
  /** A song for hands that were `share` of the speed they are measured at now, and get a fifth quicker each day. */
  const onDay = (id: string, share: number, d: number): SongInfo => {
    const info = songInfoFor(id, {});
    const k = share * Math.pow(1.2, d);
    return { ...info, fit: info.fit && { bar: info.fit.bar * k, beat: info.fit.beat * k, song: info.fit.song * k }, hard: info.hard && { ...info.hard, seconds: info.hard.seconds / k } };
  };

  it('is learned in the end, by hands that start slow and get better, and by quick ones', () => {
    for (const id of songs) {
      for (const share of [0.6, 1, 2, 6]) {
        let state = newSongState(songInfo(id), DAY);
        let days = 0;
        while (!state.learned && days < 20) {
          days++;
          state = goOn(onDay(id, share, days), state, held, `2026-12-${String(days).padStart(2, '0')}`, 40).state;
        }
        expect(state.learned, `${id}, hands ${share} times as quick`).toBe(true);
        if (share === 6) expect(days, `${id} for quick hands`).toBeLessThanOrEqual(2);
      }
    }
  });

  it('never asks for more in a day than a person would want, however it goes', () => {
    for (const id of songs) {
      for (const share of [0.6, 1.5, 4]) {
        const info = onDay(id, share, 1);
        const { tasks, state } = goOn(info, { ...newSongState(info, DAY), trial: 'done' }, (t) => (t.mode === 'tempo' ? short(late) : held(t)), DAY, 80);
        // Every line through its notes or its changes, and then no step missed more than a few times, with what is done about it.
        expect(tasks.filter((t) => t.scope.type === 'whole').length, id).toBeLessThanOrEqual(4);
        expect(tasks.length, id).toBeLessThanOrEqual(info.sections.length * 3 + 12);
        // The plan still says where they stand, and it is one place only.
        const now = planOutline(info, state, DAY).flatMap((r) => r.steps.filter((s) => s.state === 'now'));
        expect(now, id).toHaveLength(1);
      }
    }
  });
});
