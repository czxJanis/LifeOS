import { isValidDate } from '../lib/dates.js';
import { getDb } from '../store.js';
import { createMilestone, createMood, MILESTONE_CATEGORIES, MOOD_TYPES } from './relationships.js';

const records = {
  'relationship-event': ({ personId, title, category, note }, date) => createMilestone({ personId, title, category, note, date }),
  'relationship-mood': ({ personId, mood, intensity, trigger, note }, date) => {
    if (!MOOD_TYPES.some(row => row.key === mood)) throw new Error('请选择情绪');
    const level = Number(intensity);
    if (!Number.isInteger(level) || level < 1 || level > 5) throw new Error('请选择 1 到 5 的情绪程度');
    return createMood({ personId, mood, intensity: level, trigger, note, date });
  },
};

export const isMobileRelationshipKind = kind => Object.hasOwn(records, kind);

export function createMobileRelationshipEntry(kind, { recordDate, ...fields }) {
  if (!isValidDate(recordDate)) throw new Error('关系记录日期无效');
  if (typeof fields.personId !== 'string' || !getDb().persons.some(person => person.id === fields.personId)) {
    throw new Error('关联人物不存在，请刷新选项并重新选择。');
  }
  const record = records[kind](fields, recordDate);
  return { id: record.id, summary: '关系记录已保存' };
}

export function mobileRelationshipOptions() {
  const persons = getDb().persons.filter(person => person.id && typeof person.name === 'string' && person.name.trim())
    .map(({ id, name }) => ({ id, name }));
  return {
    persons, categories: MILESTONE_CATEGORIES,
    moods: MOOD_TYPES.map(({ key, label }) => ({ key, label })),
  };
}
