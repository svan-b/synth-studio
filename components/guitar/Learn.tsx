'use client';

/**
 * The course: the next lesson first, then short exercises, then every lesson
 * of every stage, to take again or to skip as the learner likes. A stage that
 * is done folds up to one line, so what is on now stands near the top. The last
 * stages are roads of their own, which open together and go in any order.
 */

import { useState } from 'react';
import { LAST_OF_COURSE, allStages, getLesson, lessonOrder, lessonUnlocked, nextUp, roads } from '@/lib/guitar/content/catalog';
import { DRILL_LABEL, DRILL_LESSON, touchedOn, type DrillKind } from '@/lib/guitar/learn/planner';
import { useGuitar } from '@/lib/guitar/learn/store';
import type { Activity } from './Screens';
import { SleeveArt, inksOf } from './Sleeve';
import { Icon } from './ui';

const DRILL_ICON: Record<DrillKind, JSX.Element> = {
  changes: <Icon.Repeat size={26} />,
  rhythm: <Icon.Pulse size={26} />,
  recall: <Icon.Hand size={26} />,
  ear: <Icon.Ear size={26} />,
};

/** The song a lesson leads to, for the picture beside it. */
function songOf(lessonId: string): string {
  const l = getLesson(lessonId);
  const band = l.steps.find((s) => s.kind === 'band');
  return band?.kind === 'band' ? band.music.song : (l.songs?.[0] ?? lessonId);
}

