import { SectionAnalysis } from '../components/SectionAnalysis';
import React from 'react';
import { PageHeader } from '../components/AppShell';
import { LineChart } from '../components/charts';
import { Empty, Icon, Loading, Modal, Tag, Track } from '../components/ui';
import { InsurancePanel } from '../components/InsurancePanel';
import { api } from '../lib/api';
import { useFetch } from '../lib/hooks';
import { money, monthLabel, shortDate, todayISO } from '../lib/format';
import { toast } from '../lib/toast';
import type { Account, BalanceSnapshot, FinanceOverview, Transfer } from '../types';

const SOURCE_LABEL: Record<string, string> = {
  manual: '手动',
  ai: 'AI',
  mobile: '手机',
  seed: '示例',
};

const emptySnapshot = { accountId: '', date: '', balance: '', note: '' };
const emptyTransfer = { date: '', amount: '', note: '' };

export function Finance() {
  const { data, loading } = useFetch<FinanceOverview>('/finance');
  const { data: snapshots } = useFetch<BalanceSnapshot[]>('/finance/snapshots');
  const [snapshotFilter, setSnapshotFilter] = React.useState('all');
  const [snapshotModal, setSnapshotModal] = React.useState<{ open: boolean; row?: BalanceSnapshot }>({ open: false });
  const [snapshotForm, setSnapshotForm] = React.useState({ ...emptySnapshot });
  const [transferModal, setTransferModal] = React.useState<{ open: boolean; row?: Transfer }>({ open: false });
  const [transferForm, setTransferForm] = React.useState({ ...emptyTransfer });
  const [budgetOpen, setBudgetOpen] = React.useState(false);
  const [budgetForm, setBudgetForm] = React.useState({ daily: '', rent: '' });
  const [saving, setSaving] = React.useState(false);
  const [notesOpen, setNotesOpen] = React.useState(false);
  const [notesForm, setNotesForm] = React.useState({ rules: '', principles: '' });

  if (loading || !data) {
    return (
      <>
        <PageHeader eyebrow="MONEY · 金钱" title="余额台账" />
        <div className="card"><Loading /></div>
      </>
    );
  }

  const budget = data.budget;
  const current = data.current;
  const accountMap = new Map(data.accounts.map((a) => [a.id, a.name]));
  const dailySeries = data.balanceSeries.find((s) => s.bucket === 'daily');
  const savingsSeries = data.balanceSeries.find((s) => s.bucket === 'savings');
  const usedPct = Math.min(1, Math.max(0, budget.dailyPct ?? 0));
  const overBudget = budget.dailyPct !== null && budget.dailyPct > 1;
  const hasDailyBudget = budget.daily > 0;
  const hasBudget = budget.daily > 0 || budget.rent > 0;
  const snapshotRows = (snapshots || [])
    .filter((row) => snapshotFilter === 'all' || row.accountId === snapshotFilter)
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date));

  const openSnapshot = (account?: Account, row?: BalanceSnapshot) => {
    if (row) {
      setSnapshotForm({
        accountId: row.accountId,
        date: row.date,
        balance: String(row.balance),
        note: row.note || '',
      });
    } else {
      const target = account || data.accounts.find((a) => a.bucket === 'daily') || data.accounts[0];
      setSnapshotForm({
        ...emptySnapshot,
        date: todayISO(),
        accountId: target?.id || '',
        balance: target ? String(target.balance) : '',
      });
    }
    setSnapshotModal({ open: true, row });
  };

  const saveSnapshot = async () => {
    if (!snapshotForm.accountId) return toast('请选择账户', 'error');
    if (!snapshotForm.date) return toast('请选择余额日期', 'error');
    if (snapshotForm.balance === '' || Number(snapshotForm.balance) < 0 || !Number.isFinite(Number(snapshotForm.balance))) {
      return toast('请填写有效的余额', 'error');
    }
    setSaving(true);
    try {
      const body = {
        accountId: snapshotForm.accountId,
        date: snapshotForm.date,
        balance: Number(snapshotForm.balance),
        note: snapshotForm.note,
      };
      if (snapshotModal.row) await api.patch(`/finance/snapshots/${snapshotModal.row.id}`, body);
      else await api.post('/finance/snapshots', body);
      toast(snapshotModal.row ? '已更新余额记录' : '已更新余额');
      setSnapshotModal({ open: false });
    } catch (err: any) {
      toast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const removeSnapshot = async (row: BalanceSnapshot) => {
    if (!window.confirm(`删除 ${row.date} 的余额记录（${money(row.balance)}）？`)) return;
    try {
      await api.del(`/finance/snapshots/${row.id}`);
      toast('已删除余额记录');
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const openTransfer = (row?: Transfer) => {
    if (row) {
      setTransferForm({ date: row.date, amount: String(row.amount), note: row.note || '' });
    } else {
      setTransferForm({ ...emptyTransfer, date: todayISO() });
    }
    setTransferModal({ open: true, row });
  };

  const saveTransfer = async () => {
    if (!transferForm.date) return toast('请选择转入日期', 'error');
    if (transferForm.amount === '' || Number(transferForm.amount) <= 0 || !Number.isFinite(Number(transferForm.amount))) {
      return toast('请填写有效的转入金额', 'error');
    }
    setSaving(true);
    try {
      const body = { date: transferForm.date, amount: Number(transferForm.amount), note: transferForm.note };
      if (transferModal.row) await api.patch(`/finance/transfers/${transferModal.row.id}`, body);
      else await api.post('/finance/transfers', body);
      toast(transferModal.row ? '已更新转入记录' : '已记录储蓄转入日常');
      setTransferModal({ open: false });
    } catch (err: any) {
      toast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const removeTransfer = async (row: Transfer) => {
    if (!window.confirm(`删除 ${row.date} 的转入记录（${money(row.amount)}）？`)) return;
    try {
      await api.del(`/finance/transfers/${row.id}`);
      toast('已删除转入记录');
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const openBudget = () => {
    setBudgetForm({ daily: String(budget.daily), rent: String(budget.rent) });
    setBudgetOpen(true);
  };

  const saveBudget = async () => {
    const daily = Number(budgetForm.daily);
    const rent = Number(budgetForm.rent);
    if (!Number.isFinite(daily) || daily < 0) return toast('日常消费预算需要为非负数', 'error');
    if (!Number.isFinite(rent) || rent < 0) return toast('房租需要为非负数', 'error');
    setSaving(true);
    try {
      await api.patch('/finance/budget', { daily, rent });
      toast('预算已保存');
      setBudgetOpen(false);
    } catch (err: any) {
      toast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const openNotes = () => {
    setNotesForm({ rules: data.rules || '', principles: data.principles || '' });
    setNotesOpen(true);
  };

  const saveNotes = async () => {
    try {
      await api.patch('/finance/notes', notesForm);
      toast('金钱说明已保存');
      setNotesOpen(false);
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="MONEY · 金钱"
        title="余额台账"
        desc="只关注两个账户的余额：储蓄、日常消费。当月日常消费 = 月初基准余额 + 本月转入 − 最新余额。"
        actions={
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button className="btn ghost sm" title="记账规则与金钱管理原则" aria-label="记账规则与金钱管理原则" onClick={openNotes}>
              <Icon name="book" size={14} />
            </button>
            <button className="btn sm" onClick={() => openTransfer()}><Icon name="arrow" size={14} /> 记转入</button>
            <button className="btn primary" onClick={() => openSnapshot()}><Icon name="edit" size={14} /> 更新余额</button>
          </div>
        }
      />

      <SectionAnalysis section="finance" title="财务分析" />

      <div className="grid grid-2" style={{ marginBottom: 18 }}>
        {data.accounts.map((account) => (
          <div key={account.id} className="card kpi fin-account" style={{ animationDelay: '60ms' }}>
            <div className="between" style={{ alignItems: 'center' }}>
              <div className="lbl">
                {account.bucket === 'savings' ? 'SAVINGS · 储蓄账户' : 'DAILY · 日常消费账户'}
              </div>
              <button className="btn sm" onClick={() => openSnapshot(account)}>
                <Icon name="edit" size={12} /> 更新余额
              </button>
            </div>
            <div className="val">{money(account.balance)}</div>
            <div className="sub">
              {account.hasSnapshot
                ? `截至 ${account.latestDate} 最新余额`
                : '尚未记录余额快照，暂显示开户余额'}
              {account.note ? ` · ${account.note}` : ''}
            </div>
          </div>
        ))}
      </div>

      <div className="bento" style={{ marginBottom: 24 }}>
        <div className="card span-12">
          <div className="card-head">
            <div>
              <div className="card-title">预算进度</div>
              <div className="card-sub">日常消费按余额推算 · 房租为固定输入值 · {monthLabel(data.month)}</div>
            </div>
            <div className="row" style={{ gap: 8, alignItems: 'center' }}>
              {hasBudget
                ? <Tag tone="gold">{money(budget.daily + budget.rent)} / 月</Tag>
                : <Tag tone="line">未设置预算</Tag>}
              <button className="btn sm" onClick={openBudget}>设置预算</button>
            </div>
          </div>
          <div className="budget-line">
            <div className="budget-meta">
              <span>日常消费</span>
              <b>
                {!hasDailyBudget
                  ? (budget.dailySpent === null ? '未设置预算' : `${money(budget.dailySpent)} · 未设置预算`)
                  : budget.dailySpent === null
                    ? '暂无法推算'
                    : `${money(budget.dailySpent)} / ${money(budget.daily)}${budget.estimated ? '（估算）' : ''}`}
              </b>
            </div>
            {hasDailyBudget ? (
              <>
                <Track value={usedPct} tone={overBudget ? 'rose' : undefined} />
                <div className="between" style={{ gap: 10, flexWrap: 'wrap' }}>
                  <span className="tiny muted">
                    {budget.hasDailyData && current.baselineBalance !== null && current.endBalance !== null
                      ? `月初基线 ${money(current.baselineBalance)}（${current.baselineDate || '估算'}）+ 本月转入 ${money(current.transfers)} − 最新余额 ${money(current.endBalance)}（${current.endDate || '估算'}）`
                      : '余额记录不足，补齐月初基准与近期余额后自动推算'}
                  </span>
                  {budget.dailyRemaining !== null && (
                    <span className="tiny" style={{ color: budget.dailyRemaining < 0 ? 'var(--danger, #b4636b)' : 'var(--muted)', fontWeight: 600 }}>
                      {budget.dailyRemaining < 0
                        ? `已超出 ${money(Math.abs(budget.dailyRemaining))}`
                        : `剩余 ${money(budget.dailyRemaining)}`}
                      {budget.dailyPct !== null ? ` · 已用 ${Math.round(budget.dailyPct * 100)}%` : ''}
                    </span>
                  )}
                </div>
              </>
            ) : (
              <span className="tiny muted">点击右上角「设置预算」填写日常消费预算后，这里会按余额推算显示进度。</span>
            )}
          </div>
          <div className="budget-line">
            <div className="budget-meta">
              <span>房租</span>
              <b>{budget.rent > 0 ? `${money(budget.rent)} / 月` : '未设置'}</b>
            </div>
            <span className="tiny muted">
              {budget.rent > 0 ? '固定输入值，直接展示并计入月度预算，不依赖流水记录。' : '点击右上角「设置预算」填写房租。'}
            </span>
          </div>
        </div>
      </div>

      <div className="section-head">
        <h2>余额曲线</h2>
        <span className="tiny muted">按日期记录余额快照，缺少月初或月末记录时可对照曲线估算</span>
      </div>

      <div className="bento" style={{ marginBottom: 24 }}>
        <div className="card span-7">
          <div className="card-head">
            <div>
              <div className="card-title">日常消费账户余额</div>
              <div className="card-sub">
                {dailySeries?.points.length ? `共 ${dailySeries.points.length} 条余额记录` : '尚未记录余额快照'}
              </div>
            </div>
            {budget.hasDailyBalance && <Tag tone="line">当前 {money(budget.dailyBalance)} · {shortDate(budget.dailyBalanceDate)}</Tag>}
          </div>
          {dailySeries?.points.length ? (
            <LineChart
              data={dailySeries.points.map((p) => ({ label: shortDate(p.date), value: p.balance }))}
              unit=" 元"
              height={220}
              color="#b9975b"
            />
          ) : (
            <Empty title="暂无日常余额曲线" hint="更新一次余额后即可看到曲线" action={<button className="btn sm" onClick={() => openSnapshot(data.accounts.find((a) => a.bucket === 'daily'))}>更新余额</button>} />
          )}
          {data.transfers.length > 0 && (
            <div className="fin-markers">
              <span className="tiny muted">转入标记</span>
              {data.transfers.slice(0, 6).map((t) => (
                <Tag key={t.id} tone="gold">{shortDate(t.date)} 转入 {money(t.amount)}</Tag>
              ))}
            </div>
          )}
        </div>

        <div className="card span-5">
          <div className="card-head">
            <div>
              <div className="card-title">储蓄账户余额</div>
              <div className="card-sub">
                {savingsSeries?.points.length ? `共 ${savingsSeries.points.length} 条余额记录` : '尚未记录余额快照'}
              </div>
            </div>
          </div>
          {savingsSeries?.points.length ? (
            <LineChart
              data={savingsSeries.points.map((p) => ({ label: shortDate(p.date), value: p.balance }))}
              unit=" 元"
              height={220}
              color="#006241"
            />
          ) : (
            <Empty title="暂无储蓄余额曲线" hint="更新一次余额后即可看到曲线" action={<button className="btn sm" onClick={() => openSnapshot(data.accounts.find((a) => a.bucket === 'savings'))}>更新余额</button>} />
          )}
        </div>
      </div>

      <div className="bento" style={{ marginBottom: 24 }}>
        <div className="card span-5">
          <div className="card-head">
            <div>
              <div className="card-title">储蓄 → 日常转入</div>
              <div className="card-sub">只记日期与金额，用于推算当月消费</div>
            </div>
            <button className="btn sm" onClick={() => openTransfer()}><Icon name="plus" size={13} /> 记转入</button>
          </div>
          {data.transfers.length ? (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>日期</th>
                    <th style={{ textAlign: 'right' }}>金额</th>
                    <th className="hide-sm">说明</th>
                    <th style={{ textAlign: 'right' }}>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {data.transfers.slice(0, 12).map((t) => (
                    <tr key={t.id}>
                      <td className="num">{shortDate(t.date)}</td>
                      <td className="num amount transfer" style={{ textAlign: 'right', fontWeight: 600 }}>{money(t.amount)}</td>
                      <td className="hide-sm truncate" style={{ maxWidth: 150, color: 'var(--muted)' }}>{t.note || '—'}</td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <button className="icon-btn" onClick={() => openTransfer(t)} aria-label="编辑转入"><Icon name="edit" size={15} /></button>
                        <button className="icon-btn" onClick={() => removeTransfer(t)} aria-label="删除转入"><Icon name="trash" size={15} /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty title="还没有转入记录" hint="每月从储蓄转入日常消费时记一笔" action={<button className="btn sm" onClick={() => openTransfer()}>记转入</button>} />
          )}
        </div>

        <div className="card span-7">
          <div className="card-head">
            <div>
              <div className="card-title">余额记录</div>
              <div className="card-sub">同账户同一天再次更新会覆盖当天记录</div>
            </div>
            <div className="row" style={{ gap: 8, alignItems: 'center' }}>
              <select className="select" style={{ width: 120 }} value={snapshotFilter} onChange={(e) => setSnapshotFilter(e.target.value)}>
                <option value="all">全部账户</option>
                {data.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
              <button className="btn sm" onClick={() => openSnapshot()}><Icon name="plus" size={13} /> 更新余额</button>
            </div>
          </div>
          {snapshotRows.length ? (
            <div className="table-wrap fin-snapshot-table">
              <table className="data">
                <thead>
                  <tr>
                    <th>日期</th>
                    <th>账户</th>
                    <th style={{ textAlign: 'right' }}>余额</th>
                    <th className="hide-sm">备注</th>
                    <th style={{ textAlign: 'right' }}>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {snapshotRows.map((row) => (
                    <tr key={row.id}>
                      <td className="num">{shortDate(row.date)}</td>
                      <td>{accountMap.get(row.accountId) || '—'}</td>
                      <td className="num" style={{ textAlign: 'right', fontWeight: 600 }}>{money(row.balance)}</td>
                      <td className="hide-sm truncate" style={{ maxWidth: 140, color: 'var(--muted)' }}>
                        {row.note || '—'}
                        {row.source && row.source !== 'manual' && (
                          <span className="tag" style={{ marginLeft: 6 }}>{SOURCE_LABEL[row.source] || row.source}</span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <button className="icon-btn" onClick={() => openSnapshot(undefined, row)} aria-label="编辑余额"><Icon name="edit" size={15} /></button>
                        <button className="icon-btn" onClick={() => removeSnapshot(row)} aria-label="删除余额"><Icon name="trash" size={15} /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty title="没有余额记录" hint="更新一次余额，建立月初基准与最新余额" action={<button className="btn sm" onClick={() => openSnapshot()}>更新余额</button>} />
          )}
        </div>
      </div>

      <InsurancePanel />

      <Modal
        open={snapshotModal.open}
        title={snapshotModal.row ? '编辑余额记录' : '更新余额'}
        sub="记录某账户某天的余额快照；同一天再次记录会覆盖当天数值。"
        onClose={() => setSnapshotModal({ open: false })}
        footer={
          <>
            <button className="btn" onClick={() => setSnapshotModal({ open: false })}>取消</button>
            <button className="btn primary" onClick={saveSnapshot} disabled={saving}>{saving ? '保存中…' : '保存'}</button>
          </>
        }
      >
        <div className="form-grid">
          <div className="field">
            <label>账户</label>
            <select className="select" value={snapshotForm.accountId} onChange={(e) => setSnapshotForm({ ...snapshotForm, accountId: e.target.value })}>
              {data.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          <div className="field">
            <label>余额日期</label>
            <input className="input" type="date" value={snapshotForm.date} onChange={(e) => setSnapshotForm({ ...snapshotForm, date: e.target.value })} />
          </div>
          <div className="field full">
            <label>当前余额（元）</label>
            <input
              className="input"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              placeholder="0.00"
              value={snapshotForm.balance}
              onChange={(e) => setSnapshotForm({ ...snapshotForm, balance: e.target.value })}
            />
          </div>
          <div className="field full">
            <label>备注</label>
            <input className="input" maxLength={120} placeholder="例如：月初基准、发薪后转入" value={snapshotForm.note} onChange={(e) => setSnapshotForm({ ...snapshotForm, note: e.target.value })} />
          </div>
        </div>
      </Modal>

      <Modal
        open={transferModal.open}
        title={transferModal.row ? '编辑转入记录' : '记一笔转入'}
        sub="只记录从储蓄账户转入日常消费账户的日期与金额。"
        onClose={() => setTransferModal({ open: false })}
        footer={
          <>
            <button className="btn" onClick={() => setTransferModal({ open: false })}>取消</button>
            <button className="btn primary" onClick={saveTransfer} disabled={saving}>{saving ? '保存中…' : '保存'}</button>
          </>
        }
      >
        <div className="form-grid">
          <div className="field">
            <label>转入日期</label>
            <input className="input" type="date" value={transferForm.date} onChange={(e) => setTransferForm({ ...transferForm, date: e.target.value })} />
          </div>
          <div className="field">
            <label>转入金额（元）</label>
            <input
              className="input"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              placeholder="0.00"
              value={transferForm.amount}
              onChange={(e) => setTransferForm({ ...transferForm, amount: e.target.value })}
            />
          </div>
          <div className="field full">
            <label>备注</label>
            <input className="input" maxLength={120} placeholder="例如：本月生活费" value={transferForm.note} onChange={(e) => setTransferForm({ ...transferForm, note: e.target.value })} />
          </div>
        </div>
      </Modal>

      <Modal
        open={budgetOpen}
        title="预算设置"
        sub="日常消费预算与房租均为固定输入值。"
        onClose={() => setBudgetOpen(false)}
        footer={
          <>
            <button className="btn" onClick={() => setBudgetOpen(false)}>取消</button>
            <button className="btn primary" onClick={saveBudget} disabled={saving}>{saving ? '保存中…' : '保存'}</button>
          </>
        }
      >
        <div className="form-grid">
          <div className="field">
            <label>月度日常消费预算（元）</label>
            <input
              className="input"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              value={budgetForm.daily}
              onChange={(e) => setBudgetForm({ ...budgetForm, daily: e.target.value })}
            />
          </div>
          <div className="field">
            <label>房租（元 / 月）</label>
            <input
              className="input"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              value={budgetForm.rent}
              onChange={(e) => setBudgetForm({ ...budgetForm, rent: e.target.value })}
            />
          </div>
        </div>
      </Modal>

      <Modal
        open={notesOpen}
        title="金钱说明"
        sub="记账规则与金钱管理原则，随时可以修改。"
        width={720}
        onClose={() => setNotesOpen(false)}
        footer={
          <>
            <button className="btn" onClick={() => setNotesOpen(false)}>取消</button>
            <button className="btn primary" onClick={saveNotes}>保存</button>
          </>
        }
      >
        <div className="fin-notes">
          <div className="fin-note-section">
            <label className="fin-note-label">记账规则</label>
            <textarea
              className="textarea fin-note-textarea"
              rows={8}
              placeholder={'例如：\n1. 每月 1 号更新两个账户余额\n2. 从储蓄转入日常时记一笔转入\n3. 缺少月初或月末余额时对照余额曲线估算'}
              value={notesForm.rules}
              onChange={(e) => setNotesForm({ ...notesForm, rules: e.target.value })}
            />
          </div>
          <div className="fin-note-section">
            <label className="fin-note-label">金钱管理原则</label>
            <textarea
              className="textarea fin-note-textarea"
              rows={8}
              placeholder={'例如：\n1. 先付给自己：每月收入到账先存 20%\n2. 只为一件事负债，且不超过月收入 3 倍\n3. 大额支出冷静 72 小时'}
              value={notesForm.principles}
              onChange={(e) => setNotesForm({ ...notesForm, principles: e.target.value })}
            />
          </div>
        </div>
      </Modal>
    </>
  );
}
