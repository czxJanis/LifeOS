import { getDb, insert, list, remove, update, todayISO } from '../store.js';
import { exposedProfile } from './profile.js';
import {
  daysUntilBirthday,
  displayBirthday,
  parseBirthday,
} from '../lib/lunar.js';

export const PERSON_TYPES = [
  { key: 'person', label: '人物' },
  { key: 'pet', label: '宠物' },
];

export const RELATION_LABELS = ['家人', '恋人', '挚友', '朋友', '同事', '同学', '邻里', '主宠', '其他'];

export const MILESTONE_CATEGORIES = ['生活', '工作', '学业', '健康', '旅行', '纪念', '其他'];
export const MOOD_TYPES = [
  { key: 'happy', label: '开心', tone: 'emerald' },
  { key: 'grateful', label: '感激', tone: 'emerald' },
  { key: 'touched', label: '感动', tone: 'gold' },
  { key: 'calm', label: '平静', tone: 'plain' },
  { key: 'expecting', label: '期待', tone: 'gold' },
  { key: 'anxious', label: '焦虑', tone: 'rose' },
  { key: 'angry', label: '生气', tone: 'rose' },
  { key: 'sad', label: '伤心', tone: 'rose' },
];

export const ME_ID = 'me';

/** 与“我”的关系称谓，可按需自定义 */
export const PERSON_RELATIONS = [
  '父亲', '母亲', '伴侣', '儿子', '女儿', '兄弟', '姐妹', '祖父', '祖母', '外祖父', '外祖母',
  '朋友', '同事', '同学', '老师', '邻居', '宠物',
];

/** 生日校验：公历 YYYY-MM-DD / MM-DD，或农历 lunar:MM-DD / lunar:MM-DD-leap */
export function isValidBirthday(input) {
  return parseBirthday(input) !== null;
}

function withBirthdayMeta(person) {
  const info = daysUntilBirthday(person.birthday);
  if (!info) return { ...person, daysToBirthday: null, turningAge: null, birthdayDisplay: person.birthday || '', upcomingBirthday: null };
  // 年龄：仅公历年或农历年可算
  let turningAge = null;
  const parsed = parseBirthday(person.birthday);
  if (parsed && parsed.year) {
    const targetYear = Number(info.date.slice(0, 4));
    turningAge = targetYear - parsed.year;
  }
  return {
    ...person,
    daysToBirthday: info.days,
    turningAge: turningAge && turningAge >= 0 && turningAge <= 150 ? turningAge : null,
    birthdayDisplay: displayBirthday(person.birthday),
    upcomingBirthday: info.date,
    isLunarBirthday: info.isLunar,
  };
}

function normalizeCloseness(input) {
  const n = Math.round(Number(input));
  if (!Number.isFinite(n)) return 3;
  return Math.max(1, Math.min(5, n));
}

function normalizeType(input) {
  return input === 'pet' ? 'pet' : 'person';
}

function normalizeBirthday(input) {
  const s = String(input || '').trim();
  return parseBirthday(s) ? s : '';
}

export function relationshipsOverview() {
  const persons = list('persons')
    .map(withBirthdayMeta)
    .sort((a, b) => b.closeness - a.closeness || String(a.name).localeCompare(String(b.name), 'zh'));
  const relations = list('relations').filter(
    (r) => (r.fromId === ME_ID || persons.some((p) => p.id === r.fromId)) && (r.toId === ME_ID || persons.some((p) => p.id === r.toId)),
  );
  const personIds = new Set(persons.map((p) => p.id));
  const milestones = list('milestones')
    .filter((m) => personIds.has(m.personId))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  const moods = list('moods')
    .filter((m) => personIds.has(m.personId))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

  const upcoming = persons
    .filter((p) => p.daysToBirthday !== null)
    .sort((a, b) => a.daysToBirthday - b.daysToBirthday);
  const personCount = persons.filter((p) => p.type === 'person').length;
  const petCount = persons.filter((p) => p.type === 'pet').length;
  const meProfile = exposedProfile();
  const me = {
    id: ME_ID,
    name: typeof meProfile.name === 'string' && meProfile.name.trim() ? meProfile.name.trim().slice(0, 40) : '我',
    age: meProfile.age,
    avatarFile: typeof meProfile.avatarFile === 'string' ? meProfile.avatarFile : null,
  };
  return {
    me,
    persons,
    relations,
    milestones,
    moods,
    relationLabels: RELATION_LABELS,
    personRelations: PERSON_RELATIONS,
    milestoneCategories: MILESTONE_CATEGORIES,
    moodTypes: MOOD_TYPES,
    upcoming,
    stats: {
      personCount,
      petCount,
      relationCount: relations.length,
      birthdaySoon: upcoming.filter((p) => p.daysToBirthday <= 30).length,
      avgCloseness: persons.length ? Math.round((persons.reduce((s, p) => s + p.closeness, 0) / persons.length) * 10) / 10 : 0,
      milestoneCount: milestones.length,
      moodCount: moods.length,
    },
  };
}

export function createPerson(input) {
  const name = String(input.name || '').trim().slice(0, 30);
  if (!name) throw new Error('名字不能为空');
  return insert(
    'persons',
    {
      name,
      type: normalizeType(input.type),
      relation: String(input.relation || '').trim().slice(0, 12),
      birthday: normalizeBirthday(input.birthday),
      closeness: normalizeCloseness(input.closeness),
      note: String(input.note || '').trim().slice(0, 500),
    },
    'ps',
  );
}

