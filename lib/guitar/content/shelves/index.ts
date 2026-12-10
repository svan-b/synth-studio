import { JAMS } from './jams';
import { FOLK_ROCK } from './folk-rock';
import { FOLK_BLUES } from './folk-blues';
import { EARLY } from './early';
import { COUNTRY } from './country';
import { ISLES } from './isles';
import { TUNES } from './tunes';
import { PIECES } from './pieces';
import { ORIGINALS } from './originals';
import { RIFFS } from './riffs';
import type { Song } from '../types';

/** Every song on the shelves beyond the course, in the order the shelves are shown. */
export const SHELF_SONGS: Song[] = [...JAMS, ...FOLK_ROCK, ...FOLK_BLUES, ...EARLY, ...COUNTRY, ...ISLES, ...TUNES, ...PIECES, ...ORIGINALS, ...RIFFS];
