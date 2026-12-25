import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lifeos-mobile-test-'));
process.env.LIFE_OS_DATA_DIR = dir;
const { buildSeedData } = await import('./fixtures/seed.js');
const dbFile = path.join(dir, 'db.json');
const seed = buildSeedData();
seed.bodyMetrics = [];
seed.persons = [{ id: 'mobile-known-person', name: '样本联系人', birthday: '1993-06-09', note: '隔离联系人私密备注' }];
seed.profile = { ...seed.profile, name: '测试用户', avatarFile: 'avatar.png', height: 173 };
const avatarFixture = fs.readFileSync(path.resolve('client/mobile/icon-192.png'));
fs.writeFileSync(path.join(dir, 'avatar.png'), avatarFixture);
seed.exercises.push({ id: 'fixture-exercise', name: '样本哑铃划船', part: '背部', weight: 22.5, unit: 'kg 单只', note: '隐藏训练备注' });
fs.writeFileSync(dbFile, JSON.stringify(seed));
const { createMobileApp } = await import('../server/mobile/app.js');
const { commitMobileEntry } = await import('../server/services/mobile-intake.js');
const { loadMobileVaultCipher } = await import('../server/mobile/vault-crypto.js');
const { sealVaultDraft } = await import('../client/mobile/vault.js');
const { getDb } = await import('../server/store.js');
const vaultCipher = loadMobileVaultCipher(dir);
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

const entry = (kind, data, date = '2026-01-15') => ({ id: randomUUID(), kind, date, data });

test('mobile writes reuse business rules, keep original dates and deduplicate retries', () => {
  const entries = [
    entry('finance', { type: 'balance', amount: '36.85', accountId: seed.accounts.at(-1).id }),
    entry('diary', { title: '隔离日记', content: '虚构内容', tags: ['示例标签', '阅读'] }),
    entry('body', { weight: '62.5' }, '2026-01-16'),
    entry('body', { weight: '59.5' }),
    entry('workout', { exercise: '样本哑铃划船', part: '背部', unit: 'kg 单只', weight: '21', sets: '3', reps: '10' }),
    entry('quick', { message: '昨天更新余额：日常消费39.80元' }),
  ];
  const receipts = entries.map(commitMobileEntry);
  assert.deepEqual(entries.map(commitMobileEntry), receipts);
  const db = JSON.parse(fs.readFileSync(dbFile, 'utf8'));
  assert.equal(db.balanceSnapshots.filter(row => row.source === 'mobile').length, 2);
  assert.equal(db.balanceSnapshots.find(row => row.id === receipts[0].entries[0].id).accountId, seed.accounts.at(-1).id);
  assert.equal(db.balanceSnapshots.find(row => row.id === receipts[5].entries[0].id).date, '2026-01-14');
  const diary = db.diaries.find(row => row.id === receipts[1].entries[0].id);
  assert.equal(diary.date, '2026-01-15');
  assert.deepEqual(diary.tags, ['示例标签', '阅读']);
  assert.equal(db.bodyMetrics.find(row => row.id === receipts[3].entries[0].id).weight, 59.5);
  assert.equal(db.profile.weight, 62.5);
  const workout = db.workouts.find(row => row.id === receipts[4].entries[0].id);
  assert.deepEqual([workout.part, workout.weight, workout.unit, workout.sets], ['背部', 21, 'kg 单只', 3]);
  assert.throws(() => commitMobileEntry(entry('finance', { type: 'balance', amount: 35, accountId: 'deleted-account' })), /资金账户不存在/);
  assert.throws(() => commitMobileEntry({ ...entries[0], data: { type: 'transfer', amount: '100' } }), { status: 409 });
});

