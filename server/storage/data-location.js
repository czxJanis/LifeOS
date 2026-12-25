import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';

export const DATA_LOCK = '.lifeos.lock';
export const DATA_LOCK_RECOVERY = '.lifeos-lock-recovery';
const runtimeEntries = new Set([DATA_LOCK, DATA_LOCK_RECOVERY, '.runtime', 'logs', 'window-profile']);

export function isRuntimeEntry(name) {
  return runtimeEntries.has(name.toLowerCase());
}

export function canonicalPath(value) {
  const absolute = path.resolve(value);
  try {
    return fs.realpathSync.native(absolute);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const parent = path.dirname(absolute);
    if (parent === absolute) throw error;
    return path.join(canonicalPath(parent), path.basename(absolute));
  }
}

export function dataDirectoryId(directory) {
  const canonical = canonicalPath(directory);
  const identity = process.platform === 'win32' ? canonical.toLowerCase() : canonical;
  return createHash('sha256').update(identity).digest('hex');
}

export function standardDataDirectory(env = process.env, platform = process.platform, home = os.homedir()) {
  const base = platform === 'win32' ? env.LOCALAPPDATA || path.join(home, 'AppData', 'Local')
    : platform === 'darwin' ? path.join(home, 'Library', 'Application Support')
    : env.XDG_DATA_HOME || path.join(home, '.local', 'share');
  return path.resolve(base, 'LifeOS', 'data');
}

export function inspectDataDirectory(directory) {
  try {
    const entries = fs.readdirSync(directory, { withFileTypes: true });
    const database = entries.find(entry => entry.name === 'db.json');
    if (database && !database.isFile()) throw new Error('db.json 必须是普通文件');
    return { hasDatabase: !!database, hasUserFiles: entries.some(entry => !isRuntimeEntry(entry.name)) };
  } catch (error) {
    if (error.code === 'ENOENT') return { hasDatabase: false, hasUserFiles: false };
    throw error;
  }
}

export function assertDataDirectory(directory) {
  const state = inspectDataDirectory(directory);
  if (!state.hasDatabase && state.hasUserFiles) {
    throw new Error(`数据目录已有文件但缺少 db.json：${directory}。请检查备份或路径。`);
  }
  return state;
}

export function resolveDataLocation({ root, env = process.env, standard = standardDataDirectory(env) }) {
  const legacy = path.join(root, 'data');
  const explicit = env.LIFE_OS_DATA_DIR?.trim();
  if (explicit) return { directory: canonicalPath(explicit), source: 'override', standard, legacy };

  const previous = assertDataDirectory(legacy);
  const shared = assertDataDirectory(standard);
  if (previous.hasDatabase && shared.hasDatabase && dataDirectoryId(legacy) !== dataDirectoryId(standard)) {
    throw new Error('发现两份数据（安装目录 data 和标准目录）。请用 LIFE_OS_DATA_DIR 明确指定要使用的那一份。');
  }
  return previous.hasDatabase && !shared.hasDatabase
    ? { directory: canonicalPath(legacy), source: 'legacy', standard, legacy }
    : { directory: canonicalPath(standard), source: 'standard', standard, legacy };
}
