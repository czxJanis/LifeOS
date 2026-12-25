import { getDb, insert, list, remove, update } from '../store.js';
import { isValidDate } from '../lib/dates.js';

const MS_DAY = 86400000;

export function daysLeft(dateStr) {
  if (!isValidDate(dateStr)) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(`${dateStr}T00:00:00`);
  return Math.round((target - today) / MS_DAY);
}

function statusOf(sub) {
  if (sub.forever || sub.expireDate === '终身' || sub.status === '终身') return { key: 'forever', label: '终身' };
  if (sub.status === '已到期') return { key: 'expired', label: '已到期' };
  const left = daysLeft(sub.expireDate);
  if (left === null) return { key: 'unknown', label: '日期未填' };
  if (left < 0) return { key: 'expired', label: '已到期' };
  if (left <= 7) return { key: 'soon', label: `${left} 天后到期` };
  if (left <= 30) return { key: 'warn', label: `${left} 天后到期` };
  return { key: 'ok', label: `${left} 天后到期` };
}

function monthIndex(dateStr) {
  const [y, m] = String(dateStr).split('-').map(Number);
  return y * 12 + (m - 1);
}

/** 当年计入金额：有到期日按月份折算；终身只计购买当年；自动续费按月累计 */
export function currentYearSpend(sub, year = new Date().getFullYear()) {
  const amount = Number(sub.amount) || 0;
  if (!amount) return 0;
  const start = isValidDate(sub.purchaseDate) ? sub.purchaseDate : '';
  const end = isValidDate(sub.expireDate) ? sub.expireDate : '';
  const purchaseYear = start ? Number(start.slice(0, 4)) : null;

  if (!end) {
    if (sub.forever) return purchaseYear === year ? amount : 0;
    if (sub.autoRenew && sub.autoRenew !== '无') {
      const startMonth = purchaseYear === year ? Number(start.slice(5, 7)) - 1 : purchaseYear && purchaseYear < year ? 0 : -1;
      if (startMonth < 0) return 0;
      return Math.round(amount * (12 - startMonth) * 100) / 100;
    }
    return purchaseYear === year ? amount : 0;
  }

  if (!start) return Number(end.slice(0, 4)) === year ? amount : 0;

  const from = Math.min(monthIndex(start), monthIndex(end));
  const to = Math.max(monthIndex(start), monthIndex(end));
  const total = to - from + 1;
  const overlap = Math.max(0, Math.min(to, year * 12 + 11) - Math.max(from, year * 12) + 1);
  return overlap ? Math.round((amount * overlap) / total * 100) / 100 : 0;
}

export function vaultOverview() {
  const accounts = list('vaultAccounts').sort((a, b) => (a.kind === b.kind ? String(a.app).localeCompare(String(b.app), 'zh') : a.kind === 'bank' ? 1 : -1));
  const spendYear = new Date().getFullYear();
  const subscriptions = list('subscriptions').map((sub) => ({
    ...sub,
    expire: statusOf(sub),
    daysLeft: daysLeft(sub.expireDate),
    spendThisYear: currentYearSpend(sub, spendYear),
  }));

  subscriptions.sort((a, b) => {
    if (a.expire.key === 'forever' && b.expire.key !== 'forever') return 1;
    if (b.expire.key === 'forever' && a.expire.key !== 'forever') return -1;
    if (!a.expireDate) return 1;
    if (!b.expireDate) return -1;
    return String(a.expireDate).localeCompare(String(b.expireDate));
  });

  const active = subscriptions.filter((s) => s.expire.key !== 'expired');
  const expiring = subscriptions.filter((s) => s.expire.key === 'soon' || s.expire.key === 'warn' || s.expire.key === 'expired');
  const spend = subscriptions.reduce((acc, s) => acc + (s.spendThisYear || 0), 0);

  return {
    accounts,
    subscriptions,
    expiring,
    stats: {
      spendYear,
      accountCount: accounts.length,
      bankCount: accounts.filter((a) => a.kind === 'bank').length,
      subscriptionCount: subscriptions.length,
      activeCount: active.length,
      expiringCount: subscriptions.filter((s) => s.expire.key === 'soon' || s.expire.key === 'warn').length,
      expiredCount: subscriptions.filter((s) => s.expire.key === 'expired').length,
      spend,
    },
  };
}

