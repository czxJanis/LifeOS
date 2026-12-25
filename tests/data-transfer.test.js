import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { acquireDataLock } from '../server/storage/data-lock.js';
import { DATA_LOCK, canonicalPath, resolveDataLocation, assertDataDirectory } from '../server/storage/data-location.js';
import { createBackup, restoreBackup, verifyBackup } from '../server/storage/data-transfer.js';
import { CURRENT_DATA_VERSION, DATA_VERSION_FIELD } from '../server/storage/data-version.js';

function sample(t, version) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'lifeos-transfer-test-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const root = path.join(base, 'release');
  const source = path.join(root, 'data');
  fs.mkdirSync(path.join(source, 'uploads', '示例'), { recursive: true });
  const db = { profile: { name: '虚构记录' }, unknownFutureField: { keep: true } };
  if (version !== undefined) db[DATA_VERSION_FIELD] = version;
  fs.writeFileSync(path.join(source, 'db.json'), JSON.stringify(db));
  fs.writeFileSync(path.join(source, 'uploads', '示例', '附件.bin'), Buffer.from([0, 1, 200, 255]));
  return { base, root, source, standard: path.join(base, 'user-profile', 'data'), backup: path.join(base, 'backup') };
}

test('stable defaults, legacy discovery, explicit overrides and conflicts resolve without writes', t => {
  const { base, root, source, standard } = sample(t);
  const options = { root, env: {}, standard };
  assert.equal(resolveDataLocation(options).directory, canonicalPath(source));
  assert.equal(resolveDataLocation({ ...options, root: path.join(base, 'new-release') }).directory, canonicalPath(standard));
  assert.equal(fs.existsSync(standard), false);
  fs.mkdirSync(standard, { recursive: true });
  fs.copyFileSync(path.join(source, 'db.json'), path.join(standard, 'db.json'));
  assert.throws(() => resolveDataLocation(options), /发现两份数据/);
  assert.equal(resolveDataLocation({ ...options, root: path.join(base, 'new-release') }).directory, canonicalPath(standard));
  assert.equal(resolveDataLocation({ ...options, env: { LIFE_OS_DATA_DIR: source } }).directory, canonicalPath(source));
});

test('incomplete profile is detected before the app can present seed data', t => {
  const { standard } = sample(t);
  fs.mkdirSync(path.join(standard, 'uploads'), { recursive: true });
  assert.throws(() => assertDataDirectory(standard), /缺少 db.json/);
});

test('backup and restore preserve original bytes across release directories', t => {
  const { source, backup, standard } = sample(t);
  fs.mkdirSync(path.join(source, 'logs'));
  fs.writeFileSync(path.join(source, 'logs', 'app.log'), 'runtime');
  fs.writeFileSync(path.join(source, '历史归档.zip'), 'original archive');
  fs.writeFileSync(path.join(source, 'db.json.tmp'), 'recovery material');
  const initial = fs.readFileSync(path.join(source, 'db.json'));
  const published = createBackup(source, backup);
  assert.equal(published.files, 3);
  assert.equal(published.schema, 0);
  assert.deepEqual(verifyBackup(backup), published);
  assert.throws(() => createBackup(source, path.join(source, 'nested')), /互相包含/);
  assert.equal(fs.existsSync(path.join(backup, 'data', 'logs')), false);
  restoreBackup(backup, standard);
  assert.deepEqual(fs.readFileSync(path.join(standard, 'db.json')), initial);
  assert.deepEqual(fs.readFileSync(path.join(standard, 'uploads', '示例', '附件.bin')), Buffer.from([0, 1, 200, 255]));
  assert.equal(fs.existsSync(path.join(backup, 'data', 'db.json.tmp')), false);
  assert.equal(fs.existsSync(path.join(standard, 'db.json.tmp')), false);
  assert.equal(fs.readFileSync(path.join(source, 'db.json.tmp'), 'utf8'), 'recovery material');
  assert.equal(fs.readFileSync(path.join(standard, '历史归档.zip'), 'utf8'), 'original archive');
  assert.deepEqual(fs.readFileSync(path.join(source, 'db.json')), initial);
  assert.equal(fs.existsSync(path.join(source, DATA_LOCK)), false);
  assert.throws(() => restoreBackup(backup, standard), /目标目录已存在/);
  assert.throws(() => createBackup(source, backup), /目标目录已存在/);
});

