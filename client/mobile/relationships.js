import { updateSelect } from './options.js';

const person = ['personId', '关联人物', { options: [['', '请选择人物']], required: true }];
const note = ['note', '备注', { multiline: true, maxLength: 500 }];
const preset = { options: [['', '请先同步']], required: true };

export const relationshipForms = {
  'relationship-event': {
    label: '关系事件',
    dateLabel: '发生日期',
    fields: [
      person,
      ['title', '事件标题', { maxLength: 40, required: true }],
      ['category', '类别', preset],
      note,
    ],
  },
  'relationship-mood': {
    label: '关系情绪',
    dateLabel: '记录日期',
    fields: [
      person,
      ['mood', '情绪', preset],
      ['intensity', '程度', { options: [3, 1, 2, 4, 5].map(value => [String(value), `${value} / 5`]) }],
      ['trigger', '发生了什么', { maxLength: 100 }],
      note,
    ],
  },
};

export const isRelationshipKind = kind => Object.hasOwn(relationshipForms, kind);

export function renderRelationshipOptions(kind, catalog) {
  if (!catalog) return;
  const people = catalog.persons.map(({ id, name }) => [id, name]);
  updateSelect(document.getElementById('entry-personId'),
    [['', people.length ? '请选择人物' : '请先在电脑端新增人物'], ...people], '此人物已不在列表');
  if (kind === 'relationship-event') {
    updateSelect(document.getElementById('entry-category'), catalog.categories.map(value => [value, value]));
  } else {
    updateSelect(document.getElementById('entry-mood'),
      [['', '请选择情绪'], ...catalog.moods.map(({ key, label }) => [key, label])]);
  }
}
