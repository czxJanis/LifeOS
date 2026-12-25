import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { DATA_DIR } from '../config.js';
import { commitFileChange } from '../lib/file-commit.js';
import { storedPath } from '../lib/uploads.js';
import { getDb, save } from '../store.js';

export const BODY_MODEL_DIR = path.join(DATA_DIR, 'body-models');
const CUSTOM_GENDERS = ['male'];
const FORMATS = ['glb', 'bin'];
const MAX_BYTES = 20 * 1024 * 1024;
const FILE_PATTERN = /^male-[a-f0-9-]{36}\.(?:glb|bin)$/;

function bad(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

function validGender(gender) {
  return CUSTOM_GENDERS.includes(gender);
}

function decodeBase64(value) {
  if (typeof value !== 'string' || !value || value.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    throw bad('模型文件内容无效');
  }
  const buffer = Buffer.from(value, 'base64');
  if (!buffer.length) throw bad('模型文件内容为空');
  if (buffer.length > MAX_BYTES) throw bad('模型文件不能超过 20MB');
  return buffer;
}

function validateBin(buffer) {
  if (buffer.length < 16 || buffer.toString('ascii', 0, 4) !== 'BODY') throw bad('无效的 .bin 人体模型文件');
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  if (view.getUint32(4, true) !== 3) throw bad('仅支持版本 3 的 .bin 人体模型文件');
  const vertexCount = view.getUint32(8, true);
  const triangleCount = view.getUint32(12, true);
  if (!vertexCount || !triangleCount) throw bad('人体模型缺少顶点或面');
  if (vertexCount > 65535) throw bad('模型顶点数超过 65535，请简化模型后再上传');
  const expected = 16 + vertexCount * 12 + triangleCount * 6;
  if (buffer.length !== expected) throw bad('模型文件长度与头部信息不一致');
  const indexOffset = 16 + vertexCount * 12;
  for (let i = 0; i < triangleCount * 3; i += 1) {
    if (view.getUint16(indexOffset + i * 2, true) >= vertexCount) throw bad('模型索引超出顶点范围');
  }
}

function validateGlb(buffer) {
  if (buffer.length < 20 || buffer.toString('ascii', 0, 4) !== 'glTF') throw bad('无效的 .glb 模型文件');
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  if (view.getUint32(4, true) !== 2) throw bad('仅支持 glTF 2.0 的 .glb 模型文件');
  const totalLength = view.getUint32(8, true);
  if (totalLength < 20 || totalLength > buffer.length) throw bad('模型文件长度与头部信息不一致');
  const jsonLength = view.getUint32(12, true);
  const jsonType = view.getUint32(16, true);
  if (jsonType !== 0x4e4f534a || 20 + jsonLength > totalLength) throw bad('模型文件缺少有效的 glTF 描述');
  let gltf;
  try {
    gltf = JSON.parse(buffer.toString('utf8', 20, 20 + jsonLength));
  } catch {
    throw bad('无法解析模型文件描述');
  }
  const meshes = Array.isArray(gltf?.meshes) ? gltf.meshes : [];
  const primitive = meshes.flatMap((mesh) => (Array.isArray(mesh?.primitives) ? mesh.primitives : []))
    .find((item) => item?.attributes && item.attributes.POSITION !== undefined);
  if (!primitive) throw bad('模型文件不包含可显示的人体网格');
  if (primitive.mode !== undefined && primitive.mode !== 4) throw bad('模型文件不包含三角面网格');
  const accessor = Array.isArray(gltf.accessors) ? gltf.accessors[primitive.attributes.POSITION] : undefined;
  const vertexCount = Number(accessor?.count) || 0;
  if (vertexCount < 3 || accessor?.type !== 'VEC3') throw bad('模型文件缺少有效的顶点数据');
  if (vertexCount > 65535) throw bad('模型顶点数超过 65535，请简化模型后再上传');
  if (!Array.isArray(gltf.bufferViews) || !hasGridData(gltf.buffers)) throw bad('模型文件缺少网格数据');
}

/** glTF 的二进制数据块必须存在且非空，否则前端无法解析顶点 */
function hasGridData(buffers) {
  return Array.isArray(buffers) && Number(buffers[0]?.byteLength) > 0;
}

function profileModels() {
  const models = getDb().profile?.bodyModels;
  return models && typeof models === 'object' && !Array.isArray(models) ? models : {};
}

function storedModel(gender) {
  if (!validGender(gender)) return null;
  const entry = profileModels()[gender];
  if (!entry || typeof entry !== 'object' || typeof entry.file !== 'string' || !FILE_PATTERN.test(entry.file)) return null;
  const format = FORMATS.includes(entry.format) ? entry.format : path.extname(entry.file).slice(1);
  let full;
  try {
    full = storedPath(BODY_MODEL_DIR, entry.file);
  } catch {
    return null;
  }
  if (!fs.existsSync(full)) return null;
  return { ...entry, format, full };
}

/** 自定义模型状态：只暴露版本、格式与原始文件名，供前端刷新加载地址 */
export function bodyModelsState() {
  const model = storedModel('male');
  return {
    male: model
      ? { custom: true, version: model.file, format: model.format, name: model.name || '' }
      : { custom: false, version: null, format: null, name: '' },
  };
}

/** 保存男性自定义 3D 模型；替换时先在事务内落新文件，提交后再清理旧文件 */
export function saveBodyModel(input = {}) {
  const gender = String(input.gender || '').trim();
  if (!validGender(gender)) throw bad('仅支持为男性上传自定义 3D 模型');
  const filename = path.basename(String(input.filename || '').trim()).slice(0, 120);
  const format = path.extname(filename).slice(1).toLowerCase();
  if (!FORMATS.includes(format)) throw bad('仅支持 .glb 或 .bin 模型文件');
  const buffer = decodeBase64(input.dataBase64);
  if (format === 'bin') validateBin(buffer);
  else validateGlb(buffer);

  const name = `${gender}-${randomUUID()}.${format}`;
  const destination = storedPath(BODY_MODEL_DIR, name);
  const previous = storedModel(gender)?.full || null;
  commitFileChange({
    previous,
    destination,
    buffer,
    apply: () => {
      const db = getDb();
      const current = db.profile || {};
      const models = profileModels();
      db.profile = {
        ...current,
        bodyModels: {
          ...models,
          [gender]: {
            file: name,
            format,
            name: filename,
            updatedAt: new Date().toISOString(),
          },
        },
      };
      save();
    },
  });
  return bodyModelsState();
}

export function deleteBodyModel(gender) {
  if (!validGender(gender)) throw bad('不支持该模型分组');
  const previous = storedModel(gender)?.full || null;
  if (!previous) return bodyModelsState();
  commitFileChange({
    previous,
    apply: () => {
      const db = getDb();
      const current = db.profile || {};
      const models = { ...profileModels() };
      delete models[gender];
      db.profile = { ...current, bodyModels: models };
      save();
    },
  });
  return bodyModelsState();
}

export function sendBodyModel(gender, res) {
  const model = storedModel(gender);
  if (!model) return res.status(404).json({ error: '尚未上传该性别的自定义 3D 模型' });
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Content-Type', model.format === 'glb' ? 'model/gltf-binary' : 'application/octet-stream');
  return res.sendFile(model.full);
}
