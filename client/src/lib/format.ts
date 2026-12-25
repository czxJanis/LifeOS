export function money(n: number | undefined | null, symbol = true): string {
  const value = Number(n) || 0;
  const text = Math.abs(value).toLocaleString('zh-CN', { maximumFractionDigits: 0 });
  if (!symbol) return text;
  return `${value < 0 ? '-' : ''}¥${text}`;
}

export function compact(n: number): string {
  const v = Number(n) || 0;
  if (Math.abs(v) >= 10000) return `${(v / 10000).toFixed(v >= 100000 ? 0 : 1)}w`;
  return v.toLocaleString('zh-CN', { maximumFractionDigits: 0 });
}

export function pct(n: number | undefined, digits = 0): string {
  const v = Number(n) || 0;
  return `${(v * 100).toFixed(digits)}%`;
}

export function shortDate(date: string): string {
  if (!date) return '—';
  return date.slice(5).replace('-', '/');
}

export function fullDate(date: string): string {
  if (!date) return '—';
  const [y, m, d] = date.split('-');
  return `${y}.${m}.${d}`;
}

export function monthLabel(month: string): string {
  if (!month) return '';
  const [y, m] = month.split('-');
  return `${y} 年 ${Number(m)} 月`;
}

export function relativeDate(date: string): string {
  if (!date) return '';
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(date + 'T00:00:00');
  const diff = Math.round((today.getTime() - target.getTime()) / 86400000);
  if (diff === 0) return '今天';
  if (diff === 1) return '昨天';
  if (diff === 2) return '前天';
  if (diff < 7) return `${diff} 天前`;
  return shortDate(date);
}

export function weekday(date: string): string {
  if (!date) return '';
  const names = ['日', '一', '二', '三', '四', '五', '六'];
  return `周${names[new Date(date + 'T00:00:00').getDay()]}`;
}

export function todayISO(): string {
  const d = new Date();
  const off = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - off).toISOString().slice(0, 10);
}

export function greeting(): string {
  const h = new Date().getHours();
  if (h < 6) return '夜深了';
  if (h < 11) return '早上好';
  if (h < 14) return '中午好';
  if (h < 18) return '下午好';
  return '晚上好';
}

export function hoursFromMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (!h) return `${m} 分钟`;
  return m ? `${h} 小时 ${m} 分` : `${h} 小时`;
}
