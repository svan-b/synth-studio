/** Turns an opened sheet into a piece, of the same kind as the app's own, to be learned the same way. */

import type { Piece } from '../content/types';
import { phrasesOf } from '../learn/phrases';
import { dayKey } from '../util/emitter';
import { arrange } from './arrange';
import { stageOf } from './level';
import { defaultChoice, type Choice, type Sheet } from './sheet';

/** A name for the piece that no other has: when it was opened, and a little chance. */
function newId(): string {
  return `own-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function pieceFrom(sheet: Sheet, choice: Choice = defaultChoice(sheet), today: string = dayKey()): Piece {
  const { source, score, changes, level, needs } = arrange(sheet, choice);
  const { key, time, tempo, ...rest } = source;
  return {
    id: newId(),
    title: sheet.title,
    ...(sheet.composer ? { composer: sheet.composer } : {}),
    stage: stageOf(level),
    key: key ?? 'C',
    time: time ?? [4, 4],
    tempo: tempo ?? score.tempo,
    ...rest,
    sections: phrasesOf(score).map(([from, to]) => [from + 1, to + 1]),
    shelf: 'own',
    needs,
    own: { on: today, said: changes },
  };
}
