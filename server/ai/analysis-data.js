import { todayISO } from '../store.js';
import { financeOverview } from '../services/finance.js';
import { bodySummary } from '../services/body.js';
import { fitnessOverview } from '../services/fitness.js';
import { healthSummary } from '../services/health.js';
import { hobbiesOverview } from '../services/hobbies.js';
import { diaryOverview } from '../services/diary.js';
import { mediaOverview } from '../services/media.js';
import { tripsOverview } from '../services/trips.js';
import { careerOverview } from '../services/career.js';

const fact = (id, label, value) => ({ id, label, value: String(value) });
const yuan = value => `¥${Number(value).toLocaleString('zh-CN', { maximumFractionDigits: 2 })}`;
const signed = value => `${value > 0 ? '+' : ''}${value}`;
const short = value => String(value || '').trim().slice(0, 32);

function finance() {
  const { month, totals, budget, current, series } = financeOverview();
  const previous = series.at(-2);
  const hasSpent = Boolean(current?.hasData);
  const ratio = budget.dailyPct;
  const withEstimate = (ledger) => `${yuan(ledger.spent)}${ledger.estimated ? '（估算）' : ''}`;
  const budgetFact = ratio === null
    ? [
        hasSpent ? `日常消费 ${yuan(budget.dailySpent)}` : '',
        '未设置有效日常预算',
        budget.rent > 0 ? `房租固定 ${yuan(budget.rent)}` : '未设置房租',
      ].filter(Boolean).join('，')
    : `日常预算 ${yuan(budget.daily)}，已用 ${yuan(budget.dailySpent)}（${Math.round(ratio * 100)}%），剩余 ${yuan(Math.max(0, budget.dailyRemaining))}；${budget.rent > 0 ? `房租固定 ${yuan(budget.rent)}` : '未设置房租'}`;
  return {
    period: month,
    financeFigures: {
      assets: totals.assets,
      longTerm: totals.longTerm,
      dailyBalance: totals.dailyBalance,
      dailySpent: hasSpent ? totals.dailySpent : null,
      dailyBudget: budget.daily,
      transfersThisMonth: totals.transfersThisMonth,
      rent: budget.rent,
      previousSpent: previous?.hasData ? previous.spent : null,
    },
    facts: [
      fact('cashflow', '本月日常消费', hasSpent
        ? `按余额推算 ${withEstimate(current)}，本月储蓄转入 ${yuan(current.transfers)}（${current.transferCount} 笔）`
        : `余额记录不足，暂无法推算；本月储蓄转入 ${yuan(current.transfers)}（${current.transferCount} 笔）`),
      fact('assets', '账户余额', `总余额 ${yuan(totals.assets)}，储蓄 ${yuan(totals.longTerm)}，日常消费 ${yuan(totals.dailyBalance)}`),
      fact('budget', '日常预算与房租', budgetFact),
      fact('balance', '余额快照区间', hasSpent || current?.baselineDate
        ? `基线 ${current.baselineDate || '缺失'}${current.baselineBalance !== null ? ` ${yuan(current.baselineBalance)}` : ''} 至最新 ${current.endDate || '缺失'}${current.endBalance !== null ? ` ${yuan(current.endBalance)}` : ''}${current.estimated ? '（含估算）' : ''}`
        : '缺少可用的月初与最新余额快照'),
      fact('previous', '上月日常消费', previous?.hasData ? withEstimate(previous) : '暂无数据'),
    ],
    summary: !hasSpent
      ? '本月缺少足够的余额记录，暂无法推算日常消费。'
      : ratio === null
        ? `本月日常消费 ${yuan(current.spent)}${current.estimated ? '（估算）' : ''}。`
        : ratio > 1
          ? `本月日常消费已超过日常预算${current.estimated ? '（估算）' : ''}。`
          : `本月日常消费仍在日常预算内${current.estimated ? '（估算）' : ''}。`,
    limitation: '日常消费由月初基准余额、本月储蓄转入与最新余额推算，不记录消费明细和分类；缺少月初或最新快照时取最近可用记录估算。',
    nextStep: hasSpent
      ? '核对余额快照的日期与转入记录是否完整，缺少月初或月末记录时补记当天余额。'
      : '补充月初和近期的账户余额快照，并登记储蓄到日常消费的转入，以便推算当月消费。',
  };
}

