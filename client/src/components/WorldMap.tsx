import React from 'react';

interface Geometry {
  id?: string;
  type: string;
  arcs: number[][] | number[][][];
  properties?: { name?: string };
}

interface Topology {
  transform: { scale: [number, number]; translate: [number, number] };
  arcs: number[][][];
  objects: {
    countries?: { geometries: Geometry[] };
    land?: { geometries: Geometry[] };
  };
}

const W = 720;
const TOP = 84;
const BOTTOM = -58;
const H = Math.round((W * (TOP - BOTTOM)) / 360);

/**
 * 彩色政区配色：按国家稳定分配，色相拉开、饱和度适中，
 * 既有旅行地图的辨识度，又不会像纯色块那样刺眼。
 */
const LAND_COLORS = [
  '#8fbf9f',
  '#e0c37e',
  '#9bbfe0',
  '#e2ac8c',
  '#8cc5b9',
  '#d9c77a',
  '#b3b0dd',
  '#dfa1a8',
  '#b5cf8a',
  '#c8bda8',
  '#7fb3cc',
  '#d8b3c8',
];

function hashOf(value: string) {
  let hash = 7;
  for (let i = 0; i < value.length; i += 1) hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  return hash;
}

/** 国家主色：按 id / 名称稳定取色 */
function countryColor(key: string) {
  return LAND_COLORS[hashOf(key) % LAND_COLORS.length];
}

const project = (lng: number, lat: number) => ({
  x: ((lng + 180) / 360) * W,
  y: ((TOP - lat) / (TOP - BOTTOM)) * H,
});

function decodeArcs(topo: Topology) {
  const [sx, sy] = topo.transform.scale;
  const [tx, ty] = topo.transform.translate;
  return topo.arcs.map((arc) => {
    let x = 0;
    let y = 0;
    return arc.map(([dx, dy]) => {
      x += dx;
      y += dy;
      return [x * sx + tx, y * sy + ty] as [number, number];
    });
  });
}

function ringPath(arcs: [number, number][][], indexes: number[]) {
  const pts: [number, number][] = [];
  for (const raw of indexes) {
    const idx = raw < 0 ? ~raw : raw;
    let seg = arcs[idx] || [];
    if (raw < 0) seg = [...seg].reverse();
    if (pts.length) seg = seg.slice(1);
    pts.push(...seg);
  }
  if (pts.length < 3) return '';
  return `M${pts
    .map(([lng, lat]) => {
      const p = project(lng, lat);
      return `${p.x.toFixed(1)} ${Math.max(-20, Math.min(H + 20, p.y)).toFixed(1)}`;
    })
    .join(' L')}Z`;
}

function polygonPaths(arcs: [number, number][][], polygon: number[][]) {
  return polygon.map((ring) => ringPath(arcs, ring)).filter(Boolean);
}

interface Shape {
  d: string;
  fill: string;
  stroke: string;
  width: number;
}

function buildPaths(topo: Topology) {
  const arcs = decodeArcs(topo);
  const countries = topo.objects.countries?.geometries;
  const shapes: Shape[] = [];

  if (countries?.length) {
    countries.forEach((geo, index) => {
      const key = String(geo.id || geo.properties?.name || index);
      const polygons: number[][][] = geo.type === 'Polygon' ? [geo.arcs as number[][]] : (geo.arcs as number[][][]);
      const fill = countryColor(key);
      polygons.forEach((polygon) => {
        polygonPaths(arcs, polygon).forEach((d, ri) => {
          // 每个多边形的第 0 环是外轮廓，其余环是湖泊等内洞
          const isHole = ri > 0;
          shapes.push({ d, fill: isHole ? '#d9ebf5' : fill, stroke: isHole ? '#cfe2ee' : '#ffffff', width: isHole ? 0.4 : 0.6 });
        });
      });
    });
    return shapes;
  }

  for (const geo of topo.objects.land?.geometries || []) {
    const polygons: number[][][] = geo.type === 'Polygon' ? [geo.arcs as number[][]] : (geo.arcs as number[][][]);
    polygons.forEach((polygon) => {
      polygonPaths(arcs, polygon).forEach((d) => shapes.push({ d, fill: '#a9c98f', stroke: '#ffffff', width: 0.6 }));
    });
  }
  return shapes;
}

export interface MapPoint {
  id: string;
  title: string;
  place: string;
  region: string;
  lat: number;
  lng: number;
  date: string;
  cover: string | null;
}

