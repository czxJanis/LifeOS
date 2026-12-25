import path from 'node:path';
import { DATA_DIR } from './config.js';
import { createJsonStore } from './storage/json-store.js';
import { assertSupportedVersion, CURRENT_DATA_VERSION, dataVersion, DATA_VERSION_FIELD } from './storage/data-version.js';
import { broadcast as broadcastDataChanged } from './services/data-events.js';
import { migrateLegacyFinance } from './services/finance-migration.js';

const EMPTY_DB = () => ({
  profile: {},
  accounts: [],
  transactions: [],
  balanceSnapshots: [],
  transfers: [],
  insuranceRecords: [],
  insuranceExpenses: [],
  bodyMetrics: [],
  healthEpisodes: [],
  healthMetrics: [],
  healthCheckups: [],
  healthPeriods: [],
  exercises: [],
  workouts: [],
  hobbies: [],
  hobbyLogs: [],
  diaries: [],
  vaultAccounts: [],
  subscriptions: [],
  careerProfile: {},
  careerExperiences: [],
  careerEducation: [],
  careerGoals: [],
  careerChallenges: [],
  credentials: [],
  mediaItems: [],
  trips: [],
  persons: [],
  relations: [],
  milestones: [],
  moods: [],
  settings: {},
  chat: [],
  chats: [],
  chatRequests: {},
  memories: [],
});

function migrate(target) {
  if (!target.chatRequests || typeof target.chatRequests !== 'object' || Array.isArray(target.chatRequests)) target.chatRequests = {};
  assertSupportedVersion(dataVersion(target));
  if (!Array.isArray(target.chats)) target.chats = [];
  if (!Array.isArray(target.memories)) target.memories = [];
  for (const key of ['diaries', 'vaultAccounts', 'subscriptions', 'careerExperiences', 'careerEducation', 'careerGoals', 'careerChallenges', 'credentials', 'mediaItems', 'trips', 'persons', 'relations', 'milestones', 'moods', 'insuranceRecords', 'insuranceExpenses', 'healthEpisodes', 'healthMetrics', 'healthCheckups', 'healthPeriods']) {
    if (!Array.isArray(target[key])) target[key] = [];
  }
  if (!target.careerProfile || typeof target.careerProfile !== 'object' || Array.isArray(target.careerProfile)) target.careerProfile = {};
  if (!Array.isArray(target.transactions)) target.transactions = [];
  if (!Array.isArray(target.balanceSnapshots)) {
    const legacy = !Array.isArray(target.transfers) ? migrateLegacyFinance(target) : null;
    target.balanceSnapshots = legacy?.balanceSnapshots || [];
    if (legacy) target.transfers = legacy.transfers;
  }
  if (!Array.isArray(target.transfers)) target.transfers = [];
  if (Array.isArray(target.chat) && target.chat.length) {
    const legacy = target.chat;
    const migrated = target.chats.find(chat => chat.id === 'chat_default');
    if (migrated) {
      const ids = new Set((migrated.messages || []).map(message => message.id).filter(Boolean));
      migrated.messages = [...(migrated.messages || []), ...legacy.filter(message => !ids.has(message.id))]
        .sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')));
    } else {
      target.chats.unshift({
        id: 'chat_default',
        title: legacy.find((m) => m.role === 'user')?.content?.slice(0, 16) || '默认会话',
        createdAt: legacy[0]?.at || new Date().toISOString(),
        messages: legacy,
      });
    }
    target.chat = [];
  }
  target[DATA_VERSION_FIELD] = CURRENT_DATA_VERSION;
}

const storage = createJsonStore({ file: path.join(DATA_DIR, 'db.json'), defaults: EMPTY_DB, migrate, onChange: broadcastDataChanged });
export const getDb = storage.get;
export const save = storage.save;
export const flush = storage.flush;
export const transact = storage.transact;

export function uid(prefix = '') {
  const raw = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  return prefix ? `${prefix}_${raw}` : raw;
}

export function todayISO() {
  const d = new Date();
  const off = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - off).toISOString().slice(0, 10);
}

export function nowISO() {
  return new Date().toISOString();
}

/** 生成两个月份（含端点）之间的所有 YYYY-MM 字符串 */
export function monthsBetween(startMonth, endMonth) {
  const [sy, sm] = String(startMonth).split('-').map(Number);
  const [ey, em] = String(endMonth).split('-').map(Number);
  if (!sy || !sm || !ey || !em) return [];
  const out = [];
  let y = sy, m = sm;
  while (y < ey || (y === ey && m <= em)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return out;
}

/** 通用集合操作：列表 / 新增 / 修改 / 删除 */
export function list(collection, filterFn) {
  const rows = getDb()[collection] || [];
  const out = filterFn ? rows.filter(filterFn) : rows;
  return out.map((row) => ({ ...row }));
}

export function insert(collection, row, prefix) {
  const record = { id: uid(prefix), createdAt: nowISO(), ...row };
  getDb()[collection].push(record);
  save();
  return { ...record };
}

export function update(collection, id, patch) {
  const rows = getDb()[collection];
  const idx = rows.findIndex((r) => r.id === id);
  if (idx < 0) return null;
  rows[idx] = { ...rows[idx], ...patch, id, updatedAt: nowISO() };
  save();
  return { ...rows[idx] };
}

export function remove(collection, id) {
  const rows = getDb()[collection];
  const idx = rows.findIndex((r) => r.id === id);
  if (idx < 0) return false;
  rows.splice(idx, 1);
  save();
  return true;
}

export function updateSettings(patch) {
  getDb().settings = { ...getDb().settings, ...patch };
  save();
  return { ...getDb().settings };
}

export const resetDb = storage.reset;
