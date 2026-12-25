import { updateSelect } from './options.js';

const catalogSelect = { options: [['', '请先同步']], required: true, catalogField: true };

export const mediaForm = {
  label: '书影音',
  fields: [
    ['title', '名称', { maxLength: 80, required: true }],
    ['kind', '类型', catalogSelect],
    ['status', '状态', catalogSelect],
    ['creator', '作者、导演或艺术家', { maxLength: 60 }],
    ['rating', '评分', { options: [['0', '未评分'], ...[1, 2, 3, 4, 5].map(value => [String(value), `${value} 分`])] }],
    ['review', '感想', { multiline: true, maxLength: 1000 }],
    ['gain', '收获', { multiline: true, maxLength: 500 }],
    ['tags', '标签', { maxLength: 100, placeholder: '多个标签用逗号分隔' }],
  ],
};

export function renderMediaOptions(catalog) {
  if (!catalog?.kinds?.length) return;
  const kind = document.getElementById('entry-kind');
  const status = document.getElementById('entry-status');
  const dateLabel = document.getElementById('date-label');
  updateSelect(kind, catalog.kinds.map(({ key, label }) => [key, label]));
  function refreshDateLabel() {
    const choices = catalog.statuses[kind.value] || [];
    dateLabel.textContent = status.value && status.value === choices.at(-1) ? '完成日期' : '记录日期';
  }
  function refreshStatuses() {
    const choices = catalog.statuses[kind.value] || [];
    if (!choices.length) return;
    if (!choices.includes(status.dataset.preferred ?? status.value)) status.dataset.preferred = '';
    updateSelect(status, choices.map(value => [value, value]));
    refreshDateLabel();
  }
  kind.onchange = refreshStatuses;
  status.onchange = refreshDateLabel;
  refreshStatuses();
}
