import { describe, expect, it } from 'vitest';
import { EASY, SHAPES, anchorFingers, chordPitchClasses, easyShape, fingerCount, fingersMoving, fretSpan, hasBookShape, hasShape, parseChord, playedStrings, sayChord, setHeld, shapeFor, shapeMidis, shapesOf } from './chords';
import { ONE_A_BAR, bassStrings, callsFor, changeRoom, changeSteps, changeTip, changesIn, heldAt, isSlurred, liftSteps, makeRoom, movesIn, parseChart, parseScore, sliceScore, strumsIn } from './score';
import { OPEN_MIDI, firstPosition, nearestString, noteName, parseNote, pitchClass } from './theory';

describe('the guitar', () => {
  it('tunes E A D G B E from the thick string to the thin one', () => {
    expect([6, 5, 4, 3, 2, 1].map((s) => noteName(OPEN_MIDI[s as 1]))).toEqual(['E2', 'A2', 'D3', 'G3', 'B3', 'E4']);
  });

  it('places notes in the first position the way a beginner plays them', () => {
    expect(firstPosition(parseNote('C4'))).toEqual({ string: 2, fret: 1 });
    expect(firstPosition(parseNote('B3'))).toEqual({ string: 2, fret: 0 });
    expect(firstPosition(parseNote('G#2'))).toEqual({ string: 6, fret: 4 });
    expect(firstPosition(parseNote('A3'))).toEqual({ string: 3, fret: 2 });
    expect(firstPosition(parseNote('E4'))).toEqual({ string: 1, fret: 0 });
    expect(firstPosition(parseNote('A4'))).toBeNull();
  });

  it('finds the string a tuner is hearing', () => {
    expect(nearestString(82)).toBe(6);
    expect(nearestString(112)).toBe(5);
    expect(nearestString(246)).toBe(2);
    expect(nearestString(330)).toBe(1);
  });
});

