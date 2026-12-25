import fs from 'node:fs';
import path from 'node:path';
import { transact } from '../store.js';

function cleanup(file) {
  if (!file) return;
  try {
    fs.rmSync(file, { force: true });
  } catch (error) {
    console.error('[uploads] 文件清理失败：', error.code || error.message);
  }
}

export function stageFile(destination, buffer, { afterRollback }) {
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  const handle = fs.openSync(destination, 'wx');
  afterRollback(() => cleanup(destination));
  try {
    fs.writeFileSync(handle, buffer);
    fs.fsyncSync(handle);
  } finally {
    fs.closeSync(handle);
  }
}

export function removeFilesAfterCommit(files, { afterCommit }) {
  const unique = [...new Set(files.filter(Boolean))];
  if (unique.length) afterCommit(() => unique.forEach(cleanup));
}

export function commitFileChange({ previous, destination, buffer, apply }) {
  return transact(context => {
    if (destination) stageFile(destination, buffer, context);
    const result = apply();
    if (previous !== destination) removeFilesAfterCommit([previous], context);
    return result;
  });
}
