/**
 * The band's real instruments: a drum kit and a bass, recorded.
 *
 * The drums are the DRSKit by DrumGizmo.org (Creative Commons Attribution
 * 4.0), thirteen microphones mixed down to one for this app. The bass is the
 * fingered bass of the Fluid sound set by Frank Wen (MIT licence). Each drum
 * is here struck softly, firmly and hard, since a drum hit harder is not the
 * same sound made louder.
 *
 * They travel in one file of about three megabytes that comes with the app.
 * Until it has been read, or if it cannot be, the band plays the drums and
 * the bass the app makes for itself.
 */

export interface Recorded {
  rate: number;
  data: Float32Array;
}

export type Kit = Map<string, Recorded>;

/** The file: a line of JSON naming the sounds, then the sounds as whole numbers of two bytes. */
export function readKit(buffer: ArrayBuffer): Kit {
  const head = new DataView(buffer).getUint32(0, true);
  const list = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, head))) as { name: string; rate: number; n: number }[];
  const kit: Kit = new Map();
  let at = 4 + head;
  for (const s of list) {
    const ints = new Int16Array(buffer.slice(at, at + s.n * 2));
    const data = new Float32Array(s.n);
    for (let i = 0; i < s.n; i++) data[i] = ints[i] / 32768;
    kit.set(s.name, { rate: s.rate, data });
    at += s.n * 2;
  }
  return kit;
}

let loading: Promise<Kit | null> | null = null;

/** The recorded instruments, or null when they cannot be had. Asked for again, it tries again. */
export function loadKit(): Promise<Kit | null> {
  if (typeof fetch === 'undefined') return Promise.resolve(null);
  loading ??= fetch('/guitar/band.bin')
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('no kit'))))
    .then(readKit)
    .catch(() => {
      loading = null;
      return null;
    });
  return loading;
}

/** Which recordings of a drum to use for a hit of a given strength, softest first. Where there are two, they take turns. */
const LAYERS: Record<string, Array<{ upTo: number; use: number[] }>> = {
  kick: [
    { upTo: 0.62, use: [0] },
    { upTo: 0.88, use: [1] },
    { upTo: 1, use: [2] },
  ],
  snare: [
    { upTo: 0.72, use: [1] },
    { upTo: 0.9, use: [2, 3] },
    { upTo: 1, use: [4] },
  ],
  rim: [
    { upTo: 0.6, use: [0] },
    { upTo: 0.85, use: [1] },
    { upTo: 1, use: [2] },
  ],
  brush: [
    { upTo: 0.25, use: [0] },
    { upTo: 0.5, use: [1, 2] },
    { upTo: 1, use: [3] },
  ],
  hat: [
    { upTo: 0.35, use: [0] },
    { upTo: 0.8, use: [1, 2] },
    { upTo: 1, use: [3] },
  ],
  openhat: [
    { upTo: 0.7, use: [0] },
    { upTo: 1, use: [1] },
  ],
  ride: [
    { upTo: 0.4, use: [0] },
    { upTo: 0.8, use: [1, 2] },
    { upTo: 1, use: [3] },
  ],
  crash: [
    { upTo: 0.6, use: [0] },
    { upTo: 1, use: [1, 2] },
  ],
};

/** The recording to play for a hit: its name in the kit, or null when that drum was not recorded. */
export function layerFor(voice: string, velocity: number, turn: number): string | null {
  if (voice === 'tom') {
    // A fill goes down the drums: each hit in a row falls on the next.
    const drum = ['tom1', 'tom2', 'tom3'][turn % 3];
    return `${drum}:${velocity > 0.75 ? 1 : 0}`;
  }
  const rows = LAYERS[voice];
  if (!rows) return null;
  const row = rows.find((r) => velocity <= r.upTo) ?? rows[rows.length - 1];
  return `${voice}:${row.use[turn % row.use.length]}`;
}

/** The bass note recorded nearest to the one wanted, and how much faster to play it back to bring it there. */
export function bassFor(kit: Kit, midi: number): { name: string; speed: number } | null {
  let best: number | null = null;
  kit.forEach((_, name) => {
    if (!name.startsWith('bass:')) return;
    const root = Number(name.slice(5));
    // Taken down, a string sounds slack. Taken up a little, it does not.
    const far = (r: number) => (midi >= r ? midi - r : (r - midi) * 1.4);
    if (best === null || far(root) < far(best)) best = root;
  });
  return best === null ? null : { name: `bass:${best}`, speed: Math.pow(2, (midi - best) / 12) };
}
