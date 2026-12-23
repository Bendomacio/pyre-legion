import raw from './build.json';
import type { BuildData } from '../contracts/schema';
export const data = raw as unknown as BuildData;
