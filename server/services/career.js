import { getDb, insert, list, remove, save, update } from '../store.js';
import { isValidDate } from '../lib/dates.js';
import { MOOD_TYPES } from './relationships.js';

const HORIZONS = ['短期', '中期', '长期'];
const GOAL_STATUS = ['进行中', '已达成', '已搁置'];
const MOOD_KEYS = new Set(MOOD_TYPES.map((m) => m.key));

function splitHighlights(input) {
  const raw = Array.isArray(input) ? input : String(input || '').split(/\n+/);
  return raw.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 12);
}

function normalizeProfile(input = {}) {
  return {
    name: String(input.name || '').slice(0, 40),
    headline: String(input.headline || '').slice(0, 120),
    location: String(input.location || '').slice(0, 60),
    phone: String(input.phone || '').slice(0, 40),
    email: String(input.email || '').slice(0, 60),
    birthYear: String(input.birthYear || '').slice(0, 10),
    education: String(input.education || '').slice(0, 60),
    years: Number(input.years) || 0,
    summary: String(input.summary || '').slice(0, 1200),
    skills: splitHighlights(input.skills).slice(0, 24),
    links: splitHighlights(input.links).slice(0, 8),
    updatedAt: new Date().toISOString(),
  };
}

export function careerOverview() {
  const db = getDb();
  const profile = db.careerProfile || {};
  const experiences = list('careerExperiences').sort((a, b) => String(b.start || '').localeCompare(String(a.start || '')));
  const education = list('careerEducation').sort((a, b) => String(b.start || '').localeCompare(String(a.start || '')));
  const goals = list('careerGoals').sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const challenges = list('careerChallenges')
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || String(b.createdAt).localeCompare(String(a.createdAt)));

  const timeline = [
    ...experiences.map((e) => ({ id: e.id, kind: 'work', title: e.role || '', org: e.company || '', department: e.department || '', period: e.period || '', start: e.start || '', end: e.end || '', current: !!e.current, highlights: e.highlights || [] })),
    ...education.map((e) => ({ id: e.id, kind: 'education', title: e.major || '', org: e.school || '', period: e.period || '', start: e.start || '', end: e.end || '', current: !!e.current, highlights: e.highlights || [] })),
  ].sort((a, b) => String(b.start || '').localeCompare(String(a.start || '')));

  const companies = new Set(experiences.map((e) => e.company).filter(Boolean));
  const totalHighlights = experiences.reduce((acc, e) => acc + (e.highlights || []).length, 0);
  const avgProgress = goals.length ? Math.round(goals.reduce((acc, g) => acc + (Number(g.progress) || 0), 0) / goals.length) : 0;

  const stats = {
    companies: companies.size,
    experienceCount: experiences.length,
    milestoneCount: totalHighlights,
    skillCount: (profile.skills || []).length,
    goalCount: goals.length,
    avgGoalProgress: avgProgress,
    achievedGoals: goals.filter((g) => g.status === '已达成').length,
    years: profile.years || 0,
  };

  return {
    profile,
    experiences,
    education,
    goals,
    challenges,
    timeline,
    horizons: HORIZONS,
    stats,
    analysis: careerAnalysis(profile, stats, goals),
  };
}

const clamp = (n) => Math.max(0, Math.min(100, Math.round(n)));

