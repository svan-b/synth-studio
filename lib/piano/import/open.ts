/**
 * Opens a sheet music file, whatever kind it turns out to be.
 *
 * The kind is told from what is in the file and never from its name, since
 * names get lost on their way between apps. A file that cannot be opened is
 * answered with a sentence that says what to do instead.
 */

import { isMidi, readMidi } from './midifile';
import { readMusicXml } from './musicxml';
import type { Sheet } from './sheet';
import { isZip, unzip } from './unzip';
import { child, children, parseXml } from './xml';

/** Something the learner is told as it stands. */
export class CannotOpen extends Error {}

/** Larger than any score, and smaller than what would bring the page to a halt. */
const MOST_BYTES = 20_000_000;
const MOST_MEASURES = 600;
const MOST_NOTES = 12_000;

const HOW = 'In MuseScore or another notation program, choose Export and then MusicXML, and open that file here.';

const starts = (bytes: Uint8Array, text: string) => Array.from(text).every((c, i) => bytes[i] === c.charCodeAt(0));

/** The text of a file, in whichever alphabet it says it is written. */
function textIn(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  const said = /encoding=["']([\w-]+)["']/.exec(new TextDecoder('latin1').decode(bytes.subarray(0, 200)))?.[1];
  try {
    // A file that calls itself UTF-16 and could be read this far is not.
    return new TextDecoder(said && !/utf-?16/i.test(said) ? said : 'utf-8').decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

/** The score inside a compressed file, by the list of contents it carries, or the first that looks like one. */
async function scoreIn(bytes: Uint8Array): Promise<Uint8Array> {
  const entries = unzip(bytes);
  if (entries.some((e) => /\.mscx$/i.test(e.name))) throw new CannotOpen(`This is a MuseScore file, which only MuseScore can read. ${HOW}`);
  const contents = entries.find((e) => e.name === 'META-INF/container.xml');
  let path: string | undefined;
  if (contents) {
    try {
      const root = parseXml(textIn(await contents.read()));
      const files = children(child(root, 'rootfiles'), 'rootfile');
      path = (files.find((f) => /musicxml/i.test(f.attrs['media-type'] ?? 'musicxml')) ?? files[0])?.attrs['full-path'];
    } catch {
      path = undefined;
    }
  }
  const score = entries.find((e) => e.name === path) ?? entries.find((e) => /\.(musicxml|xml)$/i.test(e.name) && !e.name.startsWith('META-INF')) ?? entries.find((e) => /\.midi?$/i.test(e.name));
  if (!score) throw new CannotOpen(`There is no sheet music in this file. ${HOW}`);
  return score.read();
}

/** Read a file of sheet music. Rejects with `CannotOpen` where it is not one, or is too much. */
export async function openMusic(file: string, data: Uint8Array): Promise<Sheet> {
  if (data.length === 0) throw new CannotOpen('This file is empty.');
  if (data.length > MOST_BYTES) throw new CannotOpen('This file is too large to be one piece of sheet music.');
  if (starts(data, '%PDF')) throw new CannotOpen(`A PDF is a picture of the page, and this app needs the notes themselves. If you have the piece in a notation program, open it there. ${HOW}`);
  if (starts(data, '\x89PNG') || (data[0] === 0xff && data[1] === 0xd8) || starts(data, 'GIF8')) throw new CannotOpen(`This is a picture, and this app needs the notes themselves. ${HOW}`);
  try {
    let bytes = data;
    let name = file;
    if (isZip(bytes)) {
      bytes = await scoreIn(bytes);
      name = file;
    }
    const sheet = isMidi(bytes) ? readMidi(bytes, name) : readMusicXml(textIn(bytes), name);
    const notes = sheet.staves.reduce((a, s) => a + s.notes, 0);
    if (notes === 0) throw new CannotOpen('There are no notes in this file that a piano can play.');
    if (sheet.measures.length > MOST_MEASURES || Math.max(...sheet.staves.map((s) => s.notes)) > MOST_NOTES) {
      throw new CannotOpen('This is a very long piece. Save one movement or one song of it as a file of its own, and open that.');
    }
    return sheet;
  } catch (e) {
    if (e instanceof CannotOpen) throw e;
    throw new CannotOpen(`This file could not be read as sheet music. ${HOW}`);
  }
}