test('mobile intake keeps records and receipts uncommitted on validation or disk failure', t => {
  const snapshot = fs.readFileSync(dbFile);
  const count = getDb().balanceSnapshots.length;
  const invalid = entry('quick', { message: '午餐35元，晚饭没想好' });
  assert.throws(() => commitMobileEntry(invalid), /未能完整识别/);
  const allowed = entry('finance', { type: 'balance', amount: '38' });
  const rename = fs.renameSync;
  const failure = t.mock.method(fs, 'renameSync', (source, target) => {
    if (path.basename(target) === 'db.json') throw new Error('fixture disk error');
    return rename(source, target);
  });
  try {
    assert.throws(() => commitMobileEntry(allowed), { status: 500 });
  } finally {
    failure.mock.restore();
  }
  assert.deepEqual(fs.readFileSync(dbFile), snapshot);
  assert.equal(getDb().balanceSnapshots.length, count);
  assert.equal(getDb().mobileRequests[allowed.id], undefined);
  assert.equal(getDb().mobileRequests[invalid.id], undefined);
  assert.equal(commitMobileEntry(allowed).entries.length, 1);
});

test('mobile hobby creation and activity preserve dates and write one linked expense', () => {
  const name = '隔离爱好手账';
  const created = commitMobileEntry(entry('hobby', { name, category: '手工', status: '入门' }));
  const sample = entry('hobby-log', { hobbyName: name, minutes: '35', cost: '9.25', output: '完成一页' }, '2026-01-18');
  const receipt = commitMobileEntry(sample);
  assert.deepEqual(commitMobileEntry(sample), receipt);
  const db = JSON.parse(fs.readFileSync(dbFile, 'utf8'));
  const hobbyId = created.entries[0].id;
  assert.equal(db.hobbies.find(hobby => hobby.id === hobbyId).startedAt, '2026-01-15');
  const logs = db.hobbyLogs.filter(row => row.hobbyId === hobbyId);
  const charges = db.transactions.filter(row => row.hobbyId === hobbyId);
  assert.equal(logs.length, 1);
  assert.equal(charges.length, 1);
  assert.deepEqual([logs[0].date, logs[0].minutes, logs[0].transactionId], ['2026-01-18', 35, charges[0].id]);
  assert.equal(charges[0].amount, 9.25);
  assert.throws(() => commitMobileEntry(entry('hobby-log', { hobbyName: '隔离爱好', minutes: 10 })), /未找到唯一/);
});

test('mobile vault rejects plaintext and altered envelopes and records only generic receipts', async () => {
  const account = entry('vault-account', {
    kind: 'bank', app: '样本银行', account: 'synthetic-user-234',
    password: '  synthetic-login-567 ', payPassword: 'synthetic-pay-89',
  });
  const sub = entry('subscription', {
    provider: '样本服务', service: '按月套餐', amount: '18.80', expireDate: '2026-02-15',
    binding: 'synthetic-binding-678', autoRenew: 'Apple',
  });
  const open = { openVaultDraft: vaultCipher.openDraft };
  assert.throws(() => commitMobileEntry(account, open), { status: 422 });
  const encrypted = { ...account, data: await sealVaultDraft(vaultCipher.descriptor, account) };
  const encryptedSub = { ...sub, data: await sealVaultDraft(vaultCipher.descriptor, sub) };
  assert.doesNotMatch(JSON.stringify(encrypted), /synthetic-|样本银行/);
  assert.throws(() => commitMobileEntry({ ...encrypted, id: randomUUID() }, open), { status: 422 });
  assert.throws(() => commitMobileEntry({ ...encrypted, kind: 'subscription' }, open), { status: 422 });
  assert.throws(() => commitMobileEntry({ ...encrypted, data: { ...encrypted.data, keyId: 'old-key' } }, open), { status: 422 });

  const accountReceipt = commitMobileEntry(encrypted, open);
  const subReceipt = commitMobileEntry(encryptedSub, open);
  const restarted = loadMobileVaultCipher(dir);
  assert.deepEqual(restarted.descriptor, vaultCipher.descriptor);
  assert.deepEqual(commitMobileEntry(encrypted, { openVaultDraft: restarted.openDraft }), accountReceipt);
  assert.equal(accountReceipt.entries[0].summary, '账号已保存');
  assert.equal(subReceipt.entries[0].summary, '订阅已保存');
  const db = JSON.parse(fs.readFileSync(dbFile, 'utf8'));
  const savedAccount = db.vaultAccounts.find(row => row.id === accountReceipt.entries[0].id);
  const savedSubscription = db.subscriptions.find(row => row.id === subReceipt.entries[0].id);
  assert.equal(db.vaultAccounts.filter(row => row.id === savedAccount.id).length, 1);
  assert.equal(savedAccount.password, account.data.password);
  assert.equal(savedAccount.payPassword, account.data.payPassword);
  assert.deepEqual([savedSubscription.purchaseDate, savedSubscription.expireDate, savedSubscription.amount],
    ['2026-01-15', '2026-02-15', 18.8]);
  assert.doesNotMatch(JSON.stringify(db.mobileRequests), /synthetic-|样本银行|样本服务/);
});

