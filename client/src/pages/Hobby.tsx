import { SectionAnalysis } from '../components/SectionAnalysis';
import React from 'react';
import { PageHeader } from '../components/AppShell';
import { Avatar } from '../components/Avatar';
import { LineChart } from '../components/charts';
import { Empty, Icon, Loading, Modal, Tag, Track } from '../components/ui';
import { api } from '../lib/api';
import { useFetch } from '../lib/hooks';
import { hoursFromMinutes, money, relativeDate, shortDate, todayISO } from '../lib/format';
import { toast } from '../lib/toast';
import type { Hobby as HobbyType, HobbyLog, HobbiesOverview } from '../types';

const CATEGORIES = ['绘画', '音乐', '手工', '运动', '阅读', '摄影', '厨艺', '其他'];
const STATUSES = ['刚入手', '入门', '进行中', '熟练'];

const emptyHobbyForm = { name: '', category: '绘画', status: '刚入手', startedAt: '', note: '' };
const emptyLogForm = { hobbyId: '', date: '', minutes: '60', cost: '', output: '', note: '' };

/** 爱好标志头像：点击上传，图片存在服务器 */
function HobbyAvatar({ hobby, onChanged }: { hobby: HobbyType; onChanged: () => void }) {
  const url = hobby.avatarFile ? `/api/hobbies/${hobby.id}/avatar?v=${encodeURIComponent(hobby.avatarFile)}` : null;
  return (
    <Avatar
      url={url}
      fallback={hobby.name.slice(0, 1)}
      onUpload={async (dataUrl) => {
        await api.post(`/hobbies/${hobby.id}/avatar`, { dataUrl });
        onChanged();
      }}
      onRemove={async () => {
        await api.del(`/hobbies/${hobby.id}/avatar`);
        onChanged();
      }}
    />
  );
}