describe('chords', () => {
  it('reads chord symbols', () => {
    expect(parseChord('F#m')).toMatchObject({ root: 6, quality: 'm' });
    expect(parseChord('Bb7')).toMatchObject({ root: 10, quality: '7' });
    expect(chordPitchClasses('G/B')).toEqual([7, 11, 2]);
    expect(sayChord('Em')).toBe('E minor');
    expect(sayChord('A7')).toBe('A seven');
    expect(sayChord('F#m')).toBe('F sharp minor');
  });

  it('has every shape sound its own chord and nothing else', () => {
    for (const s of SHAPES) {
      const want = new Set(chordPitchClasses(s.chord));
      const got = new Set(shapeMidis(s).map(pitchClass));
      for (const pc of Array.from(got)) expect(want.has(pc), `${s.chord} ${s.variant ?? ''} sounds a note outside the chord`).toBe(true);
      // Every note of the chord is there, except that a seventh chord may leave out its fifth.
      const optional = new Set<number>();
      if (/7/.test(s.chord)) optional.add(pitchClass(parseChord(s.chord).root + 7));
      for (const pc of Array.from(want)) if (!optional.has(pc)) expect(got.has(pc), `${s.chord} ${s.variant ?? ''} is missing a note`).toBe(true);
    }
  });

  it('gives every fretted string a finger and every open or silent string none', () => {
    for (const s of SHAPES) {
      s.frets.forEach((f, i) => {
        const g = s.fingers[i];
        if (f === null) expect(g, `${s.chord} string ${6 - i}`).toBeNull();
        else if (f === 0) expect(g, `${s.chord} string ${6 - i}`).toBe(0);
        else expect(g !== null && g >= 1 && g <= 4, `${s.chord} string ${6 - i}`).toBe(true);
      });
    }
  });

  it('knows which fingers stay put through a change', () => {
    // From C to Am the first and second fingers stay where they are.
    const keep = anchorFingers(shapeFor('C'), shapeFor('Am'));
    expect(keep.map((k) => k.finger).sort()).toEqual([1, 2]);
    expect(changeTip('C', 'Am')).toMatch(/first and second fingers stay/);
    expect(changeTip('Em', 'E')).toMatch(/second and third fingers stay/);
  });

  it('counts the fingers a change moves, and never none', () => {
    // From Em to E7 one finger comes off and one moves over. From A to D all three move.
    expect(fingersMoving(shapeFor('A'), shapeFor('D'))).toBe(3);
    expect(fingersMoving(shapeFor('G'), shapeFor('C'))).toBe(3);
    expect(fingersMoving(shapeFor('E'), shapeFor('Am'))).toBe(3);
    expect(fingersMoving(shapeFor('Am'), shapeFor('C'))).toBeLessThan(fingersMoving(shapeFor('G'), shapeFor('C')));
    // A finger only lifted off is still a move to be made.
    expect(fingersMoving(shapeFor('A'), shapeFor('A7'))).toBeGreaterThanOrEqual(1);
    for (const a of SHAPES) for (const b of SHAPES) expect(fingersMoving(a, b)).toBeGreaterThanOrEqual(1);
  });

  it('has a small way into the first chords, with fewer fingers and the same places', () => {
    for (const s of EASY) {
      const whole = shapesOf(s.chord)[0];
      const want = new Set(chordPitchClasses(s.chord));
      // The small D, D7 and F leave the thinnest string open.
      if (['D', 'D7', 'F'].includes(s.chord)) want.add(4);
      for (const pc of shapeMidis(s).map(pitchClass)) expect(want.has(pc), `small ${s.chord} sounds a note outside the chord`).toBe(true);
      expect(new Set(shapeMidis(s).map(pitchClass)).size, s.chord).toBeGreaterThanOrEqual(3);
      expect(fingerCount(s), s.chord).toBeLessThanOrEqual(fingerCount(whole));
      expect(s.frets.filter((f) => f !== null && f > 0).length, s.chord).toBeLessThan(whole.frets.filter((f) => f !== null && f > 0).length + (s.chord === 'F' ? 1 : 0));
      // The strings it plays are the thin ones, side by side.
      const strings = playedStrings(s);
      expect(strings[strings.length - 1]).toBe(1);
      expect(strings[0] - strings[strings.length - 1] + 1).toBe(strings.length);
      if (s.chord === 'C7' || s.chord === 'Bm') continue;
      s.frets.forEach((f, i) => {
        if (f !== null && f > 0) expect([whole.frets[i], whole.fingers[i]], `${s.chord} string ${6 - i}`).toEqual([f, s.fingers[i]]);
      });
    }
    // The four chords under most songs, with one finger each and two for D.
    expect(['G', 'C', 'Em', 'D'].map((c) => fingerCount(easyShape(c)!))).toEqual([1, 1, 1, 2]);
  });

  it('knows a way to hold every chord there is', () => {
    const roots = ['C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#', 'Ab', 'A', 'A#', 'Bb', 'B'];
    for (const root of roots) {
      for (const q of ['', 'm', '7', 'm7', 'maj7', 'sus4', 'sus2', '6', '5', 'dim']) {
        const chord = root + q;
        const list = shapesOf(chord).filter((s) => s.variant !== 'easy');
        expect(list.length, chord).toBeGreaterThan(0);
        for (const s of list) {
          const where = `${chord} ${s.variant ?? ''}`;
          expect(s.chord).toBe(chord);
          const want = new Set(chordPitchClasses(chord));
          const got = new Set(shapeMidis(s).map(pitchClass));
          for (const pc of Array.from(got)) expect(want.has(pc), `${where} sounds a note outside the chord`).toBe(true);
          const fifth = pitchClass(parseChord(chord).root + 7);
          for (const pc of Array.from(want)) if (pc !== fifth || q === '' || q === 'm' || q === '5') expect(got.has(pc), `${where} is missing a note`).toBe(true);
          // A hand can hold it: four frets at most, low on the neck, and a finger in one fret only.
          const { low, high } = fretSpan(s);
          expect(high - low, where).toBeLessThanOrEqual(3);
          // Only a shape asked for by name goes higher than the ninth fret, and then by one.
          expect(high, where).toBeLessThanOrEqual(s.variant?.startsWith('barre') ? 10 : 9);
          const at = new Map<number, number>();
          s.fingers.forEach((g, i) => {
            const f = s.frets[i];
            expect(f === null ? g === null : f === 0 ? g === 0 : g !== null && g >= 1 && g <= 4, where).toBe(true);
            if (!g) return;
            if (at.has(g)) {
              expect(at.get(g), `${where} finger ${g} is in two frets`).toBe(f);
              expect(s.barre && s.barre.finger === g && s.barre.fret === f, `${where} finger ${g} lies across strings with no barre drawn`).toBe(true);
            }
            at.set(g, f!);
          });
          // The first finger never stands above the others.
          const first = at.get(1);
          if (first !== undefined) at.forEach((f, g) => g !== 1 && expect(f, `${where} finger ${g}`).toBeGreaterThanOrEqual(first));
        }
      }
    }
    for (const chord of ['Am/G', 'C/B', 'Em/D', 'Csus2', 'Csus4', 'Gsus4', 'D/F#', 'Bm7', 'Esus4', 'Emaj7']) {
      const s = shapeFor(chord);
      const want = new Set(chordPitchClasses(chord));
      expect(want.has(pitchClass(shapeMidis(s)[0])), chord).toBe(true);
      for (const m of shapeMidis(s)) expect(want.has(pitchClass(m)), `${chord} sounds a note outside the chord`).toBe(true);
    }
    expect(shapeFor('Bb').frets).toEqual([null, null, 3, 3, 3, 1]);
    expect(shapeFor('Bb', 'full').frets).toEqual([null, 1, 3, 3, 3, 1]);
    expect(shapeFor('Gbm').frets).toEqual(shapeFor('F#m').frets);
    expect(shapeFor('C#m')).toBe(shapeFor('C#m'));
    expect(hasShape('Zz')).toBe(false);
    expect(hasBookShape('C#m')).toBe(false);
    expect(hasBookShape('Gbm')).toBe(true);
  });

  it('holds a chord the way the learner does, unless a way is named', () => {
    setHeld((c) => (c === 'G' || c === 'D' ? 'easy' : undefined));
    try {
      expect(shapeFor('G').frets).toEqual([null, null, 0, 0, 0, 3]);
      expect(shapeFor('G', 'whole').frets).toEqual([3, 2, 0, 0, 0, 3]);
      expect(shapeFor('C').frets).toEqual([null, 3, 2, 0, 1, 0]);
      expect(fingersMoving(shapeFor('D'), shapeFor('G'))).toBe(1);
    } finally {
      setHeld(null);
    }
    expect(shapeFor('G').frets).toEqual([3, 2, 0, 0, 0, 3]);
  });

  it('picks bass notes for a boom chick pattern', () => {
    expect(bassStrings(shapeFor('G'), 'G')).toEqual({ root: 6, alt: 4 });
    expect(bassStrings(shapeFor('C'), 'C')).toEqual({ root: 5, alt: 4 });
    // The open A string is no part of a strummed D, and the best second bass note there is for one.
    expect(bassStrings(shapeFor('D'), 'D')).toEqual({ root: 4, alt: 5 });
    expect(bassStrings(shapeFor('D7'), 'D7')).toEqual({ root: 4, alt: 5 });
    // A chord written over another bass note has that one in the bass.
    expect(bassStrings(shapeFor('G/B'), 'G/B').root).toBe(5);
    // The small chords have only thin strings, and the lowest of them will do. The bass player has the rest.
    for (const s of EASY) expect(bassStrings(s, s.chord), s.chord).toEqual({ root: playedStrings(s)[0], alt: playedStrings(s)[1] });
    expect(bassStrings(shapeFor('E'), 'E')).toEqual({ root: 6, alt: 5 });
    expect(bassStrings(shapeFor('A'), 'A')).toEqual({ root: 5, alt: 4 });
  });
});

