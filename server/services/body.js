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

/** 体型判定：女性按腰臀与胸腰差分型；男性按腰臀比（WHO 0.90 线）与 V 型轮廓分型 */
export function classifyShape(bust, waist, hip, whr, gender = '') {
  if (!bust || !waist || !hip) return { key: 'unknown', label: '数据待完善', detail: '补全胸围、腰围、臀围后生成体型判断。' };
  const bw = bust / waist;
  const hw = hip / waist;
  const diff = hip - bust;
  if (gender === 'male') {
    if (whr >= 0.9) return { key: 'apple', label: '苹果型', detail: '腰腹堆积明显（中心性肥胖风险），建议有氧与核心训练，把腰臀比降到 0.90 以内。' };
    if (bw >= 1.25) return { key: 'inverted', label: '倒三角', detail: '肩胸明显宽于腰，V 型轮廓基础好；保持胸背训练，注意腰腹状态。' };
    if (hw >= 1.22) return { key: 'pear', label: '梨型', detail: '脂肪更偏臀腿分布，可用下肢训练与整体减脂平衡比例。' };
    return { key: 'straight', label: '直筒型', detail: '胸腰臀差距较小，可通过力量训练强化胸肩宽度与腰线。' };
  }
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
  const gender = profile.gender === 'male' ? 'male' : 'female';
  const shape = classifyShape(merged.bust, merged.waist, merged.hip, whr, gender);
  const range = { min: round(18.5 * m2), max: round(22.9 * m2) };
  const shapeSnapshot = shape.key === 'unknown' ? null : shape;

  // 比例评分与腰臀比健康线按性别取参考：男性 WHO 高风险线 0.90，女性 0.80
  const ideals = gender === 'male'
    ? { bust: [0.56, 0.05, 1, 0.5], waist: [0.45, 0.07, 1, 0.3], hip: [0.54, 0.06, 1, 0.5], whr: [0.85, 0.09, 1, 0.6], bmi: [22, 3.5, 0.6, 0.6] }
    : { bust: [0.535, 0.05, 1, 0.5], waist: [0.405, 0.08, 1, 0.3], hip: [0.56, 0.06, 1, 0.5], whr: [0.73, 0.1, 1, 0.6], bmi: [20.5, 3.5, 0.6, 0.6] };
  const whrLine = gender === 'male' ? 0.9 : 0.8;

  const axes = height
    ? [
        { key: 'bust', label: '胸围比例', actual: merged.bust / height, ideal: ideals.bust[0], score: axisScore(merged.bust / height, ...ideals.bust) },
        { key: 'waist', label: '腰围比例', actual: merged.waist / height, ideal: ideals.waist[0], score: axisScore(merged.waist / height, ...ideals.waist) },
        { key: 'hip', label: '臀围比例', actual: merged.hip / height, ideal: ideals.hip[0], score: axisScore(merged.hip / height, ...ideals.hip) },
        { key: 'whr', label: '腰臀比', actual: whr, ideal: ideals.whr[0], score: axisScore(whr, ...ideals.whr) },
        { key: 'bmi', label: '体重指数', actual: bmi, ideal: ideals.bmi[0], score: axisScore(bmi, ...ideals.bmi) },
      ].map((a) => ({ ...a, actual: round(a.actual, 2), score: Math.round(a.score) }))
    : [];

  const first = metrics[0] || null;
  const weightChange = first && merged.weight ? round(merged.weight - Number(first.weight)) : 0;
  const waistChange = first && merged.waist ? round(merged.waist - Number(first.waist)) : 0;
  const overallScore = axes.length ? Math.round(axes.reduce((acc, a) => acc + a.score, 0) / axes.length) : 0;

  const evaluation = [
    `${shape.label}${shape.key === 'unknown' ? '' : '，'}`,
    height ? `BMI ${round(bmi, 1)}（正常区间 ${range.min}–${range.max}kg）` : '',
    whr ? `腰臀比 ${round(whr, 2)}${whr <= whrLine ? '，处于健康范围' : `，略高于健康参考线 ${whrLine.toFixed(2)}`}` : '',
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
    whrLine,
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
