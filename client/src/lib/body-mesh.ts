export type BodyDimensions = { height: number; bust: number; waist: number; hip: number };

export type BodyMesh = {
  positions: Float32Array;
  normals: Float32Array;
  colors: Uint8Array;
  indices: Uint16Array;
  height: number;
};

// Vite 环境下前缀为 BASE_URL，测试/Node 环境回退到站根路径
const DEFAULT_MODEL_URL = typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL
  ? `${import.meta.env.BASE_URL}models/body.bin?v=3`
  : '/models/body.bin?v=3';

/** 内置男性默认模型（scripts/bake-male-body.mjs 从 GLB 烘焙），未上传自定义模型时显示 */
export const MALE_DEFAULT_MODEL_URL = typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL
  ? `${import.meta.env.BASE_URL}models/male-body.bin?v=1`
  : '/models/male-body.bin?v=1';

/**
 * 内置女性人体网格（约 3.2 万顶点 / 6.6 万面）或同格式自定义 .bin 模型。
 * 二进制格式：'BODY' + u32 version + u32 vertexCount + u32 triCount，
 * 随后是 Int16×3 位置、Int8×3 法线、Uint8×3 顶点色（v3 起）、Uint16×3 索引。
 * 顶点色取自混元 3D 生成的 baseColor 贴图，按最近顶点烘焙。
 */
export function parseBodyMesh(buffer: ArrayBuffer): BodyMesh {
  if (buffer.byteLength < 16) throw new Error('body model: file too small');
  const view = new DataView(buffer);
  if (view.getUint32(0, false) !== 0x424f4459) throw new Error('body model: bad header');
  const version = view.getUint32(4, true);
  if (version !== 3) throw new Error(`body model: unsupported version ${version}`);
  const vertexCount = view.getUint32(8, true);
  const triCount = view.getUint32(12, true);
  if (!vertexCount || !triCount) throw new Error('body model: empty mesh');
  if (vertexCount > 65535) throw new Error('body model: too many vertices for 16-bit indices');
  const expected = 16 + vertexCount * 12 + triCount * 6;
  if (buffer.byteLength !== expected) throw new Error('body model: invalid length');

  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  let offset = 16;
  for (let i = 0; i < vertexCount * 3; i++) {
    positions[i] = view.getInt16(offset + i * 2, true) / 32767;
  }
  offset += vertexCount * 6;
  for (let i = 0; i < vertexCount * 3; i++) {
    normals[i] = view.getInt8(offset + i) / 127;
  }
  offset += vertexCount * 3;
  const colors = new Uint8Array(buffer, offset, vertexCount * 3);
  offset += vertexCount * 3;
  const indices = new Uint16Array(triCount * 3);
  for (let i = 0; i < triCount * 3; i++) {
    const index = view.getUint16(offset + i * 2, true);
    if (index >= vertexCount) throw new Error('body model: index out of range');
    indices[i] = index;
  }
  return { positions, normals, colors, indices, height: 1 };
}

type GltfAccessor = {
  bufferView?: number;
  byteOffset?: number;
  componentType: number;
  normalized?: boolean;
  count: number;
  type: string;
};

type GltfPrimitive = {
  attributes?: Record<string, number>;
  indices?: number;
  material?: number;
  mode?: number;
};

type Gltf = {
  accessors?: GltfAccessor[];
  bufferViews?: { buffer?: number; byteOffset?: number; byteLength?: number; byteStride?: number }[];
  buffers?: { byteLength?: number }[];
  materials?: { pbrMetallicRoughness?: { baseColorFactor?: number[] } }[];
  meshes?: { primitives?: GltfPrimitive[] }[];
};

const GLB_COMPONENTS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const GLB_TYPES: Record<number, { bytes: number; read: (view: DataView, offset: number) => number; normalized?: (value: number) => number }> = {
  5120: { bytes: 1, read: (view, offset) => view.getInt8(offset), normalized: (value) => Math.max(value / 127, -1) },
  5121: { bytes: 1, read: (view, offset) => view.getUint8(offset), normalized: (value) => value / 255 },
  5122: { bytes: 2, read: (view, offset) => view.getInt16(offset, true), normalized: (value) => Math.max(value / 32767, -1) },
  5123: { bytes: 2, read: (view, offset) => view.getUint16(offset, true), normalized: (value) => value / 65535 },
  5125: { bytes: 4, read: (view, offset) => view.getUint32(offset, true) },
  5126: { bytes: 4, read: (view, offset) => view.getFloat32(offset, true) },
};