describe('the notation', () => {
  it('reads a line of single notes in the first position, with strings and fingers when given', () => {
    const s = parseScore({ line: 'E4q F4q G4h | B3q C4q:1 D4h@2', tempo: 90 });
    expect(s.kind).toBe('notes');
    expect(s.measureCount).toBe(2);
    expect(s.steps).toHaveLength(6);
    const places = s.steps.map((st) => `${st.notes[0].place.string}:${st.notes[0].place.fret}`);
    expect(places).toEqual(['1:0', '1:1', '1:3', '2:0', '2:1', '2:3']);
    expect(s.steps[4].notes[0].finger).toBe(1);
  });

  it('puts a note on the string asked for', () => {
    const s = parseScore({ line: 'E4q@2 B3q@3 G3h' });
    expect(s.steps[0].notes[0].place).toEqual({ string: 2, fret: 5 });
    expect(s.steps[1].notes[0].place).toEqual({ string: 3, fret: 4 });
  });

  it('reads strums and rests in a line', () => {
    const s = parseScore({ line: '[Em]q [Em]q [Em]eu [Em]e rq' });
    expect(s.kind).toBe('strum');
    expect(s.steps.map((st) => st.strum?.dir)).toEqual(['down', 'down', 'up', 'down']);
    // A down strum of E minor sounds all six strings. An up strum catches the top four.
    expect(s.steps[0].strum?.midis).toHaveLength(6);
    expect(s.steps[2].strum?.strings).toEqual([1, 2, 3, 4]);
  });

  it('checks that measures add up', () => {
    expect(() => parseScore({ line: 'E4q F4q | G4h' })).toThrow(/Measure 1 has 2 beats/);
    expect(() => parseScore({ line: 'E4q F4q G4q', pickup: 3 })).not.toThrow();
    expect(() => parseScore({ line: '[Zz]q' })).toThrow();
  });

  it('reads a chart of chords per beat', () => {
    const bars = parseChart('G . . . | C . G . | D | Em D', [4, 4]);
    expect(bars[0]).toEqual([{ symbol: 'G', beats: 4 }]);
    expect(bars[1]).toEqual([
      { symbol: 'C', beats: 2 },
      { symbol: 'G', beats: 2 },
    ]);
    expect(bars[2]).toEqual([{ symbol: 'D', beats: 4 }]);
    expect(bars[3]).toEqual([
      { symbol: 'Em', beats: 2 },
      { symbol: 'D', beats: 2 },
    ]);
    expect(parseChart('Am | C', [6, 8])).toHaveLength(2);
    expect(() => parseChart('G . .', [4, 4])).toThrow();
  });

  it('turns a chart and a strum pattern into strums on the right beats', () => {
    const s = parseScore({ chart: 'G | C . G .', strum: 'D.DU.UDU', time: [4, 4], tempo: 80 });
    expect(s.kind).toBe('strum');
    const starts = s.steps.map((st) => st.start);
    expect(starts.slice(0, 6)).toEqual([0, 1, 1.5, 2.5, 3, 3.5]);
    // The chord changes halfway through the second measure.
    const second = s.steps.filter((st) => st.measure === 1).map((st) => st.strum!.chord);
    expect(second).toEqual(['C', 'C', 'C', 'G', 'G', 'G']);
    expect(s.chords.map((c) => c.symbol)).toEqual(['G', 'C', 'G']);
  });

  it('plays bass notes and strums in a waltz pattern', () => {
    const s = parseScore({ chart: 'G | D7', strum: 'B.D.D.', time: [3, 4], tempo: 100 });
    expect(s.steps[0].notes[0].midi).toBe(parseNote('G2'));
    expect(s.steps[1].strum?.chord).toBe('G');
    expect(s.steps[3].notes[0].midi).toBe(parseNote('D3'));
  });

  it('turns a picking pattern into notes on the chord strings', () => {
    const s = parseScore({ chart: 'Am | C', pick: 'p 3 2 1 2 3', time: [6, 8], tempo: 80 });
    expect(s.kind).toBe('pick');
    const first = s.steps.filter((st) => st.measure === 0).map((st) => st.notes[0].place.string);
    expect(first).toEqual([5, 3, 2, 1, 2, 3]);
    expect(s.steps[0].notes[0].midi).toBe(parseNote('A2'));
    expect(s.steps[6].notes[0].midi).toBe(parseNote('C3'));
  });

  it('lists chord changes and gives one step per change', () => {
    const s = parseScore({ chart: 'G | G | C | G . D . | G', strum: 'D.D.D.D.' });
    expect(changesIn(s)).toEqual([
      { from: 'G', to: 'C', count: 1 },
      { from: 'C', to: 'G', count: 1 },
      { from: 'G', to: 'D', count: 1 },
      { from: 'D', to: 'G', count: 1 },
    ]);
    expect(changeSteps(s).map((st) => st.strum!.chord)).toEqual(['G', 'C', 'G', 'D', 'G']);
  });

  it('slices measures out as a score of their own', () => {
    const s = parseScore({ chart: 'G | C | D | G', strum: 'D.D.D.D.' });
    const part = sliceScore(s, 1, 2);
    expect(part.measureCount).toBe(2);
    expect(part.measureOffset).toBe(1);
    expect(part.steps[0].start).toBe(0);
    expect(part.chords.map((c) => c.symbol)).toEqual(['C', 'D']);
  });
});

