import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { guitar } from '../audio/engine';
import { emitNote, emitStrike, recentNotes, recentStrikes, ringingBus } from '../input/bus';
import { chordPitchClasses, setHeld } from '../music/chords';
import { parseScore } from '../music/score';
import { Follower, hardestChange, notAttempted, type FollowEvent, type FollowResult } from './follow';

function run(f: Follower) {
  const events: FollowEvent[] = [];
  let result: FollowResult | null = null;
  f.events.subscribe((e) => {
    events.push(e);
    if (e.type === 'done') result = e.result;
  });
  f.start();
  return { events, result: () => result };
}

/** A chroma with all its weight on these notes of the scale. */
function chroma(pcs: number[], spill = 0.06): number[] {
  const out = new Array(12).fill(spill / 12);
  for (const pc of pcs) out[pc] += (1 - spill) / pcs.length;
  return out;
}

const of = (chord: string) => chroma(chordPitchClasses(chord));

function note(midi: number, at = guitar.now()) {
  emitNote({ midi, velocity: 0.7, time: at, source: 'mic', assisted: true });
}

function strike(c: number[], at = guitar.now()) {
  emitStrike({ time: at, strength: 0.6, novelty: 0.5, chroma: c, source: 'mic' });
}

/** A chord or notes that were ringing already as the microphone came back. */
function ringing(c: number[], notes: number[] = [], at = guitar.now()) {
  ringingBus.emit({ time: at, strength: 0.5, chroma: c, notes });
}