function readAccessor(gltf: Gltf, accessorIndex: number | undefined, binOffset: number, view: DataView) {
  const accessor = accessorIndex === undefined ? undefined : gltf.accessors?.[accessorIndex];
  if (!accessor) throw new Error('glb: missing accessor');
  const components = GLB_COMPONENTS[accessor.type];
  const codec = GLB_TYPES[accessor.componentType];
  if (!components || !codec) throw new Error('glb: unsupported accessor');
  const viewDef = accessor.bufferView === undefined ? undefined : gltf.bufferViews?.[accessor.bufferView];
  if (!viewDef || (viewDef.buffer ?? 0) !== 0) throw new Error('glb: missing buffer view');
  const byteOffset = binOffset + (viewDef.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const elementBytes = codec.bytes * components;
  const stride = viewDef.byteStride || elementBytes;
  if (stride < elementBytes) throw new Error('glb: invalid stride');
  if (accessor.count > 0 && byteOffset + (accessor.count - 1) * stride + elementBytes > view.byteLength) {
    throw new Error('glb: accessor out of range');
  }
  const values = new Float32Array(accessor.count * components);
  for (let i = 0; i < accessor.count; i++) {
    const base = byteOffset + i * stride;
    for (let c = 0; c < components; c++) {
      const raw = codec.read(view, base + c * codec.bytes);
      values[i * components + c] = accessor.normalized && codec.normalized ? codec.normalized(raw) : raw;
    }
  }
  return { values, count: accessor.count, components };
}

function computeNormals(positions: Float32Array, indices: Uint16Array) {
  const normals = new Float32Array(positions.length);
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t] * 3, b = indices[t + 1] * 3, c = indices[t + 2] * 3;
    const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const o of [a, b, c]) { normals[o] += nx; normals[o + 1] += ny; normals[o + 2] += nz; }
  }
  for (let i = 0; i < normals.length; i += 3) {
    const length = Math.hypot(normals[i], normals[i + 1], normals[i + 2]);
    if (length > 1e-8) { normals[i] /= length; normals[i + 1] /= length; normals[i + 2] /= length; }
    else { normals[i] = 0; normals[i + 1] = 1; normals[i + 2] = 0; }
  }
  return normals;
}

