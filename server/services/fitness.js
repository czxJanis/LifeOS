import { getDb, insert, list, remove, todayISO, update, updateSettings } from '../store.js';
import { isValidDate, recentWeeks, shiftDate } from '../lib/dates.js';

const PARTS = ['背部', '臀腿', '胸部', '肩部', '手臂', '核心', '有氧', '全身'];

/** 全局默认打卡组次：统一在健身区调节，替代过去每个动作各存一份 */
export const DEFAULT_SETS = 4;
export const DEFAULT_REPS = 8;
/** 训练节律环默认每周训练目标（天） */
export const DEFAULT_WEEKLY_GOAL = 3;

const positiveInt = (value, fallback) => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, 1000) : fallback;
};

function parseWeeklyGoal(value, fallback = DEFAULT_WEEKLY_GOAL) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 7 ? parsed : fallback;
}

function savedFitnessSettings() {
  return getDb().settings?.fitnessDefaults || {};
}

/** 读取统一默认组次；缺失或非法时回退到内置默认 */
export function fitnessDefaults() {
  const saved = savedFitnessSettings();
  return {
    sets: positiveInt(saved.sets, DEFAULT_SETS),
    reps: positiveInt(saved.reps, DEFAULT_REPS),
  };
}

/** 读取每周训练频率目标；旧数据缺失时回退为每周 3 天 */
export function fitnessWeeklyGoal() {
  return parseWeeklyGoal(savedFitnessSettings().weeklyGoal, DEFAULT_WEEKLY_GOAL);
}

function writeFitnessSettings(patch) {
  const current = savedFitnessSettings();
  const defaults = fitnessDefaults();
  const next = {
    ...current,
    sets: patch.sets ?? defaults.sets,
    reps: patch.reps ?? defaults.reps,
    weeklyGoal: patch.weeklyGoal ?? fitnessWeeklyGoal(),
  };
  updateSettings({ fitnessDefaults: next });
  return next;
}

export function updateFitnessDefaults(input = {}) {
  const current = fitnessDefaults();
  const next = {
    sets: input.sets === undefined ? current.sets : positiveInt(input.sets, DEFAULT_SETS),
    reps: input.reps === undefined ? current.reps : positiveInt(input.reps, DEFAULT_REPS),
  };
  return writeFitnessSettings(next);
}

export function updateFitnessGoal(input = {}) {
  const raw = input.weeklyGoal ?? input.goal;
  const goal = Number(raw);
  if (!Number.isInteger(goal) || goal < 1 || goal > 7) throw new Error('每周训练目标需为 1–7 天');
  writeFitnessSettings({ weeklyGoal: goal });
  return { weeklyGoal: goal };
}

// 段位参考：以“当前重量 / 自重”展示力量系数，并给出下一目标重量
function roundTo(n, step = 2.5) {
  return Math.ceil(n / step) * step;
}

function effectiveWeight(ex) {
  const single = /单只/.test(ex.unit || '');
  return single ? (Number(ex.weight) || 0) * 2 : (Number(ex.weight) || 0);
}

/** 按动作名称匹配段位动作（忽略大小写与首尾空白），同名时优先同部位 */
function matchExercise(name, part) {
  const target = String(name || '').trim().toLowerCase();
  if (!target) return null;
  const matches = (getDb().exercises || []).filter((e) => String(e.name || '').trim().toLowerCase() === target);
  if (!matches.length) return null;
  if (part) {
    const samePart = matches.filter((e) => e.part === part);
    if (samePart.length) return samePart[0];
  }
  return matches[0];
}

/** 打卡重量超过该动作当前段位重量时，自动把段位重量提升到更重的值（只升不降） */
function maybePromoteExercise(workout) {
  if (!workout) return;
  const incomingWeight = Number(workout.weight) || 0;
  if (!incomingWeight) return;
  const ex = matchExercise(workout.exercise, workout.part);
  if (!ex) return;
  const incoming = effectiveWeight({ weight: incomingWeight, unit: workout.unit });
  if (incoming > effectiveWeight(ex)) {
    update('exercises', ex.id, {
      weight: incomingWeight,
      unit: String(workout.unit || ex.unit || 'kg').slice(0, 20),
    });
  }
}

function evaluateExercise(ex, bodyweight) {
  if (!ex.weight) return { ratio: 0, target: 0, progress: 0, assistance: false, coef: '—' };
  const assistance = /助力/.test(ex.unit || '');
  const ratio = bodyweight ? Math.round((effectiveWeight(ex) / bodyweight) * 100) / 100 : 0;
  const target = assistance ? Math.max(0, ex.weight - 10) : roundTo(ex.weight * 1.1);
  const rawProgress = assistance ? (ex.weight ? target / ex.weight : 1) : (target ? ex.weight / target : 1);
  return {
    ratio,
    target,
    progress: Math.max(0, Math.min(1, Math.round(rawProgress * 100) / 100)),
    assistance,
    coef: `${ratio.toFixed(2)}×`,
  };
}

