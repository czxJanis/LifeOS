import { SectionAnalysis } from '../components/SectionAnalysis';
import React from 'react';
import { PageHeader } from '../components/AppShell';
import { Empty, Icon, Loading, Modal, Tag } from '../components/ui';
import { api } from '../lib/api';
import { useFetch } from '../lib/hooks';
import { toast } from '../lib/toast';
import { readUpload } from '../lib/upload';
import type { MediaItem, MediaOverview } from '../types';

const emptyForm = { kind: 'book', title: '', creator: '', year: '', status: '想读', rating: '0', review: '', gain: '', finishedAt: '', tags: '' };

const KIND_ICON: Record<string, 'book' | 'film' | 'spark' | 'dots'> = {
  book: 'book',
  movie: 'film',
  series: 'film',
  music: 'spark',
  other: 'dots',
};

function Stars({ value }: { value: number }) {
  return (
    <span className="stars" title={`${value} / 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={i <= value ? 'on' : ''}>★</span>
      ))}
    </span>
  );
}

export function Media() {
  const { data, loading, refresh } = useFetch<MediaOverview>('/media');
  const [kind, setKind] = React.useState('');
  const [query, setQuery] = React.useState('');
  const [detail, setDetail] = React.useState<MediaItem | null>(null);
  const [modal, setModal] = React.useState<{ open: boolean; row?: MediaItem }>({ open: false });
  const [form, setForm] = React.useState({ ...emptyForm });
  const [cover, setCover] = React.useState<string | null>(null);
  const [coverVer, setCoverVer] = React.useState(0);

  if (loading || !data) {
    return (
      <>
        <PageHeader eyebrow="MEDIA · 书影音" title="看过的世界" />
        <div className="card"><Loading /></div>
      </>
    );
  }

  const items = data.items.filter((item) => {
    if (kind && item.kind !== kind) return false;
    if (!query.trim()) return true;
    const kw = query.trim().toLowerCase();
    return item.title.toLowerCase().includes(kw) || item.creator.toLowerCase().includes(kw) || (item.tags || []).join(' ').toLowerCase().includes(kw);
  });

  const statusOptions = data.statuses[form.kind] || ['想看', '看过'];

  const open = (row?: MediaItem) => {
    setForm(
      row
        ? {
            kind: row.kind, title: row.title, creator: row.creator || '', year: row.year || '', status: row.status,
            rating: String(row.rating || 0), review: row.review || '', gain: row.gain || '',
            finishedAt: row.finishedAt || '', tags: (row.tags || []).join('、'),
          }
        : { ...emptyForm },
    );
    setCover(null);
    setModal({ open: true, row });
  };

  const save = async (extraCover?: string) => {
    if (!form.title.trim()) return toast('请填写名称', 'error');
    try {
      const payload = { ...form, rating: Number(form.rating) || 0 };
      let rowId = modal.row?.id;
      if (modal.row) await api.patch(`/media/${modal.row.id}`, payload);
      else rowId = (await api.post<MediaItem>('/media', payload)).id;
      if (extraCover && rowId) await api.post(`/media/${rowId}/cover`, { dataUrl: extraCover });
      toast(modal.row ? '条目已更新' : '已加入书架');
      setModal({ open: false });
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const pickCover = async (files: FileList | null) => {
    if (!files?.length) return;
    try {
      const dataUrl = await readUpload(files[0], 'cover');
      if (modal.row) {
        await api.post(`/media/${modal.row.id}/cover`, { dataUrl });
        setCoverVer(Date.now());
        toast('封面已更新');
        refresh();
      } else {
        setCover(dataUrl);
        toast('封面已选择，保存后生效');
      }
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const remove = async (row: MediaItem) => {
    try {
      await api.del(`/media/${row.id}`);
      toast('条目已删除');
      setDetail(null);
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const stats = data.stats;

  return (
    <>
      <PageHeader
        eyebrow="MEDIA · 书影音"
        title="看过的世界"
        desc="读过的书、看过的电影、听过的音乐。真正留下来的不是数量，而是它们改变了你哪一部分。"
        actions={<button className="btn primary" onClick={() => open()}><Icon name="plus" size={14} /> 新增条目</button>}
      />

      <SectionAnalysis section="media" title="书影音记录分析" />

      <div className="stat-strip" style={{ marginBottom: 18 }}>
        {[
          { label: '总条目', value: stats.count, sub: `${stats.doneCount} 部已完成` },
          { label: '平均评分', value: stats.avgRating ? stats.avgRating.toFixed(1) : '—', sub: `${stats.ratingCount} 部已评分` },
          { label: '今年完成', value: stats.thisYear, sub: '持续输入' },
          { label: '高分作品', value: stats.topRated, sub: '4 星及以上' },
          { label: '留下长进', value: stats.gainCount, sub: '写过收获' },
        ].map((item) => (
          <div key={item.label} className="card flat stat-cell">
            <span className="stat-label">{item.label}</span>
            <span className="stat-value sm">{item.value}</span>
            <span className="stat-sub">{item.sub}</span>
          </div>
        ))}
      </div>

      <div className="media-toolbar">
        <div className="chip-group">
          <button className={`chip ${kind === '' ? 'active' : ''}`} onClick={() => setKind('')}>全部 {data.items.length}</button>
          {data.kinds.map((k) => (
            <button key={k.key} className={`chip ${kind === k.key ? 'active' : ''}`} onClick={() => setKind(k.key)}>
              {k.label} {data.byKind.find((b) => b.key === k.key)?.count || 0}
            </button>
          ))}
        </div>
        <input className="input" style={{ maxWidth: 220 }} placeholder="搜索名称、作者、标签" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>

      {items.length === 0 ? (
        <div className="card">
          <Empty title="书架还是空的" hint="从最近读过的一本书或看过的一部电影开始。" action={<button className="btn primary" onClick={() => open()}><Icon name="plus" size={14} /> 新增条目</button>} />
        </div>
      ) : (
        <div className="media-grid">
          {items.map((row) => (
            <article key={row.id} className="card media-card" onClick={() => setDetail(row)}>
              <div className={`media-cover ${row.kind}`}>
                {row.coverFile ? (
                  <img src={`/api/media/${row.id}/cover?v=${encodeURIComponent(row.coverFile)}`} alt={row.title} loading="lazy" />
                ) : (
                  <div className="media-cover-fallback">
                    <Icon name={KIND_ICON[row.kind] || 'book'} size={28} />
                    <span>{row.title.slice(0, 1)}</span>
                  </div>
                )}
                <span className="media-kind-tag">{data.kinds.find((k) => k.key === row.kind)?.label}</span>
              </div>
              <div className="media-body">
                <h3>{row.title}</h3>
                <div className="media-sub">{[row.creator, row.year].filter(Boolean).join(' · ') || '—'}</div>
                <div className="media-row">
                  <Stars value={Number(row.rating) || 0} />
                  <Tag tone={/完|过|听/.test(row.status) ? 'emerald' : 'line'}>{row.status}</Tag>
                </div>
                {row.review && <p className="media-review">{row.review.slice(0, 90)}{row.review.length > 90 ? '…' : ''}</p>}
                {row.gain && <div className="media-gain">长进：{row.gain.slice(0, 60)}{row.gain.length > 60 ? '…' : ''}</div>}
                {row.finishedAt && <div className="media-date">{row.finishedAt}</div>}
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal
        open={!!detail}
        title={detail?.title || ''}
        sub={detail ? `${data.kinds.find((k) => k.key === detail.kind)?.label} · ${detail.status}` : ''}
        width={720}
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
          <div className="media-detail">
            <div className="media-detail-head">
              <div className={`media-cover ${detail.kind} large`}>
                {detail.coverFile ? (
                  <img src={`/api/media/${detail.id}/cover?v=${encodeURIComponent(detail.coverFile)}`} alt={detail.title} />
                ) : (
                  <div className="media-cover-fallback"><Icon name={KIND_ICON[detail.kind] || 'book'} size={34} /></div>
                )}
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="media-detail-meta">
                  {detail.creator && <span>{detail.creator}</span>}
                  {detail.year && <span>{detail.year}</span>}
                  {detail.finishedAt && <span>完成于 {detail.finishedAt}</span>}
                </div>
                <Stars value={Number(detail.rating) || 0} />
                {(detail.tags || []).length > 0 && (
                  <div className="diary-detail-tags" style={{ marginTop: 10 }}>
                    {detail.tags.map((t) => <Tag key={t}>{t}</Tag>)}
                  </div>
                )}
              </div>
            </div>
            {detail.review && (
              <div className="media-block">
                <span className="eyebrow">评价</span>
                <p>{detail.review}</p>
              </div>
            )}
            {detail.gain && (
              <div className="media-block gain">
                <span className="eyebrow">长进</span>
                <p>{detail.gain}</p>
              </div>
            )}
            {!detail.review && !detail.gain && <Empty title="还没有写下感受" hint="下次可以补一句：它改变了你什么。" />}
          </div>
        )}
      </Modal>

      <Modal
        open={modal.open}
        title={modal.row ? '编辑条目' : '新增条目'}
        width={760}
        onClose={() => setModal({ open: false })}
        footer={
          <>
            <button className="btn ghost" onClick={() => setModal({ open: false })}>取消</button>
            <button className="btn primary" onClick={() => save(cover || undefined)}><Icon name="check" size={14} /> 保存</button>
          </>
        }
      >
        <div className="media-form-top">
          <label className="media-cover-picker">
            <input type="file" accept="image/png,image/jpeg,image/webp" style={{ display: 'none' }} onChange={(e) => { pickCover(e.target.files); e.target.value = ''; }} />
            {cover ? (
              <img src={cover} alt="" />
            ) : modal.row?.coverFile ? (
              <img src={`/api/media/${modal.row.id}/cover?v=${coverVer}`} alt="" />
            ) : (
              <div><Icon name="camera" size={20} /><span>上传封面</span></div>
            )}
          </label>
          <div className="form-grid" style={{ flex: 1 }}>
            <div className="field">
              <label>类型</label>
              <select className="select" value={form.kind} onChange={(e) => {
                const next = e.target.value;
                const opts = data.statuses[next] || ['想看', '看过'];
                setForm({ ...form, kind: next, status: opts[0] });
              }}>
                {data.kinds.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
              </select>
            </div>
            <div className="field">
              <label>状态</label>
              <select className="select" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                {statusOptions.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div className="field full"><label>名称</label><input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
            <div className="field"><label>作者 / 导演 / 艺人</label><input className="input" value={form.creator} onChange={(e) => setForm({ ...form, creator: e.target.value })} /></div>
            <div className="field"><label>年份</label><input className="input" value={form.year} onChange={(e) => setForm({ ...form, year: e.target.value })} /></div>
            <div className="field"><label>评分</label>
              <select className="select" value={form.rating} onChange={(e) => setForm({ ...form, rating: e.target.value })}>
                {[0, 1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n === 0 ? '未评分' : `${n} 星`}</option>)}
              </select>
            </div>
            <div className="field"><label>完成日期</label><input className="input" type="date" value={form.finishedAt} onChange={(e) => setForm({ ...form, finishedAt: e.target.value })} /></div>
            <div className="field full"><label>标签（用顿号分隔）</label><input className="input" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} /></div>
            <div className="field full"><label>评价</label><textarea className="textarea" rows={4} value={form.review} onChange={(e) => setForm({ ...form, review: e.target.value })} /></div>
            <div className="field full"><label>长进 / 它改变了你什么</label><textarea className="textarea" rows={3} value={form.gain} onChange={(e) => setForm({ ...form, gain: e.target.value })} /></div>
          </div>
        </div>
        <span className="form-note">完成日期默认今天可以手动补录；评分用于年度分析。</span>
      </Modal>
    </>
  );
}
