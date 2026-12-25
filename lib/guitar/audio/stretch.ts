/**
 * A recording played slower, or quicker, without its notes going down or up.
 *
 * Played slower, the sound runs on as it is for a moment, then steps back a
 * hundredth of a second or two to a spot where the wave runs most nearly the
 * same, and crosses over to it (WSOLA, after Verhelst and Roelands, ICASSP
 * 1993). Done forty times a second at the right spots, the joins are not
 * heard.
 *
 * Music has drums and strums in it, and those are what a player keeps time
 * by. So every place in the recording where something is struck is found
 * first. No join is made across one, so nothing is struck twice, and the last
 * join before each is made so that it falls exactly when it is due.
 *
 * The same pass can move the pitch by a few hundredths of a tone, for a
 * record that was cut a little sharp or flat of the guitar in the room.
 */

export interface Sound {
  /** Samples a second. */
  rate: number;
  /** One or two channels, as whole numbers of two bytes. */
  channels: Int16Array[];
}

/** Seconds a join takes to cross from one spot to the other. */
const JOIN_S = 0.026;
/** Seconds the sound is left alone after something is struck. */
const AFTER_S = 0.04;
/** Seconds kept clear just before something is struck. */
const GUARD_S = 0.006;
/** How far the sound may run ahead of its place before it steps back. */
const DRIFT_S = 0.01;
/** How far either side of the place aimed for the best spot is looked for. */
const REACH_S = 0.0125;
/** Two things struck closer than this are one, as the strings of a strum are. */
const APART_S = 0.1;
/** The sound runs on in helpings of this length between one decision and the next. */
const RUN_S = 0.004;
const COARSE = 4;

/** Where something is struck in a recording, drums and strums, in samples from its start. */
export function strikes(sound: Sound): number[] {
  const { rate, channels } = sound;
  const n = channels[0].length;
  const w = Math.max(16, Math.round(rate * 0.005));
  const m = Math.floor(n / w);
  const a = channels[0];
  const b = channels[1] ?? channels[0];
  // The change from sample to sample, five thousandths of a second at a time. A hit is full of it and a held note is not.
  const e = new Float32Array(m);
  for (let k = 0; k < m; k++) {
    let sum = 0;
    for (let i = Math.max(2, k * w); i < (k + 1) * w; i += 2) {
      const d = a[i] + b[i] - a[i - 1] - b[i - 1];
      sum += d * d;
    }
    e[k] = sum;
  }
  // The loudest near each moment, so a quiet verse has its hits and the hiss between them has none.
  const near = Math.round(0.6 / 0.005);
  const peak = new Float32Array(m);
  let top = 0;
  const fall = Math.exp(-1 / near);
  for (let k = 0; k < m; k++) peak[k] = top = Math.max(e[k], top * fall);
  top = 0;
  for (let k = m - 1; k >= 0; k--) peak[k] = Math.max(peak[k], (top = Math.max(e[k], top * fall)));
  const rises: { k: number; by: number }[] = [];
  for (let k = 5; k < m; k++) {
    const before = (e[k - 2] + e[k - 3] + e[k - 4] + e[k - 5]) / 4;
    const by = e[k] - before;
    if (e[k] > 3 * before + 1e4 && e[k] > 0.04 * peak[k] && e[k] >= e[k - 1]) rises.push({ k, by });
  }
  // The strongest first, and nothing else close to one already taken.
  const apart = Math.round(APART_S / 0.005);
  const taken = new Uint8Array(m + apart + 1);
  const out: number[] = [];
  for (const r of rises.slice().sort((x, y) => y.by - x.by)) {
    if (taken[r.k]) continue;
    for (let k = Math.max(0, r.k - apart); k <= r.k + apart; k++) taken[k] = 1;
    // A strum is counted from its first string.
    let first = r.k;
    for (const s of rises) if (s.k < r.k && s.k >= r.k - 7 && s.by > 0.15 * r.by && s.k < first) first = s.k;
    // The very start of it, to a fraction of a thousandth of a second.
    let most = 0;
    const from = (first - 1) * w;
    for (let i = from; i < (first + 1) * w && i < n; i++) most = Math.max(most, Math.abs(a[i] + b[i] - a[i - 1] - b[i - 1]));
    let at = first * w;
    for (let i = from; i < (first + 1) * w && i < n; i++) {
      if (Math.abs(a[i] + b[i] - a[i - 1] - b[i - 1]) > 0.35 * most) {
        at = i;
        break;
      }
    }
    out.push(at);
  }
  return out.sort((x, y) => x - y);
}