function body() {
  const { latest, metrics } = bodySummary();
  const compare = (key, unit) => {
    const samples = metrics.filter(row => Number(row[key]) > 0);
    return samples.length < 2 ? '有效测量不足两次' :
      `${samples[0].date} 至 ${samples.at(-1).date}，变化 ${signed(Number((samples.at(-1)[key] - samples[0][key]).toFixed(2)))} ${unit}`;
  };
  return {
    period: '已有测量记录',
    facts: [
      fact('measurements', '最新可用测量', `体重 ${latest.weight ? latest.weight + ' kg' : '暂无'}，腰围 ${latest.waist ? latest.waist + ' cm' : '暂无'}`),
      fact('ratios', '比例计算', `BMI ${latest.bmi || '暂无'}，腰臀比 ${latest.whr || '暂无'}`),
      fact('weight', '体重变化', compare('weight', 'kg')),
      fact('waist', '腰围变化', compare('waist', 'cm')),
    ],
    summary: `已有 ${metrics.length} 条测量记录。各项趋势按该项有效测量的首尾值计算。`,
    limitation: '反映的是已录入测量值，测量条件和时间间隔会影响比较。',
    nextStep: '在相近时间和测量条件下持续记录，分别比较体重和腰围。',
  };
}

function fitness() {
  const { stats, weekly, workouts } = fitnessOverview();
  const parts = [...new Set(workouts.slice(0, 20).map(row => row.part).filter(Boolean))];
  return {
    period: '最近四周',
    facts: [
      fact('sessions', '训练频次', `本周 ${stats.thisWeek} 天，近四周平均 ${stats.avgPerWeek} 天/周`),
      fact('weekly', '每周训练天数', weekly.slice(-4).map(row => `${row.week}：${row.sessions} 天`).join('、')),
      fact('parts', '最近训练涉及部位', parts.join('、') || '暂无训练记录'),
    ],
    summary: stats.totalSessions ? `本周已记录 ${stats.thisWeek} 个训练日，近四周平均每周 ${stats.avgPerWeek} 个训练日。` : '还没有训练记录。',
    limitation: '同一天的多个动作合计为一个训练日。本周可能尚未结束。',
    nextStep: '比较完整周的训练频次，再回看各部位在日志中出现的时间。',
  };
}

function health() {
  const { stats, metrics, periodStats, periodsVisible } = healthSummary();
  return {
    period: '已有健康记录',
    facts: [
      fact('episodes', '健康事件', `登记 ${stats.episodeCount} 次，进行中 ${stats.activeCount} 次`),
      fact('metrics', '指标记录', `${metrics.length} 条，按页面规则提示需关注的最新指标类型 ${stats.anomalyCount} 种`),
      fact('checkups', '体检与复查', `登记 ${stats.checkupCount} 次，下一次已登记复查日期 ${stats.nextCheckup?.nextDate || '暂无'}`),
      ...(periodsVisible ? [fact('cycles', '经期记录', `${periodStats.count} 次，已有平均周期 ${periodStats.avgCycle ? periodStats.avgCycle + ' 天' : '暂无'}`)] : []),
    ],
    summary: `已登记 ${stats.episodeCount} 次健康事件和 ${metrics.length} 条指标记录，${stats.activeCount} 次健康事件仍在进行中。`,
    limitation: '仅汇总记录状态和统计覆盖，无法据此判断病因或用药。',
    nextStep: '核对进行中事件和已登记复查日期，及时补充记录的状态。',
  };
}

