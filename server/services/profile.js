import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { AVATAR_DIR, storedPath } from '../lib/uploads.js';
import { ageFromBirthday, isValidDate } from '../lib/dates.js';
import { getDb, save } from '../store.js';

/** 对外暴露的 profile：年龄只由生日推算；没有生日时为 null，绝不回退历史存储的 age */
export function exposedProfile(profile = getDb().profile) {
  const base = profile || {};
  const age = ageFromBirthday(base.birthday);
  // 自定义模型文件索引属于内部资料，不随个人档案对外返回
  const { bodyModels: _bodyModels, ...rest } = base;
  return { ...rest, age };
}

/** 更新个人资料：仅允许白名单字段，保留头像与其他已有字段 */
export function updateProfile(patch) {
  const db = getDb();
  const current = db.profile || {};
  const next = { ...current };
  if (patch && typeof patch.name !== 'undefined') {
    next.name = String(patch.name).trim().slice(0, 40);
  }
  if (patch && typeof patch.birthday !== 'undefined') {
    const v = String(patch.birthday || '').trim();
    if (v === '') next.birthday = '';
    else if (isValidDate(v) && v <= new Date().toISOString().slice(0, 10)) next.birthday = v;
  }
  // 年龄完全由生日推算，不再持久化 age；清除历史残留字段，避免旧的写死值污染展示
  delete next.age;
  if (patch && typeof patch.gender !== 'undefined') {
    const g = String(patch.gender).trim();
    next.gender = ['male', 'female', ''].includes(g) ? g : '';
  }
  next.updatedAt = new Date().toISOString().slice(0, 10);
  db.profile = next;
  save();
  return exposedProfile(next);
}

export function profileAvatarName(profile = getDb().profile) {
  const name = profile?.avatarFile;
  return typeof name === 'string' && /^avatar(?:-[a-f0-9-]{36})?\.(png|jpg|webp)$/.test(name) ? name : null;
}

function avatarFile(profile) {
  const name = profileAvatarName(profile);
  if (!name) return null;
  const file = storedPath(AVATAR_DIR, name);
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat?.isFile() || !stat.size || stat.size > 4 * 1024 * 1024) return null;
  const version = createHash('sha256').update(JSON.stringify([name, stat.size, stat.mtimeMs])).digest('base64url');
  return { file, version };
}

export function mobileProfileIdentity() {
  const profile = getDb().profile;
  const name = typeof profile?.name === 'string' ? profile.name.trim().slice(0, 40) : '';
  return { name, avatarVersion: avatarFile(profile)?.version || null };
}

export function readMobileAvatar(version) {
  const avatar = avatarFile(getDb().profile);
  if (!avatar || avatar.version !== version) return null;
  const ext = path.extname(avatar.file).slice(1);
  const image = 'data:image/' + (ext === 'jpg' ? 'jpeg' : ext) + ';base64,' + fs.readFileSync(avatar.file).toString('base64');
  return { version, image };
}