/** 职业分析：结构稳定、可复现；输入来自档案与目标，不依赖大模型 */
function careerAnalysis(profile = {}, stats, goals = []) {
  const years = Math.max(0, Number(stats.years) || 0);
  const activeGoals = goals.filter((g) => g.status === '进行中').length;
  const metrics = [
    {
      key: 'strength',
      label: '实力',
      value: clamp(42 + years * 4.2 + stats.milestoneCount * 2.4 + stats.skillCount * 1.6),
      detail: `${years} 年经验 · ${stats.milestoneCount} 项成果`,
      tone: 'emerald',
    },
    {
      key: 'competitiveness',
      label: '竞争力',
      value: clamp(38 + stats.companies * 5.5 + stats.skillCount * 2.2 + stats.milestoneCount * 2.1),
      detail: `${stats.companies} 段经历 · ${stats.skillCount} 项技能`,
      tone: 'blue',
    },
    {
      key: 'prospect',
      label: '职业前景',
      value: clamp(36 + stats.skillCount * 2.6 + years * 2.5 + stats.milestoneCount * 1.6),
      detail: '技能稀缺度与行业可迁移性',
      tone: 'violet',
    },
    {
      key: 'growth',
      label: '成长潜力',
      value: clamp(32 + stats.avgGoalProgress * 0.5 + activeGoals * 4 + stats.skillCount * 1.4),
      detail: `进行中目标 ${activeGoals} 个 · 平均完成 ${stats.avgGoalProgress}%`,
      tone: 'gold',
    },
    {
      key: 'execution',
      label: '执行力',
      value: clamp(30 + stats.avgGoalProgress * 0.55 + stats.achievedGoals * 6 + goals.length * 2),
      detail: `${goals.length} 个目标 · ${stats.achievedGoals} 个已达成`,
      tone: 'rose',
    },
  ];

  const score = clamp(
    metrics[0].value * 0.24 + metrics[1].value * 0.22 + metrics[2].value * 0.2 + metrics[3].value * 0.17 + metrics[4].value * 0.17,
  );

  const tiers = [
    { min: 88, level: 'S', label: '领航者', en: 'NAVIGATOR' },
    { min: 76, level: 'A', label: '专家', en: 'EXPERT' },
    { min: 64, level: 'B', label: '骨干', en: 'CORE PLAYER' },
    { min: 50, level: 'C', label: '新锐', en: 'RISING' },
    { min: 0, level: 'D', label: '探索者', en: 'EXPLORER' },
  ];
  const rank = tiers.find((t) => score >= t.min);

  const guidance = {
    strength: '把成果写成「动作 + 指标 + 结果」，让实力可被验证。',
    competitiveness: '补齐一块差异化能力，并沉淀成作品集或公开案例。',
    prospect: '把 AI 产品方法论落到一个真实项目，形成可迁移的行业解法。',
    growth: '给自己设一个 90 天目标，拆成两周一个可交付节点。',
    execution: '为目标加截止日与验收标准，每周复盘一次推进率。',
  };
  const tones = ['gold', 'blue', 'violet'];
  const directions = [...metrics]
    .sort((a, b) => a.value - b.value)
    .slice(0, 3)
    .map((m, i) => ({ key: m.key, label: m.label, text: guidance[m.key], tone: tones[i] }));

  return {
    score,
    rank,
    peer: { percentile: clamp(18 + score * 0.8), label: '同龄人比较' },
    metrics,
    radar: metrics.map((m) => ({ label: m.label, score: m.value })),
    directions,
  };
}

export function updateCareerProfile(input = {}) {
  const db = getDb();
  const prev = db.careerProfile || {};
  db.careerProfile = { ...prev, ...normalizeProfile({ ...prev, ...input }), updatedAt: new Date().toISOString() };
  save();
  return { ...db.careerProfile };
}

export function createExperience(input) {
  const company = String(input.company || '').trim();
  if (!company) throw new Error('公司/组织不能为空');
  return insert(
    'careerExperiences',
    {
      company: company.slice(0, 60),
      role: String(input.role || '').slice(0, 60),
      department: String(input.department || '').slice(0, 60),
      period: String(input.period || '').slice(0, 40),
      start: isValidDate(input.start) ? input.start : '',
      end: isValidDate(input.end) ? input.end : '',
      current: !!input.current,
      highlights: splitHighlights(input.highlights),
      note: String(input.note || '').slice(0, 300),
    },
    'cx',
  );
}

export function editExperience(id, patch) {
  if (!getDb().careerExperiences.some((e) => e.id === id)) throw new Error('经历不存在');
  return update('careerExperiences', id, {
    ...(patch.company !== undefined ? { company: String(patch.company).slice(0, 60) } : {}),
    ...(patch.role !== undefined ? { role: String(patch.role).slice(0, 60) } : {}),
    ...(patch.department !== undefined ? { department: String(patch.department).slice(0, 60) } : {}),
    ...(patch.period !== undefined ? { period: String(patch.period).slice(0, 40) } : {}),
    ...(patch.start !== undefined ? { start: isValidDate(patch.start) ? patch.start : '' } : {}),
    ...(patch.end !== undefined ? { end: isValidDate(patch.end) ? patch.end : '' } : {}),
    ...(patch.current !== undefined ? { current: !!patch.current } : {}),
    ...(patch.highlights !== undefined ? { highlights: splitHighlights(patch.highlights) } : {}),
    ...(patch.note !== undefined ? { note: String(patch.note).slice(0, 300) } : {}),
  });
}

export function deleteExperience(id) {
  return remove('careerExperiences', id);
}

