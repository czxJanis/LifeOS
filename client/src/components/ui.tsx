import { createPortal } from 'react-dom';
import React from 'react';

type IconName =
  | 'grid'
  | 'wallet'
  | 'body'
  | 'palette'
  | 'spark'
  | 'plus'
  | 'edit'
  | 'trash'
  | 'close'
  | 'send'
  | 'settings'
  | 'check'
  | 'arrow'
  | 'chart'
  | 'clock'
  | 'dumbbell'
  | 'camera'
  | 'chevron'
  | 'dots'
  | 'book'
  | 'lock'
  | 'briefcase'
  | 'idcard'
  | 'film'
  | 'plane'
  | 'globe'
  | 'gamepad'
  | 'pin'
  | 'star'
  | 'eye'
  | 'eyeoff'
  | 'download'
  | 'upload'
  | 'target'
  | 'users'
  | 'user'
  | 'heart';

const PATHS: Record<IconName, React.ReactNode> = {
  grid: (
    <>
      <rect x="3.5" y="3.5" width="7" height="7" rx="2" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="2" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="2" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="2" />
    </>
  ),
  wallet: (
    <>
      <rect x="3" y="6" width="18" height="13" rx="3" />
      <path d="M3 9.5h12.5a2 2 0 0 1 0 4H3" />
      <circle cx="16.5" cy="13.5" r="0.9" />
    </>
  ),
  body: (
    <>
      <circle cx="12" cy="4.6" r="2.3" />
      <path d="M12 7.6v7.2" />
      <path d="M7 10.4l5 2 5-2" />
      <path d="M12 14.8l-2.6 6.4M12 14.8l2.6 6.4" />
    </>
  ),
  palette: (
    <>
      <path d="M12 3.2a8.8 8.8 0 1 0 0 17.6c1.4 0 2-.9 2-2 0-1.4 1.2-2 2.5-2h1.4c2 0 3.3-1.6 3.3-3.8A9 9 0 0 0 12 3.2Z" />
      <circle cx="8" cy="9" r="0.9" />
      <circle cx="12" cy="7" r="0.9" />
      <circle cx="16" cy="9" r="0.9" />
    </>
  ),
  spark: (
    <>
      <path d="M12 3.4l2 5.2 5.2 2-5.2 2-2 5.2-2-5.2-5.2-2 5.2-2Z" />
      <path d="M18.6 16.4l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8Z" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  edit: (
    <>
      <path d="M4.5 19.5l3.8-.8L19 8a2 2 0 0 0 0-2.8l-.4-.4a2 2 0 0 0-2.8 0L5 15.7Z" />
      <path d="M14.5 6.5l3 3" />
    </>
  ),
  trash: (
    <>
      <path d="M4 7h16M9.5 7V4.8h5V7M6.5 7l.8 12.2h9.4L17.5 7" />
      <path d="M10 11v4.6M14 11v4.6" />
    </>
  ),
  close: <path d="M6 6l12 12M18 6L6 18" />,
  send: (
    <>
      <path d="M4.2 11.4L20 4l-6.8 16-2.2-6.2Z" />
      <path d="M11 13.8L20 4" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3.1" />
      <path d="M4.5 13.4v-2.8l2-1.5-.3-2.4 2.4-1.4 1.8 1.2 2.9-1 1.5 1.9 2.3.4.4 2.8-1.4 1.6.3 2.4-2.3 1.4" />
    </>
  ),
  check: <path d="M5 12.5l4.4 4.4L19 7" />,
  arrow: <path d="M5 12h13M13 6.5l5.5 5.5-5.5 5.5" />,
  chart: (
    <>
      <path d="M4 19V5M4 19h16" />
      <path d="M8.2 15.5v-3.6M12.6 15.5V8.6M17 15.5v-5.9" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.3" />
      <path d="M12 7.4V12l3.2 1.9" />
    </>
  ),
  dumbbell: (
    <>
      <path d="M6.5 8.5v7M17.5 8.5v7M3.5 10.5v3M20.5 10.5v3M6.5 12h11" />
    </>
  ),
  camera: (
    <>
      <rect x="3.4" y="7" width="17.2" height="12" rx="3" />
      <circle cx="12" cy="13" r="3.2" />
      <path d="M8.6 7l1.2-2.2h4.4L15.4 7" />
    </>
  ),
  chevron: <path d="M9 6l6 6-6 6" />,
  dots: (
    <>
      <circle cx="6" cy="12" r="1.1" />
      <circle cx="12" cy="12" r="1.1" />
      <circle cx="18" cy="12" r="1.1" />
    </>
  ),
  book: (
    <>
      <path d="M4.5 5.5A2.5 2.5 0 0 1 7 3h12v15H7a2.5 2.5 0 0 0-2.5 2.5Z" />
      <path d="M7 18h12" />
    </>
  ),
  lock: (
    <>
      <rect x="4.5" y="10" width="15" height="10" rx="3" />
      <path d="M8 10V7.5a4 4 0 0 1 8 0V10" />
      <circle cx="12" cy="15" r="1.2" />
    </>
  ),
  briefcase: (
    <>
      <rect x="3.2" y="7.4" width="17.6" height="12" rx="3" />
      <path d="M8.6 7.4V5.6a1.8 1.8 0 0 1 1.8-1.8h3.2a1.8 1.8 0 0 1 1.8 1.8v1.8" />
      <path d="M3.2 12.4h17.6" />
    </>
  ),
  idcard: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="3" />
      <circle cx="8.6" cy="11" r="2.1" />
      <path d="M5.6 16c.5-1.6 1.7-2.4 3-2.4s2.5.8 3 2.4" />
      <path d="M14 10h4M14 13.2h4" />
    </>
  ),
  film: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.6" />
      <path d="M7.6 4.5v15M16.4 4.5v15" />
      <path d="M3.5 9.2h4.1M3.5 12h4.1M3.5 14.8h4.1M16.4 9.2h4.1M16.4 12h4.1M16.4 14.8h4.1" />
    </>
  ),
  plane: (
    <>
      <path d="M21 5.5L3.6 12.2l6.6 1.7 1.7 6.6Z" />
      <path d="M21 5.5L10.2 13.9" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17" />
      <path d="M12 3.5c2.2 2.3 3.3 5.3 3.3 8.5s-1.1 6.2-3.3 8.5c-2.2-2.3-3.3-5.3-3.3-8.5s1.1-6.2 3.3-8.5Z" />
    </>
  ),
  gamepad: (
    <>
      <path d="M7.2 8h9.6a4.2 4.2 0 0 1 4.1 3.4l.7 4a2.6 2.6 0 0 1-4.6 2L15 15.6h-6l-2 1.8a2.6 2.6 0 0 1-4.6-2l.7-4A4.2 4.2 0 0 1 7.2 8Z" />
      <path d="M7.6 11v3M6.1 12.5h3" />
      <circle cx="16" cy="12" r="1" />
      <circle cx="17.6" cy="13.6" r="1" />
    </>
  ),
  pin: (
    <>
      <path d="M12 21s6.4-5.6 6.4-11a6.4 6.4 0 0 0-12.8 0C5.6 15.4 12 21 12 21Z" />
      <circle cx="12" cy="9.6" r="2.4" />
    </>
  ),
  star: (
    <path d="M12 3.8l2.5 5.1 5.6.8-4 4 .9 5.6-5-2.7-5 2.7.9-5.6-4-4 5.6-.8Z" />
  ),
  eye: (
    <>
      <path d="M2.8 12s3.4-6.2 9.2-6.2 9.2 6.2 9.2 6.2-3.4 6.2-9.2 6.2S2.8 12 2.8 12Z" />
      <circle cx="12" cy="12" r="2.7" />
    </>
  ),
  eyeoff: (
    <>
      <path d="M4 12s3-6.2 8-6.2c1.6 0 3 .5 4.3 1.2M20 12s-3 6.2-8 6.2c-1.6 0-3-.5-4.3-1.2" />
      <path d="M4.5 4.5l15 15" />
    </>
  ),
  download: (
    <>
      <path d="M12 4v10.5M7.8 10.4L12 14.6 16.2 10.4" />
      <path d="M4.5 17.5v1.2a1.8 1.8 0 0 0 1.8 1.8h11.4a1.8 1.8 0 0 0 1.8-1.8v-1.2" />
    </>
  ),
  upload: (
    <>
      <path d="M12 15V4.5M7.8 8.6L12 4.4 16.2 8.6" />
      <path d="M4.5 17.5v1.2a1.8 1.8 0 0 0 1.8 1.8h11.4a1.8 1.8 0 0 0 1.8-1.8v-1.2" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="4.2" />
      <circle cx="12" cy="12" r="1" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3.5 19.5c.7-3.2 2.8-4.8 5.5-4.8s4.8 1.6 5.5 4.8" />
      <circle cx="16.8" cy="9.2" r="2.4" />
      <path d="M16.4 14.9c2.2.3 3.7 1.7 4.1 4.1" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="3.4" />
      <path d="M5 20c.8-3.6 3.4-5.5 7-5.5s6.2 1.9 7 5.5" />
    </>
  ),
  heart: (
    <path d="M12 20.5S4 15.2 4 9.8A4.4 4.4 0 0 1 8.4 5.4c1.5 0 2.8.8 3.6 2 .8-1.2 2.1-2 3.6-2A4.4 4.4 0 0 1 20 9.8c0 5.4-8 10.7-8 10.7Z" />
  ),
};

