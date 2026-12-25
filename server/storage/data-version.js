import fs from 'node:fs';

export const CURRENT_DATA_VERSION = 1;
export const DATA_VERSION_FIELD = 'lifeOsSchemaVersion';

export function dataVersion(db) {
  if (!db || typeof db !== 'object' || Array.isArray(db)) throw new Error('数据文件格式无效');
  const version = Object.hasOwn(db, DATA_VERSION_FIELD) ? db[DATA_VERSION_FIELD] : 0;
  if (!Number.isSafeInteger(version) || version < 0) throw new Error('数据格式版本号无效');
  return version;
}

export function assertSupportedVersion(version) {
  if (version > CURRENT_DATA_VERSION) {
    throw new Error(`数据版本 ${version} 高于程序支持的版本 ${CURRENT_DATA_VERSION}，请使用匹配或更新的 Life OS。`);
  }
}

export function readDataVersion(file) {
  return dataVersion(JSON.parse(fs.readFileSync(file, 'utf8')));
}