export function fitnessOverview() {
  const db = getDb();
  const bodyweight = Number(db.profile?.weight) || 0;
  const exercises = list('exercises').map((ex) => ({ ...ex, evaluate: evaluateExercise(ex, bodyweight) }));
  const workouts = list('workouts').sort((a, b) => (b.date > a.date ? 1 : b.date < a.date ? -1 : 0));

  const days = new Map();
  const sessions = new Map();
  for (const w of workouts) {
    days.set(w.date, (days.get(w.date) || 0) + 1);
    const key = w.date;
    if (!sessions.has(key)) sessions.set(key, { date: key, part: w.part, exercises: 0, volume: 0 });
    const s = sessions.get(key);
    s.exercises += 1;
    s.volume += (Number(w.weight) || 0) * (Number(w.reps) || 0) * (Number(w.sets) || 1);
  }

  const weeks = recentWeeks(todayISO(), 12);
  const weekly = weeks.map((week) => {
    const endStr = shiftDate(week, 6);
    const rows = workouts.filter((w) => w.date >= week && w.date <= endStr);
    const sessionMap = new Map();
    for (const r of rows) {
      if (!sessionMap.has(r.date)) sessionMap.set(r.date, { part: r.part, volume: 0 });
      sessionMap.get(r.date).volume += (Number(r.weight) || 0) * (Number(r.reps) || 0) * (Number(r.sets) || 1);
    }
    return {
      week,
      sessions: sessionMap.size,
      volume: Math.round([...sessionMap.values()].reduce((acc, s) => acc + s.volume, 0)),
      parts: [...new Set([...sessionMap.values()].map((s) => s.part))],
    };
  });

  const thisWeek = weekly.at(-1)?.sessions || 0;
  const last4 = weekly.slice(-4);
  const avgPerWeek = last4.reduce((acc, w) => acc + w.sessions, 0) / Math.max(1, last4.length);

  const dates = [...new Set(workouts.map((w) => w.date))].sort((a, b) => (b > a ? 1 : -1));
  let streak = 0;
  const dayMs = 86400000;
  if (dates.length) {
    const today = new Date(todayISO() + 'T00:00:00');
    let cursor = new Date(dates[0] + 'T00:00:00');
    if ((today - cursor) / dayMs > 4) streak = 0;
    else {
      streak = 1;
      for (let i = 1; i < dates.length; i++) {
        const prev = new Date(dates[i - 1] + 'T00:00:00');
        const curr = new Date(dates[i] + 'T00:00:00');
        if ((prev - curr) / dayMs <= 4) streak++;
        else break;
      }
    }
  }

  const recentDays = [...sessions.values()].sort((a, b) => (b.date > a.date ? 1 : -1)).slice(0, 8);
  const heat = [];
  const today = todayISO();
  for (let i = 83; i >= 0; i--) {
    const date = shiftDate(today, -i);
    heat.push({ date, count: sessions.has(date) ? 1 : 0 });
  }

  const totalVolume = weekly.reduce((acc, w) => acc + w.volume, 0);

  return {
    exercises,
    workouts,
    parts: PARTS,
    defaults: fitnessDefaults(),
    weeklyGoal: fitnessWeeklyGoal(),
    weekly,
    recentDays,
    heat,
    stats: {
      totalSessions: sessions.size,
      thisWeek,
      avgPerWeek: Math.round(avgPerWeek * 10) / 10,
      streak,
      totalVolume,
      lastDate: dates[0] || null,
    },
  };
}

export function createExercise(input) {
  const name = (input.name || '').trim();
  if (!name) throw new Error('动作名称不能为空');
  const part = PARTS.includes(input.part) ? input.part : '其他';
  return insert(
    'exercises',
    {
      part,
      name,
      weight: Number(input.weight) || 0,
      unit: (input.unit || 'kg').slice(0, 20),
      level: (input.level || '待评估').slice(0, 30),
      note: (input.note || '').slice(0, 200),
    },
    'ex',
  );
}

export function editExercise(id, patch) {
  return update('exercises', id, {
    ...(patch.name !== undefined ? { name: patch.name } : {}),
    ...(patch.part !== undefined ? { part: patch.part } : {}),
    ...(patch.weight !== undefined ? { weight: Number(patch.weight) || 0 } : {}),
    ...(patch.unit !== undefined ? { unit: patch.unit } : {}),
    ...(patch.level !== undefined ? { level: patch.level } : {}),
    ...(patch.note !== undefined ? { note: patch.note } : {}),
  });
}

export function deleteExercise(id) {
  return remove('exercises', id);
}

export function createWorkout(input) {
  const exercise = (input.exercise || '').trim();
  if (!exercise) throw new Error('请填写动作');
  const record = insert(
    'workouts',
    {
      date: isValidDate(input.date) ? input.date : todayISO(),
      part: PARTS.includes(input.part) ? input.part : '其他',
      exercise,
      weight: Number(input.weight) || 0,
      unit: (input.unit || 'kg').slice(0, 20),
      reps: Number(input.reps) || 8,
      sets: Number(input.sets) || 4,
      note: (input.note || '').slice(0, 120),
      source: input.source || 'manual',
    },
    'wo',
  );
  maybePromoteExercise(record);
  return record;
}

export function editWorkout(id, patch) {
  const record = update('workouts', id, {
    ...(patch.date !== undefined && isValidDate(patch.date) ? { date: patch.date } : {}),
    ...(patch.part !== undefined ? { part: patch.part } : {}),
    ...(patch.exercise !== undefined ? { exercise: patch.exercise } : {}),
    ...(patch.weight !== undefined ? { weight: Number(patch.weight) || 0 } : {}),
    ...(patch.unit !== undefined ? { unit: patch.unit } : {}),
    ...(patch.reps !== undefined ? { reps: Number(patch.reps) || 0 } : {}),
    ...(patch.sets !== undefined ? { sets: Number(patch.sets) || 0 } : {}),
    ...(patch.note !== undefined ? { note: patch.note } : {}),
  });
  if (record) maybePromoteExercise(record);
  return record;
}

export function deleteWorkout(id) {
  return remove('workouts', id);
}

export { PARTS };
export { isoWeekStart } from '../lib/dates.js';
