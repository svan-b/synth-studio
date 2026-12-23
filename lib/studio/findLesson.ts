// The lesson an id names, wherever it lives: an instrument's module, the studio lessons, the
// Producer path (loaded on demand) or a generated ear practice.
import type { Lesson } from '@/types';
import { hub } from './hub';
import { STUDIO_LESSONS } from './lessons';
import { loadProducerLessons } from './producerIndex';
import { earPractice, parseEarId } from './earPractice';

export async function findLesson(id: string, device: string): Promise<Lesson | undefined> {
  const ear = parseEarId(id);
  if (ear) return earPractice(await hub.loadModule(ear.device), ear.level, ear.seed);
  if (device !== 'studio') return (await hub.loadModule(device)).lessons.find(l => l.id === id);
  return STUDIO_LESSONS.find(l => l.id === id) ?? (await loadProducerLessons()).find(l => l.id === id);
}
