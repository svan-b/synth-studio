/**
 * The teacher's voice.
 *
 * With a guitar on the lap the eyes are often on the hands, not the screen.
 * So the app says what it shows: what to do next, and how a run went. The
 * voice was recorded ahead of time and comes with the app, a recording for
 * every line of the lessons and for the sentences the coach is put together
 * from (see words.ts). A line with something in it that no recording says,
 * such as the name of a song of the learner's own, is left to the voice built
 * into the device.
 *
 * The microphone hears the voice too. Where it would also thin its sound, as
 * on an iPad, the microphone steps aside while it speaks. Everywhere else
 * what is heard meanwhile is not taken for the guitar.
 */

import { listener } from '../input/listen';
import { Emitter } from '../util/emitter';
import { guitar } from './engine';
import { hold, instrument } from './instrument';
import { VOICE } from './voice-list';
import { clipName, piecesFor, wholeLine, type Piece } from './words';

/** Where the recordings are. */
const FOLDER = '/guitar/voice/';
/** Milliseconds to keep the microphone aside after a line is cut short, since most often another begins right away. */
const LINGER_MS = 450;
/** Seconds of sound kept unpacked. The files themselves are small, and many more of them are kept. */
const KEEP_SECONDS = 45;
const KEEP_FILES = 160;

let names: Set<string> | null = null;

/** Is there a recording by this name? */
export function hasClip(name: string): boolean {
  if (!names) {
    names = new Set();
    for (let i = 0; i + 8 <= VOICE.length; i += 8) names.add(VOICE.slice(i, i + 8));
  }
  return names.has(name);
}

interface Saying {
  /** Stop, and give the microphone back. */
  stop: () => void;
}

let now: Saying | null = null;
let began = -Infinity;
/** Lines that are about to be said. */
let due = 0;

/** Told whenever the voice begins or falls silent. */
export const voiceBus = new Emitter<boolean>();

/** Lines asked for that no recording says, for whoever keeps the recordings up to date. */
export const unsaid = new Set<string>();

