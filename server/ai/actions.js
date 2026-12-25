import { BUSINESS_ACTION_TYPES, businessActionCollection, executeBusinessAction } from './business-actions.js';
import { isValidDate } from '../lib/dates.js';
import { getDb, save, todayISO, uid } from '../store.js';
import { addBodyMetric, deleteBodyMetric, editBodyMetric } from '../services/body.js';
import {
  ACCOUNT_BUCKETS,
  createSnapshot,
  createTransaction,
  createTransfer,
  deleteSnapshot,
  deleteTransaction,
  deleteTransfer,
  editSnapshot,
  editTransaction,
  editTransfer,
} from '../services/finance.js';
import { createExercise, createWorkout, deleteExercise, deleteWorkout, editWorkout } from '../services/fitness.js';
import { createHobby, createHobbyLog, deleteHobby, deleteHobbyLog, editHobbyLog } from '../services/hobbies.js';
import { createDiary, deleteDiary } from '../services/diary.js';
import { createMedia, deleteMedia } from '../services/media.js';
import { createTrip } from '../services/trips.js';
import { createGoal } from '../services/career.js';

export const ACTION_TYPES = {
  ...BUSINESS_ACTION_TYPES,
  add_balance: {
    desc: '更新账户余额（按日期记录余额快照）',
    data: { account: '储蓄|日常消费', balance: '数字', date: 'YYYY-MM-DD', note: '简短说明' },
  },
  add_transfer: {
    desc: '记录从储蓄账户转入日常消费账户',
    data: { amount: '数字', date: 'YYYY-MM-DD', note: '简短说明' },
  },
  update_balance: {
    desc: '修改一条余额快照',
    data: { id: '记录 id', account: '可空，储蓄|日常消费', balance: '数字，可空', date: '可空', note: '可空' },
  },
  delete_balance: { desc: '删除一条余额快照', data: { id: '记录 id' } },
  update_transfer: {
    desc: '修改一条转入记录',
    data: { id: '记录 id', amount: '数字，可空', date: '可空', note: '可空' },
  },
  delete_transfer: { desc: '删除一条转入记录', data: { id: '记录 id' } },
  add_transaction: {
    desc: '记录一笔收入或支出（旧版流水，仅作兼容）',
    data: { type: 'expense|income', amount: '数字', category: '餐饮/交通/购物/娱乐/生活/住房/健康/学习/数码/爱好/其他', note: '简短说明', date: 'YYYY-MM-DD', account: '可选账户名' },
  },
  add_body_metric: {
    desc: '记录身体围度/体重',
    data: { date: 'YYYY-MM-DD', weight: 'kg', bust: 'cm', waist: 'cm', hip: 'cm' },
  },
  add_workout: {
    desc: '记录一次健身动作',
    data: { date: 'YYYY-MM-DD', part: '背部/臀腿/胸部/肩部/手臂/核心/有氧/全身', exercise: '动作名', weight: '数字', unit: 'kg', reps: '次数', sets: '组数' },
  },
  add_hobby_log: {
    desc: '记录爱好投入',
    data: { date: 'YYYY-MM-DD', hobby: '爱好名称', minutes: '分钟数', cost: '花费金额，可空', output: '产出，可空', note: '备注，可空' },
  },
  add_hobby: {
    desc: '新增一个爱好',
    data: { name: '爱好名称', category: '绘画/音乐/运动/阅读/手工/其他', status: '入门/进阶/熟练', note: '备注' },
  },
  add_exercise: {
    desc: '新增健身动作档案',
    data: { part: '部位', name: '动作名', weight: '数字', unit: 'kg', level: '水平', note: '说明', defaultSets: '打卡默认组数，可空', defaultReps: '打卡默认次数，可空' },
  },
  add_diary: {
    desc: '写一篇日记',
    data: { title: '标题', date: 'YYYY-MM-DD', content: '正文', tags: '数组，事件/心智/情绪/关系/职业/成长/家庭/阅读/旅行/健康/财务' },
  },
  add_media: {
    desc: '记录书籍 / 电影 / 剧集',
    data: { kind: 'book|movie|series|music', title: '名称', creator: '作者/导演', status: '读完/看完', rating: '1-5', review: '评价', gain: '收获', finishedAt: 'YYYY-MM-DD' },
  },
  add_trip: {
    desc: '记录一次旅行',
    data: { title: '旅行名', place: '地点', region: '国家/地区', lat: '纬度', lng: '经度', startDate: 'YYYY-MM-DD', endDate: 'YYYY-MM-DD', highlights: '见闻', gain: '收获' },
  },
  add_career_goal: {
    desc: '新增一个职业目标',
    data: { title: '目标', horizon: '短期/中期/长期', category: '职业', detail: '说明', progress: '0-100', targetDate: 'YYYY-MM-DD' },
  },
  update_transaction: { desc: '修改一笔账目', data: { id: '记录 id', amount: '数字，可空', category: '可空', note: '可空', date: '可空' } },
  delete_transaction: { desc: '删除一笔账目', data: { id: '记录 id' } },
  update_body_metric: { desc: '修改一条身材记录', data: { id: '记录 id', weight: '可空', bust: '可空', waist: '可空', hip: '可空' } },
  delete_body_metric: { desc: '删除一条身材记录', data: { id: '记录 id' } },
  update_workout: { desc: '修改一次训练', data: { id: '记录 id', weight: '可空', reps: '可空', sets: '可空' } },
  delete_workout: { desc: '删除一次训练', data: { id: '记录 id' } },
  update_hobby_log: { desc: '修改一条爱好记录', data: { id: '记录 id', minutes: '可空', cost: '可空', output: '可空' } },
  delete_hobby_log: { desc: '删除一条爱好记录', data: { id: '记录 id' } },
  delete_diary: { desc: '删除一篇日记', data: { id: '记录 id 或标题' } },
  delete_media: { desc: '删除一条影音记录', data: { id: '记录 id 或名称' } },
  delete_hobby: { desc: '删除一个爱好', data: { id: '爱好 id 或名称' } },
  delete_exercise: { desc: '删除一个动作档案', data: { id: '动作 id 或名称' } },
  remember: { desc: '长期记住一件事', data: { text: '要记住的内容' } },
  forget: { desc: '忘掉一条记忆', data: { text: '记忆关键词' } },
};

