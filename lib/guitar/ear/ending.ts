/**
 * When has a song played in the room come to its end?
 *
 * The level of the room is followed while the song plays. The song is over
 * when some seconds have been near silent, or quieter than the song and as
 * steady as only an empty room is. A quiet verse is neither: music rises and
 * falls, however softly it is played.
 */

/** Seconds of quiet that mean the song is over. */
const QUIET_S = 4;
/** Nothing ends before this many seconds. */
const EARLIEST_S = 25;
/** The longest a song is listened to, in seconds. */
export const LONGEST_S = 8 * 60;
/** Decibels under the song that count as silence, and as the sound of the room alone if it holds steady to within so many. */
const SILENT = 24;
const UNDER = 11;
const STEADY = 5.5;

export class Ending {
  private readonly levels: number[] = [];
  private recent: { s: number; db: number }[] = [];

  /** The level of the song where it is playing, in decibels under full scale. */
  get usual(): number {
    if (this.levels.length === 0) return -120;
    const sorted = this.levels.slice().sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length * 0.6)];
  }

  /** Told the level some ten times a second, and the seconds gone by. Says whether the song is over. */
  feed(db: number, seconds: number): boolean {
    this.levels.push(db);
    this.recent.push({ s: seconds, db });
    while (this.recent.length > 1 && this.recent[1].s <= seconds - QUIET_S) this.recent.shift();
    if (seconds >= LONGEST_S) return true;
    if (seconds < EARLIEST_S || seconds - this.recent[0].s < QUIET_S) return false;
    let top = -Infinity;
    let low = Infinity;
    for (const r of this.recent) {
      top = Math.max(top, r.db);
      low = Math.min(low, r.db);
    }
    const usual = this.usual;
    return top < usual - SILENT || (top < usual - UNDER && top - low < STEADY);
  }
}
