import { careerOverview } from './career.js';
import { credentialsOverview } from './credentials.js';
import { diaryOverview } from './diary.js';
import { financeOverview } from './finance.js';
import { bodySummary } from './body.js';
import { fitnessOverview } from './fitness.js';
import { hobbiesOverview } from './hobbies.js';
import { mediaOverview } from './media.js';
import { tripsOverview } from './trips.js';

const clamp = (n, max = 100) => Math.max(0, Math.min(max, Math.round(n)));

const TITLES = [
  { at: 1, name: '启程者', en: 'THE BEGINNER' },
  { at: 3, name: '记录者', en: 'THE CHRONICLER' },
  { at: 5, name: '探索者', en: 'THE EXPLORER' },
  { at: 7, name: '构建者', en: 'THE BUILDER' },
  { at: 9, name: '掌舵者', en: 'THE NAVIGATOR' },
  { at: 11, name: '造物者', en: 'THE CREATOR' },
];

function levelOf(xp) {
  const level = Math.max(1, Math.floor(xp / 100) + 1);
  const base = (level - 1) * 100;
  const title = [...TITLES].reverse().find((t) => level >= t.at) || TITLES[0];
  const next = TITLES.find((t) => t.at > level);
  return {
    level,
    title: title.name,
    en: title.en,
    xp,
    base,
    next: (level) * 100,
    progress: Math.round(((xp - base) / 100) * 100),
    nextTitle: next ? next.name : null,
  };
}

function badge(key, name, desc, current, target, tone) {
  return { key, name, desc, current: Math.round(current * 10) / 10, target, unlocked: current >= target, pct: Math.min(100, Math.round((current / target) * 100)), tone };
}

