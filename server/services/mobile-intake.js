import { createHash } from 'node:crypto';
import { executeBatch } from '../ai/execute-batch.js';
import { planEntries } from '../ai/entry-parser.js';
import { isValidDate } from '../lib/dates.js';
import { getDb, save, transact } from '../store.js';
import { addBodyMetric } from './body.js';
import { createCareerChallenge } from './career.js';
import { createDiary } from './diary.js';
import { createSnapshot, createTransfer } from './finance.js';
import { createWorkout } from './fitness.js';
import { createHobby, createHobbyLog } from './hobbies.js';
import { createMobileHealthEntry, isMobileHealthKind } from './mobile-health.js';
import { createMobileMedia } from './mobile-media.js';
import { createMobileRelationshipEntry, isMobileRelationshipKind } from './mobile-relationships.js';
import { createMobileTrip } from './mobile-trip.js';
import { createSubscription, createVaultAccount } from './vault.js';

const allowedActions = new Set(['add_balance', 'add_transfer', 'add_diary', 'add_body_metric', 'add_workout']);
const requestIdPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const vaultKinds = new Set(['vault-account', 'subscription']);

function text(value, label, max, required = false) {
  const result = typeof value === 'string' ? value.trim() : '';
  if (required && !result) throw new Error(`请填写${label}`);
  if (result.length > max) throw new Error(`${label}不能超过 ${max} 字`);
  return result;
}

function number(value, label, min, max, integer = false) {
  const parsed = typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN;
  if (!Number.isFinite(parsed) || parsed < min || parsed > max || (integer && !Number.isInteger(parsed))) {
    throw new Error(`${label}无效`);
  }
  return parsed;
}

function optionalAmount(value) {
  return value === '' || value === undefined ? 0 : number(value, '金额', 0, Number.MAX_SAFE_INTEGER / 100);
}

function privateText(value, label, max) {
  if (value === undefined) return '';
  if (typeof value !== 'string' || value.length > max) throw new Error(`${label}不能超过 ${max} 字`);
  return value;
}

function createVaultEntry(kind, data, date) {
  if (kind === 'vault-account') {
    const record = createVaultAccount({
      kind: data.kind,
      app: text(data.app, '应用或银行名称', 40, true),
      account: privateText(data.account, '账号', 80),
      password: privateText(data.password, '登录密码', 120),
      payPassword: privateText(data.payPassword, '支付密码', 120),
      binding: privateText(data.binding, '绑定信息', 80),
      note: privateText(data.note, '备注', 120),
    });
    return { id: record.id, summary: '账号已保存' };
  }
  const forever = data.forever === true;
  const expireDate = data.expireDate || '';
  if (!forever && expireDate && !isValidDate(expireDate)) throw new Error('到期日期无效');
  const record = createSubscription({
    provider: text(data.provider, '服务商', 40, true),
    service: text(data.service, '订阅项目', 60),
    account: privateText(data.account, '账号', 80),
    amount: optionalAmount(data.amount),
    autoRenew: text(data.autoRenew, '续费方式', 20),
    binding: privateText(data.binding, '绑定信息', 80),
    purchaseDate: date,
    expireDate,
    forever,
    note: privateText(data.note, '备注', 120),
  });
  return { id: record.id, summary: '订阅已保存' };
}

function hobbyForLog(data) {
  const id = text(data.hobbyId, '爱好项目', 160);
  const name = text(data.hobbyName, '爱好名称', 100, !id);
  const matches = getDb().hobbies.filter(hobby => id ? hobby.id === id : hobby.name === name);
  if (matches.length !== 1) throw new Error('未找到唯一的爱好，请刷新选项后重新选择。');
  return matches[0];
}

