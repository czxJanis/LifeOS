import { getDb, insert, list, remove, todayISO, update } from '../store.js';
import { isValidDate } from '../lib/dates.js';

const round = (n, p = 1) => Math.round(n * 10 ** p) / 10 ** p;

export const METRIC_TYPES = {
  bloodPressure: { label: '血压', unit: 'mmHg', min: 90, max: 120, min2: 60, max2: 80, dual: true },
  heartRate: { label: '心率', unit: 'bpm', min: 60, max: 100 },
  bloodSugar: { label: '血糖', unit: 'mmol/L', min: 3.9, max: 6.1 },
  temperature: { label: '体温', unit: '°C', min: 36, max: 37.3 },
  oxygen: { label: '血氧', unit: '%', min: 95, max: 100 },
  uricAcid: { label: '尿酸', unit: 'μmol/L', min: 0, max: 420 },
  cholesterol: { label: '总胆固醇', unit: 'mmol/L', min: 0, max: 5.2 },
};

export const SEVERITIES = ['轻', '中', '重'];
export const EPISODE_TYPES = ['感冒', '发烧', '肠胃', '头痛', '过敏', '外伤', '其他'];

export const CHECKUP_TYPES = ['体检', '洗牙', '妇科检查', '眼科检查', '口腔检查', '其他'];
export const FLOW_LEVELS = ['少', '中', '多'];
export const PAIN_LEVELS = ['无', '轻', '中', '重'];

function dayDiff(start, end) {
  const s = new Date(`${start}T00:00:00`);
  const e = new Date(`${end}T00:00:00`);
  return Math.round((e.getTime() - s.getTime()) / 86400000);
}

/** 起止日期都算一天；进行中算到今天 */
function spanDays(startDate, endDate) {
  if (!isValidDate(startDate)) return 0;
  const end = isValidDate(endDate) ? endDate : todayISO();
  return Math.max(1, dayDiff(startDate, end) + 1);
}

function yearOverlapDays(startDate, endDate) {
  if (!isValidDate(startDate)) return 0;
  const year = String(new Date().getFullYear());
  const from = startDate > `${year}-01-01` ? startDate : `${year}-01-01`;
  const rawEnd = isValidDate(endDate) ? endDate : todayISO();
  const to = rawEnd < `${year}-12-31` ? rawEnd : `${year}-12-31`;
  if (from > to) return 0;
  return dayDiff(from, to) + 1;
}

function metricStatus(meta, value, value2) {
  if (meta.dual) {
    if (value > meta.max || value2 > meta.max2) return 'high';
    if (value < meta.min || value2 < meta.min2) return 'low';
    return 'normal';
  }
  if (value > meta.max) return 'high';
  if (value < meta.min) return 'low';
  return 'normal';
}

function normalizeEpisode(row) {
  return {
    ...row,
    status: isValidDate(row.endDate) ? 'recovered' : 'active',
    days: spanDays(row.startDate, row.endDate),
  };
}

function normalizeMetric(row) {
  const meta = METRIC_TYPES[row.type] || { label: row.type, unit: '', min: 0, max: Infinity };
  const value = Number(row.value) || 0;
  const value2 = meta.dual ? Number(row.value2) || 0 : 0;
  return {
    ...row,
    value,
    ...(meta.dual ? { value2 } : {}),
    label: meta.label,
    unit: meta.unit,
    status: metricStatus(meta, value, value2),
  };
}

function normalizeCheckup(row) {
  return { ...row, days: spanDays(row.date, row.date) };
}

function normalizePeriod(row) {
  return {
    ...row,
    status: isValidDate(row.endDate) ? 'finished' : 'active',
    days: spanDays(row.startDate, row.endDate),
  };
}

const byDateDesc = (a, b) => String(b.date).localeCompare(String(a.date)) || String(b.createdAt || '').localeCompare(String(a.createdAt || ''));

