import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { allPieces, pieceScore } from '../content/catalog';
import { FlowSession } from '../engine/flow';
import { emitNoteOn } from '../input/bus';
import { parseScore, sliceScore } from '../music/score';
import { chordPitches, parseChordSymbol, pitchClass, pitchToMidi } from '../music/theory';
import { piano } from './engine';
import { Follower, arrange, feelOf, players, setChords } from './players';

const pcs = (symbol: string) => {
  const c = parseChordSymbol(symbol);
  return chordPitches(c.root, c.quality).map((p) => pitchClass(pitchToMidi(p)));
};
const withPlayers = allPieces().filter((p) => pieceScore(p.id).players.length > 0);

describe('the players, every piece they accompany', () => {
  it('have a part in the early tunes, and leave the pieces meant for piano alone', () => {
    const ids = withPlayers.map((p) => p.id);
    for (const id of ['hot-cross-buns', 'mary-lamb', 'ode-first', 'au-clair-left', 'ode-drone', 'largo', 'canon', 'silent-night']) expect(ids).toContain(id);
    for (const id of ['blues', 'left-hand-boogie', 'fur-elise', 'moonlight', 'chopin-prelude', 'two-voices']) expect(ids).not.toContain(id);
  });

  it('have a chord for every measure after a pickup', () => {
    for (const p of withPlayers) {
      const s = pieceScore(p.id);
      for (let m = s.pickup > 0 ? 1 : 0; m < s.measureCount; m++) {
        expect(s.players.some((c) => c.measure === m), `${p.id} measure ${m + 1}`).toBe(true);
      }
    }
  });

  it('can read every chord, and set it within reach of the last one', () => {
    for (const p of withPlayers) {
      const s = pieceScore(p.id);
      const chords = setChords(s);
      expect(chords.length, p.id).toBe(s.players.length);
      chords.forEach((c, i) => {
        const tones = pcs(c.symbol);
        expect(tones).toContain(pitchClass(c.bass));
        expect(c.strings).toHaveLength(3);
        for (const n of c.strings) expect(tones).toContain(pitchClass(n));
        // No two strings a semitone apart, which would only sound like a mistake.
        expect(c.strings[1] - c.strings[0]).toBeGreaterThan(1);
        expect(c.strings[2] - c.strings[1]).toBeGreaterThan(1);
        expect(Math.max(...c.strings)).toBeLessThanOrEqual(74);
        expect(c.bass).toBeLessThan(c.strings[0]);
        if (i > 0) {
          const moved = c.strings.reduce((a, n, k) => a + Math.abs(n - chords[i - 1].strings[k]), 0);
          expect(moved, `${p.id} chord ${i + 1} leaps`).toBeLessThanOrEqual(12);
        }
      });
    }
  });

  it('agree with the tune: long notes and the notes a chord arrives on belong to the harmony', () => {
    for (const p of withPlayers) {
      const s = pieceScore(p.id);
      const chords = setChords(s);
      const under = (beat: number) => chords.filter((c) => c.start <= beat + 1e-6).pop();
      let arrivals = 0;
      let agree = 0;
      for (const n of s.notes) {
        if (n.tied) continue;
        const c = under(n.start);
        if (!c) continue;
        const tones = pcs(c.symbol);
        const inside = tones.includes(pitchClass(n.midi));
        if (Math.abs(n.start - c.start) < 1e-6) {
          arrivals++;
          if (inside) agree++;
        }
        // A note held against a chord tone a semitone away grates for as long as it lasts.
        const rub = !inside && tones.some((t) => [1, 11].includes((t - pitchClass(n.midi) + 12) % 12));
        const heard = Math.min(n.dur, c.start + c.beats - n.start);
        if (rub) expect(heard, `${p.id} measure ${n.measure + 1}: ${n.midi} against ${c.symbol}`).toBeLessThan(2);
      }
      expect(agree / arrivals, `${p.id} agrees with its harmony`).toBeGreaterThanOrEqual(0.75);
    }
  });

  it('have the same bass as the left hand where the left hand plays the root', () => {
    // The two basses an octave apart are one bass. Two different ones fight.
    for (const p of withPlayers) {
      const s = pieceScore(p.id);
      if (!s.hands.includes('L')) continue;
      for (const c of setChords(s)) {
        const lh = s.notes.filter((n) => n.hand === 'L' && !n.tied && Math.abs(n.start - c.start) < 1e-6);
        for (const n of lh) expect(pcs(c.symbol), `${p.id} beat ${c.start}: left hand ${n.midi} against ${c.symbol}`).toContain(pitchClass(n.midi));
      }
    }
  });
});