test('older backups verify all entries but restore only committed database files', t => {
  const { source, backup, standard } = sample(t);
  createBackup(source, backup);
  const manifestFile = path.join(backup, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  const tmp = Buffer.from('uncommitted');
  const name = 'db.json.tmp';
  fs.writeFileSync(path.join(backup, 'data', name), tmp);
  manifest.files.splice(1, 0, { name, size: tmp.length, sha256: createHash('sha256').update(tmp).digest('hex') });
  fs.writeFileSync(manifestFile, JSON.stringify(manifest));
  assert.equal(verifyBackup(backup).files, 3);
  assert.equal(restoreBackup(backup, standard).files, 2);
  assert.equal(fs.existsSync(path.join(standard, name)), false);
  assert.deepEqual(fs.readFileSync(path.join(standard, 'db.json')), fs.readFileSync(path.join(source, 'db.json')));
});

test('tampered backups and unsupported schemas cannot publish a restore', t => {
  const { base, source, backup, standard } = sample(t, CURRENT_DATA_VERSION + 1);
  createBackup(source, backup);
  assert.equal(verifyBackup(backup).schema, CURRENT_DATA_VERSION + 1);
  assert.throws(() => restoreBackup(backup, standard), /高于程序支持/);
  assert.equal(fs.existsSync(standard), false);
  fs.writeFileSync(path.join(backup, 'data', 'uploads', '示例', '附件.bin'), 'changed');
  assert.throws(() => verifyBackup(backup), /SHA-256/);
  const target = path.join(base, 'another-restore');
  assert.throws(() => restoreBackup(backup, target), /SHA-256/);
  assert.equal(fs.existsSync(target), false);
});

test('a running owner blocks backup and a dead local owner can be reclaimed', t => {
  const { source, backup } = sample(t);
  const release = acquireDataLock(source);
  try {
    assert.throws(() => createBackup(source, backup), /已被.*锁定/);
    assert.equal(fs.existsSync(backup), false);
  } finally {
    release();
  }
  const exited = spawnSync(process.execPath, ['-e', ''], { windowsHide: true });
  assert.equal(exited.status, 0);
  fs.writeFileSync(path.join(source, DATA_LOCK), JSON.stringify({ pid: exited.pid, host: os.hostname(), token: 'stale' }));
  createBackup(source, backup);
  assert.equal(fs.existsSync(path.join(source, DATA_LOCK)), false);
});

test('startup rejects a newer database and does not leave a lock or rewrite the file', t => {
  const { source } = sample(t, CURRENT_DATA_VERSION + 1);
  const file = path.join(source, 'db.json');
  const before = fs.readFileSync(file);
  const start = spawnSync(process.execPath, ['server/index.js'], {
    env: { ...process.env, LIFE_OS_DATA_DIR: source },
    windowsHide: true,
    encoding: 'utf8',
    timeout: 4000,
  });
  assert.equal(start.status, 1);
  assert.match(start.stderr, /高于程序支持/);
  assert.deepEqual(fs.readFileSync(file), before);
  assert.equal(fs.existsSync(path.join(source, DATA_LOCK)), false);
});

test('failed backup publication leaves source intact and removes temporary copies', t => {
  const { source, backup, base } = sample(t);
  const file = path.join(source, 'db.json');
  fs.writeFileSync(file, '{invalid');
  assert.throws(() => createBackup(source, backup), SyntaxError);
  assert.equal(fs.readFileSync(file, 'utf8'), '{invalid');
  assert.equal(fs.existsSync(path.join(source, DATA_LOCK)), false);
  assert.equal(fs.existsSync(backup), false);
  assert.ok(fs.readdirSync(base).every(name => !name.startsWith('.lifeos-transfer-')));
});
