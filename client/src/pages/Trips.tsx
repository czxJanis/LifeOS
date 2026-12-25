import { SectionAnalysis } from '../components/SectionAnalysis';
import React from 'react';
import { PageHeader } from '../components/AppShell';
import { WorldMap } from '../components/WorldMap';
import { Empty, Icon, Loading, Modal, Tag } from '../components/ui';
import { api } from '../lib/api';
import { useFetch } from '../lib/hooks';
import { toast } from '../lib/toast';
import { readUpload } from '../lib/upload';
import type { Trip, TripsOverview } from '../types';

const emptyForm = { title: '', place: '', region: '', lat: '', lng: '', startDate: '', endDate: '', companions: '', highlights: '', gain: '', tags: '' };

/** 封面统一压缩为最长边 1600px 的 JPEG，避免 PNG 原图过大导致上传失败 */
function toCoverDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (file.size === 0) return reject(new Error(`${file.name} 是 0 字节空文件，请重新导出后再上传`));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const maxSide = 1600;
        const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('浏览器不支持图片处理');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.86));
      } catch (err: any) {
        reject(err);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`${file.name} 不是有效图片，请换一张`));
    };
    img.src = url;
  });
}

/** 封面地址带上版本参数，避免浏览器复用旧的 404 / 旧图缓存 */
function coverSrc(trip: Trip) {
  const v = trip.coverFile || trip.cover || 'none';
  return `/api/trips/${trip.id}/cover?v=${encodeURIComponent(v)}`;
}

