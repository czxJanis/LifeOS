import { getDb, insert, list, remove, update } from '../store.js';
import { isValidDate } from '../lib/dates.js';

export const CREDENTIAL_TYPES = ['身份证', '驾驶证', '学位证', '毕业证', '护照', '获奖证书', '资格证', '房产证', '其他'];

export function credentialsOverview() {
  const items = list('credentials').sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const typeMap = new Map();
  for (const item of items) typeMap.set(item.type, (typeMap.get(item.type) || 0) + 1);
  const types = [...typeMap.entries()].map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count);

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const expiring = items
    .filter((i) => isValidDate(i.expireDate))
    .map((i) => {
      const days = Math.round((new Date(`${i.expireDate}T00:00:00`) - today) / 86400000);
      return { ...i, daysLeft: days };
    })
    .filter((i) => i.daysLeft <= 120)
    .sort((a, b) => a.daysLeft - b.daysLeft);

  return {
    items,
    types,
    presets: CREDENTIAL_TYPES,
    expiring,
    stats: {
      count: items.length,
      fileCount: items.reduce((acc, i) => acc + (i.files || []).length, 0),
      typeCount: typeMap.size,
      expiringCount: expiring.length,
      permanentCount: items.filter((i) => !i.expireDate).length,
    },
  };
}

export function createCredential(input) {
  const title = String(input.title || '').trim();
  if (!title) throw new Error('证件名称不能为空');
  return insert(
    'credentials',
    {
      type: CREDENTIAL_TYPES.includes(input.type) ? input.type : '其他',
      title: title.slice(0, 60),
      number: String(input.number || '').slice(0, 60),
      issuedBy: String(input.issuedBy || '').slice(0, 60),
      issueDate: isValidDate(input.issueDate) ? input.issueDate : '',
      expireDate: isValidDate(input.expireDate) ? input.expireDate : '',
      note: String(input.note || '').slice(0, 300),
      files: Array.isArray(input.files) ? input.files.slice(0, 10) : [],
    },
    'cred',
  );
}

export function editCredential(id, patch) {
  if (!getDb().credentials.some((c) => c.id === id)) throw new Error('证件不存在');
  return update('credentials', id, {
    ...(patch.type !== undefined && CREDENTIAL_TYPES.includes(patch.type) ? { type: patch.type } : {}),
    ...(patch.title !== undefined ? { title: String(patch.title).slice(0, 60) } : {}),
    ...(patch.number !== undefined ? { number: String(patch.number).slice(0, 60) } : {}),
    ...(patch.issuedBy !== undefined ? { issuedBy: String(patch.issuedBy).slice(0, 60) } : {}),
    ...(patch.issueDate !== undefined ? { issueDate: isValidDate(patch.issueDate) ? patch.issueDate : '' } : {}),
    ...(patch.expireDate !== undefined ? { expireDate: isValidDate(patch.expireDate) ? patch.expireDate : '' } : {}),
    ...(patch.note !== undefined ? { note: String(patch.note).slice(0, 300) } : {}),
    ...(patch.files !== undefined && Array.isArray(patch.files) ? { files: patch.files.slice(0, 10) } : {}),
  });
}

export function getCredential(id) {
  return getDb().credentials.find((c) => c.id === id) || null;
}

export function addCredentialFile(id, file) {
  const item = getCredential(id);
  if (!item) throw new Error('证件不存在');
  const files = [...(item.files || []), file].slice(0, 10);
  return update('credentials', id, { files });
}

export function removeCredentialFile(id, index) {
  const item = getCredential(id);
  if (!item) throw new Error('证件不存在');
  const files = [...(item.files || [])];
  if (!Number.isInteger(index) || index < 0 || index >= files.length) return null;
  const [removed] = files.splice(index, 1);
  update('credentials', id, { files });
  return removed || null;
}

export function deleteCredential(id) {
  const item = getCredential(id);
  if (!item) return false;
  return remove('credentials', id);
}