function hobbies() {
  const { hobbies, stats, logs } = hobbiesOverview();
  const ranked = [...hobbies].sort((a, b) => b.totalMinutes - a.totalMinutes).slice(0, 4);
  return {
    period: '全部已记录活动',
    facts: [
      fact('effort', '累计投入', `${stats.totalHours} 小时，${stats.activeDays} 个活跃日`),
      fact('outputs', '累计产出', `${stats.outputCount} 项`),
      fact('ranking', '记录时间最多的爱好', ranked.map(row => `${short(row.name)} ${row.totalMinutes} 分钟 / ${row.outputCount} 项产出`).join('、') || '暂无爱好'),
    ],
    summary: logs.length ? `已记录 ${stats.totalHours} 小时和 ${stats.outputCount} 项产出。` : '还没有活动时间记录，暂时无法比较投入。',
    limitation: '投入和产出只统计已登记活动，产出数量无法衡量作品质量。',
    nextStep: '回看主要爱好的时间分配，并为接下来的活动设定一个可记录的小产出。',
  };
}

function diary() {
  const { stats } = diaryOverview();
  return {
    period: stats.firstDate ? `${stats.firstDate} 至 ${stats.lastDate}` : '暂无记录',
    facts: [
      fact('frequency', '记录覆盖', `${stats.count} 篇，覆盖 ${stats.activeDays} 天`),
      fact('length', '篇幅', `累计 ${stats.totalChars} 字，平均每篇 ${stats.avgChars} 字`),
      fact('tags', '标签覆盖', `${stats.tagCount} 种标签`),
    ],
    summary: stats.count ? `已有 ${stats.count} 篇日记，写作记录分布在 ${stats.activeDays} 天。` : '还没有日记可供统计。',
    limitation: '只使用篇数、日期、字数和标签数量。',
    nextStep: '用活跃日期回顾记录习惯，给希望持续观察的主题使用一致的标签。',
  };
}

function media() {
  const { stats } = mediaOverview();
  return {
    period: '全部记录及本年',
    facts: [
      fact('library', '记录与完成', `共 ${stats.count} 项，完成 ${stats.doneCount} 项，本年 ${stats.thisYear} 项`),
      fact('ratings', '评分覆盖', `${stats.ratingCount} 项有评分${stats.ratingCount ? '，平均 ' + stats.avgRating + ' 分' : ''}`),
      fact('takeaways', '收获笔记', `${stats.gainCount} 项`),
    ],
    summary: `书影音已有 ${stats.doneCount} 项标记完成，${stats.gainCount} 项记录了收获。`,
    limitation: '平均分只计算已评分条目，完成状态按用户录入统计。',
    nextStep: '回顾已完成条目，为印象最深的一项补充个人收获。',
  };
}

function trips() {
  const { stats } = tripsOverview();
  return {
    period: '全部已记录旅行',
    facts: [
      fact('destinations', '旅行范围', `${stats.count} 次旅行，${stats.places} 个地点，${stats.countries} 个国家或地区`),
      fact('days', '已记录天数', `${stats.days} 天`),
      fact('archive', '附件数量', `${stats.photoCount} 张照片，${stats.videoCount} 个视频`),
    ],
    summary: stats.count ? `已记录 ${stats.count} 次旅行，累计保存 ${stats.photoCount + stats.videoCount} 份旅行影像。` : '还没有旅行记录。',
    limitation: '统计取自已登记行程与附件，未填地点和日期的行程无法提供完整范围。',
    nextStep: '复查缺少地点或日期的行程，再按旅行整理已有照片和视频。',
  };
}

function career() {
  const { goals, stats } = careerOverview();
  const active = goals.filter(goal => goal.status === '进行中');
  const overdue = active.filter(goal => goal.targetDate && goal.targetDate < todayISO());
  return {
    period: '当前职业档案与目标',
    facts: [
      fact('experience', '档案覆盖', `${stats.experienceCount} 段经历，${stats.milestoneCount} 条成果，${stats.skillCount} 项技能`),
      fact('goals', '目标进展', `${stats.goalCount} 个目标，已达成 ${stats.achievedGoals} 个，平均进度 ${stats.avgGoalProgress}%`),
      fact('deadlines', '目标期限', `${overdue.length} 个进行中目标已过登记期限`),
    ],
    summary: stats.goalCount ? `已达成 ${stats.achievedGoals} 个目标，${overdue.length} 个未完成目标已过登记期限。` : '职业档案中还没有目标记录。',
    limitation: '进度基于档案中的目标状态，五维智能重评单独依据职业成果和经历。',
    nextStep: overdue.length ? '优先核对已过期限的目标，补齐验收条件或更新当前状态。' : '给当前优先目标补充一项可验证的交付成果。',
  };
}