describe('notes the fretting hand sounds, and strums with the strings stopped', () => {
  const line = (l: string) => parseScore({ line: l, time: [4, 4] });
  const slurs = (l: string) => line(l).events.map((e) => (e.kind === 'note' ? (e.slur ?? null) : null));

  it('hammers on to a higher note, pulls off to a lower one, and slides to either', () => {
    expect(slurs('G3q@3 ^A3q@3 ^G3q@3 rq')).toEqual([null, 'hammer', 'pull']);
    expect(slurs('A3q@3 /B3q@3 /A3q@3 rq')).toEqual([null, 'slide', 'slide']);
    const s = line('G3q@3 ^A3q@3 ^G3q@3 rq');
    expect(s.steps.map(isSlurred)).toEqual([false, true, true]);
  });

  it('needs a note just before it on the same string to come out of', () => {
    // Another string, the same note, a rest between, and nothing before at all.
    for (const l of ['G3q@3 ^C4q@2 rh', 'A3q@3 ^A3q@3 rh', 'G3q@3 rq ^A3q@3 rq', '^A3q@3 rh.']) expect(() => line(l), l).toThrow(/no other note just before/);
    for (const l of ['^rq rh.', '^[G]q rh.']) expect(() => line(l), l).toThrow(/Only a note can be slurred|Bad token/);
  });

  it('comes out of a note held over from the bar before', () => {
    const s = line('rh. G3q@3~ | G3e@3 ^A3e@3 rh.');
    expect(s.events.map((e) => (e.kind === 'note' ? (e.slur ?? null) : null))).toEqual([null, null, 'hammer']);
  });

  it('is struck like any other note when a passage begins with it', () => {
    const s = line('rh. G3q@3 | ^A3q@3 ^G3q@3 rh');
    const cut = sliceScore(s, 1, 1);
    expect(cut.steps.map(isSlurred)).toEqual([false, true]);
    // The music it was cut from is left as it was.
    expect(s.steps.map(isSlurred)).toEqual([false, true, true]);
  });

  it('keeps strums with the strings stopped apart from the ones that are asked for', () => {
    const s = parseScore({ chart: 'G | Em', time: [4, 4], strum: 'D.x.D.x.' });
    expect(s.steps.map((st) => st.start)).toEqual([0, 2, 4, 6]);
    expect(s.chucks?.map((c) => c.start)).toEqual([1, 3, 5, 7]);
    expect(s.chucks?.map((c) => c.chord)).toEqual(['G', 'G', 'Em', 'Em']);
    expect(sliceScore(s, 1, 1).chucks?.map((c) => c.start)).toEqual([1, 3]);
    expect(parseScore({ chart: 'G', time: [4, 4], strum: 'D.D.D.D.' }).chucks).toBeUndefined();
  });

  it('gives a moving hand its time before a change, knocks and all', () => {
    const s = parseScore({ chart: 'G | Em | Em', time: [4, 4], strum: 'D.x.D.x.' });
    const one = makeRoom(s, () => 1.5);
    expect(one.steps.map((st) => st.start)).toEqual([0, 2, 4, 6, 8, 10]);
    expect(one.chucks?.map((c) => c.start)).toEqual([1, 5, 7, 9, 11]);
    const two = makeRoom(s, () => 2.5);
    expect(two.steps.map((st) => st.start)).toEqual([0, 2, 4, 6, 8, 10]);
    const wide = makeRoom(parseScore({ chart: 'G | Em', time: [4, 4], strum: 'D.xDD.x.' }), () => 2);
    expect(wide.steps.map((st) => st.start)).toEqual([0, 1.5, 2, 4, 5.5, 6]);
    expect(wide.moves).toEqual([3]);
    expect(movesIn(one, 0).get(6)).toBe('Em');
  });
});

