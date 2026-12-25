import { randomUUID } from 'node:crypto';
import { getDb } from '../store.js';
import { CAREER_DIR, UPLOAD_DIR, safeName, storedPath } from '../lib/uploads.js';
import { commitFileChange } from '../lib/file-commit.js';
import { setResume } from './career.js';

export function replaceResume(buffer, extension, filename) {
  const db = getDb();
  const previous = db.careerProfile;
  const base = `resume-${randomUUID()}.${extension}`;
  const name = safeName(filename || `简历.${extension}`);
  commitFileChange({
    previous: previous?.resumeFile ? storedPath(UPLOAD_DIR, previous.resumeFile) : null,
    destination: storedPath(CAREER_DIR, base),
    buffer,
    apply: () => setResume('career/' + base, name),
  });
  return name;
}

export function removeResume() {
  const db = getDb();
  const previous = db.careerProfile;
  if (!previous?.resumeFile) return;
  commitFileChange({
    previous: storedPath(UPLOAD_DIR, previous.resumeFile),
    apply: () => setResume(null, null),
  });
}
