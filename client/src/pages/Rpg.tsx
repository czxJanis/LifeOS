import { BadgeArtwork } from '../components/BadgeArtwork';
import { PageHeader } from '../components/AppShell';
import { Radar } from '../components/charts';
import { Icon, Loading, Tag, Track } from '../components/ui';
import { useFetch } from '../lib/hooks';
import { fullDate } from '../lib/format';
import type { RpgOverview } from '../types';

const TONE_COLOR: Record<string, string> = {
  emerald: '#006241',
  gold: '#00754a',
  rose: '#c82014',
  blue: '#2b5148',
  violet: '#006241',
};

export function Rpg() {
  const { data, loading } = useFetch<RpgOverview>('/rpg');

  if (loading || !data) {
    return (
      <>
        <PageHeader eyebrow="RPG · 角色面板" title="人生角色卡" />
        <div className="card"><Loading /></div>
      </>
    );
  }

  const { level, attributes, badges, guidance, yearReport, unlockedBadges, totalBadges } = data;
  const average = Math.round(attributes.reduce((acc, a) => acc + a.value, 0) / Math.max(1, attributes.length));
  const strongest = [...attributes].sort((a, b) => b.value - a.value)[0];

  return (
    <>
      <PageHeader
        eyebrow="RPG · 角色面板"
        title="人生角色卡"
        desc="所有记录都会汇成这里的一张卡：你在哪些维度上长出了厚度，又在哪些维度上还有空间。"
        actions={<Tag tone="gold">{unlockedBadges} / {totalBadges} 徽章已点亮</Tag>}
      />

      <section className="rpg-hero card ink">
        <div className="rpg-level">
          <div className="rpg-level-label">LEVEL</div>
          <div className="rpg-level-num">{level.level}</div>
          <div className="rpg-level-title">{level.title}</div>
          <div className="rpg-level-en">{level.en}</div>
        </div>
        <div className="rpg-hero-main">
          <div className="rpg-hero-row">
            <div>
              <div className="tiny" style={{ color: 'rgba(255, 255, 255,.5)', letterSpacing: '.12em' }}>总经验值</div>
              <div className="rpg-xp">{level.xp.toLocaleString('zh-CN')} <small>XP</small></div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="tiny" style={{ color: 'rgba(255, 255, 255,.5)', letterSpacing: '.12em' }}>综合评分</div>
              <div className="rpg-xp">{average} <small>/ 100</small></div>
            </div>
          </div>
          <div className="rpg-progress">
            <i style={{ width: `${level.progress}%` }} />
          </div>
          <div className="rpg-progress-label">
            <span>{level.progress}% 迈向下一等级</span>
            <span>{level.nextTitle ? `下一称号 · ${level.nextTitle}` : '已达最高称号'}</span>
          </div>
        </div>
      </section>

      <div className="bento">
        <div className="card span-5">
          <div className="card-head">
            <div>
              <div className="card-title">六维属性</div>
              <div className="card-sub">由日记、职业、爱好、体能、财务与阅历综合计算</div>
            </div>
          </div>
          <div className="rpg-radar">
            <Radar axes={attributes.map((a) => ({ label: a.label, score: a.value }))} size={320} />
          </div>
          <div className="rpg-strongest">
            <Icon name={strongest.icon as any} size={15} />
            <span>当前最强维度 · <b>{strongest.label}</b> {strongest.value} 分</span>
          </div>
        </div>

        <div className="card span-7">
          <div className="card-head">
            <div>
              <div className="card-title">属性明细</div>
              <div className="card-sub">每一项都来自真实记录，不是自评</div>
            </div>
          </div>
          <div className="rpg-attrs">
            {attributes.map((a) => (
              <div key={a.key} className="rpg-attr">
                <div className="rpg-attr-icon" style={{ color: TONE_COLOR[a.tone] || 'var(--primary)', background: `${TONE_COLOR[a.tone] || '#006241'}14` }}>
                  <Icon name={a.icon as any} size={16} />
                </div>
                <div className="rpg-attr-body">
                  <div className="between" style={{ alignItems: 'baseline' }}>
                    <div className="rpg-attr-name">{a.label} <em>{a.en}</em></div>
                    <div className="rpg-attr-value">{a.value}<small>/100</small></div>
                  </div>
                  <Track value={a.value / 100} tone={a.tone === 'gold' ? 'gold' : a.tone === 'rose' ? 'rose' : 'emerald'} thin />
                  <div className="rpg-attr-detail">{a.detail}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="card span-5">
          <div className="card-head">
            <div>
              <div className="card-title">提升指引</div>
              <div className="card-sub">系统挑了三个最短的板，给出下一步动作</div>
            </div>
          </div>
          <div className="rpg-guides">
            {guidance.map((g) => (
              <div key={g.key} className="rpg-guide" style={{ borderLeftColor: TONE_COLOR[g.tone] || 'var(--primary)' }}>
                <div className="rpg-guide-top">
                  <Tag tone={g.tone === 'gold' ? 'gold' : g.tone === 'rose' ? 'rose' : g.tone === 'blue' ? 'blue' : g.tone === 'violet' ? 'violet' : 'emerald'}>{g.label}</Tag>
                  <span className="rpg-guide-score">{g.value} 分</span>
                </div>
                <div className="rpg-guide-title">{g.title}</div>
                <div className="rpg-guide-detail">{g.detail}</div>
                <button className="btn ghost sm" onClick={() => { location.hash = '#/assistant'; }}>
                  去「{g.prompt}」 <Icon name="arrow" size={12} />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="card span-7">
          <div className="card-head">
            <div>
              <div className="card-title">徽章墙</div>
              <div className="card-sub">{unlockedBadges} 枚已点亮 · 未点亮的会显示当前进度</div>
            </div>
            <Tag tone="line">{totalBadges} 枚</Tag>
          </div>
          <div className="rpg-badges">
            {badges.map((b) => (
              <div key={b.key} className={`rpg-badge ${b.unlocked ? 'on' : ''}`}>
                <BadgeArtwork badgeKey={b.key} unlocked={b.unlocked} title={b.name} />
                <div className="rpg-badge-body">
                  <div className="rpg-badge-name">{b.name}</div>
                  <div className="rpg-badge-desc">{b.desc}</div>
                  <div className="rpg-badge-progress">
                    <i style={{ width: `${b.pct}%`, background: b.unlocked ? TONE_COLOR[b.tone] || 'var(--primary)' : '#d9d3c7' }} />
                  </div>
                  <div className="rpg-badge-num">{b.unlocked ? '已解锁' : `${b.current} / ${b.target}`}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="card span-12 rpg-year">
          <div className="card-head">
            <div>
              <div className="rpg-year-label">{yearReport.year} ANNUAL REPORT</div>
              <div className="card-title" style={{ marginTop: 4 }}>{yearReport.year} 年度报告</div>
              <div className="card-sub">这一年的行动，构成了你现在的样子</div>
            </div>
            <div className="rpg-year-stamp">
              <Icon name="gamepad" size={16} />
              <span>YEAR {yearReport.year}</span>
            </div>
          </div>
          <div className="rpg-year-grid">
            <div className="rpg-year-stats">
              {yearReport.stats.map((s) => (
                <div key={s.label} className="rpg-year-stat">
                  <div className="tiny muted">{s.label}</div>
                  <div className="rpg-year-value">
                    {s.value.toLocaleString('zh-CN')}
                    <small>{s.unit}</small>
                  </div>
                </div>
              ))}
            </div>
            <div className="rpg-year-body">
              {yearReport.narrative.map((line, i) => (
                <p key={i} className="rpg-narrative">{line}</p>
              ))}
            </div>
          </div>
          {yearReport.highlights.length > 0 && (
            <div className="rpg-year-highlights">
              {yearReport.highlights.map((h, i) => (
                <div key={i} className="rpg-highlight">
                  <span className="rpg-highlight-date">{h.date ? fullDate(h.date) : '—'}</span>
                  <Tag tone={h.kind === '职业' ? 'blue' : h.kind === '旅行' ? 'rose' : 'violet'}>{h.kind}</Tag>
                  <span className="rpg-highlight-title">{h.title}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
