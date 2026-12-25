import { SectionAnalysis } from '../components/SectionAnalysis';
import { CareerEvaluation } from '../components/CareerEvaluation';
import React from 'react';
import { PageHeader } from '../components/AppShell';
import { Empty, Icon, Loading, Modal, Tag, Track } from '../components/ui';
import { api } from '../lib/api';
import { useFetch } from '../lib/hooks';
import { toast } from '../lib/toast';
import { assertImageFile, toSquareDataUrl } from '../lib/image';
import { readUpload } from '../lib/upload';
import type { CareerChallenge, CareerEducation, CareerExperience, CareerGoal, CareerOverview } from '../types';

const emptyProfile = {
  name: '', headline: '', location: '', phone: '', email: '', birthYear: '', education: '',
  years: '', summary: '', skills: '', links: '',
};

const emptyExp = { company: '', role: '', department: '', period: '', start: '', end: '', current: false, highlights: '', note: '' };
const emptyEdu = { school: '', major: '', degree: '', period: '', start: '', end: '', current: false, highlights: '' };
const emptyGoal = { title: '', horizon: '中期', category: '职业', detail: '', progress: '0', status: '进行中', targetDate: '' };
const emptyChallenge = { goalId: '', date: '', challenge: '', mood: '', encouragement: '', solution: '', result: '' };

/** 与服务端 relationships.js 的 MOOD_TYPES 保持一致 */
const MOOD_TYPES = [
  { key: 'happy', label: '开心', tone: 'emerald' },
  { key: 'grateful', label: '感激', tone: 'emerald' },
  { key: 'touched', label: '感动', tone: 'gold' },
  { key: 'calm', label: '平静', tone: 'plain' },
  { key: 'expecting', label: '期待', tone: 'gold' },
  { key: 'anxious', label: '焦虑', tone: 'rose' },
  { key: 'angry', label: '生气', tone: 'rose' },
  { key: 'sad', label: '伤心', tone: 'rose' },
] as const;
const moodLabel = (key: string) => MOOD_TYPES.find((m) => m.key === key)?.label || key;
const moodTone = (key: string): 'emerald' | 'gold' | 'plain' | 'rose' =>
  (MOOD_TYPES.find((m) => m.key === key)?.tone as 'emerald' | 'gold' | 'plain' | 'rose') || 'plain';

function ChallengeField({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div style={{ fontSize: 11, color: 'var(--text-3,#999)', marginBottom: 2 }}>{label}</div>
      <p style={{ margin: 0, whiteSpace: 'pre-wrap', fontSize: 13 }}>{value}</p>
    </div>
  );
}

/** 与服务端 careerAnalysis 保持一致的段位门槛 */
const TIER_SCALE = [
  { level: 'S', label: '领航者', range: '88 – 100', meaning: '成果、技能与方法论都有可验证的领先表现。' },
  { level: 'A', label: '专家', range: '76 – 87', meaning: '能独立扛下复杂任务，成果稳定且可验证。' },
  { level: 'B', label: '骨干', range: '64 – 75', meaning: '基础扎实，正在形成自己的方法论。' },
  { level: 'C', label: '新锐', range: '50 – 63', meaning: '有潜力，但成果与技能沉淀仍在积累。' },
  { level: 'D', label: '探索者', range: '0 – 49', meaning: '起步或转型阶段，优先补数据与可验证成果。' },
];

