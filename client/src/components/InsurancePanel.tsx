import React from 'react';
import { Empty, Icon, Loading, Modal, Tag } from './ui';
import { Donut } from './charts';
import { api } from '../lib/api';
import { useFetch } from '../lib/hooks';
import { money, pct } from '../lib/format';
import { toast } from '../lib/toast';
import type { InsuranceExpense, InsuranceKind, InsuranceOverview, InsuranceRecord, InsuranceStatus } from '../types';

const KIND_COLORS: Record<InsuranceKind, string> = {
  pension: '#0f6b4f',
  medical: '#2f7f8c',
  unemployment: '#8a9a5b',
  injury: '#a06a44',
  maternity: '#b06a76',
  housing: '#b9975b',
};

const STATUS_TONES: Record<InsuranceStatus, 'emerald' | 'gold' | 'blue' | 'violet' | 'rose' | 'plain'> = {
  normal: 'emerald',
  pending: 'gold',
  transferable: 'blue',
  surplus: 'violet',
  frozen: 'rose',
  other: 'plain',
};

const STATUS_COLORS: Record<InsuranceStatus, string> = {
  normal: '#006241',
  pending: '#b9975b',
  transferable: '#c06a2e',
  surplus: '#7c6bb0',
  frozen: '#b4636b',
  other: '#9a9a92',
};

const REGION_COLORS = ['#006241', '#b9975b', '#4a7c8c', '#8c6b4a', '#6f8c78', '#7c6bb0', '#b4636b'];

type SplitView = 'region' | 'side' | 'status';

/** 单一按键循环切换色条拆分维度，底盘始终为险种 */
const SPLIT_MODES: { key: SplitView; label: string }[] = [
  { key: 'region', label: '按地区' },
  { key: 'side', label: '个人/单位' },
  { key: 'status', label: '按状态' },
];

const currentMonth = () => {
  const d = new Date();
  const off = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - off).toISOString().slice(0, 7);
};

const shortMonth = (month: string) => {
  if (!month) return '—';
  const [y, m] = month.split('-');
  return `${y} 年 ${Number(m)} 月`;
};

type FormState = {
  kind: InsuranceKind;
  month: string;
  status: InsuranceStatus;
  region: string;
  base: string;
  personalRatio: string;
  companyRatio: string;
  personal: string;
  company: string;
  note: string;
  startDate: string;
  autoBilling: boolean;
};

const emptyForm = (): FormState => ({
  kind: 'pension',
  month: currentMonth(),
  status: 'normal',
  region: '',
  base: '',
  personalRatio: '',
  companyRatio: '',
  personal: '',
  company: '',
  note: '',
  startDate: '',
  autoBilling: false,
});

type ExpenseForm = { date: string; kind: string; amount: string; note: string };

const todayISO = () => {
  const d = new Date();
  const off = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - off).toISOString().slice(0, 10);
};

/** 从基数与比例推算缴纳金额 */
const amountOf = (base: string, ratio: string) => {
  const b = Number(base) || 0;
  const r = Number(ratio) || 0;
  if (!b || !r) return '';
  return String(Math.round(b * r) / 100);
};

