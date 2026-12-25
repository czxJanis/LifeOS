/**
 * 中国农历转换工具（自包含，无外部依赖）
 * 基于 1900-2100 年农历数据表，支持公历↔农历互转、闰月、农历生日下一次公历日期推算。
 */

const LUNAR_INFO = [
  0x04bd8, 0x04ae0, 0x0a570, 0x054d5, 0x0d260, 0x0d950, 0x16554, 0x056a0, 0x09ad0, 0x055d2, // 1900-1909
  0x04ae0, 0x0a5b6, 0x0a4d0, 0x0d250, 0x1d255, 0x0b540, 0x0d6a0, 0x0ada2, 0x095b0, 0x14977, // 1910-1919
  0x04970, 0x0a4b0, 0x0b4b5, 0x06a50, 0x06d40, 0x1ab54, 0x02b60, 0x09570, 0x052f2, 0x04970, // 1920-1929
  0x06566, 0x0d4a0, 0x0ea50, 0x06e95, 0x05ad0, 0x02b60, 0x186e3, 0x092e0, 0x1c8d7, 0x0c950, // 1930-1939
  0x0d4a0, 0x1d8a6, 0x0b550, 0x056a0, 0x1a5b4, 0x025d0, 0x092d0, 0x0d2b2, 0x0a950, 0x0b557, // 1940-1949
  0x06ca0, 0x0b550, 0x15355, 0x04da0, 0x0a5b0, 0x14573, 0x052b0, 0x0a9a8, 0x0e950, 0x06aa0, // 1950-1959
  0x0aea6, 0x0ab50, 0x04b60, 0x0aae4, 0x0a570, 0x05260, 0x0f263, 0x0d950, 0x05b57, 0x056a0, // 1960-1969
  0x096d0, 0x04dd5, 0x04ad0, 0x0a4d0, 0x0d4d4, 0x0d250, 0x0d558, 0x0b540, 0x0b6a0, 0x195a6, // 1970-1979
  0x095b0, 0x049b0, 0x0a974, 0x0a4b0, 0x0b27a, 0x06a50, 0x06d40, 0x0af46, 0x0ab60, 0x09570, // 1980-1989
  0x04af5, 0x04970, 0x064b0, 0x074a3, 0x0ea50, 0x06b58, 0x055c0, 0x0ab60, 0x096d5, 0x092e0, // 1990-1999
  0x0c960, 0x0d954, 0x0d4a0, 0x0da50, 0x07552, 0x056a0, 0x0abb7, 0x025d0, 0x092d0, 0x0cab5, // 2000-2009
  0x0a950, 0x0b4a0, 0x0baa4, 0x0ad50, 0x055d9, 0x04ba0, 0x0a5b0, 0x15176, 0x052b0, 0x0a930, // 2010-2019
  0x07954, 0x06aa0, 0x0ad50, 0x05b52, 0x04b60, 0x0a6e6, 0x0a4e0, 0x0d260, 0x0ea65, 0x0d530, // 2020-2029
  0x05aa0, 0x076a3, 0x096d0, 0x04afb, 0x04ad0, 0x0a4d0, 0x1d0b6, 0x0d250, 0x0d520, 0x0dd45, // 2030-2039
  0x0b5a0, 0x056d0, 0x055b2, 0x049b0, 0x0a577, 0x0a4b0, 0x0aa50, 0x1b255, 0x06d20, 0x0ada0, // 2040-2049
  0x14b63, 0x09370, 0x049f8, 0x04970, 0x064b0, 0x168a6, 0x0ea50, 0x06b20, 0x1a6c4, 0x0aae0, // 2050-2059
  0x0a2e0, 0x0d2e3, 0x0c960, 0x0d557, 0x0d4a0, 0x0da50, 0x05d55, 0x056a0, 0x0a6d0, 0x055d4, // 2060-2069
  0x052d0, 0x0a9b8, 0x0a950, 0x0b4a0, 0x0b6a6, 0x0ad50, 0x055a0, 0x0aba4, 0x0a5b0, 0x052b0, // 2070-2079
  0x0b273, 0x06930, 0x07337, 0x06aa0, 0x0ad50, 0x14b55, 0x04b60, 0x0a570, 0x054e4, 0x0d160, // 2080-2089
  0x0e968, 0x0d520, 0x0daa0, 0x16aa6, 0x056d0, 0x04ae0, 0x0a9d4, 0x0a2d0, 0x0d150, 0x0f252, // 2090-2099
  0x0d520, // 2100
];