export function Hobby() {
  const { data, loading, refresh } = useFetch<HobbiesOverview>('/hobbies');
  const [hobbyModal, setHobbyModal] = React.useState<{ open: boolean; row?: HobbyType }>({ open: false });
  const [hobbyForm, setHobbyForm] = React.useState({ ...emptyHobbyForm });
  const [logModal, setLogModal] = React.useState<{ open: boolean; row?: HobbyLog }>({ open: false });
  const [logForm, setLogForm] = React.useState({ ...emptyLogForm });

  if (loading || !data) {
    return (
      <>
        <PageHeader eyebrow="HOBBY · 爱好" title="投入与产出" />
        <div className="card"><Loading /></div>
      </>
    );
  }

  const hobbies = data.hobbies;
  const hobbyMap = new Map(hobbies.map((h) => [h.id, h]));
  const maxWeekly = Math.max(1, ...data.weekly.map((w) => w.minutes));
  const recentLogs = [...data.logs].slice(0, 12);

  const openHobby = (row?: HobbyType) => {
    setHobbyForm(
      row
        ? { name: row.name, category: row.category, status: row.status, startedAt: row.startedAt, note: row.note || '' }
        : { ...emptyHobbyForm, startedAt: todayISO() },
    );
    setHobbyModal({ open: true, row });
  };

  const saveHobby = async () => {
    if (!hobbyForm.name.trim()) return toast('请填写爱好名称', 'error');
    try {
      if (hobbyModal.row) await api.patch(`/hobbies/${hobbyModal.row.id}`, hobbyForm);
      else await api.post('/hobbies', hobbyForm);
      toast(hobbyModal.row ? '爱好已更新' : '新爱好已加入');
      setHobbyModal({ open: false });
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const removeHobby = async (row: HobbyType) => {
    try {
      await api.del(`/hobbies/${row.id}`);
      toast('已删除');
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const openLog = (row?: HobbyLog, hobbyId?: string) => {
    setLogForm(
      row
        ? { hobbyId: row.hobbyId, date: row.date, minutes: String(row.minutes), cost: row.cost ? String(row.cost) : '', output: row.output || '', note: row.note || '' }
        : { ...emptyLogForm, date: todayISO(), hobbyId: hobbyId || hobbies[0]?.id || '' },
    );
    setLogModal({ open: true, row });
  };

  const saveLog = async () => {
    if (!logForm.hobbyId) return toast('请先选择一个爱好', 'error');
    const minutes = Number(logForm.minutes) || 0;
    const cost = Number(logForm.cost) || 0;
    if (minutes <= 0 && cost <= 0) return toast('投入时长与支出至少填写一项', 'error');
    try {
      const payload = { ...logForm, minutes, cost };
      if (logModal.row) await api.patch(`/hobbies/logs/${logModal.row.id}`, payload);
      else await api.post('/hobbies/logs', payload);
      toast('投入已记录');
      setLogModal({ open: false });
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const removeLog = async (row: HobbyLog) => {
    try {
      await api.del(`/hobbies/logs/${row.id}`);
      toast('已删除');
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="HOBBY · 爱好"
        title="投入与产出"
        desc="时间花在哪里，人生就在哪里。记录每一次坐下来动手的过程，也记下它长出的东西。"
        actions={
          <>
            <button className="btn ghost sm" onClick={() => openHobby()}><Icon name="plus" size={13} /> 新增爱好</button>
            <button className="btn primary" onClick={() => openLog()}><Icon name="plus" size={14} /> 记录投入</button>
          </>
        }
      />

      <SectionAnalysis section="hobbies" title="爱好投入分析" />

      <div className="grid grid-4" style={{ marginBottom: 18 }}>
        {[
          { label: '累计投入', value: `${data.stats.totalHours}`, unit: 'h', sub: `${data.logs.length} 次记录`, accent: true },
          { label: '作品产出', value: `${data.stats.outputCount}`, unit: '件', sub: '带产出标记的记录' },
          { label: '活跃天数', value: `${data.stats.activeDays}`, unit: '天', sub: `平均每次 ${data.stats.avgSession} 分钟` },
          { label: '爱好支出', value: money(data.stats.hobbySpend), sub: '画材、课程与工具（已计入账目）' },
        ].map((item) => (
          <div key={item.label} className="card kpi">
            <div className="lbl">{item.label}</div>
            <div className="val" style={{ fontSize: item.label === '爱好支出' ? 26 : undefined, color: item.accent ? 'var(--primary)' : undefined }}>
              {item.value}
              {item.unit && <span className="unit" style={{ fontSize: 14, color: 'var(--muted)', fontWeight: 500, marginLeft: 3 }}>{item.unit}</span>}
            </div>
            <div className="sub">{item.sub}</div>
          </div>
        ))}
      </div>

      <div className="bento">
        <div className="card span-7">
          <div className="card-head">
            <div>
              <div className="card-title">每周投入时长</div>
              <div className="card-sub">近 8 周 · 分钟</div>
            </div>
            <div className="legend">
              <span><i style={{ background: '#006241' }} />投入</span>
              <span><i style={{ background: '#d4e9e2' }} />产出</span>
            </div>
          </div>
          <LineChart data={data.weekly.map((w) => ({ label: shortDate(w.week), value: w.minutes }))} unit=" 分" height={205} />
          <div className="row" style={{ gap: 22, marginTop: 12, flexWrap: 'wrap' }}>
            <div>
              <div className="tiny muted">单周最高</div>
              <div className="mono" style={{ fontWeight: 600, marginTop: 3 }}>{hoursFromMinutes(maxWeekly)}</div>
            </div>
            <div>
              <div className="tiny muted">周均投入</div>
              <div className="mono" style={{ fontWeight: 600, marginTop: 3 }}>
                {hoursFromMinutes(Math.round(data.weekly.reduce((acc, w) => acc + w.minutes, 0) / Math.max(1, data.weekly.length)))}
              </div>
            </div>
            <div>
              <div className="tiny muted">近 8 周产出</div>
              <div className="mono" style={{ fontWeight: 600, marginTop: 3 }}>{data.weekly.reduce((acc, w) => acc + w.outputs, 0)} 件</div>
            </div>
          </div>
        </div>

        <div className="card span-5">
          <div className="card-head">
            <div>
              <div className="card-title">产出时间线</div>
              <div className="card-sub">标记了产出的记录</div>
            </div>
            <Tag tone="gold">{data.stats.outputCount} 件</Tag>
          </div>
          {data.recentOutputs.length ? (
            <div className="timeline">
              {data.recentOutputs.map((log) => (
                <div className="tl-item" key={log.id}>
                  <div className="tl-date">{shortDate(log.date)} · {hobbyMap.get(log.hobbyId)?.name || '爱好'}</div>
                  <div className="tl-title">{log.output}</div>
                  {log.note && <div className="tiny muted" style={{ marginTop: 3 }}>{log.note}</div>}
                </div>
              ))}
            </div>
          ) : (
            <Empty title="还没有产出记录" hint="记录投入时填写「产出」，例如：一幅 30×40 丙烯画" />
          )}
        </div>
      </div>

      <div className="section-head">
        <h2>我的爱好</h2>
        <span className="tiny muted">{hobbies.length} 个正在投入</span>
      </div>

      {hobbies.length ? (
        <div className="grid grid-2">
          {hobbies.map((h) => (
            <div className="hobby-card" key={h.id}>
              <div className="between" style={{ alignItems: 'flex-start' }}>
                <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
                  <HobbyAvatar hobby={h} onChanged={refresh} />
                  <div>
                    <div className="hobby-name">{h.name}</div>
                    <div className="row" style={{ gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                      <Tag tone="gold">{h.category}</Tag>
                      <Tag tone="line">{h.status}</Tag>
                    </div>
                  </div>
                </div>
                <div className="row" style={{ gap: 2 }}>
                  <button className="icon-btn" onClick={() => openHobby(h)} aria-label="编辑"><Icon name="edit" size={14} /></button>
                  <button className="icon-btn" onClick={() => removeHobby(h)} aria-label="删除"><Icon name="trash" size={14} /></button>
                </div>
              </div>

              {h.note && <div className="tiny muted" style={{ marginTop: 12, lineHeight: 1.6 }}>{h.note}</div>}

              <div className="row" style={{ marginTop: 14, gap: 8, alignItems: 'flex-start', flexWrap: 'wrap' }}>
                {[
                  ['投入', hoursFromMinutes(h.totalMinutes)],
                  ['记录', `${h.sessions} 天`],
                  ['产出', `${h.outputCount} 件`],
                  ['支出', money(h.spend)],
                ].map(([k, v]) => (
                  <div key={k} style={{ flex: '1 1 44%', minWidth: 0 }}>
                    <div className="tiny muted">{k}</div>
                    <div className="mono" style={{ fontSize: 14, fontWeight: 600, marginTop: 3 }}>{v}</div>
                  </div>
                ))}
              </div>

              <div style={{ marginTop: 12 }}>
                <div className="between" style={{ marginBottom: 5 }}>
                  <span className="tiny muted">从 {shortDate(h.startedAt)} 开始</span>
                  <span className="tiny muted">{h.lastAt ? `最近 ${relativeDate(h.lastAt)}` : '还没记录'}</span>
                </div>
                <Track value={Math.min(1, h.totalMinutes / 1200)} tone="gold" thin />
              </div>

              {h.recentOutputs.length > 0 && (
                <div className="row" style={{ gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
                  {h.recentOutputs.slice(0, 2).map((o) => <Tag key={o.id} tone="line">{o.output}</Tag>)}
                </div>
              )}

              <div className="row" style={{ gap: 4, marginTop: 14 }}>
                <button className="btn ghost sm" onClick={() => openLog(undefined, h.id)}><Icon name="clock" size={12} /> 记录投入</button>
                <div style={{ flex: 1 }} />
                {h.lastAt && <span className="tiny muted">{relativeDate(h.lastAt)}</span>}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="card">
          <Empty title="还没有爱好" hint="添加第一个爱好，例如：丙烯画" action={<button className="btn primary sm" onClick={() => openHobby()}>新增爱好</button>} />
        </div>
      )}

      <div className="section-head">
        <h2>投入记录</h2>
        <div className="row">
          <span className="tiny muted">最近 12 条</span>
          <button className="btn sm" onClick={() => openLog()}><Icon name="plus" size={13} /> 记录</button>
        </div>
      </div>

      <div className="card">
        {recentLogs.length ? (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr><th>日期</th><th>爱好</th><th>时长</th><th>支出</th><th>产出</th><th>备注</th><th /></tr>
              </thead>
              <tbody>
                {recentLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="num">{shortDate(log.date)}</td>
                    <td>{hobbyMap.get(log.hobbyId)?.name || '—'}</td>
                    <td className="num">{log.minutes ? hoursFromMinutes(log.minutes) : <span className="tiny muted">—</span>}</td>
                    <td className="num">{log.cost ? money(log.cost) : <span className="tiny muted">—</span>}</td>
                    <td>{log.output || <span className="tiny muted">—</span>}</td>
                    <td className="tiny muted">{log.note || '—'}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button className="icon-btn" onClick={() => openLog(log)} aria-label="编辑"><Icon name="edit" size={14} /></button>
                      <button className="icon-btn" onClick={() => removeLog(log)} aria-label="删除"><Icon name="trash" size={14} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="暂无投入记录" hint="点右上角「记录投入」开始" />
        )}
      </div>

      {/* 爱好弹窗 */}
      <Modal
        open={hobbyModal.open}
        title={hobbyModal.row ? '编辑爱好' : '新增爱好'}
        sub="爱好可以随时开始，不必等到准备好。"
        onClose={() => setHobbyModal({ open: false })}
        footer={<><button className="btn" onClick={() => setHobbyModal({ open: false })}>取消</button><button className="btn primary" onClick={saveHobby}>保存</button></>}
      >
        <div className="form-grid">
          <div className="field"><label>名称</label><input className="input" value={hobbyForm.name} onChange={(e) => setHobbyForm({ ...hobbyForm, name: e.target.value })} placeholder="例如：丙烯画" /></div>
          <div className="field"><label>类别</label>
            <select className="select" value={hobbyForm.category} onChange={(e) => setHobbyForm({ ...hobbyForm, category: e.target.value })}>
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div className="field"><label>状态</label>
            <select className="select" value={hobbyForm.status} onChange={(e) => setHobbyForm({ ...hobbyForm, status: e.target.value })}>
              {STATUSES.map((s) => <option key={s}>{s}</option>)}
            </select>
          </div>
          <div className="field"><label>开始日期</label><input className="input" type="date" value={hobbyForm.startedAt} onChange={(e) => setHobbyForm({ ...hobbyForm, startedAt: e.target.value })} /></div>
          <div className="field full"><label>备注</label><input className="input" value={hobbyForm.note} onChange={(e) => setHobbyForm({ ...hobbyForm, note: e.target.value })} placeholder="例如：刚买齐笔刷和 30×40 画布" /></div>
        </div>
      </Modal>

      {/* 投入弹窗 */}
      <Modal
        open={logModal.open}
        title={logModal.row ? '编辑投入记录' : '记录一次投入'}
        sub="时长用于统计节奏，支出会自动记一笔「爱好」账目；只记消费时可把时长留空。"
        onClose={() => setLogModal({ open: false })}
        footer={<><button className="btn" onClick={() => setLogModal({ open: false })}>取消</button><button className="btn primary" onClick={saveLog}>保存</button></>}
      >
        <div className="form-grid">
          <div className="field"><label>爱好</label>
            <select className="select" value={logForm.hobbyId} onChange={(e) => setLogForm({ ...logForm, hobbyId: e.target.value })}>
              {hobbies.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
            </select>
          </div>
          <div className="field"><label>日期</label><input className="input" type="date" value={logForm.date} onChange={(e) => setLogForm({ ...logForm, date: e.target.value })} /></div>
          <div className="field"><label>投入时长（分钟，可留空）</label><input className="input" type="number" min="0" value={logForm.minutes} onChange={(e) => setLogForm({ ...logForm, minutes: e.target.value })} placeholder="只记消费可留空" /></div>
          <div className="field"><label>支出（元，可留空）</label><input className="input" type="number" min="0" step="0.01" value={logForm.cost} onChange={(e) => setLogForm({ ...logForm, cost: e.target.value })} placeholder="画材、课程等花费" /></div>
          <div className="field full"><label>产出（可留空）</label><input className="input" value={logForm.output} onChange={(e) => setLogForm({ ...logForm, output: e.target.value })} placeholder="例如：完成一幅静物" /></div>
          <div className="field full"><label>备注</label><input className="input" value={logForm.note} onChange={(e) => setLogForm({ ...logForm, note: e.target.value })} placeholder="今天画了什么、卡在哪里" /></div>
        </div>
      </Modal>
    </>
  );
}
