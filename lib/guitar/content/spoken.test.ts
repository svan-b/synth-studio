import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { VOICE } from '../audio/voice-list';
import { clipName, piecesFor } from '../audio/words';
import { allLessons, allSongs } from './catalog';
import { SAMPLE, lessonLines, titleSaid } from './spoken';

const names: string[] = VOICE.match(/.{8}/g) ?? [];
const has = (name: string) => names.includes(name);
const FOLDER = 'public/guitar/voice';

describe('the teacher\'s voice', () => {
  it('has a file for every recording it knows of, and none besides', () => {
    expect(new Set(names).size).toBe(names.length);
    expect(readdirSync(FOLDER).sort()).toEqual(names.map((n) => `${n}.mp3`).sort());
  });

  it('says every line of every lesson in one breath', () => {
    const missing = allLessons().flatMap((l) => lessonLines(l).filter((t) => !has(clipName(t))).map((t) => `${l.id}: ${t}`));
    expect(missing).toEqual([]);
  });

  it('knows the name of every lesson and every song', () => {
    const missing = [...allLessons().map((l) => l.title), ...allSongs().map((s) => titleSaid(s.id)), SAMPLE].filter((t) => !piecesFor(t, has));
    expect(missing).toEqual([]);
  });
});
