// ============================================================================
// Ear practice: a new set of ear challenges every time, on any instrument.
//
// docs/PEDAGOGY.md calls matching a sound by ear the core skill, and a skill needs more
// repetitions than a fixed set of lessons can hold. This builds a short lesson (the coach
// runs it like any other) from the instrument's own ear challenges: each of those was
// written at settings where its control can be heard, so a generated round starts from one
// and moves the same control over the same ground, from another place or the other way.
//
//   rounds 1, 2   what changed from A to B? (name it: discrimination)
//   rounds 3 - 5  recreate the target (find it: production)
//
// The level follows the learner: smaller changes, a finer tolerance, then two and three
// controls at once. The lesson's id holds the instrument, the level and a seed, and the
// same id always builds the same lesson, so one interrupted by a reload can carry on.
// ============================================================================

import type { ControlSpec, ControlValue, KnobSpec, Lesson, LessonStep, PatchConnection, SliderSpec } from '@/types';
import type { DeviceModule } from '@/devices/types';
import { describeValue, normToValue, valueToNorm } from '@/lib/controls/mapping';
import { blockLabel, blockOfControl } from '@/lib/signalPathBlocks';
import type { StepSession } from '@/store/studio';

type Values = Record<string, ControlValue>;
type Dial = KnobSpec | SliderSpec;

/** `gap`: the change to hear, as a share of the authored one. `least`: never less than this much knob travel */
interface Level { controls: number; gap: number; least: number; tolerance: number; text: string }
export const EAR_LEVELS: Level[] = [
  { controls: 1, gap: 1, least: 0.3, tolerance: 0.12, text: 'one control, big changes' },
  { controls: 1, gap: 0.8, least: 0.24, tolerance: 0.1, text: 'one control, medium changes' },
  { controls: 1, gap: 0.6, least: 0.18, tolerance: 0.08, text: 'one control, small changes' },
  { controls: 2, gap: 1, least: 0.26, tolerance: 0.1, text: 'two controls at once' },
  { controls: 2, gap: 0.7, least: 0.2, tolerance: 0.08, text: 'two controls, smaller changes' },
  { controls: 3, gap: 0.7, least: 0.18, tolerance: 0.08, text: 'up to three controls' },
];
export const EAR_ROUNDS = 5;

/** One authored ear challenge: the settings around it, and where each control starts and ends */
interface Context { values: Values; patches: PatchConnection[]; controls: { id: string; from: ControlValue; to: ControlValue }[] }

const isDial = (s: ControlSpec | undefined): s is Dial => s?.type === 'knob' || s?.type === 'slider';

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const shuffled = <T,>(list: readonly T[], r: () => number): T[] => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

/**
 * The instrument's authored ear challenges with the settings each is heard at, found by walking
 * its lessons as a learner would. Instruments with patterns keep to the lessons that share one
 * set of patterns (the largest group), since a lesson starts from one.
 */
export function earContexts(mod: DeviceModule): { contexts: Context[]; data: unknown } {
  let found = walked.get(mod);
  if (!found) walked.set(mod, found = walkLessons(mod));
  return found;
}
const walked = new WeakMap<DeviceModule, { contexts: Context[]; data: unknown }>();

function walkLessons(mod: DeviceModule): { contexts: Context[]; data: unknown } {
  const specs = mod.spec.controls;
  const defaults: Values = {};
  Object.entries(specs).forEach(([id, c]) => { if ('default' in c && c.default !== undefined) defaults[id] = c.default as ControlValue; });
  const skip = new Set(Object.entries(specs).filter(([id, c]) => id === mod.transportControl || (c.type === 'button' && c.momentary)).map(([id]) => id));
  const groups = new Map<string, { contexts: Context[]; data: unknown }>();
  mod.lessons.forEach(l => {
    if (!l.start?.reset || !l.steps.some(s => s.match)) return;
    let values: Values = { ...defaults, ...(l.start.values ?? {}) };
    let patches: PatchConnection[] = [...(l.start.patches ?? [])];
    const found: Context[] = [];
    l.steps.forEach(s => {
      if (s.instance && s.instance !== l.device) return;
      if (s.setup) values = { ...values, ...s.setup };
      if (s.setupPatches) patches = [...s.setupPatches];
      const m = s.match;
      if (m && !m.pattern) {
        const before = values;
        values = { ...values, ...m.target };
        if (m.patches) patches = [...m.patches];
        const controls = m.controls
          .map(id => ({ id, from: before[id], to: m.target[id] }))
          .filter(c => {
            const spec = specs[c.id];
            if (mod.earSkip?.includes(c.id)) return false;
            if (isDial(spec)) return typeof c.from === 'number' && typeof c.to === 'number' && Math.abs(valueToNorm(spec, c.from) - valueToNorm(spec, c.to)) >= 0.08;
            return spec?.type === 'switch' && c.from !== c.to;
          });
        if (controls.length) found.push({ values: Object.fromEntries(Object.entries(values).filter(([id]) => !skip.has(id))), patches, controls });
      }
      if (s.control && s.targetValue !== undefined && !skip.has(s.control)) values = { ...values, [s.control]: s.targetValue };
      if (s.patchFrom && s.patchTo) patches = [...patches, { from: s.patchFrom, to: s.patchTo }];
      if (s.solution?.values && !s.solution.instance) values = { ...values, ...s.solution.values };
      if (s.solution?.patches) patches = [...patches, ...s.solution.patches];
    });
    const key = l.start.data === undefined ? '' : JSON.stringify(l.start.data);
    const g = groups.get(key) ?? { contexts: [], data: l.start.data };
    g.contexts.push(...found);
    groups.set(key, g);
  });
  return [...groups.values()].sort((a, b) => b.contexts.length - a.contexts.length)[0] ?? { contexts: [], data: undefined };
}