beforeEach(() => {
  recentNotes.length = 0;
  recentStrikes.length = 0;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('the follower, with the music waiting', () => {
  it('moves on only on the right notes and calls a clean run clean', () => {
    const f = new Follower(parseScore({ line: 'E4q F4q G4h' }), { mode: 'wait', hintDelayMs: Infinity });
    const { events, result } = run(f);
    note(64);
    vi.advanceTimersByTime(400);
    note(65);
    vi.advanceTimersByTime(400);
    note(67);
    expect(result()!.clean).toBe(true);
    expect(result()!.accuracy).toBe(1);
    expect(events.filter((e) => e.type === 'step')).toHaveLength(3);
  });

  it('counts a wrong note, shows help after two tries, and ignores an octave the microphone mistook', () => {
    const f = new Follower(parseScore({ line: 'E4q F4q G4h' }), { mode: 'wait', hintDelayMs: Infinity });
    const { events, result } = run(f);
    note(76); // an octave up: not counted
    expect(events.some((e) => e.type === 'wrong')).toBe(false);
    note(62);
    note(60);
    expect(events.filter((e) => e.type === 'wrong')).toHaveLength(2);
    expect(events.some((e) => e.type === 'hint')).toBe(true);
    note(64);
    vi.advanceTimersByTime(400);
    note(65);
    vi.advanceTimersByTime(400);
    note(67);
    expect(result()!.wrongTries).toBe(2);
    expect(result()!.clean).toBe(false);
    expect(result()!.detail[0].state).toBe('off');
  });

  it('takes a low note named for a harmonic, at once when it is far above and otherwise the second time', () => {
    const f = new Follower(parseScore({ line: 'G2q A2q D3q' }), { mode: 'wait', hintDelayMs: Infinity });
    const { events, result } = run(f);
    note(71); // two octaves and a third above the low G: its fifth harmonic
    expect(f.steps[0].notes[0].midi).toBe(43);
    expect(events.filter((e) => e.type === 'step')).toHaveLength(2);
    vi.advanceTimersByTime(400);
    note(64); // a twelfth and more above the open A string, where the thin E string is
    expect(events.filter((e) => e.type === 'step')).toHaveLength(2);
    vi.advanceTimersByTime(900);
    note(64);
    expect(events.filter((e) => e.type === 'step')).toHaveLength(3);
    vi.advanceTimersByTime(400);
    note(50);
    expect(events.some((e) => e.type === 'wrong')).toBe(false);
    expect(result()!.clean).toBe(true);
  });

  it('does not wait for a high note that sounds inside the bass note played with it', () => {
    // The low E string and the thin one together: the ear can name the low note and its octave, never the high one.
    const f = new Follower(parseScore({ line: 'E2+E4q@6+1 G3q' }), { mode: 'wait', hintDelayMs: Infinity });
    const { events } = run(f);
    note(40);
    note(52);
    strike(chroma([4]));
    expect(events.filter((e) => e.type === 'step')).toHaveLength(1);
    vi.advanceTimersByTime(500);
    expect(events.filter((e) => e.type === 'step')).toHaveLength(2);
    expect(events.some((e) => e.type === 'wrong' || e.type === 'unclear' || e.type === 'given')).toBe(false);
    f.stop();
  });

  it('goes on after a few tries at two notes when only one of them is ever heard', () => {
    const f = new Follower(parseScore({ line: 'C3+E4q@5+1 G3q' }), { mode: 'wait', hintDelayMs: Infinity, hintAfterWrong: 99, giveAfter: 3 });
    const { events } = run(f);
    for (let i = 0; i < 3; i++) {
      expect(events.some((e) => e.type === 'given')).toBe(false);
      note(48);
      strike(chroma([0]));
      vi.advanceTimersByTime(900);
    }
    expect(events.filter((e) => e.type === 'given')).toHaveLength(1);
    expect(events.some((e) => e.type === 'wrong' || e.type === 'unclear')).toBe(false);
    f.stop();
  });

  it('takes a chord that was played as the microphone was coming back, and says nothing of a wrong one', () => {
    const f = new Follower(parseScore({ chart: 'G | D', strum: 'D.D.D.D.' }), { mode: 'wait', hintDelayMs: Infinity });
    const { events, result } = run(f);
    ringing(of('Am'));
    ringing([]);
    expect(events.filter((e) => e.type === 'step')).toHaveLength(1);
    expect(events.some((e) => e.type === 'wrong' || e.type === 'unclear')).toBe(false);
    ringing(of('G'));
    expect(events.filter((e) => e.type === 'step')).toHaveLength(2);
    // The chord just left rings on. It is not the next one played wrong.
    vi.advanceTimersByTime(300);
    ringing(of('G'));
    expect(events.some((e) => e.type === 'wrong' || e.type === 'unclear')).toBe(false);
    vi.advanceTimersByTime(300);
    strike(of('D'));
    expect(result()!.clean).toBe(true);
    expect(result()!.chordsRight).toBe(1);
  });

  it('takes notes that were played as the microphone was coming back when all of them are there', () => {
    const f = new Follower(parseScore({ line: 'C3+E4q@5+1 G3q' }), { mode: 'wait', hintDelayMs: Infinity });
    const { events, result } = run(f);
    ringing(chroma([0]), [48]);
    expect(events.filter((e) => e.type === 'step')).toHaveLength(1);
    ringing(chroma([0, 4]), [48, 64]);
    expect(events.filter((e) => e.type === 'step')).toHaveLength(2);
    vi.advanceTimersByTime(400);
    note(55);
    expect(result()!.clean).toBe(true);
  });

  it('says a string did not ring when a pluck brings no note', () => {
    const f = new Follower(parseScore({ line: 'B3q G3q' }), { mode: 'wait', hintDelayMs: Infinity });
    const { events } = run(f);
    strike([], guitar.now());
    vi.advanceTimersByTime(400);
    expect(events.some((e) => e.type === 'unclear')).toBe(true);
    // A pluck whose note was heard is not unclear.
    const before = events.filter((e) => e.type === 'unclear').length;
    const t = guitar.now();
    note(59, t);
    strike(chroma([11]), t);
    vi.advanceTimersByTime(400);
    expect(events.filter((e) => e.type === 'unclear').length).toBe(before);
    f.stop();
  });

  it('takes a strum of the right chord, and names the chord when it was the last one', () => {
    const f = new Follower(parseScore({ chart: 'G | C | G', strum: 'D.D.D.D.' }), { mode: 'wait', hintDelayMs: Infinity });
    const { events, result } = run(f);
    // One strum for each new chord.
    expect(f.steps.map((s) => s.strum!.chord)).toEqual(['G', 'C', 'G']);
    strike(of('G'));
    vi.advanceTimersByTime(1500);
    strike(of('G'));
    const wrong = events.find((e) => e.type === 'wrong') as { heard?: string } | undefined;
    expect(wrong?.heard).toBe('G');
    vi.advanceTimersByTime(800);
    strike(of('C'));
    vi.advanceTimersByTime(900);
    strike(of('G'));
    const r = result()!;
    expect(r.wrongTries).toBe(1);
    expect(r.changes.map((c) => `${c.from}-${c.to}`)).toEqual(['G-C', 'C-G']);
    expect(r.changes[0].seconds).toBeGreaterThan(2);
  });

  it('knows a chord strummed again by the whole of its sound, and lets a knock on the guitar be', () => {
    const f = new Follower(parseScore({ chart: 'C | G | D7', strum: 'D.D.D.D.' }), { mode: 'wait', changesOnly: false, hintDelayMs: Infinity, confusers: ['C', 'G', 'D7'] });
    const { events } = run(f);
    const steps = () => events.filter((e) => e.type === 'step').length;
    const heard = (fresh: number[], whole: number[], struck: number) => emitStrike({ time: guitar.now(), strength: 0.6, novelty: 0.3, chroma: fresh, whole, renewed: whole.map((x) => x * struck), source: 'mic' });
    for (let i = 0; i < 4; i++) {
      heard(of('C'), of('C'), 1);
      vi.advanceTimersByTime(500);
    }
    expect(steps()).toBe(5);
    heard(of('G'), of('G'), 1);
    vi.advanceTimersByTime(500);
    // What a G adds to a G that rings on looks like a D7, and it is no D7.
    const overtones = [2, 6, 9].reduce((a, pc) => ((a[pc] += 0.24), a), of('G').map((x) => x * 0.28));
    heard(overtones, of('G'), 0.8);
    vi.advanceTimersByTime(500);
    expect(steps()).toBe(7);
    // A knock: the same sound over the chord as before, and hardly any of it struck afresh.
    heard(overtones, of('G'), 0.1);
    vi.advanceTimersByTime(500);
    expect(steps()).toBe(7);
    expect(events.some((e) => e.type === 'wrong' || e.type === 'unclear')).toBe(false);
    f.stop();
  });

  it('catches the chord just left when it is strummed again, though little of it is new', () => {
    const f = new Follower(parseScore({ chart: 'G | D7', strum: 'D.D.D.D.' }), { mode: 'wait', hintDelayMs: Infinity });
    const { events } = run(f);
    strike(of('G'));
    vi.advanceTimersByTime(600);
    // The G again, while a D7 is asked for. What is new looks like the D7, and all that sounds is a G.
    emitStrike({ time: guitar.now(), strength: 0.6, novelty: 0.3, chroma: of('D7'), whole: of('G'), renewed: of('G').map((x) => x * 0.7), source: 'mic' });
    expect(events.filter((e) => e.type === 'step')).toHaveLength(2);
    expect(events.filter((e) => e.type === 'wrong')).toHaveLength(1);
    f.stop();
  });

  it('calls a dead strum unclear, not wrong', () => {
    const f = new Follower(parseScore({ line: '[Em]w' }), { mode: 'wait', hintDelayMs: Infinity });
    const { events, result } = run(f);
    strike([]);
    expect(events.some((e) => e.type === 'unclear')).toBe(true);
    strike(of('Em'));
    expect(result()!.unclearTries).toBe(1);
    expect(result()!.wrongTries).toBe(0);
  });

  it('accepts a strum when the detector named most of the chord, even if its picture was unclear', () => {
    const f = new Follower(parseScore({ line: '[Em]w' }), { mode: 'wait', hintDelayMs: Infinity });
    const { result } = run(f);
    const t = guitar.now();
    note(40, t);
    note(47, t);
    note(55, t);
    strike(chroma([4, 7, 11, 2, 9], 0.3), t);
    expect(result()!.clean).toBe(true);
  });
});

describe('the follower, with a chord held small and strummed across every string', () => {
  // One finger on the thin string is G, and four strings are strummed. The thick two, open, drown them.
  const heard: Record<number, number> = { 9: 0.36, 4: 0.26, 2: 0.18, 11: 0.1, 7: 0.05 };
  const drowned = Array.from({ length: 12 }, (_, pc) => heard[pc] ?? 0.05 / 7);
  beforeEach(() => setHeld((c) => (['G', 'C', 'Em'].includes(c) ? 'easy' : undefined)));
  afterEach(() => setHeld(null));

  it('takes the chord for right when the finger was heard, and says at the end that the thick strings rang along', () => {
    const f = new Follower(parseScore({ line: '[G]w | [C]w | [G]w | [C]w' }), { mode: 'wait', hintDelayMs: Infinity, confusers: ['Em', 'Am', 'A'] });
    const { result } = run(f);
    for (const finger of [67, 60, 67, 60]) {
      const t = guitar.now();
      note(finger, t);
      note(45, t);
      strike(drowned, t);
      vi.advanceTimersByTime(1500);
    }
    expect(result()).toMatchObject({ wrongTries: 0, unclearTries: 0, across: true });
  });

  it('does not when the finger still held is the one of the chord before', () => {
    const f = new Follower(parseScore({ line: '[G]w | [C]w' }), { mode: 'wait', hintDelayMs: Infinity });
    const { events } = run(f);
    strike(of('G'));
    vi.advanceTimersByTime(1500);
    const t = guitar.now();
    note(67, t);
    note(45, t);
    strike(drowned, t);
    expect(events.some((e) => e.type === 'wrong' || e.type === 'unclear')).toBe(true);
  });

  it('says nothing of it when the strums were as they should be', () => {
    const f = new Follower(parseScore({ line: '[G]w | [C]w | [G]w | [C]w' }), { mode: 'wait', hintDelayMs: Infinity });
    const { result } = run(f);
    for (const c of ['G', 'C', 'G', 'C']) {
      strike(of(c));
      vi.advanceTimersByTime(1500);
    }
    expect(result()).toMatchObject({ clean: true, across: false });
  });
});

describe('the follower, with notes the fretting hand sounds by itself', () => {
  // G open, hammered to A, then the B string open.
  const line = 'G3e@3 ^A3e@3 B3q@2 D4e@2 ^B3e@2 G3q@3';

  it('takes a hammered note when it is heard', () => {
    const f = new Follower(parseScore({ line }), { mode: 'wait', hintDelayMs: Infinity });
    const { events, result } = run(f);
    for (const m of [55, 57, 59, 62, 59, 55]) {
      note(m);
      vi.advanceTimersByTime(500);
    }
    expect(events.some((e) => e.type === 'soft')).toBe(false);
    expect(result()!.clean).toBe(true);
    expect(result()!.totalSteps).toBe(6);
    expect(result()!.slurs).toEqual({ asked: 2, heard: 2 });
  });

  it('goes on without one that is not heard, and never calls it a slip', () => {
    const f = new Follower(parseScore({ line }), { mode: 'wait', hintDelayMs: Infinity });
    const { events, result } = run(f);
    note(55);
    // Its own pluck, reported a moment later with no note named in it, says nothing about the hammered one.
    strike([], guitar.now() + 0.2);
    // Nothing more is heard, and the next note comes. It is taken for what it is.
    vi.advanceTimersByTime(700);
    note(59);
    vi.advanceTimersByTime(500);
    note(62);
    // Plucked again, as another go at the pull. Then silence, and the music moves on by itself.
    vi.advanceTimersByTime(900);
    note(62);
    vi.advanceTimersByTime(1000);
    expect(events.filter((e) => e.type === 'soft')).toHaveLength(1);
    vi.advanceTimersByTime(1000);
    expect(events.filter((e) => e.type === 'soft')).toHaveLength(2);
    note(55);
    const r = result()!;
    expect(r.wrongTries).toBe(0);
    expect(r.unclearTries).toBe(0);
    expect(r.totalSteps).toBe(4);
    expect(r.accuracy).toBe(1);
    expect(r.clean).toBe(true);
    expect(r.slurs).toEqual({ asked: 2, heard: 0 });
  });

  it('still says so when the finger comes down on the wrong fret', () => {
    const f = new Follower(parseScore({ line }), { mode: 'wait', hintDelayMs: Infinity });
    const { events } = run(f);
    note(55);
    vi.advanceTimersByTime(300);
    note(58);
    expect(events.filter((e) => e.type === 'wrong')).toHaveLength(1);
    f.stop();
  });

  it('counts nothing for it with a beat either', () => {
    const f = new Follower(parseScore({ line, tempo: 60 }), { mode: 'tempo', inputDelay: 0, metronome: false });
    const { result } = run(f);
    const due = f.steps.map((_, i) => f.timeOfStep(i));
    for (const [i, m] of [
      [0, 55],
      [2, 59],
      [3, 62],
      [4, 59],
      [5, 55],
    ] as const) {
      vi.advanceTimersByTime(Math.max(0, (due[i] - guitar.now()) * 1000));
      note(m);
    }
    vi.advanceTimersByTime(4000);
    const r = result()!;
    expect(r.missedSteps).toBe(0);
    expect(r.totalSteps).toBe(5);
    expect(r.clean).toBe(true);
    expect(r.slurs).toEqual({ asked: 2, heard: 1 });
  });
});

describe('the follower, with bass notes and brushes in one line', () => {
  // The hand holds G: the low G, a brush over the thin strings, the open D string, and the brush again.
  const line = '{G} G2q [G]q@3+2+1 D3q [G]q@3+2+1';

  it('takes each for what it is, and a string left ringing for no slip', () => {
    const f = new Follower(parseScore({ line }), { mode: 'wait', hintDelayMs: Infinity });
    expect(f.score.kind).toBe('mixed');
    const { events, result } = run(f);
    note(43);
    vi.advanceTimersByTime(600);
    strike(of('G'));
    vi.advanceTimersByTime(800);
    // The strings of the brush ring on, and are named again before the next bass note.
    note(59);
    note(67);
    expect(events.some((e) => e.type === 'wrong')).toBe(false);
    note(50);
    vi.advanceTimersByTime(600);
    strike(of('G'));
    expect(result()!.clean).toBe(true);
    expect(result()!.totalSteps).toBe(4);
  });

  it('does not take the pluck of the bass note, reported late, for the brush after it', () => {
    // The hand holds C and the bass note is its E, which on its own is no C chord.
    const f = new Follower(parseScore({ line: '{C} E3q [C]q@3+2+1 C3q [C]q@3+2+1' }), { mode: 'wait', hintDelayMs: Infinity });
    const { events, result } = run(f);
    for (const midi of [52, 48]) {
      const at = guitar.now();
      vi.advanceTimersByTime(60);
      note(midi, at);
      vi.advanceTimersByTime(140);
      strike(chroma([midi % 12]), at);
      vi.advanceTimersByTime(20);
      // Still the brush that is waited for: it has not been played yet.
      expect(result()).toBe(null);
      expect(events.filter((e) => e.type === 'step')).toHaveLength(midi === 52 ? 2 : 4);
      vi.advanceTimersByTime(500);
      strike(of('C'));
      vi.advanceTimersByTime(600);
    }
    expect(events.some((e) => e.type === 'wrong' || e.type === 'unclear')).toBe(false);
    expect(result()!.clean).toBe(true);
  });

  it('takes a bass note that is felt under the ringing strings, though nobody could name it', () => {
    const f = new Follower(parseScore({ line }), { mode: 'wait', hintDelayMs: Infinity });
    const { events } = run(f);
    note(43);
    vi.advanceTimersByTime(600);
    strike(of('G'));
    vi.advanceTimersByTime(700);
    strike(chroma([2, 7, 11]));
    vi.advanceTimersByTime(500);
    expect(events.filter((e) => e.type === 'step')).toHaveLength(4);
    expect(events.some((e) => e.type === 'unclear')).toBe(false);
    f.stop();
  });

  it('still hears a bass note that is not the one asked for', () => {
    const f = new Follower(parseScore({ line }), { mode: 'wait', hintDelayMs: Infinity });
    const { events } = run(f);
    note(45);
    expect(events.filter((e) => e.type === 'wrong')).toHaveLength(1);
    f.stop();
  });

  it('keeps time with both, the pluck of a bass note and the brush after it', () => {
    const f = new Follower(parseScore({ line, tempo: 72 }), { mode: 'tempo', inputDelay: 0, metronome: false });
    const { result } = run(f);
    const due = f.steps.map((_, i) => f.timeOfStep(i));
    due.forEach((t, i) => {
      vi.advanceTimersByTime(Math.max(0, (t - guitar.now()) * 1000));
      if (i % 2 === 0) {
        strike(chroma([f.steps[i].notes[0].midi % 12]));
        note(f.steps[i].notes[0].midi);
      } else strike(of('G'));
    });
    vi.advanceTimersByTime(4000);
    const r = result()!;
    expect(r.missedSteps).toBe(0);
    expect(r.extraStrikes).toBe(0);
    expect(r.wrongTries).toBe(0);
    expect(r.chordsRight).toBe(1);
    expect(r.onTime).toBe(1);
  });
});

describe('the follower, never leaving a learner stranded', () => {
  it('lets a chord go after three tries that were not heard as right, and marks it as not quite', () => {
    const f = new Follower(parseScore({ chart: 'G | C', strum: 'D.......' }), { mode: 'wait', hintDelayMs: Infinity, hintAfterWrong: 99, giveAfter: 3 });
    const { events, result } = run(f);
    strike(of('G'));
    vi.advanceTimersByTime(500);
    // C, played, but heard as unclear each time.
    for (let i = 0; i < 3; i++) {
      strike(chroma([1, 6, 10]));
      vi.advanceTimersByTime(500);
    }
    expect(events.some((e) => e.type === 'given' && e.index === 1)).toBe(true);
    const r = result()!;
    expect(r.detail[1].state).toBe('off');
    expect(r.clean).toBe(false);
  });
});

describe('the follower, with a beat', () => {
  function playAll(f: Follower, chords: (i: number) => number[] | null, offset = 0) {
    for (let i = 0; i < f.steps.length; i++) {
      const due = f.timeOfStep(i) + offset;
      vi.advanceTimersByTime(Math.max(0, (due - guitar.now()) * 1000));
      const c = chords(i);
      if (c) strike(c, due);
    }
    vi.advanceTimersByTime(3000);
  }

  it('times every strum and judges the chords', () => {
    const score = parseScore({ chart: 'G | C', strum: 'D.D.D.D.', tempo: 80 });
    const f = new Follower(score, { mode: 'tempo', inputDelay: 0, metronome: false });
    const { result } = run(f);
    playAll(f, (i) => of(f.steps[i].strum!.chord));
    const r = result()!;
    expect(r.accuracy).toBe(1);
    expect(r.onTime).toBe(1);
    expect(r.chordsRight).toBe(1);
    // Two beats at 80 for the change, since the last strum of the G may be let go.
    expect(r.changes).toEqual([{ from: 'G', to: 'C', measure: 1, state: 'ok', room: 1.5 }]);
  });

  it('lets the last strum before a change go, to make room to move, and counts nothing against it', () => {
    const score = parseScore({ chart: 'G | C | G', strum: 'D.D.D.D.', tempo: 80 });
    const f = new Follower(score, { mode: 'tempo', inputDelay: 0, metronome: false });
    const { events, result } = run(f);
    // The fourth beat of the first two bars is left out.
    playAll(f, (i) => (i === 3 || i === 7 ? null : of(f.steps[i].strum!.chord)));
    const r = result()!;
    expect(r.accuracy).toBe(1);
    expect(r.missedSteps).toBe(0);
    expect(r.totalSteps).toBe(10);
    expect(r.clean).toBe(true);
    expect(r.detail.filter((d) => d.state === 'lifted').map((d) => d.index)).toEqual([3, 7]);
    expect(events.some((e) => e.type === 'mark' && e.state === 'bad')).toBe(false);
    // The last bar leads nowhere, so all of it is asked for.
    expect(r.perMeasure.map((m) => m.steps)).toEqual([3, 3, 4]);
  });

  it('tells a strum that did not ring from one that was late', () => {
    const score = parseScore({ chart: 'G | G | G', strum: 'D...', tempo: 80, time: [2, 4] });
    const f = new Follower(score, { mode: 'tempo', inputDelay: 0, metronome: false });
    const { events, result } = run(f);
    for (let i = 0; i < f.steps.length; i++) {
      const due = f.timeOfStep(i) + (i === 2 ? 0.2 : 0);
      vi.advanceTimersByTime(Math.max(0, (due - guitar.now()) * 1000));
      strike(i === 1 ? chroma([1, 6, 10]) : of('G'), due);
    }
    vi.advanceTimersByTime(3000);
    const r = result()!;
    // Both are marked the same as they are played. Only one of them was a matter of time.
    expect(events.flatMap((e) => (e.type === 'mark' ? [e.state] : []))).toEqual(['ok', 'warn', 'warn']);
    expect(r.detail.map((d) => d.state)).toEqual(['ok', 'ok', 'off']);
    expect(r.detail.map((d) => d.unclear ?? false)).toEqual([false, true, false]);
  });

  it('still misses a strum left out anywhere else', () => {
    const score = parseScore({ chart: 'G | C', strum: 'D.D.D.D.', tempo: 80 });
    const f = new Follower(score, { mode: 'tempo', inputDelay: 0, metronome: false });
    const { result } = run(f);
    playAll(f, (i) => (i === 4 ? null : of(f.steps[i].strum!.chord)));
    const r = result()!;
    expect(r.missedSteps).toBe(1);
    expect(r.changes[0].state).toBe('late');
  });

  it('leaves the strums with stopped strings alone, whether they are played or not', () => {
    const score = parseScore({ chart: 'Em | Em', strum: 'D.x.D.x.', tempo: 80 });
    expect(score.steps).toHaveLength(4);
    expect(score.chucks).toHaveLength(4);
    const f = new Follower(score, { mode: 'tempo', inputDelay: 0, metronome: false });
    const { events, result } = run(f);
    const beat = 60 / 80;
    const first = f.timeOfStep(0);
    for (let i = 0; i < 8; i++) {
      const at = first + i * beat;
      vi.advanceTimersByTime(Math.max(0, (at - guitar.now()) * 1000));
      // The last one is left out.
      if (i < 7) strike(i % 2 === 0 ? of('Em') : []);
    }
    vi.advanceTimersByTime(4000);
    const r = result()!;
    expect(r.extraStrikes).toBe(0);
    expect(r.deadStrikes).toBe(0);
    expect(r.missedSteps).toBe(0);
    expect(events.some((e) => e.type === 'wrong')).toBe(false);
  });

  it('asks for one strum a bar, and leaves what is played in between alone', () => {
    const score = parseScore({ chart: 'G | C | D . G . | G', strum: 'bar', tempo: 80 });
    const f = new Follower(score, { mode: 'tempo', inputDelay: 0, metronome: false, spare: true });
    // One strum for each chord as it comes, and one at the start of every bar.
    expect(f.steps.map((s) => `${s.start}${s.strum!.chord}`)).toEqual(['0G', '4C', '8D', '10G', '12G']);
    const { result } = run(f);
    playAll(f, (i) => of(f.steps[i].strum!.chord));
    // A learner who strums the other beats too is doing more than was asked.
    for (const beat of [1, 2, 3, 5, 6]) setTimeout(() => strike(of(beat < 4 ? 'G' : 'C')), (f.timeOfStep(0) + (beat * 60) / 80 - guitar.now()) * 1000);
    vi.advanceTimersByTime(20000);
    const r = result()!;
    expect(r.accuracy).toBe(1);
    expect(r.extraStrikes).toBe(0);
    expect(r.spareStrikes).toBe(5);
    expect(r.clean).toBe(true);
    expect(r.changes.map((c) => c.room)).toEqual([3, 3, 1.5]);
  });

  it('finds the change that comes late: still on the old chord at the first strum', () => {
    const score = parseScore({ chart: 'G | C | G | C | G', strum: 'D.D.D.D.', tempo: 90 });
    const f = new Follower(score, { mode: 'tempo', inputDelay: 0, metronome: false });
    const { result } = run(f);
    playAll(f, (i) => {
      const step = f.steps[i];
      const first = i > 0 && f.steps[i - 1].strum!.chord !== step.strum!.chord;
      // Every move to C is late: the first strum of each C measure is still G.
      return first && step.strum!.chord === 'C' ? of('G') : of(step.strum!.chord);
    });
    const r = result()!;
    expect(r.changes.filter((c) => c.to === 'C').every((c) => c.state === 'late')).toBe(true);
    expect(hardestChange(r)).toEqual({ from: 'G', to: 'C', times: 2 });
  });

  it('takes the bass note of a waltz pattern as a strike on its beat, not an extra strum', () => {
    const score = parseScore({ chart: 'A | D', strum: 'B.D.D.', time: [3, 4], tempo: 84 });
    const f = new Follower(score, { mode: 'tempo', inputDelay: 0, metronome: false });
    const { result } = run(f);
    expect(f.steps.some((s) => s.strum === null)).toBe(true);
    playAll(f, (i) => {
      const step = f.steps[i];
      // A plucked bass note is heard as its own note of the scale.
      return step.strum ? of(step.strum.chord) : chroma([step.notes[0].midi % 12]);
    });
    const r = result()!;
    expect(r.extraStrikes).toBe(0);
    expect(r.missedSteps).toBe(0);
    expect(r.accuracy).toBe(1);
  });

  it('takes a waltz bass note that was only named, and does not count its strike twice', () => {
    const score = parseScore({ chart: 'A | D', strum: 'B.D.D.', time: [3, 4], tempo: 84 });
    const f = new Follower(score, { mode: 'tempo', inputDelay: 0, metronome: false });
    const { result } = run(f);
    for (let i = 0; i < f.steps.length; i++) {
      const step = f.steps[i];
      const due = f.timeOfStep(i);
      vi.advanceTimersByTime(Math.max(0, (due - guitar.now()) * 1000));
      if (step.strum) strike(of(step.strum.chord), due);
      else if (i === 0) note(step.notes[0].midi, due); // named, with no strike
      else {
        note(step.notes[0].midi, due); // named first, then the same sound as a strike
        strike(chroma([step.notes[0].midi % 12]), due);
      }
    }
    vi.advanceTimersByTime(3000);
    const r = result()!;
    expect(r.missedSteps).toBe(0);
    expect(r.extraStrikes).toBe(0);
    expect(r.accuracy).toBe(1);
  });

  it('names the chord just left on a close call, but asks more of other chords', () => {
    // E minor, played, but the strum fits E7 a little better: E, G and B against E, G sharp, B and D.
    const close = new Array(12).fill(0.1 / 7);
    close[4] = 0.3;
    close[7] = 0.12;
    close[11] = 0.3;
    close[8] = 0.1;
    close[2] = 0.08;
    const judgeSecond = (chart: string, confusers: string[]) => {
      const score = parseScore({ chart, strum: 'D.......', tempo: 80 });
      const f = new Follower(score, { mode: 'tempo', inputDelay: 0, metronome: false, confusers });
      const { events } = run(f);
      playAll(f, (i) => (i === 0 ? of(f.steps[0].strum!.chord) : close));
      return events.some((e) => e.type === 'wrong' && e.index === 1);
    };
    // Coming from E7, the likely slip is to stay on it, and a close call names it.
    expect(judgeSecond('E7 | Em', [])).toBe(true);
    // E7 only as one of the chords a learner knows: a close call is not enough.
    expect(judgeSecond('G | Em', ['E7'])).toBe(false);
  });

  it('judges the chord on down strums, and times the up strums', () => {
    const score = parseScore({ chart: 'G | G', strum: 'D.DUD.DU', tempo: 80 });
    const f = new Follower(score, { mode: 'tempo', inputDelay: 0, metronome: false, confusers: ['D'] });
    const { events, result } = run(f);
    // Every up strum catches only the top strings, and sounds unclear.
    playAll(f, (i) => (f.steps[i].strum!.dir === 'up' ? of('D') : of('G')));
    expect(events.some((e) => e.type === 'wrong')).toBe(false);
    expect(result()!.accuracy).toBe(1);
  });

  it('in picked music, does not count a ringing string or a harmonic as a wrong note, and takes a pluck on time for a note not made out', () => {
    const score = parseScore({ line: 'G3e B3e G4e B3e G3e B3e G4e B3e', tempo: 70 });
    const f = new Follower(score, { mode: 'tempo', inputDelay: 0, metronome: false });
    const { events, result } = run(f);
    for (let i = 0; i < f.steps.length; i++) {
      const due = f.timeOfStep(i);
      vi.advanceTimersByTime(Math.max(0, (due - guitar.now()) * 1000));
      const midi = f.steps[i].notes[0].midi;
      if (i === 5) {
        // A pluck on time whose note the detector could not make out.
        strike(chroma([]), due);
        continue;
      }
      note(midi, due);
      strike(chroma([midi % 12]), due);
      // Its octave, named as well, and the string before it, named again.
      note(midi + 12, due + 0.01);
      if (i > 0) note(f.steps[i - 1].notes[0].midi, due + 0.05);
    }
    vi.advanceTimersByTime(3000);
    expect(events.some((e) => e.type === 'wrong')).toBe(false);
    const r = result()!;
    expect(r.missedSteps).toBe(0);
    expect(r.detail[5].state).not.toBe('missed');
  });

  it('in a bass line, calls no slip a name that is a harmonic of the note due, and lets its pluck stand in', () => {
    const f = new Follower(parseScore({ line: 'E2q G2q A2q B2q', tempo: 70 }), { mode: 'tempo', inputDelay: 0, metronome: false });
    const { events, result } = run(f);
    for (let i = 0; i < f.steps.length; i++) {
      const due = f.timeOfStep(i);
      vi.advanceTimersByTime(Math.max(0, (due - guitar.now()) * 1000));
      const midi = f.steps[i].notes[0].midi;
      note(i === 1 ? midi + 28 : i === 2 ? midi - 12 : midi, due);
      strike(chroma([midi % 12]), due);
    }
    vi.advanceTimersByTime(3000);
    expect(events.some((e) => e.type === 'wrong')).toBe(false);
    expect(result()!.missedSteps).toBe(0);
    expect(result()!.stoodIn).toBe(2);
  });

  it('still calls another note a slip in a bass line', () => {
    const f = new Follower(parseScore({ line: 'E2q G2q A2q B2q', tempo: 70 }), { mode: 'tempo', inputDelay: 0, metronome: false });
    const { events } = run(f);
    for (let i = 0; i < f.steps.length; i++) {
      const due = f.timeOfStep(i);
      vi.advanceTimersByTime(Math.max(0, (due - guitar.now()) * 1000));
      const midi = f.steps[i].notes[0].midi + (i === 2 ? 3 : 0);
      note(midi, due);
      strike(chroma([midi % 12]), due);
    }
    vi.advanceTimersByTime(3000);
    expect(events.filter((e) => e.type === 'wrong')).toHaveLength(1);
  });

  it('counts missed and extra strums, and lateness', () => {
    const score = parseScore({ chart: 'Em | Em', strum: 'D.D.D.D.', tempo: 70 });
    const f = new Follower(score, { mode: 'tempo', inputDelay: 0, metronome: false });
    const { result } = run(f);
    // A sixteenth of a second late is still on the beat at this pace. A sixth of a second is not.
    playAll(f, (i) => (i === 3 ? null : of('Em')), 0.15);
    const r = result()!;
    expect(r.missedSteps).toBe(1);
    expect(r.biasMs).toBeGreaterThan(100);
    expect(r.onTime).toBe(0);
  });

  it('follows single notes with a beat', () => {
    const score = parseScore({ line: 'E4q F4q G4q E4q', tempo: 80 });
    const f = new Follower(score, { mode: 'tempo', inputDelay: 0, metronome: false });
    const { result } = run(f);
    for (let i = 0; i < f.steps.length; i++) {
      const due = f.timeOfStep(i);
      vi.advanceTimersByTime(Math.max(0, (due - guitar.now()) * 1000));
      note(f.steps[i].notes[0].midi, due);
    }
    vi.advanceTimersByTime(2500);
    expect(result()!.accuracy).toBe(1);
  });

  it('does not judge a run where nothing was played', () => {
    const score = parseScore({ chart: 'G | G', strum: 'D.D.D.D.', tempo: 100 });
    const f = new Follower(score, { mode: 'tempo', inputDelay: 0, metronome: false });
    const { result } = run(f);
    vi.advanceTimersByTime(10000);
    expect(notAttempted(result()!)).toBe('nothing');
  });
});
