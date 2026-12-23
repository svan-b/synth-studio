// ============================================================================
// Ear practice, key controls and lesson counts (part of `npm run validate`):
//   npx tsx scripts/practice-check.ts
// Builds many generated practices for every instrument and level, and checks each round can
// be heard, is not already solved, has one right answer, and that the same id builds the
// same lesson. Exit code 1 when anything is found.
// ============================================================================
import { DEVICES } from '../devices';
import type { DeviceModule } from '../devices/types';
import type { ControlValue } from '../types';
import { valueToNorm } from '../lib/controls/mapping';
import { EAR_LEVELS, EAR_ROUNDS, earContexts, earPractice, earResult, parseEarId } from '../lib/studio/earPractice';
import { LESSON_COUNTS } from '../lib/studio/lessonCounts';
import { dayKey, lastWeek, logDay } from '../lib/studio/practice';

const SEEDS = 60;
let failed = 0;
const bad = (m: string) => { if (++failed <= 40) console.log('  ' + m); };

(async () => {
  for (const entry of DEVICES) {
    const mod: DeviceModule = (await entry.load()).default;
    const specs = mod.spec.controls;
    if (LESSON_COUNTS[entry.id] !== undefined && LESSON_COUNTS[entry.id] !== mod.lessons.length) bad(`lib/studio/lessonCounts.ts says ${entry.id} has ${LESSON_COUNTS[entry.id]} lessons, it has ${mod.lessons.length}`);
    if (LESSON_COUNTS[entry.id] === undefined) continue;
    mod.lessons.forEach(l => { if (!l.id.startsWith(`${entry.id}-`)) bad(`${l.id}: progress counts lessons by the prefix "${entry.id}-"`); });

    const keys = mod.keyControls ?? [];
    if (keys.length < 5 || keys.length > 7) bad(`${entry.id}: ${keys.length} key controls (five to seven)`);
    keys.forEach(k => {
      if (!specs[k.id]) bad(`${entry.id}: key control "${k.id}" does not exist`);
      if (k.say.length > 22) bad(`${entry.id}: "${k.say}" is too long for its button (22 characters, one line)`);
      Object.keys(mod.openControl?.(k.id) ?? {}).forEach(c => { if (!specs[c]) bad(`${entry.id}: ${k.id} opens "${c}", which does not exist`); });
    });

    const { contexts } = earContexts(mod);
    const seen = new Set<string>();
    let built = 0;
    for (let level = 1; level <= EAR_LEVELS.length; level++) {
      for (let seed = 1; seed <= SEEDS; seed++) {
        const l = earPractice(mod, level, seed);
        const at = `${entry.id} level ${level} seed ${seed}`;
        if (!l) { bad(`${at}: nothing built`); continue; }
        built++;
        if (JSON.stringify(l) !== JSON.stringify(earPractice(mod, level, seed))) bad(`${at}: the same id builds two lessons`);
        const p = parseEarId(l.id);
        if (p?.device !== entry.id || p.level !== level || p.seed !== seed) bad(`${at}: id ${l.id} does not read back`);
        if (l.steps.length !== EAR_ROUNDS) bad(`${at}: ${l.steps.length} rounds`);
        l.steps.forEach((s, i) => {
          const from = s.setup as Record<string, ControlValue>;
          const to = s.match?.target ?? s.listen!.b;
          const ids = s.match?.controls ?? Object.keys(s.listen!.b);
          ids.forEach(id => {
            seen.add(id);
            const c = specs[id];
            const gap = c.type === 'knob' || c.type === 'slider' ? Math.abs(valueToNorm(c, from[id] as number) - valueToNorm(c, to[id] as number)) : from[id] === to[id] ? 0 : 1;
            const need = s.match ? (s.match.tolerance ?? 0.08) * 1.2 : 0.08;
            if (gap < need) bad(`${at} round ${i + 1}: ${id} moves ${(100 * gap).toFixed(0)} % of its travel, needs ${(100 * need).toFixed(0)} %`);
          });
          const q = s.listen?.question;
          if (q && (q.options.length < 3 || new Set(q.options).size !== q.options.length)) bad(`${at} round ${i + 1}: options ${q.options.join(' / ')}`);
        });
        const all = Object.fromEntries(l.steps.map((s, i) => [i, s.match ? { attempts: 1, match: { score: 1, off: [] } } : { answer: 0 }]));
        if (earResult(l, all).to !== Math.min(EAR_LEVELS.length, level + 1)) bad(`${at}: a perfect set does not move up`);
        if (earResult(l, {}).to !== Math.max(1, level - 1)) bad(`${at}: an empty set does not move down`);
      }
    }
    console.log(`${entry.id}: ${keys.length} key controls, ear practice from ${contexts.length} authored challenges, ${seen.size} controls, ${built} sets built`);
  }
  // The log counts days, in local time
  const noon = new Date(2026, 2, 29, 12).getTime(); // a clock-change day in Europe
  const log = logDay(logDay({}, 'ear', noon), 'ear', noon);
  if (log[dayKey(noon)].ear !== 2 || lastWeek(log, noon).filter(d => d.done).length !== 1 || new Set(lastWeek(log, noon).map(d => d.key)).size !== 7) bad('practice log: wrong days');
  console.log(`${failed} findings`);
  process.exit(failed ? 1 : 0);
})();