const LUNAR_MONTHS_CN = ['正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '冬', '腊'];
const LUNAR_DAYS_CN = [
  '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
  '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
  '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十',
];

const START_YEAR = 1900;
const START_DATE = Date.UTC(1900, 0, 31); // 1900-01-31 农历正月初一 (UTC)

function leapMonth(year) {
  return LUNAR_INFO[year - START_YEAR] & 0xf;
}

function leapDays(year) {
  if (leapMonth(year)) return (LUNAR_INFO[year - START_YEAR] & 0x10000) ? 30 : 29;
  return 0;
}

function monthDays(year, month) {
  return (LUNAR_INFO[year - START_YEAR] & (0x10000 >> month)) ? 30 : 29;
}

function lYearDays(year) {
  let sum = 348;
  for (let i = 0x8000; i > 0x8; i >>= 1) sum += (LUNAR_INFO[year - START_YEAR] & i) ? 1 : 0;
  return sum + leapDays(year);
}

function pad(n) {
  return n < 10 ? `0${n}` : String(n);
}

/** 公历转农历，返回 { year, month, day, isLeap } */
export function solarToLunar(year, month, day) {
  const baseDate = Date.UTC(START_YEAR, 0, 31);
  const objDate = Date.UTC(year, month - 1, day);
  let offset = Math.floor((objDate - baseDate) / 86400000);

  let i;
  let temp = 0;
  for (i = START_YEAR; i < 2101 && offset > 0; i++) {
    temp = lYearDays(i);
    offset -= temp;
  }
  if (offset < 0) {
    offset += temp;
    i--;
  }
  const lunarYear = i;

  const leap = leapMonth(i);
  let isLeap = false;
  for (i = 1; i < 13 && offset > 0; i++) {
    if (leap > 0 && i === leap + 1 && !isLeap) {
      --i;
      isLeap = true;
      temp = leapDays(lunarYear);
    } else {
      temp = monthDays(lunarYear, i);
    }
    if (isLeap && i === leap + 1) isLeap = false;
    offset -= temp;
  }
  if (offset === 0 && leap > 0 && i === leap + 1) {
    if (isLeap) isLeap = false;
    else { isLeap = true; --i; }
  }
  if (offset < 0) { offset += temp; --i; }

  const lunarMonth = i;
  const lunarDay = offset + 1;
  return { year: lunarYear, month: lunarMonth, day: lunarDay, isLeap };
}

/** 农历转公历，返回 ISO 日期字符串 YYYY-MM-DD */
export function lunarToSolar(lunarYear, lunarMonth, lunarDay, isLeap = false) {
  let offset = 0;
  for (let i = START_YEAR; i < lunarYear; i++) offset += lYearDays(i);

  const leap = leapMonth(lunarYear);
  for (let i = 1; i < lunarMonth; i++) {
    offset += monthDays(lunarYear, i);
    if (leap === i) offset += leapDays(lunarYear);
  }
  if (isLeap && leap === lunarMonth) offset += monthDays(lunarYear, lunarMonth);
  offset += lunarDay - 1;

  const date = new Date(START_DATE + offset * 86400000);
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** 农历日期显示：正月初一 / 闰二月十五 */
export function formatLunar(month, day, isLeap = false) {
  const m = LUNAR_MONTHS_CN[month - 1] || `${month}月`;
  const d = LUNAR_DAYS_CN[day - 1] || `${day}日`;
  return `${isLeap ? '闰' : ''}${m}月${d}`;
}

/**
 * 计算农历生日下一次到来的公历日期。
 * @param lunarMonth 农历月 1-12
 * @param lunarDay 农历日 1-30
 * @param isLeap 是否闰月生日
 * @param fromDate 起始公历日期（默认今天）
 * @returns { date: 'YYYY-MM-DD', lunarYear, daysTo } | null
 */
export function nextLunarBirthday(lunarMonth, lunarDay, isLeap = false, fromDate = new Date()) {
  const fromYear = fromDate.getFullYear();
  const from = new Date(fromYear, fromDate.getMonth(), fromDate.getDate());

  for (let offset = 0; offset <= 2; offset++) {
    const year = fromYear + offset;
    // 该年是否有该闰月
    if (isLeap && leapMonth(year) !== lunarMonth) continue;
    try {
      const solar = lunarToSolar(year, lunarMonth, lunarDay, isLeap);
      const target = new Date(solar + 'T00:00:00');
      if (target.getTime() >= from.getTime()) {
        const daysTo = Math.round((target.getTime() - from.getTime()) / 86400000);
        return { date: solar, lunarYear: year, daysTo };
      }
    } catch {
      // 该年该月无此日（如小月无三十）
    }
  }
  // 若是闰月生日且未来两年无该闰月，回退到非闰月
  if (isLeap) {
    const fallback = nextLunarBirthday(lunarMonth, lunarDay, false, fromDate);
    if (fallback) return { ...fallback, isLeapFallback: true };
  }
  return null;
}

/** 解析生日字符串
 * 公历：'YYYY-MM-DD' 或 'MM-DD'
 * 农历：'lunar:YYYY-MM-DD' / 'lunar:MM-DD'，可加 '-leap' 表示闰月
 */
export function parseBirthday(input) {
  const s = String(input || '').trim();
  if (!s) return null;
  if (s.startsWith('lunar:')) {
    const body = s.slice(6);
    const isLeap = body.endsWith('-leap');
    const datePart = isLeap ? body.slice(0, -5) : body;
    const parts = datePart.split('-').map(Number);
    let year = null, month, day;
    if (parts.length === 3) {
      [year, month, day] = parts;
    } else if (parts.length === 2) {
      [month, day] = parts;
    } else {
      return null;
    }
    if (month >= 1 && month <= 12 && day >= 1 && day <= 30) {
      return { calendar: 'lunar', year, month, day, isLeap };
    }
    return null;
  }
  // 公历：YYYY-MM-DD 或 MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split('-').map(Number);
    return { calendar: 'solar', year: y, month: m, day: d };
  }
  if (/^\d{2}-\d{2}$/.test(s)) {
    const [m, d] = s.split('-').map(Number);
    return { calendar: 'solar', year: null, month: m, day: d };
  }
  return null;
}

/** 将生日对象序列化为存储字符串 */
export function serializeBirthday(b) {
  if (!b) return '';
  if (b.calendar === 'lunar') {
    const ymd = b.year ? `${b.year}-${pad(b.month)}-${pad(b.day)}` : `${pad(b.month)}-${pad(b.day)}`;
    return `lunar:${ymd}${b.isLeap ? '-leap' : ''}`;
  }
  if (b.year) return `${b.year}-${pad(b.month)}-${pad(b.day)}`;
  return `${pad(b.month)}-${pad(b.day)}`;
}

/** 显示生日：公历原样，农历转中文（含年份） */
export function displayBirthday(input) {
  const parsed = parseBirthday(input);
  if (!parsed) return '';
  if (parsed.calendar === 'lunar') {
    const yearPrefix = parsed.year ? `${parsed.year}年 ` : '';
    return `农历 ${yearPrefix}${formatLunar(parsed.month, parsed.day, parsed.isLeap)}`;
  }
  if (parsed.year) return `${parsed.year}-${pad(parsed.month)}-${pad(parsed.day)}`;
  return `${pad(parsed.month)}-${pad(parsed.day)}`;
}

/** 计算距离下一次生日的天数，同时返回该次生日的公历日期 */
export function daysUntilBirthday(input) {
  const parsed = parseBirthday(input);
  if (!parsed) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (parsed.calendar === 'lunar') {
    const next = nextLunarBirthday(parsed.month, parsed.day, parsed.isLeap, today);
    if (!next) return null;
    return { days: next.daysTo, date: next.date, isLunar: true, lunarYear: next.lunarYear };
  }

  // 公历
  const year = today.getFullYear();
  let target = new Date(year, parsed.month - 1, parsed.day);
  if (target.getTime() < today.getTime()) target = new Date(year + 1, parsed.month - 1, parsed.day);
  const days = Math.round((target.getTime() - today.getTime()) / 86400000);
  const iso = `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(target.getDate())}`;
  return { days, date: iso, isLunar: false };
}
