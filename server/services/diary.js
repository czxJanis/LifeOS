import { getDb, insert, list, remove, todayISO, update } from '../store.js';
import { isValidDate } from '../lib/dates.js';

export const DIARY_TAGS = ['事件', '心智', '情绪', '关系', '职业', '成长', '家庭', '阅读', '旅行', '健康', '财务'];

function normalizeTags(input) {
  const raw = Array.isArray(input) ? input : String(input || '').split(/[,，、\s]+/);
  const tags = [];
  for (const item of raw) {
    const tag = String(item || '').trim().slice(0, 12);
    if (tag && !tags.includes(tag)) tags.push(tag);
  }
  return tags.slice(0, 8);
}

function yearOf(date) {
  return String(date || '').slice(0, 4);
}

export function diaryOverview() {
  const rows = list('diaries').sort((a, b) => (b.date > a.date ? 1 : b.date < a.date ? -1 : 0));

  const tagMap = new Map();
  const yearMap = new Map();
  let totalChars = 0;
  for (const row of rows) {
    const chars = String(row.content || '').replace(/\s/g, '').length;
    totalChars += chars;
    for (const tag of row.tags || []) tagMap.set(tag, (tagMap.get(tag) || 0) + 1);
    const year = yearOf(row.date);
    if (year) yearMap.set(year, (yearMap.get(year) || 0) + 1);
  }

  const tagStats = [...tagMap.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count);

  const years = [...yearMap.entries()].map(([year, count]) => ({ year, count })).sort((a, b) => a.year.localeCompare(b.year));

  const activeDays = new Set(rows.map((r) => r.date)).size;
  const longest = rows.reduce((acc, r) => Math.max(acc, String(r.content || '').replace(/\s/g, '').length), 0);

  return {
    diaries: rows,
    tags: tagStats,
    years,
    presets: DIARY_TAGS,
    stats: {
      count: rows.length,
      totalChars,
      avgChars: rows.length ? Math.round(totalChars / rows.length) : 0,
      longest,
      activeDays,
      tagCount: tagMap.size,
      firstDate: rows.length ? rows[rows.length - 1].date : null,
      lastDate: rows.length ? rows[0].date : null,
    },
  };
}

export function createDiary(input) {
  const content = String(input.content || '').trim();
  if (!content) throw new Error('日记内容不能为空');
  const title = String(input.title || '').trim().slice(0, 60) || `${isValidDate(input.date) ? input.date : todayISO()} · 无题`;
  return insert(
    'diaries',
    {
      title,
      date: isValidDate(input.date) ? input.date : todayISO(),
      content: content.slice(0, 20000),
      tags: normalizeTags(input.tags),
      mood: String(input.mood || '').slice(0, 20),
      source: input.source || 'manual',
    },
    'dr',
  );
}

export function editDiary(id, patch) {
  if (!getDb().diaries.some((d) => d.id === id)) throw new Error('日记不存在');
  return update('diaries', id, {
    ...(patch.title !== undefined ? { title: String(patch.title).slice(0, 60) } : {}),
    ...(patch.date !== undefined && isValidDate(patch.date) ? { date: patch.date } : {}),
    ...(patch.content !== undefined ? { content: String(patch.content).slice(0, 20000) } : {}),
    ...(patch.tags !== undefined ? { tags: normalizeTags(patch.tags) } : {}),
    ...(patch.mood !== undefined ? { mood: String(patch.mood).slice(0, 20) } : {}),
  });
}

export function deleteDiary(id) {
  return remove('diaries', id);
}
