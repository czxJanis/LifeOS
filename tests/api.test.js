import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';

// Set the storage root before importing any application modules.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lifeos-api-'));
process.env.LIFE_OS_DATA_DIR = dir;
const { buildSeedData } = await import('./fixtures/seed.js');
const seed = buildSeedData();
seed.chat = [{ id: 'old-message', role: 'user', content: '旧格式示例会话', at: '2020-01-01T00:00:00Z' }];
seed.chats = [{ id: 'new-chat', title: '新格式示例会话', messages: [], createdAt: '2026-01-01T00:00:00Z' }];
seed.transactions.push({ id: 'old-advance', type: 'expense', accountId: seed.accounts[0].id, date: '2020-01-01', amount: 5, category: '其他', advance: true });
fs.writeFileSync(path.join(dir, 'db.json'), JSON.stringify(seed));
const { createApp } = await import('../server/app.js');
const { flush, getDb, save } = await import('../server/store.js');
const { rpgOverview } = await import('../server/services/rpg.js');
const server = createApp().listen(0, '127.0.0.1');
await once(server, 'listening');
const base = 'http://127.0.0.1:' + server.address().port + '/api';
const request = async (url, method = 'GET', body) => {
  const options = { method, headers: { 'Content-Type': 'application/json' } };
  if (body !== undefined) options.body = JSON.stringify(body);
  const response = await fetch(base + url, options);
  return { status: response.status, data: await response.json() };
};

