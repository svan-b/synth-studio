/**
 * Takes the app's own sound out of what the microphone hears.
 *
 * When the app plays along with an acoustic piano, its sound leaves the
 * speaker and comes back in through the microphone, changed by the speaker and
 * the room and a moment late. What the app plays is known exactly, so how it
 * is changed on the way can be learned while it plays, and then taken off. The
 * sound of the piano is left as it was.
 *
 * This is the usual echo canceller of a telephone, in the form that copes with
 * someone speaking all the time (a Kalman filter in the frequency domain, split
 * into short blocks). Here the learner is the one who never stops.
 */

import { FFT } from './fft';

/** Samples taken at a time. At 24 kHz this is 21 ms, one block of the microphone. */
export const ECHO_HOP = 512;
const SIZE = 2 * ECHO_HOP;
const BINS = ECHO_HOP + 1;
/** The longest way from the speaker back to the microphone that is followed, in seconds. */
const REACH = 0.2;
/** How much of what was learned is still believed a block later. The speaker and the room change slowly, if at all. */
const KEEP = 0.999;
/** How unsure the first guess is. */
const UNSURE = 0.3;
/** How slowly the level of everything else in the room is taken to fall. */
const LINGER = 0.9;

export class EchoCanceller {
  private readonly fft = new FFT(SIZE);
  private readonly parts: number;
  /** What the app played in the last blocks, newest at `head`. */
  private readonly xr: Float64Array[] = [];
  private readonly xi: Float64Array[] = [];
  private head = 0;
  /** What becomes of it on the way back, block by block of delay, and how unsure that still is. */
  private readonly wr: Float64Array[] = [];
  private readonly wi: Float64Array[] = [];
  private readonly unsure: Float64Array[] = [];
  /** How loud everything but the app is, for each frequency. */
  private readonly rest = new Float64Array(BINS);
  private readonly before = new Float64Array(ECHO_HOP);
  private readonly re = new Float64Array(SIZE);
  private readonly im = new Float64Array(SIZE);
  private readonly yr = new Float64Array(BINS);
  private readonly yi = new Float64Array(BINS);
  private readonly er = new Float64Array(BINS);
  private readonly ei = new Float64Array(BINS);
  private readonly spread = new Float64Array(BINS);

  constructor(sampleRate: number) {
    this.parts = Math.ceil((REACH * sampleRate) / ECHO_HOP) + 1;
    for (let b = 0; b < this.parts; b++) {
      this.xr.push(new Float64Array(BINS));
      this.xi.push(new Float64Array(BINS));
      this.wr.push(new Float64Array(BINS));
      this.wi.push(new Float64Array(BINS));
      this.unsure.push(new Float64Array(BINS).fill(UNSURE));
    }
  }

  /**
   * One block. `mic` is what the microphone heard and `own` what the app played
   * in the same moments. `clean` receives the one without the other, and `echo`
   * what was taken out.
   */
  process(mic: Float32Array, own: Float32Array, clean: Float32Array, echo: Float32Array): void {
    const { re, im, yr, yi, er, ei, rest, spread, parts, before } = this;
    this.head = (this.head + parts - 1) % parts;
    for (let i = 0; i < ECHO_HOP; i++) {
      re[i] = before[i];
      re[ECHO_HOP + i] = own[i];
      before[i] = own[i];
    }
    im.fill(0);
    this.fft.transform(re, im);
    this.xr[this.head].set(re.subarray(0, BINS));
    this.xi[this.head].set(im.subarray(0, BINS));

    let loud = 0;
    for (let b = 0; b < parts; b++) {
      const xr = this.xr[b];
      const xi = this.xi[b];
      for (let k = 0; k < BINS; k += 4) loud += xr[k] * xr[k] + xi[k] * xi[k];
    }
    if (loud < 1e-6) {
      // The app is silent, so there is nothing to take out and nothing to learn.
      clean.set(mic);
      echo.fill(0);
      return;
    }

    // What the app's sound should have become by now.
    yr.fill(0);
    yi.fill(0);
    for (let b = 0; b < parts; b++) {
      const at = (this.head + b) % parts;
      const xr = this.xr[at];
      const xi = this.xi[at];
      const wr = this.wr[b];
      const wi = this.wi[b];
      for (let k = 0; k < BINS; k++) {
        yr[k] += xr[k] * wr[k] - xi[k] * wi[k];
        yi[k] += xr[k] * wi[k] + xi[k] * wr[k];
      }
    }
    this.back(yr, yi);
    for (let i = 0; i < ECHO_HOP; i++) {
      echo[i] = re[ECHO_HOP + i];
      clean[i] = mic[i] - echo[i];
    }

    // What is left is the learner, the room, and whatever has not been learned yet.
    for (let i = 0; i < ECHO_HOP; i++) {
      re[i] = 0;
      re[ECHO_HOP + i] = clean[i];
    }
    im.fill(0);
    this.fft.transform(re, im);
    for (let k = 0; k < BINS; k++) {
      er[k] = re[k];
      ei[k] = im[k];
      const e = er[k] * er[k] + ei[k] * ei[k];
      rest[k] = Math.max(e, LINGER * rest[k] + (1 - LINGER) * e);
      spread[k] = rest[k] + 1e-9;
    }
    for (let b = 0; b < parts; b++) {
      const at = (this.head + b) % parts;
      const xr = this.xr[at];
      const xi = this.xi[at];
      const p = this.unsure[b];
      for (let k = 0; k < BINS; k++) spread[k] += 0.5 * p[k] * (xr[k] * xr[k] + xi[k] * xi[k]);
    }

    // Learn from it: much where the app is loud and little is known, hardly at all where the learner is louder.
    for (let b = 0; b < parts; b++) {
      const at = (this.head + b) % parts;
      const xr = this.xr[at];
      const xi = this.xi[at];
      const wr = this.wr[b];
      const wi = this.wi[b];
      const p = this.unsure[b];
      for (let k = 0; k < BINS; k++) {
        const g = p[k] / spread[k];
        yr[k] = g * (xr[k] * er[k] + xi[k] * ei[k]);
        yi[k] = g * (xr[k] * ei[k] - xi[k] * er[k]);
        p[k] *= KEEP * (1 - 0.5 * g * (xr[k] * xr[k] + xi[k] * xi[k]));
      }
      // Each part answers for its own stretch of delay and no other.
      this.back(yr, yi);
      re.fill(0, ECHO_HOP);
      im.fill(0);
      this.fft.transform(re, im);
      for (let k = 0; k < BINS; k++) {
        wr[k] += re[k];
        wi[k] += im[k];
        p[k] += (1 - KEEP) * (wr[k] * wr[k] + wi[k] * wi[k]);
      }
    }
  }

  /** From a spectrum back to sound, left in `re`. */
  private back(ar: Float64Array, ai: Float64Array): void {
    const { re, im } = this;
    for (let k = 0; k < BINS; k++) {
      re[k] = ar[k] / SIZE;
      im[k] = -ai[k] / SIZE;
      if (k > 0 && k < ECHO_HOP) {
        re[SIZE - k] = re[k];
        im[SIZE - k] = -im[k];
      }
    }
    this.fft.transform(re, im);
  }
}
