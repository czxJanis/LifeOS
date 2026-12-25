import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { commitFileChange } from './file-commit.js';
import path from 'node:path';
import { DATA_DIR } from '../config.js';

const AVATAR_DIR = DATA_DIR;
const HOBBY_AVATAR_DIR = path.join(DATA_DIR, 'hobby-avatars');
function writeAvatar(dir, baseName, prevFile, dataUrl, apply) {
  const previous = prevFile ? storedPath(dir, prevFile) : null;
  if (dataUrl === null) {
    if (previous) commitFileChange({ previous, apply: () => apply(null) });
    return;
  }
  const { buf, ext } = decodeFile(dataUrl, { allow: ['png', 'jpg', 'webp'] });
  const name = baseName + '-' + randomUUID() + '.' + ext;
  commitFileChange({ previous, destination: storedPath(dir, name), buffer: buf, apply: () => apply(name) });
}

export function writeCover({ directory, relativeDirectory, baseName, previous, dataUrl, max, apply }) {
  const oldFile = previous ? storedPath(UPLOAD_DIR, previous) : null;
  if (dataUrl === null) {
    commitFileChange({ previous: oldFile, apply: () => apply(null) });
    return null;
  }
  const { buf, ext } = decodeFile(dataUrl, { max, allow: ['png', 'jpg', 'webp'] });
  const name = baseName + '-' + randomUUID() + '.' + ext;
  const coverFile = relativeDirectory + '/' + name;
  commitFileChange({
    previous: oldFile, destination: storedPath(directory, name), buffer: buf,
    apply: () => apply(coverFile),
  });
  return coverFile;
}

function avatarResponse(dir, file, res) {
  if (!file) return res.status(404).json({ error: '未设置头像' });
  const full = storedPath(dir, file);
  if (!fs.existsSync(full)) return res.status(404).json({ error: '未设置头像' });
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(full);
}

/* ---------------- 文件上传（证件 / 封面 / 旅行 / 简历） ---------------- */
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const CAREER_DIR = path.join(UPLOAD_DIR, 'career');
const CREDENTIAL_DIR = path.join(UPLOAD_DIR, 'credentials');
const MEDIA_DIR = path.join(UPLOAD_DIR, 'media');
const TRIP_DIR = path.join(UPLOAD_DIR, 'trips');
const VAULT_DIR = path.join(UPLOAD_DIR, 'vault');

const EXT_BY_MIME = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/msword': 'doc',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
};
const MIME_BY_EXT = Object.fromEntries(Object.entries(EXT_BY_MIME).map(([mime, ext]) => [ext, mime]));

function decodeFile(dataUrl, { max = 4 * 1024 * 1024, allow } = {}) {
  const matched = String(dataUrl || '').match(/^data:([^;]+);base64,([A-Za-z0-9+/=]+)$/);
  if (!matched) throw new Error('文件格式不支持');
  const mime = matched[1];
  const ext = EXT_BY_MIME[mime];
  if (!ext) throw new Error(`不支持的文件类型：${mime}`);
  if (allow && !allow.includes(ext)) throw new Error(`仅支持 ${allow.join(' / ').toUpperCase()}`);
  const buf = Buffer.from(matched[2], 'base64');
  if (!buf.length) throw new Error('文件内容为空');
  if (buf.length > max) throw new Error(`文件不能超过 ${Math.round(max / 1024 / 1024)}MB`);
  return { buf, ext, mime };
}

function sendStoredFile(res, relPath, downloadName) {
  const full = storedPath(UPLOAD_DIR, relPath);
  if (!fs.existsSync(full)) return res.status(404).json({ error: '文件不存在' });
  const ext = full.split('.').pop().toLowerCase();
  res.setHeader('Content-Type', MIME_BY_EXT[ext] || 'application/octet-stream');
  if (!res.getHeader('Cache-Control')) res.setHeader('Cache-Control', 'no-cache');
  if (downloadName) res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(downloadName)}`);
  res.sendFile(full);
}

function safeName(name, fallback = 'file') {
  return (String(name || fallback).replace(/[\\/:*?"<>|]+/g, '_').slice(0, 80) || fallback);
}

export { AVATAR_DIR, HOBBY_AVATAR_DIR, UPLOAD_DIR, CAREER_DIR, CREDENTIAL_DIR, MEDIA_DIR, TRIP_DIR, VAULT_DIR, writeAvatar, avatarResponse, decodeFile, sendStoredFile, safeName };

/** Resolve within a storage root; sibling prefixes and absolute paths are rejected. */
export function storedPath(dir, name) {
  if (typeof name !== 'string' || !name || path.isAbsolute(name)) throw new Error('无效的文件路径');
  const full = path.resolve(dir, name);
  const relative = path.relative(dir, full);
  if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) throw new Error('无效的文件路径');
  return full;
}