export function healthSummary() {
  const episodes = list('healthEpisodes')
    .sort((a, b) => String(b.startDate).localeCompare(String(a.startDate)) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
    .map(normalizeEpisode);

  const metrics = list('healthMetrics').map(normalizeMetric).sort(byDateDesc);

  const checkups = list('healthCheckups')
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
    .map(normalizeCheckup);

  // 资料选择男性时不展示经期记录；原始记录仍保留在数据文件中，切回后恢复显示
  const periodsVisible = getDb().profile?.gender !== 'male';
  const periods = periodsVisible
    ? list('healthPeriods')
      .sort((a, b) => String(b.startDate).localeCompare(String(a.startDate)) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
      .map(normalizePeriod)
    : [];

  const latest = {};
  for (const metric of metrics) {
    if (!latest[metric.type]) latest[metric.type] = metric;
  }

  const active = episodes.filter((e) => e.status === 'active');

  const trends = {};
  for (const key of Object.keys(METRIC_TYPES)) trends[key] = [];
  for (const metric of [...metrics].reverse()) {
    if (!trends[metric.type]) continue;
    trends[metric.type].push({
      date: metric.date,
      value: metric.value,
      ...(metric.value2 !== undefined ? { value2: metric.value2 } : {}),
    });
  }
  for (const key of Object.keys(trends)) trends[key] = trends[key].slice(-30);

  const anomalyCount = Object.values(latest).filter((m) => m.status !== 'normal').length;

  // 经期统计：最近一次、平均周期、平均经期天数
  const periodStats = computePeriodStats(periods);
  const latestCheckup = checkups[0] || null;

  return {
    episodes,
    metrics,
    checkups,
    periods,
    latest,
    stats: {
      activeCount: active.length,
      episodeCount: episodes.length,
      sickDaysThisYear: episodes.reduce((acc, e) => acc + yearOverlapDays(e.startDate, e.endDate), 0),
      lastEpisode: episodes[0] ? { name: episodes[0].name, date: episodes[0].startDate } : null,
      anomalyCount,
      checkupCount: checkups.length,
      lastCheckup: latestCheckup ? { type: latestCheckup.type, date: latestCheckup.date } : null,
      nextCheckup: checkups.find((c) => c.nextDate && c.nextDate >= todayISO()) || null,
    },
    trends,
    periodStats,
    periodsVisible,
  };
}

/** 经期统计：最近一次、平均周期（天）、平均经期天数 */
function computePeriodStats(periods) {
  if (!periods.length) {
    return { count: 0, last: null, avgCycle: null, avgDuration: null, active: null };
  }
  const finished = periods.filter((p) => p.status === 'finished');
  const active = periods.find((p) => p.status === 'active') || null;
  const last = periods[0] || null;

  // 周期：相邻两次开始日期间隔
  const cycles = [];
  for (let i = 1; i < periods.length; i++) {
    const diff = dayDiff(periods[i].startDate, periods[i - 1].startDate);
    if (diff > 0 && diff < 90) cycles.push(diff);
  }
  const avgCycle = cycles.length ? round(cycles.reduce((a, b) => a + b, 0) / cycles.length, 1) : null;

  const durations = finished.map((p) => p.days).filter((d) => d > 0 && d < 30);
  const avgDuration = durations.length ? round(durations.reduce((a, b) => a + b, 0) / durations.length, 1) : null;

  return { count: periods.length, last, avgCycle, avgDuration, active };
}

function parseSymptoms(input) {
  const arr = Array.isArray(input) ? input : String(input || '').split(/[,，、;；]/);
  return [...new Set(arr.map((s) => String(s).trim().slice(0, 20)).filter(Boolean))].slice(0, 12);
}

function text(value, max) {
  return String(value ?? '').trim().slice(0, max);
}

function positiveNumber(value, label) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`${label}必须为正数`);
  return n;
}

function costValue(value) {
  if (value === undefined || value === '' || value === null) return 0;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw new Error('花费必须为非负数');
  return round(n, 2);
}

function episodeFields(input) {
  const startDate = isValidDate(input.startDate) ? input.startDate : todayISO();
  let endDate = isValidDate(input.endDate) ? input.endDate : '';
  if (endDate && endDate < startDate) endDate = '';
  return {
    name: text(input.name, 30),
    type: EPISODE_TYPES.includes(input.type) ? input.type : text(input.type, 20) || '其他',
    startDate,
    endDate,
    severity: SEVERITIES.includes(input.severity) ? input.severity : '中',
    symptoms: parseSymptoms(input.symptoms),
    medication: text(input.medication, 60),
    hospital: text(input.hospital, 60),
    cost: costValue(input.cost),
    note: text(input.note, 200),
  };
}

export function addEpisode(input = {}) {
  const fields = episodeFields(input);
  if (!fields.name) throw new Error('请填写病名');
  return insert('healthEpisodes', fields, 'health');
}

export function editEpisode(id, patch = {}) {
  const current = list('healthEpisodes').find((row) => row.id === id);
  if (!current) return null;
  const merged = episodeFields({ ...current, ...patch });
  if (!merged.name) throw new Error('请填写病名');
  return update('healthEpisodes', id, merged);
}

