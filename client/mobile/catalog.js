import { send } from './api.js';
import { saveCatalog } from './queue.js';

async function loadAvatar(version, previous) {
  if (!version) return null;
  if (previous?.version === version) return previous;
  try {
    const avatar = await send('/api/profile-avatar', { version }, 10_000);
    if (avatar?.version === version && /^data:image\/(?:png|jpeg|webp);base64,/.test(avatar.image)) return avatar;
  } catch { /* The avatar placeholder remains visible until the next successful refresh. */ }
  return null;
}

export async function updateCatalog(previous) {
  const data = await send('/api/catalog', {});
  if (!['accounts', 'exercises', 'tags', 'parts'].every(key => Array.isArray(data?.[key]))) {
    throw new Error('无效的常用选项');
  }
  const avatar = await loadAvatar(data.profile?.avatarVersion, previous?.avatar);
  const next = { data, avatar, savedAt: new Date().toISOString() };
  await saveCatalog(next);
  return next;
}