test('mobile health intake uses protected forms and preserves original dates without exposing them in receipts', async () => {
  const recordDate = '2025-08-09';
  const fixtures = [
    ['health-episode', { name: '模拟感冒记录', type: '感冒', endDate: '2025-08-11', symptoms: '头痛，乏力' }],
    ['health-metric', { type: 'bloodPressure', value: '116', value2: '74' }],
    ['health-checkup', { type: '体检', items: '项目甲，项目乙', abnormal: '模拟复查说明', nextDate: '2026-03-03' }],
    ['health-period', { endDate: '2025-08-13', flow: '少', pain: '无' }],
  ];
  const open = { openVaultDraft: vaultCipher.openDraft };
  const receipts = [];
  for (const [kind, fields] of fixtures) {
    const sample = entry(kind, { recordDate, ...fields });
    assert.throws(() => commitMobileEntry(sample, open), { status: 422 });
    const encrypted = { ...sample, data: await sealVaultDraft(vaultCipher.descriptor, sample) };
    assert.doesNotMatch(JSON.stringify(encrypted), /2025-08|模拟感冒记录|模拟复查说明|bloodPressure/);
    const receipt = commitMobileEntry(encrypted, open);
    assert.deepEqual(commitMobileEntry(encrypted, open), receipt);
    assert.equal(receipt.entries[0].summary, '健康记录已保存');
    receipts.push(receipt.entries[0]);
  }
  const db = JSON.parse(fs.readFileSync(dbFile, 'utf8'));
  const episode = db.healthEpisodes.find(row => row.id === receipts[0].id);
  const metric = db.healthMetrics.find(row => row.id === receipts[1].id);
  const checkup = db.healthCheckups.find(row => row.id === receipts[2].id);
  const period = db.healthPeriods.find(row => row.id === receipts[3].id);
  assert.deepEqual([episode.startDate, metric.date, checkup.date, period.startDate], Array(4).fill(recordDate));
  assert.deepEqual([episode.endDate, ...episode.symptoms, metric.value, metric.value2, checkup.nextDate, period.endDate, period.flow],
    ['2025-08-11', '头痛', '乏力', 116, 74, '2026-03-03', '2025-08-13', '少']);
  assert.doesNotMatch(JSON.stringify(db.mobileRequests), /2025-08|模拟感冒记录|模拟复查说明|bloodPressure/);
});

test('mobile health rejects missing blood pressure values and reversed dates before committing', async () => {
  const attempts = [
    entry('health-metric', { recordDate: '2025-08-09', type: 'bloodPressure', value: 116 }),
    entry('health-period', { recordDate: '2025-08-09', endDate: '2025-08-01' }),
  ];
  const before = fs.readFileSync(dbFile);
  for (const sample of attempts) {
    const encrypted = { ...sample, data: await sealVaultDraft(vaultCipher.descriptor, sample) };
    assert.throws(() => commitMobileEntry(encrypted, { openVaultDraft: vaultCipher.openDraft }), /舒张压|早于开始日期/);
    assert.equal(getDb().mobileRequests[sample.id], undefined);
  }
  assert.deepEqual(fs.readFileSync(dbFile), before);
});

