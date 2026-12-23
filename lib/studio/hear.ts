// ============================================================================
// "Hear it": what does this control do?
//
// Any control on any instrument, on the learner's own patch: the instrument plays its
// phrase while the control moves to its low end, up to its high end and back where it was.
// The answer to "what is this knob for" is a sound, so the app gives it as one.
//
// The control really moves, so the learner sees it too. It is not an edit (no undo entry),
// and touching the panel stops it and puts the control back.
// ============================================================================

import type { ControlSpec, ControlValue, KnobSpec, SliderSpec } from '@/types';
import { normToValue, valueToNorm } from '@/lib/controls/mapping';
import { transport } from '@/lib/audio/transport';
import { useStudioStore } from '@/store/studio';
import { withoutHistory } from './historyGate';
import { hub } from './hub';

/** Can it be heard by moving it? (cables, step data and one-shot buttons cannot) */
export function canHear(spec: ControlSpec | undefined): boolean {
  if (!spec) return false;
  if (spec.type === 'switch') return true;
  if (spec.type === 'button') return !spec.momentary;
  return spec.type === 'knob' || spec.type === 'slider';
}

/** Short of the end stops: full resonance or feedback howls, and says less about the control */
const LOW = 0.08, HIGH = 0.9;

let current: { stop: () => void } | null = null;
export const stopHearing = () => current?.stop();

/** Play it. Resolves true when it ran to the end, false when it was stopped. */
export function hearControl(instance: string, id: string, spec: ControlSpec): Promise<boolean> {
  stopHearing();
  hub.ensureAudio();
  const before = hub.valuesFor(instance)[id];
  const tc = hub.getModule(useStudioStore.getState().deviceOf(instance))?.transportControl;
  const playing = transport.playing || !!(tc && hub.valuesFor(instance)[tc]);
  const put = (v: ControlValue) => withoutHistory(() => hub.setControl(instance, id, v));

  // [time in seconds, travel 0..1] for a dial, or [time, value] for a switch
  let total: number;
  let at: (t: number) => ControlValue;
  if (spec.type === 'knob' || spec.type === 'slider') {
    const s = spec as KnobSpec | SliderSpec;
    const n0 = valueToNorm(s, before as number);
    const path: [number, number][] = [[0, n0], [0.5, LOW], [1.4, LOW], [3.4, HIGH], [4.3, HIGH], [5, n0], [5.6, n0]];
    total = 5.6;
    at = t => {
      const i = Math.max(1, path.findIndex(p => p[0] >= t));
      const [t0, a] = path[i - 1], [t1, b] = path[i];
      return normToValue(s, a + (b - a) * Math.min(1, Math.max(0, (t - t0) / (t1 - t0))));
    };
  } else {
    const all: ControlValue[] = spec.type === 'switch' ? spec.options.map((_, i) => i) : [false, true];
    const others = all.filter(v => v !== before).slice(0, 5);
    const order = [before, ...others, before];
    total = order.length * 1.3;
    at = t => order[Math.min(order.length - 1, Math.floor(t / 1.3))];
  }

  // The phrase repeats under the whole move (a running sequence is its own phrase)
  const PHRASE = 2.7;
  let next = 0;
  const t0 = performance.now();
  let raf = 0;
  return new Promise(resolve => {
    let ended = false;
    const end = (full: boolean) => {
      if (ended) return;
      ended = true;
      current = null;
      cancelAnimationFrame(raf);
      put(before);
      if (!playing) hub.stopAudition();
      resolve(full);
    };
    current = { stop: () => end(false) };
    let last: ControlValue | undefined;
    const frame = () => {
      const t = (performance.now() - t0) / 1000;
      if (t >= total) { end(true); return; }
      if (!playing && t >= next) { next += PHRASE; hub.audition(instance, null, { ms: Math.min(PHRASE, total - t) * 1000 }); }
      const v = at(t);
      if (v !== last) { last = v; put(v); }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  });
}