export function deleteEpisode(id) {
  return remove('healthEpisodes', id);
}

export function recoverEpisode(id, endDate = todayISO()) {
  const current = list('healthEpisodes').find((row) => row.id === id);
  if (!current) return null;
  let end = isValidDate(endDate) ? endDate : todayISO();
  if (end < current.startDate) end = todayISO();
  return update('healthEpisodes', id, { endDate: end });
}

function metricFields(input, current = {}) {
  const type = input.type !== undefined ? String(input.type) : current.type;
  const meta = METRIC_TYPES[type];
  if (!meta) throw new Error('未知的指标类型');
  const value = input.value !== undefined ? positiveNumber(input.value, meta.label) : Number(current.value) || 0;
  if (!value) throw new Error(`${meta.label}必须为正数`);
  const value2 = meta.dual
    ? input.value2 !== undefined
      ? positiveNumber(input.value2, `${meta.label}（舒张压）`)
      : Number(current.value2) || 0
    : 0;
  if (meta.dual && !value2) throw new Error('血压需要填写舒张压');
  return {
    type,
    date: isValidDate(input.date) ? input.date : current.date || todayISO(),
    value: round(value, 2),
    ...(meta.dual ? { value2: round(value2, 2) } : {}),
    note: input.note !== undefined ? text(input.note, 120) : text(current.note, 120),
  };
}

export function addHealthMetric(input = {}) {
  return insert('healthMetrics', metricFields(input), 'healthMetric');
}

export function editHealthMetric(id, patch = {}) {
  const current = list('healthMetrics').find((row) => row.id === id);
  if (!current) return null;
  return update('healthMetrics', id, metricFields({ ...current, ...patch }, current));
}

export function deleteHealthMetric(id) {
  return remove('healthMetrics', id);
}

/* ---------------- 检查记录（体检 / 洗牙 等） ---------------- */

function parseList(input, max = 30, limit = 20) {
  const arr = Array.isArray(input) ? input : String(input || '').split(/[,，、;；]/);
  return [...new Set(arr.map((s) => String(s).trim().slice(0, max)).filter(Boolean))].slice(0, limit);
}

function checkupFields(input) {
  const type = CHECKUP_TYPES.includes(input.type) ? input.type : text(input.type, 20) || '体检';
  return {
    type,
    date: isValidDate(input.date) ? input.date : todayISO(),
    hospital: text(input.hospital, 60),
    items: parseList(input.items),
    abnormal: text(input.abnormal, 200),
    cost: costValue(input.cost),
    note: text(input.note, 200),
    nextDate: isValidDate(input.nextDate) ? input.nextDate : '',
  };
}

export function addCheckup(input = {}) {
  return insert('healthCheckups', checkupFields(input), 'checkup');
}

export function editCheckup(id, patch = {}) {
  const current = list('healthCheckups').find((row) => row.id === id);
  if (!current) return null;
  return update('healthCheckups', id, checkupFields({ ...current, ...patch }));
}

export function deleteCheckup(id) {
  return remove('healthCheckups', id);
}

/* ---------------- 经期记录 ---------------- */

function periodFields(input) {
  const startDate = isValidDate(input.startDate) ? input.startDate : todayISO();
  let endDate = isValidDate(input.endDate) ? input.endDate : '';
  if (endDate && endDate < startDate) endDate = '';
  return {
    startDate,
    endDate,
    flow: FLOW_LEVELS.includes(input.flow) ? input.flow : '中',
    pain: PAIN_LEVELS.includes(input.pain) ? input.pain : '无',
    symptoms: parseList(input.symptoms, 16, 12),
    note: text(input.note, 200),
  };
}

export function addPeriod(input = {}) {
  return insert('healthPeriods', periodFields(input), 'period');
}

export function editPeriod(id, patch = {}) {
  const current = list('healthPeriods').find((row) => row.id === id);
  if (!current) return null;
  return update('healthPeriods', id, periodFields({ ...current, ...patch }));
}

export function deletePeriod(id) {
  return remove('healthPeriods', id);
}

/** 标记经期结束 */
export function finishPeriod(id, endDate = todayISO()) {
  const current = list('healthPeriods').find((row) => row.id === id);
  if (!current) return null;
  let end = isValidDate(endDate) ? endDate : todayISO();
  if (end < current.startDate) end = todayISO();
  return update('healthPeriods', id, { endDate: end });
}
