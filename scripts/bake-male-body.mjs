// 一次性工具：把男性内置 GLB 烘培成 LifeOS BODY v3 .bin（顶点色来自 baseColor 贴图）。
// 归一化（0–1 身高、水平居中）与 client/src/lib/body-mesh.ts 的 parseGlbBodyMesh 保持一致，
// 量化与 parseBodyMesh 读取一致：位置 Int16/32767、法线 Int8/127、顶点色 Uint8、索引 Uint16。
// 用法：node scripts/bake-male-body.mjs --glb <input.glb> [--jpeg-js <dir>] [--out <male-body.bin>] [--preview <dir>]
// jpeg-js 需在运行环境中可用（纯 JS，无依赖），例如根目录临时安装：npm i --no-save jpeg-js。
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

function arg(name, fallback = undefined) {
  const at = process.argv.indexOf(name);
  return at >= 0 && at + 1 < process.argv.length ? process.argv[at + 1] : fallback;
}
const glbPath = arg('--glb');
if (!glbPath || !fs.existsSync(glbPath)) {
  console.error('缺少 --glb <input.glb>（源 GLB 路径）');
  process.exit(1);
}
const outPath = arg('--out', 'client/public/models/male-body.bin');
const previewDir = arg('--preview', null);
const jpegJsDir = arg('--jpeg-js', null);

let image;
if (jpegJsDir) image = require(path.resolve(jpegJsDir));
else {
  try {
    image = require('jpeg-js');
  } catch {
    console.error('找不到 jpeg-js：请临时安装 npm i --no-save jpeg-js 或 --jpeg-js <dir> 指定目录');
    process.exit(1);
  }
}

// ---- 1. 解析 GLB ----
const buffer = fs.readFileSync(glbPath);
let gltf = null, binOffset = -1, offset = 12;
while (offset + 8 <= buffer.length) {
  const len = buffer.readUInt32LE(offset);
  const type = buffer.readUInt32LE(offset + 4);
  const start = offset + 8;
  if (type === 0x4e4f534a) gltf = JSON.parse(buffer.toString('utf8', start, start + len));
  else if (type === 0x004e4942) binOffset = start;
  offset = start + len;
}
if (!gltf || binOffset < 0) {
  console.error('无效的 GLB');
  process.exit(1);
}