const ENTITY_LABEL = {
  add_balance: ['balanceSnapshots', '余额'],
  add_transfer: ['transfers', '转入'],
  update_balance: ['balanceSnapshots', '余额'],
  delete_balance: ['balanceSnapshots', '余额'],
  update_transfer: ['transfers', '转入'],
  delete_transfer: ['transfers', '转入'],
  add_transaction: ['transactions', '账目'],
  add_body_metric: ['bodyMetrics', '身材记录'],
  add_workout: ['workouts', '训练记录'],
  add_hobby_log: ['hobbyLogs', '爱好记录'],
  add_hobby: ['hobbies', '爱好'],
  add_exercise: ['exercises', '动作档案'],
  add_diary: ['diaries', '日记'],
  add_media: ['mediaItems', '影音'],
  add_trip: ['trips', '旅行'],
  add_career_goal: ['careerGoals', '职业目标'],
  delete_diary: ['diaries', '日记'],
  delete_media: ['mediaItems', '影音'],
  update_transaction: ['transactions', '账目'],
  delete_transaction: ['transactions', '账目'],
  update_body_metric: ['bodyMetrics', '身材记录'],
  delete_body_metric: ['bodyMetrics', '身材记录'],
  update_workout: ['workouts', '训练记录'],
  delete_workout: ['workouts', '训练记录'],
  update_hobby_log: ['hobbyLogs', '爱好记录'],
  delete_hobby_log: ['hobbyLogs', '爱好记录'],
  delete_hobby: ['hobbies', '爱好'],
  delete_exercise: ['exercises', '动作档案'],
  remember: ['memories', '记忆'],
  forget: ['memories', '记忆'],
};

export const actionCollection = type => ENTITY_LABEL[type]?.[0] || businessActionCollection(type);

function tokenizeKey(key) {
  return key.replace(/[-_]/g, '').toLowerCase();
}

