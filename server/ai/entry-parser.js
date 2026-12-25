import { parseDomainActions } from './domain-parser.js';
import { isValidDate, shiftDate } from '../lib/dates.js';
import { getDb, todayISO } from '../store.js';
import { hasDeleteIntent, hasCorrectionIntent, hasUpdateIntent, mayWrite } from './write-intent.js';
import { amountIssue, isFinancePlan } from './finance-language.js';
import { ACCOUNT_BUCKETS } from '../services/finance.js';

const DATE_WORDS = [
  ['大前天', -3],
  ['前天', -2],
  ['昨天', -1],
  ['今天', 0],
  ['明日', 1],
  ['明天', 1],
];

const DIARY = /^(?:请|帮我|给我|麻烦)?(?:写(?:一篇)?|记录|新增|添加)?日记[：:]/;
const DOMAIN_WITH_FIELDS = /(?:新增|添加|设定)(?:一个|一次)?(?:职业目标|目标|工作经历|教育经历|续费|订阅|证件|资金账户|账户|应用账号|密码账号)|(?:记录|新增|添加)(?:一次)?旅行|读完|看完|听完/;
const DETAIL_FIELD = /^(?:职位|开始日期|成果|说明|截止日期|地区|见闻|专业|学历|金额|费用|到期日期|类型|号码|余额|账号|密码|感想|评价|备注|进度)/;
const CONTINUATION = /^(?:(?:评分|打分|给|打|评)\s*\d|\d+\s*(?:组|次)|(?:产出|完成|画完|做完|写了)(?:[:： ]|[^\d]))/;
const UNITS_AFTER = /^(kg|公斤|千克|斤|cm|厘米|米|组|次|小时|分钟|岁|度|%|分|月|日|号|周|天|年|k|千|万|楼|层|(?:个)?人|位|份|杯|碗|件|顿|口|张)/i;
const QUERY_WORDS = /(?:多少|几|统计|查|看一下|多少了|怎么|如何|是否|正常|评价|建议|[？?])/;

function parseDate(text, fallback, reference) {
  const iso = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (iso) { if (!isValidDate(iso[1])) throw new Error('日期无效，请使用真实的年月日'); return iso[1]; }
  for (const [word, offset] of DATE_WORDS) {
    if (text.includes(word)) return shiftDate(reference, offset);
  }
  const md = text.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]/);
  if (md) {
    const year = Number(reference.slice(0, 4)) - Number(Number(reference.slice(5, 7)) < Number(md[1]));
    const date = `${year}-${String(Number(md[1])).padStart(2, '0')}-${String(Number(md[2])).padStart(2, '0')}`;
    if (!isValidDate(date)) throw new Error('日期无效，请使用真实的年月日');
    return date;
  }
  return fallback;
}

function findAmounts(text) {
  const out = [];
  const re = /\d+(?:\.\d+)?/g;
  let m;
  const withoutDates = text.replace(/\b\d{4}-\d{2}-\d{2}\b|\d{1,2}\s*月\s*\d{1,2}\s*[日号]/g, date => ' '.repeat(date.length));
  while ((m = re.exec(withoutDates)) !== null) {
    const start = m.index;
    const end = start + m[0].length;
    const before = text.slice(0, start);
    const after = text.slice(end);
    const value = Number(m[0]);
    if (!Number.isFinite(value) || value <= 0) continue;
    // 后接单位说明这不是金额
    if (UNITS_AFTER.test(after.trimStart())) continue;
    // 前面是度量标签
    if (/(体重|身高|胸围|腰围|臀围|大腿围|臂围|手臂围|岁)\s*(是|为|:|：)?\s*$/i.test(before)) continue;
    // 年份
    if (value >= 1900 && value <= 2100 && /(年|-)/.test(after.slice(0, 2))) continue;
    const left = text.slice(Math.max(0, start - 14), start);
    const right = text.slice(end, end + 8);
    out.push({ value, left, right, start, end });
  }
  const exact = out.filter(item => /^\s*(?:元|块|人民币)/.test(item.right) || /[¥￥$]\s*$/.test(item.left));
  return exact.length ? exact : out;
}

/** 取金额所在的分句，避免把前一项的描述算到后一项上 */
function clauseAround(text, start, end) {
  let from = start;
  while (from > 0 && !/[，,。;；、\n]/.test(text[from - 1])) from--;
  let to = end;
  while (to < text.length && !/[，,。;；、\n]/.test(text[to])) to++;
  return text.slice(from, to);
}

function balanceAccount(text) {
  const accounts = (getDb().accounts || []).filter((account) => ACCOUNT_BUCKETS.includes(account.bucket));
  const named = accounts
    .filter((account) => typeof account.name === 'string' && account.name && text.includes(account.name))
    .sort((a, b) => b.name.length - a.name.length)[0];
  if (named) return named;
  if (/储蓄|存款|存钱|定期/.test(text)) return accounts.find((account) => account.bucket === 'savings') || null;
  if (/日常|消费|零钱|生活费/.test(text)) return accounts.find((account) => account.bucket === 'daily') || null;
  return accounts.find((account) => account.bucket === 'daily') || accounts[0] || null;
}