/** Can this instrument offer ear practice? (it needs a few authored ear challenges to draw on) */
export const hasEarPractice = (mod: DeviceModule) => earContexts(mod).contexts.length >= 4;

export const isEarPractice = (lesson: Pick<Lesson, 'id'> | undefined) => !!lesson?.id.startsWith('ear:');
export const earPracticeId = (device: string, level: number, seed: number) => `ear:${device}:${level}:${seed}`;

export function parseEarId(id: string): { device: string; level: number; seed: number } | null {
  const m = /^ear:([^:]+):(\d+):(\d+)$/.exec(id);
  return m ? { device: m[1], level: Number(m[2]), seed: Number(m[3]) } : null;
}

interface Move { id: string; start: ControlValue; target: ControlValue; way: 'up' | 'down' | 'switched' }

/** The same control over the same ground as the authored challenge, from another place and maybe the other way */
function move(spec: ControlSpec, c: Context['controls'][number], level: Level, r: () => number): Move {
  const [from, to] = r() < 0.5 ? [c.from, c.to] : [c.to, c.from];
  if (!isDial(spec)) return { id: c.id, start: from, target: to, way: 'switched' };
  const a = valueToNorm(spec, from as number), b = valueToNorm(spec, to as number);
  let lo = Math.min(a, b), hi = Math.max(a, b);
  // Authored for a finer ear than this level: widen it on both sides, so it still takes in the
  // stretch that was written to be heard
  const short = level.least - (hi - lo);
  if (short > 0) {
    lo = Math.max(0, Math.min(1 - level.least, lo - short / 2));
    hi = lo + level.least;
  }
  const gap = Math.max(level.least, (hi - lo) * level.gap);
  // anywhere within that ground
  const at = lo + r() * (hi - lo - gap);
  const up = b > a;
  const start = normToValue(spec, up ? at : at + gap), target = normToValue(spec, up ? at + gap : at);
  return { id: c.id, start, target, way: up ? 'up' : 'down' };
}