test.after(async () => {
  flush();
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('all business overview reads succeed without rewriting data', async () => {
  const original = fs.readFileSync(path.join(dir, 'db.json'), 'utf8');
  for (const route of ['/health', '/meta', '/overview', '/finance', '/transactions', '/body', '/fitness', '/hobbies', '/diaries', '/vault', '/career', '/credentials', '/media', '/trips', '/rpg', '/ai/chats', '/ai/memories']) {
    const result = await request(route);
    assert.equal(result.status, 200, route);
    assert.ok(result.data, route);
  }
  const sessions = await request('/ai/chats');
  assert.deepEqual(new Set(sessions.data.map(session => session.id)), new Set(['chat_default', 'new-chat']));
  const oldChat = await request('/ai/chats/chat_default/messages');
  assert.equal(oldChat.data[0].id, 'old-message');
  const transactions = await request('/transactions?month=2020-01');
  assert.equal(transactions.data.find(row => row.id === 'old-advance').advance, false);
  flush();
  assert.equal(fs.readFileSync(path.join(dir, 'db.json'), 'utf8'), original);
  const combined = await request('/overview');
  assert.deepEqual(combined.data.rpg, rpgOverview());
});

test('only savings and daily account buckets are exposed and accepted', async () => {
  const db = getDb();
  const legacy = { id: 'legacy-big', name: '旧大额账户', bucket: 'big', openingBalance: 9999, target: 0, note: '' };
  db.accounts.push(legacy);
  try {
    const finance = await request('/finance');
    assert.equal(finance.status, 200);
    assert.ok(!finance.data.accounts.some(account => account.id === legacy.id));
    assert.ok(finance.data.accounts.every(account => ['savings', 'daily'].includes(account.bucket)));
    assert.equal(finance.data.totals.emergencyMonths, undefined);
    assert.equal(finance.data.totals.pension, undefined);
    const meta = await request('/meta');
    assert.deepEqual(meta.data.buckets.map(bucket => bucket.key), ['savings', 'daily']);
    const created = await request('/accounts', 'POST', { name: '旧类别新账户', bucket: 'pension' });
    assert.equal(created.status, 200);
    assert.equal(created.data.bucket, 'savings');
    const invalid = await request('/accounts/' + created.data.id, 'PATCH', { bucket: 'big' });
    assert.equal(invalid.status, 400);
    assert.equal((await request('/accounts/' + created.data.id, 'DELETE')).status, 200);
  } finally {
    db.accounts = db.accounts.filter(account => account.id !== legacy.id);
    save();
  }
});

test('each business collection supports create, edit and delete', async () => {
  const cases = [
    ['/accounts', { name: 'Test account', bucket: 'daily' }, { name: 'Updated' }],
    ['/transactions', { type: 'expense', amount: 12, accountId: seed.accounts[0].id, category: '其他' }, { amount: 15 }],
    ['/body/metrics', { weight: 60 }, { weight: 61 }],
    ['/fitness/exercises', { name: 'Test exercise', part: '背部' }, { weight: 25 }],
    ['/fitness/workouts', { exercise: 'Test exercise' }, { sets: 4 }],
    ['/hobbies', { name: 'Test hobby' }, { note: 'updated' }],
    ['/diaries', { content: 'Test diary' }, { content: 'Updated diary' }],
    ['/vault/accounts', { app: 'Test app' }, { note: 'updated' }],
    ['/vault/subscriptions', { provider: 'Test provider' }, { amount: 10 }],
    ['/career/experiences', { company: 'Test company' }, { role: 'Updated' }],
    ['/career/education', { school: 'Test school' }, { major: 'Updated' }],
    ['/career/goals', { title: 'Test goal' }, { progress: 20 }],
    ['/credentials', { title: 'Test credential' }, { note: 'updated' }],
    ['/media', { title: 'Test book' }, { rating: 4 }],
    ['/trips', { title: 'Test trip' }, { highlights: 'updated' }],
  ];
  for (const [route, body, patch] of cases) {
    const created = await request(route, 'POST', body);
    assert.equal(created.status, 200, route + ' create');
    assert.ok(created.data.id, route + ' id');
    const url = route + '/' + created.data.id;
    const updated = await request(url, 'PATCH', patch);
    assert.equal(updated.status, 200, route + ' edit');
    for (const [key, value] of Object.entries(patch)) assert.deepEqual(updated.data[key], value, route + '.' + key);
    const deleted = await request(url, 'DELETE');
    assert.equal(deleted.status, 200, route + ' delete');
    assert.equal(deleted.data.ok, true);
  }
});

test('hobby costs retain linked transaction behavior', async () => {
  const hobby = await request('/hobbies', 'POST', { name: 'Linked hobby' });
  const log = await request('/hobbies/logs', 'POST', { hobbyId: hobby.data.id, minutes: 30, cost: 20 });
  assert.equal(log.status, 200);
  assert.ok(getDb().transactions.some(t => t.id === log.data.transactionId && t.amount === 20));
  await request('/hobbies/logs/' + log.data.id, 'PATCH', { cost: 35, minutes: 45 });
  assert.equal(getDb().transactions.find(t => t.id === log.data.transactionId).amount, 35);
  await request('/hobbies/logs/' + log.data.id, 'DELETE');
  assert.equal(getDb().transactions.some(t => t.id === log.data.transactionId), false);
});

test('uploads are stored, served and removed within the isolated root', async () => {
  const record = await request('/media', 'POST', { title: 'Cover test' });
  const upload = await request('/media/' + record.data.id + '/cover', 'POST', { dataUrl: 'data:image/png;base64,YQ==' });
  assert.equal(upload.status, 200);
  assert.equal(fs.readFileSync(path.join(dir, 'uploads', upload.data.coverFile), 'utf8'), 'a');
  const response = await fetch(base + '/media/' + record.data.id + '/cover');
  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'a');
  await request('/media/' + record.data.id, 'DELETE');
  assert.equal(fs.existsSync(path.join(dir, 'uploads', upload.data.coverFile)), false);
});

test('unknown routes and invalid input return JSON errors', async () => {
  assert.equal((await request('/missing')).status, 404);
  const invalid = await request('/diaries', 'POST', {});
  assert.equal(invalid.status, 400);
  assert.equal(typeof invalid.data.error, 'string');
  const malformed = await fetch(base + '/diaries', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad' });
  assert.equal(malformed.status, 400);
  assert.equal(typeof (await malformed.json()).error, 'string');
});

test('invalid credential attachments never create a partial record', async () => {
  const count = getDb().credentials.length;
  const result = await request('/credentials', 'POST', { title: 'Invalid file', files: ['bad-data'] });
  assert.equal(result.status, 400);
  const overflow = await request('/credentials', 'POST', {
    title: 'Too many files',
    files: Array(11).fill('data:image/png;base64,YQ=='),
  });
  assert.equal(overflow.status, 400);
  assert.match(overflow.data.error, /10 个文件/);
  assert.equal(getDb().credentials.length, count);
});

test('AI settings rejects invalid connection fields before changing stored settings', async () => {
  flush();
  const dbFile = path.join(dir, 'db.json');
  const before = fs.readFileSync(dbFile);
  const settings = structuredClone(getDb().settings);
  for (const patch of [{ ollamaUrl: 123 }, { openaiBaseUrl: 'incomplete-address' }, { provider: 'unknown' }]) {
    const response = await request('/ai/settings', 'PATCH', patch);
    assert.equal(response.status, 400);
    assert.equal(typeof response.data.error, 'string');
  }
  assert.deepEqual(getDb().settings, settings);
  assert.deepEqual(fs.readFileSync(dbFile), before);
});

test('section analysis HTTP endpoints calculate current records without touching the database', async () => {
  const file = path.join(dir, 'db.json');
  flush();
  const original = fs.readFileSync(file, 'utf8');
  for (const section of ['overview', 'finance', 'body', 'fitness', 'health', 'hobbies', 'diary', 'media', 'trips', 'career']) {
    const { status, data } = await request('/ai/analysis/' + section, 'POST', { mode: 'rules' });
    assert.equal(status, 200, section);
    assert.equal(data.source, 'rules', section);
    assert.ok(data.facts.length, section);
  }
  const invalid = await request('/ai/analysis/invalid', 'POST', { mode: 'rules' });
  assert.equal(invalid.status, 400);
  const missing = await request('/ai/analysis/career-goal', 'POST', { mode: 'rules', subjectId: 'missing' });
  assert.equal(missing.status, 404);
  flush();
  assert.ok(fs.readFileSync(file, 'utf8') === original, 'analysis must not change the stored database');
});

test('resume keeps the previous attachment when writing the replacement or saving metadata fails', async t => {
  const open = fs.openSync;
  const rename = fs.renameSync;
  const upload = (name, mime, content) => request('/career/resume', 'POST', {
    name, dataUrl: 'data:' + mime + ';base64,' + Buffer.from(content).toString('base64'),
  });
  const docx = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const original = await upload('old.docx', docx, 'old contents');
  assert.equal(original.status, 200);
  const oldRef = getDb().careerProfile.resumeFile;
  let mock = t.mock.method(fs, 'openSync', (file, ...args) => {
    if (String(file).endsWith('.pdf') && args[0] === 'wx') throw new Error('simulated attachment write failure');
    return open(file, ...args);
  });
  try {
    assert.equal((await upload('new.pdf', 'application/pdf', 'new contents')).status, 400);
  } finally {
    mock.mock.restore();
  }
  mock = t.mock.method(fs, 'renameSync', (from, to) => {
    if (String(to).endsWith('db.json')) throw new Error('simulated database write failure');
    return rename(from, to);
  });
  try {
    assert.equal((await upload('new.pdf', 'application/pdf', 'new contents')).status, 500);
  } finally {
    mock.mock.restore();
  }
  assert.equal(getDb().careerProfile.resumeFile, oldRef);
  assert.equal(await (await fetch(base + '/career/resume')).text(), 'old contents');
  const replaced = await upload('new.pdf', 'application/pdf', 'new contents');
  assert.equal(replaced.status, 200);
  assert.equal(await (await fetch(base + '/career/resume')).text(), 'new contents');
  assert.equal(fs.existsSync(path.join(dir, 'uploads', oldRef)), false);
});

test('monthly billing fills due months once, clamps days and respects a deleted generated row', async () => {
  const { syncRecurringTransactions, deleteTransaction } = await import('../server/services/finance.js');
  const db = getDb();
  const previous = db.transactions;
  db.transactions = [{
    id: 'billing-master', type: 'expense', amount: 70, category: '生活', accountId: seed.accounts[0].id,
    date: '2026-01-31', occurrenceDate: '2026-01-31', createdAt: '2026-01-31T12:00:00Z', autoBilling: true,
  }];
  try {
    assert.equal(syncRecurringTransactions('2026-02-27'), 0);
    assert.equal(syncRecurringTransactions('2026-02-28'), 1);
    assert.equal(syncRecurringTransactions('2026-02-28'), 0);
    const feb = db.transactions.find(row => row.generatedFrom === 'billing-master');
    assert.equal(feb?.date, '2026-02-28');
    deleteTransaction(feb.id);
    assert.equal(syncRecurringTransactions('2026-03-30'), 0);
    assert.equal(syncRecurringTransactions('2026-03-31'), 1);
    assert.deepEqual(db.transactions.filter(row => row.generatedFrom === 'billing-master').map(row => row.date), ['2026-03-31']);
  } finally {
    db.transactions = previous;
  }
});

test('opening finance reconciles a due legacy plan, and a second read does not duplicate it', async () => {
  const { todayISO } = await import('../server/store.js');
  const { shiftDate } = await import('../server/lib/dates.js');
  const date = todayISO();
  const currentMonth = date.slice(0, 7);
  const previousMonth = shiftDate(currentMonth + '-01', -1).slice(0, 7);
  const db = getDb();
  const original = db.transactions;
  db.transactions = [{
    id: 'legacy-bill', type: 'expense', amount: 70, category: '生活', accountId: seed.accounts[0].id,
    date: previousMonth + '-01', occurrenceDate: previousMonth + '-01', createdAt: previousMonth + '-01T12:00:00Z', autoBilling: true,
  }];
  try {
    const first = await request('/finance?month=' + currentMonth);
    assert.equal(first.status, 200);
    assert.equal(first.data.transactions.filter(row => row.generatedFrom === 'legacy-bill').length, 1);
    const second = await request('/transactions?month=' + currentMonth);
    assert.equal(second.status, 200);
    assert.equal(second.data.filter(row => row.generatedFrom === 'legacy-bill').length, 1);
    const onDisk = JSON.parse(fs.readFileSync(path.join(dir, 'db.json'), 'utf8')).transactions;
    assert.equal(onDisk.filter(row => row.generatedFrom === 'legacy-bill').length, 1);
  } finally {
    db.transactions = original;
  }
});

test('balance ledger snapshots, transfers and budget validate input and persist', async () => {
  const dailyId = seed.accounts.find(account => account.bucket === 'daily').id;
  const savingsId = seed.accounts.find(account => account.bucket === 'savings').id;
  const before = getDb().balanceSnapshots.length;

  const created = await request('/finance/snapshots', 'POST', { accountId: dailyId, date: '2026-06-01', balance: 2500, note: '月初余额' });
  assert.equal(created.status, 200);
  const overwritten = await request('/finance/snapshots', 'POST', { accountId: dailyId, date: '2026-06-01', balance: 2600 });
  assert.equal(overwritten.status, 200);
  assert.equal(overwritten.data.id, created.data.id);
  assert.equal(overwritten.data.balance, 2600);
  assert.equal(getDb().balanceSnapshots.filter(row => row.date === '2026-06-01' && row.accountId === dailyId).length, 1);

  const badAccount = await request('/finance/snapshots', 'POST', { accountId: 'no-such-account', balance: 10 });
  assert.equal(badAccount.status, 400);
  assert.match(badAccount.data.error, /资金账户不存在/);
  const negative = await request('/finance/snapshots', 'POST', { accountId: dailyId, balance: -1 });
  assert.equal(negative.status, 400);
  assert.match(negative.data.error, /非负数/);
  const notNumber = await request('/finance/snapshots', 'POST', { accountId: dailyId, balance: 'abc' });
  assert.equal(notNumber.status, 400);

  const filtered = await request('/finance/snapshots?accountId=' + savingsId);
  assert.equal(filtered.status, 200);
  assert.ok(filtered.data.every(row => row.accountId === savingsId));

  const other = await request('/finance/snapshots', 'POST', { accountId: savingsId, date: '2026-06-01', balance: 30000 });
  assert.equal(other.status, 200);
  const clash = await request('/finance/snapshots/' + created.data.id, 'PATCH', { accountId: savingsId, date: '2026-06-01' });
  assert.equal(clash.status, 400);
  assert.match(clash.data.error, /该账户当天已有余额记录/);
  const edited = await request('/finance/snapshots/' + created.data.id, 'PATCH', { balance: 2700 });
  assert.equal(edited.status, 200);
  assert.equal(edited.data.balance, 2700);
  assert.equal((await request('/finance/snapshots/' + created.data.id, 'DELETE')).data.ok, true);
  assert.equal((await request('/finance/snapshots/' + other.data.id, 'DELETE')).data.ok, true);
  assert.equal(getDb().balanceSnapshots.length, before);

  const transfer = await request('/finance/transfers', 'POST', { date: '2026-06-05', amount: 800, note: '月初转入' });
  assert.equal(transfer.status, 200);
  const badTransfer = await request('/finance/transfers', 'POST', { amount: 0 });
  assert.equal(badTransfer.status, 400);
  assert.match(badTransfer.data.error, /正数/);
  const editedTransfer = await request('/finance/transfers/' + transfer.data.id, 'PATCH', { amount: 850 });
  assert.equal(editedTransfer.status, 200);
  assert.equal(editedTransfer.data.amount, 850);
  const monthList = await request('/finance/transfers?month=2026-06');
  assert.ok(monthList.data.some(row => row.id === transfer.data.id && row.amount === 850));
  assert.equal((await request('/finance/transfers/' + transfer.data.id, 'DELETE')).data.ok, true);
  assert.equal(getDb().transfers.some(row => row.id === transfer.data.id), false);

  const budget = await request('/finance/budget', 'PATCH', { daily: 5500, rent: 2100 });
  assert.deepEqual(budget.data, { daily: 5500, rent: 2100 });
  const badBudget = await request('/finance/budget', 'PATCH', { daily: -5 });
  assert.equal(badBudget.status, 400);
  const kept = await request('/finance/budget', 'PATCH', { rent: 2200 });
  assert.equal(kept.data.daily, 5500);
  assert.equal(kept.data.rent, 2200);
  const overview = await request('/finance');
  assert.equal(overview.data.budget.daily, 5500);
  assert.equal(overview.data.budget.rent, 2200);
  await request('/finance/budget', 'PATCH', { daily: 4200, rent: 1200 });
});

test('dropping an AI receipt and retrying its request commits one transaction and a durable replay pointer', async () => {
  const { randomUUID } = await import('node:crypto');
  const { createChat } = await import('../server/ai/index.js');
  const settings = getDb().settings;
  getDb().settings = { ...settings, provider: 'offline' };
  const session = createChat();
  const requestId = randomUUID();
  const body = { requestId, chatId: session.id, message: '前天更新余额：日常消费19.87元' };
  const submit = () => fetch(base + '/ai/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const count = () => getDb().balanceSnapshots.filter(row => row.balance === 19.87).length;
  try {
    const initial = count();
    const first = await submit();
    await first.body.cancel();
    const receipt = await (await submit()).text();
    assert.match(receipt, /event: done/);
    assert.match(receipt, /19\.87/);
    assert.equal(count(), initial + 1);
    const persisted = JSON.parse(fs.readFileSync(path.join(dir, 'db.json'), 'utf8'));
    const pointer = persisted.chatRequests[requestId];
    assert.equal(pointer.chatId, session.id);
    assert.ok(persisted.chats.find(item => item.id === session.id).messages.some(msg => msg.id === pointer.messageId && msg.role === 'assistant'));
    assert.equal(persisted.balanceSnapshots.filter(row => row.balance === 19.87).length, initial + 1);
    await (await fetch(base + '/ai/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, requestId: randomUUID(), message: '昨天更新余额：日常消费19.87元' }) })).text();
    assert.equal(count(), initial + 2);
  } finally {
    getDb().settings = settings;
  }
});

test('AI rejects new writes to deleted chats and still acknowledges previously committed requests', async () => {
  const { randomUUID } = await import('node:crypto');
  const created = await request('/ai/chats', 'POST', { title: '隔离样本旧会话' });
  assert.equal(created.status, 200);
  const body = {
    chatId: created.data.id,
    requestId: randomUUID(),
    message: '从储蓄转入日常38.76元',
  };
  const submit = async payload => {
    const response = await fetch(base + '/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return (await response.text()).split('\n\n').filter(Boolean);
  };
  const initial = getDb().transfers.length;
  assert.ok((await submit(body)).includes('event: done\ndata: {"ok":true}'));
  assert.equal(getDb().transfers.length, initial + 1);
  const removed = await request('/ai/chats/' + body.chatId, 'DELETE');
  assert.equal(removed.data.ok, true);
  const dbFile = path.join(dir, 'db.json');
  const snapshot = fs.readFileSync(dbFile);
  const chatCount = getDb().chats.length;

  const newRequestId = randomUUID();
  const error = await submit({ ...body, requestId: newRequestId });
  assert.match(error.at(-1), /^event: error\ndata: .*切换或新建会话/);
  assert.ok(!error.some(frame => frame.startsWith('event: action')));
  assert.equal(getDb().chatRequests[newRequestId], undefined);

  const replay = await submit(body);
  assert.ok(replay.includes('event: done\ndata: {"ok":true}'));
  assert.ok(!replay.some(frame => frame.startsWith('event: action')));
  assert.equal(getDb().transfers.length, initial + 1);
  assert.equal(getDb().chats.length, chatCount);
  assert.deepEqual(fs.readFileSync(dbFile), snapshot);
});

test('avatar replacement preserves old bytes and metadata when the database commit fails', async t => {
  const post = (mime, content) => request('/profile/avatar', 'POST', { dataUrl: 'data:' + mime + ';base64,' + Buffer.from(content).toString('base64') });
  assert.equal((await post('image/png', 'old avatar bytes')).status, 200);
  const oldRef = getDb().profile.avatarFile;
  const rename = fs.renameSync;
  const mock = t.mock.method(fs, 'renameSync', (source, target) => {
    if (String(target).endsWith('db.json')) throw new Error('simulated avatar commit failure');
    return rename(source, target);
  });
  try {
    for (const mime of ['image/png', 'image/jpeg']) assert.equal((await post(mime, 'new avatar bytes')).status, 500);
  } finally {
    mock.mock.restore();
  }
  assert.equal(getDb().profile.avatarFile, oldRef);
  assert.equal(await (await fetch(base + '/profile/avatar')).text(), 'old avatar bytes');
  assert.equal(fs.readdirSync(dir).filter(file => file.startsWith('avatar-')).length, 1);
  assert.equal((await post('image/jpeg', 'new avatar bytes')).status, 200);
  assert.equal(await (await fetch(base + '/profile/avatar')).text(), 'new avatar bytes');
  assert.equal(fs.existsSync(path.join(dir, oldRef)), false);
});

test('an existing first-month manual payment fulfills the month even if its date differs from the due day', async () => {
  const { createTransaction, syncRecurringTransactions } = await import('../server/services/finance.js');
  const db = getDb();
  const original = db.transactions;
  db.transactions = [];
  try {
    const master = createTransaction({
      type: 'expense', amount: 81, category: '生活', accountId: seed.accounts[0].id,
      date: '2026-01-15', occurrenceDate: '2026-01-05', autoBilling: true,
    });
    syncRecurringTransactions();
    assert.deepEqual(db.transactions.filter(row => row.date.startsWith('2026-01')).map(row => row.id), [master.id]);
    assert.equal(db.transactions.filter(row => row.date === '2026-02-05' && row.generatedFrom === master.id).length, 1);
  } finally {
    db.transactions = original;
  }
});

test('transaction creation and editing reject nonexistent accounts and invalid transfer destinations', async () => {
  const db = getDb();
  const before = db.transactions.length;
  const accountId = seed.accounts[0].id;
  const targetAccountId = seed.accounts[1].id;
  const payment = { type: 'expense', amount: 37, category: '餐饮', accountId };
  for (const [payload, expected] of [
    [{ ...payment, accountId: 'no-source' }, /资金账户不存在/],
    [{ ...payment, type: 'transfer', targetAccountId: 'no-target' }, /目标账户不存在/],
    [{ ...payment, type: 'transfer', targetAccountId: accountId }, /必须不同/],
  ]) {
    const result = await request('/transactions', 'POST', payload);
    assert.equal(result.status, 400);
    assert.match(result.data.error, expected);
    assert.equal(db.transactions.length, before);
  }
  const created = await request('/transactions', 'POST', { ...payment, type: 'transfer', targetAccountId });
  assert.equal(created.status, 200);
  const url = '/transactions/' + created.data.id;
  assert.equal((await request(url, 'PATCH', { accountId: 'no-source' })).status, 400);
  assert.equal((await request(url, 'PATCH', { targetAccountId: 'no-target' })).status, 400);
  const edited = await request(url, 'PATCH', { type: 'expense' });
  assert.equal(edited.status, 200);
  assert.equal(edited.data.targetAccountId, null);
});

test('media and trip covers preserve their original bytes if persistence fails', async t => {
  const seeds = [
    { route: '/media', input: { title: '虚构作品', kind: 'book' }, collection: 'mediaItems' },
    { route: '/trips', input: { title: '虚构旅行' }, collection: 'trips' },
  ];
  const rename = fs.renameSync;
  for (const { route, input, collection } of seeds) {
    const item = (await request(route, 'POST', input)).data;
    const endpoint = route + '/' + item.id + '/cover';
    const upload = (mime, contents) => request(endpoint, 'POST', { dataUrl: 'data:' + mime + ';base64,' + Buffer.from(contents).toString('base64') });
    const initial = await upload('image/png', 'original bytes');
    assert.equal(initial.status, 200, route);
    const original = initial.data.coverFile;
    const simulate = t.mock.method(fs, 'renameSync', (source, target) => {
      if (String(target).endsWith('db.json')) throw new Error('simulated cover commit failure');
      return rename(source, target);
    });
    try {
      for (const mime of ['image/png', 'image/jpeg']) assert.equal((await upload(mime, 'failed bytes')).status, 500, route);
      if (route === '/trips') assert.equal((await request(endpoint, 'DELETE')).status, 500);
    } finally {
      simulate.mock.restore();
    }
    assert.equal(await (await fetch(base + endpoint)).text(), 'original bytes');
    assert.equal(getDb()[collection].find(row => row.id === item.id).coverFile, original);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'db.json'), 'utf8'))[collection].find(row => row.id === item.id).coverFile, original);
    const replacement = await upload('image/jpeg', 'new bytes');
    assert.equal(replacement.status, 200, route);
    assert.equal(await (await fetch(base + endpoint)).text(), 'new bytes');
    assert.equal(fs.existsSync(path.join(dir, 'uploads', original)), false);
    if (route === '/trips') {
      assert.equal((await request(endpoint, 'DELETE')).status, 200);
      assert.equal((await fetch(base + endpoint)).status, 404);
      assert.equal(fs.existsSync(path.join(dir, 'uploads', replacement.data.coverFile)), false);
      const saved = JSON.parse(fs.readFileSync(path.join(dir, 'db.json'), 'utf8'));
      assert.equal(saved.trips.find(row => row.id === item.id).coverFile, null);
    }
  }
});

test('AI media deletion removes its cover only after the database commits', async t => {
  const { chat, createChat } = await import('../server/ai/index.js');
  const { transact } = await import('../server/store.js');
  const item = (await request('/media', 'POST', { title: '隔离测试书名', kind: 'book' })).data;
  const endpoint = '/media/' + item.id + '/cover';
  const cover = await request(endpoint, 'POST', { dataUrl: 'data:image/png;base64,YQ==' });
  assert.equal(cover.status, 200);
  const file = path.join(dir, 'uploads', cover.data.coverFile);
  const session = transact(() => createChat());
  const removeWithAI = () => chat('请删除书影音记录 ' + item.id, session.id, {
    statusProvider: async () => ({ provider: 'openai', model: 'fixture', ready: true }),
    generate: async () => JSON.stringify({ type: 'delete_media', data: { id: item.id } }),
  });
  const rename = fs.renameSync;
  const simulate = t.mock.method(fs, 'renameSync', (source, target) => {
    if (path.basename(target) === 'db.json') throw new Error('simulated AI media commit failure');
    return rename(source, target);
  });
  try {
    await assert.rejects(removeWithAI(), { status: 500 });
  } finally {
    simulate.mock.restore();
  }
  assert.equal(getDb().mediaItems.find(row => row.id === item.id).coverFile, cover.data.coverFile);
  assert.equal(await (await fetch(base + endpoint)).text(), 'a');

  const result = await removeWithAI();
  assert.deepEqual(result.actions.map(action => action.type), ['delete_media']);
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'db.json'), 'utf8'));
  assert.ok(!saved.mediaItems.some(row => row.id === item.id));
  assert.equal(fs.existsSync(file), false);
  assert.equal((await fetch(base + endpoint)).status, 404);
});