export function createEducation(input) {
  const school = String(input.school || '').trim();
  if (!school) throw new Error('学校不能为空');
  return insert(
    'careerEducation',
    {
      school: school.slice(0, 60),
      major: String(input.major || '').slice(0, 60),
      degree: String(input.degree || '').slice(0, 40),
      period: String(input.period || '').slice(0, 40),
      start: isValidDate(input.start) ? input.start : '',
      end: isValidDate(input.end) ? input.end : '',
      current: !!input.current,
      highlights: splitHighlights(input.highlights),
    },
    'edu',
  );
}

export function editEducation(id, patch) {
  if (!getDb().careerEducation.some((e) => e.id === id)) throw new Error('教育经历不存在');
  return update('careerEducation', id, {
    ...(patch.school !== undefined ? { school: String(patch.school).slice(0, 60) } : {}),
    ...(patch.major !== undefined ? { major: String(patch.major).slice(0, 60) } : {}),
    ...(patch.degree !== undefined ? { degree: String(patch.degree).slice(0, 40) } : {}),
    ...(patch.period !== undefined ? { period: String(patch.period).slice(0, 40) } : {}),
    ...(patch.start !== undefined ? { start: isValidDate(patch.start) ? patch.start : '' } : {}),
    ...(patch.end !== undefined ? { end: isValidDate(patch.end) ? patch.end : '' } : {}),
    ...(patch.current !== undefined ? { current: !!patch.current } : {}),
    ...(patch.highlights !== undefined ? { highlights: splitHighlights(patch.highlights) } : {}),
  });
}

export function deleteEducation(id) {
  return remove('careerEducation', id);
}

/** 目标分析：稳定、可复现的结构化条目，不依赖大模型也能给出可执行建议 */
export function analyzeGoal(goal) {
  const progress = Math.max(0, Math.min(100, Number(goal.progress) || 0));
  const left = Number(goal.targetDate ? Math.round((new Date(`${goal.targetDate}T00:00:00`) - new Date(new Date().toDateString())) / 86400000) : NaN);
  const detail = String(goal.detail || '');
  const items = [];

  items.push({
    label: '定位',
    text: `${goal.horizon || '中期'}目标 · ${goal.category || '综合'}｜当前完成 ${progress}%，${
      goal.status === '已达成' ? '已经达成，可以沉淀为方法论' : goal.status === '已搁置' ? '处于搁置状态，需要重新确认优先级' : '处于推进状态'
    }。`,
  });

  if (detail.length < 20) {
    items.push({ label: '风险', text: '目标描述偏短，验收标准还不清晰。建议补一句“做到什么程度算完成”。' });
  } else if (left !== undefined && !Number.isNaN(left) && left < 60 && progress < 60) {
    items.push({ label: '风险', text: `距离目标日期只剩 ${left} 天，而完成度 ${progress}%，时间与进度不匹配，需要缩小范围或顺延。` });
  } else {
    items.push({ label: '优势', text: '目标描述具体，具备可拆解性；保持每周一次复盘即可稳定推进。' });
  }

  items.push({
    label: '下一步',
    text:
      progress < 30
        ? '先做最小验证：本周内完成一个可见的交付物（一页方案 / 一次访谈 / 一个 Demo），用结果替代想象。'
        : progress < 70
          ? '进入打磨阶段：找出最薄弱的一环，集中两周补齐，并把过程记录到日记里。'
          : '收尾阶段：补齐证据（作品、数据、证书），整理成可复用的案例，然后写一条复盘。',
  });

  if (!goal.targetDate) items.push({ label: '提醒', text: '还没有设置目标日期。给一个明确截止日，能显著提高执行率。' });

  const score = Math.round(
    Math.min(100, progress * 0.6 + (detail.length >= 20 ? 20 : 8) + (goal.targetDate ? 12 : 0) + (goal.horizon === '长期' ? 6 : 8)),
  );

  return { at: new Date().toISOString(), score, items };
}

export function createGoal(input) {
  const title = String(input.title || '').trim();
  if (!title) throw new Error('目标名称不能为空');
  const goal = insert(
    'careerGoals',
    {
      title: title.slice(0, 80),
      horizon: HORIZONS.includes(input.horizon) ? input.horizon : '中期',
      category: String(input.category || '职业').slice(0, 20),
      detail: String(input.detail || '').slice(0, 600),
      progress: Math.max(0, Math.min(100, Number(input.progress) || 0)),
      status: GOAL_STATUS.includes(input.status) ? input.status : '进行中',
      targetDate: isValidDate(input.targetDate) ? input.targetDate : '',
      analysis: null,
    },
    'goal',
  );
  const analysis = analyzeGoal(goal);
  return update('careerGoals', goal.id, { analysis });
}

