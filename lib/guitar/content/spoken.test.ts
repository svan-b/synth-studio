import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { VOICE } from '../audio/voice-list';
import { clipName, piecesFor } from '../audio/words';
import { allLessons, allSongs } from './catalog';
import type { FollowResult } from '../engine/follow';
import { inWords } from '../learn/coach';
import { delayWords } from '../learn/delay';
import { TOP_CAPO, capoWords, fitWords, type Fit } from '../learn/singing';
import { bandWords } from '../learn/songbook';
import { sayChord } from '../music/chords';
import { changeAdvice } from '../music/score';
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

  // The coach's own lines are heard in lib/guitar/dev/beginner.test.ts. These are what the pages put together besides.
  it('has the words for what the pages put together', () => {
    const said: string[] = [];
    const run = (r: Partial<FollowResult>) => ({ kind: 'strum', mode: 'tempo', accuracy: 1, onTime: 1, biasMs: 0, clean: false, wrongTries: 0, unclearTries: 0, hintedSteps: 0, ...r }) as FollowResult;
    for (const kind of ['strum', 'notes'] as const) {
      for (const accuracy of [1, 0.9, 0.75, 0.5, 0.1]) for (const biasMs of [0, 80, -80]) for (const onTime of [1, 0]) said.push(inWords(run({ kind, accuracy, biasMs, onTime })));
      for (const wrongTries of [0, 1, 2, 3, 4, 9]) for (const hintedSteps of [0, 1, 2]) said.push(inWords(run({ kind, mode: 'wait', wrongTries, hintedSteps })));
      said.push(inWords(run({ kind, mode: 'wait', clean: true })), delayWords(run({ kind }), 150), delayWords(run({ kind }), -150));
    }
    for (let capo = 0; capo <= TOP_CAPO; capo++) {
      for (const before of [0, 2, 5]) said.push(capoWords(capo, before) ?? '');
      for (const over of [0, 1, 5]) for (const best of [true, false]) said.push(fitWords({ capo, over } as Fit, best));
    }
    for (const way of ['bar', 'beat', 'song'] as const) said.push(bandWords(way, false));
    for (const s of allSongs()) said.push(`Next in your set, ${titleSaid(s.id)}.`, `**${s.title}**, start to finish, with a band.`);
    for (const l of allLessons())
      for (const step of l.steps) {
        if (step.kind === 'changes') said.push(changeAdvice(step.from, step.to, step.variants));
        if (step.kind === 'strings') said.push(`Every string rang. That is a clean ${sayChord(step.chord)}.`);
      }
    expect(Array.from(new Set(said)).filter((t) => t !== '' && !piecesFor(t, has))).toEqual([]);
  });
});