test('AI hobby deletion removes its avatar only after the database commits', async t => {
  const { chat, createChat } = await import('../server/ai/index.js');
  const { transact } = await import('../server/store.js');
  const hobby = (await request('/hobbies', 'POST', { name: '隔离样本纸雕' })).data;
  const endpoint = '/hobbies/' + hobby.id + '/avatar';
  assert.equal((await request(endpoint, 'POST', { dataUrl: 'data:image/png;base64,YQ==' })).status, 200);
  const fileName = getDb().hobbies.find(row => row.id === hobby.id).avatarFile;
  const file = path.join(dir, 'hobby-avatars', fileName);
  const log = (await request('/hobbies/logs', 'POST', { hobbyId: hobby.id, minutes: 20, cost: 35 })).data;
  const session = transact(() => createChat());
  const removeWithAI = () => chat('请删除爱好 ' + hobby.id, session.id, {
    statusProvider: async () => ({ provider: 'openai', model: 'fixture', ready: true }),
    generate: async () => JSON.stringify({ type: 'delete_hobby', data: { id: hobby.id } }),
  });
  const rename = fs.renameSync;
  const simulate = t.mock.method(fs, 'renameSync', (source, target) => {
    if (path.basename(target) === 'db.json') throw new Error('simulated AI hobby commit failure');
    return rename(source, target);
  });
  try {
    await assert.rejects(removeWithAI(), { status: 500 });
  } finally {
    simulate.mock.restore();
  }
  assert.equal(getDb().hobbies.find(row => row.id === hobby.id).avatarFile, fileName);
  assert.ok(getDb().hobbyLogs.some(row => row.id === log.id));
  assert.ok(getDb().transactions.some(row => row.id === log.transactionId));
  assert.equal(await (await fetch(base + endpoint)).text(), 'a');

  const result = await removeWithAI();
  assert.deepEqual(result.actions.map(action => action.type), ['delete_hobby']);
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'db.json'), 'utf8'));
  assert.ok(!saved.hobbies.some(row => row.id === hobby.id));
  assert.ok(!saved.hobbyLogs.some(row => row.id === log.id));
  assert.ok(!saved.transactions.some(row => row.id === log.transactionId));
  assert.equal(fs.existsSync(file), false);
  assert.equal((await fetch(base + endpoint)).status, 404);
});

