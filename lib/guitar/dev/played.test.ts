import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { allLessons, allSongs, resolveMusic, songScore } from '../content/catalog';
import { recentNotes, recentStrikes } from '../input/bus';
import { chordsUsed, type Score } from '../music/score';
import { playThrough, type Played, type PlayerOptions } from './player';

/**
 * Pieces played just as they are written, to the app's own ear and follower.
 * Right playing must be taken as right, whatever the kind of music.
 *
 *   EVERY=1 npx vitest run lib/guitar/dev/played.test.ts
 *
 * plays everything there is instead, near and at arm's length, and prints
 * what the app had to say against it. PART=1/4 takes a quarter of it, so four
 * can run at once. ONLY names pieces, i.e. ONLY=lamplight,steady-thumb.
 * SLIPS=0.15 plays that share of the single notes wrong on purpose, and counts
 * how many the app caught.
 */

beforeEach(() => {
  recentNotes.length = 0;
  recentStrikes.length = 0;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

const tick = (ms: number) => {
  vi.advanceTimersByTime(ms);
};

function play(score: Score, mode: 'wait' | 'tempo', more: Partial<PlayerOptions> = {}): Played {
  const known = chordsUsed(score);
  return playThrough(score, { tick, mode, confusers: known, hintDelayMs: 6500, giveAfter: mode === 'wait' ? 3 : 0, metronome: false, ...more });
}

const line = (name: string, mode: string, p: Played) => {
  const r = p.result;
  const steps = r?.totalSteps ?? 0;
  const head = `${name.padEnd(34)} ${mode.padEnd(5)} ${String(steps).padStart(3)} steps`;
  const tail =
    mode === 'wait'
      ? `against ${p.against.length}, again ${p.again.length}, skipped ${p.skipped.length}`
      : `against ${p.against.length}, missed ${r?.missedSteps ?? '-'}, extra ${r?.extraStrikes ?? '-'}, stood in ${r?.stoodIn ?? '-'}, chords ${r?.chordsRight === null || r === null ? '-' : r.chordsRight.toFixed(2)}, accuracy ${r?.accuracy.toFixed(2)}, on time ${r?.onTime.toFixed(2)}`;
  const what = p.against
    .slice(0, 14)
    .map((a) => `${a.step}:${a.what}`)
    .join(' ');
  const twice = p.again
    .slice(0, 10)
    .map((a) => `${a.step}:${a.heard}`)
    .join(' ');
  const lost = (r?.detail ?? [])
    .filter((d) => d.state === 'missed')
    .slice(0, 14)
    .map((d) => `${d.index}${d.kind === 'strum' ? '' : 'n'}`)
    .join(' ');
  const off = new Set([...p.against.map((a) => a.step), ...(r?.detail ?? []).filter((d) => d.state !== 'ok').map((d) => d.index)]);
  const slips = p.slipped.length > 0 ? `  slips ${p.slipped.length}, caught ${p.slipped.filter((s) => off.has(s.step)).length}, passed ${p.slipped.filter((s) => s.passed).length}` : '';
  return `${head}  ${tail}${slips}${what ? `  [${what}]` : ''}${twice ? `  again [${twice}]` : ''}${lost ? `  missed [${lost}]` : ''}`;
};

if (!process.env.EVERY) {
  // One or two of each kind: strums of small and whole chords, tunes, picked chords, bass notes between brushes, and high notes that hide inside low ones.
  describe('right playing, as the ear hears it', () => {
    const waiting: Array<[string, boolean]> = [
      ['ode-to-joy', true],
      ['spy-riff', false],
      ['evening-song-picked', true],
      ['walk-me-home', true],
      ['red-river-bass', false],
      ['lamplight', false],
      ['first-snow', true],
      ['ferry-sunday', true],
    ];
    it.each(waiting)('%s, with the music waiting', (id, far) => {
      const p = play(songScore(id), 'wait', { far });
      const steps = p.result!.totalSteps;
      expect(p.skipped).toEqual([]);
      expect(p.against.length).toBeLessThanOrEqual(Math.ceil(steps * 0.02));
      expect(p.again.length).toBeLessThanOrEqual(Math.ceil(steps * 0.03));
    });

    it.each([
      ['ode-to-joy', true],
      ['walking-bass', false],
      ['rising-sun', true],
    ] as Array<[string, boolean]>)('%s, with slips in it, and the slips are heard', (id, far) => {
      const p = play(songScore(id), 'wait', { far, slips: 0.25 });
      expect(p.slipped.length).toBeGreaterThan(4);
      const caught = p.slipped.filter((s) => p.against.some((a) => a.step === s.step)).length;
      expect(caught).toBeGreaterThanOrEqual(p.slipped.length - 1);
    });

    it.each([
      // Low notes say least about the tuning, and here there is little else.
      ['spy-riff', 0, 0],
      ['walking-bass', 0, 0],
      // An idea of the tuning that is half a note out, which no right playing should lead to.
      ['ode-to-joy', 0, 48],
      ['walk-me-home', 0, -48],
      // A guitar in tune with itself and nothing else.
      ['ode-to-joy', -35, 0],
      ['rising-sun', 30, 0],
    ] as Array<[string, number, number]>)('%s, on a guitar %i cents out, where the ear begins at %i', (id, detune, tuning) => {
      const p = play(songScore(id), 'wait', { detune, tuning });
      expect(Math.abs(p.tuning - detune)).toBeLessThan(5);
      // Nothing is said against right notes once a few of them have been heard.
      const calm = p.against.filter((a) => a.step > 6);
      expect(calm.length).toBeLessThanOrEqual(Math.ceil(p.result!.totalSteps * 0.02));
    });

    const beat: Array<[string, boolean]> = [
      ['first-light', true],
      ['three-chord-rock', true],
      ['ode-to-joy', false],
      ['walking-bass', true],
      ['rising-sun', false],
      ['walk-me-home', true],
      ['ferry-sunday', false],
    ];
    it.each(beat)('%s, with a beat', (id, far) => {
      const score = songScore(id);
      const p = play(score, 'tempo', { far, bpm: score.tempo * 0.75 });
      const r = p.result!;
      expect(p.against.length).toBeLessThanOrEqual(Math.ceil(r.totalSteps * 0.03));
      expect(r.missedSteps).toBeLessThanOrEqual(Math.ceil(r.totalSteps * 0.03));
      expect(r.accuracy).toBeGreaterThan(0.93);
      expect(r.onTime).toBeGreaterThan(0.95);
    });
  });
}

if (process.env.EVERY) {
  describe('every piece there is', () => {
    const [part, parts] = (process.env.PART ?? '1/1').split('/').map(Number);
    const only = process.env.ONLY?.split(',');
    const pieces: Array<{ name: string; score: Score; modes: Array<'wait' | 'tempo'>; bpm?: number }> = [];
    for (const song of allSongs()) pieces.push({ name: song.id, score: songScore(song.id), modes: ['wait', 'tempo'] });
    for (const lesson of allLessons())
      lesson.steps.forEach((s, i) => {
        if (s.kind !== 'play' || s.anyStrike || 'song' in s.music) return;
        const score = resolveMusic(s.music);
        pieces.push({ name: `${lesson.id}/${i}`, score, modes: [s.mode ?? 'wait'], bpm: (score.tempo * (s.tempoPct ?? 100)) / 100 });
      });
    const mine = pieces.filter((p, i) => (only ? only.includes(p.name) || only.includes(p.name.split('/')[0]) : i % parts === part - 1));
    it.each(mine.map((p) => [p.name, p] as const))('%s', (name, p) => {
      for (const far of process.env.FAR ? [true] : process.env.NEAR ? [false] : [false, true])
        for (const mode of p.modes) {
          const got = play(p.score, mode, { far, seed: +(process.env.SEED ?? 1), bpm: p.bpm ?? p.score.tempo * 0.75, slips: +(process.env.SLIPS ?? 0) });
          console.log(`PLAYED ${far ? 'far ' : 'near'} ${line(name, `${mode}`, got)} ${p.score.kind}`);
        }
    });
  });
}