describe('holding a chord while its strings are played', () => {
  it('picks from the whole chord, also where the learner still strums the small one', () => {
    const src = { chart: 'G | C', pick: 'p 3 2 3 1 3 2 3' };
    const usual = parseScore(src);
    setHeld(() => 'easy');
    try {
      const small = parseScore(src);
      expect(small.steps.map((s) => s.notes[0].place)).toEqual(usual.steps.map((s) => s.notes[0].place));
      expect(small.steps[0].notes[0].place.string).toBe(6);
      expect(small.steps[8].notes[0].place.string).toBe(5);
      // Strummed, it is the chord as they hold it.
      expect(parseScore({ chart: 'G', strum: 'D.......' }).steps[0].strum?.strings).toEqual([4, 3, 2, 1]);
    } finally {
      setHeld(null);
    }
  });

  it('says in a line what the hand holds, bar by bar, whatever is plucked', () => {
    const s = parseScore({ line: '{C} C3q@5 [C]q@3+2+1 E3q@4 [C]q@3+2+1 | {G7} G2q [G7]q@3+2+1 B2h@5 | G2w' });
    expect(s.kind).toBe('mixed');
    expect(s.chords.map((c) => [c.symbol, c.measure, c.start, c.beats])).toEqual([
      ['C', 0, 0, 4],
      ['G7', 1, 4, 4],
      ['G7', 2, 8, 4],
    ]);
    expect(heldAt(s, 0)).toMatchObject({ now: { symbol: 'C' }, next: { symbol: 'G7' } });
    expect(heldAt(s, 9)).toMatchObject({ now: { symbol: 'G7', measure: 2 }, next: null });
    expect(heldAt(sliceScore(s, 1, 2), 0).now?.symbol).toBe('G7');
    expect(heldAt(parseScore({ line: 'E4w' }), 0)).toEqual({ now: null, next: null });
  });

  it('brushes only the strings named, which have to be strings of the chord', () => {
    const s = parseScore({ line: '[C]q@3+2+1 [C]qu@3+2+1 [C]h' });
    expect(s.steps.map((st) => st.strum?.strings)).toEqual([[3, 2, 1], [1, 2, 3], [5, 4, 3, 2, 1]]);
    expect(() => parseScore({ line: '[D]w@6+5' })).toThrow('does not sound');
    expect(() => parseScore({ line: '{C} [G]w' })).toThrow('while C is held');
  });
});