function careerGoal(id) {
  const { goals } = careerOverview();
  const goal = goals.find(row => row.id === id);
  if (!goal) {
    const error = new Error('找不到该职业目标');
    error.status = 404;
    throw error;
  }
  const due = goal.targetDate || '';
  const overdue = due && due < todayISO() && goal.status === '进行中';
  const strategies = goal.status === '已达成'
    ? { review: '回顾交付成果，记录一项可以复用的方法。', verify: '整理验收材料与反馈，补齐实际完成依据。' }
    : goal.status === '已搁置'
      ? { decide: '复核这个目标是否仍然优先，再决定继续搁置、恢复或调整范围。', blockers: '写清搁置原因，并约定下次复查时间。' }
      : {
          deliverable: '把下一次交付拆成一项可验收的成果，并写明完成标准。',
          feedback: '列出需要验证的内容，安排一次小范围试用并收集反馈。',
          schedule: overdue ? '核对已过期限的原因，再为下一步登记可执行的新期限。' : '把目标拆成近期里程碑，并核对每一步与登记期限是否匹配。',
        };
  return {
    strategies,
    period: '当前目标档案',
    facts: [
      fact('goal', '目标', String(goal.title).slice(0, 100)),
      fact('progress', '档案状态', `${goal.status}，进度 ${goal.progress}%`),
      fact('deadline', '登记期限', due || '未设置'),
      fact('scope', '目标说明', String(goal.detail || '未填写').slice(0, 240)),
    ],
    summary: `此目标当前为「${goal.status}」，登记进度 ${goal.progress}%。${overdue ? '已过登记期限。' : ''}`,
    limitation: '分析使用目标档案与登记进度，暂无法确认未登记的实际成果。',
    nextStep: overdue ? '核对目标仍是否有效，并为下一次交付登记期限。' : '把下一次交付拆成一项具体验收成果。',
  };
}

function overview() {
  const money = finance();
  const training = fitness();
  const interests = hobbies();
  const work = career();
  return {
    period: '各板块当前统计',
    facts: [money.facts[0], money.facts[2], training.facts[0], interests.facts[0], work.facts[1]],
    summary: [money.summary, training.summary, work.summary].join(''),
    limitation: '不同板块的统计窗口不同，见各业务页的分析范围。',
    nextStep: '先选择一个最需要复盘的板块，再查看其中的完整统计依据。',
  };
}

const sections = {
  overview: { label: '生活总览', read: overview },
  finance: { label: '财务', read: finance, keywords: /财务|账目|支出|消费|预算|收支|资产|结余/ },
  body: { label: '身材', read: body, keywords: /身材|体型|体重|腰围|胸围|臀围|BMI/i },
  fitness: { label: '训练', read: fitness, keywords: /训练|健身|锻炼/ },
  health: { label: '健康记录', read: health, keywords: /健康|体检|血压|血糖|经期|复查|指标/ },
  hobbies: { label: '爱好', read: hobbies, keywords: /爱好|兴趣|产出/ },
  diary: { label: '日记', read: diary, keywords: /日记/ },
  media: { label: '书影音', read: media, keywords: /书影音|影音|阅读|书单|电影|评分/ },
  trips: { label: '旅行', read: trips, keywords: /旅行|旅游|行程/ },
  'career-goal': { label: '单项目标', read: careerGoal },
  career: { label: '职业目标', read: career, keywords: /职业|工作经历|求职|职业目标|作品集/ },
};

export function analysisSections(text) {
  return Object.keys(sections).filter(key => sections[key].keywords?.test(text));
}

export function analysisSnapshot(section, subjectId) {
  if (!Object.hasOwn(sections, section)) throw new Error('未知分析板块');
  const { label, read } = sections[section];
  return { section, label, ...read(subjectId) };
}