export function rpgOverview(summaries = {}) {
  const diary = summaries.diary ?? diaryOverview();
  const career = summaries.career ?? careerOverview();
  const hobby = summaries.hobby ?? hobbiesOverview();
  const fitness = summaries.fitness ?? fitnessOverview();
  const body = summaries.body ?? bodySummary();
  const finance = summaries.finance ?? financeOverview();
  const media = summaries.media ?? mediaOverview();
  const trips = summaries.trips ?? tripsOverview();
  const credentials = summaries.credentials ?? credentialsOverview();

  const diaryTags = diary.tags.length;
  const reflectionChars = diary.stats.totalChars;
  const mediaGain = media.stats.gainCount;

  const attributes = [
    {
      key: 'mind',
      label: '心智',
      en: 'MIND',
      icon: 'spark',
      value: clamp(Math.min(45, diary.stats.count * 2.2) + Math.min(15, diaryTags * 2) + Math.min(20, reflectionChars / 500) + Math.min(20, mediaGain * 2)),
      detail: `${diary.stats.count} 篇日记 · ${reflectionChars} 字 · ${diaryTags} 类标签`,
      tone: 'violet',
    },
    {
      key: 'career',
      label: '职业',
      en: 'CAREER',
      icon: 'briefcase',
      value: clamp(
        Math.min(40, career.stats.experienceCount * 10) +
          Math.min(20, career.stats.milestoneCount / 3) +
          Math.min(15, career.stats.skillCount / 2) +
          Math.min(15, career.stats.achievedGoals * 7) +
          Math.min(10, career.stats.companies * 4),
      ),
      detail: `${career.stats.companies} 段职场 · ${career.stats.milestoneCount} 项成果 · ${career.stats.skillCount} 项技能`,
      tone: 'blue',
    },
    {
      key: 'hobby',
      label: '爱好',
      en: 'HOBBY',
      icon: 'palette',
      value: clamp(Math.min(60, hobby.stats.totalHours * 2) + Math.min(22, hobby.stats.outputCount * 4) + Math.min(18, hobby.hobbies.length * 6)),
      detail: `${hobby.stats.totalHours} 小时 · ${hobby.stats.outputCount} 件产出 · ${hobby.hobbies.length} 个爱好`,
      tone: 'gold',
    },
    {
      key: 'body',
      label: '体能',
      en: 'BODY',
      icon: 'dumbbell',
      value: clamp(
        Math.min(40, fitness.stats.totalSessions * 1.4) +
          Math.min(15, fitness.stats.streak * 5) +
          Math.min(20, fitness.stats.avgPerWeek * 4) +
          Math.min(10, body.metrics.length * 2) +
          Math.min(15, body.overallScore * 0.15),
      ),
      detail: `${fitness.stats.totalSessions} 次训练 · 连续 ${fitness.stats.streak} 周 · 体型 ${body.shape.label}`,
      tone: 'emerald',
    },
    {
      key: 'wealth',
      label: '财商',
      en: 'WEALTH',
      icon: 'wallet',
      value: clamp(
        Math.min(50, finance.totals.assets / 2000) +
          Math.min(20, finance.accounts.length * 20) +
          Math.min(15, finance.budget.hasDailyData ? 15 : 0) +
          Math.min(15, finance.transfers.length ? 15 : 0),
      ),
      detail: `总余额 ¥${Math.round(finance.totals.assets).toLocaleString('zh-CN')} · 储蓄 ¥${Math.round(finance.totals.longTerm).toLocaleString('zh-CN')} · 日常余额 ¥${Math.round(finance.totals.dailyBalance).toLocaleString('zh-CN')}`,
      tone: 'gold',
    },
    {
      key: 'world',
      label: '阅历',
      en: 'WORLD',
      icon: 'globe',
      value: clamp(
        Math.min(48, trips.stats.count * 10) +
          Math.min(24, trips.stats.countries * 8) +
          Math.min(18, media.stats.doneCount * 1.5) +
          Math.min(10, credentials.stats.count * 2),
      ),
      detail: `${trips.stats.count} 次旅行 · ${trips.stats.countries} 个地区 · ${media.stats.doneCount} 部作品`,
      tone: 'rose',
    },
  ];

  const xp = attributes.reduce((acc, a) => acc + a.value, 0) * 2;
  const level = levelOf(xp);

  const badges = [
    badge('chronicler', '记录者', '累计写下 10 篇日记', diary.stats.count, 10, 'violet'),
    badge('thinker', '思想者', '日记覆盖 5 类标签', diaryTags, 5, 'violet'),
    badge('traveler', '行者', '记录 3 次旅行', trips.stats.count, 3, 'rose'),
    badge('global', '环球', '足迹覆盖 3 个地区', trips.stats.countries, 3, 'rose'),
    badge('polymath', '博览', '看完 10 部书籍 / 影音', media.stats.doneCount, 10, 'blue'),
    badge('maker', '手艺', '爱好累计投入 50 小时', hobby.stats.totalHours, 50, 'gold'),
    badge('disciplined', '自律', '连续训练 4 周', fitness.stats.streak, 4, 'emerald'),
    badge('iron', '铁人', '累计训练 60 次', fitness.stats.totalSessions, 60, 'emerald'),
    badge('operator', '操盘手', '职场成果累计 10 项', career.stats.milestoneCount, 10, 'blue'),
    badge('goal', '达成', '完成 1 个职业目标', career.stats.achievedGoals, 1, 'gold'),
    badge('certified', '证书墙', '归档 3 份证件', credentials.stats.count, 3, 'violet'),
  ].sort((a, b) => Number(b.unlocked) - Number(a.unlocked) || b.pct - a.pct);

  const weakest = [...attributes].sort((a, b) => a.value - b.value).slice(0, 3);
  const guidance = weakest.map((a) => {
    const map = {
      mind: { title: '把经历变成文字', detail: '心智当前最薄。每周写 2 篇日记，哪怕 200 字，三个月后你会拥有一份可回看的自我档案。', prompt: '写日记' },
      career: { title: '沉淀可复用的成果', detail: '把做过的事写成“背景—动作—结果”，补一条量化指标；再设一个 90 天目标。', prompt: '补职业成果' },
      hobby: { title: '给爱好固定时段', detail: '爱好分低多数不是没兴趣，而是没排期。固定每周两段 60 分钟，并记录产出。', prompt: '记录爱好' },
      body: { title: '先稳住频率', detail: '比强度更重要的是频率。本周先完成 2 次训练，把连续周数拉起来。', prompt: '记录训练' },
      wealth: { title: '完善余额台账', detail: '先补记月初与最新余额，再记录每月储蓄转入日常，方便推算消费与预算。', prompt: '更新余额' },
      world: { title: '增加新的地理坐标', detail: '每季度安排一次短途旅行，哪怕同城周边，也给地图添一个点。', prompt: '记录旅行' },
    };
    return { key: a.key, label: a.label, value: a.value, tone: a.tone, ...map[a.key] };
  });

  const year = String(new Date().getFullYear());
  const yearStart = `${year}-01-01`;
  const yearDiaries = diary.diaries.filter((d) => d.date >= yearStart);
  const yearTrips = trips.trips.filter((t) => (t.startDate || '') >= yearStart);
  const yearMedia = media.items.filter((m) => (m.finishedAt || '') >= yearStart);
  const yearWorkouts = fitness.workouts.filter((w) => w.date >= yearStart);

  const yearReport = {
    year,
    attributes: attributes.map((a) => ({ key: a.key, label: a.label, value: a.value, tone: a.tone })),
    stats: [
      { label: '日记', value: yearDiaries.length, unit: '篇' },
      { label: '旅行', value: yearTrips.length, unit: '次' },
      { label: '阅读 / 影音', value: yearMedia.length, unit: '部' },
      { label: '训练', value: yearWorkouts.length, unit: '次' },
      { label: '总余额', value: Math.round(finance.totals.assets), unit: '元' },
      { label: '储蓄余额', value: Math.round(finance.totals.longTerm), unit: '元' },
    ],
    narrative: [
      `这一年你写下 ${yearDiaries.length} 篇日记，合计 ${yearDiaries.reduce((a, d) => a + String(d.content || '').replace(/\s/g, '').length, 0)} 字。文字是你把混沌变成秩序的方式。`,
      `职业上完成了 ${career.stats.experienceCount} 段经历的沉淀，累计 ${career.stats.milestoneCount} 项成果；目标平均推进到 ${career.stats.avgGoalProgress}%。`,
      `生活半径:${yearTrips.length} 次旅行、${yearMedia.length} 部作品、${yearWorkouts.length} 次训练。你在用行动扩展自己的世界。`,
    ],
    highlights: [
      ...career.experiences.slice(0, 2).map((e) => ({ date: e.start || '', title: `${e.company} · ${e.role}`, kind: '职业' })),
      ...yearDiaries.slice(0, 2).map((d) => ({ date: d.date, title: d.title, kind: '日记' })),
      ...yearTrips.slice(0, 2).map((t) => ({ date: t.startDate || '', title: `${t.place || t.title} · ${t.days} 天`, kind: '旅行' })),
    ].sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 6),
  };

  return { attributes, level, badges, guidance, yearReport, unlockedBadges: badges.filter((b) => b.unlocked).length, totalBadges: badges.length };
}
