'use client';
// ============================================================================
// Today: what to do now, in about ten minutes.
//
// Opening the app used to leave the learner in front of a panel, choosing between a list of
// lessons and a review they may not know they need. This picks for them, in the order that
// helps most (docs/PEDAGOGY.md: retrieval, then the ear, then something new), and shows the
// week and how far they are on each instrument. Days practised are counted, never a streak
// that can be lost.
// ============================================================================

import { useMemo } from 'react';
import type { Lesson } from '@/types';
import type { DeviceModule } from '@/devices/types';
import { DEVICES } from '@/devices';
import { dueReviewItems, useStudioStore } from '@/store/studio';
import { dayKey, lastWeek } from '@/lib/studio/practice';
import { EAR_LEVELS, hasEarPractice } from '@/lib/studio/earPractice';
import { LESSON_COUNTS } from '@/lib/studio/lessonCounts';

interface Props {
  module: DeviceModule | null;
  /** The next lesson on this instrument */
  next?: Lesson;
  onStart: (lesson: Lesson) => void;
  onResume: () => void;
  onReview: () => void;
  onEar: () => void;
  onDevice: (device: string) => void;
}

export default function Today({ module, next, onStart, onResume, onReview, onEar, onDevice }: Props) {
  const paused = useStudioStore(s => s.pausedLesson);
  const review = useStudioStore(s => s.review);
  const practice = useStudioStore(s => s.practice);
  const ear = useStudioStore(s => s.ear);
  const completed = useStudioStore(s => s.completedLessons);
  const due = dueReviewItems(review).length;
  const week = lastWeek(practice);
  const today = practice[dayKey()] ?? {};
  const days = week.filter(d => d.done).length;
  const canEar = useMemo(() => !!module && hasEarPractice(module), [module]);
  const skill = module ? ear[module.spec.id] : undefined;
  const level = skill?.level ?? 1;
  const name = module?.spec.name ?? 'this instrument';
  const started = DEVICES.filter(d => LESSON_COUNTS[d.id]).map(d => ({
    ...d, total: LESSON_COUNTS[d.id], done: completed.filter(id => id.startsWith(`${d.id}-`)).length,
  }));
  // Ears before the first lesson have nothing to go on: the lesson comes first for a newcomer
  const fresh = !completed.length;

  const items: { key: string; title: string; detail: string; minutes: string; done: string; run: () => void }[] = [];
  if (paused) items.push({
    key: 'resume', title: `Carry on: ${paused.name}`, detail: `You stopped at step ${paused.step + 1} of ${paused.steps}.`, minutes: '', done: '', run: onResume,
  });
  if (due) items.push({
    key: 'review', title: `Recall ${due} question${due === 1 ? '' : 's'}`, detail: 'From lessons you finished, just as they start to fade.', minutes: `${Math.max(1, Math.round(due / 3))} min`, done: '', run: onReview,
  });
  const lessonItem = next && !paused && {
    key: 'lesson', title: next.name, detail: next.objective ?? next.description, minutes: next.estimatedMinutes ? `${next.estimatedMinutes} min` : '', done: today.lessons ? `${today.lessons} lesson${today.lessons === 1 ? '' : 's'} done today` : '', run: () => onStart(next),
  };
  const earItem = canEar && {
    key: 'ear', title: `Train your ear on the ${name}`, detail: `Level ${level} of ${EAR_LEVELS.length}: ${EAR_LEVELS[level - 1].text}. New sounds every time.`, minutes: '4 min', done: today.ear ? 'done today' : '', run: onEar,
  };
  (fresh ? [lessonItem, earItem] : [earItem, lessonItem]).forEach(x => { if (x) items.push(x); });
  // What is still open leads
  const open = items.findIndex(i => !i.done);

  return (
    <div data-today>
      <section aria-label="Today" className="mb-4">
        <div className="flex items-center justify-between gap-3 mb-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-gray-300">Today</h4>
          <div className="flex items-center gap-1.5" role="img" aria-label={`You practised on ${days} of the last 7 days`}>
            {week.map(d => (
              <span key={d.key} className={`w-6 h-6 rounded-full text-[10px] font-bold flex items-center justify-center ${d.done ? 'bg-teaching-current text-black' : 'bg-[#1a1a1a] text-gray-500'} ${d.today ? 'ring-1 ring-gray-400' : ''}`}>{d.label}</span>
            ))}
          </div>
        </div>
        <ol className="space-y-1.5">
          {items.map((it, i) => (
            <li key={it.key}>
              <button
                onClick={it.run}
                data-today-item={it.key}
                className={`w-full min-h-[56px] flex items-center gap-3 text-left px-3 py-2 rounded-lg border ${i === open ? 'border-teaching-current bg-[#132013] hover:bg-[#183018]' : 'border-[#333] bg-[#1a1a1a] hover:bg-[#242424]'}`}
              >
                <span aria-hidden="true" className={`shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-[13px] font-bold ${it.done ? 'bg-teaching-current text-black' : i === open ? 'border-2 border-teaching-current text-teaching-current' : 'border border-[#555] text-gray-400'}`}>
                  {it.done ? '✓' : i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-white">{it.key === 'lesson' && it.done ? `Next: ${it.title}` : it.title}{it.done && <span className="font-normal text-green-300"> · {it.done}</span>}</span>
                  <span className="block text-[12px] text-gray-400 leading-snug">{it.detail}</span>
                </span>
                {it.minutes && <span className="shrink-0 text-[11px] text-gray-400">{it.minutes}</span>}
              </button>
            </li>
          ))}
        </ol>
      </section>

      <section aria-label="Your instruments" className="mb-4">
        <h4 className="text-xs font-bold uppercase tracking-wider text-gray-300 mb-1.5">Your instruments</h4>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {started.map(d => (
            <button
              key={d.id}
              onClick={() => onDevice(d.id)}
              aria-current={d.id === module?.spec.id ? 'true' : undefined}
              className={`min-h-[52px] text-left px-2.5 py-1.5 rounded-lg border ${d.id === module?.spec.id ? 'border-[#777] bg-[#262626]' : 'border-[#333] bg-[#1a1a1a] hover:bg-[#242424]'}`}
            >
              <span className="flex justify-between items-baseline gap-2">
                <span className="text-[12px] font-bold text-white truncate">{d.name.replace(' MKII', '')}</span>
                <span className="shrink-0 text-[11px] text-gray-400 tabular-nums">{d.done}/{d.total}</span>
              </span>
              <span className="mt-1.5 block h-1 rounded-full bg-[#333] overflow-hidden"><span className="block h-full bg-teaching-current" style={{ width: `${(100 * d.done) / d.total}%` }} /></span>
              <span className="mt-1 block text-[10px] text-gray-500">{ear[d.id] ? `Ear level ${ear[d.id].level}` : 'Ear not tried yet'}</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
