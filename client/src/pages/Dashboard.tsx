import { SectionAnalysis } from '../components/SectionAnalysis';
import type { Overview } from '../types';
import type { Route } from '../lib/routes';
import { PageHeader } from '../components/AppShell';
import { Heatmap, LineChart, Sparkline } from '../components/charts';
import { Icon, Loading, ScoreRing, Tag, Track } from '../components/ui';
import { compact, greeting, hoursFromMinutes, money, monthLabel, relativeDate } from '../lib/format';

const BUCKET_COLORS: Record<string, string> = {
  savings: '#006241',
  daily: '#2b5148',
};

function ask(text: string, navigate: (r: Route) => void) {
  sessionStorage.setItem('lifeos:prompt', text);
  navigate('assistant');
}

export function Dashboard({ data, navigate }: { data: Overview | null; navigate: (r: Route) => void }) {
  if (!data) {
    return (
      <>
        <PageHeader eyebrow="TODAY · 生活总览" title="正在载入你的生活" />
        <div className="card">
          <Loading />
        </div>
      </>
    );
  }

  const { finance, body, fitness, hobbies } = data;
  const name = body.profile?.name || '朋友';
  const dailyAccount = finance.accounts.find((a) => a.bucket === 'daily');
  const snapshotDates = [...new Set((finance.balanceSeries || []).flatMap((s) => s.points.map((p) => p.date)))].sort();
  const totalSeries = snapshotDates.map((date) => {
    let total = 0;
    for (const account of finance.accounts) {
      const points = finance.balanceSeries.find((s) => s.accountId === account.id)?.points || [];
      let latest = account.openingBalance || 0;
      for (const point of points) {
        if (point.date <= date) latest = point.balance;
        else break;
      }
      total += latest;
    }
    return total;
  });
  const spent = finance.totals.dailySpent;
  const budgetPct = finance.budget.dailyPct;
  const budgetUsedPct = Math.min(1, Math.max(0, budgetPct ?? 0));
  const overBudget = budgetPct !== null && budgetPct > 1;
  const trend = finance.series.filter((s) => s.hasData).map((s) => ({ label: s.label, value: s.spent ?? 0 }));
  const topExercise = [...fitness.exercises].sort((a: any, b) => b.evaluate.ratio - a.evaluate.ratio)[0];
  const latestOutput = hobbies.recentOutputs[0];

  return (
    <>
      <PageHeader
        eyebrow="TODAY · 生活总览"
        title={
          <span>
            {greeting()}，<span className="accent">{name}</span>
          </span>
        }
        desc="金钱、身材、热爱，三条线各自生长，也彼此支撑。今天先看一眼全局。"
        actions={
          <>
            <button className="btn ghost sm" onClick={() => ask('给我一份整体分析', navigate)}>
              <Icon name="spark" size={14} /> 问问助理
            </button>
            <button className="btn primary" onClick={() => navigate('finance')}>
              <Icon name="edit" size={14} /> 更新余额
            </button>
          </>
        }
      />

      <SectionAnalysis section="overview" title="生活总览分析" />

      <div className="bento">
        {/* 余额台账 */}
        <div className="card ink span-7" style={{ animationDelay: '0ms', overflow: 'hidden' }}>
          <div className="between" style={{ alignItems: 'flex-start' }}>
            <div>
              <div className="stat-label" style={{ color: 'rgba(255, 255, 255,0.5)' }}>
                BALANCE LEDGER · 总余额
              </div>
              <div className="asset-total" style={{ color: '#ffffff' }}>
                <span className="yen">¥</span>
                {compact(finance.totals.assets)}
              </div>
              <div className="row" style={{ marginTop: 10, gap: 8 }}>
                <span className="delta" style={{ background: 'rgba(111,191,158,0.16)', color: '#9fd8c3' }}>
                  本月日常消费 {spent === null ? '暂无法推算' : money(spent)}{finance.totals.dailySpentEstimated && spent !== null ? '（估算）' : ''}
                </span>
                <span className="tiny" style={{ color: 'rgba(255, 255, 255,0.42)' }}>
                  日常预算 {finance.budget.daily > 0 ? money(finance.budget.daily) : '未设置'}
                </span>
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="stat-label" style={{ color: 'rgba(255, 255, 255,0.4)' }}>
                余额走势
              </div>
              <div style={{ marginTop: 8, opacity: 0.9 }}>
                {totalSeries.length > 0 ? (
                  <Sparkline values={totalSeries.slice(-12)} width={142} height={42} color="#d4e9e2" />
                ) : (
                  <span className="tiny" style={{ color: 'rgba(255, 255, 255,0.42)' }}>暂无余额记录</span>
                )}
              </div>
            </div>
          </div>

          <div style={{ marginTop: 22, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 26px' }}>
            {finance.accounts.map((a) => (
              <div key={a.id} style={{ padding: '9px 0', borderTop: '1px solid rgba(255, 255, 255,0.08)' }}>
                <div className="between" style={{ marginBottom: 7 }}>
                  <span className="tiny" style={{ color: 'rgba(255, 255, 255,0.72)', letterSpacing: '0.04em' }}>
                    {a.name}
                  </span>
                  <span className="mono" style={{ fontSize: 13, color: 'rgba(255, 255, 255,0.92)' }}>
                    {money(a.balance)}
                  </span>
                </div>
                <div className="track thin" style={{ background: 'rgba(255, 255, 255,0.12)' }}>
                  <i style={{ width: `${Math.min(100, a.progress * 100)}%`, background: BUCKET_COLORS[a.bucket], opacity: 0.9 }} />
                </div>
              </div>
            ))}
          </div>

          <div className="between" style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid rgba(255, 255, 255,0.08)' }}>
            <span className="tiny" style={{ color: 'rgba(255, 255, 255,0.42)' }}>
              储蓄账户 {money(finance.totals.longTerm)}
            </span>
            <span className="tiny" style={{ color: 'rgba(255, 255, 255,0.42)' }}>
              日常账户 {money(dailyAccount?.balance || 0)}
            </span>
          </div>
        </div>

        {/* 本月余额台账 */}
        <div className="card span-5" style={{ animationDelay: '60ms' }}>
          <div className="card-head">
            <div>
              <div className="card-title">日常消费 · 按余额推算</div>
              <div className="card-sub">{monthLabel(finance.month)} · 月初基准 + 本月转入 − 最新余额</div>
            </div>
            <Tag tone={overBudget ? 'rose' : 'emerald'}>
              {finance.current.hasData ? (finance.current.estimated ? '估算' : '余额推算') : '数据不足'}
            </Tag>
          </div>
          <div className="stat-value sm" style={{ color: overBudget ? 'var(--red, #b4636b)' : undefined }}>
            {spent === null ? '—' : money(spent)}
          </div>
          <span className="tiny muted">
            {spent === null ? '缺少月初基准或最新余额记录' : finance.budget.daily > 0 ? `其中日常预算 ${money(finance.budget.daily)}` : '尚未设置日常预算'}
          </span>
          <div className="hr" />
          <div className="stack" style={{ gap: 9 }}>
            <div className="between">
              <span className="tiny muted">月初基线{finance.current.baselineDate ? ` · ${finance.current.baselineDate}` : ''}</span>
              <span className="mono tiny" style={{ fontWeight: 600 }}>
                {finance.current.baselineBalance === null ? '—' : money(finance.current.baselineBalance)}
              </span>
            </div>
            <div className="between">
              <span className="tiny muted">本月储蓄转入</span>
              <span className="mono tiny" style={{ fontWeight: 600 }}>{money(finance.totals.transfersThisMonth)}</span>
            </div>
            <div className="between">
              <span className="tiny muted">最新日常余额{finance.budget.dailyBalanceDate ? ` · ${finance.budget.dailyBalanceDate}` : ''}</span>
              <span className="mono tiny" style={{ fontWeight: 600 }}>{money(finance.totals.dailyBalance)}</span>
            </div>
          </div>
          <div className="hr" />
          <div className="budget-meta">
            <span style={{ color: 'var(--ink-soft)' }}>日常预算进度</span>
            <b>{spent === null ? '暂无法推算' : finance.budget.daily > 0 ? `${money(spent)} / ${money(finance.budget.daily)}` : `${money(spent)} · 预算未设置`}</b>
          </div>
          <div style={{ marginTop: 6 }}>
            <Track value={budgetUsedPct} tone={overBudget ? 'rose' : undefined} />
          </div>
          <div style={{ marginTop: 16 }}>
            <button className="btn sm" onClick={() => navigate('finance')} style={{ width: '100%' }}>
              查看余额台账 <Icon name="arrow" size={14} />
            </button>
          </div>
        </div>

        {/* 身材 */}
        <div className="card span-4" style={{ animationDelay: '120ms' }}>
          <div className="card-head">
            <div>
              <div className="card-title">身材</div>
              <div className="card-sub">
                {body.shape.label} · BMI {body.latest.bmi}
              </div>
            </div>
            <Tag tone="emerald">{body.changes.weight <= 0 ? '稳定向好' : '需要留意'}</Tag>
          </div>
          <div className="row" style={{ gap: 16 }}>
            <ScoreRing score={body.overallScore} />
            <div className="stack" style={{ flex: 1, gap: 7 }}>
              {[
                ['体重', body.latest.weight, 'kg'],
                ['胸围', body.latest.bust, 'cm'],
                ['腰围', body.latest.waist, 'cm'],
                ['臀围', body.latest.hip, 'cm'],
              ].map(([label, value, unit]) => (
                <div key={label as string} className="between">
                  <span className="tiny muted">{label}</span>
                  <span className="mono" style={{ fontSize: 14, fontWeight: 550 }}>
                    {value}
                    <span className="tiny muted"> {unit}</span>
                  </span>
                </div>
              ))}
            </div>
          </div>
          <div className="row" style={{ marginTop: 14, gap: 6, flexWrap: 'wrap' }}>
            <Tag tone="line">腰臀比 {body.latest.whr}</Tag>
            <Tag tone="line">{body.changes.count} 次记录</Tag>
            <Tag tone="line">{body.changes.weight > 0 ? '+' : ''}{body.changes.weight} kg</Tag>
          </div>
          <button className="btn ghost sm" style={{ marginTop: 8, paddingLeft: 0 }} onClick={() => navigate('body')}>
            查看形体与围度 <Icon name="arrow" size={13} />
          </button>
        </div>

        {/* 健身 */}
        <div className="card span-4" style={{ animationDelay: '160ms' }}>
          <div className="card-head">
            <div>
              <div className="card-title">健身</div>
              <div className="card-sub">近 12 周训练节奏</div>
            </div>
            <Tag tone="gold">本周 {fitness.stats.thisWeek} 练</Tag>
          </div>
          <div className="row" style={{ alignItems: 'flex-end', gap: 16, flexWrap: 'wrap' }}>
            <div>
              <div className="stat-value sm">{fitness.stats.thisWeek}</div>
              <span className="tiny muted">次 / 本周</span>
            </div>
            <div style={{ flex: 1, minWidth: 130 }}>
              <Heatmap data={fitness.heat} cell={7} gap={2} />
            </div>
          </div>
          <div className="hr" />
          <div className="stack" style={{ gap: 9 }}>
            <div className="between">
              <span className="tiny muted">平均频率</span>
              <span className="mono tiny" style={{ fontWeight: 600 }}>{fitness.stats.avgPerWeek} 次 / 周</span>
            </div>
            <div className="between">
              <span className="tiny muted">连续训练</span>
              <span className="mono tiny" style={{ fontWeight: 600 }}>{fitness.stats.streak} 次</span>
            </div>
            <div className="between">
              <span className="tiny muted">力量强项</span>
              <span className="tiny" style={{ fontWeight: 600 }}>
                {topExercise ? `${topExercise.name} ${topExercise.weight}${topExercise.unit}` : '暂无'}
              </span>
            </div>
          </div>
          <button className="btn ghost sm" style={{ marginTop: 8, paddingLeft: 0 }} onClick={() => navigate('body')}>
            查看训练档案 <Icon name="arrow" size={13} />
          </button>
        </div>

        {/* 爱好 */}
        <div className="card span-4" style={{ animationDelay: '200ms' }}>
          <div className="card-head">
            <div>
              <div className="card-title">爱好</div>
              <div className="card-sub">{hobbies.hobbies.map((h) => h.name).join(' · ')}</div>
            </div>
            <Tag tone="violet">{hobbies.stats.outputCount} 个产出</Tag>
          </div>
          <div className="stat-value sm">{hobbies.stats.totalHours}<span className="unit">小时</span></div>
          <span className="tiny muted">累计投入</span>
          <div className="hr" />
          <div className="stack" style={{ gap: 8 }}>
            {latestOutput ? (
              <>
                <div className="tiny muted">最近产出 · {relativeDate(latestOutput.date)}</div>
                <div style={{ fontSize: 14, fontWeight: 550 }}>{latestOutput.output}</div>
              </>
            ) : (
              <span className="tiny muted">还没有记录产出</span>
            )}
            <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
              <Tag tone="line">{hobbies.stats.activeDays} 天投入</Tag>
              <Tag tone="line">平均 {hoursFromMinutes(hobbies.stats.avgSession)}</Tag>
            </div>
          </div>
          <div style={{ marginTop: 10 }}>
            <Sparkline values={hobbies.weekly.map((w) => w.minutes)} width={220} height={30} color="#33433d" />
          </div>
          <button className="btn ghost sm" style={{ paddingLeft: 0 }} onClick={() => navigate('hobby')}>
            记录一笔投入 <Icon name="arrow" size={13} />
          </button>
        </div>

        {/* 日常消费趋势 */}
        <div className="card span-7" style={{ animationDelay: '240ms' }}>
          <div className="card-head">
            <div>
              <div className="card-title">日常消费趋势</div>
              <div className="card-sub">近 6 个月 · 按余额差推算，不记录消费分类</div>
            </div>
          </div>
          {trend.length > 0 ? (
            <LineChart data={trend} unit=" 元" height={196} color="#b9975b" />
          ) : (
            <div className="chart-empty">余额记录不足，补齐月初与月末快照后可查看趋势</div>
          )}
        </div>

        {/* AI */}
        <div className="card span-5" style={{ animationDelay: '280ms', background: 'linear-gradient(150deg, #fffaf0, #f7f1e4)' }}>
          <div className="card-head">
            <div>
              <div className="card-title">和助理说一句</div>
              <div className="card-sub">余额、围度、训练、爱好，都可以直接用说的</div>
            </div>
            <Icon name="spark" size={20} className="muted" />
          </div>
          <div className="stack" style={{ gap: 10 }}>
            <div className="tiny muted" style={{ lineHeight: 1.7 }}>
              可以直接说：更新余额、记一笔转入、记录体重围度、记录训练或爱好。
            </div>
            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
              {['余额', '转入', '围度', '训练', '爱好', '日记'].map((label) => (
                <Tag key={label} tone="line">{label}</Tag>
              ))}
            </div>
          </div>
          <div className="between" style={{ marginTop: 16 }}>
            <span className="tiny muted">一句话记录，自动落到对应账本</span>
            <button className="btn sm" onClick={() => navigate('assistant')}>
              打开对话 <Icon name="arrow" size={13} />
            </button>
          </div>
        </div>
      </div>

      {/* 人生档案 */}
      {data.diary && (
        <>
          <div className="section-head" style={{ marginTop: 30 }}>
            <h2>人生档案</h2>
            <span className="tiny muted">记录会沉淀成一条可回看的时间线</span>
          </div>
          <div className="life-pulse">
            {([
              { icon: 'book', label: '日记', value: `${data.diary.count} 篇`, sub: `${data.diary.totalChars.toLocaleString('zh-CN')} 字`, route: 'diary' },
              { icon: 'briefcase', label: '职业', value: `${data.career?.stats?.companies ?? 0} 段`, sub: `${data.career?.stats?.milestoneCount ?? 0} 项成果`, route: 'career' },
              { icon: 'film', label: '影音', value: `${data.media?.stats?.count ?? 0} 部`, sub: data.media?.stats?.count ? `均分 ${data.media.stats.avgRating}` : '待补充书影音', route: 'media' },
              { icon: 'plane', label: '旅行', value: `${data.trips?.stats?.count ?? 0} 次`, sub: `${data.trips?.stats?.countries ?? 0} 个地区`, route: 'trips' },
              { icon: 'lock', label: '密码续费', value: `${data.vault?.stats?.subscriptionCount ?? 0} 项`, sub: `${data.vault?.stats?.expiredCount ?? 0} 项已到期`, route: 'vault' },
              { icon: 'idcard', label: '证件', value: `${data.credentials?.stats?.count ?? 0} 份`, sub: `${data.credentials?.stats?.fileCount ?? 0} 个附件`, route: 'credentials' },
            ] as const).map((item) => (
              <button key={item.label} className="life-pulse-tile" onClick={() => navigate(item.route)}>
                <span className="life-pulse-icon"><Icon name={item.icon} size={15} /></span>
                <span className="life-pulse-label">{item.label}</span>
                <span className="life-pulse-value">{item.value}</span>
                <span className="life-pulse-sub">{item.sub}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}
