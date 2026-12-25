import { analysisSections, analysisSnapshot } from './analysis-data.js';
import { planEntries } from './entry-parser.js';
export { parseOfflineActions } from './entry-parser.js';
import { executeBatch } from './execute-batch.js';
import { bodySummary } from '../services/body.js';
import { isValidDate, shiftDate, isoWeekStart } from '../lib/dates.js';
import { todayISO } from '../store.js';
import { financeMonth, financeOverview } from '../services/finance.js';
import { fitnessOverview } from '../services/fitness.js';
import { hobbiesOverview } from '../services/hobbies.js';

const money = (n) => `¥${Number(n).toLocaleString('zh-CN', { maximumFractionDigits: 2 })}`;
const PERIOD_PATTERN = /(\d{4})\s*(?:-|年\s*)(\d{1,2})(?:(?:-(\d{2})|\s*月\s*(\d{1,2})\s*[日号]))?\s*月?|(?<!\d)(\d{1,2})\s*月|上上(?:个)?月|上(?:个)?月|本月|这个月/g;

function monthBoundaries(month) {
  const first = month + '-01';
  if (!isValidDate(first)) return null;
  const [year, index] = month.split('-').map(Number);
  const last = new Date(Date.UTC(year, index, 0)).toISOString().slice(0, 10);
  return { start: first, end: last, label: month };
}

function periodFor(match, today) {
  const [text, year, month, isoDay, cnDay, bareMonth] = match;
  if (year || bareMonth) {
    const key = (year || today.slice(0, 4)) + '-' + (month || bareMonth).padStart(2, '0');
    if (isoDay || cnDay) {
      const day = key + '-' + (isoDay || cnDay).padStart(2, '0');
      return isValidDate(day) ? { start: day, end: day, label: day } : null;
    }
    return monthBoundaries(key);
  }
  const current = today.slice(0, 7);
  const previous = shiftDate(current + '-01', -1).slice(0, 7);
  if (text.startsWith('上上')) return monthBoundaries(shiftDate(previous + '-01', -1).slice(0, 7));
  return monthBoundaries(text.startsWith('上') ? previous : current);
}

function nextMonth(month) {
  return shiftDate(month + '-01', 32).slice(0, 7);
}

function monthsBetween(start, end) {
  const out = [];
  for (let month = start; month <= end && out.length < 36; month = nextMonth(month)) out.push(month);
  return out;
}

export function historicalFinanceAnswer(text) {
  if (!/(花|支出|开销|消费|收入|收支|账[目单]|结余|转入)/.test(text)) return '';
  const tokens = [...text.matchAll(PERIOD_PATTERN)];
  if (!tokens.length) {
    return /去年|(?:过去|最近|近)\s*(?:\d+|[一二两三四五六七八九十]+)\s*个月|上周/.test(text) ? '请指定要查的年月或日期范围，例如 2026-04 至 2026-06。' : '';
  }
  if (tokens.length === 1 && /^(本月|这个月)$/.test(tokens[0][0])) return '';
  if (/(餐饮|交通|购物|娱乐|生活|住房|健康|学习|数码|爱好)\s*(?:支出|消费|花)/.test(text)) {
    return '余额台账只按余额变化推算日常消费，不区分消费分类。请按月份查询消费总额。';
  }
  const today = todayISO();
  const start = periodFor(tokens[0], today);
  const end = tokens.length === 2 ? periodFor(tokens[1], today) : start;
  const span = tokens.length === 2 && /^(?:到|至|~|～|—|–|-)\s*$/.test(text.slice(tokens[0].index + tokens[0][0].length, tokens[1].index).trim());
  if (!start || !end || tokens.length > 2 || (tokens.length === 2 && !span) || start.start > end.end) {
    return '请提供有效的查询日期或范围，例如 2026-04 至 2026-06。';
  }

  const fromMonth = start.start.slice(0, 7);
  const toMonth = end.start.slice(0, 7);
  const months = monthsBetween(fromMonth, toMonth);
  let spent = 0;
  let transfers = 0;
  let counted = 0;
  let estimated = false;
  let invalid = false;
  for (const month of months) {
    const ledger = financeMonth(month);
    if (!ledger) { invalid = true; continue; }
    transfers += ledger.transfers;
    if (!ledger.hasData) continue;
    spent += ledger.spent;
    counted += 1;
    if (ledger.estimated) estimated = true;
  }
  if (invalid || !months.length) return '请提供有效的查询日期或范围，例如 2026-04 至 2026-06。';
  const label = span && fromMonth !== toMonth ? fromMonth + ' 至 ' + toMonth : fromMonth;
  if (!counted) return label + ' 暂无可推算的日常消费（缺少月初与最新余额记录）。';
  const note = estimated ? '（按最近余额估算）' : '';
  return label + ' 日常消费 ' + money(spent) + note + '，储蓄转入 ' + money(transfers) + '。';
}

