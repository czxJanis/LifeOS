import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Set the storage root before importing any application modules.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lifeos-finance-defaults-'));
process.env.LIFE_OS_DATA_DIR = dir;
const { financeOverview } = await import('../server/services/finance.js');
const { getDb } = await import('../server/store.js');

test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('fresh data starts without preset budgets, accounts or spending estimates', () => {
  const db = getDb();
  assert.deepEqual(db.accounts, []);
  assert.deepEqual(db.transactions, []);
  const overview = financeOverview();
  assert.equal(overview.budget.daily, 0);
  assert.equal(overview.budget.rent, 0);
  assert.equal(overview.budget.dailyPct, null);
  assert.equal(overview.budget.dailyRemaining, null);
  assert.equal(overview.totals.dailySpent, null);
  assert.equal(fs.existsSync(path.join(dir, 'db.json')), false);
});
