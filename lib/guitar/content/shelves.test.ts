import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Song } from './types';
import { songFaults, tuneReport } from './shelves/check';

/**
 * Each shelf is a file of its own and is checked on its own, so one can be
 * written while another is not yet sound.
 *
 *   ONLY=tunes REPORT=1 npx vitest run lib/guitar/content/shelves.test.ts
 *
 * checks one shelf and prints every tune against its chords. PACK=/path/to.json
 * checks a file of songs known from records before it is handed to a learner.
 */
const SHELVES = ['jams', 'folk-rock', 'folk-blues', 'early', 'country', 'isles', 'tunes', 'pieces', 'originals', 'riffs'];
const only = process.env.ONLY?.split(',');

describe('the shelves, one at a time', () => {
  for (const shelf of SHELVES.filter((s) => !only || only.includes(s))) {
    it(shelf, async () => {
      const mod = (await import(`./shelves/${shelf}.ts`)) as Record<string, Song[]>;
      const songs = Object.values(mod).flat();
      const ids = songs.map((s) => s.id);
      expect(new Set(ids).size, 'ids are unique').toBe(ids.length);
      if (process.env.REPORT) console.log(songs.map(tuneReport).join('\n\n'));
      expect(songs.flatMap((s) => songFaults(s))).toEqual([]);
    });
  }
});

describe('a file of songs known from records', () => {
  const path = process.env.PACK;
  it.skipIf(!path)('is sound', () => {
    const songs = JSON.parse(readFileSync(path!, 'utf8')) as Song[];
    expect(Array.isArray(songs)).toBe(true);
    const ids = songs.map((s) => s.id);
    expect(new Set(ids).size, 'ids are unique').toBe(ids.length);
    if (process.env.REPORT) console.log(songs.map((s) => `${s.id}: ${s.title}, ${s.artist} ${s.year}, key ${s.key}${s.capo ? ` capo ${s.capo}` : ''}, level ${s.level}`).join('\n'));
    expect(songs.flatMap((s) => songFaults(s, { pack: true }))).toEqual([]);
  });
});