export function InsurancePanel() {
  const { data, loading, refresh } = useFetch<InsuranceOverview>('/insurance');
  const [modal, setModal] = React.useState<{ open: boolean; row?: InsuranceRecord }>({ open: false });
  const [form, setForm] = React.useState<FormState>(emptyForm);
  const [saving, setSaving] = React.useState(false);
  const [filter, setFilter] = React.useState({ kind: 'all', month: 'all', region: 'all', status: 'all' });
  const [filterOpen, setFilterOpen] = React.useState(false);
  const [view, setView] = React.useState<SplitView>('region');
  const [expenseModal, setExpenseModal] = React.useState<{ open: boolean; row?: InsuranceExpense }>({ open: false });
  const [expenseForm, setExpenseForm] = React.useState<ExpenseForm>({ date: todayISO(), kind: 'housing', amount: '', note: '' });
  const [expenseSaving, setExpenseSaving] = React.useState(false);

  if (loading || !data) {
    return (
      <div className="card" style={{ marginTop: 18 }}>
        <Loading label="正在读取五险一金" />
      </div>
    );
  }

  const kindMeta = new Map(data.kinds.map((k) => [k.key, k]));
  const kindLabel = (key: InsuranceKind) => kindMeta.get(key)?.label || key;
  const toggleKindFilter = (key: InsuranceKind) =>
    setFilter((f) => ({ ...f, kind: f.kind === key ? 'all' : key }));

  const regions = [...new Set(data.records.map((r) => r.region).filter(Boolean))];
  const recordMonths = data.records.map((r) => r.month);
  const monthsOptions = [...new Set(recordMonths)].sort().reverse();

  const statusMeta = new Map(data.statuses.map((s) => [s.key, s]));
  const regionColors = new Map<string, string>();
  regions.forEach((r, i) => regionColors.set(r, REGION_COLORS[i % REGION_COLORS.length]));
  regionColors.set('__none__', '#9a9a92');

  const partMeta = (key: string): { label: string; color: string } =>
    view === 'region'
      ? { label: key === '__none__' ? '未登记地区' : key, color: regionColors.get(key) || '#9a9a92' }
      : { label: statusMeta.get(key as InsuranceStatus)?.label || key, color: STATUS_COLORS[key as InsuranceStatus] || '#9a9a92' };

  /* 底盘固定为险种行，色条按当前维度拆分，长度仍为项目占比 */
  const projectRows = data.kinds.map((k) => {
    const kindRecords = data.records.filter((r) => r.kind === k.key);
    const value = kindRecords.reduce((s, r) => s + r.personal + r.company, 0);
    let parts: { key: string; label: string; color: string; value: number }[];
    if (view === 'side') {
      parts = [
        { key: 'personal', label: '个人缴纳', value: kindRecords.reduce((s, r) => s + r.personal, 0), color: '#0f6b4f' },
        { key: 'company', label: '单位缴纳', value: kindRecords.reduce((s, r) => s + r.company, 0), color: '#b9975b' },
      ];
    } else {
      const buckets = new Map<string, number>();
      for (const r of kindRecords) {
        const key = view === 'region' ? r.region || '__none__' : r.status;
        buckets.set(key, (buckets.get(key) || 0) + r.personal + r.company);
      }
      parts = [...buckets.entries()].map(([key, v]) => ({ key, value: v, ...partMeta(key) })).sort((a, b) => b.value - a.value);
    }
    return {
      key: k.key,
      label: k.label,
      color: KIND_COLORS[k.key],
      value,
      parts: parts.filter((p) => p.value > 0),
    };
  });
  const viewTotal = projectRows.reduce((s, x) => s + x.value, 0);
  const currentMode = SPLIT_MODES.find((m) => m.key === view) || SPLIT_MODES[0];
  const cycleView = () => {
    const i = SPLIT_MODES.findIndex((m) => m.key === view);
    setView(SPLIT_MODES[(i + 1) % SPLIT_MODES.length].key);
  };

  const legend = (() => {
    const map = new Map<string, { key: string; label: string; color: string }>();
    for (const row of projectRows) {
      for (const p of row.parts) if (!map.has(p.key)) map.set(p.key, { key: p.key, label: p.label, color: p.color });
    }
    const rank = (key: string) =>
      view === 'region'
        ? key === '__none__' ? 999 : regions.indexOf(key)
        : view === 'status'
          ? data.statuses.findIndex((s) => s.key === key)
          : key === 'personal' ? 0 : 1;
    return [...map.values()].sort((a, b) => rank(a.key) - rank(b.key));
  })();

  const activeFilters = [filter.kind, filter.month, filter.region, filter.status].filter((v) => v !== 'all').length;
  const resetFilters = () => setFilter({ kind: 'all', month: 'all', region: 'all', status: 'all' });

  const rows = data.records
    .filter((r) => (filter.kind === 'all' ? true : r.kind === filter.kind))
    .filter((r) => (filter.month === 'all' ? true : r.month === filter.month))
    .filter((r) => (filter.region === 'all' ? true : filter.region === '__none__' ? !r.region : r.region === filter.region))
    .filter((r) => (filter.status === 'all' ? true : r.status === filter.status));

  const patchForm = (patch: Partial<FormState>) => {
    setForm((prev) => {
      const next = { ...prev, ...patch };
      if ('base' in patch || 'personalRatio' in patch || 'companyRatio' in patch) {
        const personal = amountOf(next.base, next.personalRatio);
        const company = amountOf(next.base, next.companyRatio);
        if (personal !== '') next.personal = personal;
        if (company !== '') next.company = company;
      }
      return next;
    });
  };

  const openCreate = () => {
    const last = data.records[0];
    const base = last ? String(last.base) : '';
    const meta = kindMeta.get('pension');
    const personalRatio = String(meta?.personalRatio ?? '');
    const companyRatio = String(meta?.companyRatio ?? '');
    setForm({
      kind: 'pension',
      month: currentMonth(),
      status: 'normal',
      region: data.stats.latestHousing?.region || '',
      base,
      personalRatio,
      companyRatio,
      personal: amountOf(base, personalRatio),
      company: amountOf(base, companyRatio),
      note: '',
      startDate: '',
      autoBilling: false,
    });
    setModal({ open: true });
  };

  const openEdit = (row: InsuranceRecord) => {
    setForm({
      kind: row.kind,
      month: row.month,
      status: row.status || 'normal',
      region: row.region || '',
      base: String(row.base),
      personalRatio: String(row.personalRatio),
      companyRatio: String(row.companyRatio),
      personal: String(row.personal),
      company: String(row.company),
      note: row.note || '',
      startDate: row.startDate || '',
      autoBilling: !!row.autoBilling,
    });
    setModal({ open: true, row });
  };

  const switchKind = (key: InsuranceKind) => {
    const meta = kindMeta.get(key);
    patchForm({
      kind: key,
      personalRatio: String(meta?.personalRatio ?? ''),
      companyRatio: String(meta?.companyRatio ?? ''),
    });
  };

  const save = async () => {
    if (!form.month) return toast('请选择登记月份', 'error');
    const base = Number(form.base) || 0;
    const personal = Number(form.personal) || 0;
    const company = Number(form.company) || 0;
    if (!base && !personal && !company) return toast('请填写缴费基数或缴纳金额', 'error');
    setSaving(true);
    try {
      const body = {
        kind: form.kind,
        month: form.month,
        status: form.status,
        region: form.region.trim(),
        base,
        personalRatio: Number(form.personalRatio) || 0,
        companyRatio: Number(form.companyRatio) || 0,
        personal,
        company,
        note: form.note,
        startDate: form.startDate,
        autoBilling: form.autoBilling,
      };
      if (modal.row) await api.patch(`/insurance/${modal.row.id}`, body);
      else await api.post('/insurance', body);
      toast(modal.row ? '已更新缴纳记录' : '已登记缴纳记录');
      setModal({ open: false });
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (row: InsuranceRecord) => {
    try {
      await api.del(`/insurance/${row.id}`);
      toast('已删除');
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const openExpenseCreate = () => {
    setExpenseForm({ date: todayISO(), kind: data.expenses[0]?.kind || 'housing', amount: '', note: '' });
    setExpenseModal({ open: true });
  };

  const openExpenseEdit = (row: InsuranceExpense) => {
    setExpenseForm({ date: row.date, kind: row.kind, amount: String(row.amount), note: row.note || '' });
    setExpenseModal({ open: true, row });
  };

  const saveExpense = async () => {
    if (!expenseForm.date) return toast('请选择支出日期', 'error');
    if (!(Number(expenseForm.amount) > 0)) return toast('支出金额需要大于 0', 'error');
    setExpenseSaving(true);
    try {
      const body = {
        date: expenseForm.date,
        kind: expenseForm.kind,
        amount: Number(expenseForm.amount) || 0,
        note: expenseForm.note,
      };
      if (expenseModal.row) await api.patch(`/insurance-expenses/${expenseModal.row.id}`, body);
      else await api.post('/insurance-expenses', body);
      toast(expenseModal.row ? '已更新支出' : '已记录支出');
      setExpenseModal({ open: false });
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    } finally {
      setExpenseSaving(false);
    }
  };

  const removeExpense = async (row: InsuranceExpense) => {
    try {
      await api.del(`/insurance-expenses/${row.id}`);
      toast('已删除');
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  return (
    <>
      <div className="section-head">
        <h2>社保公积金</h2>
        <span className="tiny muted">五险一金 · 按月登记；概览条长按项目占比，颜色可按地区 / 缴费方 / 状态切换</span>
      </div>

      <div className="card ins-panel">
        <div className="card-head">
          <div>
            <div className="card-title">缴纳概览</div>
            <div className="card-sub">
              共 {data.stats.monthCount} 个月 · {data.stats.recordCount} 条记录
              {data.stats.latest ? ` · 最近登记 ${shortMonth(data.stats.latest.month)}` : ''}
            </div>
          </div>
          <button className="btn sm primary" onClick={openCreate}>
            <Icon name="plus" size={13} /> 登记缴纳
          </button>
        </div>

        {data.records.length === 0 ? (
          <Empty title="还没有缴纳记录" hint="登记一条后这里会生成可切换视角的构成分析" action={<button className="btn sm" onClick={openCreate}>登记缴纳</button>} />
        ) : (
          <>
            <div className="ins-overview-top">
              <button className="ins-split-btn" onClick={cycleView} aria-label="切换色条拆分维度">
                {currentMode.label}
                <em>点击切换</em>
              </button>
              <span className="tiny muted">
                条长仍为项目占比 · 色条按「{currentMode.label}」拆分 · 点击项目可筛选下方明细
              </span>
            </div>

            <div className="ins-overview">
              <Donut
                size={168}
                thickness={18}
                data={projectRows}
                center={
                  <div>
                    <div className="tiny muted">全部记录</div>
                    <div style={{ fontSize: 19.5, fontWeight: 640, marginTop: 2 }}>{money(viewTotal)}</div>
                  </div>
                }
              />
              <div className="ins-overview-list">
                {legend.length > 0 && (
                  <div className="ins-legend">
                    {legend.map((l) => (
                      <span key={l.key}>
                        <i style={{ background: l.color }} />
                        {l.label}
                      </span>
                    ))}
                  </div>
                )}
                {projectRows.map((row) => (
                  <div
                    key={row.key}
                    className={`ins-view-row clickable ${filter.kind === row.key ? 'active' : ''}`}
                    role="button"
                    tabIndex={0}
                    onClick={() => toggleKindFilter(row.key)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        toggleKindFilter(row.key);
                      }
                    }}
                    aria-pressed={filter.kind === row.key}
                  >
                    <div className="ins-view-row-head">
                      <span className="ins-view-label">
                        <i style={{ background: row.color }} />
                        {row.label}
                        <em>{pct(viewTotal ? row.value / viewTotal : 0, 1)}</em>
                      </span>
                      <span className="ins-view-money">{money(row.value)}</span>
                    </div>
                    <div className="ins-split-track">
                      <div
                        className="ins-split-bar"
                        style={{ width: `${viewTotal ? (row.value / viewTotal) * 100 : 0}%` }}
                      >
                        {row.parts.map((p) => (
                          <span
                            key={p.key}
                            className="ins-split-seg"
                            style={{ flexGrow: p.value, background: p.color }}
                            title={`${p.label} ${money(p.value)}`}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        <div className="hr" />

        <div className="between ins-filter-bar" style={{ marginBottom: 10 }}>
          <div className="card-title" style={{ fontSize: 15.5 }}>缴纳记录</div>
          <div className="row" style={{ gap: 10, alignItems: 'center' }}>
            <span className="tiny muted">{rows.length} 条</span>
            <div className="ins-filter-wrap">
              <button className="btn sm" onClick={() => setFilterOpen((v) => !v)} aria-expanded={filterOpen}>
                <Icon name="settings" size={13} />
                {activeFilters ? `筛选 · ${activeFilters}` : '筛选'}
              </button>
              {filterOpen && (
                <>
                  <div className="ins-filter-backdrop" onClick={() => setFilterOpen(false)} />
                  <div className="ins-filter-pop">
                    <div className="field">
                      <label>项目</label>
                      <select className="select" value={filter.kind} onChange={(e) => setFilter({ ...filter, kind: e.target.value })}>
                        <option value="all">全部项目</option>
                        {data.kinds.map((k) => (
                          <option key={k.key} value={k.key}>{k.label}</option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label>月份</label>
                      <select className="select" value={filter.month} onChange={(e) => setFilter({ ...filter, month: e.target.value })}>
                        <option value="all">全部月份</option>
                        {monthsOptions.map((m) => (
                          <option key={m} value={m}>{m}</option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label>地区</label>
                      <select className="select" value={filter.region} onChange={(e) => setFilter({ ...filter, region: e.target.value })}>
                        <option value="all">全部地区</option>
                        {regions.map((r) => (
                          <option key={r} value={r}>{r}</option>
                        ))}
                        <option value="__none__">未登记地区</option>
                      </select>
                    </div>
                    <div className="field">
                      <label>状态</label>
                      <select className="select" value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value })}>
                        <option value="all">全部状态</option>
                        {data.statuses.map((s) => (
                          <option key={s.key} value={s.key}>{s.label}</option>
                        ))}
                      </select>
                    </div>
                    <div className="between" style={{ marginTop: 4 }}>
                      <button className="btn sm" onClick={resetFilters}>重置</button>
                      <button className="btn sm primary" onClick={() => setFilterOpen(false)}>完成</button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {rows.length ? (
          <div className="table-wrap ins-table">
            <table className="data">
              <thead>
                <tr>
                  <th>月份</th>
                  <th>项目</th>
                  <th>状态</th>
                  <th className="hide-sm">地区</th>
                  <th style={{ textAlign: 'right' }}>基数</th>
                  <th style={{ textAlign: 'right' }}>个人</th>
                  <th style={{ textAlign: 'right' }}>单位</th>
                  <th style={{ textAlign: 'right' }}>合计</th>
                  <th className="hide-sm">备注</th>
                  <th style={{ textAlign: 'right' }}>操作</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="num">{r.month}</td>
                    <td>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <i className="ins-dot" style={{ background: KIND_COLORS[r.kind] }} />
                        {kindLabel(r.kind)}
                      </span>
                    </td>
                    <td><Tag tone={STATUS_TONES[r.status || 'normal']}>{data.statuses.find((s) => s.key === (r.status || 'normal'))?.label || '正常缴纳'}</Tag></td>
                    <td className="hide-sm">{r.region || '—'}</td>
                    <td className="num" style={{ textAlign: 'right' }}>{money(r.base)}</td>
                    <td className="num" style={{ textAlign: 'right' }}>{money(r.personal)}</td>
                    <td className="num" style={{ textAlign: 'right' }}>{money(r.company)}</td>
                    <td className="num" style={{ textAlign: 'right', fontWeight: 620 }}>{money((r.personal || 0) + (r.company || 0))}</td>
                    <td className="hide-sm truncate" style={{ maxWidth: 160, color: 'var(--muted)' }}>{r.note || '—'}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button className="icon-btn" onClick={() => openEdit(r)} aria-label="编辑"><Icon name="edit" size={15} /></button>
                      <button className="icon-btn" onClick={() => remove(r)} aria-label="删除"><Icon name="trash" size={15} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="没有匹配的缴纳记录" hint="调整筛选条件，或登记一条新的缴纳记录" />
        )}
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <div className="card-head">
          <div>
            <div className="card-title">社保公积金支出</div>
            <div className="card-sub">
              独立记录，不写入日常账目
              {data.stats.expenseCount ? ` · 共 ${data.stats.expenseCount} 笔 ${money(data.stats.expenseTotal)}` : ''}
            </div>
          </div>
          <button className="btn sm" onClick={openExpenseCreate}>
            <Icon name="plus" size={13} /> 记录支出
          </button>
        </div>

        {data.expenses.length ? (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>日期</th>
                  <th>项目</th>
                  <th style={{ textAlign: 'right' }}>金额</th>
                  <th className="hide-sm">备注</th>
                  <th style={{ textAlign: 'right' }}>操作</th>
                </tr>
              </thead>
              <tbody>
                {data.expenses.map((r) => (
                  <tr key={r.id}>
                    <td className="num">{r.date}</td>
                    <td>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <i className="ins-dot" style={{ background: KIND_COLORS[r.kind as InsuranceKind] || '#9a9a92' }} />
                        {r.label || kindLabel(r.kind as InsuranceKind)}
                      </span>
                    </td>
                    <td className="num" style={{ textAlign: 'right' }}>{money(r.amount)}</td>
                    <td className="hide-sm truncate" style={{ maxWidth: 200, color: 'var(--muted)' }}>{r.note || '—'}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button className="icon-btn" onClick={() => openExpenseEdit(r)} aria-label="编辑"><Icon name="edit" size={15} /></button>
                      <button className="icon-btn" onClick={() => removeExpense(r)} aria-label="删除"><Icon name="trash" size={15} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="还没有支出记录" hint="把每月实际缴纳的社保、公积金单独记在这里，不会混进日常账目" action={<button className="btn sm" onClick={openExpenseCreate}>记录支出</button>} />
        )}
      </div>

      <Modal
        open={expenseModal.open}
        title={expenseModal.row ? '编辑支出' : '记录支出'}
        sub="只在本模块统计，不写入日常账目流水。"
        onClose={() => setExpenseModal({ open: false })}
        footer={
          <>
            <button className="btn" onClick={() => setExpenseModal({ open: false })}>取消</button>
            <button className="btn primary" onClick={saveExpense} disabled={expenseSaving}>{expenseSaving ? '保存中…' : '保存'}</button>
          </>
        }
      >
        <div className="form-grid">
          <div className="field">
            <label>支出日期</label>
            <input className="input" type="date" value={expenseForm.date} onChange={(e) => setExpenseForm({ ...expenseForm, date: e.target.value })} />
          </div>
          <div className="field">
            <label>项目</label>
            <select className="select" value={expenseForm.kind} onChange={(e) => setExpenseForm({ ...expenseForm, kind: e.target.value })}>
              {data.kinds.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
              <option value="other">其他</option>
            </select>
          </div>
          <div className="field">
            <label>金额（元）</label>
            <input className="input" type="number" inputMode="decimal" step="0.01" placeholder="例如 1200" value={expenseForm.amount} onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })} />
          </div>
          <div className="field full">
            <label>备注</label>
            <input className="input" placeholder="例如：本月个人缴纳部分" value={expenseForm.note} onChange={(e) => setExpenseForm({ ...expenseForm, note: e.target.value })} />
          </div>
        </div>
      </Modal>

      <Modal
        open={modal.open}
        title={modal.row ? '编辑缴纳记录' : '登记缴纳'}
        sub="按月份登记五险一金，住房公积金可以单独记录缴存地区。"
        onClose={() => setModal({ open: false })}
        footer={
          <>
            <button className="btn" onClick={() => setModal({ open: false })}>取消</button>
            <button className="btn primary" onClick={save} disabled={saving}>{saving ? '保存中…' : '保存'}</button>
          </>
        }
      >
        <div className="form-grid">
          <div className="field full">
            <label>项目</label>
            <div className="chip-group">
              {data.kinds.map((k) => (
                <button key={k.key} className={`chip ${form.kind === k.key ? 'active' : ''}`} onClick={() => switchKind(k.key)}>
                  {k.short}
                </button>
              ))}
            </div>
          </div>
          <div className="field full">
            <label>状态</label>
            <div className="chip-group">
              {data.statuses.map((s) => (
                <button
                  key={s.key}
                  className={`chip ${form.status === s.key ? 'active' : ''}`}
                  onClick={() => patchForm({ status: s.key })}
                >
                  {s.label}
                </button>
              ))}
            </div>
            {form.status !== 'normal' && <div className="ins-hint">该状态不计入图表与月度累计</div>}
          </div>
          <div className="field">
            <label>月份</label>
            <input className="input" type="month" value={form.month} onChange={(e) => patchForm({ month: e.target.value })} />
          </div>
          <div className="field">
            <label>{form.kind === 'housing' ? '缴存地区' : '参保地区'}</label>
            <input
              className="input"
              placeholder={form.kind === 'housing' ? '例如：上海、杭州' : '例如：上海（可留空）'}
              value={form.region}
              onChange={(e) => patchForm({ region: e.target.value })}
            />
          </div>
          <div className="field">
            <label>缴费基数（元）</label>
            <input className="input" type="number" inputMode="decimal" placeholder="例如 15000" value={form.base} onChange={(e) => patchForm({ base: e.target.value })} />
          </div>
          <div className="field">
            <label>个人比例（%）</label>
            <input className="input" type="number" inputMode="decimal" step="0.5" value={form.personalRatio} onChange={(e) => patchForm({ personalRatio: e.target.value })} />
          </div>
          <div className="field">
            <label>单位比例（%）</label>
            <input className="input" type="number" inputMode="decimal" step="0.5" value={form.companyRatio} onChange={(e) => patchForm({ companyRatio: e.target.value })} />
          </div>
          <div className="field">
            <label>个人缴纳（元）</label>
            <input className="input" type="number" inputMode="decimal" placeholder="按基数比例自动计算" value={form.personal} onChange={(e) => patchForm({ personal: e.target.value })} />
          </div>
          <div className="field">
            <label>单位缴纳（元）</label>
            <input className="input" type="number" inputMode="decimal" placeholder="按基数比例自动计算" value={form.company} onChange={(e) => patchForm({ company: e.target.value })} />
          </div>
          <div className="field">
            <label>合计（元）</label>
            <input
              className="input ins-total-input"
              readOnly
              value={money((Number(form.personal) || 0) + (Number(form.company) || 0))}
            />
          </div>
          <div className={`fin-autorenew ${form.autoBilling ? 'on' : ''}`}>
            <div className="fin-autorenew-head">
              <div className="row" style={{ alignItems: 'center', gap: 10 }}>
                <button
                  className={`chip ${form.autoBilling ? 'active' : ''}`}
                  onClick={() => patchForm({ autoBilling: !form.autoBilling })}
                  style={{ margin: 0 }}
                >
                  {form.autoBilling ? '逐月自动续费 · 已开启' : '逐月自动续费 · 关闭'}
                </button>
              </div>
              <span className="tiny muted">开启后，从发生时间起每月自动生成缴纳记录</span>
            </div>
            <div className={`fin-autorenew-body ${form.autoBilling ? '' : 'dim'}`}>
              <div className="field" style={{ margin: 0 }}>
                <label>发生时间</label>
                <input
                  className="input"
                  type="date"
                  placeholder="起始缴纳日期"
                  value={form.startDate}
                  onChange={(e) => patchForm({ startDate: e.target.value })}
                />
              </div>
            </div>
          </div>
          <div className="field full">
            <label>备注</label>
            <input className="input" placeholder="例如：基数调整、补缴" value={form.note} onChange={(e) => patchForm({ note: e.target.value })} />
          </div>
        </div>
      </Modal>
    </>
  );
}
