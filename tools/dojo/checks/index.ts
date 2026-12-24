/** Every challenge's checks, by challenge id. */
import type { Suite } from '../sandbox/kit.ts';
import * as level1 from './level1.ts';
import * as level2 from './level2.ts';
import * as level3 from './level3.ts';
import * as level4 from './level4.ts';

export const suites: Record<string, Suite> = { ...level1, ...level2, ...level3, ...level4 };
