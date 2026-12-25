import { getDb, insert, list, monthsBetween, remove, save, todayISO, update } from '../store.js';

/** 五险一金 · 默认比例仅作填写参考，实际以当地政策为准 */
export const INSURANCE_KINDS = [
  { key: 'pension', label: '养老保险', short: '养老', personalRatio: 8, companyRatio: 16 },
  { key: 'medical', label: '医疗保险', short: '医疗', personalRatio: 2, companyRatio: 9.5 },
  { key: 'unemployment', label: '失业保险', short: '失业', personalRatio: 0.5, companyRatio: 0.5 },
  { key: 'injury', label: '工伤保险', short: '工伤', personalRatio: 0, companyRatio: 0.4 },
  { key: 'maternity', label: '生育保险', short: '生育', personalRatio: 0, companyRatio: 0.8 },
  { key: 'housing', label: '住房公积金', short: '公积金', personalRatio: 7, companyRatio: 7, regionAware: true },
];

const ORDER = INSURANCE_KINDS.map((k) => k.key);

/** 缴纳状态；只有“正常缴纳”进入图表与月度累计 */
export const INSURANCE_STATUSES = [
  { key: 'normal', label: '正常缴纳' },
  { key: 'pending', label: '待定' },
  { key: 'transferable', label: '可转' },
  { key: 'surplus', label: '结余' },
  { key: 'frozen', label: '冻结' },
  { key: 'other', label: '其他' },
];

const STATUS_KEYS = INSURANCE_STATUSES.map((s) => s.key);
const statusOf = (row) => (STATUS_KEYS.includes(row.status) ? row.status : 'normal');
const normalizeStatus = (input) => (STATUS_KEYS.includes(input) ? input : 'normal');
const kindOrder = (row) => {
  const idx = ORDER.indexOf(row.kind);
  return idx < 0 ? ORDER.length : idx;
};
const kindOf = (key) => INSURANCE_KINDS.find((k) => k.key === key) || INSURANCE_KINDS[0];
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const round = (v) => Math.round(v * 100) / 100;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const currentMonth = () => todayISO().slice(0, 7);

function normalizeRecord(input) {
  const kind = kindOf(input.kind);
  const month = /^\d{4}-\d{2}$/.test(input.month || '') ? input.month : currentMonth();
  const base = Math.max(0, num(input.base));
  const personalRatio = clamp(num(input.personalRatio) || kind.personalRatio, 0, 100);
  const companyRatio = clamp(num(input.companyRatio) || kind.companyRatio, 0, 100);
  const personal = input.personal !== undefined && input.personal !== '' ? num(input.personal) : (base * personalRatio) / 100;
  const company = input.company !== undefined && input.company !== '' ? num(input.company) : (base * companyRatio) / 100;
  if (personal < 0 || company < 0) throw new Error('缴纳金额不能为负数');
  const startDate = /^\d{4}-\d{2}-\d{2}$/.test(input.startDate || '') ? input.startDate : '';
  return {
    kind: kind.key,
    month,
    status: normalizeStatus(input.status),
    region: (input.region || '').toString().trim().slice(0, 20),
    base: round(base),
    personalRatio,
    companyRatio,
    personal: round(personal),
    company: round(company),
    note: (input.note || '').toString().slice(0, 120),
    startDate,
    autoBilling: !!input.autoBilling && !!startDate,
    ...(input.generatedFrom ? { generatedFrom: input.generatedFrom } : {}),
  };
}

function assertUnique(month, kind, excludeId) {
  const clash = getDb().insuranceRecords.find(
    (r) => r.month === month && r.kind === kind && r.id !== excludeId,
  );
  if (clash) throw new Error(`${month} 的${kindOf(kind).label}已登记，请直接编辑那条记录`);
}

/** 逐月自动计费：从 startDate 所在月到当前月，为缺失的月份生成缴纳记录 */
function fillAutoMonths(master) {
  if (!master.autoBilling || !master.startDate) return;
  const startMonth = master.startDate.slice(0, 7);
  const endMonth = currentMonth();
  const months = monthsBetween(startMonth, endMonth);
  const db = getDb();
  for (const month of months) {
    if (month === master.month) continue;
    const exists = db.insuranceRecords.some((r) => r.month === month && r.kind === master.kind);
    if (exists) continue;
    insert('insuranceRecords', {
      kind: master.kind,
      month,
      status: master.status,
      region: master.region,
      base: master.base,
      personalRatio: master.personalRatio,
      companyRatio: master.companyRatio,
      personal: master.personal,
      company: master.company,
      note: master.note,
      startDate: master.startDate,
      autoBilling: false,
      generatedFrom: master.id,
    }, 'ins');
  }
}

export function createInsurance(input) {
  const row = normalizeRecord(input);
  assertUnique(row.month, row.kind);
  const created = insert('insuranceRecords', row, 'ins');
  fillAutoMonths(created);
  return created;
}