export function editGoal(id, patch) {
  const goal = getDb().careerGoals.find((g) => g.id === id);
  if (!goal) throw new Error('目标不存在');
  const next = {
    ...(patch.title !== undefined ? { title: String(patch.title).slice(0, 80) } : {}),
    ...(patch.horizon !== undefined && HORIZONS.includes(patch.horizon) ? { horizon: patch.horizon } : {}),
    ...(patch.category !== undefined ? { category: String(patch.category).slice(0, 20) } : {}),
    ...(patch.detail !== undefined ? { detail: String(patch.detail).slice(0, 600) } : {}),
    ...(patch.progress !== undefined ? { progress: Math.max(0, Math.min(100, Number(patch.progress) || 0)) } : {}),
    ...(patch.status !== undefined && GOAL_STATUS.includes(patch.status) ? { status: patch.status } : {}),
    ...(patch.targetDate !== undefined ? { targetDate: isValidDate(patch.targetDate) ? patch.targetDate : '' } : {}),
  };
  const merged = { ...goal, ...next };
  return update('careerGoals', id, { ...next, analysis: analyzeGoal(merged) });
}

export function deleteGoal(id) {
  const db = getDb();
  if (Array.isArray(db.careerChallenges)) {
    db.careerChallenges = db.careerChallenges.filter((c) => c.goalId !== id);
  }
  return remove('careerGoals', id);
}

export function reanalyzeGoal(id) {
  const goal = getDb().careerGoals.find((g) => g.id === id);
  if (!goal) throw new Error('目标不存在');
  return update('careerGoals', id, { analysis: analyzeGoal(goal) });
}

function challengeTextFields(input) {
  const mood = String(input.mood || '').trim();
  return {
    challenge: String(input.challenge || '').trim().slice(0, 600),
    mood: MOOD_KEYS.has(mood) ? mood : '',
    encouragement: String(input.encouragement || '').slice(0, 600),
    solution: String(input.solution || '').slice(0, 600),
    result: String(input.result || '').slice(0, 600),
  };
}

export function createCareerChallenge(input) {
  const goalId = String(input?.goalId || '').trim();
  if (!goalId || !getDb().careerGoals.some((g) => g.id === goalId)) throw new Error('请选择有效的目标');
  const date = String(input?.date || '').trim();
  if (!isValidDate(date)) throw new Error('请选择挑战发生的日期');
  const challenge = String(input?.challenge || '').trim();
  if (!challenge) throw new Error('请填写遇到的挑战');
  return insert('careerChallenges', { goalId, date, ...challengeTextFields(input) }, 'ch');
}

export function editCareerChallenge(id, patch) {
  const row = getDb().careerChallenges.find((c) => c.id === id);
  if (!row) throw new Error('挑战记录不存在');
  const next = {};
  if (patch.goalId !== undefined) {
    const goalId = String(patch.goalId).trim();
    if (!goalId || !getDb().careerGoals.some((g) => g.id === goalId)) throw new Error('请选择有效的目标');
    next.goalId = goalId;
  }
  if (patch.date !== undefined) {
    if (!isValidDate(patch.date)) throw new Error('日期无效');
    next.date = patch.date;
  }
  if (patch.challenge !== undefined) {
    const challenge = String(patch.challenge).trim();
    if (!challenge) throw new Error('请填写遇到的挑战');
    next.challenge = challenge.slice(0, 600);
  }
  if (patch.mood !== undefined) {
    const mood = String(patch.mood).trim();
    next.mood = MOOD_KEYS.has(mood) ? mood : '';
  }
  for (const key of ['encouragement', 'solution', 'result']) {
    if (patch[key] !== undefined) next[key] = String(patch[key]).slice(0, 600);
  }
  return update('careerChallenges', id, next);
}

export function deleteCareerChallenge(id) {
  return remove('careerChallenges', id);
}

export function setResume(file, name) {
  const db = getDb();
  db.careerProfile = { ...db.careerProfile, resumeFile: file, resumeName: name, resumeAt: new Date().toISOString() };
  save();
  return { ...db.careerProfile };
}

export function setCareerAvatar(file) {
  const db = getDb();
  db.careerProfile = { ...db.careerProfile, avatarFile: file };
  save();
  return { ...db.careerProfile };
}

export function clearCareerAvatar() {
  const db = getDb();
  db.careerProfile = { ...db.careerProfile, avatarFile: null };
  save();
  return { ...db.careerProfile };
}