const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const TYPES = {
  5120: { bytes: 1, read: (v, o) => v.getInt8(o) },
  5121: { bytes: 1, read: (v, o) => v.getUint8(o) },
  5122: { bytes: 2, read: (v, o) => v.getInt16(o, true) },
  5123: { bytes: 2, read: (v, o) => v.getUint16(o, true) },
  5125: { bytes: 4, read: (v, o) => v.getUint32(o, true) },
  5126: { bytes: 4, read: (v, o) => v.getFloat32(o, true) },
};
const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
function readAccessor(index) {
  const acc = gltf.accessors[index];
  const bv = gltf.bufferViews[acc.bufferView];
  const base = binOffset + (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const components = COMPONENTS[acc.type];
  const codec = TYPES[acc.componentType];
  const stride = bv.byteStride || codec.bytes * components;
  const out = new Float32Array(acc.count * components);
  for (let i = 0; i < acc.count; i++) {
    const row = base + i * stride;
    for (let c = 0; c < components; c++) out[i * components + c] = codec.read(view, row + c * codec.bytes);
  }
  return out;
}

const primitive = gltf.meshes.flatMap((m) => m.primitives || []).find((p) => p.attributes?.POSITION !== undefined);
if (!primitive) { console.error('没有 POSITION 网格'); process.exit(1); }
const rawPos = readAccessor(primitive.attributes.POSITION);
const rawNor = primitive.attributes.NORMAL !== undefined ? readAccessor(primitive.attributes.NORMAL) : null;
const rawUv = primitive.attributes.TEXCOORD_0 !== undefined ? readAccessor(primitive.attributes.TEXCOORD_0) : null;
if (process.env.DEBUG_BAKE) {
  console.log('rawPos[0..8]:', Array.from(rawPos.slice(0, 9)).map((x) => x.toFixed(4)).join(' '));
  console.log('rawUv[0..8]:', Array.from(rawUv.slice(0, 9)).map((x) => x.toFixed(4)).join(' '));
}
const count = rawPos.length / 3;
if (count > 65535) { console.error('顶点数超过 65535：' + count); process.exit(1); }
let indices;
if (primitive.indices !== undefined) {
  const rawIdx = readAccessor(primitive.indices);
  indices = new Uint16Array(rawIdx.length);
  for (let i = 0; i < rawIdx.length; i++) indices[i] = rawIdx[i];
} else {
  indices = new Uint16Array(count);
  for (let i = 0; i < count; i++) indices[i] = i;
}

// ---- 2. baseColor 贴图（材质 0 → baseColorTexture → images[0]）----
const material = gltf.materials?.[primitive.material || 0];
const texIndex = material?.pbrMetallicRoughness?.baseColorTexture?.index;
const source = texIndex !== undefined ? gltf.textures[texIndex]?.source : 0;
const imgFile = gltf.images[source];
if (!imgFile || !/jpeg/.test(imgFile.mimeType || '')) { console.error('缺少 JPEG baseColor 贴图'); process.exit(1); }
const imgBv = gltf.bufferViews[imgFile.bufferView];
const jpegBytes = buffer.subarray(binOffset + imgBv.byteOffset, binOffset + imgBv.byteOffset + imgBv.byteLength);
const decoded = image.decode(Buffer.from(jpegBytes), { maxMemoryUsageInMB: 2048 });
const w = decoded.width, h = decoded.height;
const pixels = decoded.data; // RGBA, 行自上而下；glTF TEXCOORD_0 原点在左上角，可直接按 (u*w, v*h) 采样
function sampleByte(u, v) {
  const x = Math.min(w - 1, Math.max(0, u * (w - 1)));
  const y = Math.min(h - 1, Math.max(0, v * (h - 1)));
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1);
  const at = (px, py) => (py * w + px) * 4;
  let r0 = pixels[at(x0, y0)], g0 = pixels[at(x0, y0) + 1], b0 = pixels[at(x0, y0) + 2];
  let r1 = pixels[at(x1, y0)], g1 = pixels[at(x1, y0) + 1], b1 = pixels[at(x1, y0) + 2];
  let r2 = pixels[at(x0, y1)], g2 = pixels[at(x0, y1) + 1], b2 = pixels[at(x0, y1) + 2];
  let r3 = pixels[at(x1, y1)], g3 = pixels[at(x1, y1) + 1], b3 = pixels[at(x1, y1) + 2];
  const lerp = (a, b, c, d) => {
    const top = a + (b - a) * fx, bottom = c + (d - c) * fx;
    return top + (bottom - top) * fy;
  };
  return [Math.round(lerp(r0, r1, r2, r3)), Math.round(lerp(g0, g1, g2, g3)), Math.round(lerp(b0, b1, b2, b3))];
}

// ---- 3. 归一化（与 parseGlbBodyMesh 一致）----
let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
for (let i = 0; i < count; i++) {
  const x = rawPos[i * 3], y = rawPos[i * 3 + 1], z = rawPos[i * 3 + 2];
  if (x < minX) minX = x; if (x > maxX) maxX = x;
  if (y < minY) minY = y; if (y > maxY) maxY = y;
  if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
}
const heightSpan = maxY - minY;
if (!(heightSpan > 1e-6)) { console.error('退化网格'); process.exit(1); }
const scale = 1 / heightSpan;
const centerX = (minX + maxX) / 2, centerZ = (minZ + maxZ) / 2;
const clampI16 = (n) => Math.max(-32767, Math.min(32767, Math.round(n)));
const clampI8 = (n) => Math.max(-127, Math.min(127, Math.round(n)));

