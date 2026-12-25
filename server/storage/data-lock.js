import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { DATA_LOCK, DATA_LOCK_RECOVERY } from './data-location.js';

function readOwner(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT' || error instanceof SyntaxError) return null;
    throw error;
  }
}

function isAbandoned(owner) {
  if (owner?.host !== os.hostname() || !Number.isSafeInteger(owner.pid) || owner.pid <= 0) return false;
  try {
    process.kill(owner.pid, 0);
    return false;
  } catch (error) {
    return error.code === 'ESRCH';
  }
}

function recoverLock(file, guard) {
  let handle;
  try {
    handle = fs.openSync(guard, 'wx', 0o600);
  } catch (error) {
    if (error.code === 'EEXIST') return false;
    throw error;
  }
  try {
    const owner = readOwner(file);
    if (!isAbandoned(owner)) return false;
    fs.unlinkSync(file);
    return true;
  } finally {
    fs.closeSync(handle);
    fs.unlinkSync(guard);
  }
}

export function acquireDataLock(directory) {
  fs.mkdirSync(directory, { recursive: true });
  const file = path.join(directory, DATA_LOCK);
  const guard = path.join(directory, DATA_LOCK_RECOVERY);
  let handle;
  try {
    handle = fs.openSync(file, 'wx', 0o600);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    if (isAbandoned(readOwner(file)) && recoverLock(file, guard)) {
      return acquireDataLock(directory);
    }
    throw new Error(`数据目录已被 Life OS 或维护命令锁定：${directory}。请先正常退出。`, { cause: error });
  }

  const token = randomUUID();
  try {
    fs.writeFileSync(handle, JSON.stringify({ pid: process.pid, host: os.hostname(), token, openedAt: new Date().toISOString() }));
  } catch (error) {
    fs.closeSync(handle);
    fs.unlinkSync(file);
    throw error;
  }
  fs.closeSync(handle);

  return () => {
    if (readOwner(file)?.token === token) fs.unlinkSync(file);
  };
}
