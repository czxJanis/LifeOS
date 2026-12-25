import { SectionAnalysis } from '../components/SectionAnalysis';
import React from 'react';
import { PageHeader } from '../components/AppShell';
import { BodyFigure } from '../components/BodyFigure';
import { LineChart, Radar } from '../components/charts';
import { Empty, Icon, Loading, Modal, ScoreRing, Tag, Track } from '../components/ui';
import { api } from '../lib/api';
import { useFetch } from '../lib/hooks';
import { shortDate, todayISO } from '../lib/format';
import { toast } from '../lib/toast';
import type { BodyMetric, BodySummary, Exercise, FitnessOverview } from '../types';

const fmt = (n: number) => Math.round(n * 10) / 10;

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];
const DEFAULT_REPS = 8;
const DEFAULT_SETS = 4;
const DEFAULT_WEEKLY_GOAL = 3;

function isoDay(date: Date) {
  const off = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - off).toISOString().slice(0, 10);
}

const RING = 120;
/** 极坐标取点，0° 指向正上方，顺时针递增 */
function ringPoint(angle: number, radius: number) {
  const rad = ((angle - 90) * Math.PI) / 180;
  return [RING + radius * Math.cos(rad), RING + radius * Math.sin(rad)] as const;
}
function ringArc(start: number, end: number, radius: number) {
  const [x1, y1] = ringPoint(start, radius);
  const [x2, y2] = ringPoint(end, radius);
  return `M ${x1} ${y1} A ${radius} ${radius} 0 0 1 ${x2} ${y2}`;
}

