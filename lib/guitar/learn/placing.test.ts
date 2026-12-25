import { describe, expect, it } from 'vitest';
import { getLesson, lessonOrder } from '../content/catalog';
import { ASKED, lessonsKnown } from './placing';

const first = (chords: string[]) => {
  const known = new Set(lessonsKnown(chords));
  return lessonOrder().find((id) => !known.has(id));
};

describe('where somebody who has played before begins', () => {
  it('asks about chords the course teaches, each in its own lesson', () => {
    const taught = lessonOrder().flatMap((id) => getLesson(id).chords?.slice(0, 1) ?? []);
    for (const c of ASKED) expect(taught, c).toContain(c);
  });

  it('starts from the beginning when no chord is known', () => {
    expect(lessonsKnown([])).toEqual([]);
    expect(first([])).toBe('meet-guitar');
  });

  it('passes over the lessons that only teach chords they have', () => {
    const known = lessonsKnown(['Em', 'G', 'C', 'D']);
    expect(known).toEqual(expect.arrayContaining(['meet-guitar', 'one-finger', 'fourth-chord', 'first-chord', 'd-chord', 'g-chord', 'c-chord']));
    expect(known).not.toContain('e-and-e7');
    expect(first(['Em', 'G', 'C', 'D'])).toBe('e-and-e7');
  });

  it('keeps the small chords for someone who has only some of them', () => {
    expect(lessonsKnown(['Em', 'G'])).not.toContain('one-finger');
  });

  it('begins with the strumming hand for someone who has every open chord', () => {
    expect(first(ASKED)).toBe('steady-hand');
  });

  it('never marks a lesson about something other than chords as known', () => {
    const known = lessonsKnown(ASKED);
    for (const id of known) if (id !== 'meet-guitar') expect(Boolean(getLesson(id).small || getLesson(id).chords), id).toBe(true);
    expect(known).not.toContain('reading-tab');
    expect(known).not.toContain('capo');
  });
});