/** 解析 glTF 2.0 二进制 (.glb)：取第一个三角面网格，归一化到 0–1 身高并居中 */
export function parseGlbBodyMesh(buffer: ArrayBuffer): BodyMesh {
  if (buffer.byteLength < 20) throw new Error('glb: file too small');
  const bytes = new Uint8Array(buffer, 0, 4);
  if (bytes[0] !== 0x67 || bytes[1] !== 0x6c || bytes[2] !== 0x54 || bytes[3] !== 0x46) throw new Error('glb: bad header');
  const view = new DataView(buffer);
  if (view.getUint32(4, true) !== 2) throw new Error('glb: only glTF 2.0 is supported');
  const totalLength = view.getUint32(8, true);
  if (totalLength < 20 || totalLength > buffer.byteLength) throw new Error('glb: invalid length');

  let gltf: Gltf | null = null;
  let binOffset = -1;
  let offset = 12;
  while (offset + 8 <= totalLength) {
    const chunkLength = view.getUint32(offset, true);
    const chunkType = view.getUint32(offset + 4, true);
    const start = offset + 8;
    if (start + chunkLength > totalLength) throw new Error('glb: truncated chunk');
    if (chunkType === 0x4e4f534a) {
      try {
        gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, start, chunkLength))) as Gltf;
      } catch {
        throw new Error('glb: invalid json chunk');
      }
    } else if (chunkType === 0x004e4942) {
      binOffset = start;
    }
    offset = start + chunkLength;
  }
  if (!gltf) throw new Error('glb: missing json chunk');
  if (binOffset < 0) throw new Error('glb: missing binary chunk');

  const primitive = gltf.meshes?.flatMap((mesh) => mesh.primitives || [])
    .find((item) => item.attributes?.POSITION !== undefined);
  if (!primitive) throw new Error('模型文件不包含可显示的人体网格');
  if (primitive.mode !== undefined && primitive.mode !== 4) throw new Error('模型文件不包含三角面网格');

  const positionData = readAccessor(gltf, primitive.attributes?.POSITION, binOffset, view);
  const count = positionData.count;
  if (positionData.components !== 3 || count < 3) throw new Error('glb: invalid positions');
  if (count > 65535) throw new Error('模型顶点数超过 65535，请简化模型后再上传');

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < count; i++) {
    const x = positionData.values[i * 3], y = positionData.values[i * 3 + 1], z = positionData.values[i * 3 + 2];
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) throw new Error('glb: invalid positions');
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const heightSpan = maxY - minY;
  if (!(heightSpan > 1e-6)) throw new Error('glb: degenerate model');
  const scale = 1 / heightSpan;
  const centerX = (minX + maxX) / 2, centerZ = (minZ + maxZ) / 2;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (positionData.values[i * 3] - centerX) * scale;
    positions[i * 3 + 1] = (positionData.values[i * 3 + 1] - minY) * scale;
    positions[i * 3 + 2] = (positionData.values[i * 3 + 2] - centerZ) * scale;
  }

  let indices: Uint16Array;
  if (primitive.indices !== undefined) {
    const indexData = readAccessor(gltf, primitive.indices, binOffset, view);
    if (indexData.components !== 1 || indexData.count === 0 || indexData.count % 3 !== 0) throw new Error('glb: invalid indices');
    indices = new Uint16Array(indexData.count);
    for (let i = 0; i < indexData.count; i++) {
      const value = indexData.values[i];
      if (!Number.isInteger(value) || value < 0 || value >= count) throw new Error('glb: index out of range');
      indices[i] = value;
    }
  } else {
    if (count % 3 !== 0) throw new Error('glb: invalid triangle count');
    indices = new Uint16Array(count);
    for (let i = 0; i < count; i++) indices[i] = i;
  }

  let normals: Float32Array;
  if (primitive.attributes?.NORMAL !== undefined) {
    const normalData = readAccessor(gltf, primitive.attributes.NORMAL, binOffset, view);
    if (normalData.components !== 3 || normalData.count !== count) throw new Error('glb: invalid normals');
    normals = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const x = normalData.values[i * 3], y = normalData.values[i * 3 + 1], z = normalData.values[i * 3 + 2];
      const length = Math.hypot(x, y, z);
      if (length > 1e-8) { normals[i * 3] = x / length; normals[i * 3 + 1] = y / length; normals[i * 3 + 2] = z / length; }
      else { normals[i * 3 + 1] = 1; }
    }
  } else {
    normals = computeNormals(positions, indices);
  }

  const colors = new Uint8Array(count * 3);
  if (primitive.attributes?.COLOR_0 !== undefined) {
    const colorData = readAccessor(gltf, primitive.attributes.COLOR_0, binOffset, view);
    if ((colorData.components !== 3 && colorData.components !== 4) || colorData.count !== count) throw new Error('glb: invalid colors');
    for (let i = 0; i < count; i++) {
      for (let c = 0; c < 3; c++) {
        const value = colorData.values[i * colorData.components + c];
        colors[i * 3 + c] = Math.round(Math.max(0, Math.min(1, value)) * 255);
      }
    }
  } else {
    const material = primitive.material === undefined ? undefined : gltf.materials?.[primitive.material];
    const factor = material?.pbrMetallicRoughness?.baseColorFactor;
    const base = Array.isArray(factor) && factor.length >= 3 ? factor : [0.72, 0.68, 0.62];
    for (let i = 0; i < count; i++) {
      for (let c = 0; c < 3; c++) {
        colors[i * 3 + c] = Math.round(Math.max(0, Math.min(1, Number(base[c]) || 0)) * 255);
      }
    }
  }

  return { positions, normals, colors, indices, height: 1 };
}

/** 按文件头自动分派：LifeOS .bin 或通用 .glb 人体模型 */
export function parseBodyModelBuffer(buffer: ArrayBuffer): BodyMesh {
  if (buffer.byteLength < 4) throw new Error('模型文件为空或格式不支持');
  const bytes = new Uint8Array(buffer, 0, 4);
  if (bytes[0] === 0x42 && bytes[1] === 0x4f && bytes[2] === 0x44 && bytes[3] === 0x59) return parseBodyMesh(buffer);
  if (bytes[0] === 0x67 && bytes[1] === 0x6c && bytes[2] === 0x54 && bytes[3] === 0x46) return parseGlbBodyMesh(buffer);
  throw new Error('仅支持 .bin 或 .glb 格式的人体模型');
}

export function loadBodyMesh(url = DEFAULT_MODEL_URL): Promise<BodyMesh> {
  let request = pending.get(url);
  if (!request) {
    request = fetch(url)
      .then((response) => {
        if (!response.ok) throw new Error(`body model: ${response.status}`);
        return response.arrayBuffer();
      })
      .then(parseBodyModelBuffer)
      .catch((error) => {
        pending.delete(url);
        throw error;
      });
    pending.set(url, request);
  }
  return request;
}

const pending = new Map<string, Promise<BodyMesh>>();
