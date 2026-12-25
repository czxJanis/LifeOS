import React from 'react';
import { PageHeader } from '../components/AppShell';
import { Empty, Icon, Loading, Modal, Tag } from '../components/ui';
import { api } from '../lib/api';
import { useFetch } from '../lib/hooks';
import { fullDate } from '../lib/format';
import { toast } from '../lib/toast';
import { readUpload } from '../lib/upload';
import type { Credential, CredentialsOverview } from '../types';

const emptyForm = { type: '身份证', title: '', number: '', issuedBy: '', issueDate: '', expireDate: '', note: '' };

const TYPE_ICON: Record<string, 'idcard' | 'book' | 'star' | 'briefcase' | 'plane'> = {
  身份证: 'idcard',
  驾驶证: 'idcard',
  学位证: 'book',
  毕业证: 'book',
  护照: 'plane',
  获奖证书: 'star',
  资格证: 'star',
  房产证: 'briefcase',
  其他: 'idcard',
};

export function Credentials() {
  const { data, loading, refresh } = useFetch<CredentialsOverview>('/credentials');
  const [type, setType] = React.useState('');
  const [detail, setDetail] = React.useState<Credential | null>(null);
  const [modal, setModal] = React.useState<{ open: boolean; row?: Credential }>({ open: false });
  const [form, setForm] = React.useState({ ...emptyForm });
  const [pendingFiles, setPendingFiles] = React.useState<string[]>([]);
  const [uploading, setUploading] = React.useState(false);

  if (loading || !data) {
    return (
      <>
        <PageHeader eyebrow="CREDENTIALS · 证件" title="重要证件归档" />
        <div className="card"><Loading /></div>
      </>
    );
  }

  const items = type ? data.items.filter((i) => i.type === type) : data.items;

  const open = (row?: Credential) => {
    setForm(
      row
        ? { type: row.type, title: row.title, number: row.number || '', issuedBy: row.issuedBy || '', issueDate: row.issueDate || '', expireDate: row.expireDate || '', note: row.note || '' }
        : { ...emptyForm },
    );
    setPendingFiles([]);
    setModal({ open: true, row });
  };

  const pickFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    if (files.length + pendingFiles.length > 10) return toast('每份证件最多上传 10 个附件，请减少所选文件。', 'error');
    try {
      const urls = await Promise.all([...files].map(file => readUpload(file, 'credential')));
      setPendingFiles((prev) => [...prev, ...urls].slice(0, 10));
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const save = async () => {
    if (!form.title.trim()) return toast('请填写证件名称', 'error');
    try {
      if (modal.row) {
        await api.patch(`/credentials/${modal.row.id}`, form);
        for (const dataUrl of pendingFiles) await api.post(`/credentials/${modal.row.id}/files`, { dataUrl });
      } else {
        await api.post('/credentials', { ...form, files: pendingFiles });
      }
      toast(modal.row ? '证件已更新' : '证件已归档');
      setModal({ open: false });
      setDetail(null);
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const remove = async (row: Credential) => {
    try {
      await api.del(`/credentials/${row.id}`);
      toast('证件已删除，附件已同步清理');
      setDetail(null);
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const uploadMore = async (row: Credential, files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    try {
      for (const file of [...files]) {
        const dataUrl = await readUpload(file, 'credential');
        await api.post(`/credentials/${row.id}/files`, { dataUrl });
      }
      toast(`已添加 ${files.length} 个附件`);
      refresh();
      setDetail(null);
    } catch (err: any) {
      toast(err.message, 'error');
    } finally {
      setUploading(false);
    }
  };

  const removeFile = async (row: Credential, index: number) => {
    try {
      await api.del(`/credentials/${row.id}/files/${index}`);
      toast('附件已删除');
      setDetail(null);
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="CREDENTIALS · 证件"
        title="重要证件归档"
        desc="身份证、驾照、学历、证书都放在这里。需要时能找得到，比放在抽屉里更让人安心。"
        actions={<button className="btn primary" onClick={() => open()}><Icon name="plus" size={14} /> 新增证件</button>}
      />

      <div className="stat-strip" style={{ marginBottom: 18 }}>
        {[
          { label: '证件数量', value: data.stats.count, sub: `${data.stats.typeCount} 个类型` },
          { label: '附件数量', value: data.stats.fileCount, sub: '图片 / PDF' },
          { label: '永久有效', value: data.stats.permanentCount, sub: '无到期日' },
          { label: '即将到期', value: data.stats.expiringCount, sub: '120 天内', accent: data.stats.expiringCount > 0 },
        ].map((item) => (
          <div key={item.label} className={`card flat stat-cell ${item.accent ? 'alert' : ''}`}>
            <span className="stat-label">{item.label}</span>
            <span className="stat-value sm">{item.value}</span>
            <span className="stat-sub">{item.sub}</span>
          </div>
        ))}
      </div>

      <div className="chip-group" style={{ marginBottom: 18 }}>
        <button className={`chip ${type === '' ? 'active' : ''}`} onClick={() => setType('')}>全部 {data.items.length}</button>
        {data.types.map((t) => (
          <button key={t.type} className={`chip ${type === t.type ? 'active' : ''}`} onClick={() => setType(t.type)}>{t.type} {t.count}</button>
        ))}
      </div>

      {items.length === 0 ? (
        <div className="card">
          <Empty title="还没有归档证件" hint="从身份证开始，逐步把重要证件集中到这里。" action={<button className="btn primary" onClick={() => open()}><Icon name="plus" size={14} /> 新增证件</button>} />
        </div>
      ) : (
        <div className="grid grid-3">
          {items.map((row) => {
            const cover = row.files.find((f) => /^image\//.test(f.mime));
            const coverIndex = cover ? row.files.indexOf(cover) : -1;
            return (
              <article key={row.id} className="card cred-card">
                <div className="cred-head">
                  <div className="cred-icon"><Icon name={TYPE_ICON[row.type] || 'idcard'} size={19} /></div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <h3 className="truncate">{row.title}</h3>
                    <span className="card-sub">{row.type} · {row.files.length} 个附件</span>
                  </div>
                  {row.expireDate && <Tag tone="line">{row.expireDate}</Tag>}
                </div>

                {coverIndex >= 0 ? (
                  <button className="cred-cover" onClick={() => setDetail(row)}>
                    <img src={`/api/credentials/${row.id}/files/${coverIndex}`} alt={row.title} loading="lazy" />
                  </button>
                ) : (
                  <div className="cred-placeholder" onClick={() => setDetail(row)}>
                    <Icon name="idcard" size={30} />
                    <span>暂无预览图</span>
                  </div>
                )}

                <div className="cred-meta">
                  {row.number && <span>编号 {row.number}</span>}
                  {row.issuedBy && <span>{row.issuedBy}</span>}
                  {(row.issueDate || row.expireDate) && (
                    <span>{row.issueDate ? fullDate(row.issueDate) : '—'} → {row.expireDate ? fullDate(row.expireDate) : '长期'}</span>
                  )}
                </div>

                <div className="row-actions">
                  <button className="btn ghost sm" onClick={() => setDetail(row)}>查看附件</button>
                  <button className="btn ghost sm" onClick={() => open(row)}><Icon name="edit" size={12} /> 编辑</button>
                  <button className="btn danger-ghost sm" onClick={() => remove(row)}><Icon name="trash" size={12} /> 删除</button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Modal
        open={!!detail}
        title={detail?.title || ''}
        sub={detail ? `${detail.type} · ${detail.files.length} 个附件` : ''}
        width={760}
        onClose={() => setDetail(null)}
        footer={
          detail && (
            <>
              <label className={`btn ghost sm ${uploading ? 'disabled' : ''}`} style={{ cursor: 'pointer' }}>
                <Icon name="upload" size={13} /> {uploading ? '上传中…' : '添加附件'}
                <input type="hidden" />
                <input
                  type="file"
                  multiple
                  accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
                  style={{ display: 'none' }}
                  onChange={(e) => { uploadMore(detail, e.target.files); e.target.value = ''; }}
                />
              </label>
              <button className="btn primary" onClick={() => open(detail)}><Icon name="edit" size={14} /> 编辑信息</button>
            </>
          )
        }
      >
        {detail && (
          <>
            {(detail.number || detail.issuedBy || detail.note || detail.expireDate) && (
              <div className="cred-detail-meta">
                {detail.number && <div><span>证件编号</span><strong>{detail.number}</strong></div>}
                {detail.issuedBy && <div><span>签发机构</span><strong>{detail.issuedBy}</strong></div>}
                {detail.issueDate && <div><span>签发日期</span><strong>{fullDate(detail.issueDate)}</strong></div>}
                {detail.expireDate && <div><span>到期日期</span><strong>{fullDate(detail.expireDate)}</strong></div>}
                {detail.note && <div className="full"><span>备注</span><strong>{detail.note}</strong></div>}
              </div>
            )}
            {detail.files.length === 0 ? (
              <Empty title="还没有附件" hint="可以上传证件照片或 PDF 扫描件，单个文件不超过 6MB。" />
            ) : (
              <div className="cred-files">
                {detail.files.map((file, index) => (
                  <div key={file.file} className="cred-file">
                    {/^image\//.test(file.mime) ? (
                      <img src={`/api/credentials/${detail.id}/files/${index}`} alt={file.name} loading="lazy" />
                    ) : (
                      <div className="cred-file-pdf"><Icon name="idcard" size={26} /><span>PDF</span></div>
                    )}
                    <div className="cred-file-foot">
                      <span className="truncate">{file.name}</span>
                      <div>
                        <a className="icon-btn" href={`/api/credentials/${detail.id}/files/${index}?download=1`} title="下载" download>
                          <Icon name="download" size={13} />
                        </a>
                        <button className="icon-btn" onClick={() => removeFile(detail, index)} title="删除附件"><Icon name="trash" size={13} /></button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </Modal>

      <Modal
        open={modal.open}
        title={modal.row ? '编辑证件' : '新增证件'}
        width={680}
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
            <label>类型</label>
            <select className="select" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
              {data.presets.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div className="field">
            <label>证件名称</label>
            <input className="input" placeholder="例如：居民身份证" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </div>
          <div className="field">
            <label>证件编号</label>
            <input className="input" value={form.number} onChange={(e) => setForm({ ...form, number: e.target.value })} />
          </div>
          <div className="field">
            <label>签发机构</label>
            <input className="input" value={form.issuedBy} onChange={(e) => setForm({ ...form, issuedBy: e.target.value })} />
          </div>
          <div className="field">
            <label>签发日期</label>
            <input className="input" type="date" value={form.issueDate} onChange={(e) => setForm({ ...form, issueDate: e.target.value })} />
          </div>
          <div className="field">
            <label>到期日期</label>
            <input className="input" type="date" placeholder="留空表示长期有效" value={form.expireDate} onChange={(e) => setForm({ ...form, expireDate: e.target.value })} />
          </div>
          <div className="field full">
            <label>备注</label>
            <input className="input" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </div>
          <div className="field full">
            <label>附件（图片 / PDF，可多选）</label>
            <label className="upload-zone">
              <Icon name="upload" size={18} />
              <span>{pendingFiles.length ? `已选择 ${pendingFiles.length} 个文件` : '点击选择文件'}</span>
              <input
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
                style={{ display: 'none' }}
                onChange={(e) => { pickFiles(e.target.files); e.target.value = ''; }}
              />
            </label>
            {pendingFiles.length > 0 && (
              <div className="pending-files">
                {pendingFiles.map((url, i) => (
                  <div key={i} className="pending-file">
                    {url.startsWith('data:image') ? <img src={url} alt="" /> : <span>PDF</span>}
                    <button className="icon-btn sm" onClick={() => setPendingFiles((prev) => prev.filter((_, idx) => idx !== i))}><Icon name="close" size={11} /></button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </Modal>
    </>
  );
}
