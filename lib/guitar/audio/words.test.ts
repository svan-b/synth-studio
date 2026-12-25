import { describe, expect, it } from 'vitest';
import { clausesOf, clipName, piecesFor, plainWords, sentencesOf, wholeLine } from './words';

const kept = (...texts: string[]) => {
  const names = new Set(texts.map(clipName));
  return (name: string) => names.has(name);
};
const said = (line: string | string[], ...texts: string[]) => piecesFor(line, kept(...texts))?.map((p) => p.text) ?? null;

describe('a line, as it is said', () => {
  it('names a chord by its symbol, and leaves other words alone', () => {
    expect(plainWords('From **Em** to F#m, then D7 and Bb.')).toBe('From E minor to F sharp minor, then D seven and B flat.');
    expect(plainWords('Dsus4, Cadd9 and G/B')).toBe('D sus four, C add nine and G over B');
    expect(plainWords('A bar of A. Eddie Ate Dynamite. Am I in time?')).toMatch(/^A bar of A\. Eddie Ate Dynamite\./);
    expect(plainWords('Go  round\nagain')).toBe('Go round again');
  });

  it('comes apart into sentences and clauses that are all of it', () => {
    const line = 'One change took longest, G to C. About three seconds. Is it easier now? Good.';
    expect(sentencesOf(line)).toEqual(['One change took longest, G to C.', 'About three seconds.', 'Is it easier now?', 'Good.']);
    expect(clausesOf('Waltz time: bass, strum, strum.')).toEqual(['Waltz time:', 'bass,', 'strum,', 'strum.']);
  });
});

describe('a recording', () => {
  it('has one name for the same words, however they end', () => {
    expect(clipName('G to C.')).toBe(clipName('G to C,'));
    expect(clipName('Next,')).toBe(clipName('next'));
    expect(clipName('Em')).toBe(clipName('E minor.'));
    expect(clipName('Ready?')).not.toBe(clipName('Ready.'));
    expect(clipName('G to C')).not.toBe(clipName('C to G'));
    expect(clipName('Listen')).toMatch(/^[0-9a-f]{8}$/);
  });

  it('of the whole line is played where there is one', () => {
    expect(said('Good. Once more, just as calmly.', 'Good. Once more, just as calmly.', 'Good.', 'Once more,', 'just as calmly.')).toEqual(['Good. Once more, just as calmly.']);
  });

  it('is one of a few where there is not: by the sentence, and then by the clause', () => {
    expect(said('That held. One change sets the pace, G to C.', 'That held.', 'One change sets the pace,', 'G to C.')).toEqual(['That held.', 'One change sets the pace,', 'G to C.']);
    // As few as will do it.
    expect(said('One, two, three.', 'One,', 'two,', 'three.', 'two, three.')).toEqual(['One,', 'two, three.']);
  });

  it('of two chords is put together where nobody thought of the pair', () => {
    expect(said('G to Bb.', 'G', 'to B flat')).toEqual(['G', 'to B flat.']);
  });

  it('is not cut in two by the full stop after an initial', () => {
    expect(said('Next in your set, The John B. Sails.', 'Next in your set,', 'The John B. Sails')).toEqual(['Next in your set,', 'The John B. Sails.']);
    // The name of a chord at the end of a sentence looks the same, and does end it.
    expect(said('Hold E. Only the timing counts.', 'Hold E.', 'Only the timing counts.')).toEqual(['Hold E.', 'Only the timing counts.']);
  });

  it('is not there: then the line is not said in part', () => {
    expect(said('That held. Something quite new.', 'That held.')).toBeNull();
    expect(said(['Your song', 'Hum along.'], 'Hum along.')).toBeNull();
  });

  it('waits longest between two parts, less between sentences, and hardly between clauses', () => {
    const p = piecesFor(['Now you', 'Good. Once more, slowly.'], kept('Now you', 'Good.', 'Once more,', 'slowly.'))!;
    expect(p.map((x) => x.text)).toEqual(['Now you', 'Good.', 'Once more,', 'slowly.']);
    expect(p[0].pause).toBe(0);
    expect(p[1].pause).toBeGreaterThan(p[2].pause);
    expect(p[2].pause).toBeGreaterThan(p[3].pause);
  });
});

describe('the voice of the device', () => {
  it('is given the whole of it, with every part ended', () => {
    expect(wholeLine(['Now you', '**Strum** Em.'])).toBe('Now you. Strum E minor.');
  });
});