const samplePhoto = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0xff, 0xd9]).toString('base64');

test('mobile trip photos and their receipt commit once and roll back if saving fails', t => {
  const uploads = path.join(dir, 'uploads', 'trips');
  const files = () => fs.existsSync(uploads) ? fs.readdirSync(uploads, { recursive: true, withFileTypes: true })
    .filter(item => item.isFile()).map(item => item.name).sort() : [];
  const sample = entry('trip', {
    title: '隔离旅行', place: '杭州', endDate: '2026-01-17', highlights: '虚构行程', photos: [samplePhoto, samplePhoto],
  });
  assert.throws(() => commitMobileEntry(entry('trip', { title: '超量照片', photos: Array(4).fill(samplePhoto) })), /最多暂存 3 张/);
  assert.throws(() => commitMobileEntry(entry('trip', { title: '非照片', photos: ['data:image/jpeg;base64,YQ=='] })), /照片内容无效/);
  assert.throws(() => commitMobileEntry(entry('trip', { title: '视频', photos: ['data:video/mp4;base64,YQ=='] })), /仅支持 JPG/);
  const longPhoto = 'data:image/jpeg;base64,' + Buffer.alloc(1024 * 1024 + 1).toString('base64');
  assert.throws(() => commitMobileEntry(entry('trip', { title: '过大照片', photos: [longPhoto] })), /不能超过 1MB/);
  const before = fs.readFileSync(dbFile);
  const initial = files();
  const rename = fs.renameSync;
  const fail = t.mock.method(fs, 'renameSync', (source, target) => {
    if (path.basename(target) === 'db.json') throw new Error('simulated commit error');
    return rename(source, target);
  });
  try {
    assert.throws(() => commitMobileEntry(sample), { status: 500 });
  } finally {
    fail.mock.restore();
  }
  assert.deepEqual(fs.readFileSync(dbFile), before);
  assert.deepEqual(files(), initial);
  assert.equal(getDb().mobileRequests[sample.id], undefined);
  const receipt = commitMobileEntry(sample);
  assert.deepEqual(commitMobileEntry(sample), receipt);
  const db = JSON.parse(fs.readFileSync(dbFile, 'utf8'));
  const trip = db.trips.find(row => row.id === receipt.entries[0].id);
  assert.deepEqual([trip.place, trip.startDate, trip.endDate], ['杭州', '2026-01-15', '2026-01-17']);
  assert.equal(trip.photos.length, 2);
  assert.equal(files().length, initial.length + 2);
  for (const photo of trip.photos) assert.equal(fs.readFileSync(path.join(dir, 'uploads', photo.file)).toString('base64'), samplePhoto.split(',')[1]);
});

test('mobile media keeps planned and completed dates distinct and rejects mismatched statuses', () => {
  const planned = entry('media', { kind: 'book', title: '计划阅读样本', status: '想读' });
  const finished = entry('media', { kind: 'movie', title: '已看样本影视', status: '看过', rating: '4', review: '样本感想', tags: '剧情，示例' });
  assert.throws(() => commitMobileEntry(entry('media', { kind: 'movie', title: '状态不适用', status: '想读' })), /对应的状态/);
  const plannedReceipt = commitMobileEntry(planned);
  const finishedReceipt = commitMobileEntry(finished);
  assert.deepEqual(commitMobileEntry(finished), finishedReceipt);
  const db = JSON.parse(fs.readFileSync(dbFile, 'utf8'));
  assert.equal(db.mediaItems.find(row => row.id === plannedReceipt.entries[0].id).finishedAt, '');
  const record = db.mediaItems.find(row => row.id === finishedReceipt.entries[0].id);
  assert.deepEqual([record.finishedAt, record.rating, record.review, ...record.tags], ['2026-01-15', 4, '样本感想', '剧情', '示例']);
});