export function LearnScreen({ onStart }: { onStart: (a: Activity) => void }) {
  const lessons = useGuitar((s) => s.lessons);
  const skipLesson = useGuitar((s) => s.skipLesson);
  const isDone = (id: string) => lessons[id]?.done === true;
  const [confirm, setConfirm] = useState<string | null>(null);
  /** Finished stages opened up again to look at. */
  const [shown, setShown] = useState<number[]>([]);
  const core = allStages().filter((s) => s.id <= LAST_OF_COURSE);
  const courseDone = core.every((s) => s.lessons.every(isDone));
  // The finish line is the end of the course until it is reached, and the roads after it are extra. Then the roads come first.
  const stages = courseDone ? [...roads(), ...core] : allStages();
  const order = courseDone ? lessonOrder() : core.flatMap((s) => s.lessons);
  const next = nextUp(isDone, touchedOn(lessons));
  const count = ['', 'One road', 'Two roads', 'Three roads', 'Four roads', 'Five roads'][roads().length];
  const doneCount = order.filter(isDone).length;
  const lead = next ? getLesson(next) : null;
  const leadSong = next ? songOf(next) : null;
  const [paper, ink] = inksOf(leadSong ?? 'first-light');
  const kinds: DrillKind[] = ['changes', 'rhythm', 'recall', 'ear'];

  return (
    <div className="os-scroll h-full">
      <div className="mx-auto w-full max-w-5xl px-7 pb-16 pt-8">
        <header className="mb-6 flex items-end justify-between gap-4">
          <h1 className="os-title text-[3.2rem] leading-none">Learn</h1>
          <p className="text-[1.15rem] text-os-muted">
            {doneCount} of {order.length} lessons done
          </p>
        </header>

        {lead && next && leadSong && (
          <button onClick={() => onStart({ kind: 'lesson', id: next })} className="relative flex min-h-[15rem] w-full overflow-hidden rounded-[2rem] text-left active:opacity-90" style={{ background: paper, color: ink }}>
            <span className="absolute inset-y-0 -right-px w-[44%]">
              <SleeveArt song={leadSong} print />
            </span>
            <span className="relative flex w-[56%] flex-col justify-between gap-5 p-8">
              <span>
                <span className="block text-[1.1rem] font-semibold">{lessons[next]?.step ? 'Carry on with' : 'Next lesson'}</span>
                <span className="os-poster mt-2 block text-[3.6rem]">{lead.title}</span>
                <span className="mt-3 block text-[1.2rem] font-medium leading-snug">{lead.summary}</span>
              </span>
              <span className="flex h-16 items-center gap-3 self-start rounded-full pl-6 pr-8 text-[1.3rem] font-bold" style={{ background: ink, color: paper }}>
                <Icon.Play size={22} />
                {lessons[next]?.step ? 'Carry on' : 'Start'}, {lead.minutes} minutes
              </span>
            </span>
          </button>
        )}

        <section className="mt-9">
          <h2 className="os-title text-[1.8rem]">Short exercises</h2>
          <div className="mt-3 grid grid-cols-2 gap-3 landscape:grid-cols-4">
            {kinds.map((k) => {
              const open = isDone(DRILL_LESSON[k]);
              return (
                <button key={k} disabled={!open} onClick={() => onStart({ kind: 'drill', id: k })} className={`flex flex-col items-start gap-3 rounded-[1.4rem] bg-os-surface p-5 text-left active:bg-os-raised ${open ? '' : 'opacity-50'}`}>
                  <span className="flex h-12 w-12 items-center justify-center rounded-full bg-os-raised">{open ? DRILL_ICON[k] : <Icon.Lock size={20} />}</span>
                  <span>
                    <span className="block text-[1.2rem] font-semibold leading-tight">{DRILL_LABEL[k][0]}</span>
                    <span className="mt-1 block text-[1rem] leading-snug text-os-muted">{open ? DRILL_LABEL[k][1] : `Opens with ${getLesson(DRILL_LESSON[k]).title}`}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {stages.map((stage, at) => {
          const done = stage.lessons.filter(isDone).length;
          const whole = done === stage.lessons.length;
          const folded = whole && !shown.includes(stage.id);
          const foldedBefore = at > 0 && stages[at - 1].lessons.every(isDone) && !shown.includes(stages[at - 1].id);
          const road = stage.id > LAST_OF_COURSE;
          const firstLeft = stage.lessons.find((id) => !isDone(id));
          const all = `stage-${stage.id}`;
          return (
            <section key={stage.id} className={folded && foldedBefore ? 'mt-3' : 'mt-12'}>
              {courseDone && stage.id === core[0].id && <h2 className="os-title mb-4 mt-16 border-t-[3px] border-os-ink pt-7 text-[1.9rem]">The course, all of it done</h2>}
              {stage.id === LAST_OF_COURSE + 1 && (
                <div className={`mb-10 ${courseDone ? '' : 'mt-16 border-t-[3px] border-os-ink pt-7'}`}>
                  <h2 className="os-poster text-[3.6rem] text-os-ink">{count} from here</h2>
                  <p className="mt-2 max-w-3xl text-[1.25rem] leading-snug text-os-muted">
                    {lessonUnlocked(stage.lessons[0], isDone) ? 'Take whichever calls you, in any order.' : `They all open together, once stage ${LAST_OF_COURSE} is done. Then take whichever calls you, in any order.`}
                  </p>
                </div>
              )}
              {folded ? (
                <button onClick={() => setShown((s) => [...s, stage.id])} aria-expanded={false} className="flex min-h-[5.2rem] w-full items-center gap-5 rounded-[1.6rem] bg-os-surface px-5 py-3 text-left active:bg-os-raised">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-os-ok text-white">
                    <Icon.Check size={20} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="os-title block text-[1.45rem] leading-tight">
                      {road ? '' : `${stage.id}. `}
                      {stage.title}
                    </span>
                    <span className="mt-0.5 block text-[1.05rem] leading-snug text-os-muted">{stage.goal}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2 text-[1.05rem] font-semibold text-os-muted">
                    {done} lessons
                    <span className="rotate-90">
                      <Icon.Right size={20} />
                    </span>
                  </span>
                </button>
              ) : (
                <>
                  <div className="mb-3 flex items-end gap-5">
                    {road ? (
                      <span className="relative block h-[4.6rem] w-[4.6rem] shrink-0 overflow-hidden rounded-[1.1rem]" aria-hidden>
                        <SleeveArt song={songOf(stage.lessons[stage.lessons.length - 1])} print />
                      </span>
                    ) : (
                      <span className="os-poster text-[4.6rem] text-os-ink">{stage.id}</span>
                    )}
                    <div className="min-w-0 flex-1 pb-1">
                      <h2 className="os-title text-[1.9rem] leading-tight">{stage.title}</h2>
                      <p className="text-[1.1rem] leading-snug text-os-muted">{stage.goal}</p>
                    </div>
                    {/* Someone who has played before need not go through a stage they know lesson by lesson. */}
                    {firstLeft && lessonUnlocked(firstLeft, isDone) && stage.lessons.length - done > 1 && (
                      <button
                        onClick={() => {
                          if (confirm !== all) {
                            setConfirm(all);
                            return;
                          }
                          stage.lessons.filter((id) => !isDone(id)).forEach(skipLesson);
                          setConfirm(null);
                        }}
                        className={`h-12 shrink-0 rounded-full px-5 text-[1rem] font-semibold ${confirm === all ? 'bg-os-ink text-os-bg' : 'text-os-muted'}`}
                      >
                        {confirm === all ? 'Yes, all of it' : 'I know all this'}
                      </button>
                    )}
                    {whole ? (
                      <button onClick={() => setShown((s) => s.filter((x) => x !== stage.id))} aria-expanded className="flex h-12 shrink-0 items-center gap-2 rounded-full px-4 text-[1.05rem] font-semibold text-os-muted">
                        Fold up
                        <span className="-rotate-90">
                          <Icon.Right size={20} />
                        </span>
                      </button>
                    ) : (
                      <span className="shrink-0 pb-1 text-[1.1rem] tabular-nums text-os-muted">
                        {done} of {stage.lessons.length}
                      </span>
                    )}
                  </div>
                  <ol className="overflow-hidden rounded-[1.6rem] bg-os-surface">
                    {stage.lessons.map((id, i) => {
                      const l = getLesson(id);
                      const open = lessonUnlocked(id, isDone);
                      const state = lessons[id];
                      return (
                        <li key={id} className={`flex items-center gap-2 ${i > 0 ? 'border-t border-os-line' : ''} ${open ? '' : 'opacity-50'}`}>
                          <button disabled={!open} onClick={() => onStart({ kind: 'lesson', id })} aria-label={`${l.title}. ${state?.done ? 'Again' : state?.step ? 'Carry on' : 'Start'}`} className="flex min-h-[5.2rem] min-w-0 flex-1 items-center gap-5 px-5 py-3 text-left active:bg-os-raised">
                            <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${state?.done ? 'bg-os-ok text-white' : id === next ? 'bg-os-ink text-os-bg' : 'bg-os-raised text-os-muted'}`}>
                              {state?.done ? <Icon.Check size={20} /> : !open ? <Icon.Lock size={18} /> : <Icon.Play size={18} />}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block text-[1.25rem] font-semibold leading-tight">{l.title}</span>
                              <span className="mt-0.5 block text-[1.05rem] leading-snug text-os-muted">{l.summary}</span>
                            </span>
                            <span className="shrink-0 text-[1rem] text-os-muted">{l.minutes} min</span>
                          </button>
                          {open && !state?.done && (
                            <button
                              onClick={() => {
                                if (confirm !== id) {
                                  setConfirm(id);
                                  return;
                                }
                                skipLesson(id);
                                setConfirm(null);
                              }}
                              className={`mr-4 h-12 shrink-0 rounded-full px-5 text-[1rem] font-semibold ${confirm === id ? 'bg-os-ink text-os-bg' : 'text-os-muted'}`}
                            >
                              {confirm === id ? 'Yes, I know it' : 'I know this'}
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                </>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