export function editPerson(id, patch) {
  if (!getDb().persons.some((p) => p.id === id)) throw new Error('人物不存在');
  return update('persons', id, {
    ...(patch.name !== undefined && String(patch.name).trim() ? { name: String(patch.name).trim().slice(0, 30) } : {}),
    ...(patch.type !== undefined ? { type: normalizeType(patch.type) } : {}),
    ...(patch.relation !== undefined ? { relation: String(patch.relation).trim().slice(0, 12) } : {}),
    ...(patch.birthday !== undefined ? { birthday: normalizeBirthday(patch.birthday) } : {}),
    ...(patch.closeness !== undefined ? { closeness: normalizeCloseness(patch.closeness) } : {}),
    ...(patch.note !== undefined ? { note: String(patch.note).trim().slice(0, 500) } : {}),
  });
}

export function createRelation(input) {
  const db = getDb();
  const fromId = String(input.fromId || '');
  const toId = String(input.toId || '');
  const exists = (id) => id === ME_ID || db.persons.some((p) => p.id === id);
  if (!exists(fromId) || !exists(toId)) throw new Error('关系两端的人物不存在');
  if (fromId === toId) throw new Error('不能和自己建立关系');
  const duplicated = db.relations.some(
    (r) => (r.fromId === fromId && r.toId === toId) || (r.fromId === toId && r.toId === fromId),
  );
  if (duplicated) throw new Error('两人之间已有关系，可直接编辑');
  const label = String(input.label || '').trim().slice(0, 12) || '朋友';
  return insert('relations', { fromId, toId, label, note: String(input.note || '').trim().slice(0, 200) }, 'rl');
}

export function editRelation(id, patch) {
  if (!getDb().relations.some((r) => r.id === id)) throw new Error('关系不存在');
  return update('relations', id, {
    ...(patch.label !== undefined && String(patch.label).trim() ? { label: String(patch.label).trim().slice(0, 12) } : {}),
    ...(patch.note !== undefined ? { note: String(patch.note).trim().slice(0, 200) } : {}),
  });
}

export function deleteRelation(id) {
  return remove('relations', id);
}

/* ---------------- 大事记 ---------------- */

function text(value, max) {
  return String(value ?? '').trim().slice(0, max);
}

function ensurePerson(personId) {
  if (!getDb().persons.some((p) => p.id === personId)) throw new Error('人物不存在');
}

export function createMilestone(input) {
  const personId = String(input.personId || '');
  ensurePerson(personId);
  const title = text(input.title, 40);
  if (!title) throw new Error('请填写事件标题');
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(input.date || '')) ? input.date : todayISO();
  const category = MILESTONE_CATEGORIES.includes(input.category) ? input.category : '其他';
  return insert(
    'milestones',
    {
      personId,
      title,
      date,
      category,
      note: text(input.note, 500),
    },
    'ms',
  );
}

export function editMilestone(id, patch) {
  const current = list('milestones').find((m) => m.id === id);
  if (!current) throw new Error('大事记不存在');
  return update('milestones', id, {
    ...(patch.title !== undefined ? { title: text(patch.title, 40) || current.title } : {}),
    ...(patch.date !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(String(patch.date)) ? { date: patch.date } : {}),
    ...(patch.category !== undefined && MILESTONE_CATEGORIES.includes(patch.category) ? { category: patch.category } : {}),
    ...(patch.note !== undefined ? { note: text(patch.note, 500) } : {}),
  });
}

export function deleteMilestone(id) {
  return remove('milestones', id);
}

/* ---------------- 情绪记录 ---------------- */

function normalizeIntensity(input) {
  const n = Math.round(Number(input));
  if (!Number.isFinite(n)) return 3;
  return Math.max(1, Math.min(5, n));
}

export function createMood(input) {
  const personId = String(input.personId || '');
  ensurePerson(personId);
  const moodKey = text(input.mood, 20);
  if (!moodKey) throw new Error('请选择情绪');
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(input.date || '')) ? input.date : todayISO();
  return insert(
    'moods',
    {
      personId,
      mood: moodKey,
      date,
      intensity: normalizeIntensity(input.intensity),
      trigger: text(input.trigger, 100),
      note: text(input.note, 500),
    },
    'md',
  );
}

export function editMood(id, patch) {
  const current = list('moods').find((m) => m.id === id);
  if (!current) throw new Error('情绪记录不存在');
  return update('moods', id, {
    ...(patch.mood !== undefined && text(patch.mood, 20) ? { mood: text(patch.mood, 20) } : {}),
    ...(patch.date !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(String(patch.date)) ? { date: patch.date } : {}),
    ...(patch.intensity !== undefined ? { intensity: normalizeIntensity(patch.intensity) } : {}),
    ...(patch.trigger !== undefined ? { trigger: text(patch.trigger, 100) } : {}),
    ...(patch.note !== undefined ? { note: text(patch.note, 500) } : {}),
  });
}

export function deleteMood(id) {
  return remove('moods', id);
}

/** 删除人物时级联清理其大事记与情绪记录 */
export function deletePerson(id) {
  const db = getDb();
  db.relations = db.relations.filter((r) => r.fromId !== id && r.toId !== id);
  db.milestones = db.milestones.filter((m) => m.personId !== id);
  db.moods = db.moods.filter((m) => m.personId !== id);
  return remove('persons', id);
}