describe('shapes a lesson can ask for by name', () => {
  it('has a big G and a big E minor seven that keep two fingers where C add nine and D sus four have them', () => {
    const at = (chord: string, variant?: string) => {
      const s = shapeFor(chord, variant);
      return [2, 1].map((st) => [s.frets[6 - st], s.fingers[6 - st]]);
    };
    for (const [c, v] of [
      ['G', 'big'],
      ['Em7', 'big'],
      ['Cadd9', undefined],
      ['Dsus4', undefined],
    ] as const)
      expect(at(c, v), c).toEqual([
        [3, 3],
        [3, 4],
      ]);
  });

  it('has the E shape and the A shape anywhere on the neck, with a finger laid flat', () => {
    expect(shapeFor('A', 'barre6')).toMatchObject({ frets: [5, 7, 7, 6, 5, 5], barre: { fret: 5, from: 1, to: 6, finger: 1 } });
    expect(shapeFor('G', 'barre6').frets).toEqual([3, 5, 5, 4, 3, 3]);
    expect(shapeFor('F', 'barre6').frets).toEqual([1, 3, 3, 2, 1, 1]);
    expect(shapeFor('Am', 'barre6').frets).toEqual([5, 7, 7, 5, 5, 5]);
    expect(shapeFor('Bm', 'barre5').frets).toEqual([null, 2, 4, 4, 3, 2]);
    expect(shapeFor('C5', 'barre5').frets.slice(1, 4)).toEqual([3, 5, 5]);
    // With its root on the open string it is the open chord, which has a name of its own already.
    expect(shapesOf('E').some((s) => s.variant === 'barre6')).toBe(false);
    expect(shapesOf('A').some((s) => s.variant === 'barre5')).toBe(false);
  });

  it('sounds the chord it is named for wherever it is put down', () => {
    let seen = 0;
    for (const root of ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'])
      for (const q of ['', 'm', '7', 'm7', '5'])
        for (const s of shapesOf(root + q).filter((x) => x.variant?.startsWith('barre'))) {
          seen++;
          const want = new Set(chordPitchClasses(s.chord));
          const got = new Set(shapeMidis(s).map(pitchClass));
          for (const pc of Array.from(got)) expect(want.has(pc), `${s.chord} ${s.variant}`).toBe(true);
          expect(got.has(parseChord(s.chord).root), `${s.chord} ${s.variant}`).toBe(true);
          const low = playedStrings(s)[0];
          expect(low, `${s.chord} ${s.variant}`).toBe(s.variant === 'barre6' ? 6 : 5);
          expect(fretSpan(s).high - fretSpan(s).low, `${s.chord} ${s.variant}`).toBeLessThanOrEqual(3);
        }
    expect(seen).toBeGreaterThan(60);
    // Every root has at least one of the two, so any song can be played with them.
    for (const root of ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']) for (const q of ['', 'm', '5']) expect(shapesOf(root + q).filter((x) => x.variant?.startsWith('barre')).length, root + q).toBeGreaterThan(0);
  });
});

describe('strumming less, and room to move', () => {
  const starts = (s: ReturnType<typeof parseScore>) => s.steps.map((x) => x.start);
  const every = (chart: string, time: [number, number] = [4, 4], strum = 'D.D.D.D.') => parseScore({ chart, strum, time });

  it('strums once a bar, and wherever the chord changes inside one', () => {
    const s = parseScore({ chart: 'A | D | A D | A . . D', strum: ONE_A_BAR });
    // The D on the last beat is gone again within the beat, so it is passed over: there is no time in it to let anything ring.
    expect(starts(s)).toEqual([0, 4, 8, 10, 12]);
    expect(s.steps.every((x) => x.strum?.dir === 'down')).toBe(true);
    // The whole bar is there for the change.
    expect(changeRoom(s).map((c) => c.beats)).toEqual([4, 4, 2, 2]);
    expect(starts(parseScore({ chart: 'A | D | A', strum: ONE_A_BAR, time: [3, 4] }))).toEqual([0, 3, 6]);
    // A bar of the same chord is strummed again: the beat is kept by the learner, not only heard.
    expect(starts(parseScore({ chart: 'A | A | A', strum: ONE_A_BAR }))).toEqual([0, 4, 8]);
  });

  it('knows the strums that may be let go to reach the next chord', () => {
    const s = every('A | D | D');
    // The fourth beat of the first bar only: after that the chord stays.
    expect(Array.from(liftSteps(s)).map((i) => s.steps[i].start)).toEqual([3]);
    const pattern = every('A | D', [4, 4], 'D.DU.UDU');
    expect(Array.from(liftSteps(pattern)).map((i) => pattern.steps[i].start)).toEqual([3, 3.5]);
    // The first strum of a chord is always asked for, however short the chord is.
    const quick = every('A D A D');
    expect(liftSteps(quick).size).toBe(0);
    // A tune has no strums to let go.
    expect(liftSteps(parseScore({ line: 'E4q F4q G4q E4q' })).size).toBe(0);
  });

  it('takes out the strums inside the space a change needs, and no others', () => {
    const s = every('A | D | A');
    const one = makeRoom(s, () => 1.5);
    expect(starts(one)).toEqual([0, 1, 2, 4, 5, 6, 8, 9, 10, 11]);
    expect(one.moves).toEqual([3, 7]);
    // Never wider than two beats, and never the last strum of the song.
    const wide = makeRoom(s, () => Infinity);
    expect(starts(wide)).toEqual([0, 1, 2, 4, 5, 6, 8, 9, 10, 11]);
    expect(changeRoom(wide).map((c) => c.beats)).toEqual([2, 2]);
    // Asked for no room, it is the very same music.
    expect(makeRoom(s, () => 0)).toBe(s);
    // Two beats counted in six eight are six eighth notes.
    const jig = every('Am | G | Am', [6, 8], 'D.DD.D');
    expect(changeRoom(makeRoom(jig, () => Infinity)).every((c) => c.beats >= 3 - 1e-6)).toBe(true);
    // A tune is left as it is.
    const tune = parseScore({ line: 'E4q F4q G4q E4q' });
    expect(makeRoom(tune, () => Infinity)).toBe(tune);
  });

  it('makes room only for the changes that need it', () => {
    const s = every('A | D | E7 | A');
    const some = makeRoom(s, (from, to) => (from === 'D' && to === 'E7' ? 2 : 0));
    expect(some.moves).toEqual([7]);
    expect(some.steps).toHaveLength(15);
  });

  it('says on which counts to move, and to what', () => {
    const s = makeRoom(every('A | D | A'), () => 2);
    // Eighth notes from the bar line: the fourth beat, and the half beats on either side of it.
    expect(Array.from(movesIn(s, 0))).toEqual([[5, 'D'], [6, 'D'], [7, 'D']]);
    expect(Array.from(movesIn(s, 2))).toEqual([]);
    // As written there is no space, so there is nothing to say.
    expect(movesIn(every('A | D | A'), 0).size).toBe(0);
    // With one strum a bar, all of the bar after the strum is for the move, when another chord comes next.
    const once = parseScore({ chart: 'A | A | D', strum: ONE_A_BAR });
    expect(movesIn(once, 0, true).size).toBe(0);
    expect(Array.from(movesIn(once, 1, true).keys())).toEqual([1, 2, 3, 4, 5, 6, 7]);
    // Two chords in a bar are two strums, and each has its own time to move in.
    const two = parseScore({ chart: 'A . D . | A | A', strum: ONE_A_BAR });
    expect(strumsIn(two, 0)).toBe('D...D...');
    expect(strumsIn(two, 1)).toBe('D.......');
    expect(Array.from(movesIn(two, 0, true))).toEqual([[1, 'D'], [2, 'D'], [3, 'D'], [5, 'A'], [6, 'A'], [7, 'A']]);
    expect(strumsIn(sliceScore(two, 1, 2), 0)).toBe('D.......');
    expect(strumsIn(parseScore({ chart: 'A | D', strum: 'D.DU.UDU' }), 1)).toBe('D.DU.UDU');
    // A space goes with the measures it is in when they are cut out.
    const cut = sliceScore(makeRoom(every('A | D | E7 | A'), () => 2), 1, 2);
    expect(Array.from(movesIn(cut, 0).values())[0]).toBe('E7');
    expect(movesIn(cut, 1).size).toBe(0);
  });
});

describe('chords called out ahead', () => {
  const calls = (chart: string, bpm: number, time?: [number, number]) => callsFor(parseScore({ time, chart, strum: 'D.D.D.D.' }), 60 / bpm).map((c) => `${c.symbol} ${c.beat}`);

  it('come a beat before each change, and before the first', () => {
    expect(calls('G | G | C | D', 80)).toEqual(['G -1', 'C 7', 'D 11']);
  });

  it('come two beats ahead where one would leave no time to move', () => {
    expect(calls('G | C', 120)).toEqual(['G -2', 'C 2']);
  });

  it('are left out where the next would fall on top of the last', () => {
    // Two chords in a bar, two beats each: at an easy speed there is room between them, at a quick one there is not.
    expect(calls('G . C . | D', 70)).toEqual(['G -1', 'C 1', 'D 3']);
    expect(calls('G . C . | D', 130)).toEqual(['G -2']);
  });
});
