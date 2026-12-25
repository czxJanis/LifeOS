import { getDb, insert, list, remove, save, todayISO, update } from '../store.js';
import { isValidDate } from '../lib/dates.js';
import { bodyModelsState } from './body-models.js';
import { exposedProfile } from './profile.js';

const round = (n, p = 1) => Math.round(n * 10 ** p) / 10 ** p;

function latestMetric(metrics) {
  return metrics.reduce((acc, m) => {
    if (!acc) return m;
    if (m.date > acc.date) return m;
    if (m.date === acc.date && (m.createdAt || '') > (acc.createdAt || '')) return m;
    return acc;
  }, null);
}

export function classifyShape(bust, waist, hip, whr) {
  if (!bust || !waist || !hip) return { key: 'unknown', label: '数据待完善', detail: '补全胸围、腰围、臀围后生成体型判断。' };
  const bw = bust / waist;
  const hw = hip / waist;
  const diff = hip - bust;
  if (bw >= 1.2 && hw >= 1.2) {
    if (diff >= 8) return { key: 'pear', label: '梨型 · 沙漏底子', detail: '臀围明显大于胸围，腰线清晰；塑形重点是上半身与背部宽度。' };
    if (diff <= -8) return { key: 'inverted', label: '倒三角 · 沙漏底子', detail: '肩背线条突出、臀围相对收敛；可加强臀腿与下肢线条。' };
    return { key: 'hourglass', label: '沙漏型', detail: '胸、腰、臀比例均衡，腰线明显，是较为理想的比例结构。' };
  }
  if (diff >= 8 || hw >= 1.25) return { key: 'pear', label: '梨型', detail: '脂肪更偏向下半身分布，可通过上肢与背部训练平衡视觉比例。' };
  if (bw >= 1.25) return { key: 'inverted', label: '倒三角', detail: '上半身视觉占比更高，臀腿训练有助于平衡整体比例。' };
  if (whr >= 0.8 || waist / bust >= 0.85) return { key: 'apple', label: '苹果型', detail: '腰腹围度偏高，建议把重心放在饮食控制与有氧+核心训练上。' };
  return { key: 'straight', label: '直筒型', detail: '胸腰臀差距较小，可通过力量训练强化腰线与臀线。' };
}

function axisScore(actual, ideal, tolerance, abovePenalty = 1, belowPenalty = 0.35) {
  const diff = actual - ideal;
  if (diff <= 0) {
    return Math.max(35, 100 - (Math.abs(diff) / tolerance) * 100 * belowPenalty);
  }
  return Math.max(0, 100 - (diff / tolerance) * 100 * abovePenalty);
}

