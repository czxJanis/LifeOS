import { SectionAnalysis } from '../components/SectionAnalysis';
import React from 'react';
import { PageHeader } from '../components/AppShell';
import { Empty, Icon, Loading, Modal, Tag } from '../components/ui';
import { api } from '../lib/api';
import { useFetch } from '../lib/hooks';
import { fullDate, todayISO, weekday } from '../lib/format';
import { toast } from '../lib/toast';
import type { Diary as DiaryType, DiaryOverview } from '../types';

const emptyForm = { date: '', title: '', content: '', tags: [] as string[], mood: '' };
const MOODS = ['平静', '喜悦', '低落', '焦虑', '愤怒', '期待', '感恩', '混沌'];

export function Diary() {
  const { data, loading, refresh } = useFetch<DiaryOverview>('/diaries');
  const [query, setQuery] = React.useState('');
  const [activeTag, setActiveTag] = React.useState('');
  const [year, setYear] = React.useState('');
  const [detail, setDetail] = React.useState<DiaryType | null>(null);
  const [form, setForm] = React.useState(emptyForm);
  const [modal, setModal] = React.useState<{ open: boolean; row?: DiaryType }>({ open: false });

  if (loading || !data) {
    return (
      <>
        <PageHeader eyebrow="DIARY · 日记" title="人生的底稿" />
        <div className="card"><Loading /></div>
      </>
    );
  }

  const diaries = data.diaries.filter((d) => {
    if (year && !d.date.startsWith(year)) return false;
    if (activeTag && !d.tags.includes(activeTag)) return false;
    if (query.trim()) {
      const kw = query.trim().toLowerCase();
      return d.title.toLowerCase().includes(kw) || d.content.toLowerCase().includes(kw) || d.tags.join(' ').toLowerCase().includes(kw);
    }
    return true;
  });

  const open = (row?: DiaryType) => {
    setForm(
      row
        ? { date: row.date, title: row.title, content: row.content, tags: row.tags || [], mood: row.mood || '' }
        : { ...emptyForm, date: todayISO() },
    );
    setModal({ open: true, row });
    setDetail(null);
  };

  const toggleTag = (tag: string) => {
    setForm((f) => ({ ...f, tags: f.tags.includes(tag) ? f.tags.filter((t) => t !== tag) : [...f.tags, tag].slice(0, 8) }));
  };

  const save = async () => {
    if (!form.content.trim()) return toast('写点什么再保存吧', 'error');
    try {
      const payload = { ...form, title: form.title.trim() || `${form.date} · 无题` };
      if (modal.row) await api.patch(`/diaries/${modal.row.id}`, payload);
      else await api.post('/diaries', payload);
      toast(modal.row ? '日记已更新' : '日记已归档');
      setModal({ open: false });
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const remove = async (row: DiaryType) => {
    try {
      await api.del(`/diaries/${row.id}`);
      toast('日记已删除');
      setDetail(null);
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const stats = data.stats;
  const years = data.years;

  return (
    <>
      <PageHeader
        eyebrow="DIARY · 日记"
        title="人生的底稿"
        desc="所有当时的情绪、判断和犹疑，都会成为后来理解自己的证据。写下它，然后让它被看见。"
        actions={<button className="btn primary" onClick={() => open()}><Icon name="plus" size={14} /> 写一篇</button>}
      />

      <SectionAnalysis section="diary" title="日记习惯分析" />

      <section className="diary-hero card">
        <div className="diary-hero-main">
          <span className="eyebrow">LIFE ARCHIVE</span>
          <div className="diary-hero-count">
            {stats.count}
            <small>篇</small>
          </div>
          <div className="diary-hero-sub">
            {stats.totalChars.toLocaleString('zh-CN')} 字 · 平均 {stats.avgChars} 字 · 最长 {stats.longest} 字
          </div>
          <div className="diary-hero-tags">
            {data.tags.slice(0, 6).map((t) => (
              <button key={t.tag} className={`chip ${activeTag === t.tag ? 'active' : ''}`} onClick={() => setActiveTag(activeTag === t.tag ? '' : t.tag)}>
                {t.tag} <em>{t.count}</em>
              </button>
            ))}
          </div>
        </div>
        <div className="diary-hero-side">
          {[
            { label: '时间跨度', value: years.length ? `${years[0].year} — ${years[years.length - 1].year}` : '—' },
            { label: '记录天数', value: `${stats.activeDays} 天` },
            { label: '标签维度', value: `${stats.tagCount} 类` },
            { label: '最近落笔', value: stats.lastDate || '—' },
          ].map((row) => (
            <div key={row.label} className="diary-hero-kv">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
            </div>
          ))}
        </div>
      </section>

      <div className="diary-toolbar">
        <div className="diary-search">
          <Icon name="book" size={15} />
          <input className="input" placeholder="搜索标题、正文或标签…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <select className="select" value={year} onChange={(e) => setYear(e.target.value)} style={{ width: 140 }}>
          <option value="">全部年份</option>
          {years.map((y) => (
            <option key={y.year} value={y.year}>{y.year} 年 · {y.count} 篇</option>
          ))}
        </select>
        {(activeTag || year || query) && (
          <button className="btn ghost sm" onClick={() => { setActiveTag(''); setYear(''); setQuery(''); }}>
            <Icon name="close" size={12} /> 清除筛选
          </button>
        )}
        <span className="diary-count">{diaries.length} / {data.diaries.length} 篇</span>
      </div>

      {diaries.length === 0 ? (
        <div className="card"><Empty title="还没有匹配的日记" hint="换个筛选条件，或者写下今天的第一篇。" /></div>
      ) : (
        <div className="diary-grid">
          {diaries.map((row) => {
            const [y, m, d] = row.date.split('-');
            return (
              <article key={row.id} className="card diary-card" onClick={() => setDetail(row)}>
                <div className="diary-date">
                  <span className="diary-date-month">{Number(m)} 月</span>
                  <strong>{Number(d)}</strong>
                  <span className="diary-date-year">{y}</span>
                </div>
                <div className="diary-body">
                  <div className="diary-top">
                    <h3>{row.title}</h3>
                    {row.mood && <Tag tone="gold">{row.mood}</Tag>}
                  </div>
                  <p className="diary-excerpt">{row.content.replace(/\n+/g, ' ').slice(0, 150)}{row.content.length > 150 ? '…' : ''}</p>
                  <div className="diary-foot">
                    {(row.tags || []).map((t) => <Tag key={t}>{t}</Tag>)}
                    <span className="diary-meta">{weekday(row.date)} · {row.content.replace(/\s/g, '').length} 字</span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Modal
        open={!!detail}
        title={detail?.title || ''}
        sub={detail ? `${fullDate(detail.date)} · ${weekday(detail.date)} · ${detail.content.replace(/\s/g, '').length} 字` : ''}
        width={760}
        onClose={() => setDetail(null)}
        footer={
          detail && (
            <>
              <button className="btn danger-ghost" onClick={() => remove(detail)}><Icon name="trash" size={14} /> 删除</button>
              <button className="btn primary" onClick={() => open(detail)}><Icon name="edit" size={14} /> 编辑</button>
            </>
          )
        }
      >
        {detail && (
          <>
            <div className="diary-detail-tags">
              {(detail.tags || []).map((t) => <Tag key={t} tone="emerald">{t}</Tag>)}
              {detail.mood && <Tag tone="gold">{detail.mood}</Tag>}
            </div>
            <div className="diary-content">{detail.content}</div>
          </>
        )}
      </Modal>

      <Modal
        open={modal.open}
        title={modal.row ? '编辑日记' : '写一篇日记'}
        sub="给未来的自己留一份当时的坐标"
        width={820}
        onClose={() => setModal({ open: false })}
        footer={
          <>
            <button className="btn ghost" onClick={() => setModal({ open: false })}>取消</button>
            <button className="btn primary" onClick={save}><Icon name="check" size={14} /> 保存</button>
          </>
        }
      >
        <div className="form-grid">
          <div className="field">
            <label>日期</label>
            <input className="input" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
          </div>
          <div className="field">
            <label>心情</label>
            <select className="select" value={form.mood} onChange={(e) => setForm({ ...form, mood: e.target.value })}>
              <option value="">不标注</option>
              {MOODS.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
          <div className="field full">
            <label>标题</label>
            <input className="input" placeholder="可以留空，用日期代替" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </div>
          <div className="field full">
            <label>标签</label>
            <div className="chip-group">
              {data.presets.map((t) => (
                <button key={t} className={`chip ${form.tags.includes(t) ? 'active' : ''}`} onClick={() => toggleTag(t)}>{t}</button>
              ))}
            </div>
          </div>
          <div className="field full">
            <label>正文</label>
            <textarea className="textarea" rows={14} placeholder="今天发生了什么？你当时怎么想？" value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} />
            <span className="form-note">{form.content.replace(/\s/g, '').length} 字 · 最多 20000 字</span>
          </div>
        </div>
      </Modal>
    </>
  );
}
