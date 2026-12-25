/**
 * 把旧版流水账本转换为余额台账的最小兼容迁移。
 * 旧 transactions 集合保持不动，供旧接口与爱好联动继续使用。
 */

const VALID_BUCKETS = new Set(['savings', 'daily']);
const pad = n => String(n).padStart(2, '0');
const monthEnd = month => {
  const [year, index] = month.split('-').map(Number);
  return `${month}-${pad(new Date(year, index, 0).getDate())}`;
};

function isDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
}

function latestByDate(rows) {
  return [...rows].sort((a, b) =>
    a.date === b.date ? String(a.createdAt || '').localeCompare(String(b.createdAt || '')) : a.date.localeCompare(b.date));
}

export function migrateLegacyFinance(target) {
  const accounts = Array.isArray(target.accounts) ? target.accounts.filter(account => account?.id && VALID_BUCKETS.has(account.bucket)) : [];
  const byId = new Map(accounts.map(account => [account.id, account]));
  const transactions = (Array.isArray(target.transactions) ? target.transactions : [])
    .filter(row => row && byId.has(row.accountId) && isDate(row.date))
    .sort((a, b) => a.date === b.date ? String(a.createdAt || '').localeCompare(String(b.createdAt || '')) : a.date.localeCompare(b.date));
  const today = new Date().toISOString().slice(0, 10);
  const transfers = [];
  const snapshots = [];
  const createdAt = () => new Date().toISOString();

  for (const row of transactions) {
    if (row.type !== 'transfer') continue;
    const source = byId.get(row.accountId);
    const target = byId.get(row.targetAccountId);
    // 新模型只保留「储蓄 -> 日常消费」的极简转入。
    if (source?.bucket === 'savings' && target?.bucket === 'daily' && Number(row.amount) > 0) {
      transfers.push({
        id: String(row.id || '').replace(/^txn/, 'trf') || `trf_legacy${transfers.length + 1}`,
        date: row.date,
        amount: Math.round(Number(row.amount) * 100) / 100,
        note: String(row.note || '').slice(0, 120),
        source: 'legacy',
        createdAt: row.createdAt || createdAt(),
      });
    }
  }

  const buckets = new Map();
  for (const account of accounts) buckets.set(account.id, { account, rows: [] });
  // 旧版「余额」收入记录就是日常账户的显式余额快照，优先采用。
  for (const row of transactions) {
    if (row.type === 'income' && row.category === '余额' && Number.isFinite(Number(row.amount))) {
      const account = byId.get(row.accountId);
      if (account) {
        buckets.get(account.id).rows.push({
          id: `bal_legacy_${snapshots.length + 1}_${row.id || ''}`,
          accountId: account.id,
          date: row.date,
          balance: Math.round(Number(row.amount) * 100) / 100,
          note: String(row.note || '旧余额记录').slice(0, 120),
          source: 'legacy',
          createdAt: row.createdAt || createdAt(),
        });
      }
    }
  }
  for (const snapshot of [...buckets.values()].flatMap(bucket => bucket.rows)) snapshots.push(snapshot);

  for (const { account, rows } of buckets.values()) {
    if (rows.length) continue;
    const accountRows = transactions.filter(row => row.accountId === account.id || (row.type === 'transfer' && row.targetAccountId === account.id));
    if (!accountRows.length) continue;
    const balances = new Map([[account.id, Number(account.openingBalance) || 0]]);
    const add = (id, delta) => balances.set(id, (balances.get(id) || 0) + delta);
    const monthBalances = new Map();
    for (const row of accountRows) {
      const amount = Number(row.amount) || 0;
      if (row.type === 'income') add(row.accountId, amount);
      else if (row.type === 'expense') add(row.accountId, -amount);
      else if (row.type === 'transfer') {
        add(row.accountId, -amount);
        if (row.targetAccountId) add(row.targetAccountId, amount);
      }
      monthBalances.set(row.date.slice(0, 7), Number(balances.get(account.id)) || 0);
    }
    const months = [...monthBalances.keys()].sort();
    for (const month of months) {
      const date = month === today.slice(0, 7) ? today : monthEnd(month);
      if (date > today) continue;
      snapshots.push({
        id: `bal_legacy_${account.id}_${month}`,
        accountId: account.id,
        date,
        balance: Math.round((monthBalances.get(month) || 0) * 100) / 100,
        note: '由旧流水结转',
        source: 'legacy',
        createdAt: createdAt(),
      });
    }
  }

  // 同一账户同一天只保留最后一条，避免迁移产生重复快照。
  const deduped = new Map();
  for (const snapshot of latestByDate(snapshots)) deduped.set(snapshot.accountId + '|' + snapshot.date, snapshot);
  return {
    balanceSnapshots: [...deduped.values()],
    transfers: latestByDate(transfers),
  };
}