test('mobile relationship records require encryption and a known person', async () => {
  const recordDate = '2025-07-14';
  const personId = 'mobile-known-person';
  const event = entry('relationship-event', { personId, recordDate, title: '隔离关系事件标题', category: '纪念', note: '隔离事件备注' });
  const mood = entry('relationship-mood', { personId, recordDate, mood: 'happy', intensity: '4', trigger: '隔离情绪备注' });
  const missing = entry('relationship-event', { personId: 'deleted-person', recordDate, title: '对象不存在' });
  const open = { openVaultDraft: vaultCipher.openDraft };
  const encrypted = async draft => ({ ...draft, data: await sealVaultDraft(vaultCipher.descriptor, draft) });
  assert.throws(() => commitMobileEntry(event, open), { status: 422 });
  const invalid = await encrypted(missing);
  assert.throws(() => commitMobileEntry(invalid, open), /人物不存在/);
  const eventDraft = await encrypted(event);
  assert.doesNotMatch(JSON.stringify(eventDraft), /隔离关系事件标题|2025-07-14|mobile-known-person/);
  const eventReceipt = commitMobileEntry(eventDraft, open);
  const moodReceipt = commitMobileEntry(await encrypted(mood), open);
  assert.deepEqual(commitMobileEntry(eventDraft, open), eventReceipt);
  const db = JSON.parse(fs.readFileSync(dbFile, 'utf8'));
  const savedEvent = db.milestones.find(row => row.id === eventReceipt.entries[0].id);
  const savedMood = db.moods.find(row => row.id === moodReceipt.entries[0].id);
  assert.deepEqual([savedEvent.personId, savedEvent.date, savedMood.personId, savedMood.date, savedMood.intensity],
    [personId, recordDate, personId, recordDate, 4]);
  assert.doesNotMatch(JSON.stringify(db.mobileRequests), /隔离关系事件标题|隔离情绪备注|2025-07-14|mobile-known-person/);
});

