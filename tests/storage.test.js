import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createJsonStore } from '../server/storage/json-store.js';
import { storedPath, decodeFile } from '../server/lib/uploads.js';
import { isValidDate } from '../server/lib/dates.js';

function fixture(t, contents) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lifeos-store-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'db.json');
  if (contents !== undefined) fs.writeFileSync(file, contents);
  return { dir, file, defaults: () => ({ items: [] }) };
}

test('reads and in-memory migration never modify existing data', t => {
  const original = JSON.stringify({ items: [1], extra: { preserved: true } });
  const options = fixture(t, original);
  const store = createJsonStore({ ...options, migrate: db => { db.version = 2; } });
  assert.deepEqual(store.get().extra, { preserved: true });
  assert.equal(store.get().version, 2);
  store.flush();
  assert.equal(fs.readFileSync(options.file, 'utf8'), original);
});

test('malformed data fails without replacing or backing up the original', t => {
  const options = fixture(t, '{broken');
  const store = createJsonStore(options);
  assert.throws(() => store.get(), SyntaxError);
  assert.equal(fs.readFileSync(options.file, 'utf8'), '{broken');
  assert.deepEqual(fs.readdirSync(options.dir), ['db.json']);
});

test('a missing database is not created by a read; explicit writes flush atomically', t => {
  const options = fixture(t);
  const store = createJsonStore(options);
  store.get().items.push(42);
  assert.equal(fs.existsSync(options.file), false);
  store.save();
  store.flush();
  assert.deepEqual(JSON.parse(fs.readFileSync(options.file, 'utf8')), { items: [42] });
  assert.equal(fs.existsSync(options.file + '.tmp'), false);
});

test('failed saves preserve the old database and can be retried', t => {
  const original = '{"items":[]}';
  const options = fixture(t, original);
  const store = createJsonStore(options);
  store.get().items.push(1);
  fs.mkdirSync(options.file + '.tmp');
  store.save();
  assert.throws(() => store.flush());
  assert.equal(fs.readFileSync(options.file, 'utf8'), original);
  fs.rmdirSync(options.file + '.tmp');
  store.flush();
  assert.deepEqual(JSON.parse(fs.readFileSync(options.file, 'utf8')).items, [1]);
});

test('file paths reject traversal, absolute paths and sibling prefix collisions', () => {
  const root = path.resolve('storage');
  assert.equal(storedPath(root, 'trips/photo.png'), path.join(root, 'trips/photo.png'));
  for (const name of ['../storage-other/file', '../file', '..', '.', path.resolve('outside')]) assert.throws(() => storedPath(root, name));
});

test('uploads reject empty, disallowed and oversized content', () => {
  assert.throws(() => decodeFile('data:image/png;base64,'));
  assert.throws(() => decodeFile('data:application/pdf;base64,YQ==', { allow: ['png'] }));
  assert.throws(() => decodeFile('data:image/png;base64,YWI=', { max: 1 }));
  assert.equal(decodeFile('data:image/png;base64,YQ==').buf.toString(), 'a');
});

test('date validation rejects calendar overflow', () => {
  assert.equal(isValidDate('2024-02-29'), true);
  for (const value of ['2026-02-29', '2026-02-30', '2026-13-01', '', null]) assert.equal(isValidDate(value), false);
});

test('week date bounds include Sunday and cross month boundaries', async () => {
  const { recentWeeks, shiftDate } = await import('../server/lib/dates.js');
  assert.deepEqual(recentWeeks('2026-11-01', 2), ['2026-10-19', '2026-10-26']);
  assert.equal(shiftDate('2026-10-26', 6), '2026-11-01');
});