/**
 * 余额台账的本地解析：只识别“更新余额”和“储蓄转入日常”两种资金写入，
 * 不再从“午餐 35 元”这类消费明细生成流水。
 */
function parseFinance(text, parsedDate) {
  if (amountIssue(text) || isFinancePlan(text) || hasCorrectionIntent(text)) return [];
  if (QUERY_WORDS.test(text) && !/(?:更新|修改|改为|改成|设为|设置|记下|记录)/.test(text)) return [];
  const amounts = findAmounts(text);
  if (!amounts.length) return [];
  const item = amounts[0];
  const note = clauseAround(text, item.start, item.end).replace(/[，,。;；、\n]/g, ' ').trim().slice(0, 40);

  if (/(?:转入|转存|转给|转到|存到日常|存入日常|从储蓄[^，,。;；\n]{0,8}转)/.test(text)) {
    return [{
      type: 'add_transfer',
      data: { amount: item.value, date: parsedDate, note },
    }];
  }
  if (!/余额|还剩|账上|账户里/.test(text)) return [];
  const account = balanceAccount(text);
  if (!account) return [];
  return [{
    type: 'add_balance',
    data: { account: account.name, accountId: account.id, balance: item.value, date: parsedDate, note },
  }];
}

function parseBody(text, parsedDate) {
  const fields = [
    ['weight', /体重\s*(是|为|:|：)?\s*(\d+(?:\.\d+)?)/],
    ['bust', /胸围\s*(是|为|:|：)?\s*(\d+(?:\.\d+)?)/],
    ['waist', /腰围\s*(是|为|:|：)?\s*(\d+(?:\.\d+)?)/],
    ['hip', /臀围\s*(是|为|:|：)?\s*(\d+(?:\.\d+)?)/],
  ];
  const data = { date: parsedDate };
  let count = 0;
  for (const [key, re] of fields) {
    const m = text.match(re);
    if (m) {
      const unit = text.slice((m.index || 0) + m[0].length).trimStart();
      data[key] = Number(m[2]);
      if (key === 'weight' && unit.startsWith('斤')) data[key] /= 2;
      if (key !== 'weight' && /^(?:米|m)(?![a-z])/i.test(unit)) data[key] *= 100;
      count += 1;
    }
  }
  if (!count) return [];
  return [{ type: 'add_body_metric', data }];
}

function findExercise(text) {
  const exercises = getDb().exercises || [];
  let best = null;
  for (const ex of exercises) {
    if (text.includes(ex.name)) {
      if (!best || ex.name.length > best.name.length) best = ex;
    }
  }
  return best;
}

function findPart(text) {
  const parts = ['背部', '臀腿', '胸部', '肩部', '手臂', '核心', '有氧', '全身'];
  const shorts = { 背: '背部', 腿: '臀腿', 臀: '臀腿', 胸: '胸部', 肩: '肩部', 手臂: '手臂', 核心: '核心', 有氧: '有氧' };
  for (const p of parts) if (text.includes(p)) return p;
  for (const [k, v] of Object.entries(shorts)) if (text.includes(k)) return v;
  return null;
}

function parseWorkout(text, parsedDate) {
  const exercise = findExercise(text);
  const part = findPart(text);
  const hasTrainingWord = /(练|训练|撸铁|健身|做了|组|次)/.test(text);
  if (!exercise && !(part && hasTrainingWord)) return [];
  if (/(几次|频率|多少天|多久|怎么样|进步)/.test(text) && !/(组|kg|公斤)/i.test(text)) return [];

  const weightMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:kg|公斤|千克)/i);
  const repsMatch = text.match(/(\d+)\s*次/);
  const setsMatch = text.match(/(\d+)\s*组/);
  const name = exercise?.name || `${part}训练`;
  return [
    {
      type: 'add_workout',
      data: {
        date: parsedDate,
        part: exercise?.part || part || '全身',
        exercise: name,
        weight: weightMatch ? Number(weightMatch[1]) : exercise?.weight || 0,
        unit: exercise?.unit || 'kg',
        reps: repsMatch ? Number(repsMatch[1]) : 8,
        sets: setsMatch ? Number(setsMatch[1]) : 4,
        note: text.slice(0, 40),
      },
    },
  ];
}

function parseHobby(text, parsedDate) {
  const db = getDb();
  const hobby = (db.hobbies || []).find((h) => text.includes(h.name));
  if (!hobby) return [];
  const hourMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:小时|h|钟头)/i);
  const minuteMatch = text.match(/(\d+)\s*(?:分钟|min)/i);
  const minutes = hourMatch ? Number(hourMatch[1]) * 60 : minuteMatch ? Number(minuteMatch[1]) : 0;
  if (!minutes) return [];
  const outputMatch = text.match(/(?:产出|完成|画完|做完|做了|写了)\s*[：: ]?\s*([^，,。；;\n]{2,40})/);
  return [
    {
      type: 'add_hobby_log',
      data: {
        date: parsedDate,
        hobby: hobby.name,
        minutes,
        output: outputMatch ? outputMatch[1].trim() : '',
        note: text.slice(0, 40),
      },
    },
  ];
}

