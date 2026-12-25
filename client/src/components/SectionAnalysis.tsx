import { useEffect, useId, useRef, useState } from 'react';
import { DATA_CHANGED, request } from '../lib/http';
import { Icon } from './ui';
import '../styles/section-analysis.css';

type Section = 'overview' | 'finance' | 'body' | 'fitness' | 'health' | 'hobbies' | 'diary' | 'media' | 'trips' | 'career' | 'career-goal';
type Mode = 'rules' | 'model';

type Report = {
  label: string;
  period: string;
  summary: string;
  limitation: string;
  nextStep: string;
  generatedAt: string;
  source: Mode;
  model?: string;
  facts: { id: string; label: string; value: string }[];
  evidenceIds: string[];
};

export function SectionAnalysis({ section, title = '记录分析', subjectId }: { section: Section; title?: string; subjectId?: string }) {
  const heading = useId();
  const pending = useRef<AbortController | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [busy, setBusy] = useState<Mode | null>(null);
  const [error, setError] = useState('');
  const [stale, setStale] = useState(false);

  useEffect(() => {
    const markStale = () => {
      pending.current?.abort();
      pending.current = null;
      setBusy(null);
      setStale(true);
    };
    window.addEventListener(DATA_CHANGED, markStale);
    return () => {
      window.removeEventListener(DATA_CHANGED, markStale);
      pending.current?.abort();
    };
  }, []);

  async function run(mode: Mode) {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(mode);
    setError('');
    try {
      const next = await request<Report>(`/ai/analysis/${section}`, {
        method: 'POST',
        body: JSON.stringify({ mode, subjectId }),
        signal: controller.signal,
      }, { notify: false });
      if (controller.signal.aborted) return;
      setReport(next);
      setStale(false);
    } catch (failure) {
      if (!controller.signal.aborted) {
        setError(failure instanceof Error ? failure.message : '分析请求失败');
      }
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setBusy(null);
      }
    }
  }

  return (
    <section className="card section-analysis" aria-labelledby={heading} aria-busy={!!busy}>
      <div className="section-analysis-head">
        <h2 id={heading} className="card-title">{title}</h2>
        <div className="section-analysis-actions">
          <button className="btn ghost sm" disabled={!!busy} onClick={() => void run('rules')}>查看统计</button>
          <button className="btn primary sm" disabled={!!busy} onClick={() => void run('model')}>
            <Icon name="spark" size={13} />生成 AI 解读
          </button>
        </div>
      </div>
      {busy && <p className="form-note" role="status">{busy === 'model' ? '模型正在解读当前统计…' : '正在整理记录…'}</p>}
      {error && <p className="section-analysis-error" role="alert">{error}</p>}
      {report && (
        <div className="section-analysis-result">
          <p className="section-analysis-meta">
            {report.source === 'model' ? `AI 解读 · ${report.model || '模型'}` : '本地统计'}
            {' · '}{report.period}{' · '}
            <time dateTime={report.generatedAt}>{new Date(report.generatedAt).toLocaleString('zh-CN')}</time>
          </p>
          {stale && <p className="form-note" role="status">记录可能已更新，当前展示上次结果。</p>}
          <p>{section === 'career-goal' && <strong>档案状态　</strong>}{report.summary}</p>
          <p className="form-note">{report.limitation}</p>
          <p><strong>{section === 'career-goal' && report.source === 'model' ? 'AI 建议的下一步' : '下一步'}</strong>　{report.nextStep}</p>
          <details>
            <summary>查看统计依据</summary>
            <dl>
              {report.facts.filter(fact => report.evidenceIds.includes(fact.id)).map(fact => (
                <div key={fact.id}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>
              ))}
            </dl>
          </details>
        </div>
      )}
    </section>
  );
}
