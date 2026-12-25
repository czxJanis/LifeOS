import { isValidDate } from '../lib/dates.js';
import {
  addCheckup, addEpisode, addHealthMetric, addPeriod,
  CHECKUP_TYPES, EPISODE_TYPES, FLOW_LEVELS, METRIC_TYPES, PAIN_LEVELS, SEVERITIES,
} from './health.js';

function optionalDate(value, label, earliest) {
  if (value === undefined || value === '') return '';
  if (!isValidDate(value)) throw new Error(`${label}无效`);
  if (earliest && value < earliest) throw new Error(`${label}不能早于开始日期`);
  return value;
}

const createHealthRecord = {
  'health-episode': (data, date) => addEpisode({
    ...data, startDate: date, endDate: optionalDate(data.endDate, '结束日期', date),
  }),
  'health-checkup': (data, date) => addCheckup({
    ...data, date, nextDate: optionalDate(data.nextDate, '复查日期'),
  }),
  'health-metric': (data, date) => {
    if (typeof data.type !== 'string' || !Object.hasOwn(METRIC_TYPES, data.type)) throw new Error('请选择指标类型');
    return addHealthMetric({ ...data, date });
  },
  'health-period': (data, date) => addPeriod({
    ...data, startDate: date, endDate: optionalDate(data.endDate, '结束日期', date),
  }),
};

export const isMobileHealthKind = kind => Object.hasOwn(createHealthRecord, kind);

export function createMobileHealthEntry(kind, { recordDate, ...fields }) {
  if (!isValidDate(recordDate)) throw new Error('健康记录日期无效');
  const record = createHealthRecord[kind](fields, recordDate);
  return { id: record.id, summary: '健康记录已保存' };
}

export function mobileHealthOptions() {
  return {
    metrics: Object.entries(METRIC_TYPES).map(([key, { label, unit, dual }]) => ({ key, label, unit, dual: Boolean(dual) })),
    episodeTypes: EPISODE_TYPES, severities: SEVERITIES, checkupTypes: CHECKUP_TYPES,
    flows: FLOW_LEVELS, painLevels: PAIN_LEVELS,
  };
}