export function Trips() {
  const { data, loading, refresh } = useFetch<TripsOverview>('/trips');
  const [modal, setModal] = React.useState<{ open: boolean; row?: Trip }>({ open: false });
  const [form, setForm] = React.useState({ ...emptyForm });
  const [detail, setDetail] = React.useState<Trip | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [region, setRegion] = React.useState('');
  const coverInput = React.useRef<HTMLInputElement>(null);

  if (loading || !data) {
    return (
      <>
        <PageHeader eyebrow="TRAVEL · 旅行" title="走过的地图" />
        <div className="card"><Loading /></div>
      </>
    );
  }

  const trips = region ? data.trips.filter((t) => t.region === region) : data.trips;

  const open = (row?: Trip) => {
    const keepCoords = !!row && (row.geoSource === 'manual' || (!row.geoSource && row.lat !== null && row.lat !== undefined));
    setForm(
      row
        ? {
            title: row.title, place: row.place || '', region: row.region || '',
            lat: keepCoords && row.lat !== null ? String(row.lat) : '',
            lng: keepCoords && row.lng !== null ? String(row.lng) : '',
            startDate: row.startDate || '', endDate: row.endDate || '', companions: row.companions || '',
            highlights: row.highlights || '', gain: row.gain || '', tags: (row.tags || []).join('、'),
          }
        : { ...emptyForm },
    );
    setModal({ open: true, row });
    setDetail(null);
  };

  const save = async () => {
    if (!form.title.trim()) return toast('请填写旅行名称', 'error');
    const hasLat = form.lat.trim() !== '';
    const hasLng = form.lng.trim() !== '';
    if (hasLat !== hasLng) return toast('经纬度需要成对填写，或都留空交给 AI 定位', 'error');

    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        title: form.title, place: form.place, region: form.region,
        startDate: form.startDate, endDate: form.endDate, companions: form.companions,
        highlights: form.highlights, gain: form.gain, tags: form.tags,
        lat: form.lat, lng: form.lng,
      };
      let locatedNote = '';

      if (hasLat && hasLng) {
        payload.geoSource = 'manual';
      } else {
        const located = await api.post<{ lat: number | null; lng: number | null; place: string; region: string; source: string }>('/trips/resolve', {
          place: form.place, region: form.region, title: form.title,
        });
        payload.lat = located.lat ?? '';
        payload.lng = located.lng ?? '';
        payload.place = located.place || form.place;
        payload.region = located.region || form.region;
        payload.geoSource = located.source;
        locatedNote = located.source === 'none' ? '（地点未识别，可手动填经纬度）' : located.source === 'ai' ? ' · AI 已定位' : ' · 已自动定位';
      }

      if (modal.row) await api.patch(`/trips/${modal.row.id}`, payload);
      else await api.post('/trips', payload);
      const failed = locatedNote.includes('未识别');
      toast(`${modal.row ? '旅行已更新' : '旅行已记录'}${locatedNote}`, failed ? 'error' : 'ok');
      setModal({ open: false });
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const updateLocation = (key: 'place' | 'region', value: string) => {
    setForm((f) => ({ ...f, [key]: value, lat: '', lng: '' }));
  };

  const remove = async (row: Trip) => {
    try {
      await api.del(`/trips/${row.id}`);
      toast('旅行与照片已删除');
      setDetail(null);
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const uploadMedia = async (trip: Trip, kind: 'photos' | 'videos', files: FileList | null) => {
    // onChange 里会立即清空 input.value，FileList 随之变空，所以先转成数组再上传
    const picked = files ? [...files] : [];
    if (!picked.length) return;
    setBusy(true);
    try {
      for (const file of picked) {
        const dataUrl = await readUpload(file, kind === 'videos' ? 'tripVideo' : 'tripPhoto');
        await api.post(`/trips/${trip.id}/${kind}`, { dataUrl, name: file.name });
      }
      toast(`已添加 ${picked.length} 个${kind === 'videos' ? '视频' : '照片'}`);
      setDetail(null);
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const removeMedia = async (trip: Trip, kind: 'photos' | 'videos', index: number) => {
    try {
      await api.del(`/trips/${trip.id}/${kind}/${index}`);
      toast('已删除');
      setDetail(null);
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const uploadCover = async (trip: Trip, files: FileList | null) => {
    // 同样先取出 File，避免 input.value 被清空后 FileList 失效
    const file = files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const dataUrl = await toCoverDataUrl(file);
      const saved = await api.post<{ coverFile: string }>(`/trips/${trip.id}/cover`, { dataUrl, name: file.name });
      setDetail({ ...trip, coverFile: saved.coverFile, cover: saved.coverFile });
      toast('封面已更新');
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const removeCover = async (trip: Trip) => {
    try {
      await api.del(`/trips/${trip.id}/cover`);
      setDetail({ ...trip, coverFile: null, cover: trip.photos[0]?.file || null });
      toast('已恢复为第一张照片');
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="TRAVEL · 旅行"
        title="走过的地图"
        desc="每个坐标都对应一次出发。照片会褪色，但当时的收获可以一直留着。"
        actions={<button className="btn primary" onClick={() => open()}><Icon name="plus" size={14} /> 记录旅行</button>}
      />

      <SectionAnalysis section="trips" title="旅行记录分析" />

      <section className="trip-hero">
        <div className="card map-card">
          <div className="card-head" style={{ marginBottom: 10 }}>
            <div>
              <div className="card-title">世界足迹</div>
              <div className="card-sub">{data.stats.count} 次旅行 · {data.stats.places} 个地点 · {data.stats.regions} 个地区</div>
            </div>
            <Tag tone="gold">{data.stats.days} 天在路上</Tag>
          </div>
          <WorldMap points={data.mapPoints} onSelect={(point) => setDetail(data.trips.find((t) => t.id === point.id) || null)} />
        </div>
        <div className="trip-side">
          {[
            { label: '旅行次数', value: data.stats.count, unit: '次' },
            { label: '累计天数', value: data.stats.days, unit: '天' },
            { label: '照片', value: data.stats.photoCount, unit: '张' },
            { label: '视频', value: data.stats.videoCount, unit: '段' },
          ].map((row) => (
            <div key={row.label} className="card flat trip-stat">
              <span className="stat-label">{row.label}</span>
              <span className="stat-value">{row.value}<small>{row.unit}</small></span>
            </div>
          ))}
          {data.regions.length > 0 && (
            <div className="card flat region-card">
              <span className="stat-label">地区分布</span>
              <div className="region-list">
                {data.regions.map((r) => (
                  <button key={r.region} className={`region-item ${region === r.region ? 'active' : ''}`} onClick={() => setRegion(region === r.region ? '' : r.region)}>
                    <span>{r.region}</span>
                    <strong>{r.trips}</strong>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {trips.length === 0 ? (
        <div className="card" style={{ marginTop: 18 }}>
          <Empty
            title="还没有旅行记录"
            hint="填写地点即可，AI 会自动定位并在地图上亮起坐标；也可以手动指定经纬度。"
            action={<button className="btn primary" onClick={() => open()}><Icon name="plus" size={14} /> 记录第一次旅行</button>}
          />
        </div>
      ) : (
        <div className="trip-grid">
          {trips.map((trip) => (
            <article key={trip.id} className="card trip-card" onClick={() => setDetail(trip)}>
              <div className="trip-cover">
                {trip.cover ? (
                  <img src={coverSrc(trip)} alt={trip.title} loading="lazy" />
                ) : (
                  <div className="trip-cover-fallback">
                    <Icon name="plane" size={26} />
                    <span>{trip.place || trip.title}</span>
                  </div>
                )}
                {(trip.photos?.length > 0 || trip.videos?.length > 0) && (
                  <span className="trip-media-count">
                    <Icon name="camera" size={12} /> {trip.photos?.length || 0}
                    {trip.videos?.length ? ` · ${trip.videos.length} 视频` : ''}
                  </span>
                )}
              </div>
              <div className="trip-body">
                <div className="trip-title-row">
                  <h3>{trip.title}</h3>
                  <div className="row" style={{ gap: 4, flex: '0 0 auto' }}>
                    {trip.geoSource && trip.geoSource !== 'manual' && <Tag tone="gold">AI 定位</Tag>}
                    {trip.days ? <Tag tone="line">{trip.days} 天</Tag> : null}
                  </div>
                </div>
                <div className="trip-place"><Icon name="pin" size={12} /> {[trip.place, trip.region].filter(Boolean).join(' · ') || '未标记地点'}</div>
                <div className="trip-date">{[trip.startDate, trip.endDate].filter(Boolean).join(' → ') || '—'}{trip.companions ? ` · ${trip.companions}` : ''}</div>
                {trip.highlights && <p className="trip-highlights">{trip.highlights.slice(0, 100)}{trip.highlights.length > 100 ? '…' : ''}</p>}
                <div className="trip-foot">
                  {(trip.tags || []).map((t) => <Tag key={t}>{t}</Tag>)}
                  <span className="diary-meta">{trip.gain ? '有收获记录' : ''}</span>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal
        open={!!detail}
        title={detail?.title || ''}
        sub={detail ? `${[detail.place, detail.region].filter(Boolean).join(' · ')} · ${[detail.startDate, detail.endDate].filter(Boolean).join(' → ')}` : ''}
        width={860}
        onClose={() => setDetail(null)}
        footer={
          detail && (
            <>
              <label className="btn ghost sm" style={{ cursor: 'pointer' }}>
                <Icon name="camera" size={13} /> {busy ? '上传中…' : '添加照片'}
                <input type="file" multiple accept="image/png,image/jpeg,image/webp,image/gif" style={{ display: 'none' }} onChange={(e) => { uploadMedia(detail, 'photos', e.target.files); e.target.value = ''; }} />
              </label>
              <label className="btn ghost sm" style={{ cursor: 'pointer' }}>
                <Icon name="film" size={13} /> 添加视频
                <input type="file" accept="video/mp4,video/webm,video/quicktime" style={{ display: 'none' }} onChange={(e) => { uploadMedia(detail, 'videos', e.target.files); e.target.value = ''; }} />
              </label>
              <button className="btn danger-ghost" onClick={() => remove(detail)}><Icon name="trash" size={14} /> 删除</button>
              <button className="btn primary" onClick={() => open(detail)}><Icon name="edit" size={14} /> 编辑</button>
            </>
          )
        }
      >
        {detail && (
          <div className="trip-detail">
            <div className="trip-cover-editor">
              {detail.coverFile || detail.cover ? (
                <img src={coverSrc(detail)} alt={`${detail.title} 封面`} />
              ) : (
                <div className="trip-cover-empty">
                  <Icon name="camera" size={18} />
                  <span>还没有封面图</span>
                </div>
              )}
              <div className="trip-cover-side">
                <div>
                  <div className="card-title">封面图</div>
                  <p className="card-sub">建议使用 16:9 横图；未设置时自动使用第一张照片。</p>
                </div>
                <div className="trip-cover-actions">
                  <button
                    type="button"
                    className="btn ghost sm"
                    disabled={busy}
                    onClick={() => coverInput.current?.click()}
                  >
                    <Icon name="upload" size={12} /> {busy ? '上传中…' : detail.coverFile ? '更换封面' : '上传封面'}
                  </button>
                  <input
                    ref={coverInput}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    style={{ position: 'absolute', width: 1, height: 1, opacity: 0, overflow: 'hidden', pointerEvents: 'none' }}
                    onChange={(e) => { uploadCover(detail, e.target.files); e.target.value = ''; }}
                  />
                  {detail.coverFile && (
                    <button className="btn danger-ghost sm" onClick={() => removeCover(detail)}>移除封面</button>
                  )}
                </div>
              </div>
            </div>
            {(detail.highlights || detail.gain || detail.companions || detail.geoSource) && (
              <div className="cred-detail-meta">
                {detail.companions && <div><span>同行</span><strong>{detail.companions}</strong></div>}
                {detail.geoSource && (
                  <div>
                    <span>地图定位</span>
                    <strong>{detail.geoSource === 'manual' ? '手动经纬度' : detail.geoSource === 'ai' ? 'AI 自动定位' : '本地知识库定位'}</strong>
                  </div>
                )}
                {detail.highlights && <div className="full"><span>行程 / 亮点</span><strong>{detail.highlights}</strong></div>}
                {detail.gain && <div className="full"><span>收获</span><strong>{detail.gain}</strong></div>}
              </div>
            )}
            {detail.photos.length > 0 && (
              <div className="trip-gallery">
                {detail.photos.map((photo, i) => (
                  <div key={photo.file} className="trip-photo">
                    <img src={`/api/trips/${detail.id}/photos/${i}/file`} alt={photo.name} loading="lazy" />
                    <button className="trip-photo-del" onClick={() => removeMedia(detail, 'photos', i)} title="删除照片"><Icon name="close" size={11} /></button>
                  </div>
                ))}
              </div>
            )}
            {detail.videos.length > 0 && (
              <div className="trip-videos">
                {detail.videos.map((video, i) => (
                  <div key={video.file} className="trip-video">
                    <video src={`/api/trips/${detail.id}/videos/${i}/file`} controls preload="metadata" />
                    <div className="trip-video-foot">
                      <span className="truncate">{video.name}</span>
                      <a className="icon-btn" href={`/api/trips/${detail.id}/videos/${i}/file?download=1`} download title="下载"><Icon name="download" size={13} /></a>
                      <button className="icon-btn" onClick={() => removeMedia(detail, 'videos', i)} title="删除"><Icon name="trash" size={13} /></button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {detail.photos.length === 0 && detail.videos.length === 0 && (
              <Empty title="还没有照片或视频" hint="视频单个不超过 100MB，照片不超过 6MB；0 字节文件会提示重新导出。" />
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={modal.open}
        title={modal.row ? '编辑旅行' : '记录旅行'}
        width={760}
        onClose={() => setModal({ open: false })}
        footer={
          <>
            <button className="btn ghost" onClick={() => setModal({ open: false })}>取消</button>
            <button className="btn primary" onClick={save}><Icon name="check" size={14} /> 保存</button>
          </>
        }
      >
        <div className="form-grid">
          <div className="field full"><label>旅行名称</label><input className="input" placeholder="例如：京都的秋天" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
          <div className="field"><label>地点</label><input className="input" placeholder="京都 / 巴厘岛 / 上海" value={form.place} onChange={(e) => updateLocation('place', e.target.value)} /></div>
          <div className="field"><label>国家 / 地区</label><input className="input" placeholder="日本 / 印度尼西亚 / 中国" value={form.region} onChange={(e) => updateLocation('region', e.target.value)} /></div>
          <div className="field"><label>开始日期</label><input className="input" type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} /></div>
          <div className="field"><label>结束日期</label><input className="input" type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} /></div>
          <div className="field"><label>纬度（可留空）</label><input className="input" placeholder="留空由 AI 定位" value={form.lat} onChange={(e) => setForm({ ...form, lat: e.target.value })} /></div>
          <div className="field"><label>经度（可留空）</label><input className="input" placeholder="留空由 AI 定位" value={form.lng} onChange={(e) => setForm({ ...form, lng: e.target.value })} /></div>
          <div className="field full">
            <div className="trip-geo-note">
              <Icon name="spark" size={15} />
              <div>
                <strong>地点由 AI 自动定位</strong>
                <span>填写地点或地区就能自动标记到世界地图；只有想精确指定坐标时，才需要填写经纬度。</span>
              </div>
            </div>
          </div>
          <div className="field full"><label>同行的人</label><input className="input" value={form.companions} onChange={(e) => setForm({ ...form, companions: e.target.value })} /></div>
          <div className="field full"><label>行程 / 亮点</label><textarea className="textarea" rows={3} value={form.highlights} onChange={(e) => setForm({ ...form, highlights: e.target.value })} /></div>
          <div className="field full"><label>收获</label><textarea className="textarea" rows={3} value={form.gain} onChange={(e) => setForm({ ...form, gain: e.target.value })} /></div>
          <div className="field full"><label>标签（用顿号分隔）</label><input className="input" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} /></div>
        </div>
      </Modal>
    </>
  );
}