const normals = new Float32Array(count * 3);
for (let i = 0; i < count; i++) {
  const x = rawNor ? rawNor[i * 3] : 0, y = rawNor ? rawNor[i * 3 + 1] : 0, z = rawNor ? rawNor[i * 3 + 2] : 0;
  const length = Math.hypot(x, y, z);
  if (length > 1e-8) { normals[i * 3] = x / length; normals[i * 3 + 1] = y / length; normals[i * 3 + 2] = z / length; }
  else normals[i * 3 + 1] = 1;
}

// ---- 4. 组装 BODY v3（planar：位置块 → 法线块 → 顶点色块 → 索引块，与 parseBodyMesh 读取一致）----
const out = Buffer.alloc(16 + count * 12 + indices.length * 2);
out.write('BODY', 0, 'ascii');
out.writeUInt32LE(3, 4);
out.writeUInt32LE(count, 8);
out.writeUInt32LE(indices.length / 3, 12);
let o = 16;
const positionsBlock = new Int16Array(count * 3);
const normalsBlock = new Int8Array(count * 3);
const colorsBlock = new Uint8Array(count * 3);
for (let i = 0; i < count; i++) {
  const p = [
    (rawPos[i * 3] - centerX) * scale,
    (rawPos[i * 3 + 1] - minY) * scale,
    (rawPos[i * 3 + 2] - centerZ) * scale,
  ];
  for (let c = 0; c < 3; c++) positionsBlock[i * 3 + c] = clampI16(p[c] * 32767);
  for (let c = 0; c < 3; c++) normalsBlock[i * 3 + c] = clampI8(normals[i * 3 + c] * 127);
  const rgb = rawUv ? sampleByte(rawUv[i * 2], rawUv[i * 2 + 1]) : [224, 200, 176];
  colorsBlock[i * 3] = rgb[0]; colorsBlock[i * 3 + 1] = rgb[1]; colorsBlock[i * 3 + 2] = rgb[2];
}
for (let i = 0; i < count * 3; i++) { out.writeInt16LE(positionsBlock[i], o); o += 2; }
for (let i = 0; i < count * 3; i++) { out.writeInt8(normalsBlock[i], o); o += 1; }
for (let i = 0; i < count * 3; i++) { out[o] = colorsBlock[i]; o += 1; }
for (let i = 0; i < indices.length; i++) { out.writeUInt16LE(indices[i], o); o += 2; }
fs.writeFileSync(outPath, out);
console.log(`OK ${outPath}: ${count} 顶点 / ${indices.length / 3} 三角面 / ${(out.length / 1024 / 1024).toFixed(2)} MB（贴图 ${w}x${h}）`);