export function bodySummary() {
  const db = getDb();
  const profile = db.profile || {};
  const metrics = list('bodyMetrics').sort((a, b) => (a.date > b.date ? 1 : -1));
  const latest = latestMetric(metrics);
  const lastValue = (key, fallback) => {
    for (let i = metrics.length - 1; i >= 0; i -= 1) {
      const value = Number(metrics[i][key]);
      if (value) return value;
    }
    return Number(fallback) || 0;
  };
  const merged = {
    weight: Number(latest?.weight) || lastValue('weight', profile.weight),
    bust: Number(latest?.bust) || lastValue('bust', profile.bust),
    waist: Number(latest?.waist) || lastValue('waist', profile.waist),
    hip: Number(latest?.hip) || lastValue('hip', profile.hip),
    height: Number(profile.height) || 0,
  };
  const height = merged.height;
  const m2 = (height / 100) ** 2;
  const bmi = m2 ? merged.weight / m2 : 0;
  const whr = merged.hip ? merged.waist / merged.hip : 0;
  const shape = classifyShape(merged.bust, merged.waist, merged.hip, whr);
  const range = { min: round(18.5 * m2), max: round(22.9 * m2) };
  const shapeSnapshot = shape.key === 'unknown' ? null : shape;

  const axes = height
    ? [
        { key: 'bust', label: '胸围比例', actual: merged.bust / height, ideal: 0.535, score: axisScore(merged.bust / height, 0.535, 0.05, 1, 0.5) },
        { key: 'waist', label: '腰围比例', actual: merged.waist / height, ideal: 0.405, score: axisScore(merged.waist / height, 0.405, 0.08, 1, 0.3) },
        { key: 'hip', label: '臀围比例', actual: merged.hip / height, ideal: 0.56, score: axisScore(merged.hip / height, 0.56, 0.06, 1, 0.5) },
        { key: 'whr', label: '腰臀比', actual: whr, ideal: 0.73, score: axisScore(whr, 0.73, 0.1, 1, 0.6) },
        { key: 'bmi', label: '体重指数', actual: bmi, ideal: 20.5, score: axisScore(bmi, 20.5, 3.5, 0.6, 0.6) },
      ].map((a) => ({ ...a, actual: round(a.actual, 2), score: Math.round(a.score) }))
    : [];

  const first = metrics[0] || null;
  const weightChange = first && merged.weight ? round(merged.weight - Number(first.weight)) : 0;
  const waistChange = first && merged.waist ? round(merged.waist - Number(first.waist)) : 0;
  const overallScore = axes.length ? Math.round(axes.reduce((acc, a) => acc + a.score, 0) / axes.length) : 0;

  const evaluation = [
    `${shape.label}${shape.key === 'unknown' ? '' : '，'}`,
    height ? `BMI ${round(bmi, 1)}（正常区间 ${range.min}–${range.max}kg）` : '',
    whr ? `腰臀比 ${round(whr, 2)}${whr <= 0.8 ? '，处于健康范围' : '，略高于健康参考线 0.80'}` : '',
    metrics.length > 1 ? `近 ${metrics.length} 次记录中体重 ${weightChange === 0 ? '保持稳定' : `${weightChange > 0 ? '+' : ''}${weightChange} kg`}、腰围 ${waistChange === 0 ? '保持稳定' : `${waistChange > 0 ? '+' : ''}${waistChange} cm`}。` : '',
    shape.key === 'unknown' ? '' : shape.detail,
  ]
    .filter(Boolean)
    .join(' ');

  const trend = metrics.map((m) => ({
    date: m.date,
    weight: Number(m.weight) || 0,
    bust: Number(m.bust) || 0,
    waist: Number(m.waist) || 0,
    hip: Number(m.hip) || 0,
  }));

  return {
    profile: exposedProfile(),
    models: bodyModelsState(),
    latest: { ...merged, bmi: round(bmi, 1), whr: round(whr, 2), date: latest?.date || todayISO() },
    metrics,
    trend,
    shape: { ...shape, snapshot: shapeSnapshot },
    axes,
    overallScore,
    idealWeight: range,
    evaluation,
    changes: { weight: weightChange, waist: waistChange, count: metrics.length },
  };
}

export function addBodyMetric(input) {
  const weight = Number(input.weight) || 0;
  const bust = Number(input.bust) || 0;
  const waist = Number(input.waist) || 0;
  const hip = Number(input.hip) || 0;
  if (!weight && !bust && !waist && !hip) throw new Error('至少填写一项身体数据');
  const date = isValidDate(input.date) ? input.date : todayISO();
  const record = insert(
    'bodyMetrics',
    {
      date,
      weight,
      bust,
      waist,
      hip,
      note: (input.note || '').slice(0, 120),
      source: input.source || 'manual',
    },
    'body',
  );

  const db = getDb();
  const profile = { ...db.profile };
  for (const [field, value] of Object.entries({ weight, bust, waist, hip })) {
    if (!value) continue;
    if (input.source === 'mobile' && db.bodyMetrics.some(row => row[field] > 0 && row.date > date)) continue;
    profile[field] = value;
  }
  profile.updatedAt = todayISO();
  db.profile = profile;
  save();
  return record;
}

export function updateProfile(patch) {
  const db = getDb();
  const next = { ...db.profile };
  for (const key of ['name', 'gender', 'height', 'weight', 'bust', 'waist', 'hip']) {
    if (patch[key] !== undefined) {
      if (key === 'gender') next.gender = ['male', 'female', ''].includes(patch[key]) ? patch[key] : '';
      else next[key] = key === 'name' ? patch[key] : Number(patch[key]) || 0;
    }
  }
  if (patch.birthday !== undefined) {
    const v = String(patch.birthday || '').trim();
    next.birthday = v === '' ? '' : (isValidDate(v) ? v : next.birthday);
  }
  // 年龄完全由生日推算，不再持久化 age；清除历史残留字段
  delete next.age;
  next.updatedAt = todayISO();
  db.profile = next;
  save();
  return exposedProfile(next);
}

export function editBodyMetric(id, patch) {
  return update('bodyMetrics', id, {
    ...(patch.date !== undefined && isValidDate(patch.date) ? { date: patch.date } : {}),
    ...(patch.weight !== undefined ? { weight: Number(patch.weight) || 0 } : {}),
    ...(patch.bust !== undefined ? { bust: Number(patch.bust) || 0 } : {}),
    ...(patch.waist !== undefined ? { waist: Number(patch.waist) || 0 } : {}),
    ...(patch.hip !== undefined ? { hip: Number(patch.hip) || 0 } : {}),
    ...(patch.note !== undefined ? { note: patch.note } : {}),
  });
}

export function deleteBodyMetric(id) {
  return remove('bodyMetrics', id);
}
