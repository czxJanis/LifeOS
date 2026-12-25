import React from 'react';
import { compact } from '../lib/format';

/* ------------------------------------------------------------
   Donut
   ------------------------------------------------------------ */
export function Donut({
  data,
  size = 190,
  thickness = 20,
  center,
}: {
  data: { label: string; value: number; color: string }[];
  size?: number;
  thickness?: number;
  center?: React.ReactNode;
}) {
  const total = data.reduce((acc, d) => acc + Math.max(0, d.value), 0);
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div style={{ width: size, height: size, position: 'relative', flex: `0 0 ${size}px` }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#f3efe8" strokeWidth={thickness} />
        {total > 0 &&
          data.map((d, i) => {
            const len = (Math.max(0, d.value) / total) * c;
            const dash = Math.max(0.5, len - 5);
            const dashOffset = -offset;
            offset += len;
            return (
              <circle
                key={i}
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={d.color}
                strokeWidth={thickness}
                strokeLinecap="round"
                strokeDasharray={`${dash} ${c - dash}`}
                strokeDashoffset={dashOffset}
                transform={`rotate(-90 ${size / 2} ${size / 2})`}
                style={{ transition: 'stroke-dasharray .6s ease' }}
              />
            );
          })}
      </svg>
      {center && (
        <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', textAlign: 'center', pointerEvents: 'none' }}>
          {center}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------
   Grouped bars
   ------------------------------------------------------------ */
export function Bars({
  data,
  height = 220,
  colorA = '#006241',
  colorB = '#00754a',
  labelA = '收入',
  labelB = '支出',
}: {
  data: { label: string; a: number; b: number }[];
  height?: number;
  colorA?: string;
  colorB?: string;
  labelA?: string;
  labelB?: string;
}) {
  const W = 620;
  const H = 240;
  const padL = 42;
  const padR = 8;
  const padT = 14;
  const padB = 32;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const max = Math.max(1, ...data.flatMap((d) => [d.a, d.b]));
  const steps = 4;
  const step = plotW / Math.max(1, data.length);
  const barW = Math.min(24, step * 0.24);
  const gap = 6;

  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} style={{ height }} preserveAspectRatio="none" role="img">
      {Array.from({ length: steps + 1 }).map((_, i) => {
        const y = padT + (plotH / steps) * i;
        return (
          <g key={i}>
            <line x1={padL} x2={W - padR} y1={y} y2={y} stroke="#eeeae2" strokeDasharray={i === steps ? '0' : '3 4'} />
            <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="11" fill="#a8adb2">
              {compact(max - (max / steps) * i)}
            </text>
          </g>
        );
      })}
      {data.map((d, i) => {
        const cx = padL + step * i + step / 2;
        const hA = (d.a / max) * plotH;
        const hB = (d.b / max) * plotH;
        return (
          <g key={i}>
            <rect x={cx - barW - gap / 2} y={padT + plotH - hA} width={barW} height={Math.max(2, hA)} rx={4} fill={colorA} opacity={0.92}>
              <title>{`${labelA} ${Math.round(d.a).toLocaleString('zh-CN')}`}</title>
            </rect>
            <rect x={cx + gap / 2} y={padT + plotH - hB} width={barW} height={Math.max(2, hB)} rx={4} fill={colorB}>
              <title>{`${labelB} ${Math.round(d.b).toLocaleString('zh-CN')}`}</title>
            </rect>
            <text x={cx} y={H - 10} textAnchor="middle" fontSize="11" fill="#83898f">
              {d.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/* ------------------------------------------------------------
   Line / area chart
   ------------------------------------------------------------ */
function smoothPath(points: { x: number; y: number }[]) {
  if (!points.length) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p2.x} ${p2.y}`;
  }
  return d;
}

export function LineChart({
  data,
  height = 200,
  color = '#006241',
  fill = true,
  unit = '',
  yTicks = 3,
  showDots = true,
}: {
  data: { label: string; value: number }[];
  height?: number;
  color?: string;
  fill?: boolean;
  unit?: string;
  yTicks?: number;
  showDots?: boolean;
}) {
  const W = 620;
  const H = 210;
  const padL = 44;
  const padR = 14;
  const padT = 18;
  const padB = 30;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  if (!data.length) return <div className="chart-empty">暂无数据</div>;
  const values = data.map((d) => d.value);
  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  const span = Math.max(0.8, rawMax - rawMin);
  const min = rawMin - span * 0.18;
  const max = rawMax + span * 0.18;
  const points = data.map((d, i) => ({
    x: padL + (plotW / Math.max(1, data.length - 1)) * i,
    y: padT + plotH - ((d.value - min) / (max - min)) * plotH,
  }));
  const line = smoothPath(points);
  const area = `${line} L ${points[points.length - 1].x} ${padT + plotH} L ${points[0].x} ${padT + plotH} Z`;
  const id = `grad-${color.replace('#', '')}`;

  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} style={{ height }} role="img">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.22" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {Array.from({ length: yTicks + 1 }).map((_, i) => {
        const y = padT + (plotH / yTicks) * i;
        const value = max - ((max - min) / yTicks) * i;
        return (
          <g key={i}>
            <line x1={padL} x2={W - padR} y1={y} y2={y} stroke="#eeeae2" strokeDasharray={i === yTicks ? '0' : '3 4'} />
            <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="11" fill="#a8adb2">
              {Math.round(value * 10) / 10}
            </text>
          </g>
        );
      })}
      {fill && <path d={area} fill={`url(#${id})`} />}
      <path d={line} fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" style={{ strokeDasharray: 1600, animation: 'draw .9s ease both', ['--len' as any]: 1600 }} />
      {showDots &&
        points.map((p, i) => (
          <g key={i}>
            <circle cx={p.x} cy={p.y} r="4.6" fill="#fff" stroke={color} strokeWidth="2" />
            <title>{`${data[i].label} · ${data[i].value}${unit}`}</title>
          </g>
        ))}
      {points.map((p, i) => (
        <g key={`l-${i}`}>
          {(data.length <= 8 || i % 2 === 0) && (
            <text x={p.x} y={H - 8} textAnchor="middle" fontSize="11" fill="#83898f">
              {data[i].label}
            </text>
          )}
          {data.length <= 7 && (
            <text x={p.x} y={p.y - 12} textAnchor="middle" fontSize="11" fill="#3d4148" fontWeight="600">
              {data[i].value}
              {unit}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}

/* ------------------------------------------------------------
   Radar
   ------------------------------------------------------------ */
export function Radar({ axes, size = 300 }: { axes: { label: string; score: number }[]; size?: number }) {
  const pad = Math.round(size * 0.17);
  const box = size + pad * 2;
  const cx = box / 2;
  const cy = box / 2 + 2;
  const R = size * 0.31;
  const count = Math.max(3, axes.length);
  const angle = (i: number) => -Math.PI / 2 + (Math.PI * 2 * i) / count;

  const toPoint = (i: number, radius: number) => ({
    x: cx + Math.cos(angle(i)) * radius,
    y: cy + Math.sin(angle(i)) * radius,
  });

  const rings = [0.25, 0.5, 0.75, 1];
  const dataPoints = axes.map((a, i) => {
    const radius = R * (0.18 + 0.82 * (Math.max(0, Math.min(100, a.score)) / 100));
    return toPoint(i, radius);
  });
  const polygon = dataPoints.map((p) => `${p.x},${p.y}`).join(' ');

  return (
    <svg className="chart" viewBox={`0 0 ${box} ${box}`} style={{ width: box, height: box }} role="img">
      {rings.map((ring, i) => {
        const pts = axes.map((_, idx) => {
          const p = toPoint(idx, R * ring);
          return `${p.x},${p.y}`;
        });
        return <polygon key={i} points={pts.join(' ')} fill={i === 3 ? '#ffffff' : 'none'} stroke="#ece7e0" strokeWidth="1" />;
      })}
      {axes.map((_, i) => {
        const p = toPoint(i, R);
        return <line key={i} x1={cx} y1={cy} x2={p.x} y2={p.y} stroke="#ece7e0" strokeWidth="1" />;
      })}
      <polygon points={polygon} fill="rgba(0, 98, 65,0.15)" stroke="#006241" strokeWidth="1.8" strokeLinejoin="round" />
      {dataPoints.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r="3.4" fill="#fff" stroke="#006241" strokeWidth="1.8">
          <title>{`${axes[i].label} · ${axes[i].score} 分`}</title>
        </circle>
      ))}
      {axes.map((a, i) => {
        const p = toPoint(i, R + 34);
        const anchor = p.x < cx - 8 ? 'end' : p.x > cx + 8 ? 'start' : 'middle';
        return (
          <g key={`label-${i}`}>
            <text x={p.x} y={p.y + 3} textAnchor={anchor} fontSize="11" fill="rgba(0, 0, 0, 0.58)" letterSpacing="0.02em">
              {a.label}
            </text>
            <text x={p.x} y={p.y + 16} textAnchor={anchor} fontSize="12" fill="#1e3932" fontWeight="650">
              {a.score}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/* ------------------------------------------------------------
   Heatmap
   ------------------------------------------------------------ */
export function Heatmap({ data, cell = 13, gap = 4 }: { data: { date: string; count: number }[]; cell?: number; gap?: number }) {
  const days = data.slice(-84);
  while (days.length % 7 !== 0 && days.length) days.unshift({ date: '', count: 0 });
  const weekCount = Math.ceil(days.length / 7);
  return (
    <div
      style={{
        display: 'grid',
        gridAutoFlow: 'column',
        gridTemplateRows: `repeat(7, ${cell}px)`,
        gap,
        justifyContent: 'start',
      }}
      role="img"
      aria-label="训练频率热力图"
    >
      {days.map((d, i) => {
        const intensity = Math.min(1, d.count);
        return (
          <div
            key={i}
            title={d.date ? `${d.date} · ${d.count ? `${d.count} 次训练` : '休息'}` : ''}
            style={{
              width: cell,
              height: cell,
              borderRadius: 3.5,
              background: intensity ? `rgba(0, 98, 65, ${0.28 + intensity * 0.62})` : '#edebe9',
              border: d.date === '' ? 'none' : 'none',
            }}
          />
        );
      })}
      <span style={{ display: 'none' }}>{weekCount}</span>
    </div>
  );
}

/* ------------------------------------------------------------
   Sparkline
   ------------------------------------------------------------ */
export function Sparkline({ values, color = '#006241', width = 120, height = 36 }: { values: number[]; color?: string; width?: number; height?: number }) {
  if (!values.length) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(1, max - min);
  const points = values.map((v, i) => ({
    x: (width / Math.max(1, values.length - 1)) * i,
    y: height - 3 - ((v - min) / span) * (height - 8),
  }));
  const d = smoothPath(points);
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ overflow: 'visible' }}>
      <path d={d} fill="none" stroke={color} strokeWidth="1.6" strokeLinecap="round" opacity="0.85" />
      <circle cx={points[points.length - 1].x} cy={points[points.length - 1].y} r="2.6" fill={color} />
    </svg>
  );
}
