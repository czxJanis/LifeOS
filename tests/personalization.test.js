import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';

// Set the storage root before importing any application modules.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lifeos-personalization-'));
process.env.LIFE_OS_DATA_DIR = dir;
const { buildSeedData } = await import('./fixtures/seed.js');
const seed = buildSeedData();
seed.healthPeriods = [
  { id: 'period-a', startDate: '2026-01-05', endDate: '2026-01-08', flow: '中', pain: '轻', symptoms: ['腰酸'], note: '示例经期记录一' },
  { id: 'period-b', startDate: '2026-02-05', endDate: '2026-02-09', flow: '多', pain: '中', symptoms: [], note: '示例经期记录二' },
];
fs.writeFileSync(path.join(dir, 'db.json'), JSON.stringify(seed));
const { createApp } = await import('../server/app.js');
const { flush, getDb } = await import('../server/store.js');
const server = createApp().listen(0, '127.0.0.1');
await once(server, 'listening');
const base = 'http://127.0.0.1:' + server.address().port + '/api';

const request = async (url, method = 'GET', body) => {
  const options = { method, headers: { 'Content-Type': 'application/json' } };
  if (body !== undefined) options.body = JSON.stringify(body);
  const response = await fetch(base + url, options);
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* binary or empty */ }
  return { status: response.status, data };
};

test.after(async () => {
  flush();
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
  fs.rmSync(dir, { recursive: true, force: true });
});

/** 构造一个最小的 BODY v3 网格：4 个顶点 2 个三角形 */
function tinyBodyBin() {
  const header = Buffer.alloc(16);
  header.write('BODY', 0, 'ascii');
  header.writeUInt32LE(3, 4);
  header.writeUInt32LE(4, 8);
  header.writeUInt32LE(2, 12);
  const positions = new Int16Array([-5000, -5000, 0, 5000, -5000, 0, 5000, 5000, 0, -5000, 5000, 0]);
  const normals = new Int8Array([0, 127, 0, 0, 127, 0, 0, 127, 0, 0, 127, 0]);
  const colors = new Uint8Array([240, 120, 90, 200, 190, 180, 210, 180, 160, 230, 220, 210]);
  const indices = new Uint16Array([0, 1, 2, 0, 2, 3]);
  return Buffer.concat([header, Buffer.from(positions.buffer), Buffer.from(normals.buffer), Buffer.from(colors.buffer), Buffer.from(indices.buffer)]);
}

/** 构造一个最小的 glTF 2.0 .glb：单个三角面网格 */
function tinyGlb() {
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
  const indices = new Uint16Array([0, 1, 2]);
  const bin = Buffer.concat([Buffer.from(positions.buffer), Buffer.from(normals.buffer), Buffer.from(indices.buffer)]);
  const gltf = {
    asset: { version: '2.0', generator: 'lifeos-test' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2 }] }],
    accessors: [
      { bufferView: 0, byteOffset: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 1] },
      { bufferView: 0, byteOffset: 36, componentType: 5126, count: 3, type: 'VEC3' },
      { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 72 },
      { buffer: 0, byteOffset: 72, byteLength: 6, target: 34963 },
    ],
    buffers: [{ byteLength: 78 }],
  };
  const json = Buffer.from(JSON.stringify(gltf));
  const jsonPad = (4 - (json.length % 4)) % 4;
  const binPad = (4 - (bin.length % 4)) % 4;
  const total = 12 + 8 + json.length + jsonPad + 8 + bin.length + binPad;
  const out = Buffer.alloc(total);
  out.write('glTF', 0, 'ascii');
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(total, 8);
  let offset = 12;
  out.writeUInt32LE(json.length + jsonPad, offset); offset += 4;
  out.writeUInt32LE(0x4e4f534a, offset); offset += 4;
  out.set(json, offset); offset += json.length + jsonPad;
  out.writeUInt32LE(bin.length + binPad, offset); offset += 4;
  out.writeUInt32LE(0x004e4942, offset); offset += 4;
  out.set(bin, offset);
  return out;
}

