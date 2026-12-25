/**
 * 测试专用夹具数据（全部为虚构记录）。
 * 所有日期均相对“今天”生成，保证测试数据落在近期。
 */

const pad = (n) => String(n).padStart(2, '0');

function isoDate(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function daysAgo(n) {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - n);
  return d;
}

function dateInMonth(monthOffset, day) {
  const now = new Date();
  now.setHours(12, 0, 0, 0);
  const d = new Date(now.getFullYear(), now.getMonth() - monthOffset, day);
  return d;
}

function monthKey(monthOffset) {
  const d = dateInMonth(monthOffset, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

let seq = 0;
const makeId = (prefix) => `${prefix}_seed${++seq}`;

const EXERCISE_SEED = [
  { part: '背部', name: '高位下拉', weight: 30, unit: 'kg', level: '新手进阶', note: '垂直拉，打造背阔、倒三角' },
  { part: '背部', name: '坐姿器械划船', weight: 30, unit: 'kg', level: '新手进阶', note: '水平拉，增厚中背、菱形肌' },
  { part: '背部', name: '坐姿后束外展', weight: 20, unit: 'kg', level: '不错·后束不弱', note: '器械版后束训练' },
  { part: '背部', name: '助力引体向上', weight: 85, unit: 'kg 助力', level: '起步档位·待攻坚', note: '目标：逐步降低助力，冲自重引体' },
  { part: '背部', name: '俯身哑铃飞鸟', weight: 5, unit: '单只 kg', level: '后束精细塑形', note: '自由重量练后束，改善圆肩' },
  { part: '臀腿', name: '杠铃臀推', weight: 60, unit: 'kg', level: '进阶水平', note: '臀王牌复合动作，臀部力量亮眼' },
  { part: '臀腿', name: '坐姿髋外展', weight: 95, unit: 'kg', level: '臀中肌力量好', note: '改善假胯宽，臀外侧塑形' },
  { part: '臀腿', name: '坐姿髋内收', weight: 50, unit: 'kg', level: '大腿内侧不错', note: '补齐内侧肌群，髋关节稳定' },
  { part: '臀腿', name: '俯卧单腿腿弯举', weight: 5, unit: 'kg', level: '腘绳肌孤立塑形', note: '单侧腘绳肌训练，平衡左右腿' },
  { part: '胸部', name: '哑铃卧推', weight: 12.5, unit: '单只 kg', level: '训练有素·胸力量扎实', note: '上肢推，推拉体系核心复合动作' },
];

export function buildSeedData() {
  seq = 0;
  const now = new Date();
  now.setHours(12, 0, 0, 0);
  const today = isoDate(now);

  const accounts = [
    { id: makeId('acc'), name: '储蓄', bucket: 'savings', openingBalance: 30000, target: 200000, note: '长期积累与安全感' },
    { id: makeId('acc'), name: '日常消费', bucket: 'daily', openingBalance: 3000, target: 50000, note: '吃穿行用，按月流转' },
  ];
  const accId = (name) => accounts.find((a) => a.name === name).id;

  // 余额台账：两账户的月初/月末（当月为今天）余额快照 + 每月储蓄转入日常的极简记录
  const balanceSnapshots = [];
  const transfers = [];
  const pushSnapshot = (accountName, dateObj, balance, note) => {
    const date = isoDate(dateObj);
    if (date > today) return;
    const accountId = accId(accountName);
    if (balanceSnapshots.some((row) => row.accountId === accountId && row.date === date)) return;
    balanceSnapshots.push({
      id: makeId('bal'),
      accountId,
      date,
      balance: Math.round(Math.max(0, balance) * 100) / 100,
      note,
      source: 'seed',
      createdAt: new Date().toISOString(),
    });
  };
  const dateAt = (offset, day) => {
    const base = dateInMonth(offset, 1);
    return new Date(base.getFullYear(), base.getMonth(), day, 12);
  };
  const currentMonth = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  let savings = 30000;
  let daily = 3000;
  for (let offset = 5; offset >= 0; offset--) {
    const first = dateInMonth(offset, 1);
    const month = `${first.getFullYear()}-${pad(first.getMonth() + 1)}`;
    const isCurrent = month === currentMonth;
    const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const monthSpend = 5000 + (offset % 3) * 350;
    const transferred = !isCurrent || now.getDate() > 1;

    pushSnapshot('储蓄', first, savings, '月初余额');
    pushSnapshot('日常消费', first, daily, '月初余额');
    if (transferred) {
      transfers.push({
        id: makeId('trf'),
        date: isoDate(first),
        amount: 10000,
        note: '月度储蓄转入',
        source: 'seed',
        createdAt: new Date().toISOString(),
      });
    }

    const spent = isCurrent ? Math.round(monthSpend * Math.min(1, now.getDate() / days)) : monthSpend;
    const savingsEnd = savings + 20000 - (transferred ? 10000 : 0);
    const dailyEnd = daily + (transferred ? 10000 : 0) - spent;
    if (isCurrent) {
      if (today !== isoDate(first)) {
        pushSnapshot('储蓄', now, savingsEnd, '当前余额');
        pushSnapshot('日常消费', now, dailyEnd, '当前余额');
      }
    } else {
      const last = dateAt(offset, days);
      pushSnapshot('储蓄', last, savingsEnd, '月末余额');
      pushSnapshot('日常消费', last, dailyEnd, '月末余额');
    }
    savings = savingsEnd;
    daily = dailyEnd;
  }

  // 社保公积金：近 3 个月，按同一缴费基数登记
  const insuranceBase = 10000;
  const insuranceKinds = [
    { kind: 'pension', personal: 0.08, company: 0.16 },
    { kind: 'medical', personal: 0.02, company: 0.095 },
    { kind: 'unemployment', personal: 0.005, company: 0.005 },
    { kind: 'injury', personal: 0, company: 0.004 },
    { kind: 'maternity', personal: 0, company: 0.008 },
    { kind: 'housing', personal: 0.07, company: 0.07 },
  ];
  const insuranceRecords = [];
  for (let offset = 2; offset >= 0; offset--) {
    for (const item of insuranceKinds) {
      insuranceRecords.push({
        id: makeId('ins'),
        kind: item.kind,
        month: monthKey(offset),
        status: 'normal',
        region: '',
        base: insuranceBase,
        personalRatio: item.personal * 100,
        companyRatio: item.company * 100,
        personal: Math.round(insuranceBase * item.personal * 100) / 100,
        company: Math.round(insuranceBase * item.company * 100) / 100,
        note: '',
        createdAt: new Date().toISOString(),
        source: 'seed',
      });
    }
  }

  // 身材数据：近 6 个月，最后一条与档案一致
  const bodySeries = [
    { offset: 5, weight: 70.0, bust: 95, waist: 82, hip: 100, note: '起点' },
    { offset: 4, weight: 69.4, bust: 94.5, waist: 81, hip: 99.8, note: '开始规律训练' },
    { offset: 3, weight: 68.8, bust: 94.2, waist: 80.2, hip: 99.4, note: '围度小幅下降' },
    { offset: 2, weight: 68.4, bust: 94, waist: 79.5, hip: 99.2, note: '腰腹变紧致' },
    { offset: 1, weight: 67.8, bust: 94, waist: 78.6, hip: 99, note: '体重稳定下降' },
    { offset: 0, weight: 67.4, bust: 94, waist: 78, hip: 99, note: '当前状态' },
  ];
  const bodyMetrics = bodySeries.map((m) => ({
    id: makeId('body'),
    date: isoDate(dateInMonth(m.offset, 1)),
    weight: m.weight,
    bust: m.bust,
    waist: m.waist,
    hip: m.hip,
    note: m.note,
    source: 'seed',
  }));

  // 健身动作档案
  const exercises = EXERCISE_SEED.map((e) => ({ id: makeId('ex'), ...e }));

  // 训练记录：近 8 周，每周 3 次
  const workouts = [];
  const parts = ['背部', '臀腿', '胸部'];
  const weightScale = { 背部: 0.9, 臀腿: 1, 胸部: 0.9 };
  let sessionIndex = 0;
  for (let week = 0; week < 8; week++) {
    for (let s = 0; s < 3; s++) {
      const ago = week * 7 + [1, 3, 5][s];
      if (ago > 0) {
        const d = daysAgo(ago);
        const part = parts[sessionIndex % 3];
        const pool = exercises.filter((e) => e.part === part).slice(0, 4);
        for (const ex of pool) {
          workouts.push({
            id: makeId('wo'),
            date: isoDate(d),
            part,
            exercise: ex.name,
            weight: Number((ex.weight * (weightScale[part] || 1)).toFixed(1)),
            unit: ex.unit,
            reps: 10 + (sessionIndex % 3),
            sets: 3 + (sessionIndex % 2),
            note: '',
            source: 'seed',
          });
        }
        sessionIndex++;
      }
    }
  }

  // 爱好
  const hobbies = [
    {
      id: makeId('hb'),
      name: '丙烯画',
      category: '绘画',
      status: '入门',
      startedAt: isoDate(daysAgo(4)),
      note: '刚买好入门工具，从色卡和静物开始',
    },
  ];
  const hobbyLogs = [
    { id: makeId('hlog'), hobbyId: hobbies[0].id, date: isoDate(daysAgo(3)), minutes: 120, output: '12 色色卡一张', note: '熟悉颜料干湿变化', source: 'seed' },
    { id: makeId('hlog'), hobbyId: hobbies[0].id, date: isoDate(daysAgo(1)), minutes: 90, output: '静物速写（苹果）', note: '练习明暗关系', source: 'seed' },
  ];

  return {
    version: 1,
    seededAt: new Date().toISOString(),
    profile: {
      name: '测试用户',
      birthday: '1990-01-01',
      gender: 'female',
      height: 170,
      weight: 67.4,
      bust: 94,
      waist: 78,
      hip: 99,
      updatedAt: today,
    },
    accounts,
    transactions: [],
    balanceSnapshots,
    transfers,
    insuranceRecords,
    bodyMetrics,
    exercises,
    workouts,
    hobbies,
    hobbyLogs,
    settings: {
      provider: 'auto',
      ollamaUrl: 'http://127.0.0.1:11434',
      ollamaModel: '',
      openaiBaseUrl: 'https://api.openai.com/v1',
      openaiKey: '',
      openaiModel: 'gpt-4o-mini',
      budgets: { daily: 6000, rent: 2000 },
    },
    chat: [
      {
        id: makeId('msg'),
        role: 'assistant',
        at: new Date().toISOString(),
        content:
          '你好，我是你的生活助理。\n可以直接对我说「更新余额：日常消费 3200 元」「从储蓄转入日常 3000 元」「体重 59.6kg」「高位下拉 32kg 3 组 10 次」「画画 1 小时」，我会自动记到对应的账本里；也可以问我「这个月花了多少」「我的身材评价如何」。',
      },
    ],
  };
}

export { EXERCISE_SEED, monthKey };