/** 兼容模型输出的多种键名写法，比如 addTransaction / add_expense */
export function normalizeType(raw) {
  if (!raw) return null;
  const key = tokenizeKey(String(raw));
  const map = {
    addbalance: 'add_balance',
    updatebalance: 'update_balance',
    setbalance: 'add_balance',
    recordbalance: 'add_balance',
    changebalance: 'add_balance',
    deletebalance: 'delete_balance',
    removebalance: 'delete_balance',
    addtransfer: 'add_transfer',
    transfer: 'add_transfer',
    recordtransfer: 'add_transfer',
    savingstransfer: 'add_transfer',
    savingstodaily: 'add_transfer',
    updatetransfer: 'update_transfer',
    deletetransfer: 'delete_transfer',
    removetransfer: 'delete_transfer',
    addtransaction: 'add_transaction',
    addtxn: 'add_transaction',
    addexpense: 'add_transaction',
    addincome: 'add_transaction',
    recordexpense: 'add_transaction',
    addbodymetric: 'add_body_metric',
    adbody: 'add_body_metric',
    addbody: 'add_body_metric',
    addworkout: 'add_workout',
    addtraining: 'add_workout',
    addhobbylog: 'add_hobby_log',
    addhobbytime: 'add_hobby_log',
    addhobby: 'add_hobby',
    addexercise: 'add_exercise',
    addlift: 'add_exercise',
    updatetransaction: 'update_transaction',
    edittransaction: 'update_transaction',
    deletetransaction: 'delete_transaction',
    removetransaction: 'delete_transaction',
    deltransaction: 'delete_transaction',
    updatebodymetric: 'update_body_metric',
    deletebodymetric: 'delete_body_metric',
    updateworkout: 'update_workout',
    deleteworkout: 'delete_workout',
    updatehobbylog: 'update_hobby_log',
    deletehobbylog: 'delete_hobby_log',
    deletehobby: 'delete_hobby',
    deleteexercise: 'delete_exercise',
    adddiary: 'add_diary',
    addjournal: 'add_diary',
    writediary: 'add_diary',
    addmedia: 'add_media',
    addmovie: 'add_media',
    addbook: 'add_media',
    addfilm: 'add_media',
    addtrip: 'add_trip',
    addtravel: 'add_trip',
    addcareergoal: 'add_career_goal',
    addgoal: 'add_career_goal',
    deletediary: 'delete_diary',
    deletejournal: 'delete_diary',
    deletedmedia: 'delete_media',
    deletemedia: 'delete_media',
    deletemovie: 'delete_media',
    deletebook: 'delete_media',
    remember: 'remember',
    memorize: 'remember',
    forget: 'forget',
  };
  return map[key] || Object.keys(ACTION_TYPES).find(type => tokenizeKey(type) === key) || null;
}

function findAccount(name, bucket) {
  const accounts = getDb().accounts.filter((account) => ACCOUNT_BUCKETS.includes(account.bucket));
  if (name) {
    const hit = accounts.find((a) => a.name === name || a.name.includes(name));
    if (hit) return hit;
  }
  if (bucket) {
    const hit = accounts.find((a) => a.bucket === bucket);
    if (hit) return hit;
  }
  return accounts.find((a) => a.bucket === 'daily') || accounts[0];
}

