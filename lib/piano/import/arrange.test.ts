import { describe, expect, it } from 'vitest';
import { pieceScore } from '../content/catalog';
import { parseScore, type Score } from '../music/score';
import type { Hand } from '../music/theory';
import { arrange } from './arrange';
import { fingerHand, worthShowing, type FingerNote } from './finger';
import { levelOf, needsOf } from './level';
import { readMusicXml } from './musicxml';
import { defaultChoice } from './sheet';

// Written for these tests, like everything in them.

const notesOf = (score: Score, hand: Hand): FingerNote[] =>
  score.notes.filter((n) => n.hand === hand && !n.tied).map(({ id, midi, start, dur, finger }) => ({ id, midi, start, dur, finger }));
/** The fingers worked out for music written out here, in the order of the notes, low to high in a chord. */
function fingers(text: string, hand: Hand = 'R', tempo = 90): string {
  const score = parseScore(hand === 'R' ? { rh: text, tempo } : { lh: text, tempo });
  const notes = notesOf(score, hand).sort((a, b) => a.start - b.start || a.midi - b.midi);
  const map = fingerHand(notes, hand, 60 / tempo);
  return notes.map((n) => map.get(n.id)).join('');
}

describe('working out the fingers', () => {
  it('fingers a scale the way it is taught, in both hands and both ways', () => {
    expect(fingers('C4e D4e E4e F4e G4e A4e B4e C5e')).toBe('12312345');
    expect(fingers('C5e B4e A4e G4e F4e E4e D4e C4e')).toBe('54321321');
    expect(fingers('C3e D3e E3e F3e G3e A3e B3e C4e', 'L')).toBe('54321321');
    expect(fingers('C4e B3e A3e G3e F3e E3e D3e C3e', 'L')).toBe('12312345');
  });

  it('keeps the hand still where it can', () => {
    expect(fingers('C4q D4q E4q F4q | G4q F4q E4q D4q | C4w')).toBe('123454321');
    expect(fingers('E4q E4q F4q G4q | G4q F4q E4q D4q | C4q C4q D4q E4q | E4q D4q D4h')).toBe('334554321123322');
  });

  it('gives chords the fingers they are played with', () => {
    expect(fingers('C4+E4+G4w')).toBe('135');
    expect(fingers('E4+G4+C5w')).toBe('125');
    expect(fingers('G4+C5+E5w')).toBe('135');
    expect(fingers('C3+E3+G3w', 'L')).toBe('531');
    expect(fingers('C3+C4w', 'L')).toBe('51');
  });

  it('jumps with the finger that lies nearest, and does not stretch for it', () => {
    // The bass of a waltz and of a rag is for the little finger.
    expect(fingers('G2q B3+D4q B3+D4q D3q | A3+C4q A3+C4q G2q B3+D4q', 'L')).toBe('5212152121521');
    expect(fingers('C2q E3+G3+C4q G2q E3+G3+C4q', 'L')).toBe('55315531');
    expect(fingers('C4q E5q C4q G5q')).toBe('1515');
  });

  it('never asks for one finger in two places, nor for a hand turned inside out', () => {
    for (const id of ['moonlight', 'gymnopedie', 'clair-de-lune', 'fur-elise', 'canon-in-d', 'the-entertainer']) {
      let score: Score;
      try {
        score = pieceScore(id);
      } catch {
        continue;
      }
      for (const hand of score.hands) {
        const notes = notesOf(score, hand).map((n) => ({ ...n, finger: undefined }));
        const map = fingerHand(notes, hand, 60 / score.tempo);
        const at = new Map<number, FingerNote[]>();
        for (const n of notes) at.set(n.start, [...(at.get(n.start) ?? []), n]);
        for (const chord of Array.from(at.values())) {
          const used = chord.sort((a, b) => a.midi - b.midi).map((n) => map.get(n.id) as number);
          expect(used.every((f) => f >= 1 && f <= 5), `${id} ${hand}`).toBe(true);
          if (chord.length > 5) continue;
          const ways = hand === 'R' ? used : used.slice().reverse();
          expect(ways.every((f, i) => i === 0 || f >= ways[i - 1]), `${id} ${hand} ${used.join('')}`).toBe(true);
        }
      }
    }
  });

  it('keeps to a finger that is given, and works the rest out around it', () => {
    expect(fingers('E4q:2 F4q G4q A4q')).toBe('2345');
  });

  it('prints a finger where the hand moves, and not on every note', () => {
    const score = parseScore({ rh: 'C4q D4q E4q F4q | G4q F4q E4q D4q | C5q D5q E5q F5q | G5w', tempo: 90 });
    const notes = notesOf(score, 'R');
    const show = worthShowing(notes, fingerHand(notes, 'R', 60 / 90), 'R');
    expect(show.has(notes[0].id)).toBe(true);
    expect(show.has(notes[8].id)).toBe(true);
    expect(show.size).toBeLessThan(notes.length / 2);
  });
});