function systemVoice(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

export function canSpeak(): boolean {
  return typeof window !== 'undefined' && (VOICE.length > 0 || systemVoice());
}

/** Is the voice speaking now, or about to? */
export function speaking(): boolean {
  return now !== null || due > 0;
}

/**
 * Say a line in a moment, unless it is taken back first. Until then the voice
 * already counts as speaking, so that whatever waits for it to finish does not
 * begin just ahead of it. Returns a function that takes the line back.
 */
export function speakSoon(line: string | string[], ms: number): () => void {
  due++;
  let waiting = true;
  const settle = () => {
    if (!waiting) return;
    waiting = false;
    due--;
  };
  const t = setTimeout(() => {
    settle();
    speak(line);
  }, ms);
  return () => {
    clearTimeout(t);
    settle();
  };
}

/** When the latest line was begun, by `performance.now()`. */
export function lastSpoke(): number {
  return began;
}

// ----------------------------------------------------------- the recordings

/** The files as they came, by name. */
const files = new Map<string, Promise<ArrayBuffer | null>>();
/** Those unpacked, the latest used last. */
const open = new Map<string, { ctx: AudioContext; clip: Clip }>();

interface Clip {
  buffer: AudioBuffer;
  /** Where the sound begins and ends in it, in seconds. The silence around it depends on who unpacks the file. */
  from: number;
  to: number;
}

function file(name: string): Promise<ArrayBuffer | null> {
  const had = files.get(name);
  if (had) {
    files.delete(name);
    files.set(name, had);
    return had;
  }
  if (typeof fetch === 'undefined') return Promise.resolve(null);
  const got = fetch(`${FOLDER}${name}.mp3`)
    .then((r) => (r.ok ? r.arrayBuffer() : null))
    .catch(() => null)
    .then((bytes) => {
      // One that did not come is asked for again the next time.
      if (!bytes) files.delete(name);
      return bytes;
    });
  files.set(name, got);
  if (files.size > KEEP_FILES) files.delete(files.keys().next().value as string);
  return got;
}

function edges(buffer: AudioBuffer): { from: number; to: number } {
  const data = buffer.getChannelData(0);
  let a = 0;
  let b = data.length - 1;
  while (a < b && Math.abs(data[a]) < 0.012) a++;
  while (b > a && Math.abs(data[b]) < 0.008) b--;
  return { from: Math.max(0, a / buffer.sampleRate - 0.02), to: Math.min(buffer.duration, b / buffer.sampleRate + 0.04) };
}

async function clip(name: string): Promise<Clip | null> {
  const ctx = guitar.ctx;
  if (!ctx) return null;
  const had = open.get(name);
  if (had && had.ctx === ctx) {
    open.delete(name);
    open.set(name, had);
    return had.clip;
  }
  const bytes = await file(name);
  if (!bytes) return null;
  try {
    // Unpacking takes the bytes away, so it is given a copy.
    const buffer = await ctx.decodeAudioData(bytes.slice(0));
    const made = { buffer, ...edges(buffer) };
    open.set(name, { ctx, clip: made });
    let total = 0;
    open.forEach((o) => (total += o.clip.buffer.duration));
    for (const key of Array.from(open.keys())) {
      if (total <= KEEP_SECONDS || key === name) break;
      total -= open.get(key)!.clip.buffer.duration;
      open.delete(key);
    }
    return made;
  } catch {
    return null;
  }
}

/** Have lines at hand, so that each is said the moment it is wanted. */
export function readyToSay(lines: Array<string | string[]>): void {
  const wanted = new Set<string>();
  for (const line of lines) piecesFor(line, hasClip)?.forEach((p) => wanted.add(p.name));
  // One after another, so that they do not hold up anything else that is being read.
  void Array.from(wanted).reduce<Promise<unknown>>((before, name) => before.then(() => file(name)), Promise.resolve());
}

function sayPieces(pieces: Piece[], instead: () => void): Saying {
  let over = false;
  let gain: GainNode | null = null;
  let release: (() => void) | null = null;
  let guard: ReturnType<typeof setTimeout> | null = null;
  const sources: AudioBufferSourceNode[] = [];
  const end = () => {
    if (over) return;
    over = true;
    if (guard) clearTimeout(guard);
    release?.();
    gain?.disconnect();
    finished(me);
  };
  const me: Saying = {
    stop: () => {
      if (over) return;
      over = true;
      clearTimeout(wait);
      if (guard) clearTimeout(guard);
      const ctx = guitar.ctx;
      if (ctx && gain && sources.length > 0) {
        gain.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
        for (const s of sources) s.stop(ctx.currentTime + 0.12);
        // What was to be let pass was the rest of the line.
        listener.unsuppress(ctx.currentTime + 0.3);
      }
      if (release) setTimeout(release, LINGER_MS);
    },
  };
  // The files are fetched while the microphone steps aside.
  for (const p of pieces) void file(p.name);
  const play = async () => {
    await guitar.unlock().catch(() => undefined);
    const clips = await Promise.all(pieces.map((p) => clip(p.name)));
    if (over) return;
    const ctx = guitar.ctx;
    const into = guitar.voiceInput;
    if (!ctx || !into || ctx.state !== 'running') {
      end();
      return;
    }
    if (clips.some((c) => c === null)) {
      end();
      instead();
      return;
    }
    gain = ctx.createGain();
    gain.connect(into);
    let t = ctx.currentTime + 0.06;
    clips.forEach((c, i) => {
      const { buffer, from, to } = c as Clip;
      t += pieces[i].pause;
      const s = ctx.createBufferSource();
      s.buffer = buffer;
      s.connect(gain!);
      s.start(t, from, to - from);
      sources.push(s);
      t += to - from;
    });
    sources[sources.length - 1].onended = end;
    listener.suppress(t + 0.25);
    // Should the sound be taken away in the middle, nobody waits for its end.
    guard = setTimeout(end, (t - ctx.currentTime) * 1000 + 1500);
  };
  // The chime of a run well played rings out first.
  const wait = setTimeout(() => {
    release = hold(() => void play());
  }, Math.max(0, instrument.chimeLeft() * 1000));
  return me;
}

// ----------------------------------------------------- the device's own voice

function pickVoice(): SpeechSynthesisVoice | null {
  let all: SpeechSynthesisVoice[] = [];
  try {
    all = speechSynthesis.getVoices();
  } catch {
    return null;
  }
  if (all.length === 0) return null;
  const want = (typeof navigator !== 'undefined' ? navigator.language : 'en-US').toLowerCase();
  const english = all.filter((v) => v.lang.toLowerCase().startsWith('en'));
  const pool = english.length > 0 ? english : all;
  const score = (v: SpeechSynthesisVoice) => (v.lang.toLowerCase() === want ? 4 : 0) + (/enhanced|premium/i.test(v.name) ? 3 : 0) + (v.localService ? 1 : 0) + (v.default ? 1 : 0);
  return pool.slice().sort((a, b) => score(b) - score(a))[0] ?? null;
}

function sayBySystem(text: string): Saying | null {
  if (!systemVoice()) return null;
  let hush: ReturnType<typeof setInterval> | null = null;
  let over = false;
  const close = () => {
    over = true;
    if (hush) clearInterval(hush);
  };
  const me: Saying = {
    stop: () => {
      if (over) return;
      close();
      try {
        speechSynthesis.cancel();
      } catch {
        /* nothing was being said */
      }
    },
  };
  const end = () => {
    if (over) return;
    close();
    finished(me);
  };
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const v = pickVoice();
    if (v) {
      u.voice = v;
      u.lang = v.lang;
    } else {
      u.lang = 'en-US';
    }
    u.rate = 0.95;
    u.onend = end;
    u.onerror = end;
    // Some devices never say that the voice has finished, so there is a longest time too.
    const started = Date.now();
    const longest = 4000 + text.length * 110;
    hush = setInterval(() => {
      if (Date.now() - started > longest) {
        end();
        return;
      }
      listener.suppress(guitar.now() + 0.35);
    }, 120);
    listener.suppress(guitar.now() + 0.5);
    speechSynthesis.speak(u);
    return me;
  } catch {
    close();
    return null;
  }
}