/** 训练节律环：外圈 12 段 = 近 12 周，弧长满格 = 用户设定的每周目标；下方是本周逐日打卡 */
function TrainingRhythm({ weekly, heat, goal }: { weekly: FitnessOverview['weekly']; heat: { date: string; count: number }[]; goal: number }) {
  const target = goal > 0 ? goal : 3;
  const trained = new Map(heat.map((h) => [h.date, h.count]));
  const today = todayISO();
  const monday = new Date((weekly.at(-1)?.week || today) + 'T12:00:00');
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const week = [0, 1, 2, 3, 4, 5, 6].map((i) => {
    const day = new Date(monday);
    day.setDate(day.getDate() + i);
    const date = isoDay(day);
    return { date, count: trained.get(date) || 0 };
  });
  const hitWeeks = weekly.filter((w) => w.sessions >= target).length;
  const thisWeekDays = week.filter((d) => d.count).length;

  return (
    <div className="rhythm">
      <div className="rhythm-ring">
        <svg viewBox="0 0 240 240" role="img" aria-label="近 12 周训练节律环">
          <circle cx={RING} cy={RING} r={64} fill="none" stroke="rgba(0,0,0,.06)" strokeWidth="1" strokeDasharray="2 8" />
          {weekly.map((w, i) => {
            const start = i * 30 + 4;
            const pct = Math.min(1, w.sessions / target);
            const hit = w.sessions >= target;
            const current = i === weekly.length - 1;
            return (
              <g key={w.week}>
                <path d={ringArc(start, start + 22, 88)} fill="none" stroke="rgba(0,0,0,.07)" strokeWidth="14" strokeLinecap="round" />
                {pct > 0 && (
                  <path
                    d={ringArc(start, start + 22, 88)}
                    fill="none"
                    stroke={hit ? '#cba258' : '#2f8c78'}
                    strokeWidth="14"
                    strokeLinecap="round"
                    pathLength={100}
                    strokeDasharray={`${pct * 100} 100`}
                    opacity={current ? 1 : 0.88}
                    style={{ filter: hit ? 'drop-shadow(0 0 5px rgba(203, 162, 88, 0.55))' : undefined }}
                  />
                )}
                <title>{`${shortDate(w.week)} 这一周 · 训练 ${w.sessions} 天（目标 ${target} 天）${w.parts.length ? ` · ${w.parts.join(' / ')}` : ''} · 训练量 ${Math.round(w.volume / 1000)}k kg`}</title>
              </g>
            );
          })}
          {weekly.length > 0 && (() => {
            const [tx, ty] = ringPoint((weekly.length - 1) * 30 + 11, 108);
            return <text x={tx} y={ty} textAnchor="middle" dominantBaseline="middle" fontSize="11" fontWeight="650" fill="#b9975b">本周</text>;
          })()}
        </svg>
        <div className="rhythm-center">
          <span className="rhythm-center-num">{thisWeekDays}<em>/ 7</em></span>
          <span className="rhythm-center-label">本周已练天数</span>
          <span className="rhythm-center-sub">达标 {hitWeeks} / {weekly.length || 12} 周</span>
        </div>
      </div>

      <p className="rhythm-caption">顺时针每段一周 · 弧长满格 = 每周 {target} 天 · 金色为达标周</p>

      <div className="rhythm-week">
        <div className="between" style={{ marginBottom: 8 }}>
          <span className="tiny muted">本周逐日</span>
          <span className="tiny muted">已练 {thisWeekDays} / 7 天</span>
        </div>
        <div className="rhythm-days">
          {week.map((d, i) => (
            <div
              key={d.date}
              className={`rhythm-day ${d.count ? 'on' : ''} ${d.date === today ? 'today' : ''}`}
              title={`周${WEEKDAYS[i]} · ${shortDate(d.date)} · ${d.count ? '已训练' : '休息'}`}
            >
              <span>{WEEKDAYS[i]}</span>
              <b>{d.count ? '练' : '休'}</b>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function Body() {
  const bodyReq = useFetch<BodySummary>('/body');
  const fitnessReq = useFetch<FitnessOverview>('/fitness');
  const [metricModal, setMetricModal] = React.useState<{ open: boolean; row?: BodyMetric }>({ open: false });
  const [profileOpen, setProfileOpen] = React.useState(false);
  const [workoutModal, setWorkoutModal] = React.useState<{ open: boolean; row?: any }>({ open: false });
  const [exerciseModal, setExerciseModal] = React.useState<{ open: boolean; row?: Exercise }>({ open: false });
  const [defaultsOpen, setDefaultsOpen] = React.useState(false);
  const [goalOpen, setGoalOpen] = React.useState(false);
  const [modelBusy, setModelBusy] = React.useState(false);
  const modelInput = React.useRef<HTMLInputElement>(null);

  const [metricForm, setMetricForm] = React.useState({ date: todayISO(), weight: '', bust: '', waist: '', hip: '', note: '' });
  const [profileForm, setProfileForm] = React.useState({ name: '', birthday: '', height: '', gender: '' });
  const [workoutForm, setWorkoutForm] = React.useState({ date: todayISO(), part: '背部', exercise: '', weight: '', unit: 'kg', reps: String(DEFAULT_REPS), sets: String(DEFAULT_SETS), note: '' });
  const [exerciseForm, setExerciseForm] = React.useState({ part: '背部', name: '', weight: '', unit: 'kg', level: '', note: '' });
  const [defaultsForm, setDefaultsForm] = React.useState({ sets: String(DEFAULT_SETS), reps: String(DEFAULT_REPS) });
  const [goalForm, setGoalForm] = React.useState(String(DEFAULT_WEEKLY_GOAL));

  const body = bodyReq.data;
  const fitness = fitnessReq.data;
  const refresh = () => {
    bodyReq.refresh();
    fitnessReq.refresh();
  };

  if (bodyReq.loading || !body) {
    return (
      <>
        <PageHeader eyebrow="BODY · 身材" title="形体与力量" />
        <div className="card"><Loading /></div>
      </>
    );
  }

  const latest = body.latest;
  const profile = body.profile;
  const parts = [...new Set((fitness?.exercises || []).map((e) => e.part))];
  const exerciseNames = fitness?.exercises || [];
  /** 统一默认组次：只在一处设置，打卡与训练预填都取这里 */
  const currentDefaults = fitness?.defaults || { sets: DEFAULT_SETS, reps: DEFAULT_REPS };
  /** 每周训练目标：节律环达标判定与文案统一取这里 */
  const weeklyGoal = fitness?.weeklyGoal && fitness.weeklyGoal >= 1 && fitness.weeklyGoal <= 7 ? fitness.weeklyGoal : DEFAULT_WEEKLY_GOAL;
  const maleModel = body.models?.male;
  const isMale = profile.gender === 'male';
  const customMaleModel = isMale && maleModel?.custom && maleModel.version ? maleModel : null;
  const modelUrl = customMaleModel ? `/api/body/model/male?v=${encodeURIComponent(customMaleModel.version!)}` : undefined;

  /* ---------- actions ---------- */
  const openMetric = (row?: BodyMetric) => {
    setMetricForm(
      row
        ? { date: row.date, weight: String(row.weight), bust: String(row.bust), waist: String(row.waist), hip: String(row.hip), note: row.note || '' }
        : { date: todayISO(), weight: String(latest.weight), bust: String(latest.bust), waist: String(latest.waist), hip: String(latest.hip), note: '' },
    );
    setMetricModal({ open: true, row });
  };

  const saveMetric = async () => {
    try {
      const payload = {
        date: metricForm.date,
        weight: Number(metricForm.weight) || 0,
        bust: Number(metricForm.bust) || 0,
        waist: Number(metricForm.waist) || 0,
        hip: Number(metricForm.hip) || 0,
        note: metricForm.note,
      };
      if (metricModal.row) await api.patch(`/body/metrics/${metricModal.row.id}`, payload);
      else await api.post('/body/metrics', payload);
      toast('身体数据已保存');
      setMetricModal({ open: false });
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const removeMetric = async (row: BodyMetric) => {
    try {
      await api.del(`/body/metrics/${row.id}`);
      toast('已删除');
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const openProfile = () => {
    setProfileForm({ name: profile.name || '', birthday: profile.birthday || '', height: String(profile.height || ''), gender: profile.gender || '' });
    setProfileOpen(true);
  };

  const saveProfile = async () => {
    try {
      await api.put('/body/profile', { name: profileForm.name, birthday: profileForm.birthday, height: Number(profileForm.height), gender: profileForm.gender });
      toast('档案已更新');
      setProfileOpen(false);
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const openWorkout = (row?: any) => {
    setWorkoutForm(
      row
        ? { date: row.date, part: row.part, exercise: row.exercise, weight: String(row.weight), unit: row.unit || 'kg', reps: String(row.reps), sets: String(row.sets), note: row.note || '' }
        : { date: todayISO(), part: '背部', exercise: exerciseNames[0]?.name || '', weight: '', unit: 'kg', reps: String(currentDefaults.reps), sets: String(currentDefaults.sets), note: '' },
    );
    setWorkoutModal({ open: true, row });
  };

  /** 统一默认组次：只在一处设置，打卡与训练预填都取这里 */
  const openDefaults = () => {
    setDefaultsForm({ sets: String(currentDefaults.sets), reps: String(currentDefaults.reps) });
    setDefaultsOpen(true);
  };

  const saveDefaults = async () => {
    const sets = Number(defaultsForm.sets);
    const reps = Number(defaultsForm.reps);
    if (!sets || !reps) return toast('默认组数与次数都需要大于 0', 'error');
    try {
      await api.put('/fitness/defaults', { sets, reps });
      toast(`默认组次已更新为 ${sets} 组 × ${reps} 次`);
      setDefaultsOpen(false);
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  /** 每周训练目标：只在这里设置，节律环达标判定会按目标重算 */
  const openGoal = () => {
    setGoalForm(String(weeklyGoal));
    setGoalOpen(true);
  };

  const saveGoal = async () => {
    const goal = Number(goalForm);
    if (!goal || goal < 1 || goal > 7) return toast('每周目标需为 1–7 天', 'error');
    try {
      await api.put('/fitness/goal', { weeklyGoal: goal });
      toast(`每周训练目标已更新为 ${goal} 天`);
      setGoalOpen(false);
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const fileToBase64 = (file: File) =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        const comma = result.indexOf(',');
        resolve(comma >= 0 ? result.slice(comma + 1) : result);
      };
      reader.onerror = () => reject(new Error('读取模型文件失败'));
      reader.readAsDataURL(file);
    });

  const uploadModel = async (file?: File | null) => {
    if (!file) return;
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    if (!['glb', 'bin'].includes(ext)) return toast('仅支持 .glb 或 .bin 模型文件', 'error');
    if (file.size > 20 * 1024 * 1024) return toast('模型文件不能超过 20MB', 'error');
    setModelBusy(true);
    try {
      const dataBase64 = await fileToBase64(file);
      await api.post('/body/model', { gender: 'male', filename: file.name, dataBase64 });
      toast('男性 3D 模型已保存，仅在本机数据目录中');
      refresh();
    } catch (err: any) {
      toast(err.message || '上传失败', 'error');
    } finally {
      setModelBusy(false);
      if (modelInput.current) modelInput.current.value = '';
    }
  };

  const removeModel = async () => {
    if (!customMaleModel) return;
    if (!window.confirm('确定删除已上传的男性 3D 模型吗？删除后健身页将提示重新上传。')) return;
    setModelBusy(true);
    try {
      await api.del('/body/model/male');
      toast('已删除自定义模型');
      refresh();
    } catch (err: any) {
      toast(err.message || '删除失败', 'error');
    } finally {
      setModelBusy(false);
    }
  };

  // 卡片上的「打卡」直接落库，避免打开弹窗后忘记点保存导致记录丢失
  const quickCheckIn = async (ex: any) => {
    const { reps, sets } = currentDefaults;
    try {
      await api.post('/fitness/workouts', {
        date: todayISO(),
        part: ex.part,
        exercise: ex.name,
        weight: ex.weight,
        unit: ex.unit,
        reps,
        sets,
        note: '',
      });
      toast(`已打卡 · ${ex.name} ${ex.weight}${ex.unit} × ${reps} 次 × ${sets} 组`);
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const saveWorkout = async () => {
    if (!workoutForm.exercise) return toast('请选择或填写动作', 'error');
    try {
      const payload = {
        date: workoutForm.date,
        part: workoutForm.part,
        exercise: workoutForm.exercise,
        weight: Number(workoutForm.weight) || 0,
        unit: workoutForm.unit,
        reps: Number(workoutForm.reps) || 10,
        sets: Number(workoutForm.sets) || 3,
        note: workoutForm.note,
      };
      if (workoutModal.row) await api.patch(`/fitness/workouts/${workoutModal.row.id}`, payload);
      else await api.post('/fitness/workouts', payload);
      toast('训练已记录');
      setWorkoutModal({ open: false });
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const removeWorkout = async (row: any) => {
    try {
      await api.del(`/fitness/workouts/${row.id}`);
      toast('已删除');
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const openExercise = (row?: Exercise) => {
    setExerciseForm(
      row
        ? { part: row.part, name: row.name, weight: String(row.weight), unit: row.unit, level: row.level, note: row.note || '' }
        : { part: '背部', name: '', weight: '', unit: 'kg', level: '', note: '' },
    );
    setExerciseModal({ open: true, row });
  };

  const saveExercise = async () => {
    if (!exerciseForm.name) return toast('请填写动作名称', 'error');
    try {
      const payload = {
        ...exerciseForm,
        weight: Number(exerciseForm.weight) || 0,
      };
      if (exerciseModal.row) await api.patch(`/fitness/exercises/${exerciseModal.row.id}`, payload);
      else await api.post('/fitness/exercises', payload);
      toast('动作档案已保存');
      setExerciseModal({ open: false });
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const removeExercise = async (row: Exercise) => {
    try {
      await api.del(`/fitness/exercises/${row.id}`);
      toast('已删除');
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const bmiPos = Math.max(0, Math.min(1, (latest.bmi - 15) / (32 - 15)));

  return (
    <>
      <PageHeader
        eyebrow="BODY · 身材"
        title="形体与力量"
        desc={`${profile.height} cm · ${latest.weight} kg。围度决定形体轮廓，训练决定它往哪里走。`}
        actions={
          <>
            <button className="btn ghost sm" onClick={openProfile}><Icon name="edit" size={13} /> 编辑档案</button>
            <button className="btn primary" onClick={() => openMetric()}><Icon name="plus" size={14} /> 记录围度</button>
          </>
        }
      />

      <SectionAnalysis section="body" title="身材趋势分析" />
      <SectionAnalysis section="fitness" title="训练频次分析" />

      <div className="bento">
        <div className="card span-7">
          <div className="card-head">
            <div>
              <div className="card-title">3D 形体</div>
              <div className="card-sub">{customMaleModel ? '显示已上传的男性 3D 模型，可拖动旋转；按上传原形显示' : isMale ? '男性档案使用自定义 3D 模型，上传后在这里显示' : '根据胸 / 腰 / 臀估算比例，可拖动旋转模型'}</div>
            </div>
            <div className="row" style={{ gap: 6 }}>
              <Tag tone="emerald">{body.shape.label}</Tag>
              <Tag tone="line">BMI {latest.bmi}</Tag>
            </div>
          </div>
          <div className="body-hero">
            <div className="figure-wrap">
              {isMale && !customMaleModel ? (
                <div className="body-model">
                  <div className="body-model-stage body-model-placeholder-stage">
                    <div className="body-model-placeholder">
                      <Icon name="body" size={38} />
                      <b>尚未上传男性 3D 模型</b>
                      <p>选择男性档案后不会默认使用女性模型。上传本地 .glb 或 .bin 模型，会在这里按上传模型显示。</p>
                      <div className="row" style={{ justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <button className="btn primary sm" disabled={modelBusy} onClick={() => modelInput.current?.click()}>
                          <Icon name="upload" size={13} /> {modelBusy ? '上传中…' : '上传男性 3D 模型'}
                        </button>
                      </div>
                      <span className="tiny muted">仅保存在本机数据目录 · glTF 2.0 .glb 或 LifeOS .bin · 最大 20MB · 顶点不超过 65535</span>
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  <BodyFigure
                    height={profile.height}
                    bust={latest.bust}
                    waist={latest.waist}
                    hip={latest.hip}
                    modelUrl={modelUrl}
                    modelLabel={customMaleModel ? `自定义男性模型${customMaleModel.name ? ` · ${customMaleModel.name}` : ''}` : undefined}
                    morph={!customMaleModel}
                  />
                  {customMaleModel && (
                    <div className="body-model-actions">
                      <button className="btn ghost sm" disabled={modelBusy} onClick={() => modelInput.current?.click()}><Icon name="upload" size={13} /> {modelBusy ? '上传中…' : '更换模型'}</button>
                      <button className="btn ghost sm" disabled={modelBusy} onClick={removeModel}><Icon name="trash" size={13} /> 删除模型</button>
                    </div>
                  )}
                </>
              )}
              <input ref={modelInput} type="file" accept=".glb,.bin" hidden onChange={(e) => uploadModel(e.target.files?.[0])} />
            </div>
            <div className="stack" style={{ gap: 16 }}>
              <div className="row" style={{ gap: 16, alignItems: 'center' }}>
                <ScoreRing score={body.overallScore} label="比例评分" />
                <div>
                  <div className="tiny muted">体型判定</div>
                  <div style={{ fontSize: 18, fontWeight: 620, marginTop: 4 }}>{body.shape.label}</div>
                  <div className="tiny muted" style={{ marginTop: 4 }}>腰臀比 {latest.whr} · {latest.whr <= 0.8 ? '健康范围' : '略高于参考线'}</div>
                </div>
              </div>
              <div className="metric-tags">
                {[
                  ['胸围', latest.bust],
                  ['腰围', latest.waist],
                  ['臀围', latest.hip],
                  ['体重', latest.weight],
                ].map(([label, value]) => (
                  <div className="metric-tag" key={label as string}>
                    <b>{value}<span>{label === '体重' ? 'kg' : 'cm'}</span></b>
                    <small>{label as string}</small>
                  </div>
                ))}
              </div>
              <div className="eval-box">{body.evaluation}</div>
              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <Tag tone="gold">近 {body.changes.count} 次记录</Tag>
                <Tag tone="line">体重 {body.changes.weight > 0 ? '+' : ''}{body.changes.weight} kg</Tag>
                <Tag tone="line">腰围 {body.changes.waist > 0 ? '+' : ''}{body.changes.waist} cm</Tag>
              </div>
            </div>
          </div>
        </div>

        <div className="card span-5">
          <div className="card-head">
            <div>
              <div className="card-title">围度平衡</div>
              <div className="card-sub">5 个维度与健康参考值的贴近程度</div>
            </div>
            <Tag tone="emerald">{body.overallScore} / 100</Tag>
          </div>
          <div style={{ display: 'flex', justifyContent: 'center', padding: '6px 0 2px' }}>
            <Radar axes={body.axes.map((a) => ({ label: a.label, score: a.score }))} size={286} />
          </div>
          <div className="hr" />
          <div className="stack" style={{ gap: 9 }}>
            <div className="between">
              <span className="tiny muted">理想体重区间</span>
              <span className="mono tiny" style={{ fontWeight: 600 }}>{body.idealWeight.min} – {body.idealWeight.max} kg</span>
            </div>
            <div>
              <div className="budget-meta">
                <span className="tiny muted">BMI 位置</span>
                <b style={{ fontSize: 12 }}>{latest.bmi}</b>
              </div>
              <div style={{ position: 'relative', marginTop: 8 }}>
                <div style={{ height: 8, borderRadius: 99, background: 'linear-gradient(90deg,#b9cfc9 0%,#2f8c78 26%,#2b5148 78%,#c82014 100%)' }} />
                <div style={{ position: 'absolute', top: -4, left: `${bmiPos * 100}%`, width: 2, height: 16, background: '#1e3932', transform: 'translateX(-1px)' }} />
              </div>
              <div className="between" style={{ marginTop: 6 }}>
                <span className="tiny muted">15</span>
                <span className="tiny muted">18.5 正常</span>
                <span className="tiny muted">24</span>
                <span className="tiny muted">32</span>
              </div>
            </div>
            <div className="tiny muted" style={{ lineHeight: 1.6 }}>
              {!body.changes.count
                ? '还没有身体记录，新增后会生成趋势与围度评估。'
                : body.changes.weight <= 0 && body.changes.waist <= 0
                  ? '体重与腰围较首次记录保持稳定或下降，可结合训练和饮食节奏继续观察。'
                  : '体重或腰围较首次记录有所上升，可结合近期训练与饮食节奏调整。'}
            </div>
          </div>
        </div>

        <div className="card span-7">
          <div className="card-head">
            <div>
              <div className="card-title">体重趋势</div>
              <div className="card-sub">每次记录都会留档，趋势比单点更有意义</div>
            </div>
            <Tag tone="line">{shortDate(body.trend[0]?.date)} – {shortDate(latest.date)}</Tag>
          </div>
          <LineChart data={body.trend.map((t) => ({ label: shortDate(t.date), value: t.weight }))} unit=" kg" height={210} />
        </div>

        <div className="card span-5">
          <div className="card-head">
            <div>
              <div className="card-title">围度记录</div>
              <div className="card-sub">最近 6 次</div>
            </div>
            <button className="btn ghost sm" onClick={() => openMetric()}><Icon name="plus" size={12} /> 新增</button>
          </div>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr><th>日期</th><th>体重</th><th>胸</th><th>腰</th><th>臀</th><th /></tr>
              </thead>
              <tbody>
                {[...body.metrics].reverse().slice(0, 6).map((m) => (
                  <tr key={m.id}>
                    <td className="num">{shortDate(m.date)}</td>
                    <td className="num">{fmt(m.weight)}</td>
                    <td className="num">{fmt(m.bust)}</td>
                    <td className="num">{fmt(m.waist)}</td>
                    <td className="num">{fmt(m.hip)}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button className="icon-btn" onClick={() => openMetric(m)} aria-label="编辑"><Icon name="edit" size={14} /></button>
                      <button className="icon-btn" onClick={() => removeMetric(m)} aria-label="删除"><Icon name="trash" size={14} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* 不加底板，只靠文字自身的对比度与浅描边从背景图上浮出来 */}
      <div className="body-ranks">
        <div className="section-head">
          <h2>健身段位</h2>
          <div className="row">
            <span className="tiny muted">按自重力量系数评估 · 默认 {currentDefaults.sets} 组 × {currentDefaults.reps} 次</span>
            <button className="btn ghost sm" onClick={openDefaults}><Icon name="settings" size={13} /> 默认组次</button>
            <button className="btn sm" onClick={() => openExercise()}><Icon name="plus" size={13} /> 新增动作</button>
          </div>
        </div>

        {parts.map((part) => (
          <div key={part} style={{ marginBottom: 18 }}>
            <div className="between" style={{ marginBottom: 10 }}>
              <span className="tag gold">{part}</span>
              <span className="tiny muted">{(fitness?.exercises || []).filter((e) => e.part === part).length} 个动作</span>
            </div>
            <div className="grid grid-2">
              {(fitness?.exercises || [])
                .filter((e) => e.part === part)
                .map((ex) => (
                  <div className="ex-card" key={ex.id}>
                    <div className="between" style={{ alignItems: 'flex-start' }}>
                      <div>
                        <div className="ex-name">{ex.name}</div>
                        <div className="ex-note" style={{ marginTop: 4 }}>{ex.note}</div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div className="ex-weight">
                          {ex.weight}
                          <span>{ex.unit}</span>
                        </div>
                        <Tag tone={ex.evaluate.assistance ? 'gold' : 'emerald'}>{ex.level}</Tag>
                      </div>
                    </div>
                    <div style={{ marginTop: 12 }}>
                      <div className="between" style={{ marginBottom: 5 }}>
                        <span className="tiny muted">
                          {ex.evaluate.assistance ? `力量系数 ${ex.evaluate.coef}` : `力量系数 ${ex.evaluate.coef} 自重`}
                        </span>
                        <span className="tiny muted">
                          {ex.evaluate.assistance ? `下一目标 助力 ${ex.evaluate.target}kg` : `下一目标 ${ex.evaluate.target}kg`}
                        </span>
                      </div>
                      <Track value={ex.evaluate.progress} tone={ex.evaluate.assistance ? 'gold' : 'emerald'} thin />
                    </div>
                    <div className="row" style={{ marginTop: 9, gap: 4 }}>
                      <button className="btn ghost sm" onClick={() => openExercise(ex)}>调整</button>
                      <button className="btn ghost sm" onClick={() => quickCheckIn(ex)}>打卡</button>
                      <div style={{ flex: 1 }} />
                      <button className="icon-btn danger-ghost" onClick={() => removeExercise(ex)} aria-label="删除"><Icon name="trash" size={14} /></button>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        ))}
      </div>

      <div className="section-head">
        <h2>训练频率</h2>
        <div className="row">
          <span className="tiny muted">近 12 周</span>
          <button className="btn sm" onClick={() => openWorkout()}><Icon name="plus" size={13} /> 记录训练</button>
        </div>
      </div>

      <div className="bento">
        <div className="card span-7">
          <div className="card-head">
            <div>
              <div className="card-title">训练节律环</div>
              <div className="card-sub">外圈每段是一周，从 12 周前顺时针到本周；弧长满格即达到每周 {weeklyGoal} 天目标</div>
            </div>
            <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
              <div className="legend-scale">
                <i style={{ background: '#e8e5e0' }} /><i style={{ background: '#2f8c78' }} /><i style={{ background: '#cba258' }} />
                <span>{weeklyGoal > 1 ? `0 · 1–${weeklyGoal - 1} · ${weeklyGoal}+ 天` : `0 · ${weeklyGoal}+ 天`}</span>
              </div>
              <button className="btn ghost sm" onClick={openGoal}><Icon name="target" size={13} /> 每周目标 {weeklyGoal} 天</button>
            </div>
          </div>
          <div className="row" style={{ gap: 28, alignItems: 'flex-start', flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: 300 }}>
              <TrainingRhythm weekly={fitness?.weekly || []} heat={fitness?.heat || []} goal={weeklyGoal} />
            </div>
            <div className="stack" style={{ flex: '0 0 auto', minWidth: 150, gap: 12, paddingTop: 4 }}>
              {[
                ['本周', `${fitness?.stats.thisWeek || 0} 天`],
                ['近 4 周平均', `${fitness?.stats.avgPerWeek || 0} 天 / 周`],
                ['连续训练', `${fitness?.stats.streak || 0} 次`],
                ['总训练量', `${Math.round((fitness?.stats.totalVolume || 0) / 1000)}k kg`],
              ].map(([k, v]) => (
                <div className="between" key={k}>
                  <span className="tiny muted">{k}</span>
                  <span className="mono" style={{ fontSize: 14.5, fontWeight: 600 }}>{v}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="card span-5">
          <div className="card-head">
            <div>
              <div className="card-title">最近训练</div>
              <div className="card-sub">按天聚合的训练量与部位</div>
            </div>
            <button className="btn ghost sm" onClick={() => openWorkout()}>补记</button>
          </div>
          <div className="list">
            {(fitness?.recentDays || []).map((d) => (
              <div className="list-row" key={d.date}>
                <div className="avatar" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>{d.part?.slice(0, 1) || '练'}</div>
                <div className="grow">
                  <div style={{ fontWeight: 550 }}>{d.part} · {d.exercises} 个动作</div>
                  <div className="tiny muted">{shortDate(d.date)}</div>
                </div>
                <span className="mono tiny" style={{ fontWeight: 600 }}>{Math.round(d.volume)} kg</span>
              </div>
            ))}
            {!fitness?.recentDays?.length && <Empty title="还没有训练记录" hint="点击右上角记录一次训练" />}
          </div>
        </div>
      </div>

      <div className="section-head">
        <h2>训练明细</h2>
        <span className="tiny muted">最近 12 条</span>
      </div>
      <div className="card">
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr><th>日期</th><th>部位</th><th>动作</th><th>重量</th><th>组数 × 次数</th><th /></tr>
            </thead>
            <tbody>
              {(fitness?.workouts || []).slice(0, 12).map((w) => (
                <tr key={w.id}>
                  <td className="num">{shortDate(w.date)}</td>
                  <td>{w.part}</td>
                  <td style={{ fontWeight: 550 }}>{w.exercise}</td>
                  <td className="num">{w.weight} {w.unit}</td>
                  <td className="num">{w.sets} × {w.reps}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <button className="icon-btn" onClick={() => openWorkout(w)} aria-label="编辑"><Icon name="edit" size={14} /></button>
                    <button className="icon-btn" onClick={() => removeWorkout(w)} aria-label="删除"><Icon name="trash" size={14} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!(fitness?.workouts || []).length && <Empty title="暂无训练明细" />}
      </div>

      {/* 围度弹窗 */}
      <Modal
        open={metricModal.open}
        title={metricModal.row ? '编辑围度记录' : '记录身体数据'}
        sub="至少填写一项；保存后自动更新档案与形体图。"
        onClose={() => setMetricModal({ open: false })}
        footer={<><button className="btn" onClick={() => setMetricModal({ open: false })}>取消</button><button className="btn primary" onClick={saveMetric}>保存</button></>}
      >
        <div className="form-grid">
          <div className="field full"><label>日期</label><input className="input" type="date" value={metricForm.date} onChange={(e) => setMetricForm({ ...metricForm, date: e.target.value })} /></div>
          <div className="field"><label>体重（kg）</label><input className="input" type="number" step="0.1" value={metricForm.weight} onChange={(e) => setMetricForm({ ...metricForm, weight: e.target.value })} /></div>
          <div className="field"><label>胸围（cm）</label><input className="input" type="number" step="0.1" value={metricForm.bust} onChange={(e) => setMetricForm({ ...metricForm, bust: e.target.value })} /></div>
          <div className="field"><label>腰围（cm）</label><input className="input" type="number" step="0.1" value={metricForm.waist} onChange={(e) => setMetricForm({ ...metricForm, waist: e.target.value })} /></div>
          <div className="field"><label>臀围（cm）</label><input className="input" type="number" step="0.1" value={metricForm.hip} onChange={(e) => setMetricForm({ ...metricForm, hip: e.target.value })} /></div>
          <div className="field full"><label>备注</label><input className="input" value={metricForm.note} onChange={(e) => setMetricForm({ ...metricForm, note: e.target.value })} placeholder="例如：晨起空腹" /></div>
        </div>
      </Modal>

      {/* 档案弹窗 */}
      <Modal
        open={profileOpen}
        title="编辑个人档案"
        sub="身高会影响 BMI 与围度比例的计算；性别决定健身页 3D 模型与健康页经期记录的显示。"
        onClose={() => setProfileOpen(false)}
        footer={<><button className="btn" onClick={() => setProfileOpen(false)}>取消</button><button className="btn primary" onClick={saveProfile}>保存</button></>}
      >
        <div className="form-grid">
          <div className="field"><label>姓名</label><input className="input" value={profileForm.name} onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })} /></div>
          <div className="field"><label>生日</label><input className="input" type="date" value={profileForm.birthday} onChange={(e) => setProfileForm({ ...profileForm, birthday: e.target.value })} />{profile.age != null ? <span style={{ fontSize: 12, color: 'var(--muted, #888)' }}>当前 {profile.age} 岁（由生日推算）</span> : null}</div>
          <div className="field"><label>性别</label>
            <select className="select" value={profileForm.gender} onChange={(e) => setProfileForm({ ...profileForm, gender: e.target.value })}>
              <option value="">保密</option>
              <option value="female">女</option>
              <option value="male">男</option>
            </select>
          </div>
          <div className="field full"><label>身高（cm）</label><input className="input" type="number" value={profileForm.height} onChange={(e) => setProfileForm({ ...profileForm, height: e.target.value })} /></div>
        </div>
      </Modal>

      {/* 训练弹窗 */}
      <Modal
        open={workoutModal.open}
        title={workoutModal.row ? '编辑训练记录' : '记录一次训练'}
        sub="按动作记录重量、组数与次数。"
        onClose={() => setWorkoutModal({ open: false })}
        footer={<><button className="btn" onClick={() => setWorkoutModal({ open: false })}>取消</button><button className="btn primary" onClick={saveWorkout}>保存</button></>}
      >
        <div className="form-grid">
          <div className="field"><label>日期</label><input className="input" type="date" value={workoutForm.date} onChange={(e) => setWorkoutForm({ ...workoutForm, date: e.target.value })} /></div>
          <div className="field"><label>部位</label>
            <select className="select" value={workoutForm.part} onChange={(e) => setWorkoutForm({ ...workoutForm, part: e.target.value })}>
              {['背部', '臀腿', '胸部', '肩部', '手臂', '核心', '有氧', '全身'].map((p) => <option key={p}>{p}</option>)}
            </select>
          </div>
          <div className="field full"><label>动作</label>
            <input className="input" list="exercise-list" value={workoutForm.exercise} onChange={(e) => {
              const name = e.target.value;
              const match = exerciseNames.find((x) => x.name === name);
              setWorkoutForm({
                ...workoutForm,
                exercise: name,
                weight: match ? String(match.weight) : workoutForm.weight,
                unit: match?.unit || workoutForm.unit,
                part: match?.part || workoutForm.part,
                sets: String(currentDefaults.sets),
                reps: String(currentDefaults.reps),
              });
            }} placeholder="输入或选择动作名称" />
            <datalist id="exercise-list">
              {exerciseNames.map((x) => <option key={x.id} value={x.name} />)}
            </datalist>
          </div>
          <div className="field"><label>重量</label><input className="input" type="number" step="0.5" value={workoutForm.weight} onChange={(e) => setWorkoutForm({ ...workoutForm, weight: e.target.value })} /></div>
          <div className="field"><label>单位</label><input className="input" value={workoutForm.unit} onChange={(e) => setWorkoutForm({ ...workoutForm, unit: e.target.value })} /></div>
          <div className="field"><label>组数</label><input className="input" type="number" value={workoutForm.sets} onChange={(e) => setWorkoutForm({ ...workoutForm, sets: e.target.value })} /></div>
          <div className="field"><label>次数</label><input className="input" type="number" value={workoutForm.reps} onChange={(e) => setWorkoutForm({ ...workoutForm, reps: e.target.value })} /></div>
        </div>
      </Modal>

      {/* 动作弹窗 */}
      <Modal
        open={exerciseModal.open}
        title={exerciseModal.row ? '编辑动作档案' : '新增动作档案'}
        sub="记录当前能做的重量与水平，力量系数会自动按自重计算。"
        onClose={() => setExerciseModal({ open: false })}
        footer={<><button className="btn" onClick={() => setExerciseModal({ open: false })}>取消</button><button className="btn primary" onClick={saveExercise}>保存</button></>}
      >
        <div className="form-grid">
          <div className="field"><label>部位</label>
            <select className="select" value={exerciseForm.part} onChange={(e) => setExerciseForm({ ...exerciseForm, part: e.target.value })}>
              {['背部', '臀腿', '胸部', '肩部', '手臂', '核心', '有氧', '全身'].map((p) => <option key={p}>{p}</option>)}
            </select>
          </div>
          <div className="field"><label>动作名称</label><input className="input" value={exerciseForm.name} onChange={(e) => setExerciseForm({ ...exerciseForm, name: e.target.value })} placeholder="输入动作名称" /></div>
          <div className="field"><label>重量</label><input className="input" type="number" step="0.5" value={exerciseForm.weight} onChange={(e) => setExerciseForm({ ...exerciseForm, weight: e.target.value })} /></div>
          <div className="field"><label>单位</label><input className="input" value={exerciseForm.unit} onChange={(e) => setExerciseForm({ ...exerciseForm, unit: e.target.value })} placeholder="kg / 单只 kg / kg 助力" /></div>
          <div className="field full"><label>水平标签</label><input className="input" value={exerciseForm.level} onChange={(e) => setExerciseForm({ ...exerciseForm, level: e.target.value })} placeholder="例如：新手进阶" /></div>
          <div className="field full"><label>说明</label><input className="input" value={exerciseForm.note} onChange={(e) => setExerciseForm({ ...exerciseForm, note: e.target.value })} /></div>
        </div>
      </Modal>

      {/* 每周训练目标弹窗 */}
      <Modal
        open={goalOpen}
        title="每周训练目标"
        sub="设置每周想达到的训练天数，节律环弧长、达标判定与文案都会按它计算。"
        onClose={() => setGoalOpen(false)}
        footer={<><button className="btn" onClick={() => setGoalOpen(false)}>取消</button><button className="btn primary" onClick={saveGoal}>保存</button></>}
      >
        <div className="form-grid">
          <div className="field full">
            <label>每周目标天数</label>
            <div className="chip-group">
              {[1, 2, 3, 4, 5, 6, 7].map((day) => (
                <button type="button" key={day} className={`chip ${goalForm === String(day) ? 'active' : ''}`} onClick={() => setGoalForm(String(day))}>{day} 天</button>
              ))}
            </div>
          </div>
        </div>
      </Modal>

      {/* 统一默认组次弹窗 */}
      <Modal
        open={defaultsOpen}
        title="默认打卡组次"
        sub="只在这里设置一次，所有动作的「打卡」与训练预填都会使用它，手机端同步后也一致。"
        onClose={() => setDefaultsOpen(false)}
        footer={<><button className="btn" onClick={() => setDefaultsOpen(false)}>取消</button><button className="btn primary" onClick={saveDefaults}>保存</button></>}
      >
        <div className="form-grid">
          <div className="field"><label>默认组数</label><input className="input" type="number" min="1" value={defaultsForm.sets} onChange={(e) => setDefaultsForm({ ...defaultsForm, sets: e.target.value })} placeholder="如 4" /></div>
          <div className="field"><label>默认次数</label><input className="input" type="number" min="1" value={defaultsForm.reps} onChange={(e) => setDefaultsForm({ ...defaultsForm, reps: e.target.value })} placeholder="如 8" /></div>
        </div>
      </Modal>
    </>
  );
}