test('manual writes report disk failure, restore in-memory state, and only succeed after persisting', async t => {
  flush();
  const file = path.join(dir, 'db.json');
  const original = fs.readFileSync(file, 'utf8');
  const db = getDb();
  const before = structuredClone(db.transactions);
  const payload = { type: 'expense', amount: 23.09, accountId: seed.accounts[0].id, category: '餐饮' };
  const rename = fs.renameSync;
  const failing = () => t.mock.method(fs, 'renameSync', (source, target) => {
    if (path.basename(String(target)) === 'db.json') throw new Error('simulated manual transaction disk failure');
    return rename(source, target);
  });
  let fault = failing();
  try {
    const response = await request('/transactions', 'POST', payload);
    assert.equal(response.status, 500);
    assert.match(response.data.error, /操作已撤回/);
    assert.deepEqual(db.transactions, before);
    assert.ok(fs.readFileSync(file, 'utf8') === original, 'original database bytes must be preserved');
  } finally {
    fault.mock.restore();
  }

  const saved = await request('/transactions', 'POST', payload);
  assert.equal(saved.status, 200);
  const onDisk = () => JSON.parse(fs.readFileSync(file, 'utf8')).transactions.find(row => row.id === saved.data.id);
  assert.equal(onDisk().amount, 23.09);
  const url = '/transactions/' + saved.data.id;
  fault = failing();
  try {
    assert.equal((await request(url, 'PATCH', { amount: 99 })).status, 500);
    assert.equal((await request(url, 'DELETE')).status, 500);
    assert.equal(db.transactions.find(row => row.id === saved.data.id).amount, 23.09);
    assert.equal(onDisk().amount, 23.09);
  } finally {
    fault.mock.restore();
  }
  assert.equal((await request(url, 'DELETE')).status, 200);
  assert.equal(onDisk(), undefined);
});