const fmtNum = (n: number) => {
  const rounded = Math.round(n * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
};

const clampScore = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

export function Career() {
  const { data, loading, refresh } = useFetch<CareerOverview>('/career');
  const [profileModal, setProfileModal] = React.useState(false);
  const [profileForm, setProfileForm] = React.useState({ ...emptyProfile });
  const [expModal, setExpModal] = React.useState<{ open: boolean; row?: CareerExperience }>({ open: false });
  const [expForm, setExpForm] = React.useState({ ...emptyExp });
  const [eduModal, setEduModal] = React.useState<{ open: boolean; row?: CareerEducation }>({ open: false });
  const [eduForm, setEduForm] = React.useState({ ...emptyEdu });
  const [goalModal, setGoalModal] = React.useState<{ open: boolean; row?: CareerGoal }>({ open: false });
  const [goalForm, setGoalForm] = React.useState({ ...emptyGoal });
  const [challengeModal, setChallengeModal] = React.useState<{ open: boolean; goal?: CareerGoal; row?: CareerChallenge }>({ open: false });
  const [challengeForm, setChallengeForm] = React.useState({ ...emptyChallenge });
  const [busy, setBusy] = React.useState(false);
  const [avatarBusy, setAvatarBusy] = React.useState(false);
  const [avatarBroken, setAvatarBroken] = React.useState(false);
  const [analysisGoal, setAnalysisGoal] = React.useState<CareerGoal | null>(null);
  const [rawOpen, setRawOpen] = React.useState(false);

  if (loading || !data) {
    return (
      <>
        <PageHeader eyebrow="CAREER · 职业" title="职业档案" />
        <div className="card"><Loading /></div>
      </>
    );
  }

  const profile = data.profile || ({} as CareerOverview['profile']);
  const analysis = data.analysis;
  const stats = data.stats;
  const activeGoals = (data.goals || []).filter((g) => g.status === '进行中').length;
  const metricValue = (key: string) => analysis.metrics.find((m) => m.key === key)?.value ?? 0;

  /** 五个维度的完整推导：公式、代入数值、合计与截断结果 */
  const ruleCards = [
    {
      key: 'strength', tone: 'emerald', label: '实力', weight: 0.24,
      desc: '已经沉淀下来的专业厚度：从业年限、可验证的成果条目与技能广度。',
      formula: '42 + 工作年限 × 4.2 + 成果条目 × 2.4 + 技能数 × 1.6',
      terms: [
        { label: '基准分', expr: '固定底分', value: 42 },
        { label: '工作年限', expr: `${stats.years} 年 × 4.2`, value: stats.years * 4.2 },
        { label: '成果条目', expr: `${stats.milestoneCount} 条 × 2.4`, value: stats.milestoneCount * 2.4 },
        { label: '技能数', expr: `${stats.skillCount} 项 × 1.6`, value: stats.skillCount * 1.6 },
      ],
    },
    {
      key: 'competitiveness', tone: 'blue', label: '竞争力', weight: 0.22,
      desc: '横向比较时的差异度：待过的组织数量、技能密度与成果密度。',
      formula: '38 + 公司数 × 5.5 + 技能数 × 2.2 + 成果条目 × 2.1',
      terms: [
        { label: '基准分', expr: '固定底分', value: 38 },
        { label: '公司 / 组织', expr: `${stats.companies} 家 × 5.5`, value: stats.companies * 5.5 },
        { label: '技能数', expr: `${stats.skillCount} 项 × 2.2`, value: stats.skillCount * 2.2 },
        { label: '成果条目', expr: `${stats.milestoneCount} 条 × 2.1`, value: stats.milestoneCount * 2.1 },
      ],
    },
    {
      key: 'prospect', tone: 'violet', label: '职业前景', weight: 0.2,
      desc: '能力可迁移性与市场稀缺度：技能储备、年限带来沉淀、成果提供背书。',
      formula: '36 + 技能数 × 2.6 + 工作年限 × 2.5 + 成果条目 × 1.6',
      terms: [
        { label: '基准分', expr: '固定底分', value: 36 },
        { label: '技能数', expr: `${stats.skillCount} 项 × 2.6`, value: stats.skillCount * 2.6 },
        { label: '工作年限', expr: `${stats.years} 年 × 2.5`, value: stats.years * 2.5 },
        { label: '成果条目', expr: `${stats.milestoneCount} 条 × 1.6`, value: stats.milestoneCount * 1.6 },
      ],
    },
    {
      key: 'growth', tone: 'gold', label: '成长潜力', weight: 0.17,
      desc: '向上生长的动能：正在推进的目标数量、目标平均完成度与技能积累。',
      formula: '32 + 平均目标完成度 × 0.5 + 进行中目标 × 4 + 技能数 × 1.4',
      terms: [
        { label: '基准分', expr: '固定底分', value: 32 },
        { label: '平均完成度', expr: `${stats.avgGoalProgress}% × 0.5`, value: stats.avgGoalProgress * 0.5 },
        { label: '进行中目标', expr: `${activeGoals} 个 × 4`, value: activeGoals * 4 },
        { label: '技能数', expr: `${stats.skillCount} 项 × 1.4`, value: stats.skillCount * 1.4 },
      ],
    },
    {
      key: 'execution', tone: 'rose', label: '执行力', weight: 0.17,
      desc: '把计划落地的能力：目标推进率、已达成数量与目标体量。',
      formula: '30 + 平均完成度 × 0.55 + 已达成目标 × 6 + 目标总数 × 2',
      terms: [
        { label: '基准分', expr: '固定底分', value: 30 },
        { label: '平均完成度', expr: `${stats.avgGoalProgress}% × 0.55`, value: stats.avgGoalProgress * 0.55 },
        { label: '已达成目标', expr: `${stats.achievedGoals} 个 × 6`, value: stats.achievedGoals * 6 },
        { label: '目标总数', expr: `${stats.goalCount} 个 × 2`, value: stats.goalCount * 2 },
      ],
    },
  ].map((card) => {
    const raw = card.terms.reduce((acc, term) => acc + term.value, 0);
    const value = metricValue(card.key);
    const gap = Math.max(0, 100 - raw);
    const ranked = [...card.terms.slice(1)].sort((a, b) => b.value - a.value);
    const top = ranked[0];
    const weak = ranked[ranked.length - 1];
    const hasData = ranked.some((term) => term.value > 0);
    const why: string[] = [];

    if (!hasData) {
      why.push(`这一项目前几乎全靠 ${card.terms[0].value} 分底分支撑：${ranked.map((term) => term.label).join('、')}都还没有可计入的数据，所以只有 ${value} 分。补上第一条可验证记录，分数会立刻变化。`);
    } else if (raw >= 100) {
      why.push(`按公式合计 ${fmtNum(raw)} 分，已经触到 100 分上限，超出的部分被截断——在这套模型里这项已经饱和。`);
      why.push(`给你 ${value} 分的主要推力是${top.label}（+${fmtNum(top.value)}），其次是${ranked[1].label}（+${fmtNum(ranked[1].value)}）；继续堆同类数量不会再加分，能真正拉开差距的是质量与可验证性。`);
    } else if (value >= 76) {
      why.push(`按公式合计 ${fmtNum(raw)} 分，属于高位。${top.label}是最主要的推力（+${fmtNum(top.value)}），${weak.label}是相对短板（仅 +${fmtNum(weak.value)}）。`);
      why.push(`距离满分还有 ${fmtNum(gap)} 分空间，优先补${weak.label}，是当前最划算的加分项。`);
    } else if (value >= 50) {
      why.push(`按公式合计 ${fmtNum(raw)} 分，处于中段。${top.label}贡献最大（+${fmtNum(top.value)}），但${weak.label}只有 +${fmtNum(weak.value)}，是目前最直接的短板。`);
      why.push(`补齐${weak.label}还能再拿 ${fmtNum(gap)} 分，比继续加强${top.label}更有效。`);
    } else {
      why.push(`按公式合计 ${fmtNum(raw)} 分，偏低。可计入的数据太少——${weak.label}几乎没有贡献（+${fmtNum(weak.value)}），分数主要停留在底分附近。`);
      why.push(`先补一条与${weak.label}相关的可验证记录，是提升这项最快的方式。`);
    }

    return { ...card, value, raw, why };
  });

  const weightedSum = ruleCards.reduce((acc, card) => acc + card.value * card.weight, 0);
  const rankedMetrics = [...analysis.metrics].sort((a, b) => b.value - a.value);
  const strongest = rankedMetrics[0];
  const weakest = rankedMetrics[rankedMetrics.length - 1];
  const tierMeaning = TIER_SCALE.find((tier) => tier.level === analysis.rank.level)?.meaning || '';

  const openProfile = () => {
    setProfileForm({
      name: profile.name || '', headline: profile.headline || '', location: profile.location || '',
      phone: profile.phone || '', email: profile.email || '', birthYear: profile.birthYear || '',
      education: profile.education || '', years: String(profile.years || ''),
      summary: profile.summary || '',
      skills: (profile.skills || []).join('\n'), links: (profile.links || []).join('\n'),
    });
    setProfileModal(true);
  };

  const saveProfile = async () => {
    try {
      await api.put('/career/profile', { ...profileForm, years: Number(profileForm.years) || 0 });
      toast('职业档案已更新');
      setProfileModal(false);
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const openExp = (row?: CareerExperience) => {
    setExpForm(
      row
        ? { company: row.company, role: row.role, department: row.department || '', period: row.period || '', start: row.start || '', end: row.end || '', current: !!row.current, highlights: (row.highlights || []).join('\n'), note: row.note || '' }
        : { ...emptyExp },
    );
    setExpModal({ open: true, row });
  };

  const saveExp = async () => {
    if (!expForm.company.trim()) return toast('请填写公司或组织', 'error');
    try {
      const payload = { ...expForm, highlights: expForm.highlights.split(/\n+/).filter(Boolean) };
      if (expModal.row) await api.patch(`/career/experiences/${expModal.row.id}`, payload);
      else await api.post('/career/experiences', payload);
      toast('经历已保存');
      setExpModal({ open: false });
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const openEdu = (row?: CareerEducation) => {
    setEduForm(
      row
        ? { school: row.school, major: row.major || '', degree: row.degree || '', period: row.period || '', start: row.start || '', end: row.end || '', current: !!row.current, highlights: (row.highlights || []).join('\n') }
        : { ...emptyEdu },
    );
    setEduModal({ open: true, row });
  };

  const saveEdu = async () => {
    if (!eduForm.school.trim()) return toast('请填写学校', 'error');
    try {
      const payload = { ...eduForm, highlights: eduForm.highlights.split(/\n+/).filter(Boolean) };
      if (eduModal.row) await api.patch(`/career/education/${eduModal.row.id}`, payload);
      else await api.post('/career/education', payload);
      toast('教育经历已保存');
      setEduModal({ open: false });
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const removeTimeline = async (kind: 'work' | 'education', id: string) => {
    try {
      await api.del(kind === 'work' ? `/career/experiences/${id}` : `/career/education/${id}`);
      toast('已删除');
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const openGoal = (row?: CareerGoal) => {
    setGoalForm(
      row
        ? { title: row.title, horizon: row.horizon, category: row.category || '职业', detail: row.detail || '', progress: String(row.progress || 0), status: row.status, targetDate: row.targetDate || '' }
        : { ...emptyGoal },
    );
    setGoalModal({ open: true, row });
  };

  const saveGoal = async () => {
    if (!goalForm.title.trim()) return toast('请填写目标名称', 'error');
    try {
      const payload = { ...goalForm, progress: Number(goalForm.progress) || 0 };
      if (goalModal.row) await api.patch(`/career/goals/${goalModal.row.id}`, payload);
      else await api.post('/career/goals', payload);
      toast('目标已保存，分析已生成');
      setGoalModal({ open: false });
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const reanalyze = async (row: CareerGoal) => {
    try {
      await api.post(`/career/goals/${row.id}/analyze`);
      toast('分析已重新生成');
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const removeGoal = async (row: CareerGoal) => {
    try {
      await api.del(`/career/goals/${row.id}`);
      toast('目标已删除');
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const localToday = () => {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  };

  const openChallenge = (goal: CareerGoal, row?: CareerChallenge) => {
    setChallengeForm(
      row
        ? { goalId: row.goalId, date: row.date, challenge: row.challenge, mood: row.mood || '', encouragement: row.encouragement || '', solution: row.solution || '', result: row.result || '' }
        : { ...emptyChallenge, goalId: goal.id, date: localToday() },
    );
    setChallengeModal({ open: true, goal, row });
  };

  const saveChallenge = async () => {
    if (!challengeForm.goalId) return toast('请选择目标', 'error');
    if (!challengeForm.challenge.trim()) return toast('请填写遇到的挑战', 'error');
    try {
      if (challengeModal.row) await api.patch(`/career/challenges/${challengeModal.row.id}`, challengeForm);
      else await api.post('/career/challenges', challengeForm);
      toast('挑战记录已保存');
      setChallengeModal({ open: false });
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const removeChallenge = async (row: CareerChallenge) => {
    try {
      await api.del(`/career/challenges/${row.id}`);
      toast('挑战记录已删除');
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const uploadResume = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      const file = files[0];
      const dataUrl = await readUpload(file, 'resume');
      await api.post('/career/resume', { dataUrl, name: file.name });
      toast('简历已上传');
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const removeResume = async () => {
    try {
      await api.del('/career/resume');
      toast('简历已移除');
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const uploadAvatar = async (files: FileList | null) => {
    if (!files?.length) return;
    setAvatarBusy(true);
    try {
      assertImageFile(files[0]);
      const dataUrl = await toSquareDataUrl(files[0]);
      await api.post('/career/avatar', { dataUrl });
      setAvatarBroken(false);
      toast('头像已更新');
    } catch (err: any) {
      toast(err.message, 'error');
    } finally {
      setAvatarBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="CAREER · 职业"
        title="职业档案"
        desc="把走过的路沉淀成一条清晰的时间线：做过什么、拿到什么结果、下一步要去哪里。"
        actions={
          <>
            <button className="btn ghost sm" onClick={openProfile}><Icon name="settings" size={13} /> 编辑档案</button>
            <button className="btn primary" onClick={() => openExp()}><Icon name="plus" size={14} /> 新增经历</button>
          </>
        }
      />

      <section className="card career-hero">
        <div className="career-identity">
          <div className="career-avatar">
            {profile.avatarFile && !avatarBroken ? (
              <img src="/api/career/avatar" alt={profile.name || '头像'} onError={() => setAvatarBroken(true)} />
            ) : (
              <span className="career-avatar-fallback">{profile.name ? profile.name.slice(0, 1) : <Icon name="user" size={28} />}</span>
            )}
            <label className="career-avatar-mask" title="更换头像">
              <Icon name="camera" size={15} />
              <span>{avatarBusy ? '上传中…' : '换头像'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                style={{ display: 'none' }}
                disabled={avatarBusy}
                onChange={(e) => { uploadAvatar(e.target.files); e.target.value = ''; }}
              />
            </label>
          </div>
          <div style={{ minWidth: 0 }}>
            <div className="eyebrow">PROFILE</div>
            <h2 className="career-name">{profile.name || '未填写姓名'}</h2>
            <div className="career-headline">{profile.headline || '一句话介绍自己'}</div>
            <div className="career-meta-row">
              {profile.location && <span><Icon name="pin" size={12} /> {profile.location}</span>}
              {profile.education && <span><Icon name="book" size={12} /> {profile.education}</span>}
              {profile.years ? <span><Icon name="clock" size={12} /> {profile.years} 年经验</span> : null}
              {profile.email && <span>{profile.email}</span>}
              {profile.phone && <span>{profile.phone}</span>}
            </div>
          </div>
        </div>

        <div className="career-summary">
          {profile.summary || '还没有写个人简介。一段好的简介应该回答：你是谁、擅长什么、做过什么。'}
        </div>

        <div className="career-resume">
          <div>
            <span className="eyebrow">RESUME</span>
            <div className="career-resume-name">{profile.resumeFile ? profile.resumeName || '已上传简历' : '还没有上传简历'}</div>
            <div className="card-sub">支持 DOCX / PDF，原文件保存在服务器，可随时下载或导出最新版。</div>
          </div>
          <div className="career-resume-actions">
            <label className={`btn sm ${busy ? 'disabled' : ''}`} style={{ cursor: 'pointer' }}>
              <Icon name="upload" size={13} /> {busy ? '上传中…' : profile.resumeFile ? '替换简历' : '上传简历'}
              <input
                type="file"
                accept=".docx,.doc,.pdf"
                style={{ display: 'none' }}
                onChange={(e) => { uploadResume(e.target.files); e.target.value = ''; }}
              />
            </label>
            {profile.resumeFile && (
              <a className="btn sm ghost" href="/api/career/resume" target="_blank" rel="noreferrer"><Icon name="download" size={13} /> 原文件</a>
            )}
            <a className="btn sm ghost" href="/api/career/export.docx"><Icon name="download" size={13} /> 导出 Word</a>
            {profile.resumeFile && <button className="btn sm danger-ghost" onClick={removeResume}>移除</button>}
          </div>
        </div>
      </section>

      <div className="stat-strip" style={{ marginBottom: 18 }}>
        {[
          { label: '职场经历', value: data.stats.experienceCount, sub: `${data.stats.companies} 家公司` },
          { label: '成果条目', value: data.stats.milestoneCount, sub: '量化与项目记录' },
          { label: '技能模块', value: data.stats.skillCount, sub: '能力标签' },
          { label: '目标推进', value: `${data.stats.avgGoalProgress}%`, sub: `${data.stats.achievedGoals} 个已达成` },
        ].map((item) => (
          <div key={item.label} className="card flat stat-cell">
            <span className="stat-label">{item.label}</span>
            <span className="stat-value sm">{item.value}</span>
            <span className="stat-sub">{item.sub}</span>
          </div>
        ))}
      </div>

      <div className="grid career-grid">
        <section className="card span-7">
          <div className="card-head">
            <div>
              <div className="card-title">经历时间线</div>
              <div className="card-sub">求学与职场，从近到远</div>
            </div>
            <div className="row" style={{ gap: 6 }}>
              <button className="btn ghost sm" onClick={() => openEdu()}><Icon name="plus" size={12} /> 教育</button>
              <button className="btn ghost sm" onClick={() => openExp()}><Icon name="plus" size={12} /> 工作</button>
            </div>
          </div>

          {data.timeline.length === 0 ? (
            <Empty title="时间线还是空的" hint="先添加一段教育或工作经历。" />
          ) : (
            <div className="career-timeline">
              {data.timeline.map((item) => (
                <div key={`${item.kind}-${item.id}`} className="career-node">
                  <span className={`career-node-dot ${item.kind}`} />
                  <div className="career-node-head">
                    <div>
                      <div className="career-node-period">{item.period || `${item.start} — ${item.current ? '至今' : item.end || ''}`}</div>
                      <h3>{item.org}</h3>
                      <div className="career-node-role">
                        {item.title}
                        {item.kind === 'work' && item.department && <span className="career-node-dept">{item.department}</span>}
                      </div>
                    </div>
                    <div className="row" style={{ gap: 4 }}>
                      <Tag tone={item.kind === 'work' ? 'blue' : 'gold'}>{item.kind === 'work' ? '职场' : '教育'}</Tag>
                      {item.current && <Tag tone="emerald">进行中</Tag>}
                    </div>
                  </div>
                  {item.highlights.length > 0 && (
                    <ul className="career-highlights">
                      {item.highlights.map((h, i) => <li key={i}>{h}</li>)}
                    </ul>
                  )}
                  <div className="row-actions">
                    <button className="btn ghost sm" onClick={() => (item.kind === 'work' ? openExp(data.experiences.find((x) => x.id === item.id)) : openEdu(data.education.find((x) => x.id === item.id)))}>
                      <Icon name="edit" size={12} /> 编辑
                    </button>
                    <button className="btn danger-ghost sm" onClick={() => removeTimeline(item.kind, item.id)}><Icon name="trash" size={12} /> 删除</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <CareerEvaluation onRules={() => setRawOpen(true)} />

        <section className="card span-7">
          <div className="card-head">
            <div>
              <div className="card-title">目标与分析</div>
              <div className="card-sub">按目标记录生成规则建议，可另行生成模型解读</div>
            </div>
            <button className="btn ghost sm" onClick={() => openGoal()}><Icon name="plus" size={12} /> 新目标</button>
          </div>

          <SectionAnalysis section="career" title="目标进展分析" />

          {data.goals.length === 0 ? (
            <Empty title="还没有目标" hint="设一个 90 天目标，让分析系统开始工作。" action={<button className="btn primary sm" onClick={() => openGoal()}><Icon name="plus" size={12} /> 新增目标</button>} />
          ) : (
            <div className="stack" style={{ gap: 14 }}>
              {data.goals.map((goal) => (
                <article key={goal.id} className="goal-card">
                  <div className="goal-head">
                    <div style={{ minWidth: 0 }}>
                      <h3>{goal.title}</h3>
                      <div className="goal-meta">
                        <Tag tone="line">{goal.horizon}</Tag>
                        <Tag tone={goal.status === '已达成' ? 'emerald' : goal.status === '已搁置' ? 'plain' : 'blue'}>{goal.status}</Tag>
                        {goal.targetDate && <span>{goal.targetDate}</span>}
                      </div>
                    </div>
                    <div className="goal-score">{goal.analysis?.score ?? '—'}<small>分</small></div>
                  </div>
                  <Track value={(Number(goal.progress) || 0) / 100} thin />
                  <div className="goal-progress-row">
                    <span>完成度</span>
                    <strong>{goal.progress}%</strong>
                  </div>
                  {goal.detail && <p className="goal-detail">{goal.detail}</p>}
                  {goal.analysis?.items?.length ? (
                    <div className="ai-list">
                      {goal.analysis.items.map((item, i) => (
                        <div key={i} className="ai-item">
                          <span className={`ai-label ${item.label}`}>{item.label}</span>
                          <p>{item.text}</p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="form-note">保存后会自动生成分析条目。</p>
                  )}
                  {(() => {
                    const list = data.challenges.filter((c) => c.goalId === goal.id);
                    if (!list.length) return null;
                    return (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
                        <div style={{ fontSize: 12, color: 'var(--text-3,#888)', fontWeight: 600 }}>挑战记录 · {list.length}</div>
                        {list.map((ch) => (
                          <details key={ch.id} style={{ border: '1px solid var(--border,#eee)', borderRadius: 8, padding: '8px 10px', background: 'var(--bg-2,#fafafa)' }}>
                            <summary style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8, listStyle: 'none', fontSize: 13, lineHeight: 1.4 }}>
                              <span style={{ fontSize: 12, color: 'var(--text-3,#999)', flexShrink: 0 }}>{ch.date}</span>
                              {ch.mood && <Tag tone={moodTone(ch.mood)}>{moodLabel(ch.mood)}</Tag>}
                              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 500, color: 'var(--text-1,#222)' }}>{ch.challenge}</span>
                            </summary>
                            <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
                              {ch.encouragement && <ChallengeField label="鼓励自己的话" value={ch.encouragement} />}
                              {ch.solution && <ChallengeField label="解决方案" value={ch.solution} />}
                              {ch.result && <ChallengeField label="结果" value={ch.result} />}
                              <div className="row-actions" style={{ marginTop: 4 }}>
                                <button type="button" className="btn ghost sm" onClick={() => openChallenge(goal, ch)}><Icon name="edit" size={12} /> 编辑</button>
                                <button type="button" className="btn danger-ghost sm" onClick={() => removeChallenge(ch)}><Icon name="trash" size={12} /> 删除</button>
                              </div>
                            </div>
                          </details>
                        ))}
                      </div>
                    );
                  })()}
                  <div className="row-actions">
                    <button type="button" className="btn ghost sm" onClick={() => openChallenge(goal)}><Icon name="plus" size={12} /> 记录挑战</button>
                    <button type="button" className="btn ghost sm" onClick={() => openGoal(goal)}><Icon name="edit" size={12} /> 编辑</button>
                    <button className="btn ghost sm" onClick={() => reanalyze(goal)}><Icon name="spark" size={12} /> 重新分析</button>
                    <button className="btn ghost sm" onClick={() => setAnalysisGoal(goal)}><Icon name="spark" size={12} /> 目标 AI 解读</button>
                    <button className="btn danger-ghost sm" onClick={() => removeGoal(goal)}><Icon name="trash" size={12} /> 删除</button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {(profile.skills || []).length > 0 && (
          <section className="card span-5">
            <div className="card-head">
              <div>
                <div className="card-title">能力与资质</div>
                <div className="card-sub">技术栈、方法论与认证</div>
              </div>
            </div>
            <div className="skill-grid">
              {profile.skills.map((skill, i) => (
                <div key={i} className="skill-item">
                  <span className="skill-index">{String(i + 1).padStart(2, '0')}</span>
                  <p>{skill}</p>
                </div>
              ))}
            </div>
            {(profile.links || []).length > 0 && (
              <div className="career-links">
                {profile.links.map((link) => (
                  <a key={link} href={link} target="_blank" rel="noreferrer" className="tag line">{link.replace(/^https?:\/\//, '')} ↗</a>
                ))}
              </div>
            )}
          </section>
        )}
      </div>

      <Modal
        open={profileModal}
        title="编辑职业档案"
        width={760}
        onClose={() => setProfileModal(false)}
        footer={
          <>
            <button className="btn ghost" onClick={() => setProfileModal(false)}>取消</button>
            <button className="btn primary" onClick={saveProfile}><Icon name="check" size={14} /> 保存</button>
          </>
        }
      >
        <div className="form-grid">
          <div className="field"><label>姓名</label><input className="input" value={profileForm.name} onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })} /></div>
          <div className="field"><label>一句话头衔</label><input className="input" value={profileForm.headline} onChange={(e) => setProfileForm({ ...profileForm, headline: e.target.value })} /></div>
          <div className="field"><label>城市</label><input className="input" value={profileForm.location} onChange={(e) => setProfileForm({ ...profileForm, location: e.target.value })} /></div>
          <div className="field"><label>工作年限</label><input className="input" type="number" value={profileForm.years} onChange={(e) => setProfileForm({ ...profileForm, years: e.target.value })} /></div>
          <div className="field"><label>出生年份</label><input className="input" value={profileForm.birthYear} onChange={(e) => setProfileForm({ ...profileForm, birthYear: e.target.value })} /></div>
          <div className="field"><label>最高学历</label><input className="input" value={profileForm.education} onChange={(e) => setProfileForm({ ...profileForm, education: e.target.value })} /></div>
          <div className="field"><label>邮箱</label><input className="input" value={profileForm.email} onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })} /></div>
          <div className="field"><label>电话</label><input className="input" value={profileForm.phone} onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })} /></div>
          <div className="field full"><label>个人简介</label><textarea className="textarea" rows={4} value={profileForm.summary} onChange={(e) => setProfileForm({ ...profileForm, summary: e.target.value })} /></div>
          <div className="field full"><label>技能与资质（每行一条）</label><textarea className="textarea" rows={5} value={profileForm.skills} onChange={(e) => setProfileForm({ ...profileForm, skills: e.target.value })} /></div>
          <div className="field full"><label>链接（每行一个）</label><textarea className="textarea" rows={2} value={profileForm.links} onChange={(e) => setProfileForm({ ...profileForm, links: e.target.value })} /></div>
        </div>
      </Modal>

      <Modal
        open={expModal.open}
        title={expModal.row ? '编辑工作经历' : '新增工作经历'}
        width={700}
        onClose={() => setExpModal({ open: false })}
        footer={
          <>
            <button className="btn ghost" onClick={() => setExpModal({ open: false })}>取消</button>
            <button className="btn primary" onClick={saveExp}><Icon name="check" size={14} /> 保存</button>
          </>
        }
      >
        <div className="form-grid">
          <div className="field"><label>公司 / 组织</label><input className="input" value={expForm.company} onChange={(e) => setExpForm({ ...expForm, company: e.target.value })} /></div>
          <div className="field"><label>部门</label><input className="input" placeholder="例如：产品部 / 增长组" value={expForm.department} onChange={(e) => setExpForm({ ...expForm, department: e.target.value })} /></div>
          <div className="field"><label>职位</label><input className="input" value={expForm.role} onChange={(e) => setExpForm({ ...expForm, role: e.target.value })} /></div>
          <div className="field"><label>展示时间段</label><input className="input" placeholder="2024.9 - 2026.4" value={expForm.period} onChange={(e) => setExpForm({ ...expForm, period: e.target.value })} /></div>
          <div className="field"><label>开始日期</label><input className="input" type="date" value={expForm.start} onChange={(e) => setExpForm({ ...expForm, start: e.target.value })} /></div>
          <div className="field"><label>结束日期</label><input className="input" type="date" value={expForm.end} disabled={expForm.current} onChange={(e) => setExpForm({ ...expForm, end: e.target.value })} /></div>
          <div className="field">
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input type="checkbox" checked={expForm.current} onChange={(e) => setExpForm({ ...expForm, current: e.target.checked })} /> 至今
            </label>
          </div>
          <div className="field full"><label>成果（每行一条）</label><textarea className="textarea" rows={7} value={expForm.highlights} onChange={(e) => setExpForm({ ...expForm, highlights: e.target.value })} /></div>
          <div className="field full"><label>备注</label><input className="input" value={expForm.note} onChange={(e) => setExpForm({ ...expForm, note: e.target.value })} /></div>
        </div>
      </Modal>

      <Modal
        open={eduModal.open}
        title={eduModal.row ? '编辑教育经历' : '新增教育经历'}
        width={700}
        onClose={() => setEduModal({ open: false })}
        footer={
          <>
            <button className="btn ghost" onClick={() => setEduModal({ open: false })}>取消</button>
            <button className="btn primary" onClick={saveEdu}><Icon name="check" size={14} /> 保存</button>
          </>
        }
      >
        <div className="form-grid">
          <div className="field"><label>学校</label><input className="input" value={eduForm.school} onChange={(e) => setEduForm({ ...eduForm, school: e.target.value })} /></div>
          <div className="field"><label>专业</label><input className="input" value={eduForm.major} onChange={(e) => setEduForm({ ...eduForm, major: e.target.value })} /></div>
          <div className="field"><label>学历</label><input className="input" value={eduForm.degree} onChange={(e) => setEduForm({ ...eduForm, degree: e.target.value })} /></div>
          <div className="field"><label>展示时间段</label><input className="input" placeholder="2015 - 2019" value={eduForm.period} onChange={(e) => setEduForm({ ...eduForm, period: e.target.value })} /></div>
          <div className="field"><label>开始日期</label><input className="input" type="date" value={eduForm.start} onChange={(e) => setEduForm({ ...eduForm, start: e.target.value })} /></div>
          <div className="field"><label>结束日期</label><input className="input" type="date" value={eduForm.end} disabled={eduForm.current} onChange={(e) => setEduForm({ ...eduForm, end: e.target.value })} /></div>
          <div className="field full"><label>亮点（每行一条）</label><textarea className="textarea" rows={5} value={eduForm.highlights} onChange={(e) => setEduForm({ ...eduForm, highlights: e.target.value })} /></div>
        </div>
      </Modal>

      <Modal
        open={goalModal.open}
        title={goalModal.row ? '编辑目标' : '新增目标'}
        width={700}
        onClose={() => setGoalModal({ open: false })}
        footer={
          <>
            <button className="btn ghost" onClick={() => setGoalModal({ open: false })}>取消</button>
            <button className="btn primary" onClick={saveGoal}><Icon name="check" size={14} /> 保存并分析</button>
          </>
        }
      >
        <div className="form-grid">
          <div className="field full"><label>目标名称</label><input className="input" placeholder="例如：完成一个阶段性目标" value={goalForm.title} onChange={(e) => setGoalForm({ ...goalForm, title: e.target.value })} /></div>
          <div className="field">
            <label>周期</label>
            <select className="select" value={goalForm.horizon} onChange={(e) => setGoalForm({ ...goalForm, horizon: e.target.value })}>
              {data.horizons.map((h) => <option key={h} value={h}>{h}</option>)}
            </select>
          </div>
          <div className="field">
            <label>分类</label>
            <select className="select" value={goalForm.category} onChange={(e) => setGoalForm({ ...goalForm, category: e.target.value })}>
              {['职业', '心智', '健康', '财务', '关系', '旅行'].map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="field">
            <label>状态</label>
            <select className="select" value={goalForm.status} onChange={(e) => setGoalForm({ ...goalForm, status: e.target.value })}>
              {['进行中', '已达成', '已搁置'].map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div className="field"><label>目标日期</label><input className="input" type="date" value={goalForm.targetDate} onChange={(e) => setGoalForm({ ...goalForm, targetDate: e.target.value })} /></div>
          <div className="field full">
            <label>完成度（{goalForm.progress}%）</label>
            <input type="range" min={0} max={100} value={goalForm.progress} onChange={(e) => setGoalForm({ ...goalForm, progress: e.target.value })} />
          </div>
          <div className="field full"><label>目标描述</label><textarea className="textarea" rows={4} placeholder="做到什么程度算完成？有哪些关键动作？" value={goalForm.detail} onChange={(e) => setGoalForm({ ...goalForm, detail: e.target.value })} /></div>
        </div>
      </Modal>

      <Modal
        open={challengeModal.open}
        title={challengeModal.row ? '编辑挑战记录' : '记录挑战'}
        width={640}
        onClose={() => setChallengeModal({ open: false })}
        footer={
          <>
            <button className="btn ghost" onClick={() => setChallengeModal({ open: false })}>取消</button>
            <button className="btn primary" onClick={saveChallenge}><Icon name="check" size={14} /> 保存</button>
          </>
        }
      >
        <div className="form-grid">
          <div className="field full"><label>所属目标</label><input className="input" value={challengeModal.goal?.title || ''} readOnly style={{ background: 'var(--bg-2,#f5f5f5)' }} /></div>
          <div className="field"><label>时间</label><input className="input" type="date" value={challengeForm.date} onChange={(e) => setChallengeForm({ ...challengeForm, date: e.target.value })} /></div>
          <div className="field">
            <label>心情</label>
            <select className="select" value={challengeForm.mood} onChange={(e) => setChallengeForm({ ...challengeForm, mood: e.target.value })}>
              <option value="">不记录</option>
              {MOOD_TYPES.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
            </select>
          </div>
          <div className="field full"><label>遇到的挑战</label><textarea className="textarea" rows={3} placeholder="今天卡在哪了？" value={challengeForm.challenge} onChange={(e) => setChallengeForm({ ...challengeForm, challenge: e.target.value })} /></div>
          <div className="field full"><label>鼓励自己的话</label><textarea className="textarea" rows={2} placeholder="给自己一句打气的话" value={challengeForm.encouragement} onChange={(e) => setChallengeForm({ ...challengeForm, encouragement: e.target.value })} /></div>
          <div className="field full"><label>解决方案</label><textarea className="textarea" rows={2} placeholder="打算怎么破局？" value={challengeForm.solution} onChange={(e) => setChallengeForm({ ...challengeForm, solution: e.target.value })} /></div>
          <div className="field full"><label>结果</label><textarea className="textarea" rows={2} placeholder="后来怎样了？" value={challengeForm.result} onChange={(e) => setChallengeForm({ ...challengeForm, result: e.target.value })} /></div>
        </div>
      </Modal>

      <Modal
        open={rawOpen}
        title="职业指标 · 规则参考"
        sub="每一分怎么来的：用了哪些数据、按什么公式、结果如何截断"
        width={780}
        onClose={() => setRawOpen(false)}
        footer={
          <button className="btn primary" onClick={() => setRawOpen(false)}><Icon name="check" size={14} /> 知道了</button>
        }
      >
        {analysis && (
          <div className="career-raw">
            <p className="career-raw-guide">
              这份评价由本地规则引擎生成：输入是职业档案中的年限、经历、成果、技能与目标数据，按固定公式计算后四舍五入。不调用大模型，不联网，同一份数据永远得到同一个结果。下面按顺序列出算法、代入的数值与最终结论。
            </p>

            <div className="career-raw-overview">
              <div>
                <span>综合分</span>
                <strong>{analysis.score}</strong>
                <em>满分 100</em>
              </div>
              <div>
                <span>职业段位</span>
                <strong>{analysis.rank.level}</strong>
                <em>{analysis.rank.label} · {analysis.rank.en}</em>
              </div>
              <div>
                <span>同龄人分位</span>
                <strong>{analysis.peer.percentile}%</strong>
                <em>线性估算值</em>
              </div>
            </div>

            <section className="career-raw-section">
              <h4>规则总评</h4>
              <div className="career-raw-summary">
                <span>规则解读</span>
                <p>
                  综合 {analysis.score} 分，段位 {analysis.rank.label}（{analysis.rank.level}）。五维里最强的是{strongest.label}（{strongest.value} 分），最弱的是{weakest.label}（{weakest.value} 分），相差 {strongest.value - weakest.value} 分。
                </p>
                <p>
                  {tierMeaning}加权后能到 {analysis.score} 分，主要靠{strongest.label}稳住总分；{weakest.label}限制了上限，所以未来方向把它排在了第一位。
                </p>
              </div>
            </section>

            <section className="career-raw-section">
              <h4>1 · 综合分怎么算</h4>
              <p className="career-raw-note">五个维度各有固定权重，权重合计 100%。先加权求和，再四舍五入为整数。</p>
              <div className="career-weight-list">
                {ruleCards.map((card) => (
                  <div key={card.key} className={`career-weight tone-${card.tone}`}>
                    <span>{card.label}</span>
                    <i className="career-weight-bar"><b style={{ width: `${card.weight * 100}%` }} /></i>
                    <em>×{card.weight.toFixed(2)}</em>
                  </div>
                ))}
              </div>
              <div className="career-formula-block">
                综合分 = {ruleCards.map((card) => `${card.label} ${card.value} × ${card.weight.toFixed(2)}`).join(' + ')}
              </div>
              <div className="career-formula-block">
                = {ruleCards.map((card) => fmtNum(card.value * card.weight)).join(' + ')} = {fmtNum(weightedSum)} → 四舍五入 = <b>{analysis.score}</b>
              </div>
              <div className="career-scale">
                {TIER_SCALE.map((tier) => (
                  <div key={tier.level} className={`career-scale-item${analysis.rank.level === tier.level ? ' is-active' : ''}`}>
                    <b>{tier.level}</b>
                    <span>{tier.label}</span>
                    <em>{tier.range}</em>
                  </div>
                ))}
              </div>
              <p className="career-raw-note">段位规则：综合分落入哪一档即对应哪一级；当前 {analysis.score} 分落在 {analysis.rank.level} 级区间，{tierMeaning}</p>
            </section>

            <section className="career-raw-section">
              <h4>2 · 本次用到的输入数据</h4>
              <div className="career-raw-stats">
                {[
                  { label: '工作年限', value: stats.years, unit: '年' },
                  { label: '工作经历', value: stats.experienceCount, unit: '段' },
                  { label: '公司 / 组织', value: stats.companies, unit: '家' },
                  { label: '成果条目', value: stats.milestoneCount, unit: '条' },
                  { label: '技能标签', value: stats.skillCount, unit: '项' },
                  { label: '目标总数', value: stats.goalCount, unit: '个' },
                  { label: '进行中目标', value: activeGoals, unit: '个' },
                  { label: '已达成目标', value: stats.achievedGoals, unit: '个' },
                  { label: '平均完成度', value: stats.avgGoalProgress, unit: '%' },
                ].map((item) => (
                  <div key={item.label} className="career-raw-stat">
                    <span>{item.label}</span>
                    <strong>{item.value}<em>{item.unit}</em></strong>
                  </div>
                ))}
              </div>
              <p className="career-raw-note">
                数据来源：职业档案（年限、技能）+ 工作经历（公司、成果条目）+ 职业目标（数量、完成度、状态）。改动任意一项，上面所有分数都会立即重算。
              </p>
            </section>

            <section className="career-raw-section">
              <h4>3 · 五个维度分别怎么算</h4>
              <p className="career-raw-note">每项先用固定公式求和，再截断到 0–100 区间并四舍五入，避免极端数据把分数拉爆。</p>
              {ruleCards.map((card) => (
                <div key={card.key} className={`career-rule tone-${card.tone}`}>
                  <div className="career-rule-head">
                    <strong>{card.label}</strong>
                    <span className="career-rule-weight">权重 {(card.weight * 100).toFixed(0)}%</span>
                    <span className="career-rule-score">{card.value} 分</span>
                  </div>
                  <p className="career-rule-desc">{card.desc}</p>
                  <div className="career-formula-block">{card.formula}</div>
                  <div className="career-rule-terms">
                    {card.terms.map((term) => (
                      <div key={term.label}>
                        <span>{term.label}</span>
                        <em>{term.expr}</em>
                        <b>{fmtNum(term.value)}</b>
                      </div>
                    ))}
                  </div>
                  <div className="career-rule-total">
                    合计 {fmtNum(card.raw)} → 截断取整 <strong>{clampScore(card.raw)}</strong> 分
                  </div>
                  <div className="career-rule-why">
                    <span>规则解读 · 为什么是 {card.value} 分</span>
                    {card.why.map((line) => <p key={line}>{line}</p>)}
                  </div>
                </div>
              ))}
            </section>

            <section className="career-raw-section">
              <h4>4 · 同龄人分位怎么来的</h4>
              <div className="career-formula-block">
                分位 = 18 + 综合分 {analysis.score} × 0.8 = {fmtNum(18 + analysis.score * 0.8)} → 取整 = <b>{analysis.peer.percentile}%</b>
              </div>
              <p className="career-raw-note">
                这是一个固定的线性映射，用来直观表达“相对位置”，并不是真实的同龄人样本统计，也没有接入行业基准数据。分数越高估算分位越高，上限 100%。
              </p>
            </section>

            <section className="career-raw-section">
              <h4>5 · 雷达图与未来方向</h4>
              <p className="career-raw-note">
                雷达图五条轴直接使用上面五个维度的分数（满分 100），不做归一化，所以面积大小可以直接横向比较。
              </p>
              <div className="career-formula-block">
                轴数据：{analysis.radar.map((axis) => `${axis.label} ${axis.score}`).join(' · ')}
              </div>
              <p className="career-raw-note">
                未来方向不是模型生成的内容：把五维按分数从低到高排序，取最低的 3 项，各配一条固定的改进文案——补短板优先于拉长板。
              </p>
              {analysis.directions.map((item) => (
                <div key={item.key} className={`career-raw-row tone-${item.tone}`}>
                  <strong>{item.label}</strong>
                  <span className="career-raw-score">{metricValue(item.key)}</span>
                  <p>{item.text}</p>
                </div>
              ))}
            </section>

            <section className="career-raw-section">
              <h4>6 · 计算特性与边界</h4>
              <ul className="career-raw-list">
                <li><b>可复现</b>：确定性规则，同样的输入永远得到同样的分数，方便核对与追踪变化。</li>
                <li><b>本地计算</b>：全部在服务端本地完成，不调用大模型，不上传个人数据。</li>
                <li><b>无行业基准</b>：分数是自我对照的成长指标，不代表市场薪酬或招聘结论。</li>
                <li><b>实时联动</b>：新增经历、技能或目标后，五维与综合分立即重算。</li>
                <li><b>区间截断</b>：任何维度超出 0–100 的部分会被截断，避免极端数据失真。</li>
              </ul>
            </section>

            <details className="career-raw-json">
              <summary>查看原始 JSON 数据</summary>
              <pre>{JSON.stringify({ analysis, stats, activeGoals }, null, 2)}</pre>
            </details>
          </div>
        )}
      </Modal>
      {analysisGoal && (
        <Modal open title="目标 AI 解读" onClose={() => setAnalysisGoal(null)}>
          <SectionAnalysis section="career-goal" subjectId={analysisGoal.id} title={analysisGoal.title} />
        </Modal>
      )}
    </>
  );
}
