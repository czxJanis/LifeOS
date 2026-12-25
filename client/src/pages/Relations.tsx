import React from 'react';
import { PageHeader } from '../components/AppShell';
import { Empty, Icon, Loading, Modal, Tag } from '../components/ui';
import { api } from '../lib/api';
import { useFetch } from '../lib/hooks';
import { shortDate, todayISO } from '../lib/format';
import { toast } from '../lib/toast';
import type { Milestone, Mood, Person, Relation, RelationshipsOverview } from '../types';

/* ---------------- 图谱布局 ---------------- */
const W = 960;
const H = 600;
const CX = W / 2;
const CY = H / 2;
const RING_RADIUS: Record<number, number> = { 5: 118, 4: 172, 3: 224, 2: 264, 1: 296 };
const RING_NAMES: Record<number, string> = { 5: '至亲', 4: '亲近', 3: '熟悉', 2: '相识', 1: '泛泛' };

interface NodePos { x: number; y: number }

/** 同心圆布局：亲疏决定环，环内按名称均匀分布（错相避免径向重叠） */
function layoutGraph(persons: Person[]): Map<string, NodePos> {
  const byRing = new Map<number, Person[]>();
  for (const p of persons) {
    const ring = Math.max(1, Math.min(5, p.closeness || 3));
    const arr = byRing.get(ring) || [];
    arr.push(p);
    byRing.set(ring, arr);
  }
  const pos = new Map<string, NodePos>();
  for (const [ring, arr] of byRing) {
    const r = RING_RADIUS[ring];
    arr
      .slice()
      .sort((a, b) => a.id.localeCompare(b.id))
      .forEach((p, i) => {
        const angle = (2 * Math.PI * i) / arr.length + ring * 0.7 - Math.PI / 2;
        pos.set(p.id, { x: CX + r * Math.cos(angle), y: CY + r * Math.sin(angle) });
      });
  }
  return pos;
}

function edgeGeometry(a: NodePos, b: NodePos) {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const bend = Math.min(34, len * 0.14);
  const cx = mx - (dy / len) * bend;
  const cy = my + (dx / len) * bend;
  return {
    d: `M${a.x.toFixed(1)},${a.y.toFixed(1)} Q${cx.toFixed(1)},${cy.toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)}`,
    lx: 0.25 * a.x + 0.5 * cx + 0.25 * b.x,
    ly: 0.25 * a.y + 0.5 * cy + 0.25 * b.y,
  };
}

const nodeRadius = (p: Person) => 20 + Math.max(1, Math.min(5, p.closeness || 3)) * 3.2;

function birthdayText(p: Person): string {
  if (p.daysToBirthday === null || p.daysToBirthday === undefined) return '';
  if (p.daysToBirthday === 0) return '今天生日';
  return `${p.daysToBirthday} 天后`;
}

const CLOSENESS_LABELS = ['', '泛泛', '相识', '熟悉', '亲近', '至亲'];

/* ---------------- 页面 ---------------- */
const emptyPersonForm = { name: '', type: 'person' as 'person' | 'pet', relation: '', birthday: '', closeness: 3, note: '' };
const emptyRelationForm = { fromId: '', toId: '', label: '朋友' };

/** 解析服务端生日字符串为表单可用结构 */
function parseBirthdayInput(raw: string): { calendar: 'solar' | 'lunar'; solar: string; year: number | null; lunarMonth: number; lunarDay: number; isLeap: boolean } {
  const s = String(raw || '').trim();
  if (s.startsWith('lunar:')) {
    const body = s.slice(6);
    const isLeap = body.endsWith('-leap');
    const datePart = isLeap ? body.slice(0, -5) : body;
    const parts = datePart.split('-').map(Number);
    let year: number | null = null, month: number, day: number;
    if (parts.length === 3) { [year, month, day] = parts; }
    else if (parts.length === 2) { [month, day] = parts; }
    else { return { calendar: 'lunar', solar: '', year: null, lunarMonth: 1, lunarDay: 1, isLeap: false }; }
    return { calendar: 'lunar', solar: '', year, lunarMonth: month || 1, lunarDay: day || 1, isLeap };
  }
  return { calendar: 'solar', solar: s, year: null, lunarMonth: 1, lunarDay: 1, isLeap: false };
}

