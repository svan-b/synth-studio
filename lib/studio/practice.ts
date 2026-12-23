// ============================================================================
// The learner's practice log: which days they practised and what they did, and how
// far their ear has come on each instrument. Saved in the browser with the studio.
//
// It counts days, not an unbroken streak: a day off never takes anything away
// (docs/PEDAGOGY.md, spacing and motivation).
// ============================================================================

export interface PracticeDay {
  lessons?: number;
  /** Daily Review sessions finished */
  review?: number;
  /** Ear practice sessions finished */
  ear?: number;
}
export type PracticeKind = keyof PracticeDay;

/** How far a learner's ear has come on one instrument */
export interface EarSkill {
  level: number;
  sessions: number;
  /** Rounds answered or matched at the first try, and rounds played */
  right: number;
  rounds: number;
}

/** Days kept: enough for a calendar, small enough to save on every change */
const KEEP_DAYS = 120;

/** Local calendar day, 'YYYY-MM-DD' (sorts as text) */
export function dayKey(t: number | Date = Date.now()): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function logDay(log: Record<string, PracticeDay>, kind: PracticeKind, now = Date.now()): Record<string, PracticeDay> {
  const k = dayKey(now);
  const next = { ...log, [k]: { ...log[k], [kind]: (log[k]?.[kind] ?? 0) + 1 } };
  const days = Object.keys(next).sort();
  if (days.length <= KEEP_DAYS) return next;
  return Object.fromEntries(days.slice(-KEEP_DAYS).map(d => [d, next[d]]));
}

/** The last seven days, oldest first, today last */
export function lastWeek(log: Record<string, PracticeDay>, now = Date.now()): { key: string; label: string; done: boolean; today: boolean }[] {
  const base = new Date(now);
  return Array.from({ length: 7 }, (_, i) => {
    // by calendar day, so a clock change never skips or repeats one
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() - (6 - i), 12);
    const key = dayKey(d);
    return { key, label: d.toLocaleDateString(undefined, { weekday: 'narrow' }), done: !!log[key], today: i === 6 };
  });
}