test('weekly fitness goal defaults to 3 and can be saved within 1-7 days', async () => {
  const before = await request('/fitness');
  assert.equal(before.data.weeklyGoal, 3);
  assert.equal(before.data.defaults.sets, 4);

  const updated = await request('/fitness/goal', 'PUT', { weeklyGoal: 5 });
  assert.equal(updated.status, 200);
  assert.deepEqual(updated.data, { weeklyGoal: 5 });
  const after = await request('/fitness');
  assert.equal(after.data.weeklyGoal, 5);
  assert.equal(getDb().settings.fitnessDefaults.weeklyGoal, 5);

  for (const bad of [0, 8, 'abc', null]) {
    const rejected = await request('/fitness/goal', 'PUT', { weeklyGoal: bad });
    assert.equal(rejected.status, 400, String(bad));
    assert.match(rejected.data.error, /1–7/);
  }
  // 设置组次不会破坏每周目标
  const defaults = await request('/fitness/defaults', 'PUT', { sets: 3, reps: 10 });
  assert.equal(defaults.status, 200);
  assert.equal((await request('/fitness')).data.weeklyGoal, 5);
});

test('male profile hides period records while keeping them for switching back', async () => {
  const visible = await request('/health/summary');
  assert.equal(visible.data.periodsVisible, true);
  assert.equal(visible.data.periods.length, 2);
  assert.equal(visible.data.periodStats.count, 2);

  const male = await request('/body/profile', 'PUT', { gender: 'male' });
  assert.equal(male.status, 200);
  const hidden = await request('/health/summary');
  assert.equal(hidden.data.periodsVisible, false);
  assert.deepEqual(hidden.data.periods, []);
  assert.equal(hidden.data.periodStats.count, 0);
  assert.equal(hidden.data.periodStats.last, null);
  // 原始数据仍在数据文件中
  assert.equal(getDb().healthPeriods.length, 2);
  assert.equal(getDb().healthPeriods[0].id, 'period-a');

  const female = await request('/body/profile', 'PUT', { gender: 'female' });
  assert.equal(female.status, 200);
  const restored = await request('/health/summary');
  assert.equal(restored.data.periodsVisible, true);
  assert.equal(restored.data.periods.length, 2);
});

test('body evaluation follows gender: male uses WHO 0.90 line and male ideals', async () => {
  // 种子档案为女性（90 / 76 / 97，腰臀比 0.78）
  const female = await request('/body');
  assert.equal(female.status, 200);
  assert.equal(female.data.whrLine, 0.8);
  assert.equal(female.data.axes.find((a) => a.key === 'whr').ideal, 0.73);
  assert.equal(female.data.axes.find((a) => a.key === 'bmi').ideal, 20.5);
  assert.equal(female.data.shape.key, 'pear');
  assert.match(female.data.shape.detail, /下半身分布/);

  await request('/body/profile', 'PUT', { gender: 'male' });
  const male = await request('/body');
  assert.equal(male.data.whrLine, 0.9);
  assert.equal(male.data.axes.find((a) => a.key === 'whr').ideal, 0.85);
  assert.equal(male.data.axes.find((a) => a.key === 'bmi').ideal, 22);
  assert.equal(male.data.shape.key, 'pear');
  // 同一组三围在男性口径下走男性分型文案
  assert.match(male.data.shape.detail, /臀腿分布/);
  assert.notEqual(male.data.overallScore, 0);

  await request('/body/profile', 'PUT', { gender: 'female' });
  const back = await request('/body');
  assert.equal(back.data.whrLine, 0.8);
});

test('classifyShape applies male rules to the same measurements', async () => {
  const { classifyShape } = await import('../server/services/body.js');
  // 胸 100 / 腰 80 / 臀 100：女性口径判沙漏，男性口径按 V 型轮廓判倒三角
  assert.equal(classifyShape(100, 80, 100, 0.8, 'female').key, 'hourglass');
  assert.equal(classifyShape(100, 80, 100, 0.8, 'male').key, 'inverted');
  // 腰臀比 0.92：男性按 WHO 0.90 线判苹果型（中心性肥胖风险）
  assert.equal(classifyShape(100, 92, 100, 0.92, 'male').key, 'apple');
  // 胸 95 / 腰 80 / 臀 100：男性臀腰比 1.25 ≥ 1.22 判梨型
  assert.equal(classifyShape(95, 80, 100, 0.8, 'male').key, 'pear');
});

