import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { stageFile } from '../lib/file-commit.js';
import { TRIP_DIR, safeName, storedPath } from '../lib/uploads.js';
import { addTripMedia } from './trips.js';

export function attachTripMedia(trip, kind, { buf, ext, mime, name, caption }, context) {
  const fileName = randomUUID() + '.' + ext;
  stageFile(storedPath(path.join(TRIP_DIR, trip.id), fileName), buf, context);
  return addTripMedia(trip.id, kind, {
    file: 'trips/' + trip.id + '/' + fileName,
    name: safeName(name || trip.title + '.' + ext),
    mime, size: buf.length, caption: String(caption || '').slice(0, 100),
  });
}