describe('the arrangement', () => {
  const quick = parseScore({ rh: 'C4q D4q E4q F4q | G4w | G4w', players: 'C | G | C', tempo: 120 });
  const slow = parseScore({ rh: 'C4q D4q E4q F4q | G4w | G4w', players: 'C | G | C', tempo: 66 });

  it('plucks a quick tune along and sings a slow one', () => {
    expect(feelOf(quick)).toBe('light');
    expect(feelOf(slow)).toBe('long');
    expect(arrange(quick).hits.filter((h) => h.voice === 'pluck').map((h) => h.beat)).toEqual([1, 3, 5, 7]);
    expect(arrange(slow).hits.some((h) => h.voice === 'pluck')).toBe(false);
  });

  it('ends on a held chord, whatever came before', () => {
    const last = arrange(quick).hits.filter((h) => h.beat >= 8);
    expect(last.map((h) => h.voice).sort()).toEqual(['bass', 'strings']);
    expect(last.every((h) => h.beats === 4)).toBe(true);
  });

  it('stays inside the music, and is cut with it', () => {
    const part = sliceScore(quick, 1, 2);
    expect(part.players.map((c) => [c.measure, c.start, c.symbol])).toEqual([
      [0, 0, 'G'],
      [1, 4, 'C'],
    ]);
    for (const h of arrange(part).hits) expect(h.beat + h.beats).toBeLessThanOrEqual(part.totalBeats + 1e-6);
  });

  it('has nothing to play where the music has no part for it', () => {
    expect(arrange(parseScore({ rh: 'C4w' })).hits).toEqual([]);
    expect(new Follower(parseScore({ rh: 'C4w' })).playing).toBe(false);
  });
});

describe('following the learner', () => {
  const press = (midi: number) => emitNoteOn(midi, 0.7, piano.now(), 'midi');
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });
  const score = parseScore({ rh: 'E4q D4q C4h | C4q C4q D4q D4q', players: 'C | F G' });

  it('changes chord when the learner gets there, however long that takes, and not before', () => {
    const hold = vi.spyOn(players, 'hold').mockImplementation(() => {});
    vi.spyOn(players, 'bass').mockImplementation(() => {});
    const release = vi.spyOn(players, 'release').mockImplementation(() => {});
    const s = new FlowSession(score, { mode: 'wait', hands: ['R'], hintDelayMs: Infinity, players: true });
    s.start();
    expect(hold).not.toHaveBeenCalled();
    press(64);
    expect(hold).toHaveBeenCalledTimes(1);
    press(62);
    vi.advanceTimersByTime(8000);
    press(60);
    expect(hold).toHaveBeenCalledTimes(1);
    // A wrong key moves nobody on.
    press(66);
    expect(hold).toHaveBeenCalledTimes(1);
    press(60);
    expect(hold).toHaveBeenCalledTimes(2);
    press(60);
    press(62);
    expect(hold).toHaveBeenCalledTimes(3);
    expect(release).not.toHaveBeenCalled();
    press(62);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('comes back in under one who stopped for so long that the strings fell silent', () => {
    let now = 100;
    vi.spyOn(piano, 'now').mockImplementation(() => now);
    const hold = vi.spyOn(players, 'hold').mockImplementation(() => {});
    vi.spyOn(players, 'bass').mockImplementation(() => {});
    const f = new Follower(score);
    f.reach(0);
    now += 3;
    f.reach(1);
    expect(hold).toHaveBeenCalledTimes(1);
    now += 30;
    f.reach(2);
    // The same chord again, not the next one.
    expect(hold).toHaveBeenCalledTimes(2);
    expect(hold.mock.calls[1][0]).toEqual(hold.mock.calls[0][0]);
  });

  it('stays out of it unless asked', () => {
    const hold = vi.spyOn(players, 'hold').mockImplementation(() => {});
    const s = new FlowSession(score, { mode: 'wait', hands: ['R'], hintDelayMs: Infinity });
    s.start();
    press(64);
    expect(hold).not.toHaveBeenCalled();
    s.stop();
  });

  it('keeps how hard each key was struck, on the word of a piano only', () => {
    const run = (source: 'midi' | 'touch') => {
      const s = new FlowSession(parseScore({ rh: 'E4h D4h' }), { mode: 'wait', hands: ['R'], hintDelayMs: Infinity });
      const got: Array<number | undefined> = [];
      s.events.subscribe((e) => {
        if (e.type === 'done') got.push(...e.result.detail.map((d) => d.vel));
      });
      s.start();
      emitNoteOn(64, 0.3, piano.now(), source);
      emitNoteOn(62, 0.8, piano.now(), source);
      return got;
    };
    expect(run('midi')).toEqual([0.3, 0.8]);
    expect(run('touch')).toEqual([undefined, undefined]);
  });
});
