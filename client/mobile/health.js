import { updateSelect } from './options.js';

const select = { options: [['', '请先同步']], required: true };
const number = { type: 'number', min: '.01', step: '.01', inputMode: 'decimal', required: true };
const cost = { type: 'number', min: '0', step: '.01', inputMode: 'decimal' };
const note = { multiline: true, maxLength: 200 };
const symptoms = { multiline: true, maxLength: 300, placeholder: '多个症状用逗号分隔' };
const date = { type: 'date' };

export const healthForms = {
  'health-episode': {
    label: '生病记录',
    dateLabel: '开始日期',
    fields: [
      ['name', '病名或不适名称', { maxLength: 30, required: true }],
      ['type', '类型', select],
      ['severity', '严重程度', select],
      ['endDate', '结束日期（选填）', date],
      ['symptoms', '症状', symptoms],
      ['medication', '用药记录', { maxLength: 60 }],
      ['hospital', '就诊机构', { maxLength: 60 }],
      ['cost', '花费（元）', cost],
      ['note', '备注', note],
    ],
  },
  'health-metric': {
    label: '健康指标',
    dateLabel: '测量日期',
    fields: [
      ['type', '指标类型', select],
      ['value', '测量值', number],
      ['value2', '舒张压', number],
      ['note', '备注', { maxLength: 120 }],
    ],
  },
  'health-checkup': {
    label: '体检与检查',
    dateLabel: '检查日期',
    fields: [
      ['type', '检查类型', select],
      ['hospital', '检查机构', { maxLength: 60 }],
      ['items', '检查项目', { multiline: true, maxLength: 650, placeholder: '多个项目用逗号分隔' }],
      ['abnormal', '异常或检查结果', note],
      ['nextDate', '下次复查日期', date],
      ['cost', '花费（元）', cost],
      ['note', '备注', note],
    ],
  },
  'health-period': {
    label: '经期记录',
    dateLabel: '开始日期',
    fields: [
      ['endDate', '结束日期（选填）', date],
      ['flow', '经量', select],
      ['pain', '疼痛程度', select],
      ['symptoms', '症状', symptoms],
      ['note', '备注', note],
    ],
  },
};

export const isHealthKind = kind => Object.hasOwn(healthForms, kind);

const field = name => document.getElementById('entry-' + name);

function choices(name, values, first) {
  if (!values?.length) return;
  const ordered = first && values.includes(first) ? [first, ...values.filter(value => value !== first)] : values;
  updateSelect(field(name), ordered.map(value => [value, value]));
}

export function renderHealthOptions(kind, options) {
  if (!isHealthKind(kind)) return;
  if (kind === 'health-episode') {
    choices('type', options?.episodeTypes);
    choices('severity', options?.severities, '中');
  } else if (kind === 'health-checkup') {
    choices('type', options?.checkupTypes);
  } else if (kind === 'health-period') {
    choices('flow', options?.flows, '中');
    choices('pain', options?.painLevels, '无');
  } else if (kind === 'health-metric') {
    const selectType = field('type');
    const metrics = options?.metrics || [];
    if (metrics.length) updateSelect(selectType, metrics.map(row => [row.key, row.label]));
    const updateMetric = () => {
      const metric = metrics.find(row => row.key === selectType.value);
      const upper = field('value');
      const lower = field('value2');
      upper.labels[0].textContent = metric ? `${metric.dual ? '收缩压' : '测量值'}（${metric.unit}）` : '测量值';
      lower.labels[0].textContent = metric?.dual ? `舒张压（${metric.unit}）` : '舒张压';
      lower.hidden = lower.disabled = !metric?.dual;
      lower.labels[0].hidden = lower.hidden;
    };
    selectType.onchange = updateMetric;
    updateMetric();
  }
}