function splitEntries(text) {
  const source = text.replace(/(?<=\d),(?=\d{3}(?:\D|$))/g, '');
  const boundaries = /《[^》]*》|“[^”]*”|「[^」]*」|([，,。；;、\n]+|(?<=元|块)\s*(?=(?:更新余额|储蓄余额|日常消费余额|余额|转入|从储蓄)|(?:早餐|午餐|午饭|晚餐|晚饭|打车|地铁|公交|停车|房租|外卖|咖啡|体重|腰围|胸围|臀围)\s*[:：]?\s*[¥￥]?\s*\d)|(?<=元|块|kg|公斤|斤|cm|厘米)\s*(?:和|以及|还有)\s*)/gi;
  const clauses = [];
  let start = 0;
  for (const match of source.matchAll(boundaries)) {
    if (match[1] === undefined) continue;
    clauses.push(source.slice(start, match.index).trim());
    start = match.index + match[0].length;
  }
  clauses.push(source.slice(start).trim());
  const entries = [];
  for (const clause of clauses.filter(Boolean)) {
    const previous = entries.at(-1);
    if (previous && (CONTINUATION.test(clause) || (DOMAIN_WITH_FIELDS.test(previous) && DETAIL_FIELD.test(clause)))) {
      entries[entries.length - 1] += '，' + clause;
    } else {
      entries.push(clause);
    }
  }
  return entries;
}

function parseEntry(text, date) {
  if (/转账/.test(text) || /[？?]$|(?:正常吗|怎么样|有多少|够不够|别记|不用记)$/.test(text) || /^(?:别记|不用记|不要记|不记)/.test(text)) return [];
  const domain = parseDomainActions(text, date);
  if (domain.length) return domain;
  const trimmed = text.replace(/^\s*(?:请|帮我|麻烦|记录一下|记一下|记一笔|添加)\s*/g, '');
  for (const parser of [parseBody, parseWorkout, parseHobby, parseFinance]) {
    const actions = parser(trimmed, date);
    if (actions.length) return actions;
  }
  return [];
}

export function planEntries(message, referenceDate = todayISO()) {
  const text = String(message || '').trim();
  const actions = [];
  const unresolved = [];
  if (!mayWrite(text)) return { actions, unresolved, count: 0 };
  let date = referenceDate;
  if (DIARY.test(text)) {
    return { actions: parseDomainActions(text, date), unresolved, count: 1 };
  }
  const moneyStatement = /余额|转入|转存|转给|转到/.test(text) && !QUERY_WORDS.test(text);
  if ((hasUpdateIntent(text) || hasDeleteIntent(text)) && !moneyStatement) {
    const profileEdits = /^(?:(?:请|帮我)\s*)?(?:更新|修改)(?:我的)?身高[：:\s]*\d+(?:\.\d+)?(?:\s*(?:厘米|cm))?$/i.test(text)
      ? parseDomainActions(text, date)
      : [];
    return { actions: profileEdits, unresolved, count: 0, localOnly: amountIssue(text) === '这是外币或币种有歧义，本账本使用人民币。请另发确认后的人民币金额' };
  }

  const entries = splitEntries(text);
  let pendingBody;
  for (const entry of entries) {
    const part = entry.trim();
    if (!part) continue;
    date = parseDate(part.split('，')[0], date, referenceDate);
    if (/^(?:大前天|前天|昨天|今天|明天|明日|\d{4}-\d{2}-\d{2}|\d{1,2}月\d{1,2}[日号])$/.test(part)) continue;
    const issue = amountIssue(part);
    if (issue) {
      unresolved.push(part.slice(0, 100) + (issue.startsWith('这是外币') ? '（请单独提供确认后的人民币金额）' : ''));
      pendingBody = undefined;
      continue;
    }
    const found = parseEntry(part, date);
    if (!found.length) {
      unresolved.push(part.slice(0, 100));
      pendingBody = undefined;
      continue;
    }
    for (const action of found) {
      if (action.type === 'add_body_metric' && pendingBody?.date === action.data.date &&
          Object.keys(action.data).every(key => key === 'date' || !Object.hasOwn(pendingBody, key))) {
        Object.assign(pendingBody, action.data);
        continue;
      }
      actions.push(action);
      pendingBody = action.type === 'add_body_metric' ? action.data : undefined;
    }
  }
  return {
    actions,
    unresolved,
    count: entries.length,
    localOnly: amountIssue(text) === '这是外币或币种有歧义，本账本使用人民币。请另发确认后的人民币金额',
  };
}

export function parseOfflineActions(message) {
  return planEntries(message).actions;
}