export function createVaultAccount(input) {
  const app = String(input.app || '').trim();
  if (!app) throw new Error('应用名称不能为空');
  return insert(
    'vaultAccounts',
    {
      app: app.slice(0, 40),
      account: String(input.account || '').slice(0, 80),
      password: String(input.password || '').slice(0, 120),
      binding: String(input.binding || '').slice(0, 80),
      payPassword: String(input.payPassword || '').slice(0, 120),
      kind: input.kind === 'bank' ? 'bank' : 'app',
      note: String(input.note || '').slice(0, 120),
      cards: [],
    },
    'va',
  );
}

export function getVaultAccount(id) {
  return getDb().vaultAccounts.find((a) => a.id === id) || null;
}

export function addVaultCard(id, file) {
  const account = getVaultAccount(id);
  if (!account) throw new Error('账号不存在');
  return update('vaultAccounts', id, { cards: [...(account.cards || []), file].slice(0, 4) });
}

export function removeVaultCard(id, index) {
  const account = getVaultAccount(id);
  if (!account) throw new Error('账号不存在');
  const cards = [...(account.cards || [])];
  if (!Number.isInteger(index) || index < 0 || index >= cards.length) return null;
  const [removed] = cards.splice(index, 1);
  update('vaultAccounts', id, { cards });
  return removed || null;
}

export function editVaultAccount(id, patch) {
  if (!getDb().vaultAccounts.some((a) => a.id === id)) throw new Error('账号不存在');
  return update('vaultAccounts', id, {
    ...(patch.app !== undefined ? { app: String(patch.app).slice(0, 40) } : {}),
    ...(patch.account !== undefined ? { account: String(patch.account).slice(0, 80) } : {}),
    ...(patch.password !== undefined ? { password: String(patch.password).slice(0, 120) } : {}),
    ...(patch.binding !== undefined ? { binding: String(patch.binding).slice(0, 80) } : {}),
    ...(patch.payPassword !== undefined ? { payPassword: String(patch.payPassword).slice(0, 120) } : {}),
    ...(patch.kind !== undefined ? { kind: patch.kind === 'bank' ? 'bank' : 'app' } : {}),
    ...(patch.note !== undefined ? { note: String(patch.note).slice(0, 120) } : {}),
  });
}

export function deleteVaultAccount(id) {
  return remove('vaultAccounts', id);
}

export function createSubscription(input) {
  const provider = String(input.provider || '').trim();
  if (!provider) throw new Error('服务商不能为空');
  const forever = !!input.forever;
  return insert(
    'subscriptions',
    {
      provider: provider.slice(0, 40),
      service: String(input.service || '').slice(0, 60),
      account: String(input.account || '').slice(0, 80),
      amount: Math.max(0, Math.round((Number(input.amount) || 0) * 100) / 100),
      autoRenew: String(input.autoRenew || '无').slice(0, 20),
      binding: String(input.binding || '').slice(0, 80),
      purchaseDate: isValidDate(input.purchaseDate) ? input.purchaseDate : '',
      expireDate: forever ? '' : isValidDate(input.expireDate) ? input.expireDate : '',
      forever,
      status: forever ? '终身' : String(input.status || '').slice(0, 20),
      note: String(input.note || '').slice(0, 120),
    },
    'sub',
  );
}

export function editSubscription(id, patch) {
  if (!getDb().subscriptions.some((s) => s.id === id)) throw new Error('续费条目不存在');
  return update('subscriptions', id, {
    ...(patch.provider !== undefined ? { provider: String(patch.provider).slice(0, 40) } : {}),
    ...(patch.service !== undefined ? { service: String(patch.service).slice(0, 60) } : {}),
    ...(patch.account !== undefined ? { account: String(patch.account).slice(0, 80) } : {}),
    ...(patch.amount !== undefined ? { amount: Math.max(0, Math.round((Number(patch.amount) || 0) * 100) / 100) } : {}),
    ...(patch.autoRenew !== undefined ? { autoRenew: String(patch.autoRenew).slice(0, 20) } : {}),
    ...(patch.binding !== undefined ? { binding: String(patch.binding).slice(0, 80) } : {}),
    ...(patch.purchaseDate !== undefined ? { purchaseDate: isValidDate(patch.purchaseDate) ? patch.purchaseDate : '' } : {}),
    ...(patch.forever !== undefined ? { forever: !!patch.forever } : {}),
    ...(patch.expireDate !== undefined ? { expireDate: isValidDate(patch.expireDate) && !patch.forever ? patch.expireDate : '' } : {}),
    ...(patch.status !== undefined ? { status: String(patch.status).slice(0, 20) } : {}),
    ...(patch.note !== undefined ? { note: String(patch.note).slice(0, 120) } : {}),
  });
}

export function deleteSubscription(id) {
  return remove('subscriptions', id);
}
