#!/usr/bin/env node
// 形变基准标定：测量内置网格在胸 / 腰 / 臀带位的躯干围度，输出 client/src/lib/body-morph.ts 用的 MORPH_BANDS 基准值。
//
// 方法（女性原基准 91/71/91 即由此复现，脚本会先自校验）：
//   1. 取带位 ±0.01 的顶点窗口；
//   2. 沿 x 建直方图（箱宽 4mm），按空隙 ≥1cm 分簇，取含 x=0 的躯干簇——剔除贴身手臂 / 手；
//      若手臂与躯干在 x 投影上相连（男性胸带位），改用逐箱 z 跨度过滤：
//      手臂截面深度显著小于躯干，保留 z 跨度 ≥0.6×最大值的连续段；
//   3. 躯干簇 bbox 的宽 × 深代入 Ramanujan 椭圆周长，按参考身高换算 cm（女 167 / 男 175）。
//
// 用法：node scripts/measure-body-bands.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function parseBin(file) {
  const b = fs.readFileSync(file);
  const vc = b.readUInt32LE(8);
  const pos = new Float32Array(vc * 3);
  for (let i = 0; i < vc * 3; i += 1) pos[i] = b.readInt16LE(16 + i * 2) / 32767;
  return { vc, pos };
}

function ramanujan(w, d, heightCm) {
  const a = (w * heightCm) / 2;
  const b = (d * heightCm) / 2;
  return Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
}

/** x 直方图分簇（空隙 ≥ gap 合并），返回含 x=0 的躯干簇 bbox。 */
function torsoByCluster(pos, vc, y0, win, bin = 0.004, gap = 0.01) {
  const lo = -0.22;
  const n = Math.round(0.44 / bin);
  const bins = Array.from({ length: n }, () => ({ c: 0, xmin: Infinity, xmax: -Infinity }));
  for (let i = 0; i < vc; i += 1) {
    const y = pos[i * 3 + 1];
    if (y < y0 - win || y > y0 + win) continue;
    const x = pos[i * 3];
    const k = Math.min(n - 1, Math.max(0, Math.floor((x - lo) / bin)));
    bins[k].c += 1;
    if (x < bins[k].xmin) bins[k].xmin = x;
    if (x > bins[k].xmax) bins[k].xmax = x;
  }
  const gapBins = Math.ceil(gap / bin);
  const segs = [];
  let start = -1;
  let last = -1;
  for (let k = 0; k < n; k += 1) {
    if (!bins[k].c) continue;
    if (start < 0) { start = k; last = k; continue; }
    if (k - last > gapBins) { segs.push([start, last]); start = k; }
    last = k;
  }
  if (start >= 0) segs.push([start, last]);
  const center = Math.floor((0 - lo) / bin);
  const seg = segs.find(([a, b]) => center >= a && center <= b);
  if (!seg) return null;
  let xmin = Infinity;
  let xmax = -Infinity;
  for (let k = seg[0]; k <= seg[1]; k += 1) {
    if (!bins[k].c) continue;
    if (bins[k].xmin < xmin) xmin = bins[k].xmin;
    if (bins[k].xmax > xmax) xmax = bins[k].xmax;
  }
  return { xmin, xmax };
}

/** 逐箱 z 跨度过滤（tau × 最大值），返回含 x=0 的连续段 bbox——用于手臂与躯干投影相连的带位。 */
function torsoByZSpan(pos, vc, y0, win, tauFrac = 0.6, bin = 0.004) {
  const lo = -0.22;
  const n = Math.round(0.44 / bin);
  const zmin = Array.from({ length: n }, () => Infinity);
  const zmax = Array.from({ length: n }, () => -Infinity);
  const cnt = Array.from({ length: n }, () => 0);
  for (let i = 0; i < vc; i += 1) {
    const y = pos[i * 3 + 1];
    if (y < y0 - win || y > y0 + win) continue;
    const k = Math.min(n - 1, Math.max(0, Math.floor((pos[i * 3] - lo) / bin)));
    cnt[k] += 1;
    if (pos[i * 3 + 2] < zmin[k]) zmin[k] = pos[i * 3 + 2];
    if (pos[i * 3 + 2] > zmax[k]) zmax[k] = pos[i * 3 + 2];
  }
  const zs = Array.from({ length: n }, () => 0);
  let maxZ = 0;
  for (let k = 0; k < n; k += 1) {
    if (!cnt[k]) continue;
    let a = zmin[k];
    let b = zmax[k];
    for (const j of [k - 1, k + 1]) {
      if (j < 0 || j >= n || !cnt[j]) continue;
      if (zmin[j] < a) a = zmin[j];
      if (zmax[j] > b) b = zmax[j];
    }
    zs[k] = b - a;
    if (zs[k] > maxZ) maxZ = zs[k];
  }
  const tau = tauFrac * maxZ;
  const center = Math.floor((0 - lo) / bin);
  if (!(zs[center] >= tau)) return null;
  let l = center;
  let r = center;
  while (l > 0 && zs[l - 1] >= tau) l -= 1;
  while (r < n - 1 && zs[r + 1] >= tau) r += 1;
  return { xmin: lo + l * bin, xmax: lo + (r + 1) * bin };
}

/** 带位截面的躯干 bbox + 深度（z 全窗口，躯干簇内）。 */
function measure(pos, vc, y0, torso, win) {
  let zmin = Infinity;
  let zmax = -Infinity;
  for (let i = 0; i < vc; i += 1) {
    const y = pos[i * 3 + 1];
    if (y < y0 - win || y > y0 + win) continue;
    const x = pos[i * 3];
    if (x < torso.xmin || x > torso.xmax) continue;
    const z = pos[i * 3 + 2];
    if (z < zmin) zmin = z;
    if (z > zmax) zmax = z;
  }
  return { w: torso.xmax - torso.xmin, d: zmax - zmin };
}

// [网格, 参考身高, 带位, 方法, body-morph.ts 中的基准值]
const BANDS = [
  ['body.bin', 167, 'bust', 0.735, 'cluster', 91],
  ['body.bin', 167, 'waist', 0.67, 'cluster', 71],
  ['body.bin', 167, 'hip', 0.505, 'cluster', 91],
  ['male-body.bin', 175, 'bust', 0.74, 'zspan', 94],
  ['male-body.bin', 175, 'waist', 0.65, 'cluster', 73],
  ['male-body.bin', 175, 'hip', 0.51, 'cluster', 103],
];

const meshes = new Map();
let failed = false;
for (const [file, height, key, y0, method, baseline] of BANDS) {
  if (!meshes.has(file)) meshes.set(file, parseBin(path.join(ROOT, 'client/public/models', file)));
  const { pos, vc } = meshes.get(file);
  const torso = method === 'zspan' ? torsoByZSpan(pos, vc, y0, 0.01) : torsoByCluster(pos, vc, y0, 0.01);
  if (!torso) { console.error(`${file} ${key}: 躯干隔离失败`); failed = true; continue; }
  const { w, d } = measure(pos, vc, y0, torso, 0.01);
  const cm = ramanujan(w, d, height);
  const rounded = Math.round(cm);
  const ok = Math.abs(rounded - baseline) <= 1;
  if (!ok) failed = true;
  console.log(
    `${file} ${key.padEnd(5)} y=${y0} 方法=${method === 'zspan' ? 'z跨度' : '簇分离'} `
    + `w=${w.toFixed(3)} d=${d.toFixed(3)} → ${cm.toFixed(1)}cm（基准 ${baseline} ${ok ? '✓' : '✗'}）`,
  );
}
process.exitCode = failed ? 1 : 0;
