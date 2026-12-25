import { getDb } from '../store.js';
import { DIARY_TAGS } from './diary.js';
import { ACCOUNT_BUCKETS } from './finance.js';
import { PARTS, fitnessDefaults } from './fitness.js';
import { mobileHealthOptions } from './mobile-health.js';
import { mobileMediaOptions } from './mobile-media.js';
import { mobileRelationshipOptions } from './mobile-relationships.js';
import { mobileProfileIdentity } from './profile.js';
import { MOOD_TYPES } from './relationships.js';

function labels(values, maxLength) {
  return [...new Set(values
    .filter(value => typeof value === 'string' && value.trim().length <= maxLength)
    .map(value => value.trim()).filter(Boolean))];
}

export function mobileCatalog() {
  const db = getDb();
  const tags = labels([...DIARY_TAGS, ...db.diaries.flatMap(row => Array.isArray(row.tags) ? row.tags : [])], 12);
  const accounts = db.accounts.filter(row => row.id && row.name && ACCOUNT_BUCKETS.includes(row.bucket))
    .map(({ id, name }) => ({ id, name }));
  const exercises = db.exercises.filter(row => row.id && typeof row.name === 'string' && row.name.trim())
    .map(({ id, name, part, weight, unit }) => ({
      id, name, part: PARTS.includes(part) ? part : '其他',
      weight: Number.isFinite(Number(weight)) && Number(weight) >= 0 ? Number(weight) : 0,
      unit: typeof unit === 'string' && unit.trim() ? unit.trim().slice(0, 20) : 'kg',
    }));
  const hobbies = db.hobbies.filter(row => row.id && typeof row.name === 'string' && row.name.trim())
    .map(({ id, name, category }) => ({ id, name, category: typeof category === 'string' ? category : '' }));
  const goals = (db.careerGoals || [])
    .filter(row => row.id && typeof row.title === 'string' && row.title.trim() && row.status !== '已搁置')
    .map(({ id, title, horizon, status }) => ({
      id, title: title.trim(),
      horizon: typeof horizon === 'string' ? horizon : '',
      status: typeof status === 'string' ? status : '进行中',
    }));
  return {
    tags, accounts, exercises, hobbies, goals, moodTypes: MOOD_TYPES, parts: ['其他', ...PARTS],
    fitness: fitnessDefaults(),
    health: mobileHealthOptions(), media: mobileMediaOptions(), relationships: mobileRelationshipOptions(), profile: mobileProfileIdentity(),
  };
}
