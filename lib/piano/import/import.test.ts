import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { parseScore } from '../music/score';
import { findKey, readMidi, spellIn, splitHands } from './midifile';
import { readMusicXml } from './musicxml';
import { CannotOpen, openMusic } from './open';
import { compose, defaultChoice, linesOf, spell, type Unit } from './sheet';
import { parseXml, textOf } from './xml';

// Everything here is written for these tests. No published score is kept in the project.

const bytes = (s: string) => new TextEncoder().encode(s);

interface N {
  p?: string;
  d: number;
  type?: string;
  extra?: string;
  chord?: boolean;
  voice?: number;
  staff?: number;
}
function note({ p, d, type, extra = '', chord, voice = 1, staff = 1 }: N): string {
  const m = p ? /^([A-G])([#b]?)(\d)$/.exec(p) : null;
  const pitch = m ? `<pitch><step>${m[1]}</step>${m[2] ? `<alter>${m[2] === '#' ? 1 : -1}</alter>` : ''}<octave>${m[3]}</octave></pitch>` : '<rest/>';
  return `<note>${chord ? '<chord/>' : ''}${pitch}<duration>${d}</duration><voice>${voice}</voice>${type ? `<type>${type}</type>` : ''}${extra}<staff>${staff}</staff></note>`;
}
const attributes = (inner: string) => `<attributes>${inner}</attributes>`;
const FIRST = attributes('<divisions>4</divisions><key><fifths>1</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef>');
const back = (d: number) => `<backup><duration>${d}</duration></backup>`;
function piano(measures: string[], head = ''): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="3.1"><movement-title>A &amp; B</movement-title>${head}<part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1">${measures
    .map((m, i) => (m.startsWith('<measure') ? m : `<measure number="${i + 1}">${m}</measure>`))
    .join('')}</part></score-partwise>`;
}
const read = (xml: string) => {
  const sheet = readMusicXml(xml, 'file.musicxml');
  const made = compose(sheet, defaultChoice(sheet));
  return { sheet, ...made, score: parseScore(made.source) };
};
const whole = (staff = 2) => `${back(16)}${note({ p: 'G2', d: 16, type: 'whole', voice: 5, staff })}`;

describe('reading XML', () => {
  it('reads elements, attributes, text, entities, comments and sections of raw text', () => {
    const root = parseXml('<?xml version="1.0"?><!DOCTYPE a [<!ENTITY x "y">]><a b="1 &lt; 2"><!-- <c> --><c>One &amp; &#233; &#x41;</c><d><![CDATA[<raw>]]></d><e/></a>');
    expect(root.attrs.b).toBe('1 < 2');
    expect(textOf(root, 'c')).toBe('One & é A');
    expect(textOf(root, 'd')).toBe('<raw>');
    expect(root.children.map((c) => c.name)).toEqual(['c', 'd', 'e']);
  });
  it('refuses what is not XML', () => {
    expect(() => parseXml('hello')).toThrow();
    expect(() => parseXml('<a><b></a>')).toThrow();
  });
});

describe('writing lengths', () => {
  const text = (at: number, len: number) => spell(at, len)?.map((w) => `${w.sym}${'.'.repeat(w.dots)}${w.tuplet ? 't' : ''}`).join(' ') ?? null;
  it('writes plain lengths as one note', () => {
    expect(text(0, 4)).toBe('w');
    expect(text(1, 1.5)).toBe('q.');
    expect(text(0.5, 1)).toBe('q');
    expect(text(0.75, 0.25)).toBe('s');
  });
  it('splits where the next beat falls', () => {
    expect(text(0.5, 1.5)).toBe('e q');
    expect(text(0.75, 0.5)).toBe('s s');
    expect(text(0, 2.5)).toBe('h e');
  });
  it('writes thirds of a beat as triplets, and gives up on what is neither', () => {
    expect(text(1 / 3, 1 / 3)).toBe('et');
    expect(text(1, 2 / 3)).toBe('qt');
    expect(text(2 / 3, 1 + 1 / 3)).toBe('et q');
    expect(text(0.2, 0.3)).toBeNull();
  });
});

describe('writing lengths in dotted beats', () => {
  const text = (at: number, len: number) => spell(at, len, true)?.map((w) => `${w.sym}${'.'.repeat(w.dots)}${w.tuplet ? 't' : ''}`).join(' ') ?? null;
  it('keeps the dotted beats in sight', () => {
    expect(text(0, 1.5)).toBe('q.');
    expect(text(0, 4.5)).toBe('h. q.');
    expect(text(0.5, 4)).toBe('q h.');
    expect(text(1, 1)).toBe('e e');
    expect(text(0, 1)).toBe('q');
    expect(text(0.25, 1.25)).toBe('s q');
    expect(text(1.5, 0.75)).toBe('e.');
  });
  it('writes three in the time of an eighth note', () => {
    expect(text(0.5, 1 / 6)).toBe('st');
    expect(text(1 / 6, 1 / 3)).toBe('et');
    expect(text(0, 1 + 1 / 6)).toBe('q st');
  });
});

describe('finding the lines of a hand', () => {
  const u = (start: number, dur: number, midi: number, voice: string): Unit => ({ start, dur, voice, heads: [{ midi, pitch: spellIn(midi, 'C'), tie: false }] });
  it('makes chords of voices that move together', () => {
    const { lines } = linesOf([u(0, 1, 72, '1'), u(1, 1, 74, '1'), u(0, 1, 64, '2'), u(1, 1, 65, '2')]);
    expect(lines).toHaveLength(1);
    expect(lines[0].map((x) => x.heads.length)).toEqual([2, 2]);
  });
  it('keeps two voices apart, the higher one above', () => {
    const { lines } = linesOf([u(0, 4, 48, '2'), u(0, 1, 72, '1'), u(1, 3, 74, '1')]);
    expect(lines.map((l) => l.map((x) => x.heads[0].midi))).toEqual([[72, 74], [48]]);
  });
  it('fits three voices into two lines where they can be, and gathers them where they cannot', () => {
    const fits = linesOf([u(0, 1, 72, '1'), u(1, 1, 74, '1'), u(0, 2, 48, '2'), u(2, 2, 76, '3')]);
    expect(fits.gathered).toBe(false);
    expect(fits.lines).toHaveLength(2);
    const dense = linesOf([u(0, 4, 72, '1'), u(0, 1, 60, '2'), u(1, 3, 62, '2'), u(0, 2, 48, '3'), u(2, 2, 50, '3')]);
    expect(dense.gathered).toBe(true);
    expect(dense.lines).toHaveLength(2);
    expect(dense.lines[0].map((x) => x.heads[0].midi)).toEqual([72]);
    // The lower three moments, with what goes on held over.
    expect(dense.lines[1].map((x) => [x.start, x.heads.map((h) => h.midi)])).toEqual([
      [0, [48, 60]],
      [1, [48, 62]],
      [2, [50, 62]],
    ]);
    expect(dense.lines[1][1].heads.map((h) => h.tie)).toEqual([false, true]);
  });
});

describe('MusicXML', () => {
  it('reads two hands, with chords, fingers and the key', () => {
    const { score, source, sheet } = read(
      piano([
        `${FIRST}${note({ p: 'B4', d: 4, type: 'quarter', extra: '<notations><technical><fingering>3</fingering></technical></notations>' })}${note({ p: 'F#4', d: 4, type: 'quarter' })}${note({ p: 'G4', d: 8, type: 'half' })}${note({ p: 'B4', d: 8, type: 'half', chord: true })}${whole()}`,
      ]),
    );
    expect(sheet.title).toBe('A & B');
    expect(source.rh).toBe('B4q:3 F#4q G4+B4h');
    expect(source.lh).toBe('G2w');
    // One sharp, and it ends on G, so it is major.
    expect(score.key).toBe('G');
    expect(score.notes.filter((n) => n.hand === 'R')).toHaveLength(4);
  });

  it('knows minor from major by the note the music ends on', () => {
    const { score } = read(piano([`${FIRST}${note({ p: 'E4', d: 16, type: 'whole' })}${back(16)}${note({ p: 'E2', d: 16, type: 'whole', voice: 5, staff: 2 })}`]));
    expect(score.key).toBe('Em');
  });

  it('holds tied notes over the barline, one note of a chord by itself', () => {
    const tie = '<tie type="start"/>';
    const { source, score } = read(
      piano([
        `${FIRST}${note({ p: 'C5', d: 16, type: 'whole', extra: tie })}${note({ p: 'E5', d: 16, type: 'whole', chord: true })}${whole()}`,
        `${note({ p: 'C5', d: 16, type: 'whole', extra: '<tie type="stop"/>' })}${whole()}`,
      ]),
    );
    expect(source.rh).toBe('C5~+E5w | C5w');
    expect(score.notes.find((n) => n.midi === 72 && !n.tied)?.dur).toBe(8);
    expect(score.notes.find((n) => n.midi === 76)?.dur).toBe(4);
  });

  it('keeps two voices on one staff', () => {
    const { source, score } = read(
      piano([
        `${FIRST}${note({ p: 'B4', d: 8, type: 'half' })}${note({ p: 'C5', d: 8, type: 'half' })}${back(16)}${note({ d: 4, type: 'quarter', voice: 2 })}${note({ p: 'E4', d: 12, type: 'half', extra: '<dot/>', voice: 2 })}${whole()}`,
      ]),
    );
    expect(source.rh).toBe('B4h C5h');
    expect(source.rh2).toBe('rq E4h.');
    expect(score.notes.filter((n) => n.voice === 2).map((n) => [n.start, n.dur])).toEqual([[1, 3]]);
  });

  it('reads triplets and other tuplets as they are written', () => {
    const three = '<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>';
    const five = '<time-modification><actual-notes>5</actual-notes><normal-notes>4</normal-notes></time-modification>';
    const head = FIRST.replace('<divisions>4</divisions>', '<divisions>15</divisions>');
    const { source, score } = read(
      piano([
        `${head}${['G4', 'A4', 'B4'].map((p) => note({ p, d: 5, type: 'eighth', extra: three })).join('')}${['G4', 'A4', 'B4', 'C5', 'D5'].map((p) => note({ p, d: 3, type: '16th', extra: five })).join('')}${note({ p: 'G4', d: 30, type: 'half' })}`,
      ]),
    );
    expect(source.rh).toBe('G4et A4et B4et G4st5 A4st5 B4st5 C5st5 D5st5 G4h');
    expect(score.measureCount).toBe(1);
  });

  it('leaves out grace notes and says so', () => {
    const { source, changes } = read(piano([`${FIRST}<note><grace/><pitch><step>A</step><octave>4</octave></pitch><voice>1</voice><type>eighth</type><staff>1</staff></note>${note({ p: 'G4', d: 16, type: 'whole' })}${whole()}`]));
    expect(source.rh).toBe('G4w');
    expect(changes.join(' ')).toMatch(/Grace notes/);
  });

  it('reads a pickup and a new meter and key part way', () => {
    const { score, source } = read(
      piano([
        `<measure number="0" implicit="yes">${FIRST}${note({ p: 'D4', d: 4, type: 'quarter' })}</measure>`,
        `${note({ p: 'G4', d: 16, type: 'whole' })}${whole()}`,
        `${attributes('<key><fifths>-1</fifths></key><time><beats>3</beats><beat-type>4</beat-type></time>')}${note({ p: 'F4', d: 12, type: 'half', extra: '<dot/>' })}${back(12)}${note({ p: 'F2', d: 12, type: 'half', extra: '<dot/>', voice: 5, staff: 2 })}`,
      ]),
    );
    expect(source.pickup).toBe(1);
    expect(source.lh?.startsWith('rq |')).toBe(true);
    expect(score.measureStarts).toEqual([0, 1, 5]);
    expect(score.signs[2]).toMatchObject({ key: 'F', time: [3, 4] });
  });

  it('plays repeats once, with the last ending', () => {
    const ending = (n: string, type: string, extra = '') => `<barline location="${type === 'start' ? 'left' : 'right'}"><ending number="${n}" type="${type}"/>${extra}</barline>`;
    const { source, changes } = read(
      piano([
        `${FIRST}${note({ p: 'G4', d: 16, type: 'whole' })}`,
        `${ending('1', 'start')}${note({ p: 'A4', d: 16, type: 'whole' })}${ending('1', 'stop', '<repeat direction="backward"/>')}`,
        `${ending('2', 'start')}${note({ p: 'B4', d: 16, type: 'whole' })}${ending('2', 'stop')}`,
        note({ p: 'C5', d: 16, type: 'whole' }),
      ]),
    );
    expect(source.rh).toBe('G4w | B4w | C5w');
    expect(changes.join(' ')).toMatch(/Repeats/);
  });

  it('writes an instrument that sounds elsewhere as it sounds', () => {
    const clarinet = piano([
      `${attributes('<divisions>4</divisions><key><fifths>2</fifths><mode>major</mode></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef><transpose><diatonic>-1</diatonic><chromatic>-2</chromatic></transpose>')}${note({ p: 'D5', d: 8, type: 'half' })}${note({ p: 'C5', d: 8, type: 'half' })}`,
    ]);
    const { source, score } = read(clarinet);
    expect(source.rh).toBe('C5h Bb4h');
    expect(score.key).toBe('C');
  });

  it('makes a left hand for a tune with chord symbols', () => {
    const harmony = (step: string, kind: string) => `<harmony><root><root-step>${step}</root-step></root><kind>${kind}</kind></harmony>`;
    const lead = piano([
      `${attributes('<divisions>4</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef>')}${harmony('C', 'major')}${note({ p: 'E5', d: 8, type: 'half' })}${harmony('A', 'minor-seventh')}${note({ p: 'C5', d: 8, type: 'half' })}`,
      `${harmony('G', 'dominant-13th')}${note({ p: 'B4', d: 16, type: 'whole' })}`,
    ]);
    const { sheet, source, changes } = read(lead);
    expect(source.chords).toBe('C Am7 | G7');
    expect(source.lh).toBe('C3h A2h | G2w');
    expect(changes.join(' ')).toMatch(/simplified/);
    const chords = compose(sheet, { ...defaultChoice(sheet), leftFromChords: 'chords' });
    expect(chords.source.lh).toBe('C3+E3+G3h C3+G3+A3h | B2+F3+G3w');
    expect(parseScore(chords.source).hands).toEqual(['R', 'L']);
    expect(compose(sheet, { ...defaultChoice(sheet), leftFromChords: 'none' }).source.lh).toBeUndefined();
  });

  it('fills a measure that the file left short', () => {
    const { score } = read(piano([`${FIRST}${note({ p: 'G4', d: 16, type: 'whole' })}`, `${note({ p: 'A4', d: 4, type: 'quarter' })}`, `${note({ p: 'B4', d: 16, type: 'whole' })}`, `${note({ p: 'G4', d: 16, type: 'whole' })}`]));
    expect(score.measureStarts).toEqual([0, 4, 8, 12]);
  });

  it('names the file where the score has no title', () => {
    const xml = piano([`${FIRST}${note({ p: 'G4', d: 16, type: 'whole' })}`]).replace('A &amp; B', 'Untitled score');
    expect(readMusicXml(xml, 'My_little_waltz.musicxml').title).toBe('My little waltz');
  });
});

/** A MIDI file with one track of notes for each list, in ticks of a 480 beat. */
function midi(tracks: Array<Array<[key: number, start: number, end: number]>>, meta: number[] = []): Uint8Array {
  const varlen = (n: number): number[] => (n < 128 ? [n] : [...varlen(n >> 7).map((b) => b | 0x80), n & 0x7f]);
  const chunk = (tag: string, body: number[]) => [...Array.from(tag).map((c) => c.charCodeAt(0)), (body.length >> 24) & 255, (body.length >> 16) & 255, (body.length >> 8) & 255, body.length & 255, ...body];
  const track = (notes: Array<[number, number, number]>, i: number) => {
    const events = notes.flatMap(([k, a, b]) => [
      { at: a * 480, on: true, k },
      { at: b * 480, on: false, k },
    ]);
    events.sort((a, b) => a.at - b.at || Number(a.on) - Number(b.on));
    let now = 0;
    const body = i === 0 ? meta.slice() : [];
    for (const e of events) {
      body.push(...varlen(Math.round(e.at) - now), 0x90 + i, e.k, e.on ? 80 : 0);
      now = Math.round(e.at);
    }
    return chunk('MTrk', [...body, 0, 0xff, 0x2f, 0]);
  };
  return new Uint8Array([...chunk('MThd', [0, 1, 0, tracks.length, 480 >> 8, 480 & 255]), ...tracks.flatMap(track)]);
}

describe('MIDI files', () => {
  it('reads two tracks as two hands, in the key the notes are in', () => {
    const file = midi([
      [[72, 0, 0.95], [74, 1, 1.95], [76, 2, 2.95], [77, 3, 3.95], [79, 4, 7.9]],
      [[48, 0, 3.9], [48, 4, 7.9]],
    ]);
    const sheet = readMidi(file, 'tune.mid');
    const { source } = compose(sheet, defaultChoice(sheet));
    expect(source.rh).toBe('C5q D5q E5q F5q | G5w');
    expect(source.lh).toBe('C3w | C3w');
    expect(source.key).toBe('C');
    expect(sheet.title).toBe('tune');
  });
  it('finds triplets and straight notes side by side', () => {
    const file = midi([[[72, 0, 1 / 3], [74, 1 / 3, 2 / 3], [76, 2 / 3, 1], [77, 1, 1.5], [76, 1.5, 2], [72, 2, 4]]]);
    const sheet = readMidi(file, 'x.mid');
    expect(compose(sheet, defaultChoice(sheet)).source.rh).toBe('C5et D5et E5et F5e E5e C5h');
  });
  it('tells the hands apart in one track', () => {
    const notes = [
      { midi: 48, start: 0, end: 2 },
      { midi: 55, start: 0, end: 2 },
      { midi: 72, start: 0, end: 1 },
      { midi: 74, start: 1, end: 2 },
      { midi: 53, start: 2, end: 4 },
      { midi: 76, start: 2, end: 4 },
    ];
    const { right, left } = splitHands(notes);
    expect(right.map((n) => n.midi)).toEqual([72, 74, 76]);
    expect(left.map((n) => n.midi)).toEqual([48, 55, 53]);
  });
  it('spells black keys by the key', () => {
    const name = (k: number, key: string) => {
      const p = spellIn(k, key);
      return `${'CDEFGAB'[p.letter]}${p.acc > 0 ? '#' : p.acc < 0 ? 'b' : ''}${p.octave}`;
    };
    expect(name(68, 'Am')).toBe('G#4');
    expect(name(68, 'Cm')).toBe('Ab4');
    expect(name(66, 'G')).toBe('F#4');
    expect(name(70, 'F')).toBe('Bb4');
    expect(name(71, 'Gb')).toBe('Cb5');
  });
  it('tells a minor key from its major', () => {
    const minor = [57, 60, 64, 69, 68, 64, 59, 57].map((midi, i) => ({ midi, start: i, end: i + 1 }));
    expect(findKey(minor)).toBe('Am');
  });
  it('says so when the music was played freely', () => {
    const drift = [0, 1.13, 1.91, 3.18, 4.09, 4.88, 6.17, 6.93].map((at, i): [number, number, number] => [60 + i, at, at + 0.7]);
    expect(readMidi(midi([drift]), 'x.mid').changes.join(' ')).toMatch(/guess/);
  });
});

/** A small zip archive, its files squeezed. */
function zip(files: Record<string, string>): Uint8Array {
  const out: number[] = [];
  const list: number[] = [];
  const u16 = (n: number) => [n & 255, (n >> 8) & 255];
  const u32 = (n: number) => [...u16(n & 0xffff), ...u16(n >>> 16)];
  for (const [name, text] of Object.entries(files)) {
    const plain = bytes(text);
    const packed = new Uint8Array(deflateRawSync(plain));
    const at = out.length;
    const shared = [...u16(20), ...u16(0), ...u16(8), ...u32(0), ...u32(0), ...u32(packed.length), ...u32(plain.length), ...u16(name.length), ...u16(0)];
    out.push(0x50, 0x4b, 3, 4, ...shared, ...Array.from(bytes(name)), ...Array.from(packed));
    list.push(0x50, 0x4b, 1, 2, ...u16(20), ...shared, ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(at), ...Array.from(bytes(name)));
  }
  const n = Object.keys(files).length;
  return new Uint8Array([...out, ...list, 0x50, 0x4b, 5, 6, ...u16(0), ...u16(0), ...u16(n), ...u16(n), ...u32(list.length), ...u32(out.length), ...u16(0)]);
}

describe('opening files', () => {
  const xml = piano([`${FIRST}${note({ p: 'G4', d: 16, type: 'whole' })}${whole()}`]);
  it('opens MusicXML, plain, in UTF-16, and compressed', async () => {
    expect((await openMusic('a.xml', bytes(xml))).title).toBe('A & B');
    const wide = new Uint8Array(2 + xml.length * 2);
    wide.set([0xff, 0xfe]);
    Array.from(xml).forEach((c, i) => (wide[2 + i * 2] = c.charCodeAt(0)));
    expect((await openMusic('a.xml', wide)).title).toBe('A & B');
    const packed = zip({
      'META-INF/container.xml': '<container><rootfiles><rootfile full-path="music/score.xml"/></rootfiles></container>',
      'other.xml': '<nothing/>',
      'music/score.xml': xml,
    });
    expect((await openMusic('a.mxl', packed)).title).toBe('A & B');
  });
  it('answers what it cannot open with what to do', async () => {
    await expect(openMusic('a.pdf', bytes('%PDF-1.7 ...'))).rejects.toThrow(/PDF is a picture/);
    await expect(openMusic('a.mscz', zip({ 'a.mscx': '<museScore/>' }))).rejects.toThrow(/MuseScore file/);
    await expect(openMusic('a.txt', bytes('hello'))).rejects.toThrow(CannotOpen);
    await expect(openMusic('a.xml', bytes('<html></html>'))).rejects.toThrow(CannotOpen);
    await expect(openMusic('a', new Uint8Array())).rejects.toThrow(/empty/);
  });
});
