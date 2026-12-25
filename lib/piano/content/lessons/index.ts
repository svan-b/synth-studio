import type { Lesson, Stage } from '../types';
import { STAGE1 } from './stage1';
import { STAGE2 } from './stage2';
import { STAGE3 } from './stage3';
import { STAGE4 } from './stage4';
import { STAGE5 } from './stage5';
import { STAGE6 } from './stage6';

export const LESSONS: Lesson[] = [...STAGE1, ...STAGE2, ...STAGE3, ...STAGE4, ...STAGE5, ...STAGE6];

const ids = (stage: number) => LESSONS.filter((l) => l.stage === stage).map((l) => l.id);

export const STAGES: Stage[] = [
  { id: 1, title: 'First sounds', goal: 'Find your way around the keys and play real tunes', lessons: ids(1) },
  { id: 2, title: 'Reading', goal: 'Read notes and rhythms on both staves', lessons: ids(2) },
  { id: 3, title: 'Hands together', goal: 'Play whole pieces with both hands', lessons: ids(3) },
  { id: 4, title: 'Chords and keys', goal: 'Scales, chords, and the progressions behind most songs', lessons: ids(4) },
  { id: 5, title: 'Fluency', goal: 'The pedal, minor keys, and a line for each hand', lessons: ids(5) },
  { id: 6, title: 'Musicianship', goal: 'Richer harmony, playing by ear, and making music up', lessons: ids(6) },
];