export class Stretcher {
  readonly rate: number;
  private readonly ch: Int16Array[];
  private readonly n: number;
  /** Where things are struck. */
  private readonly hits: number[];
  /** Input samples passed for each one played, when nothing is stretched: the change of pitch. */
  private readonly step: number;
  private readonly join: number;
  private readonly run: number;
  private readonly rise: Float32Array;
  private readonly hold: Float32Array[];
  private held = 0;
  private size = 0;
  /** Where the sound ought to be, and where it will be if it simply runs on. */
  private due = 0;
  private natural = 0;
  private speed = 1;
  private next = 0;
  /** The hit the sound is set to land on. */
  private set = -1;

  /** `pitch` is how much higher the notes should come out: 1.005 for a little sharper. */
  constructor(sound: Sound, pitch = 1, hits: number[] = strikes(sound)) {
    this.rate = sound.rate;
    this.ch = sound.channels;
    this.n = sound.channels[0].length;
    this.hits = hits;
    this.step = pitch;
    this.join = Math.round(JOIN_S * sound.rate);
    this.run = Math.round(RUN_S * sound.rate);
    this.hold = this.ch.map(() => new Float32Array(this.join));
    this.rise = new Float32Array(this.join);
    for (let i = 0; i < this.join; i++) this.rise[i] = 0.5 - 0.5 * Math.cos((Math.PI * (i + 0.5)) / this.join);
  }

  /** Seconds of the recording that have been laid down so far. */
  get place(): number {
    return (this.due - this.held * this.speed * this.step) / this.rate;
  }

  /** How many seconds of the recording go by in each second played. */
  get pace(): number {
    return this.speed * this.step;
  }

  /** Begin at a place in the recording, in seconds, at a speed: 0.75 for three quarters. */
  seek(seconds: number, speed: number): void {
    this.speed = Math.max(0.25, Math.min(2, speed));
    this.due = seconds * this.rate;
    this.natural = this.due;
    this.held = 0;
    this.next = 0;
    this.set = -1;
  }