// ---- 5. 可选预览：前后视图投影渲染（画家算法，均匀光照平填）----
if (previewDir && process.argv.includes('--preview')) {
  fs.mkdirSync(previewDir, { recursive: true });
  const size = 512;
  function render(front, appCamera) {
    const rgba = Buffer.alloc(size * size * 4); // 不透明背景填充
    const triOrder = [];
    for (let t = 0; t < indices.length; t += 3) {
      const a = indices[t] * 3, b = indices[t + 1] * 3, c = indices[t + 2] * 3;
      const zAvg = (rawPos[a + 2] + rawPos[b + 2] + rawPos[c + 2]) / 3;
      triOrder.push({ a, b, c, z: zAvg });
    }
    // appCamera：模拟 BodyFigure shader（相机在 +z，+z 侧朝向观众），否则相机在 -z
    triOrder.sort((x, y) => (appCamera ? x.z - y.z : y.z - x.z));
    for (const tri of triOrder) {
      const ax = (rawPos[tri.a] - centerX) * scale, ay = (rawPos[tri.a + 1] - minY) * scale, az = (rawPos[tri.a + 2] - centerZ) * scale;
      const bx = (rawPos[tri.b] - centerX) * scale, by = (rawPos[tri.b + 1] - minY) * scale, bz = (rawPos[tri.b + 2] - centerZ) * scale;
      const cx = (rawPos[tri.c] - centerX) * scale, cy = (rawPos[tri.c + 1] - minY) * scale, cz = (rawPos[tri.c + 2] - centerZ) * scale;
      const pts = front
        ? [[ax, ay, az], [bx, by, bz], [cx, cy, cz]]
        : [[-ax, ay, az], [-bx, by, bz], [-cx, cy, cz]];
      const px = (x) => Math.floor((0.5 + x * 1.9) * size);
      const py = (y) => Math.floor((1 - y) * size * 0.96);
      const xs = pts.map((p) => px(p[0])), ys = pts.map((p) => py(p[1]));
      const bx0 = Math.max(0, Math.min(...xs)), bx1 = Math.min(size - 1, Math.max(...xs));
      const by0 = Math.max(0, Math.min(...ys)), by1 = Math.min(size - 1, Math.max(...ys));
      // 顶点色平均（简化光照；tri.a/b/c 是 index*3 的偏移，UV 下标需先除 3）
      const avgColor = (idx) => {
        let sum = 0;
        for (const v of [tri.a / 3, tri.b / 3, tri.c / 3]) {
          const rgb = sampleByte(rawUv[v * 2], rawUv[v * 2 + 1]);
          sum += rgb[idx];
        }
        return Math.round(sum / 3);
      };
      const cr = avgColor(0), cg = avgColor(1), cb = avgColor(2);
      for (let sy = by0; sy <= by1; sy++) {
        for (let sx = bx0; sx <= bx1; sx++) {
          // 重心坐标（全部使用像素坐标）
          const denom = (xs[1] - xs[0]) * (ys[2] - ys[0]) - (ys[1] - ys[0]) * (xs[2] - xs[0]);
          if (denom === 0) continue;
          const xw = sx + 0.5, yw = sy + 0.5;
          const w0 = ((xs[1] - xw) * (ys[2] - yw) - (ys[1] - yw) * (xs[2] - xw)) / denom;
          const w1 = ((xw - xs[0]) * (ys[2] - yw) - (yw - ys[0]) * (xs[2] - xw)) / denom;
          const w2 = 1 - w0 - w1;
          if (w0 < -0.05 || w1 < -0.05 || w2 < -0.05) continue;
          const idx4 = (sy * size + sx) * 4;
          rgba[idx4] = cr; rgba[idx4 + 1] = cg; rgba[idx4 + 2] = cb; rgba[idx4 + 3] = 255;
        }
      }
    }
    return rgba;
  }
  function writePng(file, rgba) {
    const raw = Buffer.alloc(size * (1 + size * 3));
    for (let y = 0; y < size; y++) {
      raw[y * (1 + size * 3)] = 0;
      for (let x = 0; x < size; x++) {
        const s = (y * size + x) * 4, d = y * (1 + size * 3) + 1 + x * 3;
        raw[d] = rgba[s]; raw[d + 1] = rgba[s + 1]; raw[d + 2] = rgba[s + 2];
      }
    }
    const idat = zlib.deflateSync(raw);
    const chunk = (type, data) => {
      const out = Buffer.alloc(12 + data.length);
      out.writeUInt32LE(data.length, 0);
      out.write(type, 4, 'ascii');
      data.copy(out, 8);
      out.writeUInt32LE(crc32(type, data), 8 + data.length);
      return out;
    };
    // 简易 CRC32（PNG 用非反射 CRC，手工实现）
    function crc32(type, data) {
      let c = 0xffffffff;
      const apply = (byte) => {
        c ^= byte;
        for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
      };
      for (const byte of type) apply(byte.charCodeAt(0));
      for (let i = 0; i < data.length; i++) apply(data[i]);
      return (c ^ 0xffffffff) >>> 0;
    }
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32LE(size, 0);
    ihdr.writeUInt32LE(size, 4);
    ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB
    const png = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', ihdr),
      chunk('IDAT', idat),
      chunk('IEND', Buffer.alloc(0)),
    ]);
    fs.writeFileSync(file, png);
    console.log('preview', file);
  }
  writePng(path.join(previewDir, 'preview-front.png'), render(true));
  writePng(path.join(previewDir, 'preview-back.png'), render(false));
  writePng(path.join(previewDir, 'preview-app-front.png'), render(true, true)); // 模拟 App 正面视角
}