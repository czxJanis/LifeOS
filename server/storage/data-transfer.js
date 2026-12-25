import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { acquireDataLock } from './data-lock.js';
import { assertDataDirectory, canonicalPath, isRuntimeEntry } from './data-location.js';
import { assertSupportedVersion, readDataVersion } from './data-version.js';

const FORMAT = 1;
const isDatabaseTempFile = name => name.toLowerCase() === 'db.json.tmp';

function isWithin(parent, target) {
  const relative = path.relative(parent, target);
  return !relative || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep));
}

function assertNewDirectory(source, destination) {
  if (isWithin(source, destination) || isWithin(destination, source)) {
    throw new Error('来源目录与目标目录不能相同或互相包含');
  }
  try {
    fs.lstatSync(destination);
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }
  throw new Error('目标目录已存在，请选择一个新的目录');
}

function listDataFiles(directory, excludeRuntime, relative = '') {
  if (!fs.lstatSync(directory).isDirectory()) throw new Error('备份数据必须是普通目录');
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    if (excludeRuntime && !relative && (isRuntimeEntry(entry.name) || isDatabaseTempFile(entry.name))) return [];
    const child = path.join(directory, entry.name);
    const name = relative ? relative + '/' + entry.name : entry.name;
    if (entry.isDirectory()) return listDataFiles(child, excludeRuntime, name);
    if (entry.isFile()) return [name];
    throw new Error('数据目录包含符号链接或特殊文件，请检查后重试');
  }).sort();
}

function fingerprint(file, name, buffer) {
  const hash = createHash('sha256');
  const input = fs.openSync(path.join(file, name), 'r');
  let size = 0;
  try {
    let count;
    while ((count = fs.readSync(input, buffer)) > 0) {
      hash.update(buffer.subarray(0, count));
      size += count;
    }
  } finally {
    fs.closeSync(input);
  }
  return { name, size, sha256: hash.digest('hex') };
}

function fingerprintDirectory(directory, excludeRuntime = false) {
  const buffer = Buffer.allocUnsafe(1024 * 1024);
  return listDataFiles(directory, excludeRuntime).map(name => fingerprint(directory, name, buffer));
}

function matches(expected, actual) {
  return Array.isArray(expected) && expected.length === actual.length && actual.every((file, index) => {
    const reference = expected[index];
    return reference?.name === file.name && reference.size === file.size && reference.sha256 === file.sha256;
  });
}

function copyFiles(files, source, destination) {
  fs.mkdirSync(destination, { recursive: true });
  for (const file of files) {
    const output = path.join(destination, file.name);
    fs.mkdirSync(path.dirname(output), { recursive: true });
    fs.copyFileSync(path.join(source, file.name), output, fs.constants.COPYFILE_EXCL);
    fs.chmodSync(output, 0o600);
    const handle = fs.openSync(output, 'r+');
    try {
      fs.fsyncSync(handle);
    } finally {
      fs.closeSync(handle);
    }
  }
}

function publishDirectory(source, destination, populate) {
  assertNewDirectory(source, destination);
  const parent = path.dirname(destination);
  fs.mkdirSync(parent, { recursive: true });
  const stage = fs.mkdtempSync(path.join(parent, '.lifeos-transfer-'));
  let published = false;
  try {
    const result = populate(stage);
    assertNewDirectory(source, destination);
    fs.renameSync(stage, destination);
    published = true;
    return result;
  } finally {
    // Only clean the staging directory created by this call, never either user path.
    if (!published && path.dirname(stage) === parent && path.basename(stage).startsWith('.lifeos-transfer-')) {
      fs.rmSync(stage, { force: true, recursive: true });
    }
  }
}

export function createBackup(sourceDirectory, backupDirectory) {
  const source = canonicalPath(sourceDirectory);
  const destination = canonicalPath(backupDirectory);
  if (!assertDataDirectory(source).hasDatabase) throw new Error('来源目录没有 db.json');
  assertNewDirectory(source, destination);
  const unlock = acquireDataLock(source);
  try {
    const files = fingerprintDirectory(source, true);
    return publishDirectory(source, destination, stage => {
      const data = path.join(stage, 'data');
      copyFiles(files, source, data);
      if (!matches(files, fingerprintDirectory(data)) || !matches(files, fingerprintDirectory(source, true))) {
        throw new Error('备份期间数据发生变化或复制校验失败，请确认应用已退出后重试');
      }
      const schema = readDataVersion(path.join(data, 'db.json'));
      const manifest = { format: FORMAT, createdAt: new Date().toISOString(), schema, files };
      fs.writeFileSync(path.join(stage, 'manifest.json'), JSON.stringify(manifest, null, 2), { encoding: 'utf8', flush: true });
      return { directory: destination, files: files.length, schema };
    });
  } finally {
    unlock();
  }
}

function loadBackup(directory) {
  const manifestFile = path.join(directory, 'manifest.json');
  const data = path.join(directory, 'data');
  if (!fs.lstatSync(manifestFile).isFile()) throw new Error('备份清单必须是普通文件');
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  if (manifest?.format !== FORMAT) throw new Error('无法识别此备份格式');
  const files = fingerprintDirectory(data);
  if (!matches(manifest.files, files)) throw new Error('备份文件数量或 SHA-256 校验失败');
  const schema = readDataVersion(path.join(data, 'db.json'));
  if (manifest.schema !== schema) throw new Error('备份清单与数据库版本不一致');
  return { data, files, schema };
}

export function verifyBackup(directory) {
  const backup = canonicalPath(directory);
  const { files, schema } = loadBackup(backup);
  return { directory: backup, files: files.length, schema };
}

export function restoreBackup(backupDirectory, dataDirectory) {
  const backup = canonicalPath(backupDirectory);
  const destination = canonicalPath(dataDirectory);
  assertNewDirectory(backup, destination);
  const { data, files, schema } = loadBackup(backup);
  const restored = files.filter(file => !isDatabaseTempFile(file.name));
  assertSupportedVersion(schema);
  return publishDirectory(backup, destination, stage => {
    copyFiles(restored, data, stage);
    if (!matches(restored, fingerprintDirectory(stage))) throw new Error('恢复校验失败');
    return { directory: destination, files: restored.length, schema };
  });
}