const pct = (n) => `${Math.round(n * 100)}%`;

function spentText(f) {
  const c = f.current;
  if (!c?.hasData) return '暂无法推算（余额记录不足）';
  return money(c.spent) + (c.estimated ? '（估算）' : '');
}

function financeAnswer(text) {
  const f = financeOverview();
  const t = f.totals;
  const b = f.budget;
  const asksBudget = /(预算|花了|花多少|支出|消费|房租|结余|转入)/.test(text);
  const asksBalance = /(余额|账户|储蓄|资产|存款|多少钱)/.test(text);
  const lines = [];
  if (!asksBudget || (asksBalance && !/(预算|花了|花多少|支出|消费|房租|结余|转入)/.test(text))) {
    lines.push(`当前总余额 ${money(t.assets)}（储蓄 ${money(t.longTerm)}，日常消费 ${money(t.dailyBalance)}）。`);
    lines.push(...f.accounts.map((a) => `· ${a.name} ${money(a.balance)}${a.latestDate ? `（${a.latestDate} 更新）` : '（暂无余额记录）'}`));
    if (!asksBudget) return lines.join('\n');
  }
  const cur = f.current;
  if (cur.hasData) {
    lines.push(`本月（${f.month}）日常消费 ${money(cur.spent)}${cur.estimated ? '（估算）' : ''}，储蓄转入 ${money(cur.transfers)}（${cur.transferCount} 笔）。`);
    if (cur.estimated) {
      lines.push(`基线取 ${cur.baselineDate} 余额 ${money(cur.baselineBalance)}，最新取 ${cur.endDate} 余额 ${money(cur.endBalance)}。`);
    }
  } else {
    lines.push(`本月（${f.month}）余额记录不足，暂时无法推算日常消费；已记录储蓄转入 ${money(cur.transfers)}（${cur.transferCount} 笔）。`);
  }
  const used = b.dailyPct !== null
    ? `已用 ${money(b.dailySpent)}（${pct(b.dailyPct)}），剩余 ${money(Math.max(0, b.dailyRemaining))}`
    : (b.dailySpent === null ? '暂无法统计已用' : `已用 ${money(b.dailySpent)}`);
  const budgetText = b.daily > 0 ? `日常预算 ${money(b.daily)}：${used}` : '尚未设置日常消费预算';
  const rentText = b.rent > 0 ? `房租 ${money(b.rent)}（固定输入）` : '尚未设置房租';
  lines.push(`${budgetText}；${rentText}。`);
  if (b.estimated && b.baselineDate) lines.push(`预算所用余额区间：${b.baselineDate} 至 ${b.endDate}。`);
  return lines.join('\n');
}

function bodyAnswer() {
  const b = bodySummary();
  const l = b.latest;
  if (!b.changes.count) {
    const known = [['体重', l.weight, 'kg'], ['腰围', l.waist, 'cm'], ['胸围', l.bust, 'cm'], ['臀围', l.hip, 'cm']]
      .filter(([, value]) => value > 0).map(([label, value, unit]) => label + ' ' + value + ' ' + unit);
    return '还没有身体测量记录。' + (known.length ? '当前档案中有' + known.join('、') + '。' : '');
  }
  const lowest = b.axes.slice().sort((x, y) => x.score - y.score)[0];
  const lines = [
    `当前 ${l.weight} kg、BMI ${l.bmi}、腰臀比 ${l.whr}，体型判断为「${b.shape.label}」。`,
    b.changes.count > 1
      ? `近 ${b.changes.count} 次记录：体重 ${b.changes.weight > 0 ? '+' : ''}${b.changes.weight} kg，腰围 ${b.changes.waist > 0 ? '+' : ''}${b.changes.waist} cm。`
      : '目前只有一条身体记录，连续记录 3 次以上就能看到趋势。',
    `综合比例评分 ${b.overallScore}/100${lowest ? `，其中「${lowest.label}」是当前最值得关注的一项（${lowest.score} 分）。` : ''}`,
  ];
  return lines.join('\n');
}