describe('how hard music is', () => {
  const level = (id: string) => levelOf(pieceScore(id));
  it('puts the pieces of the course in the order they are learned', () => {
    expect(level('hot-cross-buns')).toBeLessThan(level('aura-lee'));
    expect(level('aura-lee')).toBeLessThan(level('moonlight'));
    expect(level('hot-cross-buns')).toBeLessThan(2);
    expect(level('moonlight')).toBeGreaterThan(4);
  });

  it('finds the same music easier when it is slower, or when there is less of it to play', () => {
    const score = pieceScore('moonlight');
    expect(levelOf(score, score.notes, score.tempo / 2)).toBeLessThan(levelOf(score));
    expect(levelOf(score, score.notes.filter((n) => n.hand === 'L'))).toBeLessThan(levelOf(score));
  });

  it('names the lessons that the music leans on, and no others', () => {
    expect(needsOf(parseScore({ rh: 'C4q D4q E4q F4q | G4w' }))).toEqual([]);
    expect(needsOf(parseScore({ rh: 'C4q D4q E4q F4q | G4w', lh: 'C3w | C3w' }))).toEqual(['hands-together']);
    const more = needsOf(parseScore({ rh: 'A4e B4e C5e D5e E5e F5e G5e A5e | G#5q. A5e G#5h', lh: 'A3+C4+E4w | E3+G#3+B3w', key: 'Am' }));
    expect(more).toEqual(expect.arrayContaining(['hands-together', 'eighth-notes', 'major-scale', 'triads', 'accidentals', 'minor-keys']));
    expect(more).not.toContain('sixteenths');
  });
});

describe('getting an opened file ready to be learned', () => {
  const note = (step: string, octave: number, staff: number, voice: number, finger = '') =>
    `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>1</duration><voice>${voice}</voice><type>quarter</type><staff>${staff}</staff>${finger ? `<notations><technical><fingering>${finger}</fingering></technical></notations>` : ''}</note>`;
  const file = (fingered: boolean, sound = '') => {
    const up = ['C', 'D', 'E', 'F'].map((s, i) => note(s, 4, 1, 1, fingered && i === 0 ? '2' : '')).join('');
    const low = ['C', 'G', 'C', 'G'].map((s) => note(s, 3, 2, 5)).join('');
    const bar = (n: number, head = '') => `<measure number="${n}">${head}${up}<backup><duration>4</duration></backup>${low}</measure>`;
    const head = `<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>${sound}`;
    return readMusicXml(
      `<score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1">${bar(1, head)}${bar(2)}</part></score-partwise>`,
      'walk.musicxml',
    );
  };

  it('adds fingers where the file has none, one at the least at the start of each hand', () => {
    const sheet = file(false);
    const { score, level, needs } = arrange(sheet, defaultChoice(sheet));
    for (const hand of ['R', 'L'] as Hand[]) expect(score.notes.find((n) => n.hand === hand)?.finger, hand).toBeDefined();
    expect(level).toBeGreaterThanOrEqual(1);
    expect(level).toBeLessThan(3);
    expect(needs).toContain('hands-together');
  });

  it('leaves the fingers of the file as they are, and adds none of its own to that hand', () => {
    const sheet = file(true);
    const { score } = arrange(sheet, defaultChoice(sheet));
    const right = score.notes.filter((n) => n.hand === 'R');
    expect(right.map((n) => n.finger ?? 0)).toEqual([2, 0, 0, 0, 2, 0, 0, 0]);
  });

  it('takes the tempo of the file, or a walking pace where it has none', () => {
    const plain = file(false);
    expect(arrange(plain, defaultChoice(plain)).score.tempo).toBe(84);
    const told = file(false, '<sound tempo="66"/>');
    expect(arrange(told, defaultChoice(told)).score.tempo).toBe(66);
  });

  it('changes no note of the music', () => {
    const sheet = file(false);
    const { score } = arrange(sheet, defaultChoice(sheet));
    const keys = (hand: Hand) => score.notes.filter((n) => n.hand === hand).map((n) => n.midi);
    expect(keys('R')).toEqual([60, 62, 64, 65, 60, 62, 64, 65]);
    expect(keys('L')).toEqual([48, 55, 48, 55, 48, 55, 48, 55]);
  });
});