  /** One sample of the recording between two, for a pitch that is not its own. */
  private at(ch: Int16Array, x: number): number {
    const i = Math.floor(x);
    const f = x - i;
    if (f === 0) return i >= 0 && i < this.n ? ch[i] / 32768 : 0;
    if (i < 1 || i + 2 >= this.n) return i >= 0 && i < this.n ? ch[i] / 32768 : 0;
    const a = ch[i - 1];
    const b = ch[i];
    const c = ch[i + 1];
    const d = ch[i + 2];
    return (b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)))) / 32768;
  }

  private mono(i: number): number {
    if (i < 0 || i >= this.n) return 0;
    return this.ch.length === 2 ? this.ch[0][i] + this.ch[1][i] : this.ch[0][i];
  }

  /**
   * The place between `lo` and `hi` where the recording runs most like it does
   * at `like`, and how alike the two are. `strict` favours places near `aim`.
   */
  private match(like: number, aim: number, lo: number, hi: number, strict: number): { at: number; same: number } {
    const s = COARSE;
    const ref: number[] = [];
    let refE = 0;
    for (let i = 0; i < this.join; i += s) {
      const v = this.mono(like + i);
      ref.push(v);
      refE += v * v;
    }
    let best = -Infinity;
    let at = Math.round(Math.max(lo, Math.min(hi, aim)));
    let same = 0;
    const score = (from: number): void => {
      let xy = 0;
      let e = 0;
      for (let k = 0, i = from; k < ref.length; k++, i += s) {
        const v = this.mono(i);
        xy += ref[k] * v;
        e += v * v;
      }
      const c = xy / Math.sqrt(refE * e + 1e4);
      const v = c - strict * Math.abs(from - aim);
      if (v > best) {
        best = v;
        at = from;
        same = c;
      }
    };
    for (let x = Math.ceil(lo); x <= hi; x += s) score(x);
    const rough = at;
    for (let d = -s + 1; d < s; d++) if (d !== 0 && rough + d >= lo && rough + d <= hi) score(rough + d);
    return { at, same: Math.max(0, same) };
  }

  /** Lay down the next piece: a join, or a little more of the sound as it is. */
  private piece(): void {
    const { step, join: J, rate, hits } = this;
    const go = this.speed * step;
    const plain = Math.abs(this.speed - 1) < 1e-3;
    let from = this.natural;
    let same = 1;
    let len = this.run;
    if (!plain) {
      while (this.next < hits.length && hits[this.next] <= this.natural + 1) this.next++;
      while (this.next > 0 && hits[this.next - 1] > this.natural + 1) this.next--;
      const guard = GUARD_S * rate;
      const last = hits[this.next - 1] ?? -Infinity;
      const coming = hits[this.next] ?? Infinity;
      // Samples to be played before the next hit is reached, and before it is due.
      const reached = (coming - this.natural) / step;
      const wanted = (coming - this.due) / go;
      const off = this.natural - this.due;
      const clear = (this.natural - last) / step >= AFTER_S * rate;
      const room = reached >= J + guard;
      const lo = last + 2 * guard;
      const hi = coming - (J + guard) * step;
      const jump = (aim: number, reach: number, strict: number): boolean => {
        const a = Math.max(lo, aim - reach);
        const b = Math.min(hi, aim + reach);
        if (a > b) return false;
        const m = this.match(Math.round(this.natural), aim, a, b, strict);
        from = m.at;
        same = m.same;
        len = J;
        return true;
      };
      const drifted = Math.abs(off) > DRIFT_S * rate;
      if (this.set === coming || Math.abs(wanted - reached) <= 0.002 * rate) {
        // Already set to land the next hit when it is due. It is left alone until it has.
        this.set = coming;
      } else {
        // The last join before something is struck is made so the hit lands when it is due. It is made as soon as one is wanted with the hit in sight, and at the latest while there is still room.
        const sight = this.speed > 1 ? room && wanted < rate : (drifted && reached < 2.5 * J + guard) || reached < J + guard + this.run;
        if (clear && sight && reached > 0.4 * J && wanted >= J + guard && jump(coming - wanted * step, 0.005 * rate, 0.25 / (0.005 * rate))) {
          this.set = coming;
          // Over before the hit is reached on the side being left, or it would be heard there as well.
          len = Math.round(Math.min(J, reached - 0.003 * rate));
        } else if (clear && room && drifted) {
          // It has run ahead, or fallen behind. The step goes a little past where it ought to be, so the next is as long in coming as it can be.
          jump(this.due - Math.sign(off) * 0.6 * DRIFT_S * rate, REACH_S * rate, 0);
        } else if (Math.abs(off) > 0.15 * rate) {
          jump(this.due, REACH_S * rate, 0);
        }
      }
    }
    for (let c = 0; c < this.ch.length; c++) {
      const src = this.ch[c];
      const out = this.hold[c];
      if (from === this.natural) {
        if (step === 1 && from === Math.floor(from)) for (let i = 0, k = from; i < len; i++, k++) out[i] = k >= 0 && k < this.n ? src[k] / 32768 : 0;
        else for (let i = 0; i < len; i++) out[i] = this.at(src, from + i * step);
      } else {
        for (let i = 0; i < len; i++) {
          const up = this.rise[Math.floor((i * J) / len)];
          const down = 1 - up;
          // As loud across the join as on either side of it, however alike the two are.
          const g = 1 / Math.sqrt(up * up + down * down + 2 * same * up * down);
          out[i] = g * (down * this.at(src, this.natural + i * step) + up * this.at(src, from + i * step));
        }
      }
    }
    this.natural = from + len * step;
    this.due += len * go;
    this.held = len;
    this.size = len;
  }

  /** Fill as many samples as the arrays hold, one array a channel. A recording of one channel fills them all alike. */
  read(out: Float32Array[]): void {
    const want = out[0].length;
    let done = 0;
    while (done < want) {
      if (this.held === 0) this.piece();
      const a = this.size - this.held;
      const k = Math.min(this.held, want - done);
      for (let c = 0; c < out.length; c++) out[c].set(this.hold[Math.min(c, this.hold.length - 1)].subarray(a, a + k), done);
      this.held -= k;
      done += k;
    }
  }
}
