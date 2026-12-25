import { writeJSON } from './write-json.js';
import express from 'express';
import {
  createAccount,
  createSnapshot,
  createTransaction,
  createTransfer,
  deleteAccount,
  deleteSnapshot,
  deleteTransaction,
  deleteTransfer,
  editAccount,
  editSnapshot,
  editTransaction,
  editTransfer,
  financeOverview,
  listSnapshots,
  listTransactions,
  listTransfers,
  syncRecurringTransactions,
  updateBudgets,
} from '../services/finance.js';
import { createInsurance, createInsuranceExpense, deleteInsurance, deleteInsuranceExpense, editInsurance, editInsuranceExpense, insuranceOverview } from '../services/insurance.js';
import { updateSettings } from '../store.js';

const router = express.Router();

// ---------- 金钱（余额台账） ----------
router.get('/finance', (req, res) => {
  syncRecurringTransactions();
  res.json({ ...financeOverview(), transactions: listTransactions(req.query) });
});

// 余额快照：某账户某天的余额，同账户同一天再次更新会覆盖当天记录
router.get('/finance/snapshots', (req, res) => res.json(listSnapshots(req.query)));
router.post('/finance/snapshots', writeJSON(req => createSnapshot(req.body)));
router.patch('/finance/snapshots/:id', writeJSON(req => editSnapshot(req.params.id, req.body)));
router.delete('/finance/snapshots/:id', writeJSON(req => ({ ok: deleteSnapshot(req.params.id) })));

// 储蓄 → 日常消费的极简转入记录
router.get('/finance/transfers', (req, res) => res.json(listTransfers(req.query)));
router.post('/finance/transfers', writeJSON(req => createTransfer(req.body)));
router.patch('/finance/transfers/:id', writeJSON(req => editTransfer(req.params.id, req.body)));
router.delete('/finance/transfers/:id', writeJSON(req => ({ ok: deleteTransfer(req.params.id) })));

// 日常消费月预算与房租（固定输入值）
router.patch('/finance/budget', writeJSON(req => ({ ...updateBudgets(req.body) })));

// 旧流水接口：保留路径与读写能力，供历史数据、自动续费和爱好联动继续使用
router.get('/transactions', (req, res) => {
  syncRecurringTransactions();
  res.json(listTransactions(req.query));
});
router.post('/transactions', writeJSON(req => createTransaction(req.body)));
router.patch('/transactions/:id', writeJSON(req => editTransaction(req.params.id, req.body)));
router.delete('/transactions/:id', writeJSON(req => ({ ok: deleteTransaction(req.params.id) })));

router.post('/accounts', writeJSON(req => createAccount(req.body)));
router.patch('/accounts/:id', writeJSON(req => editAccount(req.params.id, req.body)));
router.delete('/accounts/:id', writeJSON(req => ({ ok: deleteAccount(req.params.id) })));

// 金钱说明：记账规则 + 金钱管理原则，自由文本
router.patch('/finance/notes', writeJSON(req => {
  const rules = String(req.body?.rules ?? '').slice(0, 4000);
  const principles = String(req.body?.principles ?? '').slice(0, 4000);
  updateSettings({ moneyRules: rules, moneyPrinciples: principles });
  return { ok: true, rules, principles };
}));

// ---------- 社保公积金 ----------
router.get('/insurance', (req, res) => res.json(insuranceOverview()));
router.post('/insurance', writeJSON(req => createInsurance(req.body)));
router.patch('/insurance/:id', writeJSON(req => editInsurance(req.params.id, req.body)));
router.delete('/insurance/:id', writeJSON(req => ({ ok: deleteInsurance(req.params.id) })));
// 社保公积金支出：独立记录，不进入日常账目
router.post('/insurance-expenses', writeJSON(req => createInsuranceExpense(req.body)));
router.patch('/insurance-expenses/:id', writeJSON(req => editInsuranceExpense(req.params.id, req.body)));
router.delete('/insurance-expenses/:id', writeJSON(req => ({ ok: deleteInsuranceExpense(req.params.id) })));

export default router;