/** Build the practice lesson an id names. Undefined when the instrument has too little to draw on. */
export function earPractice(mod: DeviceModule, levelNo: number, seed: number): Lesson | undefined {
  const { contexts, data } = earContexts(mod);
  if (contexts.length < 4) return undefined;
  const n = Math.max(1, Math.min(EAR_LEVELS.length, Math.round(levelNo)));
  const level = EAR_LEVELS[n - 1];
  const specs = mod.spec.controls;
  const flow = mod.spec.signalFlow;
  const r = rng(seed * 7919 + n);
  const allControls = [...new Set(contexts.flatMap(c => c.controls.map(x => x.id)))];
  // Two knobs can carry the same legend (the Sub 37's DECAY, one per envelope): then say whose
  const label = (id: string) => {
    const own = specs[id].label;
    if (!Object.keys(specs).some(x => x !== id && specs[x].label === own)) return own;
    const part = flow.find(b => b.id === blockOfControl(flow, id));
    return part ? `${own} (${blockLabel(part)})` : own;
  };

  // Spread the rounds over different controls: walk a shuffled list, taking a new control when there is one
  const pick = (need: number, used: Set<string>): Context => {
    const pool = shuffled(contexts, r);
    const enough = pool.filter(c => c.controls.length >= need);
    const from = enough.length ? enough : pool.filter(c => c.controls.length === Math.max(...pool.map(p => p.controls.length)));
    return from.find(c => c.controls.some(x => !used.has(x.id))) ?? from[0];
  };

  const steps: LessonStep[] = [];
  const used = new Set<string>();
  for (let i = 0; i < 2; i++) {
    const ctx = pick(1, used);
    const c = shuffled(ctx.controls, r).sort((a, b) => Number(used.has(a.id)) - Number(used.has(b.id)))[0];
    used.add(c.id);
    const mv = move(specs[c.id], c, level, r);
    // A wrong answer from another part of the instrument, so two controls that sound alike never compete
    const mine = blockOfControl(flow, c.id);
    const others = shuffled(allControls.filter(x => x !== c.id && label(x) !== label(c.id)), r);
    // (a switch has one way to go, so its rival is a knob, with two: never fewer than three options)
    const fit = others.filter(x => mv.way !== 'switched' || isDial(specs[x]));
    const other = fit.find(x => blockOfControl(flow, x) !== mine) ?? fit[0];
    const say = (id: string, way: Move['way']) => (way === 'switched' ? `${label(id)} was switched` : `${label(id)} went ${way}`);
    const flip = (way: Move['way']): Move['way'] => (way === 'up' ? 'down' : 'up');
    const options = [say(c.id, mv.way)];
    if (mv.way !== 'switched') options.push(say(c.id, flip(mv.way)));
    if (other) options.push(...(isDial(specs[other]) ? [say(other, 'up'), say(other, 'down')] : [say(other, 'switched')]));
    steps.push({
      kind: 'listen', instruction: 'Play Before, then After. One control moved.',
      setup: { ...ctx.values, [c.id]: mv.start }, setupPatches: ctx.patches,
      listen: {
        a: { [c.id]: mv.start }, b: { [c.id]: mv.target }, labels: ['Before', 'After'],
        question: {
          question: 'Which one, and which way?', options, answer: 0,
          explain: `${label(c.id)} went from ${describeValue(specs[c.id], mv.start)} to ${describeValue(specs[c.id], mv.target)}. Play both again and listen for just that.`,
        },
      },
    });
  }
  for (let i = 2; i < EAR_ROUNDS; i++) {
    const ctx = pick(level.controls, used);
    const chosen = shuffled(ctx.controls, r).sort((a, b) => Number(used.has(a.id)) - Number(used.has(b.id))).slice(0, level.controls);
    chosen.forEach(c => used.add(c.id));
    const moves = chosen.map(c => move(specs[c.id], c, level, r));
    const names = moves.map(m => label(m.id)).join(', ');
    const target = Object.fromEntries(moves.map(m => [m.id, m.target]));
    steps.push({
      kind: 'match',
      instruction: moves.length === 1 ? `Recreate the target by ear, with ${names}.` : `Recreate the target by ear, with ${moves.length} controls.`,
      // (on a paged instrument, with the first one's page open)
      setup: { ...ctx.values, ...(mod.openControl?.(moves[0].id) ?? {}), ...Object.fromEntries(moves.map(m => [m.id, m.start])) }, setupPatches: ctx.patches,
      match: { target, controls: moves.map(m => m.id), tolerance: level.tolerance },
      hints: [
        'Flip between A and B. Is the target brighter or darker, longer or shorter, fuller or thinner?',
        moves.map(m => (m.way === 'switched' ? `${label(m.id)} is in another position` : `${label(m.id)} needs to go ${m.way}`)).join('. ') + '.',
        moves.map(m => `Try ${label(m.id)} near ${describeValue(specs[m.id], m.target)}`).join('. ') + '.',
      ],
    });
  }

  return {
    id: earPracticeId(mod.spec.id, n, seed), device: mod.spec.id, name: `Ear practice: level ${n}`,
    description: `${mod.spec.name}: ${level.text}.`, objective: `Hear ${level.text}, and find them on the panel.`,
    difficulty: n < 3 ? 'beginner' : n < 5 ? 'intermediate' : 'advanced', source: 'Synth Studio · ear practice, new every time', estimatedMinutes: 4,
    start: { reset: true, values: steps[0].setup, patches: steps[0].setupPatches, ...(data !== undefined ? { data } : {}) },
    steps,
  };
}

export interface EarResult { right: number; rounds: number; solved: number; from: number; to: number }

/** How a finished session went, and the level to go on to: up when nearly all of it came easily, down when little did */
export function earResult(lesson: Lesson, session: Record<number, StepSession>): EarResult {
  const from = parseEarId(lesson.id)?.level ?? 1;
  let right = 0, solved = 0;
  lesson.steps.forEach((s, i) => {
    const x = session[i];
    if (!x || x.shown) return;
    if (s.listen?.question) { if (x.answer === s.listen.question.answer) { right++; solved++; } }
    else if ((x.match?.score ?? 0) >= 1) { solved++; if ((x.attempts ?? 1) <= 2 && (x.hints ?? 0) < 2) right++; }
  });
  const rounds = lesson.steps.length;
  const to = right >= rounds - 1 ? Math.min(EAR_LEVELS.length, from + 1) : solved <= 1 ? Math.max(1, from - 1) : from;
  return { right, rounds, solved, from, to };
}
