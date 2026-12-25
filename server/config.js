import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveDataLocation } from './storage/data-location.js';

export const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const DATA_LOCATION = resolveDataLocation({ root: ROOT });
export const DATA_DIR = DATA_LOCATION.directory;
export const DIST = path.join(ROOT, 'client', 'dist');