test('attachment deletion and upload use the same durable commit across travel, credentials and vault', async t => {
  const file = path.join(dir, 'db.json');
  const originalBytes = 'synthetic protected attachment';
  const payload = { name: 'fixture.png', dataUrl: 'data:image/png;base64,' + Buffer.from(originalBytes).toString('base64') };
  const groups = [
    { create: '/trips', input: { title: '虚构资料旅行' }, files: 'photos', field: 'photos', collection: 'trips', getPath: '/file' },
    { create: '/credentials', input: { title: '虚构资料证明', type: '其他' }, files: 'files', field: 'files', collection: 'credentials', getPath: '' },
    { create: '/vault/accounts', input: { app: '虚构资料账号' }, files: 'cards', field: 'cards', collection: 'vaultAccounts', getPath: '/file' },
  ];
  const rename = fs.renameSync;
  for (const group of groups) {
    const row = (await request(group.create, 'POST', group.input)).data;
    const entity = group.create + '/' + row.id;
    const endpoint = entity + '/' + group.files;
    const created = await request(endpoint, 'POST', payload);
    assert.equal(created.status, 200, group.collection);
    const attachment = created.data[group.field][0].file;
    const fullPath = path.join(dir, 'uploads', attachment);
    const onDisk = () => JSON.parse(fs.readFileSync(file, 'utf8'))[group.collection].find(item => item.id === row.id);
    const inMemory = () => getDb()[group.collection].find(item => item.id === row.id);
    assert.equal(onDisk()[group.field][0].file, attachment);
    assert.equal(fs.readFileSync(fullPath, 'utf8'), originalBytes);

    const diskFailure = t.mock.method(fs, 'renameSync', (source, target) => {
      if (path.basename(String(target)) === 'db.json') throw new Error('simulated attachment disk failure');
      return rename(source, target);
    });
    try {
      assert.equal((await request(endpoint + '/0', 'DELETE')).status, 500);
      assert.equal((await request(entity, 'DELETE')).status, 500);
      assert.equal((await request(endpoint, 'POST', payload)).status, 500);
    } finally {
      diskFailure.mock.restore();
    }
    assert.deepEqual(inMemory()[group.field], onDisk()[group.field]);
    assert.equal(onDisk()[group.field].length, 1);
    assert.equal(fs.readFileSync(fullPath, 'utf8'), originalBytes);
    assert.equal(fs.readdirSync(path.dirname(fullPath)).filter(name => name.includes(row.id) || group.collection === 'trips').length, 1);
    assert.equal(await (await fetch(base + endpoint + '/0' + group.getPath)).text(), originalBytes);

    assert.equal((await request(endpoint + '/0', 'DELETE')).status, 200);
    assert.equal(onDisk()[group.field].length, 0);
    assert.equal(fs.existsSync(fullPath), false);
  }
});
