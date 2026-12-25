/**
 * Music the learner has opened from files of their own.
 *
 * It is kept in the store with everything else of theirs, and handed over
 * here whenever it changes, so that the catalog can look it up like any other
 * piece without knowing about the store.
 */

import type { Piece } from './types';

/** How many are kept. More than anyone learns at once, and few enough to save in a moment. */
export const MOST_OWN = 60;

let pieces: Piece[] = [];

export function setOwnPieces(list: Piece[]): void {
  pieces = list;
}

/** The newest first. */
export function ownPieces(): Piece[] {
  return pieces;
}

export const isOwn = (id: string) => id.startsWith('own-');
