/**
 * The tuner against recordings of real guitars: every open string of each guitar, put in and out
 * of tune, heard in several rooms, and fed to the tuner as the app feeds it.
 *
 * The recordings are not stored in the repository. To fetch a set (seven sampled guitars from two
 * public sample libraries, a few megabytes) and run this file:
 *
 *   scripts/fetch-guitar-strings.sh /path/to/strings
 *   GUITAR_STRINGS_DIR=/path/to/strings npx vitest run lib/guitar/tuning/strings.eval.test.ts
 *
 * Any folder will do that holds one folder per guitar, with E2.wav, A2.wav, D3.wav, G3.wav,
 * B3.wav and E4.wav in it: one pluck of each open string, left to ring. Recordings of your own
 * guitar through the iPad are the best test of all.
 *
 * Without GUITAR_STRINGS_DIR the whole file is skipped. With FULL=1 every tuning and room is
 * tried, which takes several minutes.
 */

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { cents, type StringNo } from '../music/theory';
import { ROOMS, STRING_FILE, detune, fromOnset, guitarsIn, listenTo, openHz, readWav, scene, truePitch } from './bench';
import { ORDER, TuningSession } from './follow';

const DIR = process.env.GUITAR_STRINGS_DIR ?? '';
const FULL = process.env.FULL === '1';
const run = DIR ? describe : describe.skip;

interface Run {
  guitar: string;
  string: StringNo;
  off: number;
  room: string;
  /** Was the string plucked the one asked for, or the one after it? */
  asked: 'this' | 'another';
  right: number;
  wrongString: number;
  wrongAmount: number;
  shownAs: Set<StringNo>;
  ticked: StringNo[];
}

run('the tuner on recorded guitars', () => {
  const guitars = guitarsIn(DIR).filter((g) => ORDER.every((s) => fs.existsSync(path.join(DIR, g, `${STRING_FILE[s]}.wav`))));
  const rooms = FULL ? ['close', 'armsLength', 'thin', 'far'] : ['close', 'armsLength'];
  const tunings = FULL ? [-300, -200, -100, -30, 0, 30, 100] : [-200, 0, 30];
  const runs: Run[] = [];

  it('has recordings to work on', () => {
    expect(guitars.length).toBeGreaterThan(0);
  });

  it(
    'hears every string of every guitar',
    () => {
      for (const guitar of guitars)
        for (const string of ORDER) {
          const w = readWav(path.join(DIR, guitar, `${STRING_FILE[string]}.wav`));
          const clean = fromOnset(w.data, w.rate);
          // Recordings are a few cents out themselves. Each is brought to the tuning being tried.
          const own = cents(truePitch(clean, w.rate, openHz(string)), openHz(string));
          for (const off of tunings) {
            const sound = detune(clean, off - own);
            for (const room of rooms) {
              const sig = scene(
                [
                  { sound, at: 1, seconds: 3 },
                  { sound, at: 4.5, seconds: 3 },
                ],
                w.rate,
                ROOMS[room],
                8,
              );
              for (const asked of ['this', 'another'] as const) {
                const session = new TuningSession(asked === 'this' ? string : string === 6 ? 5 : ((string + 1) as StringNo));
                const r: Run = { guitar, string, off, room, asked, right: 0, wrongString: 0, wrongAmount: 0, shownAs: new Set(), ticked: [] };
                for (const m of listenTo(sig, w.rate, session)) {
                  for (const e of m.events) if (e.kind === 'tuned') r.ticked.push(e.string);
                  if (!m.reading) continue;
                  r.shownAs.add(m.reading.string);
                  if (m.reading.string !== string) r.wrongString++;
                  else if (Math.abs(m.reading.off - off) > 15) r.wrongAmount++;
                  else r.right++;
                }
                runs.push(r);
              }
            }
          }
        }
      const sum = (list: Run[], f: (r: Run) => number) => list.reduce((n, r) => n + f(r), 0);
      const line = (name: string, list: Run[]) =>
        `${name.padEnd(34)} runs ${String(list.length).padStart(4)}  never right ${String(list.filter((r) => r.right === 0).length).padStart(3)}  showed a wrong string ${String(list.filter((r) => r.wrongString > 0).length).padStart(3)}  ticked a wrong string ${String(list.filter((r) => r.ticked.some((t) => t !== r.string)).length).padStart(2)}  moments right ${sum(list, (r) => r.right)} wrong ${sum(list, (r) => r.wrongString)}`;
      const fair = runs.filter(tellable);
      console.log([line('the string asked for', fair.filter((r) => r.asked === 'this')), line('another string than asked for', fair.filter((r) => r.asked === 'another')), ...ORDER.map((s) => line(`  string ${s}`, fair.filter((r) => r.string === s))), ...rooms.map((room) => line(`  ${room}`, fair.filter((r) => r.room === room)))].join('\n'));
    },
    3600000,
  );

  /**
   * What no tuner can tell: a B string three semitones flat is nearer the G string's note than its
   * own, and a string a tone or more flat, plucked while another string is asked for, is nobody's.
   */
  function tellable(r: Run): boolean {
    if (r.string === 2 && r.off <= -300) return false;
    if (r.asked === 'another' && r.off <= -200) return false;
    return true;
  }

  it('never ticks a string that was not the one plucked', () => {
    const bad = runs.filter(tellable).filter((r) => r.ticked.some((t) => t !== r.string));
    expect(bad.map((r) => `${r.guitar} string ${r.string} ${r.off} ${r.room}`)).toEqual([]);
  });

  it('never shows a flat low E as the D string', () => {
    const bad = runs.filter((r) => r.string === 6 && r.asked === 'this' && r.shownAs.has(4));
    expect(bad.map((r) => `${r.guitar} ${r.off} ${r.room}`)).toEqual([]);
  });

  it('reads the string asked for right in every room but the far one, and nearly always there', () => {
    const mine = runs.filter(tellable).filter((r) => r.asked === 'this');
    const near = mine.filter((r) => r.room !== 'far');
    expect(near.filter((r) => r.right === 0).map((r) => `${r.guitar} string ${r.string} ${r.off} ${r.room}`)).toEqual([]);
    const far = mine.filter((r) => r.room === 'far');
    if (far.length > 0) expect(far.filter((r) => r.right > 0).length / far.length).toBeGreaterThan(0.95);
  });

  it('ticks a string that is in tune', () => {
    const inTune = runs.filter((r) => r.asked === 'this' && r.off === 0 && r.room !== 'far');
    expect(inTune.filter((r) => r.ticked.includes(r.string)).length / inTune.length).toBeGreaterThan(0.95);
  });

  it('shows the wrong string for no more than a moment in a hundred', () => {
    const fair = runs.filter(tellable);
    const wrong = fair.reduce((n, r) => n + r.wrongString, 0);
    const right = fair.reduce((n, r) => n + r.right, 0);
    expect(wrong / (wrong + right)).toBeLessThan(0.01);
    // And where it does, only for an instant at the pluck: never for the length of a note.
    expect(Math.max(...fair.map((r) => r.wrongString))).toBeLessThan(16);
  });

  it('follows the string plucked when another was asked for', () => {
    const other = runs.filter(tellable).filter((r) => r.asked === 'another' && r.room !== 'far');
    expect(other.filter((r) => r.right > 0).length / other.length).toBeGreaterThan(0.98);
  });
});