function serializeLunarBirthday(year: number | null, month: number, day: number, isLeap: boolean): string {
  const m = String(month).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  const ymd = year ? `${year}-${m}-${d}` : `${m}-${d}`;
  return `lunar:${ymd}${isLeap ? '-leap' : ''}`;
}

export function Relations() {
  const { data, loading, refresh } = useFetch<RelationshipsOverview>('/relationships');
  const [personModal, setPersonModal] = React.useState<{ open: boolean; row?: Person }>({ open: false });
  const [personForm, setPersonForm] = React.useState(emptyPersonForm);
  const [birthdayCal, setBirthdayCal] = React.useState<'solar' | 'lunar'>('solar');
  const [lunarBd, setLunarBd] = React.useState({ year: null as number | null, month: 1, day: 1, isLeap: false });
  const [relationModal, setRelationModal] = React.useState<{ open: boolean; row?: Relation }>({ open: false });
  const [relationForm, setRelationForm] = React.useState(emptyRelationForm);
  const [detail, setDetail] = React.useState<Person | null>(null);

  // 大事记表单
  const [milestoneModal, setMilestoneModal] = React.useState<{ open: boolean; row?: Milestone; personId?: string }>({ open: false });
  const [milestoneForm, setMilestoneForm] = React.useState({ title: '', date: todayISO(), category: '生活', note: '' });

  // 情绪记录表单
  const [moodModal, setMoodModal] = React.useState<{ open: boolean; row?: Mood; personId?: string }>({ open: false });
  const [moodForm, setMoodForm] = React.useState({ mood: '', date: todayISO(), intensity: 3, trigger: '', note: '' });

  if (loading || !data) {
    return (
      <>
        <PageHeader eyebrow="BONDS · 关系图谱" title="人的联结" />
        <div className="card"><Loading /></div>
      </>
    );
  }

  const {
    persons = [],
    relations = [],
    me = { id: 'me' as const, name: '我', age: null },
    upcoming = [],
    stats = {} as RelationshipsOverview['stats'],
    milestones = [],
    moods = [],
    milestoneCategories = [],
    moodTypes = [],
  } = data;
  const pos = layoutGraph(persons);
  pos.set('me', { x: CX, y: CY });
  const personOf = (id: string) => persons.find((p) => p.id === id);
  const linkedToMe = (id: string) => relations.some((r) => (r.fromId === 'me' && r.toId === id) || (r.toId === 'me' && r.fromId === id));
  const relationsOf = (id: string) => relations.filter((r) => r.fromId === id || r.toId === id);
  const detailRelations = detail ? relationsOf(detail.id) : [];

  const openPerson = (row?: Person) => {
    const parsed = parseBirthdayInput(row?.birthday || '');
    setPersonForm(
      row
        ? { name: row.name, type: row.type, relation: row.relation || '', birthday: parsed.solar, closeness: row.closeness || 3, note: row.note || '' }
        : emptyPersonForm,
    );
    setBirthdayCal(parsed.calendar);
    setLunarBd({ year: parsed.year, month: parsed.lunarMonth, day: parsed.lunarDay, isLeap: parsed.isLeap });
    setPersonModal({ open: true, row });
    setDetail(null);
  };

  const openRelation = (row?: Relation, presetFrom?: string) => {
    setRelationForm(
      row
        ? { fromId: row.fromId, toId: row.toId, label: row.label }
        : { ...emptyRelationForm, fromId: presetFrom || 'me', toId: persons.find((p) => p.id !== (presetFrom || 'me'))?.id || persons[0]?.id || '' },
    );
    setRelationModal({ open: true, row });
  };

  const savePerson = async () => {
    if (!personForm.name.trim()) return toast('名字不能为空', 'error');
    let birthdayValue = '';
    if (birthdayCal === 'lunar') {
      birthdayValue = serializeLunarBirthday(lunarBd.year, lunarBd.month, lunarBd.day, lunarBd.isLeap);
    } else {
      birthdayValue = personForm.birthday.trim();
      if (birthdayValue && !/^\d{4}-\d{2}-\d{2}$|^\d{2}-\d{2}$/.test(birthdayValue))
        return toast('公历生日格式：YYYY-MM-DD 或 MM-DD', 'error');
    }
    try {
      const payload = { ...personForm, birthday: birthdayValue };
      if (personModal.row) await api.patch(`/persons/${personModal.row.id}`, payload);
      else await api.post('/persons', payload);
      toast(personModal.row ? '已更新' : '已加入图谱');
      setPersonModal({ open: false });
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const removePerson = async (row: Person) => {
    try {
      await api.del(`/persons/${row.id}`);
      toast('已删除，相关关系一并移除');
      setDetail(null);
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const saveRelation = async () => {
    if (!relationForm.fromId || !relationForm.toId) return toast('请选择关系两端', 'error');
    try {
      if (relationModal.row) await api.patch(`/relations/${relationModal.row.id}`, { label: relationForm.label });
      else await api.post('/relations', relationForm);
      toast(relationModal.row ? '关系已更新' : '关系已连接');
      setRelationModal({ open: false });
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const removeRelation = async (row: Relation) => {
    try {
      await api.del(`/relations/${row.id}`);
      toast('关系已移除');
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  /* ---------------- 大事记 ---------------- */
  const openMilestone = (row?: Milestone, personId?: string) => {
    setMilestoneForm(
      row
        ? { title: row.title, date: row.date, category: row.category, note: row.note }
        : { title: '', date: todayISO(), category: '生活', note: '' },
    );
    setMilestoneModal({ open: true, row, personId: row?.personId || personId });
  };

  const saveMilestone = async () => {
    if (!milestoneForm.title.trim()) return toast('请填写事件标题', 'error');
    if (!milestoneModal.personId) return toast('请选择关联人物', 'error');
    try {
      const payload = { ...milestoneForm, personId: milestoneModal.personId };
      if (milestoneModal.row) await api.patch(`/milestones/${milestoneModal.row.id}`, payload);
      else await api.post('/milestones', payload);
      toast(milestoneModal.row ? '大事记已更新' : '大事记已记录');
      setMilestoneModal({ open: false });
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const removeMilestone = async (row: Milestone) => {
    try {
      await api.del(`/milestones/${row.id}`);
      toast('已删除');
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  /* ---------------- 情绪记录 ---------------- */
  const openMood = (row?: Mood, personId?: string) => {
    setMoodForm(
      row
        ? { mood: row.mood, date: row.date, intensity: row.intensity, trigger: row.trigger, note: row.note }
        : { mood: '', date: todayISO(), intensity: 3, trigger: '', note: '' },
    );
    setMoodModal({ open: true, row, personId: row?.personId || personId });
  };

  const saveMood = async () => {
    if (!moodForm.mood) return toast('请选择情绪', 'error');
    if (!moodModal.personId) return toast('请选择关联人物', 'error');
    try {
      const payload = { ...moodForm, personId: moodModal.personId };
      if (moodModal.row) await api.patch(`/moods/${moodModal.row.id}`, payload);
      else await api.post('/moods', payload);
      toast(moodModal.row ? '情绪记录已更新' : '情绪已记录');
      setMoodModal({ open: false });
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const removeMood = async (row: Mood) => {
    try {
      await api.del(`/moods/${row.id}`);
      toast('已删除');
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const moodLabel = (key: string) => moodTypes.find((m) => m.key === key)?.label || key;
  const moodTone = (key: string) => (moodTypes.find((m) => m.key === key)?.tone as 'emerald' | 'gold' | 'plain' | 'rose') || 'plain';

  const detailMilestones = detail ? milestones.filter((m) => m.personId === detail.id) : [];
  const detailMoods = detail ? moods.filter((m) => m.personId === detail.id) : [];

  return (
    <>
      <PageHeader
        eyebrow="BONDS · 关系图谱"
        title="人的联结"
        desc="越亲近，越靠近圆心。记下生日与牵挂，让重要的关系不被时间冲淡。"
        actions={
          <>
            <button className="btn ghost" disabled={persons.length < 1} onClick={() => openRelation()}>
              <Icon name="heart" size={14} /> 连接关系
            </button>
            <button className="btn primary" onClick={() => openPerson()}>
              <Icon name="plus" size={14} /> 添加人物
            </button>
          </>
        }
      />

      <section className="rel-hero card">
        <div className="rel-hero-main">
          <span className="eyebrow">CONSTELLATION</span>
          <div className="rel-hero-count">
            {persons.length}
            <small>位</small>
          </div>
          <div className="rel-hero-sub">
            人物 {stats.personCount} · 宠物 {stats.petCount} · 关系连线 {stats.relationCount}
          </div>
          <div className="rel-hero-tags">
            <Tag tone="emerald">平均亲密度 {stats.avgCloseness || '—'}</Tag>
            {stats.birthdaySoon > 0 && <Tag tone="gold">{stats.birthdaySoon} 个生日将近</Tag>}
          </div>
        </div>
        <div className="rel-hero-side">
          <span className="eyebrow">近期生日</span>
          {upcoming.length === 0 ? (
            <div className="rel-bday-empty">还没有记录生日</div>
          ) : (
            upcoming.slice(0, 5).map((p) => (
              <button key={p.id} className="rel-bday-row" onClick={() => setDetail(p)}>
                <span className={`rel-bday-dot ${p.type}`} />
                <span className="rel-bday-name">{p.name}</span>
                <span className="rel-bday-when">
                  {birthdayText(p)}
                  {p.turningAge ? ` · 满 ${p.turningAge} 岁` : ''}
                </span>
              </button>
            ))
          )}
        </div>
      </section>

      <section className="card rel-graph-card">
        {persons.length === 0 ? (
          <Empty
            title="图谱还是空的"
            hint="添加第一位重要的人或宠物，开始绘制你的关系星图。"
            action={
              <button className="btn primary" onClick={() => openPerson()}>
                <Icon name="plus" size={14} /> 添加人物
              </button>
            }
          />
        ) : (
          <svg className="rel-graph" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="关系图谱">
            {[5, 4, 3, 2, 1].map((ring) => (
              <g key={ring}>
                <circle className="rel-ring" cx={CX} cy={CY} r={RING_RADIUS[ring]} />
                <text className="rel-ring-label" x={CX} y={CY - RING_RADIUS[ring] - 7}>
                  {RING_NAMES[ring]}
                </text>
              </g>
            ))}
            {persons.map((p) => {
              const at = pos.get(p.id);
              if (!at || linkedToMe(p.id)) return null;
              return <line key={`spoke-${p.id}`} className="rel-spoke" x1={CX} y1={CY} x2={at.x} y2={at.y} />;
            })}
            {relations.map((r) => {
              const a = pos.get(r.fromId);
              const b = pos.get(r.toId);
              if (!a || !b) return null;
              const geo = edgeGeometry(a, b);
              const active = detail && (r.fromId === detail.id || r.toId === detail.id);
              return (
                <g key={r.id} className={`rel-edge ${active ? 'active' : ''} ${detail && !active ? 'dim' : ''}`}>
                  <path d={geo.d} />
                  <text x={geo.lx} y={geo.ly}>{r.label}</text>
                </g>
              );
            })}
            <g className="rel-center">
              <circle cx={CX} cy={CY} r={30} />
              <text className="rel-center-initial" x={CX} y={CY + 7}>{(me.name || '我').slice(0, 1).toUpperCase()}</text>
              <text className="rel-center-name" x={CX} y={CY + 52}>{me.name || '我'}（我）</text>
              {me.age != null && <text className="rel-center-age" x={CX} y={CY + 68}>{me.age} 岁</text>}
            </g>
            {persons.map((p) => {
              const at = pos.get(p.id);
              if (!at) return null;
              const r = nodeRadius(p);
              const soon = p.daysToBirthday !== null && p.daysToBirthday !== undefined && p.daysToBirthday <= 30;
              return (
                <g
                  key={p.id}
                  className={`rel-node ${p.type} ${detail?.id === p.id ? 'active' : ''}`}
                  transform={`translate(${at.x},${at.y})`}
                  onClick={() => setDetail(p)}
                >
                  <circle r={r} />
                  <text className="rel-node-initial" dy={5}>{p.name.slice(0, 1)}</text>
                  {soon && <circle className="rel-node-bday" cx={r * 0.72} cy={-r * 0.72} r={4.5} />}
                  <text className="rel-node-name" y={r + 17}>{p.name}</text>
                  {p.relation && <text className="rel-node-relation" y={r + 33}>{p.relation}</text>}
                </g>
              );
            })}
          </svg>
        )}
      </section>

      {persons.length > 0 && (
        <div className="rel-roster">
          {persons.map((p) => (
            <article key={p.id} className="card rel-card" onClick={() => setDetail(p)}>
              <div className="rel-card-top">
                <span className={`rel-avatar ${p.type}`}>{p.name.slice(0, 1)}</span>
                <div>
                  <h3>{p.name}</h3>
                  <div className="rel-card-meta">
                    <Tag tone={p.type === 'pet' ? 'gold' : 'emerald'}>{p.type === 'pet' ? '宠物' : '人物'}</Tag>
                    {p.relation && <Tag>{p.relation}</Tag>}
                    <span className="rel-closeness" title={`亲疏：${CLOSENESS_LABELS[p.closeness]}`}>
                      {'★'.repeat(p.closeness)}{'☆'.repeat(5 - p.closeness)}
                    </span>
                  </div>
                </div>
              </div>
              <div className="rel-card-foot">
                <span>{detail ? '' : p.birthdayDisplay || '生日未记'}</span>
                <span>{relationsOf(p.id).length} 条关系</span>
              </div>
              {p.note && <p className="rel-card-note">{p.note}</p>}
            </article>
          ))}
        </div>
      )}

      {/* 人物详情 */}
      <Modal
        open={!!detail}
        title={detail?.name || ''}
        sub={detail ? `${detail.type === 'pet' ? '宠物' : '人物'}${detail.relation ? ` · ${detail.relation}` : ''} · ${CLOSENESS_LABELS[detail.closeness]}${detail.birthdayDisplay ? ` · ${detail.birthdayDisplay}` : ''}${detail.daysToBirthday !== null && detail.daysToBirthday !== undefined ? ` · ${birthdayText(detail)}` : ''}` : ''}
        width={560}
        onClose={() => setDetail(null)}
        footer={
          detail && (
            <>
              <button className="btn danger-ghost" onClick={() => removePerson(detail)}><Icon name="trash" size={14} /> 删除</button>
              <button className="btn ghost" disabled={persons.length < 2} onClick={() => { const id = detail.id; setDetail(null); openRelation(undefined, id); }}>
                <Icon name="heart" size={14} /> 连接
              </button>
              <button className="btn primary" onClick={() => openPerson(detail)}><Icon name="edit" size={14} /> 编辑</button>
            </>
          )
        }
      >
        {detail && (
          <>
            {detail.note && <p className="rel-detail-note">{detail.note}</p>}
            <div className="section-head"><h2>TA 的关系</h2></div>
            {detailRelations.length === 0 ? (
              <Empty title="还没有连线" hint="点击「连接」把 TA 和图谱里的其他人连起来。" />
            ) : (
              <div className="rel-detail-list">
                {detailRelations.map((r) => {
                  const otherId = r.fromId === detail.id ? r.toId : r.fromId;
                  const otherName = otherId === 'me' ? '我' : personOf(otherId)?.name || '未知';
                  return (
                    <div key={r.id} className="rel-detail-row">
                      <Tag tone="gold">{r.label}</Tag>
                      <span className="rel-detail-name">{otherName}</span>
                      {r.note && <span className="rel-detail-note-sm">{r.note}</span>}
                      <span className="rel-detail-actions">
                        <button className="icon-btn" aria-label="编辑关系" onClick={() => { setDetail(null); openRelation(r); }}><Icon name="edit" size={14} /></button>
                        <button className="icon-btn" aria-label="删除关系" onClick={() => removeRelation(r)}><Icon name="trash" size={14} /></button>
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            {/* 大事记 */}
            <div className="section-head">
              <h2>大事记</h2>
              <button className="btn sm" onClick={() => openMilestone(undefined, detail.id)}><Icon name="plus" size={13} /> 添加</button>
            </div>
            {detailMilestones.length === 0 ? (
              <Empty title="还没有大事记" hint="记录 TA 的重要时刻：生日、毕业、结婚、生子…" />
            ) : (
              <div className="rel-milestone-list">
                {detailMilestones.map((m) => (
                  <div className="rel-milestone" key={m.id}>
                    <div className="rel-milestone-dot" />
                    <div className="rel-milestone-body">
                      <div className="rel-milestone-head">
                        <b>{m.title}</b>
                        <Tag tone="line">{m.category}</Tag>
                        <span className="tiny muted">{shortDate(m.date)}</span>
                      </div>
                      {m.note && <p className="rel-milestone-note">{m.note}</p>}
                    </div>
                    <span className="rel-detail-actions">
                      <button className="icon-btn" aria-label="编辑" onClick={() => openMilestone(m)}><Icon name="edit" size={14} /></button>
                      <button className="icon-btn" aria-label="删除" onClick={() => removeMilestone(m)}><Icon name="trash" size={14} /></button>
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* 情绪记录 */}
            <div className="section-head">
              <h2>情绪记录</h2>
              <button className="btn sm" onClick={() => openMood(undefined, detail.id)}><Icon name="plus" size={13} /> 添加</button>
            </div>
            {detailMoods.length === 0 ? (
              <Empty title="还没有情绪记录" hint="记下 TA 给你带来的感受与强度。" />
            ) : (
              <div className="rel-mood-list">
                {detailMoods.map((m) => (
                  <div className="rel-mood" key={m.id}>
                    <Tag tone={moodTone(m.mood)}>{moodLabel(m.mood)}</Tag>
                    <span className="rel-mood-intensity" title={`强度 ${m.intensity}/5`}>{'●'.repeat(m.intensity)}{'○'.repeat(5 - m.intensity)}</span>
                    <span className="tiny muted">{shortDate(m.date)}</span>
                    {m.trigger && <span className="rel-mood-trigger">{m.trigger}</span>}
                    <span className="rel-detail-actions">
                      <button className="icon-btn" aria-label="编辑" onClick={() => openMood(m)}><Icon name="edit" size={14} /></button>
                      <button className="icon-btn" aria-label="删除" onClick={() => removeMood(m)}><Icon name="trash" size={14} /></button>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </Modal>

      {/* 新增 / 编辑人物 */}
      <Modal
        open={personModal.open}
        title={personModal.row ? `编辑 · ${personModal.row.name}` : '添加人物'}
        sub="名字、生日与亲疏，是记住一个人的最小单位"
        width={560}
        onClose={() => setPersonModal({ open: false })}
        footer={
          <>
            <button className="btn ghost" onClick={() => setPersonModal({ open: false })}>取消</button>
            <button className="btn primary" onClick={savePerson}><Icon name="check" size={14} /> 保存</button>
          </>
        }
      >
        <div className="form-grid">
          <div className="field">
            <label>名字</label>
            <input className="input" placeholder="称呼或名字" value={personForm.name} onChange={(e) => setPersonForm({ ...personForm, name: e.target.value })} />
          </div>
          <div className="field">
            <label>类型</label>
            <select className="select" value={personForm.type} onChange={(e) => setPersonForm({ ...personForm, type: e.target.value as 'person' | 'pet' })}>
              <option value="person">人物</option>
              <option value="pet">宠物</option>
            </select>
          </div>
          <div className="field full">
            <label>与我的关系</label>
            <div className="chip-group">
              {data.personRelations.map((r) => (
                <button
                  key={r}
                  className={`chip ${personForm.relation === r ? 'active' : ''}`}
                  onClick={() => setPersonForm({ ...personForm, relation: personForm.relation === r ? '' : r })}
                >
                  {r}
                </button>
              ))}
            </div>
            <input
              className="input"
              style={{ marginTop: 8 }}
              placeholder="也可以自定义，如：室友、干妈、师父"
              value={personForm.relation}
              onChange={(e) => setPersonForm({ ...personForm, relation: e.target.value })}
            />
          </div>
          <div className="field">
            <label>生日</label>
            <div className="rel-bd-tabs">
              <button type="button" className={`chip ${birthdayCal === 'solar' ? 'active' : ''}`} onClick={() => setBirthdayCal('solar')}>公历</button>
              <button type="button" className={`chip ${birthdayCal === 'lunar' ? 'active' : ''}`} onClick={() => setBirthdayCal('lunar')}>农历</button>
            </div>
            {birthdayCal === 'solar' ? (
              <input className="input" placeholder="1995-06-01 或 06-01" value={personForm.birthday} onChange={(e) => setPersonForm({ ...personForm, birthday: e.target.value })} />
            ) : (
              <div className="rel-lunar-bd">
                <input
                  className="input"
                  type="number"
                  placeholder="年份（可选）"
                  value={lunarBd.year ?? ''}
                  onChange={(e) => setLunarBd({ ...lunarBd, year: e.target.value ? Number(e.target.value) : null })}
                  style={{ width: 110 }}
                />
                <select className="select" value={lunarBd.month} onChange={(e) => setLunarBd({ ...lunarBd, month: Number(e.target.value) })}>
                  {['正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '冬', '腊'].map((m, i) => <option key={i + 1} value={i + 1}>{m}月</option>)}
                </select>
                <select className="select" value={lunarBd.day} onChange={(e) => setLunarBd({ ...lunarBd, day: Number(e.target.value) })}>
                  {Array.from({ length: 30 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>初{d <= 10 ? ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'][d - 1] : d <= 20 ? `十${['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'][d - 11]}` : d <= 29 ? `廿${['一', '二', '三', '四', '五', '六', '七', '八', '九'][d - 21]}` : '三十'}</option>)}
                </select>
                <label className="rel-leap-check">
                  <input type="checkbox" checked={lunarBd.isLeap} onChange={(e) => setLunarBd({ ...lunarBd, isLeap: e.target.checked })} />
                  闰月
                </label>
              </div>
            )}
            <span className="form-note">{birthdayCal === 'solar' ? '不记得年份可只填月日，如 06-01' : '农历生日会自动换算公历日期提醒'}</span>
          </div>
          <div className="field">
            <label>亲疏</label>
            <div className="rel-stars">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} className={`rel-star ${personForm.closeness >= n ? 'active' : ''}`} onClick={() => setPersonForm({ ...personForm, closeness: n })} aria-label={`${n} 星`}>
                  ★
                </button>
              ))}
              <span className="rel-stars-label">{CLOSENESS_LABELS[personForm.closeness]}</span>
            </div>
          </div>
          <div className="field full">
            <label>备注</label>
            <textarea className="textarea" rows={3} placeholder="TA 是谁？有什么想记住的事？" value={personForm.note} onChange={(e) => setPersonForm({ ...personForm, note: e.target.value })} />
          </div>
        </div>
      </Modal>

      {/* 新增 / 编辑关系 */}
      <Modal
        open={relationModal.open}
        title={relationModal.row ? '编辑关系' : '连接关系'}
        sub="标注两个人之间的联结"
        width={520}
        onClose={() => setRelationModal({ open: false })}
        footer={
          <>
            <button className="btn ghost" onClick={() => setRelationModal({ open: false })}>取消</button>
            <button className="btn primary" onClick={saveRelation}><Icon name="check" size={14} /> 保存</button>
          </>
        }
      >
        <div className="form-grid">
          <div className="field">
            <label>从</label>
            <select className="select" disabled={!!relationModal.row} value={relationForm.fromId} onChange={(e) => setRelationForm({ ...relationForm, fromId: e.target.value })}>
              <option value="me">我（中心）</option>
              {persons.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div className="field">
            <label>到</label>
            <select className="select" disabled={!!relationModal.row} value={relationForm.toId} onChange={(e) => setRelationForm({ ...relationForm, toId: e.target.value })}>
              <option value="me">我（中心）</option>
              {persons.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div className="field full">
            <label>关系</label>
            <div className="chip-group">
              {data.relationLabels.map((t) => (
                <button key={t} className={`chip ${relationForm.label === t ? 'active' : ''}`} onClick={() => setRelationForm({ ...relationForm, label: t })}>{t}</button>
              ))}
            </div>
          </div>
        </div>
      </Modal>

      {/* 新增 / 编辑大事记 */}
      <Modal
        open={milestoneModal.open}
        title={milestoneModal.row ? '编辑大事记' : '记录大事记'}
        sub="记下与 TA 有关的重要时刻"
        width={520}
        onClose={() => setMilestoneModal({ open: false })}
        footer={
          <>
            <button className="btn ghost" onClick={() => setMilestoneModal({ open: false })}>取消</button>
            <button className="btn primary" onClick={saveMilestone}><Icon name="check" size={14} /> 保存</button>
          </>
        }
      >
        <div className="form-grid">
          <div className="field full">
            <label>事件标题</label>
            <input className="input" placeholder="例如：结婚、生子、升职" value={milestoneForm.title} onChange={(e) => setMilestoneForm({ ...milestoneForm, title: e.target.value })} />
          </div>
          <div className="field">
            <label>日期</label>
            <input className="input" type="date" value={milestoneForm.date} onChange={(e) => setMilestoneForm({ ...milestoneForm, date: e.target.value })} />
          </div>
          <div className="field">
            <label>分类</label>
            <select className="select" value={milestoneForm.category} onChange={(e) => setMilestoneForm({ ...milestoneForm, category: e.target.value })}>
              {milestoneCategories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="field full">
            <label>详情</label>
            <textarea className="textarea" rows={3} placeholder="经过、感受、想记住的细节…" value={milestoneForm.note} onChange={(e) => setMilestoneForm({ ...milestoneForm, note: e.target.value })} />
          </div>
        </div>
      </Modal>

      {/* 新增 / 编辑情绪记录 */}
      <Modal
        open={moodModal.open}
        title={moodModal.row ? '编辑情绪' : '记录情绪'}
        sub="TA 给你带来了怎样的感受？"
        width={520}
        onClose={() => setMoodModal({ open: false })}
        footer={
          <>
            <button className="btn ghost" onClick={() => setMoodModal({ open: false })}>取消</button>
            <button className="btn primary" onClick={saveMood}><Icon name="check" size={14} /> 保存</button>
          </>
        }
      >
        <div className="form-grid">
          <div className="field full">
            <label>情绪</label>
            <div className="chip-group">
              {moodTypes.map((m) => (
                <button key={m.key} className={`chip ${moodForm.mood === m.key ? 'active' : ''}`} onClick={() => setMoodForm({ ...moodForm, mood: m.key })}>{m.label}</button>
              ))}
            </div>
          </div>
          <div className="field">
            <label>日期</label>
            <input className="input" type="date" value={moodForm.date} onChange={(e) => setMoodForm({ ...moodForm, date: e.target.value })} />
          </div>
          <div className="field">
            <label>强度</label>
            <div className="rel-stars">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} className={`rel-star ${moodForm.intensity >= n ? 'active' : ''}`} onClick={() => setMoodForm({ ...moodForm, intensity: n })} aria-label={`${n} 星`}>★</button>
              ))}
              <span className="rel-stars-label">{moodForm.intensity}/5</span>
            </div>
          </div>
          <div className="field full">
            <label>触发事件</label>
            <input className="input" placeholder="例如：TA 说了一句关心的话" value={moodForm.trigger} onChange={(e) => setMoodForm({ ...moodForm, trigger: e.target.value })} />
          </div>
          <div className="field full">
            <label>备注</label>
            <textarea className="textarea" rows={2} placeholder="更多感受…" value={moodForm.note} onChange={(e) => setMoodForm({ ...moodForm, note: e.target.value })} />
          </div>
        </div>
      </Modal>
    </>
  );
}
