export function isValidDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

/** 根据生日推算周岁（按 UTC 日期比较，避免本地时区跨日误差）；生日无效或在未来时返回 null */
export function ageFromBirthday(birthday, today = new Date().toISOString().slice(0, 10)) {
  if (!isValidDate(birthday) || !isValidDate(today)) return null;
  const b = new Date(birthday + 'T00:00:00Z');
  const t = new Date(today + 'T00:00:00Z');
  if (Number.isNaN(b.getTime()) || Number.isNaN(t.getTime()) || b.getTime() > t.getTime()) return null;
  let age = t.getUTCFullYear() - b.getUTCFullYear();
  const monthDiff = t.getUTCMonth() - b.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && t.getUTCDate() < b.getUTCDate())) age -= 1;
  return age >= 0 ? age : null;
}

/** Advance a calendar date without converting a local midnight across time zones. */
export function shiftDate(date, days) {
  const value = new Date(date + 'T00:00:00Z');
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function isoWeekStart(date) {
  const weekday = new Date(date + 'T00:00:00Z').getUTCDay();
  return shiftDate(date, -((weekday + 6) % 7));
}

export function recentWeeks(date, count) {
  const monday = isoWeekStart(date);
  return Array.from({ length: count }, (_, index) => shiftDate(monday, (index - count + 1) * 7));
}