export function executeAction(action, { source = 'ai' } = {}) {
  const type = normalizeType(action?.type || action?.action || action?.name);
  if (!type) throw new Error('未知的记录类型');
  const data = action?.data || action?.args || action?.payload || {};
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('写入参数必须为对象');
  const extended = executeBusinessAction(type, data);
  if (extended) return extended;
  const byId = (collection, id) => (getDb()[collection] || []).find((r) => r.id === id);

  if (type === 'add_balance') {
    const balance = Number(data.balance ?? data.amount);
    if (!Number.isFinite(balance) || balance < 0) throw new Error('余额需要为非负数');
    if (data.date !== undefined && !isValidDate(data.date)) throw new Error('日期无效');
    const accounts = getDb().accounts.filter((account) => ACCOUNT_BUCKETS.includes(account.bucket));
    const requested = typeof data.account === 'string' ? data.account.trim() : '';
    let account = null;
    if (requested) {
      account = accounts.find((item) => item.name === requested)
        || accounts.find((item) => item.name.includes(requested) || requested.includes(item.name))
        || null;
      if (!account) throw new Error('没有找到指定的资金账户');
    } else if (data.accountId) {
      account = accounts.find((item) => item.id === data.accountId) || null;
      if (!account) throw new Error('没有找到指定的资金账户');
    } else {
      const bucket = data.bucket === 'savings' ? 'savings' : data.bucket === 'daily' ? 'daily' : null;
      account = accounts.find((item) => item.bucket === (bucket || 'daily')) || accounts[0] || null;
    }
    if (!account) throw new Error('没有找到指定的资金账户');
    const record = createSnapshot({
      accountId: account.id,
      balance,
      date: data.date || todayISO(),
      note: data.note || '',
      source,
    });
    return {
      ok: true, type, entity: ENTITY_LABEL[type][0], label: ENTITY_LABEL[type][1], record,
      summary: `余额更新 · ${account.name} ¥${record.balance}${record.date ? `（${record.date}）` : ''}`,
    };
  }

  if (type === 'add_transfer') {
    const amount = Number(data.amount);
    if (!Number.isFinite(amount) || amount <= 0) throw new Error('转入金额需要为正数');
    if (data.date !== undefined && !isValidDate(data.date)) throw new Error('日期无效');
    const record = createTransfer({
      amount,
      date: data.date || todayISO(),
      note: data.note || '',
      source,
    });
    return {
      ok: true, type, entity: ENTITY_LABEL[type][0], label: ENTITY_LABEL[type][1], record,
      summary: `储蓄转入日常 · ¥${record.amount}${record.date ? `（${record.date}）` : ''}`,
    };
  }

  if (type === 'update_balance') {
    const target = byId('balanceSnapshots', data.id);
    if (!target) throw new Error('没有找到要修改的余额记录');
    const patch = {};
    if (data.balance !== undefined || data.amount !== undefined) {
      const balance = Number(data.balance ?? data.amount);
      if (!Number.isFinite(balance) || balance < 0) throw new Error('余额需要为非负数');
      patch.balance = balance;
    }
    if (data.account !== undefined || data.accountId !== undefined) {
      const requested = typeof data.account === 'string' ? data.account.trim() : '';
      const accounts = getDb().accounts.filter((account) => ACCOUNT_BUCKETS.includes(account.bucket));
      const account = data.accountId
        ? accounts.find((item) => item.id === data.accountId)
        : accounts.find((item) => item.name === requested) || accounts.find((item) => item.name.includes(requested) || requested.includes(item.name));
      if (!account) throw new Error('没有找到指定的资金账户');
      patch.accountId = account.id;
    }
    if (data.date !== undefined) patch.date = data.date;
    if (data.note !== undefined) patch.note = data.note;
    const record = editSnapshot(target.id, patch);
    const account = byId('accounts', record.accountId);
    return {
      ok: true, type, entity: ENTITY_LABEL[type][0], label: ENTITY_LABEL[type][1], record,
      summary: `修改余额 · ${account?.name || '账户'} ¥${record.balance}（${record.date}）`,
    };
  }

  if (type === 'delete_balance') {
    const target = byId('balanceSnapshots', data.id);
    if (!target) throw new Error('没有找到要删除的余额记录');
    deleteSnapshot(target.id);
    return { ok: true, type, entity: ENTITY_LABEL[type][0], label: ENTITY_LABEL[type][1], record: target, summary: `删除余额记录 · ¥${target.balance}（${target.date}）` };
  }

  if (type === 'update_transfer') {
    const target = byId('transfers', data.id);
    if (!target) throw new Error('没有找到要修改的转入记录');
    const patch = {};
    if (data.amount !== undefined) {
      const amount = Number(data.amount);
      if (!Number.isFinite(amount) || amount <= 0) throw new Error('转入金额需要为正数');
      patch.amount = amount;
    }
    if (data.date !== undefined) patch.date = data.date;
    if (data.note !== undefined) patch.note = data.note;
    const record = editTransfer(target.id, patch);
    return { ok: true, type, entity: ENTITY_LABEL[type][0], label: ENTITY_LABEL[type][1], record, summary: `修改转入 · ¥${record.amount}（${record.date}）` };
  }

  if (type === 'delete_transfer') {
    const target = byId('transfers', data.id);
    if (!target) throw new Error('没有找到要删除的转入记录');
    deleteTransfer(target.id);
    return { ok: true, type, entity: ENTITY_LABEL[type][0], label: ENTITY_LABEL[type][1], record: target, summary: `删除转入 · ¥${target.amount}（${target.date}）` };
  }

  if (type === 'add_transaction') {
    const kind = data.type === 'income' ? 'income' : 'expense';
    const amount = Number(data.amount);
    if (!Number.isFinite(amount) || amount <= 0) throw new Error('金额无效');
    const category = data.category || (kind === 'income' ? '工资' : '其他');
    const account = data.accountId ? byId('accounts',data.accountId) : findAccount(data.account, 'daily');
    if (!account || (data.account && !account.name.includes(data.account))) throw new Error('没有找到指定的资金账户');
    const record = createTransaction({
      type: kind,
      amount,
      category,
      note: data.note || '',
      date: data.date || todayISO(),
      accountId: account?.id,
      source,
    });
    return {
      ok: true,
      type,
      entity: ENTITY_LABEL[type][0],
      label: ENTITY_LABEL[type][1],
      record,
      summary: `${kind === 'income' ? '收入' : '支出'} ¥${record.amount} · ${category}${data.note ? `（${data.note}）` : ''}`,
    };
  }

  if (type === 'add_body_metric') {
    for (const key of ['weight','bust','waist','hip']) if (data[key] !== undefined && (!Number.isFinite(Number(data[key])) || Number(data[key]) <= 0)) throw new Error('身体数据必须为正数');
    const record = addBodyMetric({ ...data, source });
    const parts = [
      record.weight ? `体重 ${record.weight}kg` : '',
      record.bust ? `胸围 ${record.bust}cm` : '',
      record.waist ? `腰围 ${record.waist}cm` : '',
      record.hip ? `臀围 ${record.hip}cm` : '',
    ].filter(Boolean);
    if (!parts.length) throw new Error('身体数据无效');
    return {
      ok: true, type, entity: ENTITY_LABEL[type][0], label: ENTITY_LABEL[type][1], record,
      summary: `身体数据 · ${parts.join(' / ')}`,
    };
  }

  if (type === 'add_workout') {
    const record = createWorkout({ ...data, source });
    return {
      ok: true, type, entity: ENTITY_LABEL[type][0], label: ENTITY_LABEL[type][1], record,
      summary: `${record.exercise} · ${record.weight || 0}${record.unit?.replace('kg', '') || ''} ${record.sets}组 × ${record.reps}次`,
    };
  }

  if (type === 'add_hobby_log') {
    const record = createHobbyLog({ ...data, source: 'ai' });
    const hobby = getDb().hobbies.find((h) => h.id === record.hobbyId);
    return {
      ok: true, type, entity: ENTITY_LABEL[type][0], label: ENTITY_LABEL[type][1], record,
      summary: `${hobby?.name || '爱好'} · ${record.minutes} 分钟${record.cost ? ` · ¥${record.cost}` : ''}${record.output ? ` · ${record.output}` : ''}`,
    };
  }

  if (type === 'add_hobby') {
    const record = createHobby(data);
    return { ok: true, type, entity: ENTITY_LABEL[type][0], label: ENTITY_LABEL[type][1], record, summary: `新爱好 · ${record.name}` };
  }

  if (type === 'add_exercise') {
    const record = createExercise(data);
    return { ok: true, type, entity: ENTITY_LABEL[type][0], label: ENTITY_LABEL[type][1], record, summary: `动作档案 · ${record.name}` };
  }

  if (type === 'add_diary') {
    const record = createDiary({ ...data, source });
    return {
      ok: true, type, entity: ENTITY_LABEL[type][0], label: ENTITY_LABEL[type][1], record,
      summary: `日记 · ${record.title}${record.tags?.length ? `（${record.tags.join('/')}）` : ''}`,
    };
  }

  if (type === 'add_media') {
    const record = createMedia(data);
    return {
      ok: true, type, entity: ENTITY_LABEL[type][0], label: ENTITY_LABEL[type][1], record,
      summary: `影音 · ${record.title}${record.rating ? ` ${record.rating} 分` : ''}`,
    };
  }

  if (type === 'add_trip') {
    const record = createTrip(data);
    return {
      ok: true, type, entity: ENTITY_LABEL[type][0], label: ENTITY_LABEL[type][1], record,
      summary: `旅行 · ${record.place || record.title}`,
    };
  }

  if (type === 'add_career_goal') {
    const record = createGoal(data);
    return {
      ok: true, type, entity: ENTITY_LABEL[type][0], label: ENTITY_LABEL[type][1], record,
      summary: `职业目标 · ${record.title}（${record.horizon}）`,
    };
  }

  if (type === 'delete_diary') {
    const target =
      byId('diaries', data.id) ||
      (getDb().diaries || []).find((d) => d.title === data.title || d.title === data.id);
    if (!target) throw new Error('没有找到这篇日记');
    deleteDiary(target.id);
    return { ok: true, type, entity: ENTITY_LABEL[type][0], label: ENTITY_LABEL[type][1], record: target, summary: `删除日记 · ${target.title}` };
  }

  if (type === 'delete_media') {
    const target =
      byId('mediaItems', data.id) ||
      (getDb().mediaItems || []).find((m) => m.title === data.title || m.title === data.id);
    if (!target) throw new Error('没有找到这条影音记录');
    deleteMedia(target.id);
    return { ok: true, type, entity: ENTITY_LABEL[type][0], label: ENTITY_LABEL[type][1], record: target, summary: `删除影音 · ${target.title}` };
  }

  // ---------- 修改 / 删除 ----------

  const resolveTransaction = () => byId('transactions', data.id);

  if (type === 'update_transaction') {
    const target = resolveTransaction();
    if (!target) throw new Error('没有找到要修改的账目');
    const patch = {};
    if (data.amount !== undefined) patch.amount = Number(data.amount);
    if (data.category) patch.category = data.category;
    if (data.note !== undefined) patch.note = data.note;
    if (data.date) patch.date = data.date;
    if (data.type) patch.type = data.type === 'income' ? 'income' : 'expense';
    const record = editTransaction(target.id, patch);
    return { ok: true, type, entity: ENTITY_LABEL[type][0], label: ENTITY_LABEL[type][1], record, summary: `修改账目 · ${record.category} ¥${record.amount}` };
  }

  if (type === 'delete_transaction') {
    const target = resolveTransaction();
    if (!target) throw new Error('没有找到要删除的账目');
    deleteTransaction(target.id);
    return { ok: true, type, entity: ENTITY_LABEL[type][0], label: ENTITY_LABEL[type][1], record: target, summary: `删除账目 · ${target.category} ¥${Math.round(target.amount)}` };
  }

  if (type === 'update_body_metric' || type === 'delete_body_metric') {
    const target = data.id
      ? byId('bodyMetrics', data.id)
      : (getDb().bodyMetrics || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
    if (!target) throw new Error('没有找到身材记录');
    if (type === 'delete_body_metric') {
      deleteBodyMetric(target.id);
      return { ok: true, type, entity: ENTITY_LABEL[type][0], label: ENTITY_LABEL[type][1], record: target, summary: `删除身材记录 · ${target.date}` };
    }
    const patch = {};
    for (const k of ['weight', 'bust', 'waist', 'hip']) if (data[k] !== undefined) patch[k] = Number(data[k]);
    const record = editBodyMetric(target.id, patch);
    return { ok: true, type, entity: ENTITY_LABEL[type][0], label: ENTITY_LABEL[type][1], record, summary: `修改身材记录 · ${record.date}` };
  }

  if (type === 'update_workout' || type === 'delete_workout') {
    const pool = (getDb().workouts || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const target = data.id
      ? byId('workouts', data.id)
      : pool.find((w) => !data.exercise || String(w.exercise).includes(data.exercise));
    if (!target) throw new Error('没有找到训练记录');
    if (type === 'delete_workout') {
      deleteWorkout(target.id);
      return { ok: true, type, entity: ENTITY_LABEL[type][0], label: ENTITY_LABEL[type][1], record: target, summary: `删除训练 · ${target.exercise}` };
    }
    const patch = {};
    for (const k of ['weight', 'reps', 'sets']) if (data[k] !== undefined) patch[k] = Number(data[k]);
    if (data.date) patch.date = data.date;
    const record = editWorkout(target.id, patch);
    return { ok: true, type, entity: ENTITY_LABEL[type][0], label: ENTITY_LABEL[type][1], record, summary: `修改训练 · ${record.exercise}` };
  }

  if (type === 'update_hobby_log' || type === 'delete_hobby_log') {
    const pool = (getDb().hobbyLogs || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const target = data.id ? byId('hobbyLogs', data.id) : pool[0];
    if (!target) throw new Error('没有找到爱好记录');
    if (type === 'delete_hobby_log') {
      deleteHobbyLog(target.id);
      return { ok: true, type, entity: ENTITY_LABEL[type][0], label: ENTITY_LABEL[type][1], record: target, summary: `删除爱好记录 · ${target.date}` };
    }
    const patch = {};
    if (data.minutes !== undefined) patch.minutes = Number(data.minutes);
    if (data.cost !== undefined) patch.cost = Number(data.cost);
    if (data.output !== undefined) patch.output = data.output;
    const record = editHobbyLog(target.id, patch);
    return { ok: true, type, entity: ENTITY_LABEL[type][0], label: ENTITY_LABEL[type][1], record, summary: `修改爱好记录 · ${record.date}` };
  }

  if (type === 'delete_hobby') {
    const target = byId('hobbies', data.id) || (getDb().hobbies || []).find((h) => h.name === data.id || h.name === data.name);
    if (!target) throw new Error('没有找到这个爱好');
    deleteHobby(target.id);
    return { ok: true, type, entity: ENTITY_LABEL[type][0], label: ENTITY_LABEL[type][1], record: target, summary: `删除爱好 · ${target.name}` };
  }

  if (type === 'delete_exercise') {
    const target = byId('exercises', data.id) || (getDb().exercises || []).find((e) => e.name === data.id || e.name === data.name);
    if (!target) throw new Error('没有找到这个动作');
    deleteExercise(target.id);
    return { ok: true, type, entity: ENTITY_LABEL[type][0], label: ENTITY_LABEL[type][1], record: target, summary: `删除动作 · ${target.name}` };
  }

  // ---------- 长期记忆 ----------
  if (type === 'remember') {
    const text = String(data.text || data.content || '').trim();
    if (!text) throw new Error('没有要记住的内容');
    const db = getDb();
    if (!Array.isArray(db.memories)) db.memories = [];
    if (db.memories.some((m) => m.text === text)) throw new Error('这条已经记住了');
    const record = { id: uid('mem'), text, at: new Date().toISOString() };
    db.memories.push(record);
    save();
    return { ok: true, type, entity: ENTITY_LABEL[type][0], label: ENTITY_LABEL[type][1], record, summary: `记住 · ${text}` };
  }

  if (type === 'forget') {
    const keyword = String(data.text || data.keyword || '').trim();
    const db = getDb();
    if (!keyword) throw new Error('请提供要遗忘的记忆关键词');
    const memories = db.memories || [];
    const exact = memories.find(m => m.id === keyword || m.text === keyword);
    const matches = exact ? [exact] : memories.filter(m => m.text.includes(keyword));
    if (!matches.length) throw new Error('没有找到相关记忆');
    if (matches.length > 1) throw new Error('找到多条记忆，请给出更具体的内容');
    db.memories = memories.filter(m => m !== matches[0]);
    save();
    return { ok: true, type, entity: ENTITY_LABEL[type][0], label: ENTITY_LABEL[type][1], record: null, summary: `忘掉 · ${keyword}` };
  }

  throw new Error('未支持的操作');
}

/** 从模型回复里找出 JSON 动作块 */
export function extractActions(text) {
  const actions = [];
  const fence = /```(?:json)?\s*([\s\S]*?)(?:```|$)/gi;
  let match;
  while ((match = fence.exec(text)) !== null) {
    const parsed = tryParse(match[1]);
    if (parsed) actions.push(...asActionList(parsed));
  }
  const tag = /<action>\s*([\s\S]*?)\s*<\/action>/gi;
  while ((match = tag.exec(text)) !== null) {
    const parsed = tryParse(match[1]);
    if (parsed) actions.push(...asActionList(parsed));
  }
  const bare = actions.length ? null : tryParse(text);
  if (bare) actions.push(...asActionList(bare));
  const cleaned = bare ? '' : text
    .replace(fence, '')
    .replace(tag, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { actions, text: cleaned };
}

function tryParse(raw) {
  try {
    return JSON.parse(raw.trim());
  } catch {
    return null;
  }
}

function asActionList(parsed) {
  if (Array.isArray(parsed)) return parsed.flatMap(asActionList);
  if (parsed && typeof parsed === 'object') {
    if (Array.isArray(parsed.actions)) return parsed.actions.flatMap(asActionList);
    if (parsed.type || parsed.action || parsed.name) return [parsed];
  }
  return [];
}