function createManualEntry(kind, data, date) {
  const base = { date, source: 'mobile' };
  if (kind === 'finance') {
    const note = text(data.note, '备注', 120);
    if (data.type === 'transfer') {
      const amount = number(data.amount, '转入金额', 0.01, Number.MAX_SAFE_INTEGER / 100);
      const record = createTransfer({ ...base, amount, note });
      return { id: record.id, summary: `储蓄转入日常 ¥${record.amount}` };
    }
    if (!['balance', 'income', undefined, ''].includes(data.type)) {
      throw new Error('请选择更新余额或转入日常；消费流水已改为余额台账');
    }
    const balance = number(data.balance ?? data.amount, '余额', 0, Number.MAX_SAFE_INTEGER / 100);
    const accountId = text(data.accountId, '账户', 160)
      || getDb().accounts.find(account => account.bucket === 'daily')?.id
      || '';
    const record = createSnapshot({ ...base, accountId, balance, note });
    const account = getDb().accounts.find(row => row.id === record.accountId);
    return { id: record.id, summary: `余额更新 · ${account?.name || ''} ¥${record.balance}` };
  }
  if (kind === 'diary') {
    const tags = Array.isArray(data.tags) ? data.tags.map(tag => text(tag, '标签', 12)).filter(Boolean) : [];
    if (tags.length > 8) throw new Error('每篇日记最多 8 个标签');
    const record = createDiary({
      ...base, title: text(data.title, '标题', 60), content: text(data.content, '日记内容', 20_000, true),
      tags,
    });
    return { id: record.id, summary: `日记 · ${record.title}` };
  }
  if (kind === 'body') {
    const weight = number(data.weight, '体重', 0.01, 1000);
    const record = addBodyMetric({ ...base, weight, note: text(data.note, '备注', 120) });
    return { id: record.id, summary: `体重 ${record.weight} kg` };
  }
  if (kind === 'workout') {
    const exercise = text(data.exercise, '训练动作', 200, true);
    const part = text(data.part, '训练部位', 20);
    const unit = text(data.unit, '负重单位', 20) || 'kg';
    const weight = number(data.weight, '负重', 0, 10_000);
    const sets = number(data.sets, '组数', 1, 1000, true);
    const reps = number(data.reps, '次数', 1, 10_000, true);
    const record = createWorkout({ ...base, exercise, part, unit, weight, sets, reps, note: text(data.note, '备注', 120) });
    return { id: record.id, summary: `${record.exercise} · ${sets} 组 × ${reps} 次` };
  }
  if (kind === 'hobby') {
    const name = text(data.name, '爱好名称', 100, true);
    const record = createHobby({
      name, startedAt: date, category: text(data.category, '分类', 20),
      status: text(data.status, '进度', 20), note: text(data.note, '备注', 200),
    });
    return { id: record.id, summary: `新增爱好 · ${record.name}` };
  }
  if (kind === 'hobby-log') {
    const hobby = hobbyForLog(data);
    const minutes = data.minutes === '' || data.minutes === undefined ? 0 : number(data.minutes, '投入时长', 0, 1440, true);
    const cost = optionalAmount(data.cost);
    if (!minutes && !cost) throw new Error('请填写投入时长或支出，至少一项');
    const record = createHobbyLog({
      ...base, hobbyId: hobby.id, minutes, cost,
      output: text(data.output, '产出', 80), note: text(data.note, '备注', 120),
    });
    return { id: record.id, summary: `${hobby.name} · ${record.minutes ? `${record.minutes} 分钟` : `消费 ¥${record.cost}`}` };
  }
  if (kind === 'media') return createMobileMedia(data, date);
  if (kind === 'career-challenge') {
    const record = createCareerChallenge({
      ...base,
      goalId: data.goalId,
      challenge: data.challenge,
      mood: data.mood,
      encouragement: data.encouragement,
      solution: data.solution,
      result: data.result,
    });
    return { id: record.id, summary: `目标挑战 · ${String(record.challenge || '').slice(0, 20)}` };
  }
  throw new Error('手机端不支持此类录入');
}

function createQuickEntries(data, date) {
  const message = text(data.message, '录入内容', 2000, true);
  const plan = planEntries(message, date);
  if (plan.issue) throw new Error(plan.issue);
  if (plan.unresolved.length || !plan.actions.length || plan.actions.some(action => !allowedActions.has(action.type))) {
    throw new Error('未能完整识别。请改用表单，或只填写明确的更新余额、转入、日记、体重或训练记录。');
  }
  const { results, errors } = executeBatch(plan.actions, message, { local: true, durable: false, source: 'mobile' });
  if (errors.length) throw new Error(errors.join('。'));
  return results.map(result => ({ id: result.record.id, summary: result.summary }));
}

export function commitMobileEntry(input, { openVaultDraft } = {}) {
  if (!input || typeof input.id !== 'string' || !requestIdPattern.test(input.id)) throw new Error('录入编号无效');
  const { kind, date, data } = input;
  if (typeof kind !== 'string') throw new Error('录入类型无效');
  if (!isValidDate(date)) throw new Error('录入日期无效');
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('录入内容格式无效');
  const id = input.id.toLowerCase();
  const fingerprint = createHash('sha256').update(JSON.stringify([kind, date, data])).digest('hex');
  return transact(context => {
    const db = getDb();
    db.mobileRequests ??= {};
    const previous = db.mobileRequests[id];
    if (previous) {
      if (previous.fingerprint !== fingerprint) {
        throw Object.assign(new Error('这个录入编号已用于另一条记录'), { status: 409 });
      }
      return { id, entries: previous.entries };
    }
    let entries;
    const protectedWriter = isMobileHealthKind(kind) ? createMobileHealthEntry
      : isMobileRelationshipKind(kind) ? createMobileRelationshipEntry : null;
    if (vaultKinds.has(kind) || protectedWriter) {
      if (!openVaultDraft) throw Object.assign(new Error('电脑暂时无法接收加密录入。'), { status: 503 });
      const fields = openVaultDraft({ id, kind, date, data });
      entries = [protectedWriter ? protectedWriter(kind, fields) : createVaultEntry(kind, fields, date)];
    } else if (kind === 'trip') {
      entries = [createMobileTrip(data, date, context)];
    } else {
      entries = kind === 'quick' ? createQuickEntries(data, date) : [createManualEntry(kind, data, date)];
    }
    db.mobileRequests[id] = { fingerprint, entries };
    save();
    return { id, entries };
  });
}