export function editInsurance(id, input) {
  const current = getDb().insuranceRecords.find((r) => r.id === id);
  if (!current) throw new Error('记录不存在');
  const merged = normalizeRecord({ ...current, ...input });
  assertUnique(merged.month, merged.kind, id);
  const updated = update('insuranceRecords', id, merged);
  // 若开启自动计费，补齐缺失月份并同步已有衍生记录的金额
  if (updated.autoBilling && updated.startDate) {
    const startMonth = updated.startDate.slice(0, 7);
    const endMonth = currentMonth();
    const months = monthsBetween(startMonth, endMonth);
    const db = getDb();
    for (const month of months) {
      if (month === updated.month) continue;
      const existing = db.insuranceRecords.find((r) => r.month === month && r.kind === updated.kind && r.generatedFrom === id);
      if (existing) {
        update('insuranceRecords', existing.id, {
          base: updated.base,
          personalRatio: updated.personalRatio,
          companyRatio: updated.companyRatio,
          personal: updated.personal,
          company: updated.company,
          region: updated.region,
          status: updated.status,
        });
      } else if (!db.insuranceRecords.some((r) => r.month === month && r.kind === updated.kind)) {
        insert('insuranceRecords', {
          kind: updated.kind,
          month,
          status: updated.status,
          region: updated.region,
          base: updated.base,
          personalRatio: updated.personalRatio,
          companyRatio: updated.companyRatio,
          personal: updated.personal,
          company: updated.company,
          note: updated.note,
          startDate: updated.startDate,
          autoBilling: false,
          generatedFrom: id,
        }, 'ins');
      }
    }
  }
  return updated;
}

export function deleteInsurance(id) {
  const db = getDb();
  // 同时删除由该记录衍生出的自动计费记录
  db.insuranceRecords = db.insuranceRecords.filter((r) => r.id !== id && r.generatedFrom !== id);
  save();
  return true;
}

/** 社保公积金支出：独立记录，只在本模块统计，不写入日常账目 */
const expenseLabel = (kind) => (kind === 'other' ? '其他' : kindOf(kind).label);

function normalizeExpense(input) {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(input.date || '') ? input.date : todayISO();
  const kind = input.kind === 'other' ? 'other' : kindOf(input.kind).key;
  const amount = round(Math.max(0, num(input.amount)));
  if (!amount) throw new Error('支出金额需要大于 0');
  return { date, kind, amount, note: (input.note || '').toString().slice(0, 120) };
}

export function createInsuranceExpense(input) {
  return insert('insuranceExpenses', normalizeExpense(input), 'insx');
}

export function editInsuranceExpense(id, input) {
  const current = getDb().insuranceExpenses.find((r) => r.id === id);
  if (!current) throw new Error('支出记录不存在');
  return update('insuranceExpenses', id, normalizeExpense({ ...current, ...input }));
}

export function deleteInsuranceExpense(id) {
  if (!remove('insuranceExpenses', id)) throw new Error('支出记录不存在');
  return true;
}

export function insuranceOverview() {
  const all = list('insuranceRecords').sort((a, b) => {
    if (a.month !== b.month) return a.month > b.month ? -1 : 1;
    return kindOrder(a) - kindOrder(b);
  });
  const records = all.map((r) => ({ ...r, status: statusOf(r), total: round(r.personal + r.company) }));

  // 图表与累计只统计“正常缴纳”
  const normal = records.filter((r) => r.status === 'normal');
  const untrackedCount = records.length - normal.length;

  const monthMap = new Map();
  for (const row of normal) {
    const bucket = monthMap.get(row.month) || {
      month: row.month,
      label: `${Number(row.month.slice(5, 7))}月`,
      personal: 0,
      company: 0,
      total: 0,
      count: 0,
    };
    bucket.personal += row.personal;
    bucket.company += row.company;
    bucket.total += row.personal + row.company;
    bucket.count += 1;
    monthMap.set(row.month, bucket);
  }
  const months = [...monthMap.values()].sort((a, b) => (a.month < b.month ? 1 : -1));

  const byKind = INSURANCE_KINDS.map((kind) => {
    const rows = normal.filter((r) => r.kind === kind.key);
    const personal = rows.reduce((acc, r) => acc + r.personal, 0);
    const company = rows.reduce((acc, r) => acc + r.company, 0);
    return {
      key: kind.key,
      label: kind.label,
      short: kind.short,
      personal,
      company,
      total: personal + company,
      months: rows.length,
    };
  });

  const personalTotal = normal.reduce((acc, r) => acc + r.personal, 0);
  const companyTotal = normal.reduce((acc, r) => acc + r.company, 0);
  const housingRows = normal.filter((r) => r.kind === 'housing');
  const latestHousing = housingRows[0] || records.find((r) => r.kind === 'housing') || null;
  const expenses = list('insuranceExpenses')
    .sort((a, b) => (a.date === b.date ? String(b.createdAt || '').localeCompare(String(a.createdAt || '')) : a.date < b.date ? 1 : -1))
    .map((r) => ({ ...r, label: expenseLabel(r.kind) }));
  const expenseTotal = expenses.reduce((acc, r) => acc + r.amount, 0);

  return {
    records,
    expenses,
    kinds: INSURANCE_KINDS,
    statuses: INSURANCE_STATUSES,
    months,
    byKind,
    stats: {
      recordCount: records.length,
      normalCount: normal.length,
      untrackedCount,
      monthCount: months.length,
      personalTotal: round(personalTotal),
      companyTotal: round(companyTotal),
      total: round(personalTotal + companyTotal),
      avgMonthlyTotal: months.length ? round((personalTotal + companyTotal) / months.length) : 0,
      housingTotal: round(housingRows.reduce((acc, r) => acc + r.personal + r.company, 0)),
      housingRegions: [...new Set(housingRows.map((r) => r.region).filter(Boolean))],
      expenseCount: expenses.length,
      expenseTotal: round(expenseTotal),
      latestMonth: months[0]?.month || '',
      latest: months[0] ? { month: months[0].month, personal: months[0].personal, company: months[0].company, total: months[0].total } : null,
      latestHousing,
    },
  };
}
