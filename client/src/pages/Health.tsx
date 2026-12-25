import { SectionAnalysis } from '../components/SectionAnalysis';
import React from 'react';
import { PageHeader } from '../components/AppShell';
import { Empty, Icon, Loading, Tag } from '../components/ui';
import { api } from '../lib/api';
import { useFetch } from '../lib/hooks';
import { shortDate, todayISO } from '../lib/format';
import { toast } from '../lib/toast';
import type { HealthCheckup, HealthEpisode, HealthMetricType, HealthPeriod, HealthSummary, PeriodFlow, PeriodPain } from '../types';

interface MetricMeta {
  key: HealthMetricType;
  label: string;
  unit: string;
  min: number;
  max: number;
  min2?: number;
  max2?: number;
  dual?: boolean;
  step: string;
  range: string;
}

const METRIC_TYPES: MetricMeta[] = [
  { key: 'bloodPressure', label: '血压', unit: 'mmHg', min: 90, max: 120, min2: 60, max2: 80, dual: true, step: '1', range: '90–120 / 60–80' },
  { key: 'heartRate', label: '心率', unit: 'bpm', min: 60, max: 100, step: '1', range: '60–100' },
  { key: 'bloodSugar', label: '血糖', unit: 'mmol/L', min: 3.9, max: 6.1, step: '0.1', range: '3.9–6.1' },
  { key: 'temperature', label: '体温', unit: '°C', min: 36, max: 37.3, step: '0.1', range: '36.0–37.3' },
  { key: 'oxygen', label: '血氧', unit: '%', min: 95, max: 100, step: '1', range: '95–100' },
  { key: 'uricAcid', label: '尿酸', unit: 'μmol/L', min: 0, max: 420, step: '1', range: '0–420' },
  { key: 'cholesterol', label: '总胆固醇', unit: 'mmol/L', min: 0, max: 5.2, step: '0.1', range: '0–5.2' },
];

const EPISODE_TYPES = ['感冒', '发烧', '肠胃', '头痛', '过敏', '外伤', '其他'];
const SEVERITIES: HealthEpisode['severity'][] = ['轻', '中', '重'];

const CHECKUP_TYPES = ['体检', '洗牙', '妇科检查', '眼科检查', '口腔检查', '其他'];
const FLOW_LEVELS: PeriodFlow[] = ['少', '中', '多'];
const PAIN_LEVELS: PeriodPain[] = ['无', '轻', '中', '重'];
const PERIOD_SYMPTOM_PRESETS = ['痛经', '腰酸', '乏力', '头痛', '情绪低落', '乳房胀痛', '腹胀'];

const STATUS_META = {
  normal: { label: '正常', tone: 'emerald' },
  high: { label: '偏高', tone: 'rose' },
  low: { label: '偏低', tone: 'gold' },
} as const;

const STATUS_COLOR = { normal: '#006241', high: '#c82014', low: '#b9975b' };

const fmt = (n: number) => String(Math.round(n * 10) / 10);

function metricStatus(meta: MetricMeta, value: number, value2?: number): 'normal' | 'high' | 'low' {
  if (meta.dual) {
    if (value > meta.max || (value2 ?? 0) > (meta.max2 ?? Infinity)) return 'high';
    if (value < meta.min || (value2 ?? 0) < (meta.min2 ?? 0)) return 'low';
    return 'normal';
  }
  if (value > meta.max) return 'high';
  if (value < meta.min) return 'low';
  return 'normal';
}

const emptyEpisodeForm = () => ({
  name: '',
  type: '感冒',
  startDate: todayISO(),
  severity: '中' as HealthEpisode['severity'],
  symptoms: '',
  medication: '',
  hospital: '',
  cost: '',
  note: '',
});

const emptyCheckupForm = () => ({
  type: '体检',
  date: todayISO(),
  hospital: '',
  items: '',
  abnormal: '',
  cost: '',
  note: '',
  nextDate: '',
});

const emptyPeriodForm = () => ({
  startDate: todayISO(),
  endDate: '',
  flow: '中' as PeriodFlow,
  pain: '无' as PeriodPain,
  symptoms: '',
  note: '',
});

