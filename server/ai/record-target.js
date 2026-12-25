import { getDb, todayISO } from '../store.js';
import { isValidDate, shiftDate } from '../lib/dates.js';
import { actionCollection } from './actions.js';
import { amountIssue, FINANCE_SUBJECT, withoutDates } from './finance-language.js';
import { hasDeleteIntent, hasUpdateIntent } from './write-intent.js';

const LABEL_FIELDS = ['title', 'name', 'company', 'school', 'provider', 'app', 'exercise', 'label', 'place', 'note'];
const TRANSACTION_ALIASES = {
  餐饮: /早餐|午餐|午饭|晚餐|晚饭|餐饮|外卖|咖啡/,
  交通: /交通|打车|公交|地铁|停车/,
  住房: /住房|房租|水电|物业/,
  工资: /工资|薪资/,
};
const selectorEnd = /改成|改为|更正\s*(?:为|到)|调整\s*(?:为|到)|更新\s*(?:为|到)|修改\s*(?:为|到)|(?:金额|职位|进度|备注)为/;
const missingTarget = () => new Error('请提供能唯一识别记录的日期、原金额与备注，或记录 ID');

function explicitDate(text) {
  const date = text.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0];
  if (date && !isValidDate(date)) throw new Error('请输入有效日期');
  if (date) return date;
  for (const [word, offset] of [['前天', -2], ['昨天', -1], ['今天', 0]]) {
    if (text.includes(word)) return shiftDate(todayISO(), offset);
  }
  return '';
}

function byExplicitId(rows, text) {
  const idTokens = new Set(text.match(/[A-Za-z0-9_-]+/g) || []);
  return rows.filter(row => idTokens.has(row.id));
}

function selectTarget(collection, message) {
  const rows = getDb()[collection] || [];
  const selector = message.split(selectorEnd, 1)[0];
  const specified = byExplicitId(rows, selector);
  if (specified.length === 1) return specified[0];
  if (specified.length > 1) throw missingTarget();

  const date = explicitDate(selector);
  const eligible = date ? rows.filter(row => (row.date || row.startDate || row.finishedAt) === date) : rows;
  const labelMatches = eligible.filter(row => LABEL_FIELDS.some(key => {
    const value = String(row[key] || '').trim();
    return value.length >= 2 && selector.includes(value);
  }));

  if (collection === 'balanceSnapshots' || collection === 'transfers') {
    const amount = withoutDates(selector).match(/(\d+(?:\.\d+)?)\s*(?:元|块)?/)?.[1];
    let rows = date ? eligible : rows;
    if (amount !== undefined) {
      const key = collection === 'balanceSnapshots' ? 'balance' : 'amount';
      rows = rows.filter(row => Number(row[key]) === Number(amount));
    }
    if (rows.length !== 1) throw missingTarget();
    return rows[0];
  }

  if (collection !== 'transactions') {
    const matches = labelMatches.length ? labelMatches : date && ['bodyMetrics', 'workouts', 'hobbyLogs'].includes(collection) ? eligible : [];
    if (matches.length !== 1) throw missingTarget();
    return matches[0];
  }

  const amount = withoutDates(selector).match(/(\d+(?:\.\d+)?)\s*(?:元|块)/)?.[1];
  const category = Object.entries(TRANSACTION_ALIASES).find(([, pattern]) => pattern.test(selector))?.[0];
  const moment = selector.match(/早餐|午餐|午饭|晚餐|晚饭|打车|公交|地铁/)?.[0];
  const matchingAmounts = amount === undefined ? eligible : eligible.filter(row => Number(row.amount) === Number(amount));
  const pool = labelMatches.length ? matchingAmounts.filter(row => labelMatches.includes(row))
    : matchingAmounts.filter(row => {
      if (category && row.category !== category) return false;
      if (!moment) return !!(category || amount !== undefined);
      const note = String(row.note || '');
      const sameMeal = moment === '午餐' || moment === '午饭' ? /午餐|午饭/.test(note)
        : moment === '晚餐' || moment === '晚饭' ? /晚餐|晚饭/.test(note) : note.includes(moment);
      return !note || sameMeal;
    });
  if (pool.length !== 1) throw missingTarget();
  return pool[0];
}

export function verifyActionTarget(type, data, message) {
  if (!/^(update|delete)_/.test(type || '') || ['update_body_profile', 'update_career_profile'].includes(type)) return;
  const collection = actionCollection(type);
  if (!data?.id) throw missingTarget();
  if (!collection) return;
  const match = selectTarget(collection, message);
  const exactName = type.startsWith('delete_') && String(match.title || match.name || '') === data.id;
  const namesAnotherId = (getDb()[collection] || []).some(row => row.id === data.id && row.id !== match.id);
  if (match.id !== data.id && (!exactName || namesAnotherId)) {
    throw new Error('模型选择的记录与原指令不一致，未执行操作');
  }
}

/** Support exact amount corrections without handing target selection to the model. */
export function planAmountCorrection(message) {
  if (/余额|转入|转存|转给|转到/.test(message)) return null;
  if (!hasUpdateIntent(message) || hasDeleteIntent(message) || !FINANCE_SUBJECT.test(message) && !/\btxn_[a-z0-9]+\b/i.test(message)) return null;
  const change = message.match(/(?:改成|改为|更正\s*(?:为|到)|调整\s*(?:为|到)|修改\s*(?:为|到)|金额为)\s*([1-9]\d*(?:\.\d+)?|0\.\d+)\s*(?:元|块)?[。！!]?$/);
  const issue = amountIssue(message.slice(change?.index ?? 0));
  if (issue) return { error: issue };
  if (!change) return null;
  // A comma can carry a separate instruction. Let the regular edit validation handle that case.
  if (/[，,；;\n]/.test(message)) return null;
  try {
    const { id } = selectTarget('transactions', message);
    return { action: { type: 'update_transaction', data: { id, amount: Number(change[1]) } } };
  } catch (error) {
    return { error: error.message };
  }
}
