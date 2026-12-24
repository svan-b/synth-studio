import { describe, expect, it } from 'vitest';
import { SHAPES, shapeFor, shapesOf, type Shape } from './chords';
import { FRET, KNUCKLES, between, building, changeWords, fingerPath, fretsFor, handOn, knuckle, landingWords, palmPath, resting } from './hand';
import { changeTip } from './score';
import { STRINGS } from './theory';

const everyShape: Shape[] = Array.from(new Set(SHAPES.map((s) => s.chord))).flatMap((c) => shapesOf(c));

describe('the hand on the neck', () => {
  it('puts every finger of every chord on its own string and in its own fret, just behind the wire', () => {
    for (const s of everyShape) {
      const { base } = fretsFor([s]);
      const hand = handOn(s, base);
      for (const f of hand.fingers) {
        const on = STRINGS.map((_, i) => i).filter((i) => s.fingers[i] === f.n && (s.frets[i] ?? 0) > 0);
        expect(f.down, `${s.chord} finger ${f.n}`).toBe(on.length > 0 ? 1 : 0);
        if (on.length === 0) continue;
        // In the right fret, and nearer its far wire than the one behind it when it has the fret to itself.
        const inFret = f.y / FRET - ((s.frets[on[0]] as number) - base);
        expect(inFret, `${s.chord} finger ${f.n}`).toBeGreaterThan(0.1);
        expect(inFret, `${s.chord} finger ${f.n}`).toBeLessThan(0.95);
        const alone = hand.fingers.filter((g) => g.down && g.fret === f.fret).length === 1;
        if (alone) expect(inFret).toBeGreaterThan(0.5);
        if (f.flat) expect(f.x, `${s.chord} finger ${f.n} reaches past its last string`).toBeLessThan(on[0]);
        else expect(f.x).toBe(on[0]);
      }
    }
  });

  it('stands fingers that share a fret one behind the other, the lower number nearer the nut', () => {
    const y = (c: string, n: number) => handOn(shapeFor(c)).fingers[n - 1].y;
    expect(y('A', 1)).toBeLessThan(y('A', 2));
    expect(y('A', 2)).toBeLessThan(y('A', 3));
    expect(y('Em', 2)).toBeLessThan(y('Em', 3));
    for (const s of everyShape) {
      const down = handOn(s).fingers.filter((f) => f.down);
      down.forEach((f, i) => down.slice(i + 1).forEach((g) => f.fret === g.fret && expect(f.y, s.chord).toBeLessThan(g.y)));
    }
  });

  it('keeps the whole hand in the picture, and its fingers in the order they grow', () => {
    for (const s of everyShape) {
      const { frets } = fretsFor([s]);
      const hand = handOn(s);
      expect(knuckle(hand, 1)[1], s.chord).toBeGreaterThan(0);
      expect(hand.y, s.chord).toBeLessThan(frets * FRET);
      for (let n = 2; n <= 4; n++) expect(knuckle(hand, n)[1]).toBeGreaterThan(knuckle(hand, n - 1)[1]);
      for (const f of hand.fingers) expect(f.x).toBeLessThan(KNUCKLES);
    }
  });

  it('goes from one chord to the next without stirring a finger that stays', () => {
    const { base } = fretsFor([shapeFor('C'), shapeFor('Am')]);
    const a = handOn(shapeFor('C'), base);
    const b = handOn(shapeFor('Am'), base);
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const h = between(a, b, t);
      expect(h.fingers[0].lift).toBe(0);
      expect(h.fingers[0].x).toBe(a.fingers[0].x);
      expect(h.fingers[0].down).toBe(1);
    }
    // The third finger comes off, travels and lands.
    expect(between(a, b, 0.5).fingers[2].lift).toBeCloseTo(1);
    expect(between(a, b, 0).fingers[2].x).toBe(a.fingers[2].x);
    expect(between(a, b, 1).fingers[2].x).toBeCloseTo(b.fingers[2].x);
    expect(between(a, b, 1).fingers[2].lift).toBeCloseTo(0);
  });

  it('builds a chord up a finger at a time', () => {
    const hand = handOn(shapeFor('C'));
    const down = (t: number) => building(hand, t).fingers.map((f) => f.down);
    expect(down(0)).toEqual([0, 0, 0, 0]);
    expect(down(1)).toEqual([1, 0, 0, 0]);
    expect(down(2)).toEqual([1, 1, 0, 0]);
    expect(down(3)).toEqual([1, 1, 1, 0]);
    expect(building(hand, 3).fingers.map((f) => f.x)).toEqual(resting(hand).fingers.map((f) => f.x));
  });

  it('draws lines that can be drawn, the right way round and mirrored', () => {
    for (const s of everyShape) {
      const hand = handOn(s);
      for (const across of [(x: number) => x, (x: number) => 9 - x]) {
        for (const f of resting(hand).fingers) expect(fingerPath(knuckle(hand, f.n), f, across)).not.toMatch(/NaN|undefined|Infinity/);
        expect(palmPath(hand.y, across)).not.toMatch(/NaN|undefined|Infinity/);
      }
    }
  });
});

