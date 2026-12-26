import type { BodyDimensions } from './body-mesh';

// 形变基准：网格自身在该高度的实测围度（椭圆近似，按归一化身高换算成 cm）。
// 缩放系数 = 用户围度 / 模型围度，因此填多少，模型该处的围度就是多少。
// 该模型是单臂垂落、单臂抬起的不对称姿势，身体质心偏离 x=0，必须绕逐层实测中心缩放。
type MorphBand = readonly [number, 'bust' | 'waist' | 'hip', number, number, number];

// 女性基准：网格在参考身高 167cm 下的胸 / 腰 / 臀实测围度
const FEMALE_BANDS: readonly MorphBand[] = [
  [0.735, 'bust', 91, 0.028, 0.048],
  [0.67, 'waist', 71, 0.044, 0.044],
  [0.505, 'hip', 91, 0.044, 0.044],
];

// 男性基准：男性网格在参考身高 175cm 下的实测围度（带位取躯干截面，
// 剔除贴身手臂 / 手部顶点；复现与标定见 scripts/measure-body-bands.mjs）
const MALE_BANDS: readonly MorphBand[] = [
  [0.74, 'bust', 94, 0.03, 0.05],
  [0.65, 'waist', 73, 0.045, 0.045],
  [0.51, 'hip', 103, 0.045, 0.045],
];

/** 按性别取形变基准；未指定默认女性（与历史行为一致）。 */
export function morphBands(gender?: string): readonly MorphBand[] {
  return gender === 'male' ? MALE_BANDS : FEMALE_BANDS;
}

const CENTER_LEVELS = 256;

/** 逐高度层求模型自身中心（包围盒中点）。形变必须绕它缩放，绕 x=0 会把身体拉偏。 */
export function buildCenters(base: Float32Array): Float32Array {
  const minX = new Float32Array(CENTER_LEVELS).fill(Infinity);
  const maxX = new Float32Array(CENTER_LEVELS).fill(-Infinity);
  const minZ = new Float32Array(CENTER_LEVELS).fill(Infinity);
  const maxZ = new Float32Array(CENTER_LEVELS).fill(-Infinity);
  for (let i = 0; i < base.length; i += 3) {
    const level = Math.min(CENTER_LEVELS - 1, Math.max(0, Math.floor(base[i + 1] * CENTER_LEVELS)));
    if (base[i] < minX[level]) minX[level] = base[i];
    if (base[i] > maxX[level]) maxX[level] = base[i];
    if (base[i + 2] < minZ[level]) minZ[level] = base[i + 2];
    if (base[i + 2] > maxZ[level]) maxZ[level] = base[i + 2];
  }
  const centers = new Float32Array(CENTER_LEVELS * 2);
  let lastX = 0, lastZ = 0;
  for (let l = 0; l < CENTER_LEVELS; l++) {
    if (Number.isFinite(minX[l])) { lastX = (minX[l] + maxX[l]) / 2; lastZ = (minZ[l] + maxZ[l]) / 2; }
    centers[l * 2] = lastX;
    centers[l * 2 + 1] = lastZ;
  }
  return centers;
}

/** 按用户三围对网格做横向形变，结果写入 outPos，并按形变后几何重算顶点法线写入 outNor。
 * gender 选择形变基准（'male' 用男性网格实测值，其余走女性基准）。 */
export function applyDimensions(
  base: Float32Array, indices: Uint16Array, dims: BodyDimensions, centers: Float32Array,
  outPos: Float32Array, outNor: Float32Array, gender?: string,
) {
  const bands = morphBands(gender);
  const ratios = bands.map(([, key, base2]) =>
    Math.min(1.8, Math.max(0.5, (dims[key] || base2) / base2)));
  for (let i = 0; i < base.length; i += 3) {
    const y = base[i + 1];
    let s = 1;
    for (let b = 0; b < 3; b++) {
      const dy = y - bands[b][0];
      const sigma = dy > 0 ? bands[b][3] : bands[b][4];
      const d = dy / sigma;
      s += (ratios[b] - 1) * Math.exp(-d * d);
    }
    const level = Math.min(CENTER_LEVELS - 1, Math.max(0, Math.floor(y * CENTER_LEVELS)));
    const cx = centers[level * 2];
    const cz = centers[level * 2 + 1];
    outPos[i] = cx + (base[i] - cx) * s;
    outPos[i + 1] = y;
    outPos[i + 2] = cz + (base[i + 2] - cz) * s;
  }
  outNor.fill(0);
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t] * 3, b = indices[t + 1] * 3, c = indices[t + 2] * 3;
    const ux = outPos[b] - outPos[a], uy = outPos[b + 1] - outPos[a + 1], uz = outPos[b + 2] - outPos[a + 2];
    const vx = outPos[c] - outPos[a], vy = outPos[c + 1] - outPos[a + 1], vz = outPos[c + 2] - outPos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const o of [a, b, c]) { outNor[o] += nx; outNor[o + 1] += ny; outNor[o + 2] += nz; }
  }
  for (let i = 0; i < outNor.length; i += 3) {
    const l = Math.hypot(outNor[i], outNor[i + 1], outNor[i + 2]) || 1;
    outNor[i] /= l; outNor[i + 1] /= l; outNor[i + 2] /= l;
  }
}