test('custom male 3D model upload, serving and removal stay in isolated data dir', async () => {
  const empty = await request('/body');
  assert.deepEqual(empty.data.models.male, { custom: false, version: null, format: null, name: '' });

  const binUpload = await request('/body/model', 'POST', { gender: 'male', filename: 'sample-body.bin', dataBase64: tinyBodyBin().toString('base64') });
  assert.equal(binUpload.status, 200);
  assert.equal(binUpload.data.male.custom, true);
  assert.equal(binUpload.data.male.format, 'bin');
  assert.match(binUpload.data.male.version, /^male-[a-f0-9-]{36}\.bin$/);
  assert.equal(binUpload.data.male.name, 'sample-body.bin');

  const served = await fetch(base + '/body/model/male?v=' + encodeURIComponent(binUpload.data.male.version));
  assert.equal(served.status, 200);
  assert.deepEqual([...new Uint8Array(await served.arrayBuffer())], [...tinyBodyBin()]);
  assert.equal(fs.existsSync(path.join(dir, 'body-models', binUpload.data.male.version)), true);
  // 内部索引不随个人档案泄露
  assert.equal(Object.hasOwn((await request('/body')).data.profile, 'bodyModels'), false);

  const listed = await request('/body');
  assert.equal(listed.data.models.male.custom, true);

  // 无效模型一律拒绝
  for (const [label, dataBase64] of [
    ['bad magic', Buffer.from('NOPE-not-a-model').toString('base64')],
    ['wrong version', (() => { const b = tinyBodyBin(); b.writeUInt32LE(4, 4); return b.toString('base64'); })()],
  ]) {
    const rejected = await request('/body/model', 'POST', { gender: 'male', filename: 'bad.bin', dataBase64 });
    assert.equal(rejected.status, 400, label);
  }
  const oversize = await request('/body/model', 'POST', { gender: 'male', filename: 'big.bin', dataBase64: Buffer.alloc(20 * 1024 * 1024 + 1).toString('base64') });
  assert.equal(oversize.status, 400);

  // glb 模型也可上传并读取
  const glbUpload = await request('/body/model', 'POST', { gender: 'male', filename: 'sample-body.glb', dataBase64: tinyGlb().toString('base64') });
  assert.equal(glbUpload.status, 200);
  assert.equal(glbUpload.data.male.format, 'glb');

  const removed = await request('/body/model/male', 'DELETE');
  assert.equal(removed.status, 200);
  assert.equal(removed.data.male.custom, false);
  assert.deepEqual((await request('/body')).data.models.male, { custom: false, version: null, format: null, name: '' });
  assert.equal(fs.existsSync(path.join(dir, 'body-models', binUpload.data.male.version)), false);
});

test('built-in male default model ships as a valid BODY v3 mesh', () => {
  const buffer = fs.readFileSync(new URL('../client/public/models/male-body.bin', import.meta.url));
  assert.equal(buffer.toString('ascii', 0, 4), 'BODY');
  assert.equal(buffer.readUInt32LE(4), 3);
  const vertexCount = buffer.readUInt32LE(8);
  const triCount = buffer.readUInt32LE(12);
  assert.ok(vertexCount > 10000 && vertexCount <= 65535, `vertexCount=${vertexCount}`);
  assert.ok(triCount > 0);
  // 布局与 parseBodyMesh 一致：位置块 → 法线块 → 顶点色块 → 索引块
  assert.equal(buffer.length, 16 + vertexCount * 12 + triCount * 6);

  // 归一化：y 在 0–1（脚 0 头 1），x 水平居中
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < vertexCount; i++) {
    const x = buffer.readInt16LE(16 + i * 6) / 32767;
    const y = buffer.readInt16LE(18 + i * 6) / 32767;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  assert.ok(minY >= -0.001 && minY <= 0.001, `minY=${minY}`);
  assert.ok(maxY > 0.999 && maxY <= 1.001, `maxY=${maxY}`);
  assert.ok(Math.abs(minX + maxX) < 0.01, `centerX=${(minX + maxX) / 2}`);

  // 索引不越界；顶点色来自贴图烘焙，应有多种颜色而非纯色
  const colorOffset = 16 + vertexCount * 9;
  const indexOffset = 16 + vertexCount * 12;
  const colorSet = new Set();
  for (let i = 0; i < vertexCount; i++) {
    colorSet.add(`${buffer[colorOffset + i * 3]},${buffer[colorOffset + i * 3 + 1]},${buffer[colorOffset + i * 3 + 2]}`);
  }
  assert.ok(colorSet.size > 100, `uniqueColors=${colorSet.size}`);
  for (let i = 0; i < triCount * 3; i++) {
    const index = buffer.readUInt16LE(indexOffset + i * 2);
    assert.ok(index < vertexCount, `index ${i} = ${index}`);
  }
});