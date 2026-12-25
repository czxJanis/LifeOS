import { useState } from 'react';
import { api } from '../lib/api';
import { useFetch } from '../lib/hooks';
import { Icon, Modal, Tag } from './ui';

type Dimension = { key: string; label: string; criterion: string; weight: number };
type Metric = Dimension & { score: number; confidence: 'low' | 'medium' | 'high'; judgment: string; limitation: string; nextStep: string; evidence: { sourceId: string; sourceTitle: string; quote: string; relevance: string }[] };
type ReviewState = { stale: boolean; dimensions: Dimension[]; review: null | { score: number; summary: string; model: string; provider: string; evaluatedAt: string; metrics: Metric[] } };
const confidenceLabel = { low: '证据有限', medium: '证据较充分', high: '证据充分' };

export function CareerEvaluation({ onRules }: { onRules: () => void }) {
  const { data, error, refresh } = useFetch<ReviewState>('/career/review');
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const review = data?.review;
  const metric = review?.metrics.find(m => m.key === selected);
  const dimension = data?.dimensions.find(d => d.key === selected);
  async function reappraise() {
    setBusy(true); setFailure('');
    try { await api.post<ReviewState>('/career/review'); refresh(); }
    catch (error) { setFailure(error instanceof Error ? error.message : '重评失败，请重试'); }
    finally { setBusy(false); }
  }
  return <section className="card span-5 career-ai-evaluation">
    <div className="card-head"><div><div className="eyebrow">CAREER INTELLIGENCE</div><h2 className="card-title">AI 职业评价</h2><p className="card-sub">基于真实档案，逐项解释每个判断</p></div><Icon name="spark" size={22} /></div>
    <button className="btn primary" disabled={busy} onClick={reappraise}><Icon name="spark" size={15} />{busy ? '正在智能重评…' : 'AI 智能重评'}</button>
    {busy && <p className="career-review-status" role="status">正在读取当前档案、调用模型并核对证据引用，请稍候。</p>}
    {(failure || error) && <p className="career-review-error" role="alert">{failure || error}</p>}
    {data?.stale && <div className="career-review-stale" role="status">档案已更新，以下是上次评价。点击智能重评生成最新判断。</div>}
    {review ? <>
      <div className="career-review-summary"><span className="career-review-score">{review.score}<small>/100</small></span><p>{review.summary}</p></div>
      <p className="card-sub">{review.model} · {new Date(review.evaluatedAt).toLocaleString('zh-CN')}</p>
    </> : <div className="career-review-empty"><Icon name="spark" size={28} /><p>让每一分，都有依据。</p><span>连接大模型后生成评价。不会将固定公式伪装成 AI 判断。</span></div>}
    <div className="career-review-dimensions">{(data?.dimensions || []).map(d => {
      const result = review?.metrics.find(m => m.key === d.key);
      return <button className="career-review-dimension" key={d.key} onClick={() => setSelected(d.key)} aria-label={d.label + '：查看评价依据'}><span><strong>{d.label}</strong><small>{result ? result.judgment : d.criterion}</small></span><b>{result?.score ?? '—'}<Icon name="arrow" size={14} /></b></button>;
    })}</div>
    <div className="career-review-footer"><span>点击维度查看证据与改进建议</span><button className="btn ghost sm" onClick={onRules}>查看规则参考</button></div>
    <Modal open={selected !== null} onClose={() => setSelected(null)} title={(dimension?.label || '职业') + ' · 评价依据'} width={760}>
      {metric ? <div className="career-review-detail">
        <div className="between"><strong className="career-review-score">{metric.score}<small>/100</small></strong><Tag tone="emerald">{confidenceLabel[metric.confidence]}</Tag></div>
        <section><h3>评价标准</h3><p>{metric.criterion}</p><small>综合评分权重 {Math.round(metric.weight * 100)}%</small></section>
        <section><h3>判断说明</h3><p>{metric.judgment}</p></section>
        <section><h3>引用的实际档案</h3>{metric.evidence.length ? metric.evidence.map((e, i) => <article className="career-evidence" key={i}><strong>{e.sourceTitle}</strong><blockquote>“{e.quote}”</blockquote><p>{e.relevance}</p></article>) : <p>当前档案没有足够的直接证据，模型以低置信度给出暂定判断。</p>}</section>
        <section><h3>局限与信息缺口</h3><p>{metric.limitation}</p></section>
        <section className="career-review-next"><h3>下一步行动</h3><p>{metric.nextStep}</p></section>
        <p className="form-note">评价流程：读取档案快照 → 模型按标准评价 → 系统核对引用原文 → 保存本次结果。此处展示模型给出的评价依据摘要。</p>
      </div> : <div className="stack"><h3>{dimension?.label}</h3><p>{dimension?.criterion}</p><p className="card-sub">尚未生成模型评价。先点击「AI 智能重评」获取结合实际经历的判断。</p></div>}
    </Modal>
  </section>;
}