function fitnessAnswer() {
  const f = fitnessOverview();
  const strong = f.exercises
    .filter((e) => e.evaluate.ratio > 0 && !e.evaluate.assistance)
    .sort((a, b) => b.evaluate.ratio - a.evaluate.ratio)[0];
  const weak = f.exercises
    .filter((e) => e.evaluate.ratio > 0)
    .sort((a, b) => a.evaluate.ratio - b.evaluate.ratio)[0];
  const today = todayISO();
  const since = shiftDate(isoWeekStart(today), -21);
  const daysByPart = new Map();
  for (const row of f.workouts) {
    if (!row.part || row.date < since || row.date > today) continue;
    if (!daysByPart.has(row.part)) daysByPart.set(row.part, new Set());
    daysByPart.get(row.part).add(row.date);
  }
  const partLine = [...daysByPart].map(([part, days]) => part + ' ' + days.size + ' 天').join('、');
  return [
    `本周已练 ${f.stats.thisWeek} 次，近 4 周平均 ${f.stats.avgPerWeek} 次/周，连续训练约 ${f.stats.streak} 次。`,
    partLine ? `近四周部位分布：${partLine}。` : '近四周没有训练记录。',
    strong ? `力量强项：${strong.name} ${strong.weight}${strong.unit}，约 ${strong.evaluate.ratio}× 自重（${strong.level}）。` : '',
    weak ? `待补齐：${weak.name}，当前水平「${weak.level}」，下一目标 ${weak.evaluate.target}${weak.unit.replace('kg', '') || ''}。` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

function hobbyAnswer() {
  const h = hobbiesOverview();
  if (!h.hobbies.length) return '还没有爱好记录。可以先在爱好页新增爱好，之后对我说「[爱好名] 1 小时」记录投入。';
  const top = h.hobbies[0];
  const parts = h.hobbies.map((x) => `${x.name} ${Math.round(x.totalMinutes / 6) / 10} 小时（${x.outputCount} 个产出）`);
  return [
    `最近专注在${parts.join('、')}，累计投入 ${h.stats.totalHours} 小时。`,
    `${top.name}共 ${top.sessions} 次、${top.outputCount} 个可见产出${top.lastAt ? `，最近一次 ${top.lastAt}` : ''}。`,
    h.stats.hobbySpend ? `相关投入花费 ${money(h.stats.hobbySpend)}。` : '',
    '小建议：把「产出」也一起记录下来，时间与作品会形成正反馈。',
  ]
    .filter(Boolean)
    .join('\n');
}

function overviewAnswer() {
  const f = financeOverview();
  const b = bodySummary();
  const fi = fitnessOverview();
  const h = hobbiesOverview();
  return [
    `给你一份今天的快照：`,
    `· 金钱：总余额 ${money(f.totals.assets)}，日常余额 ${money(f.totals.dailyBalance)}，本月日常消费 ${spentText(f)}。`,
    `· 身材：${b.latest.weight}kg / BMI ${b.latest.bmi} / 腰臀比 ${b.latest.whr}，${b.shape.label}，比例评分 ${b.overallScore}。`,
    `· 健身：本周 ${fi.stats.thisWeek} 练，近 4 周平均 ${fi.stats.avgPerWeek} 次；总训练量 ${Math.round(fi.stats.totalVolume / 1000)}k。`,
    `· 爱好：累计 ${h.stats.totalHours} 小时、${h.stats.outputCount} 个产出。`,
    '接下来想先优化哪一块？',
  ];
}

function helpAnswer() {
  return [
    '我可以帮你做三类事：',
    '1) 记录：说「更新余额：日常消费 [金额] 元」「从储蓄转入日常 [金额] 元」「体重 [数值] kg」「[动作] [重量] 3 组 10 次」「[爱好] 1 小时」；',
    '2) 查询：问「这个月花了多少」「我的余额」「本月预算还剩多少」「身材评价」「健身频率」；',
    '3) 分析：说「给我一份整体分析」，我会基于真实数据给结论。',
  ].join('\n');
}

function actionReply(results) {
  const lines = results.map((r) => `已记录 ${r.summary}`);
  const hasFinance = results.some((r) => ['add_balance', 'add_transfer', 'add_transaction'].includes(r.type));
  if (hasFinance) {
    const f = financeOverview();
    const budgetLine = f.budget.daily > 0
      ? `日常预算还剩 ${f.budget.dailyRemaining === null ? '暂无法统计' : money(Math.max(0, f.budget.dailyRemaining))}`
      : '尚未设置日常预算';
    lines.push(`当前日常余额 ${money(f.totals.dailyBalance)}，本月日常消费 ${spentText(f)}，${budgetLine}。`);
  }
  if (results.some((r) => r.type === 'add_workout')) {
    const fi = fitnessOverview();
    lines.push(`本周训练 ${fi.stats.thisWeek} 次，继续保持。`);
  }
  if (results.some((r) => r.type === 'add_body_metric')) {
    const b = bodySummary();
    lines.push(`当前体重 ${b.latest.weight}kg、BMI ${b.latest.bmi}，趋势已更新。`);
  }
  if (results.some((r) => r.type === 'add_hobby_log')) {
    const h = hobbiesOverview();
    lines.push(`爱好累计投入 ${h.stats.totalHours} 小时、${h.stats.outputCount} 个产出。`);
  }
  return lines.join('\n');
}

/**
 * 离线意图引擎：零依赖、无需模型即可完成“对话记账 / 对话查询”。
 * 返回结构与大模型通道保持一致，便于上层统一处理。
 */
export function offlineReply(message, entries, execute = executeBatch) {
  const text = (message || '').trim();
  if (!text) return { reply: '我在，直接说要记录或想查询的内容即可。', actions: [], provider: 'offline' };
  const { actions, unresolved } = entries || planEntries(text);
  if (actions.length || unresolved.length) {
    const { results, errors } = execute(actions, text, { local: true });
    errors.push(...unresolved.map(part => '未识别「' + part + '」，可单独补录'));
    if (results.length) {
      let reply = actionReply(results);
      if (errors.length) reply += `\n另外 ${errors.length} 条没能记上：${errors.join('；')}`;
      return { reply, actions: results, provider: 'offline' };
    }
    if (errors.length) return { reply: `这条没能记上：${errors.join('；')}。换个说法再试一次？`, actions: [], provider: 'offline' };
  }

  if (/(帮助|能做什么|怎么用|使用说明|功能)/.test(text)) return { reply: helpAnswer(), actions: [], provider: 'offline' };
  const sections = analysisSections(text);
  const wantsAnalysis = /(分析|总结|报告|建议|快照|整体|全面)/.test(text);
  const summarySection = sections[0];
  if (summarySection && (wantsAnalysis || ['health', 'diary', 'media', 'trips', 'career'].includes(summarySection))) {
    const reply = sections.slice(0, 3).map(section => {
      const { label, period, summary, facts, limitation, nextStep } = analysisSnapshot(section);
      return [
        label + '（' + period + '）',
        ...(wantsAnalysis ? [summary] : []),
        ...facts.map(fact => '· ' + fact.label + '：' + fact.value),
        ...(wantsAnalysis ? [limitation, '下一步：' + nextStep] : []),
      ].join('\n');
    }).join('\n\n');
    return { reply, actions: [], provider: 'offline' };
  }
  if (wantsAnalysis) return { reply: overviewAnswer(), actions: [], provider: 'offline' };
  if (/(钱|账|花|支出|消费|开销|收入|工资|结余|存|预算|资产|余额|存款|账户|储蓄|转入|房租)/.test(text)) return { reply: financeAnswer(text), actions: [], provider: 'offline' };
  if (/(身材|体型|体重|腰围|胸围|臀围|bmi|腰臀比|比例|围度|胖|瘦|减脂)/i.test(text)) return { reply: bodyAnswer(), actions: [], provider: 'offline' };
  if (/(健身|训练|锻炼|段位|力量|频率|动作|练)/.test(text)) return { reply: fitnessAnswer(), actions: [], provider: 'offline' };
  if (/(爱好|兴趣|画|音乐|投入|产出)/.test(text)) return { reply: hobbyAnswer(), actions: [], provider: 'offline' };
  if (/(你好|嗨|hi|hello|在吗|早上好|晚上好)/i.test(text)) {
    return {
      reply: '在的。要更新余额、记身材、记训练还是记爱好？',
      actions: [],
      provider: 'offline',
    };
  }

  return {
    reply: [
      '我没完全听懂这句话。当前是内置的离线速记引擎（未连接大模型），可以这样对我说：',
      '· 「更新余额：日常消费 [金额] 元」「从储蓄转入日常 [金额] 元」',
      '· 「体重 [数值] kg」「腰围 [数值] cm」',
      '· 「[动作] [重量] 3 组 10 次」「[部位] 训练 1 小时」',
      '· 「[爱好] 1 小时，完成 [产出]」',
      '· 「读完 [书名]，评分 4 分」「日记：[内容]」',
      '· 「新增工作经历：[公司]，职位：[职位]」「新增订阅：[名称]，费用：[金额]」',
      '· 「这个月花了多少」「我的余额」「身材评价」「健身频率」',
    ].join('\n'),
    actions: [],
    provider: 'offline',
  };
}