describe('what a teacher says about a change', () => {
  const say = (a: string, b: string, how?: string) => changeWords(shapeFor(a, how), shapeFor(b, how));

  it('names the fingers that stay', () => {
    expect(say('C', 'Am')).toBe('From C to Am, your first and second fingers stay where they are. Only the third moves.');
    expect(say('Em', 'E')).toBe('From Em to E, your second and third fingers stay where they are. Just add the first.');
    expect(say('A', 'A7')).toBe('From A to A7, just lift your second finger. The rest of the hand stays where it is.');
  });

  it('sees a shape that moves over whole', () => {
    expect(say('E', 'Am')).toBe('From E to Am, the shape stays the same. Move all three fingers over one string, toward the thin strings.');
    expect(say('Am', 'E')).toMatch(/toward the thick strings/);
  });

  it('sees a whole hand that slides, as shapes up the neck do', () => {
    const at = (chord: string) => shapeFor(chord, 'barre6');
    expect(changeWords(at('G'), at('A'))).toBe('From G to A, the whole hand slides up two frets, and nothing else changes. Ease off as you go, and press again when you are there.');
    expect(changeWords(at('F'), shapeFor('E'))).not.toMatch(/whole hand/);
    expect(changeWords(shapeFor('A5', 'barre6'), shapeFor('G5', 'barre6'))).toMatch(/^From A5 to G5, the whole hand slides down two frets/);
  });

  it('knows a finger that lies flat in both, whatever is left to it', () => {
    expect(changeWords(shapeFor('A', 'barre6'), shapeFor('Am', 'barre6'))).toBe('From A to Am, just lift your second finger. The rest of the hand stays where it is.');
    expect(changeWords(shapeFor('Am', 'barre6'), shapeFor('A', 'barre6'))).toMatch(/Just add the second\.$/);
    expect(changeWords(shapeFor('C'), shapeFor('F'))).toMatch(/leans over to lie flat across two strings/);
  });

  it('sees a finger that slides along its string', () => {
    expect(say('A', 'D')).toBe('From A to D, your third finger stays on the B string. Let it slide up one fret, and the others follow.');
    expect(say('D', 'A')).toMatch(/slide down one fret/);
  });

  it('sees fingers that keep to their frets and cross the strings, together or alone', () => {
    expect(say('A', 'E')).toBe('From A to E, your second and third fingers keep their shape. Move them together, two strings over, toward the thick strings.');
    expect(say('G7', 'C')).toBe('From G7 to C, your second and third fingers keep their shape. Move them together, one string over, toward the thin strings.');
    expect(say('G', 'D')).toBe('From G to D, your third finger stays at the third fret. It only crosses to the next string, and the others land around it.');
  });

  it('has words for a chord of one finger', () => {
    expect(say('G', 'Em', 'easy')).toBe('From G to Em, one finger does it all. Your third moves over to the D string.');
    expect(say('G', 'C', 'easy')).toBe('From G to C, your third finger comes up, and the first goes down on the B string.');
  });

  it('says nothing where nothing links the two, and then which finger to aim first', () => {
    expect(say('C', 'G')).toBeNull();
    expect(changeTip('C', 'G')).toBeNull();
    expect(landingWords(shapeFor('G'))).toMatch(/Aim your second finger first, for the low E string/);
    expect(landingWords(shapeFor('D'))).toBeNull();
    // Where the first finger lies flat there is no string to aim for. The shape comes first, as the lesson says.
    expect(landingWords(shapeFor('A', 'barre6'))).toBe('For A, your first finger lies flat across the strings. Let the other three take their shape, and lay it down behind them.');
    expect(landingWords(shapeFor('Am', 'barre6'))).toMatch(/the other two take their shape/);
  });

  it('never says something that is not so, for any two chords', () => {
    const names = ['', 'first', 'second', 'third', 'little'];
    for (const a of everyShape)
      for (const b of everyShape) {
        const w = changeWords(a, b);
        if (!w) continue;
        const stays = /, your (.*?) fingers? stays? where/.exec(w);
        if (stays)
          for (const n of [1, 2, 3, 4]) {
            const said = new RegExp(`\\b${names[n]}\\b`).test(stays[1]);
            const same = STRINGS.some((_, i) => a.fingers[i] === n && b.fingers[i] === n && a.frets[i] === b.frets[i]);
            expect(said, `${a.chord} to ${b.chord}: ${w}`).toBe(same);
          }
        const crosses = /, your (\w+) finger stays at the (\w+) fret/.exec(w);
        if (crosses) {
          const n = names.indexOf(crosses[1]);
          const at = (s: Shape) => STRINGS.map((_, i) => i).filter((i) => s.fingers[i] === n);
          expect(a.frets[at(a)[0]], w).toBe(b.frets[at(b)[0]]);
          expect(at(a)[0], w).not.toBe(at(b)[0]);
        }
        expect(w).not.toMatch(/undefined|NaN|\s{2,}/);
      }
  });
});