export function WorldMap({ points, onSelect }: { points: MapPoint[]; onSelect?: (point: MapPoint) => void }) {
  const [shapes, setShapes] = React.useState<Shape[]>([]);
  const [failed, setFailed] = React.useState(false);
  const [hover, setHover] = React.useState<string | null>(null);

  React.useEffect(() => {
    let alive = true;
    const load = async () => {
      for (const url of ['/world-countries-50m.json?v=2', '/world-land-110m.json?v=2']) {
        try {
          const res = await fetch(url);
          if (!res.ok) continue;
          const topo: Topology = await res.json();
          if (alive) setShapes(buildPaths(topo));
          return;
        } catch {
          /* 尝试下一份数据 */
        }
      }
      if (alive) setFailed(true);
    };
    load();
    return () => {
      alive = false;
    };
  }, []);

  const active = points.find((p) => p.id === hover);

  return (
    <div className="world-map">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="彩色世界旅行地图">
        <defs>
          {/* 海洋：从浅到深的垂直渐变，模拟真实海深 */}
          <linearGradient id="oceanGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#a8cfe4" />
            <stop offset="30%" stopColor="#8fbfdd" />
            <stop offset="70%" stopColor="#6fa9d0" />
            <stop offset="100%" stopColor="#5b97c4" />
          </linearGradient>
          <radialGradient id="oceanGlow" cx="24%" cy="18%" r="70%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="pointGlow">
            <stop offset="0%" stopColor="#00754a" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#00754a" stopOpacity="0" />
          </radialGradient>
          <filter id="landShadow" x="-6%" y="-6%" width="112%" height="116%">
            <feDropShadow dx="0" dy="1.6" stdDeviation="1.8" floodColor="#2c4a63" floodOpacity="0.28" />
          </filter>
        </defs>

        <rect width={W} height={H} fill="url(#oceanGrad)" />
        <rect width={W} height={H} fill="url(#oceanGlow)" />

        {/* 经纬网：赤道实线，其余虚线 */}
        {[-30, 0, 30, 60].map((lat) => {
          const y = project(0, lat).y;
          return (
            <line
              key={lat}
              x1={0}
              x2={W}
              y1={y}
              y2={y}
              stroke={lat === 0 ? '#ffffff' : '#dcebf5'}
              strokeOpacity={lat === 0 ? 0.85 : 0.5}
              strokeWidth={lat === 0 ? 1 : 0.6}
              strokeDasharray={lat === 0 ? '0' : '3 5'}
            />
          );
        })}
        {[-120, -60, 0, 60, 120].map((lng) => {
          const x = project(lng, 0).x;
          return <line key={lng} x1={x} x2={x} y1={0} y2={H} stroke="#dcebf5" strokeOpacity="0.5" strokeWidth="0.6" strokeDasharray="3 5" />;
        })}

        {failed ? (
          <text x={W / 2} y={H / 2} textAnchor="middle" fontSize="12" fill="#e8f2f8">地图数据加载失败</text>
        ) : shapes.length === 0 ? (
          <text x={W / 2} y={H / 2} textAnchor="middle" fontSize="12" fill="#e8f2f8">正在绘制世界…</text>
        ) : (
          <g filter="url(#landShadow)">
            {shapes.map((shape, i) => (
              <path key={i} d={shape.d} fill={shape.fill} stroke={shape.stroke} strokeWidth={shape.width} strokeLinejoin="round" />
            ))}
          </g>
        )}

        {points.map((point) => {
          const p = project(point.lng, point.lat);
          const isHover = hover === point.id;
          return (
            <g
              key={point.id}
              transform={`translate(${p.x} ${p.y})`}
              style={{ cursor: onSelect ? 'pointer' : 'default' }}
              onMouseEnter={() => setHover(point.id)}
              onMouseLeave={() => setHover(null)}
              onClick={() => onSelect?.(point)}
            >
              <title>{`${point.place || point.title}${point.date ? ` · ${point.date}` : ''}`}</title>
              {isHover && <circle r="14" fill="url(#pointGlow)" />}
              <circle className="map-pulse" r="7" fill="none" stroke="#ffd98a" strokeWidth="1.2" />
              <circle r={isHover ? 6.2 : 4.8} fill="#c82014" stroke="#fff" strokeWidth="1.8" />
              <circle r="1.6" fill="#fff7ea" />
            </g>
          );
        })}
      </svg>
      {active && (
        <div
          className="map-tip"
          style={{
            left: `${(project(active.lng, active.lat).x / W) * 100}%`,
            top: `${(project(active.lng, active.lat).y / H) * 100}%`,
          }}
        >
          <strong>{active.place || active.title}</strong>
          <span>{active.date}</span>
        </div>
      )}
      <div className="map-legend">
        <span><i /> 旅行坐标</span>
        <span>彩色政区 · 离线地图</span>
      </div>
    </div>
  );
}