/** 指标趋势：浅色带为正常区间，双值时虚线为第二个值（舒张压） */
function TrendChart({ points, meta }: { points: { date: string; value: number; value2?: number }[]; meta: MetricMeta }) {
  if (!points.length) {
    return (
      <div className="health-chart health-chart-empty">
        <Empty title="还没有记录" hint={`保存一次${meta.label}后，这里会显示趋势。`} />
      </div>
    );
  }

  const W = 380;
  const H = 200;
  const padL = 38;
  const padR = 14;
  const padT = 22;
  const padB = 28;
  const values = points.flatMap((p) => (meta.dual && p.value2 ? [p.value, p.value2] : [p.value]));
  const lo = Math.min(...values, meta.min, meta.min2 ?? meta.min);
  const hi = Math.max(...values, meta.max, meta.max2 ?? meta.max);
  const span = hi - lo || 1;
  const yMin = lo - span * 0.18;
  const yMax = hi + span * 0.18;
  const x = (i: number) => (points.length === 1 ? (padL + W - padR) / 2 : padL + (i * (W - padL - padR)) / (points.length - 1));
  const y = (v: number) => padT + (1 - (v - yMin) / (yMax - yMin)) * (H - padT - padB);
  const mainLine = points.map((p, i) => `${x(i)},${y(p.value)}`).join(' ');
  const secondLine = meta.dual ? points.map((p, i) => `${x(i)},${y(p.value2 ?? 0)}`).join(' ') : '';
  const bandTop = y(meta.max);
  const bandHeight = Math.max(0, y(meta.min) - bandTop);
  const band2Top = y(meta.max2 ?? meta.max);
  const band2Height = Math.max(0, y(meta.min2 ?? meta.min) - band2Top);

  return (
    <svg className="health-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${meta.label}趋势图`}>
      <rect x={padL} y={padT} width={W - padL - padR} height={H - padT - padB} fill="rgba(0, 0, 0, 0.015)" />
      <rect x={padL} y={bandTop} width={W - padL - padR} height={bandHeight} fill="rgba(0, 98, 65, 0.09)" />
      {meta.dual && <rect x={padL} y={band2Top} width={W - padL - padR} height={band2Height} fill="rgba(0, 98, 65, 0.05)" />}
      <line x1={padL} y1={y(meta.min)} x2={W - padR} y2={y(meta.min)} stroke="rgba(0, 98, 65, 0.28)" strokeWidth="1" strokeDasharray="3 4" />
      <line x1={padL} y1={y(meta.max)} x2={W - padR} y2={y(meta.max)} stroke="rgba(0, 98, 65, 0.28)" strokeWidth="1" strokeDasharray="3 4" />
      <text x={padL - 7} y={y(meta.max)} textAnchor="end" dominantBaseline="middle" fontSize="10" fill="var(--muted)">{meta.max}</text>
      <text x={padL - 7} y={y(meta.min)} textAnchor="end" dominantBaseline="middle" fontSize="10" fill="var(--muted)">{meta.min}</text>

      {meta.dual && (
        <polyline points={secondLine} fill="none" stroke="#b9975b" strokeWidth="1.4" strokeDasharray="4 3" strokeLinejoin="round" opacity="0.7" />
      )}
      {points.length > 1 && <polyline points={mainLine} fill="none" stroke="#006241" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" />}

      {points.map((p, i) => {
        const status = metricStatus(meta, p.value, p.value2);
        return (
          <g key={`${p.date}-${i}`}>
            {meta.dual && (
              <circle cx={x(i)} cy={y(p.value2 ?? 0)} r="2.6" fill="#b9975b" stroke="#fff" strokeWidth="1.2" />
            )}
            <circle cx={x(i)} cy={y(p.value)} r="3.4" fill={STATUS_COLOR[status]} stroke="#fff" strokeWidth="1.4" />
            <text x={x(i)} y={y(p.value) - 7} textAnchor="middle" fontSize="10" fill="var(--ink-soft)">{fmt(p.value)}</text>
            <title>{`${p.date} · ${fmt(p.value)}${meta.dual && p.value2 ? ` / ${fmt(p.value2)}` : ''} ${meta.unit}`}</title>
          </g>
        );
      })}

      <text x={x(0)} y={H - 9} textAnchor="start" fontSize="10" fill="var(--muted)">{shortDate(points[0].date)}</text>
      {points.length > 1 && (
        <text x={x(points.length - 1)} y={H - 9} textAnchor="end" fontSize="10" fill="var(--muted)">{shortDate(points[points.length - 1].date)}</text>
      )}
    </svg>
  );
}

export function Health() {
  const summaryReq = useFetch<HealthSummary>('/health/summary');
  const data = summaryReq.data;
  const metricRef = React.useRef<HTMLDivElement>(null);

  const [episodeOpen, setEpisodeOpen] = React.useState(false);
  const [editingEpisode, setEditingEpisode] = React.useState<HealthEpisode | null>(null);
  const [episodeForm, setEpisodeForm] = React.useState(emptyEpisodeForm);

  const [checkupOpen, setCheckupOpen] = React.useState(false);
  const [editingCheckup, setEditingCheckup] = React.useState<HealthCheckup | null>(null);
  const [checkupForm, setCheckupForm] = React.useState(emptyCheckupForm);

  const [periodOpen, setPeriodOpen] = React.useState(false);
  const [editingPeriod, setEditingPeriod] = React.useState<HealthPeriod | null>(null);
  const [periodForm, setPeriodForm] = React.useState(emptyPeriodForm);

  const [metricType, setMetricType] = React.useState<HealthMetricType>('bloodPressure');
  const [metricForm, setMetricForm] = React.useState({ date: todayISO(), value: '', value2: '', note: '' });
  const meta = METRIC_TYPES.find((item) => item.key === metricType) || METRIC_TYPES[0];

  if (summaryReq.loading || !data) {
    return (
      <>
        <PageHeader eyebrow="HEALTH · 健康" title="健康" />
        <div className="card"><Loading /></div>
      </>
    );
  }

  const refresh = summaryReq.refresh;
  const periodsVisible = data.periodsVisible !== false;
  const active = data.episodes.find((episode) => episode.status === 'active') || null;
  const latest = data.latest[metricType];
  const typeMetrics = data.metrics.filter((metric) => metric.type === metricType).slice(0, 10);
  const trendPoints = (data.trends[metricType] || []).slice(-12);
  const year = todayISO().slice(0, 4);
  const yearEpisodes = data.episodes.filter((episode) => episode.startDate.startsWith(year)).length;

  const openEpisode = (row?: HealthEpisode) => {
    setEditingEpisode(row || null);
    setEpisodeForm(
      row
        ? {
            name: row.name,
            type: row.type,
            startDate: row.startDate,
            severity: row.severity,
            symptoms: row.symptoms.join('、'),
            medication: row.medication,
            hospital: row.hospital,
            cost: row.cost ? String(row.cost) : '',
            note: row.note,
          }
        : emptyEpisodeForm(),
    );
    setEpisodeOpen(true);
  };

  const closeEpisode = () => {
    setEpisodeOpen(false);
    setEditingEpisode(null);
    setEpisodeForm(emptyEpisodeForm());
  };

  const saveEpisode = async () => {
    if (!episodeForm.name.trim()) return toast('请填写病名', 'error');
    try {
      const payload = { ...episodeForm, cost: Number(episodeForm.cost) || 0 };
      if (editingEpisode) await api.patch(`/health/episodes/${editingEpisode.id}`, payload);
      else await api.post('/health/episodes', payload);
      toast(editingEpisode ? '生病记录已更新' : '生病记录已保存');
      closeEpisode();
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const recover = async (row: HealthEpisode) => {
    try {
      await api.post(`/health/episodes/${row.id}/recover`, { endDate: todayISO() });
      toast(`${row.name} 已标记康复`);
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const removeEpisode = async (row: HealthEpisode) => {
    try {
      await api.del(`/health/episodes/${row.id}`);
      toast('已删除');
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const switchMetricType = (key: HealthMetricType) => {
    setMetricType(key);
    setMetricForm((form) => ({ ...form, value: '', value2: '' }));
  };

  const saveMetric = async () => {
    try {
      const payload: Record<string, unknown> = {
        type: metricType,
        date: metricForm.date,
        value: Number(metricForm.value),
        note: metricForm.note,
      };
      if (meta.dual) payload.value2 = Number(metricForm.value2);
      await api.post('/health/metrics', payload);
      toast(`${meta.label}已记录`);
      setMetricForm({ date: todayISO(), value: '', value2: '', note: '' });
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const removeMetric = async (id: string) => {
    try {
      await api.del(`/health/metrics/${id}`);
      toast('已删除');
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  /* ---------------- 检查记录 ---------------- */
  const openCheckup = (row?: HealthCheckup) => {
    setEditingCheckup(row || null);
    setCheckupForm(
      row
        ? {
            type: row.type,
            date: row.date,
            hospital: row.hospital,
            items: row.items.join('、'),
            abnormal: row.abnormal,
            cost: row.cost ? String(row.cost) : '',
            note: row.note,
            nextDate: row.nextDate,
          }
        : emptyCheckupForm(),
    );
    setCheckupOpen(true);
  };

  const closeCheckup = () => {
    setCheckupOpen(false);
    setEditingCheckup(null);
    setCheckupForm(emptyCheckupForm());
  };

  const saveCheckup = async () => {
    try {
      const payload = { ...checkupForm, cost: Number(checkupForm.cost) || 0 };
      if (editingCheckup) await api.patch(`/health/checkups/${editingCheckup.id}`, payload);
      else await api.post('/health/checkups', payload);
      toast(editingCheckup ? '检查记录已更新' : '检查记录已保存');
      closeCheckup();
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const removeCheckup = async (row: HealthCheckup) => {
    try {
      await api.del(`/health/checkups/${row.id}`);
      toast('已删除');
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  /* ---------------- 经期记录 ---------------- */
  const openPeriod = (row?: HealthPeriod) => {
    setEditingPeriod(row || null);
    setPeriodForm(
      row
        ? {
            startDate: row.startDate,
            endDate: row.endDate,
            flow: row.flow,
            pain: row.pain,
            symptoms: row.symptoms.join('、'),
            note: row.note,
          }
        : emptyPeriodForm(),
    );
    setPeriodOpen(true);
  };

  const closePeriod = () => {
    setPeriodOpen(false);
    setEditingPeriod(null);
    setPeriodForm(emptyPeriodForm());
  };

  const savePeriod = async () => {
    try {
      if (editingPeriod) await api.patch(`/health/periods/${editingPeriod.id}`, periodForm);
      else await api.post('/health/periods', periodForm);
      toast(editingPeriod ? '经期记录已更新' : '经期记录已保存');
      closePeriod();
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const finishPeriod = async (row: HealthPeriod) => {
    try {
      await api.post(`/health/periods/${row.id}/finish`, { endDate: todayISO() });
      toast('已标记经期结束');
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const removePeriod = async (row: HealthPeriod) => {
    try {
      await api.del(`/health/periods/${row.id}`);
      toast('已删除');
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const focusMetrics = () => {
    metricRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    metricRef.current?.querySelector<HTMLInputElement>('input[type="number"]')?.focus();
  };

  return (
    <>
      <PageHeader
        eyebrow="HEALTH · 健康"
        title="健康"
        desc={periodsVisible ? '记录生病过程、身体指标、体检检查与经期情况，观察恢复与趋势。' : '记录生病过程、身体指标与体检检查，观察恢复与趋势。'}
        actions={
          <>
            <button className="btn primary" onClick={() => openEpisode()}><Icon name="plus" size={14} /> 记录生病</button>
            <button className="btn ghost sm" onClick={() => openCheckup()}><Icon name="plus" size={13} /> 记录检查</button>
            {periodsVisible && <button className="btn ghost sm" onClick={() => openPeriod()}><Icon name="plus" size={13} /> 记录经期</button>}
            <button className="btn ghost sm" onClick={focusMetrics}><Icon name="plus" size={13} /> 记录指标</button>
          </>
        }
      />

      <SectionAnalysis section="health" title="健康记录分析" />

      <div className="stat-strip health-stats">
        <div className={`card flat stat-cell ${active ? 'alert' : ''}`}>
          <span className="stat-label">当前状态</span>
          <span className="stat-value sm">{active ? `生病中 · 第 ${active.days} 天` : '健康'}</span>
          <span className="stat-sub">{active ? active.name : '暂无进行中的记录'}</span>
        </div>
        <div className="card flat stat-cell">
          <span className="stat-label">今年生病</span>
          <span className="stat-value sm">{yearEpisodes} 次</span>
          <span className="stat-sub">共 {data.stats.sickDaysThisYear} 天</span>
        </div>
        <div className="card flat stat-cell">
          <span className="stat-label">最近一次</span>
          <span className="stat-value sm">{data.stats.lastEpisode ? data.stats.lastEpisode.name : '—'}</span>
          <span className="stat-sub">{data.stats.lastEpisode ? shortDate(data.stats.lastEpisode.date) : '还没有生病记录'}</span>
        </div>
        <div className={`card flat stat-cell ${data.stats.anomalyCount > 0 ? 'alert' : ''}`}>
          <span className="stat-label">指标异常</span>
          <span className="stat-value sm">{data.stats.anomalyCount > 0 ? `${data.stats.anomalyCount} 项` : '全部正常'}</span>
          <span className="stat-sub">按每种指标的最新记录判断</span>
        </div>
      </div>

      <div className="section-head">
        <h2>生病记录</h2>
        <span className="tiny muted">共 {data.stats.episodeCount} 次</span>
      </div>

      <div className="card">
        <div className="card-head">
          <div>
            <div className="card-title">生病过程</div>
            <div className="card-sub">记录症状与用药；进行中的记录可以一键标记康复。</div>
          </div>
          <button className="btn sm" onClick={() => openEpisode()}><Icon name="plus" size={13} /> 记录生病</button>
        </div>

        {episodeOpen && (
          <div className="health-episode-form">
            <div className="form-grid">
              <div className="field">
                <label>病名</label>
                <input className="input" maxLength={30} value={episodeForm.name} onChange={(e) => setEpisodeForm({ ...episodeForm, name: e.target.value })} placeholder="例如：急性肠胃炎" />
              </div>
              <div className="field">
                <label>类型</label>
                <select className="select" value={episodeForm.type} onChange={(e) => setEpisodeForm({ ...episodeForm, type: e.target.value })}>
                  {EPISODE_TYPES.map((type) => <option key={type}>{type}</option>)}
                </select>
              </div>
              <div className="field">
                <label>开始日期</label>
                <input className="input" type="date" value={episodeForm.startDate} onChange={(e) => setEpisodeForm({ ...episodeForm, startDate: e.target.value })} />
              </div>
              <div className="field">
                <label>严重程度</label>
                <div className="chip-group health-severity">
                  {SEVERITIES.map((level) => (
                    <button type="button" key={level} className={`chip ${episodeForm.severity === level ? 'active' : ''}`} onClick={() => setEpisodeForm({ ...episodeForm, severity: level })}>{level}</button>
                  ))}
                </div>
              </div>
              <div className="field full">
                <label>症状（逗号分隔）</label>
                <input className="input" value={episodeForm.symptoms} onChange={(e) => setEpisodeForm({ ...episodeForm, symptoms: e.target.value })} placeholder="例如：咳嗽、流涕、低烧" />
              </div>
              <div className="field">
                <label>用药</label>
                <input className="input" value={episodeForm.medication} onChange={(e) => setEpisodeForm({ ...episodeForm, medication: e.target.value })} placeholder="例如：布洛芬" />
              </div>
              <div className="field">
                <label>就医医院</label>
                <input className="input" value={episodeForm.hospital} onChange={(e) => setEpisodeForm({ ...episodeForm, hospital: e.target.value })} placeholder="例如：社区医院" />
              </div>
              <div className="field">
                <label>花费（元）</label>
                <input className="input" type="number" min="0" step="0.01" value={episodeForm.cost} onChange={(e) => setEpisodeForm({ ...episodeForm, cost: e.target.value })} placeholder="0" />
              </div>
              <div className="field">
                <label>备注</label>
                <input className="input" value={episodeForm.note} onChange={(e) => setEpisodeForm({ ...episodeForm, note: e.target.value })} placeholder="诱因、医生建议等" />
              </div>
            </div>
            <div className="health-form-actions">
              <button className="btn" onClick={closeEpisode}>取消</button>
              <button className="btn primary" onClick={saveEpisode}>{editingEpisode ? '保存修改' : '保存记录'}</button>
            </div>
          </div>
        )}

        {data.episodes.length === 0 ? (
          <Empty title="还没有生病记录" hint="记录一次生病，康复后会自动累计天数。" action={<button className="btn primary" onClick={() => openEpisode()}><Icon name="plus" size={14} /> 记录生病</button>} />
        ) : (
          <div className="health-episode-list">
            {data.episodes.map((episode) => (
              <article className={`health-episode ${episode.status === 'active' ? 'active' : ''}`} key={episode.id}>
                <div className="health-episode-head">
                  <div className="health-episode-title">
                    <h3>{episode.name}</h3>
                    <div className="row wrap" style={{ gap: 6 }}>
                      <Tag tone="line">{episode.type}</Tag>
                      <Tag tone={episode.severity === '重' ? 'rose' : episode.severity === '中' ? 'gold' : 'plain'}>{episode.severity}度</Tag>
                      <Tag tone={episode.status === 'active' ? 'rose' : 'emerald'}>{episode.status === 'active' ? '进行中' : '已康复'}</Tag>
                    </div>
                  </div>
                  <div className="health-episode-side">
                    <span className="mono tiny">{shortDate(episode.startDate)} – {episode.endDate ? shortDate(episode.endDate) : '至今'}</span>
                    <b className="health-days">{episode.days} 天</b>
                  </div>
                </div>

                {episode.symptoms.length > 0 && (
                  <div className="health-symptoms">
                    {episode.symptoms.map((symptom) => <span className="health-symptom" key={symptom}>{symptom}</span>)}
                  </div>
                )}

                <div className="health-episode-meta">
                  {episode.medication && <span>用药 · {episode.medication}</span>}
                  {episode.hospital && <span>就医 · {episode.hospital}</span>}
                  {episode.cost > 0 && <span>花费 · ¥{episode.cost}</span>}
                </div>

                {episode.note && <p className="health-episode-note">{episode.note}</p>}

                <div className="health-episode-actions">
                  {episode.status === 'active' && (
                    <>
                      <button className="btn sm" onClick={() => recover(episode)}><Icon name="check" size={13} /> 标记康复</button>
                      <button className="btn ghost sm" onClick={() => openEpisode(episode)}><Icon name="edit" size={13} /> 编辑</button>
                    </>
                  )}
                  <div style={{ flex: 1 }} />
                  <button className="icon-btn danger-ghost" onClick={() => removeEpisode(episode)} aria-label="删除"><Icon name="trash" size={14} /></button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      <div className="section-head">
        <h2>指标记录</h2>
        <span className="tiny muted">最近值 · 趋势</span>
      </div>

      <div className="card" ref={metricRef}>
        <div className="card-head">
          <div>
            <div className="card-title">身体指标</div>
            <div className="card-sub">血压、心率、血糖等 7 项指标，自动判断偏高 / 偏低 / 正常。</div>
          </div>
          <Tag tone="line">{data.metrics.length} 条记录</Tag>
        </div>

        <div className="chip-group health-type-chips">
          {METRIC_TYPES.map((item) => (
            <button key={item.key} className={`chip ${metricType === item.key ? 'active' : ''}`} onClick={() => switchMetricType(item.key)}>{item.label}</button>
          ))}
        </div>

        <div className="health-metrics-grid">
          <div className="health-metric-pane">
            <div className="health-latest">
              <div>
                <span className="tiny muted">最近一次 · {meta.label}</span>
                <div className="health-latest-value">
                  {latest ? (
                    <>
                      {fmt(latest.value)}{meta.dual && latest.value2 ? ` / ${fmt(latest.value2)}` : ''}
                      <small>{meta.unit}</small>
                    </>
                  ) : '—'}
                </div>
                <span className="tiny muted">{latest ? shortDate(latest.date) : '还没有记录'}</span>
              </div>
              {latest && <Tag tone={STATUS_META[latest.status].tone}>{STATUS_META[latest.status].label}</Tag>}
            </div>

            <div className="health-metric-form">
              <div className="field">
                <label>日期</label>
                <input className="input" type="date" value={metricForm.date} onChange={(e) => setMetricForm({ ...metricForm, date: e.target.value })} />
              </div>
              <div className="field">
                <label>{meta.dual ? '收缩压（mmHg）' : `${meta.label}（${meta.unit}）`}</label>
                <input className="input" type="number" min="0" step={meta.step} value={metricForm.value} onChange={(e) => setMetricForm({ ...metricForm, value: e.target.value })} placeholder={meta.dual ? '120' : meta.range.split('–')[0]} />
              </div>
              {meta.dual && (
                <div className="field">
                  <label>舒张压（mmHg）</label>
                  <input className="input" type="number" min="0" step={meta.step} value={metricForm.value2} onChange={(e) => setMetricForm({ ...metricForm, value2: e.target.value })} placeholder="80" />
                </div>
              )}
              <div className="field health-metric-note">
                <label>备注</label>
                <input className="input" value={metricForm.note} onChange={(e) => setMetricForm({ ...metricForm, note: e.target.value })} placeholder="例如：晨起空腹" />
              </div>
              <button className="btn primary health-metric-save" onClick={saveMetric}>保存</button>
            </div>

            <div className="health-metric-list">
              {typeMetrics.length === 0 ? (
                <Empty title="还没有记录" hint={`保存一次${meta.label}后，这里会列出最近记录。`} />
              ) : (
                typeMetrics.map((metric) => (
                  <div className="health-metric-row" key={metric.id}>
                    <div className="health-metric-value">
                      {fmt(metric.value)}{metric.value2 ? ` / ${fmt(metric.value2)}` : ''}
                      <small>{metric.unit}</small>
                    </div>
                    <div className="grow">
                      <div className="health-metric-date">{shortDate(metric.date)}</div>
                      {metric.note && <div className="tiny muted">{metric.note}</div>}
                    </div>
                    <Tag tone={STATUS_META[metric.status].tone}>{STATUS_META[metric.status].label}</Tag>
                    <button className="icon-btn sm" onClick={() => removeMetric(metric.id)} aria-label="删除"><Icon name="trash" size={13} /></button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="health-trend-pane">
            <div className="between" style={{ marginBottom: 10 }}>
              <div>
                <div className="card-title" style={{ fontSize: 15.5 }}>{meta.label}趋势</div>
                <div className="card-sub">最近 12 次 · 浅色带为正常区间 {meta.range} {meta.unit}</div>
              </div>
              <Tag tone="line">{meta.unit}</Tag>
            </div>
            <TrendChart points={trendPoints} meta={meta} />
          </div>
        </div>
      </div>

      {/* ---------------- 检查记录 ---------------- */}
      <div className="section-head">
        <h2>检查记录</h2>
        <span className="tiny muted">共 {data.stats.checkupCount} 次</span>
      </div>

      <div className="card">
        <div className="card-head">
          <div>
            <div className="card-title">体检 / 洗牙 / 专项检查</div>
            <div className="card-sub">记录每次检查的机构、项目与异常结果，可设置下次复查提醒。</div>
          </div>
          <button className="btn sm" onClick={() => openCheckup()}><Icon name="plus" size={13} /> 记录检查</button>
        </div>

        {checkupOpen && (
          <div className="health-form health-checkup-form">
            <div className="form-grid">
              <div className="field">
                <label>类型</label>
                <select className="select" value={checkupForm.type} onChange={(e) => setCheckupForm({ ...checkupForm, type: e.target.value })}>
                  {CHECKUP_TYPES.map((type) => <option key={type}>{type}</option>)}
                </select>
              </div>
              <div className="field">
                <label>检查日期</label>
                <input className="input" type="date" value={checkupForm.date} onChange={(e) => setCheckupForm({ ...checkupForm, date: e.target.value })} />
              </div>
              <div className="field">
                <label>机构 / 医院</label>
                <input className="input" value={checkupForm.hospital} onChange={(e) => setCheckupForm({ ...checkupForm, hospital: e.target.value })} placeholder="例如：市人民医院" />
              </div>
              <div className="field">
                <label>花费（元）</label>
                <input className="input" type="number" min="0" step="0.01" value={checkupForm.cost} onChange={(e) => setCheckupForm({ ...checkupForm, cost: e.target.value })} placeholder="0" />
              </div>
              <div className="field full">
                <label>检查项目（逗号分隔）</label>
                <input className="input" value={checkupForm.items} onChange={(e) => setCheckupForm({ ...checkupForm, items: e.target.value })} placeholder="例如：血常规、肝功能、胸片" />
              </div>
              <div className="field full">
                <label>异常结果</label>
                <input className="input" value={checkupForm.abnormal} onChange={(e) => setCheckupForm({ ...checkupForm, abnormal: e.target.value })} placeholder="无异常可留空" />
              </div>
              <div className="field">
                <label>下次复查</label>
                <input className="input" type="date" value={checkupForm.nextDate} onChange={(e) => setCheckupForm({ ...checkupForm, nextDate: e.target.value })} />
              </div>
              <div className="field">
                <label>备注</label>
                <input className="input" value={checkupForm.note} onChange={(e) => setCheckupForm({ ...checkupForm, note: e.target.value })} placeholder="医生建议等" />
              </div>
            </div>
            <div className="health-form-actions">
              <button className="btn" onClick={closeCheckup}>取消</button>
              <button className="btn primary" onClick={saveCheckup}>{editingCheckup ? '保存修改' : '保存记录'}</button>
            </div>
          </div>
        )}

        {data.checkups.length === 0 ? (
          <Empty title="还没有检查记录" hint="记录一次体检或洗牙，方便追踪异常项与复查时间。" action={<button className="btn primary" onClick={() => openCheckup()}><Icon name="plus" size={14} /> 记录检查</button>} />
        ) : (
          <div className="health-checkup-list">
            {data.checkups.map((checkup) => (
              <article className="health-checkup" key={checkup.id}>
                <div className="health-episode-head">
                  <div className="health-episode-title">
                    <h3>{checkup.type}</h3>
                    <div className="row wrap" style={{ gap: 6 }}>
                      <Tag tone="line">{checkup.date}</Tag>
                      {checkup.abnormal && <Tag tone="rose">有异常</Tag>}
                      {checkup.nextDate && checkup.nextDate >= todayISO() && <Tag tone="gold">待复查</Tag>}
                    </div>
                  </div>
                  <div className="health-episode-side">
                    {checkup.cost > 0 && <b className="health-days">¥{checkup.cost}</b>}
                  </div>
                </div>

                {checkup.items.length > 0 && (
                  <div className="health-symptoms">
                    {checkup.items.map((item) => <span className="health-symptom" key={item}>{item}</span>)}
                  </div>
                )}

                <div className="health-episode-meta">
                  {checkup.hospital && <span>机构 · {checkup.hospital}</span>}
                  {checkup.nextDate && <span>下次复查 · {shortDate(checkup.nextDate)}</span>}
                </div>

                {checkup.abnormal && <p className="health-episode-note" style={{ color: 'var(--rose)' }}>异常：{checkup.abnormal}</p>}
                {checkup.note && <p className="health-episode-note">{checkup.note}</p>}

                <div className="health-episode-actions">
                  <button className="btn ghost sm" onClick={() => openCheckup(checkup)}><Icon name="edit" size={13} /> 编辑</button>
                  <div style={{ flex: 1 }} />
                  <button className="icon-btn danger-ghost" onClick={() => removeCheckup(checkup)} aria-label="删除"><Icon name="trash" size={14} /></button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {/* ---------------- 经期记录 ---------------- */}
      {periodsVisible && (
      <>
      <div className="section-head">
        <h2>经期记录</h2>
        <span className="tiny muted">{data.periodStats.count} 次记录</span>
      </div>

      <div className="card">
        <div className="card-head">
          <div>
            <div className="card-title">月经周期</div>
            <div className="card-sub">记录起止日期、经量与痛经程度，自动计算平均周期与经期天数。</div>
          </div>
          <button className="btn sm" onClick={() => openPeriod()}><Icon name="plus" size={13} /> 记录经期</button>
        </div>

        <div className="health-period-stats">
          <div className="health-period-stat">
            <span className="tiny muted">最近一次</span>
            <span className="health-period-stat-value">
              {data.periodStats.last ? shortDate(data.periodStats.last.startDate) : '—'}
            </span>
            <span className="tiny muted">{data.periodStats.last ? `持续 ${data.periodStats.last.days} 天` : '还没有记录'}</span>
          </div>
          <div className="health-period-stat">
            <span className="tiny muted">平均周期</span>
            <span className="health-period-stat-value">
              {data.periodStats.avgCycle ? `${data.periodStats.avgCycle} 天` : '—'}
            </span>
            <span className="tiny muted">{data.periodStats.avgCycle ? '相邻两次开始间隔' : '需至少 2 次记录'}</span>
          </div>
          <div className="health-period-stat">
            <span className="tiny muted">平均经期</span>
            <span className="health-period-stat-value">
              {data.periodStats.avgDuration ? `${data.periodStats.avgDuration} 天` : '—'}
            </span>
            <span className="tiny muted">{data.periodStats.avgDuration ? '平均持续天数' : '需已结束的记录'}</span>
          </div>
          {data.periodStats.active && (
            <div className="health-period-stat active">
              <span className="tiny muted">进行中</span>
              <span className="health-period-stat-value">第 {data.periodStats.active.days} 天</span>
              <span className="tiny muted">{shortDate(data.periodStats.active.startDate)} 至今</span>
            </div>
          )}
        </div>

        {periodOpen && (
          <div className="health-form health-period-form">
            <div className="form-grid">
              <div className="field">
                <label>开始日期</label>
                <input className="input" type="date" value={periodForm.startDate} onChange={(e) => setPeriodForm({ ...periodForm, startDate: e.target.value })} />
              </div>
              <div className="field">
                <label>结束日期</label>
                <input className="input" type="date" value={periodForm.endDate} onChange={(e) => setPeriodForm({ ...periodForm, endDate: e.target.value })} placeholder="进行中可留空" />
              </div>
              <div className="field">
                <label>经量</label>
                <div className="chip-group">
                  {FLOW_LEVELS.map((level) => (
                    <button type="button" key={level} className={`chip ${periodForm.flow === level ? 'active' : ''}`} onClick={() => setPeriodForm({ ...periodForm, flow: level })}>{level}</button>
                  ))}
                </div>
              </div>
              <div className="field">
                <label>痛经</label>
                <div className="chip-group">
                  {PAIN_LEVELS.map((level) => (
                    <button type="button" key={level} className={`chip ${periodForm.pain === level ? 'active' : ''}`} onClick={() => setPeriodForm({ ...periodForm, pain: level })}>{level}</button>
                  ))}
                </div>
              </div>
              <div className="field full">
                <label>伴随症状（逗号分隔，可多选）</label>
                <input className="input" value={periodForm.symptoms} onChange={(e) => setPeriodForm({ ...periodForm, symptoms: e.target.value })} placeholder="例如：痛经、腰酸" />
                <div className="health-period-presets">
                  {PERIOD_SYMPTOM_PRESETS.map((symptom) => (
                    <button type="button" key={symptom} className="chip tiny" onClick={() => {
                      const current = periodForm.symptoms ? periodForm.symptoms.split(/[,，、]/).map((s) => s.trim()).filter(Boolean) : [];
                      if (current.includes(symptom)) return;
                      setPeriodForm({ ...periodForm, symptoms: [...current, symptom].join('、') });
                    }}>{symptom}</button>
                  ))}
                </div>
              </div>
              <div className="field full">
                <label>备注</label>
                <input className="input" value={periodForm.note} onChange={(e) => setPeriodForm({ ...periodForm, note: e.target.value })} placeholder="例如：服用了止痛药" />
              </div>
            </div>
            <div className="health-form-actions">
              <button className="btn" onClick={closePeriod}>取消</button>
              <button className="btn primary" onClick={savePeriod}>{editingPeriod ? '保存修改' : '保存记录'}</button>
            </div>
          </div>
        )}

        {data.periods.length === 0 ? (
          <Empty title="还没有经期记录" hint="记录一次经期，自动计算平均周期与持续天数。" action={<button className="btn primary" onClick={() => openPeriod()}><Icon name="plus" size={14} /> 记录经期</button>} />
        ) : (
          <div className="health-period-list">
            {data.periods.map((period) => (
              <article className={`health-period ${period.status === 'active' ? 'active' : ''}`} key={period.id}>
                <div className="health-episode-head">
                  <div className="health-episode-title">
                    <h3>{period.status === 'active' ? '进行中' : '经期'}</h3>
                    <div className="row wrap" style={{ gap: 6 }}>
                      <Tag tone="line">经量 · {period.flow}</Tag>
                      <Tag tone={period.pain === '重' ? 'rose' : period.pain === '中' ? 'gold' : 'plain'}>痛经 · {period.pain}</Tag>
                      <Tag tone={period.status === 'active' ? 'rose' : 'emerald'}>{period.status === 'active' ? '进行中' : '已结束'}</Tag>
                    </div>
                  </div>
                  <div className="health-episode-side">
                    <span className="mono tiny">{shortDate(period.startDate)} – {period.endDate ? shortDate(period.endDate) : '至今'}</span>
                    <b className="health-days">{period.days} 天</b>
                  </div>
                </div>

                {period.symptoms.length > 0 && (
                  <div className="health-symptoms">
                    {period.symptoms.map((symptom) => <span className="health-symptom" key={symptom}>{symptom}</span>)}
                  </div>
                )}

                {period.note && <p className="health-episode-note">{period.note}</p>}

                <div className="health-episode-actions">
                  {period.status === 'active' && (
                    <>
                      <button className="btn sm" onClick={() => finishPeriod(period)}><Icon name="check" size={13} /> 标记结束</button>
                      <button className="btn ghost sm" onClick={() => openPeriod(period)}><Icon name="edit" size={13} /> 编辑</button>
                    </>
                  )}
                  {period.status === 'finished' && (
                    <button className="btn ghost sm" onClick={() => openPeriod(period)}><Icon name="edit" size={13} /> 编辑</button>
                  )}
                  <div style={{ flex: 1 }} />
                  <button className="icon-btn danger-ghost" onClick={() => removePeriod(period)} aria-label="删除"><Icon name="trash" size={14} /></button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
      </>
      )}
    </>
  );
}