export function Icon({ name, size = 18, strokeWidth = 1.55, className }: { name: IconName; size?: number; strokeWidth?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}

/* ------------------------------------------------------------ */

export function SectionHead({ title, action }: { title: string; action?: React.ReactNode }) {
  return (
    <div className="section-head">
      <h2>{title}</h2>
      {action}
    </div>
  );
}

export function Tag({ tone = 'plain', children }: { tone?: 'plain' | 'emerald' | 'gold' | 'rose' | 'blue' | 'violet' | 'line'; children: React.ReactNode }) {
  return <span className={`tag ${tone === 'plain' ? '' : tone}`}>{children}</span>;
}

export function Empty({ title, hint, action }: { title: string; hint?: string; action?: React.ReactNode }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      {hint && <span>{hint}</span>}
      {action}
    </div>
  );
}

export function Modal({
  open,
  title,
  sub,
  onClose,
  children,
  footer,
  width,
}: {
  open: boolean;
  title: string;
  sub?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  width?: number;
}) {
  const titleId = React.useId();
  React.useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handler);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handler);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  if (!open) return null;
  return createPortal(
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={width ? { width: `min(${width}px, 100%)` } : undefined} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="modal-head">
          <div>
            <div className="modal-title" id={titleId}>{title}</div>
            {sub && <div className="modal-sub">{sub}</div>}
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="关闭">
            <Icon name="close" size={17} />
          </button>
        </div>
        {children}
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function ScoreRing({ score, label = '综合' }: { score: number; label?: string }) {
  const size = 96;
  const stroke = 5;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const value = Math.max(0, Math.min(100, score));
  return (
    <div className="score-ring">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#eeeae2" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="url(#ringGrad)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${(value / 100) * c} ${c}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
        <defs>
          <linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#006241" />
            <stop offset="100%" stopColor="#00754a" />
          </linearGradient>
        </defs>
      </svg>
      <div className="num">
        <div>
          {Math.round(value)}
          <small>{label}</small>
        </div>
      </div>
    </div>
  );
}

export function Track({ value, tone = 'emerald', thin = false }: { value: number; tone?: 'emerald' | 'gold' | 'rose'; thin?: boolean }) {
  const pct = Math.max(0, Math.min(100, value * 100));
  return (
    <div className={`track ${tone === 'emerald' ? '' : tone} ${thin ? 'thin' : ''}`}>
      <i style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Loading({ label = '正在读取数据' }: { label?: string }) {
  return (
    <div className="empty">
      <div className="typing">
        <i /><i /><i />
      </div>
      <span>{label}</span>
    </div>
  );
}

export function Toaster() {
  const [items, setItems] = React.useState<{ id: number; message: string; kind: string }[]>([]);
  React.useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent).detail as { message: string; kind: string };
      const id = Date.now() + Math.random();
      setItems((prev) => [...prev, { id, ...detail }]);
      setTimeout(() => setItems((prev) => prev.filter((x) => x.id !== id)), 3200);
    };
    window.addEventListener('lifeos:toast', handler);
    return () => window.removeEventListener('lifeos:toast', handler);
  }, []);
  if (!items.length) return null;
  return (
    <div className="toasts">
      {items.map((item) => (
        <div key={item.id} className={`toast ${item.kind === 'error' ? 'error' : ''}`}>
          <Icon name={item.kind === 'error' ? 'close' : 'check'} size={14} />
          <span>{item.message}</span>
        </div>
      ))}
    </div>
  );
}
