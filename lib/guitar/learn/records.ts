'use client';

/**
 * The recordings a learner has brought, kept beside the songs written out
 * from them so they can be played along to. They are the learner's own copies.
 * They stay on this device, and nothing sends them anywhere.
 */

import { blobStore } from '../util/blobs';

const store = blobStore('fretward-records');

export async function saveRecord(songId: string, blob: Blob): Promise<boolean> {
  // Ask that what is kept here is not cleared when the device runs short of room.
  try {
    await navigator.storage?.persist?.();
  } catch {
    /* kept as well as the browser allows */
  }
  return store.save(songId, blob);
}

export const loadRecord = (songId: string): Promise<Blob | null> => store.load(songId);
export const deleteRecord = (songId: string): Promise<void> => store.remove(songId);
export const recordsKept = (): Promise<string[]> => store.keys();