// ------------------------------------------------------------------ speaking

function finished(who: Saying): void {
  if (now !== who) return;
  now = null;
  voiceBus.emit(false);
}

/** Let one line take the place of another, and tell whoever listens if that begins or ends the talking. */
function change(next: Saying | null): void {
  const was = now;
  now = next;
  if (next) began = performance.now();
  // The new line has hold of the microphone before the old one lets it go, so that it is not opened for an instant in between.
  was?.stop();
  if ((was === null) !== (next === null)) voiceBus.emit(next !== null);
}

/** Stop speaking at once. */
export function stopSpeaking(): void {
  change(null);
}

/**
 * Say something, in place of whatever was being said. A line may come in
 * parts, such as a title and what stands under it. Returns whether it could.
 */
export function speak(line: string | string[]): boolean {
  if (!canSpeak()) return false;
  const text = wholeLine(line);
  if (!text) return false;
  const pieces = VOICE.length > 0 ? piecesFor(line, hasClip) : null;
  if (!pieces) unsaid.add(text);
  const next = pieces ? sayPieces(pieces, () => change(sayBySystem(text))) : sayBySystem(text);
  change(next);
  return next !== null;
}

/** Resolves once nothing is being said, or after a longest wait. */
export function whenQuiet(longestMs = 45000): Promise<void> {
  if (!speaking()) return Promise.resolve();
  return new Promise((resolve) => {
    const started = Date.now();
    const t = setInterval(() => {
      if (!speaking() || Date.now() - started > longestMs) {
        clearInterval(t);
        resolve();
      }
    }, 100);
  });
}

// ------------------------------------------------------- one word, in time

/** Have words ready to be said on a beat: unpacked, not only fetched. */
export function readyWords(words: string[]): void {
  void guitar
    .unlock()
    .then(() => Promise.all(words.map(clipName).filter(hasClip).map(clip)))
    .catch(() => undefined);
}

/**
 * Say a word so that it sounds at `when`, over whatever else is playing: a
 * chord called out ahead of its change. Nothing waits for it, and the music
 * makes room for as long as it lasts. Returns a function that takes it back.
 */
export function call(word: string, when: number): () => void {
  const ctx = guitar.ctx;
  const into = guitar.callInput;
  const had = open.get(clipName(word));
  if (!ctx || !into || !had || had.ctx !== ctx) {
    readyWords([word]);
    return () => undefined;
  }
  const s = ctx.createBufferSource();
  s.buffer = had.clip.buffer;
  s.connect(into);
  const at = Math.max(ctx.currentTime, when);
  const long = had.clip.to - had.clip.from;
  s.start(at, had.clip.from, long);
  const close = guitar.makeRoom(at, at + long);
  return () => {
    close();
    try {
      s.stop();
    } catch {
      /* it had not begun, or is over */
    }
  };
}