test('mobile listener requires its own origin and pairing and exposes only the intake app', async t => {
  const pairingCode = 'example-pairing-code12';
  let app;
  const { createServer } = await import('node:http');
  const server = createServer((req, res) => app(req, res)).listen(0, '127.0.0.1');
  t.after(async () => {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  });
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  app = createMobileApp({ origin, pairingCode, assets: path.resolve('client/mobile'), vaultCipher });
  const submit = (route, body, headers = {}) => fetch(origin + route, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origin, ...headers },
    body: JSON.stringify(body),
  });
  assert.equal((await fetch(origin)).status, 200);
  assert.match(await (await fetch(origin + '/sw.js')).text(), /lifeos-mobile-shell/);
  const sample = entry('diary', { content: '手机配对回归样本' });
  assert.equal((await submit('/api/intake', sample)).status, 401);
  const trip = entry('trip', { title: '照片入口样本', photos: [samplePhoto] });
  assert.equal((await submit('/api/trip-intake', trip)).status, 401);
  assert.equal((await submit('/api/catalog', {})).status, 401);
  assert.equal((await submit('/api/profile-avatar', {})).status, 401);
  assert.equal((await submit('/api/pair', { code: pairingCode }, { Origin: 'https://other.invalid' })).status, 403);
  assert.equal((await submit('/api/pair', { code: 'wrong' })).status, 401);
  const pair = await submit('/api/pair', { code: pairingCode });
  const cookie = pair.headers.get('set-cookie');
  assert.match(cookie, /__Host-lifeos-mobile=.*;.*Secure; SameSite=Strict/);
  const headers = { Cookie: cookie.split(';')[0] };
  assert.equal((await submit('/api/catalog', {}, { ...headers, Origin: 'https://other.invalid' })).status, 403);
  const snapshot = fs.readFileSync(dbFile);
  const catalogResponse = await submit('/api/catalog', {}, headers);
  assert.equal(catalogResponse.headers.get('cache-control'), 'no-store');
  const catalog = await catalogResponse.json();
  assert.deepEqual(catalog.exercises.find(ex => ex.id === 'fixture-exercise'), {
    id: 'fixture-exercise', name: '样本哑铃划船', part: '背部', weight: 22.5, unit: 'kg 单只',
  });
  assert.ok(catalog.accounts.every(row => Object.keys(row).sort().join(',') === 'id,name'));
  assert.ok(catalog.tags.includes('示例标签'));
  assert.ok(catalog.hobbies.some(row => row.name === '隔离爱好手账'));
  assert.ok(catalog.hobbies.every(row => Object.keys(row).sort().join(',') === 'category,id,name'));
  assert.deepEqual(catalog.vaultKey, vaultCipher.descriptor);
  assert.deepEqual(catalog.health.metrics.find(row => row.key === 'bloodPressure'),
    { key: 'bloodPressure', label: '血压', unit: 'mmHg', dual: true });
  assert.deepEqual(catalog.relationships.persons, [{ id: 'mobile-known-person', name: '样本联系人' }]);
  assert.ok(catalog.media.statuses.book.includes('读完'));
  assert.deepEqual(Object.keys(catalog.profile).sort(), ['avatarVersion', 'name']);
  assert.equal(catalog.profile.name, '测试用户');
  assert.match(catalog.profile.avatarVersion, /^[a-zA-Z0-9_-]{43}$/);
  assert.equal((await submit('/api/profile-avatar', { version: 'old' }, headers)).status, 404);
  const avatarResponse = await submit('/api/profile-avatar', { version: catalog.profile.avatarVersion }, headers);
  assert.equal(avatarResponse.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await avatarResponse.json(), {
    version: catalog.profile.avatarVersion, image: 'data:image/png;base64,' + avatarFixture.toString('base64'),
  });
  assert.doesNotMatch(JSON.stringify(catalog), /synthetic-|样本银行|样本服务|PRIVATE KEY|模拟感冒记录|模拟复查说明/);
  assert.doesNotMatch(JSON.stringify(catalog), /1993-06-09|隔离联系人私密备注|隔离关系事件标题|隔离情绪备注|已看样本影视/);
  assert.deepEqual(fs.readFileSync(dbFile), snapshot);
  assert.equal((await submit('/api/vault', {}, headers)).status, 404);
  assert.equal((await submit('/api/intake', sample, headers)).status, 200);
  assert.equal((await submit('/api/intake', trip, headers)).status, 400);
  assert.equal((await submit('/api/trip-intake', sample, headers)).status, 400);
  assert.equal((await submit('/api/trip-intake', trip, headers)).status, 200);
  const anotherTrip = entry('trip', { title: '照片存盘重试样本', photos: [samplePhoto] });
  const open = fs.openSync;
  const diskFailure = t.mock.method(fs, 'openSync', (file, ...args) => {
    if (args[0] === 'wx' && path.extname(file) === '.jpg') {
      throw Object.assign(new Error('fixture path should stay private'), { code: 'EACCES', syscall: 'open' });
    }
    return open(file, ...args);
  });
  try {
    const refused = await submit('/api/trip-intake', anotherTrip, headers);
    assert.equal(refused.status, 500);
    assert.doesNotMatch(await refused.text(), /fixture path/);
    assert.equal(getDb().mobileRequests[anotherTrip.id], undefined);
  } finally {
    diskFailure.mock.restore();
  }
  const retry = await (await submit('/api/trip-intake', anotherTrip, headers)).json();
  assert.equal(retry.id, anotherTrip.id);
  assert.deepEqual(await (await submit('/api/trip-intake', anotherTrip, headers)).json(), retry);
  assert.equal((await fetch(origin + '/api/vault')).status, 403);
});
