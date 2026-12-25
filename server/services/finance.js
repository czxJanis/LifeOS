import { isValidDate } from '../lib/dates.js';
import { getDb, insert, list, monthsBetween, remove, save, todayISO, transact, update, updateSettings } from '../store.js';

export const CATEGORIES = ['餐饮', '交通', '购物', '娱乐', '生活', '住房', '健康', '学习', '数码', '爱好', '其他'];
export const ACCOUNT_BUCKETS = ['savings', 'daily'];
export const DEFAULT_BUDGETS = { daily: 0, rent: 0 };

const pad = (n) => String(n).padStart(2, '0');
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const monthOf = (date) => (date || todayISO()).slice(0, 7);
const monthLabel = (month) => `${Number(month.slice(5, 7))}月`;

function recentMonths(count = 6) {
  const now = new Date();
  const out = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    out.push(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`);
  }
  return out;
}

function monthEnd(month) {
  const [year, index] = month.split('-').map(Number);
  return `${month}-${pad(new Date(year, index, 0).getDate())}`;
}

function sortedSnapshots(db, accountId) {
  return (db.balanceSnapshots || [])
    .filter((row) => row.accountId === accountId && isValidDate(row.date) && Number.isFinite(Number(row.balance)))
    .map((row) => ({ ...row, balance: round2(row.balance) }))
    .sort((a, b) => (a.date === b.date
      ? String(a.createdAt || '').localeCompare(String(b.createdAt || ''))
      : a.date.localeCompare(b.date)));
}

function snapshotAtOrBefore(rows, date) {
  let hit = null;
  for (const row of rows) {
    if (row.date <= date) hit = row;
    else break;
  }
  return hit;
}

export function accountBalances() {
  const db = getDb();
  const map = new Map();
  const today = todayISO();
  for (const account of db.accounts || []) {
    if (!ACCOUNT_BUCKETS.includes(account.bucket)) continue;
    const latest = snapshotAtOrBefore(sortedSnapshots(db, account.id), today);
    map.set(account.id, latest ? latest.balance : Number(account.openingBalance) || 0);
  }
  return map;
}

function budgetsOf(db) {
  const raw = db.settings?.budgets || {};
  const daily = Number(raw.daily);
  const rent = Number(raw.rent);
  return {
    daily: Number.isFinite(daily) && daily >= 0 ? round2(daily) : DEFAULT_BUDGETS.daily,
    rent: Number.isFinite(rent) && rent >= 0 ? round2(rent) : DEFAULT_BUDGETS.rent,
  };
}

function monthLedger(month, dailyAccountId, rows, transfers, today, currentMonth) {
  const start = `${month}-01`;
  const end = monthEnd(month);
  const cutoff = month === currentMonth ? today : end;

  let baseline = snapshotAtOrBefore(rows, start);
  let baselineEstimated = !baseline || baseline.date !== start;
  if (!baseline) {
    baseline = rows.find((row) => row.date >= start && row.date <= cutoff) || null;
    if (baseline) baselineEstimated = true;
  }

  let latest = snapshotAtOrBefore(rows, cutoff);
  let latestEstimated = month === currentMonth
    ? !latest || latest.date < start
    : !latest || latest.date !== cutoff;
  if (!latest) {
    latest = rows.find((row) => row.date >= start) || null;
    latestEstimated = Boolean(latest);
  }

  const monthTransfers = transfers.filter((row) => isValidDate(row.date) && row.date >= start && row.date <= cutoff);
  const transferTotal = round2(monthTransfers.reduce((sum, row) => sum + (Number(row.amount) || 0), 0));
  const hasData = Boolean(baseline && latest);
  const rawSpent = hasData ? round2(baseline.balance + transferTotal - latest.balance) : null;
  const spent = rawSpent === null ? null : round2(Math.max(0, rawSpent));

  return {
    month,
    label: monthLabel(month),
    accountId: dailyAccountId || '',
    transfers: transferTotal,
    transferCount: monthTransfers.length,
    spent,
    rawSpent,
    hasData,
    estimated: hasData ? baselineEstimated || latestEstimated : false,
    baselineDate: baseline?.date || '',
    baselineBalance: baseline ? baseline.balance : null,
    baselineEstimated: Boolean(baseline) && baselineEstimated,
    endDate: latest?.date || '',
    endBalance: latest ? latest.balance : null,
    endEstimated: Boolean(latest) && latestEstimated,
  };
}

export function financeOverview() {
  const db = getDb();
  const today = todayISO();
  const currentMonth = monthOf(today);
  const snapshotRows = new Map();
  const accounts = (db.accounts || [])
    .filter((account) => ACCOUNT_BUCKETS.includes(account.bucket))
    .map((account) => {
      const rows = sortedSnapshots(db, account.id);
      snapshotRows.set(account.id, rows);
      const latest = snapshotAtOrBefore(rows, today);
      const balance = latest ? latest.balance : Number(account.openingBalance) || 0;
      return {
        ...account,
        balance: round2(balance),
        latestDate: latest?.date || '',
        hasSnapshot: Boolean(latest),
        progress: account.target ? Math.min(1.5, Math.max(0, balance / account.target)) : 0,
      };
    });

  const dailyAccount = accounts.find((account) => account.bucket === 'daily') || accounts[0] || null;
  const savingsAccounts = accounts.filter((account) => account.bucket === 'savings');
  const dailyRows = dailyAccount ? snapshotRows.get(dailyAccount.id) || [] : [];

  const allTransfers = (db.transfers || [])
    .filter((row) => isValidDate(row.date) && Number.isFinite(Number(row.amount)))
    .map((row) => ({ ...row, amount: round2(row.amount) }))
    .sort((a, b) => (a.date === b.date
      ? String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
      : b.date.localeCompare(a.date)));

  const series = recentMonths(6).map((month) =>
    monthLedger(month, dailyAccount?.id || '', dailyRows, allTransfers, today, currentMonth));
  const current = series[series.length - 1];

  const budgetSetting = budgetsOf(db);
  const dailySpent = current.spent;
  const dailyPct = dailySpent !== null && budgetSetting.daily ? dailySpent / budgetSetting.daily : null;
  const dailyBalance = dailyAccount ? dailyAccount.balance : 0;
  const dailyBalanceDate = dailyAccount?.latestDate || '';

  const balanceSeries = accounts.map((account) => ({
    accountId: account.id,
    name: account.name,
    bucket: account.bucket,
    points: (snapshotRows.get(account.id) || [])
      .filter((row) => row.date <= today)
      .map((row) => ({ date: row.date, balance: row.balance, note: row.note || '' })),
  }));

  const assets = round2(accounts.reduce((sum, account) => sum + account.balance, 0));
  const longTerm = round2(savingsAccounts.reduce((sum, account) => sum + account.balance, 0));

  return {
    accounts,
    totals: {
      assets,
      longTerm,
      dailyBalance,
      dailySpent,
      dailySpentEstimated: current.estimated,
      transfersThisMonth: current.transfers,
    },
    month: currentMonth,
    current,
    series,
    balanceSeries,
    transfers: allTransfers,
    budget: {
      daily: budgetSetting.daily,
      dailySpent,
      dailyPct,
      dailyRemaining: dailySpent === null || budgetSetting.daily <= 0 ? null : round2(budgetSetting.daily - dailySpent),
      dailyBalance,
      dailyBalanceDate,
      hasDailyBalance: Boolean(dailyBalanceDate),
      baselineDate: current.baselineDate,
      endDate: current.endDate,
      estimated: current.estimated,
      hasDailyData: current.hasData,
      rent: budgetSetting.rent,
    },
    rules: db.settings?.moneyRules || '',
    principles: db.settings?.moneyPrinciples || '',
  };
}

/** 单独读取某个月的日常消费台账，供历史查询与手机/离线回复使用。 */
export function financeMonth(month) {
  if (!/^\d{4}-\d{2}$/.test(String(month || '')) || !isValidDate(`${month}-01`)) return null;
  const db = getDb();
  const today = todayISO();
  const daily = (db.accounts || []).find((account) => ACCOUNT_BUCKETS.includes(account.bucket) && account.bucket === 'daily');
  const rows = daily ? sortedSnapshots(db, daily.id) : [];
  const transfers = (db.transfers || [])
    .filter((row) => isValidDate(row.date) && Number.isFinite(Number(row.amount)))
    .map((row) => ({ ...row, amount: round2(row.amount) }));
  return monthLedger(month, daily?.id || '', rows, transfers, today, monthOf(today));
}

/* ---------------- 余额快照 ---------------- */

function validBucketAccount(accountId) {
  const account = (getDb().accounts || []).find((row) => row.id === accountId);
  if (!account || !ACCOUNT_BUCKETS.includes(account.bucket)) throw new Error('资金账户不存在');
  return account;
}

function normalizeSnapshot(input) {
  const account = validBucketAccount(input.accountId);
  const date = isValidDate(input.date) ? input.date : todayISO();
  const balance = Number(input.balance);
  if (!Number.isFinite(balance) || balance < 0) throw new Error('余额需要为非负数');
  return {
    accountId: account.id,
    date,
    balance: round2(balance),
    note: (input.note || '').toString().slice(0, 120),
  };
}

export function listSnapshots({ accountId } = {}) {
  return list('balanceSnapshots')
    .filter((row) => !accountId || row.accountId === accountId)
    .filter((row) => isValidDate(row.date))
    .sort((a, b) => (a.date === b.date
      ? String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
      : b.date.localeCompare(a.date)));
}

/** 更新余额：同一账户同一天再次录入时覆盖当天的快照。 */
export function createSnapshot(input) {
  const row = normalizeSnapshot(input);
  const source = input.source === 'ai' || input.source === 'mobile' || input.source === 'seed' ? input.source : 'manual';
  const db = getDb();
  const existing = (db.balanceSnapshots || []).find((item) => item.accountId === row.accountId && item.date === row.date);
  if (existing) {
    return update('balanceSnapshots', existing.id, { ...row, source });
  }
  return insert('balanceSnapshots', { ...row, source }, 'bal');
}

export function editSnapshot(id, input) {
  const current = (getDb().balanceSnapshots || []).find((row) => row.id === id);
  if (!current) throw new Error('余额记录不存在');
  const merged = normalizeSnapshot({ ...current, ...input });
  const clash = (getDb().balanceSnapshots || []).find((row) =>
    row.id !== id && row.accountId === merged.accountId && row.date === merged.date);
  if (clash) throw new Error('该账户当天已有余额记录，请直接编辑那条记录');
  return update('balanceSnapshots', id, merged);
}

export function deleteSnapshot(id) {
  if (!(getDb().balanceSnapshots || []).some((row) => row.id === id)) throw new Error('余额记录不存在');
  return remove('balanceSnapshots', id);
}

/* ---------------- 储蓄转入日常 ---------------- */

function normalizeTransfer(input) {
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('转入金额需要为正数');
  return {
    date: isValidDate(input.date) ? input.date : todayISO(),
    amount: round2(amount),
    note: (input.note || '').toString().slice(0, 120),
  };
}

export function listTransfers({ month } = {}) {
  return list('transfers')
    .filter((row) => !month || monthOf(row.date) === month)
    .sort((a, b) => (a.date === b.date
      ? String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
      : b.date.localeCompare(a.date)));
}

export function createTransfer(input) {
  const row = normalizeTransfer(input);
  const source = input.source === 'ai' || input.source === 'mobile' || input.source === 'seed' ? input.source : 'manual';
  return insert('transfers', { ...row, source }, 'trf');
}

export function editTransfer(id, input) {
  const current = (getDb().transfers || []).find((row) => row.id === id);
  if (!current) throw new Error('转入记录不存在');
  return update('transfers', id, normalizeTransfer({ ...current, ...input }));
}

export function deleteTransfer(id) {
  if (!(getDb().transfers || []).some((row) => row.id === id)) throw new Error('转入记录不存在');
  return remove('transfers', id);
}

/* ---------------- 预算设置 ---------------- */

export function updateBudgets(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('预算设置格式无效');
  const current = budgetsOf(getDb());
  const next = { ...current };
  for (const key of ['daily', 'rent']) {
    if (input[key] === undefined) continue;
    const value = Number(input[key]);
    if (!Number.isFinite(value) || value < 0) throw new Error(`${key === 'daily' ? '日常消费预算' : '房租'}需要为非负数`);
    next[key] = round2(value);
  }
  updateSettings({ budgets: next });
  return next;
}

/* ---------------- 旧流水接口（保留给兼容接口与爱好联动） ---------------- */

function normalizeTxn(input) {
  const type = ['income', 'expense', 'transfer'].includes(input.type) ? input.type : 'expense';
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('金额需要为正数');
  const date = isValidDate(input.date) ? input.date : todayISO();
  const accounts = getDb().accounts.filter((account) => ACCOUNT_BUCKETS.includes(account.bucket));
  const accountId = input.accountId || accounts.find(a => a.bucket === 'daily')?.id;
  if (!accountId) throw new Error('缺少账户');
  if (!accounts.some(account => account.id === accountId)) throw new Error('资金账户不存在');
  const occurrenceDate = isValidDate(input.occurrenceDate) ? input.occurrenceDate : '';
  const row = {
    type,
    amount: Math.round(amount * 100) / 100,
    date,
    category: input.category || (type === 'income' ? '工资' : '其他'),
    accountId,
    note: (input.note || '').toString().slice(0, 120),
    source: input.source || 'manual',
    advance: type === 'expense' ? !!input.advance : false,
    occurrenceDate,
    autoBilling: !!input.autoBilling && !!occurrenceDate,
  };
  if (type === 'transfer') {
    if (!input.targetAccountId) throw new Error('转账需要目标账户');
    if (!accounts.some(account => account.id === input.targetAccountId)) throw new Error('目标账户不存在');
    if (accountId === input.targetAccountId) throw new Error('转出与转入账户必须不同');
    row.targetAccountId = input.targetAccountId;
  }
  if (input.hobbyId) row.hobbyId = input.hobbyId;
  if (input.generatedFrom) row.generatedFrom = input.generatedFrom;
  return row;
}

function previousBillingDate(master, children) {
  if (isValidDate(master.autoBillingThrough)) return master.autoBillingThrough;
  const legacy = (master.updatedAt || master.createdAt || '').slice(0, 10);
  const lastGenerated = children.reduce((last, row) => row.date > last ? row.date : last, '');
  const legacyThrough = isValidDate(legacy) ? monthEnd(monthOf(legacy)) : '';
  return lastGenerated > legacyThrough ? lastGenerated : legacyThrough;
}

function billingFields(master) {
  return {
    type: master.type,
    amount: master.amount,
    category: master.category,
    accountId: master.accountId,
    note: master.note,
    advance: master.advance || false,
    occurrenceDate: master.occurrenceDate,
    ...(master.targetAccountId ? { targetAccountId: master.targetAccountId } : {}),
  };
}

function fillBilling(master, asOf, editing = false) {
  if (!master.autoBilling || !isValidDate(master.occurrenceDate) || master.generatedFrom) return 0;
  const { transactions } = getDb();
  const children = transactions.filter(row => row.generatedFrom === master.id);
  const byMonth = new Map(children.map(row => [monthOf(row.date), row]));
  const through = editing && !isValidDate(master.autoBillingThrough) ? '' : previousBillingDate(master, children);
  const startMonth = monthOf(master.occurrenceDate);
  const start = !editing && through && monthOf(through) > startMonth ? monthOf(through) : startMonth;
  const day = Number(master.occurrenceDate.slice(8));
  let posted = 0;
  let nextThrough = through;

  for (const month of monthsBetween(start, monthOf(asOf))) {
    const date = month + '-' + pad(Math.min(day, Number(monthEnd(month).slice(-2))));
    const existing = byMonth.get(month);
    if (existing) {
      if (editing) update('transactions', existing.id, { ...billingFields(master), ...(master.type !== 'transfer' && existing.targetAccountId ? { targetAccountId: null } : {}) });
    } else if (date <= asOf && month !== monthOf(master.date) && date > through) {
      insert('transactions', { ...billingFields(master), date, source: 'auto', autoBilling: false, generatedFrom: master.id }, 'txn');
      posted++;
    }
    if (date <= asOf && date > nextThrough) nextThrough = date;
  }
  if (editing && asOf > nextThrough) nextThrough = asOf;
  if (nextThrough && (posted || editing)) {
    const original = transactions.find(row => row.id === master.id);
    original.autoBillingThrough = nextThrough;
    save();
  }
  return posted;
}

export function syncRecurringTransactions(asOf = todayISO()) {
  if (!isValidDate(asOf)) throw new Error('自动续费日期无效');
  const db = getDb();
  const masters = db.transactions.filter(row => row.autoBilling && !row.generatedFrom);
  if (!masters.length) return 0;
  const accounts = new Set(db.accounts.filter(account => ACCOUNT_BUCKETS.includes(account.bucket)).map(account => account.id));
  return transact(() => {
    let posted = 0;
    for (const master of masters) {
      if (!accounts.has(master.accountId) || (master.type === 'transfer' && (!accounts.has(master.targetAccountId) || master.accountId === master.targetAccountId))) continue;
      posted += fillBilling(master, asOf);
    }
    return posted;
  });
}

export function createTransaction(input) {
  const row = normalizeTxn(input);
  const created = insert('transactions', row, 'txn');
  if (created.autoBilling) fillBilling(created, todayISO(), true);
  return created;
}

export function editTransaction(id, input) {
  const current = getDb().transactions.find((t) => t.id === id);
  if (!current) throw new Error('记录不存在');
  const merged = normalizeTxn({ ...current, ...input });
  const updated = update('transactions', id, merged.type !== 'transfer' && current.targetAccountId ? { ...merged, targetAccountId: null } : merged);
  if (updated.autoBilling) fillBilling(updated, todayISO(), true);
  return updated;
}

export function deleteTransaction(id) {
  const db = getDb();
  db.transactions = db.transactions.filter((t) => t.id !== id && t.generatedFrom !== id);
  save();
  return true;
}

function effectiveAdvance(row, currentMonth) {
  return row.advance && row.type === 'expense' && monthOf(row.date) < currentMonth
    ? { ...row, advance: false }
    : row;
}

export function listTransactions({ month, type, category } = {}) {
  const currentMonth = todayISO().slice(0, 7);
  return list('transactions')
    .map(row => effectiveAdvance(row, currentMonth))
    .filter((t) => (month ? monthOf(t.date) === month : true))
    .filter((t) => (type ? t.type === type : true))
    .filter((t) => (category ? t.category === category : true))
    .sort((a, b) => (b.date > a.date ? 1 : b.date < a.date ? -1 : (b.createdAt || '').localeCompare(a.createdAt || '')));
}

/* ---------------- 账户 ---------------- */

export function createAccount(input) {
  const name = (input.name || '').trim();
  if (!name) throw new Error('账户名不能为空');
  const bucket = ACCOUNT_BUCKETS.includes(input.bucket) ? input.bucket : 'savings';
  const openingBalance = Number(input.openingBalance) || 0;
  const account = insert(
    'accounts',
    {
      name,
      bucket,
      openingBalance,
      target: Number(input.target) || 0,
      note: (input.note || '').slice(0, 120),
    },
    'acc',
  );
  const date = isValidDate(input.date) ? input.date : todayISO();
  insert('balanceSnapshots', {
    accountId: account.id,
    date,
    balance: round2(Math.max(0, openingBalance)),
    note: '开户余额',
    source: 'manual',
  }, 'bal');
  return account;
}

export function editAccount(id, patch) {
  if (patch.bucket !== undefined && !ACCOUNT_BUCKETS.includes(patch.bucket)) throw new Error('账户类别无效');
  return update('accounts', id, {
    ...(patch.name !== undefined ? { name: patch.name } : {}),
    ...(patch.bucket !== undefined ? { bucket: patch.bucket } : {}),
    ...(patch.openingBalance !== undefined ? { openingBalance: Number(patch.openingBalance) || 0 } : {}),
    ...(patch.target !== undefined ? { target: Number(patch.target) || 0 } : {}),
    ...(patch.note !== undefined ? { note: patch.note } : {}),
  });
}

export function deleteAccount(id) {
  const db = getDb();
  if ((db.transactions || []).some((t) => t.accountId === id || (t.type === 'transfer' && t.targetAccountId === id))) {
    throw new Error('该账户已有旧流水，无法删除');
  }
  db.balanceSnapshots = (db.balanceSnapshots || []).filter((row) => row.accountId !== id);
  const removed = remove('accounts', id);
  save();
  return removed;
}

export function monthKeyOf(date) {
  return monthOf(date);
}
