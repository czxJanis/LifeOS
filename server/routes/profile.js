import express from 'express';
import { getDb, save } from '../store.js';
import { AVATAR_DIR, writeAvatar, avatarResponse } from '../lib/uploads.js';
import { profileAvatarName, updateProfile } from '../services/profile.js';

const router = express.Router();

// ---------- 个人资料（姓名 / 年龄 / 性别，头像单独走 /profile/avatar） ----------
router.patch('/profile', (req, res) => res.json(updateProfile(req.body || {})));

// ---------- 头像（图片存服务器 data 目录，不走浏览器存储） ----------
router.get('/profile/avatar', (req, res) => avatarResponse(AVATAR_DIR, profileAvatarName(), res));
function changeAvatar(dataUrl) {
  const db = getDb();
  const previous = db.profile;
  writeAvatar(AVATAR_DIR, 'avatar', previous?.avatarFile, dataUrl, name => {
    db.profile = { ...previous, avatarFile: name };
    save();
  });
}

router.post('/profile/avatar', (req, res) => {
  changeAvatar(req.body?.dataUrl ?? '');
  res.json({ ok: true });
});
router.delete('/profile/avatar', (req, res) => {
  changeAvatar(null);
  res.json({ ok: true });
});

export default router;
