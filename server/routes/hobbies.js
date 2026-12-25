import { writeJSON } from './write-json.js';
import express from 'express';
import { createHobby, createHobbyLog, deleteHobby, deleteHobbyLog, editHobby, editHobbyLog, getHobby, hobbiesOverview, setHobbyAvatar } from '../services/hobbies.js';
import { HOBBY_AVATAR_DIR, writeAvatar, avatarResponse } from '../lib/uploads.js';

const router = express.Router();

// ---------- 爱好 ----------
router.get('/hobbies', (req, res) => res.json(hobbiesOverview()));
router.post('/hobbies', writeJSON(req => createHobby(req.body)));
router.patch('/hobbies/:id', writeJSON(req => editHobby(req.params.id, req.body)));
router.delete('/hobbies/:id', writeJSON(req => ({ ok: deleteHobby(req.params.id) })));
router.get('/hobbies/:id/avatar', (req, res) => {
  const hobby = getHobby(req.params.id);
  avatarResponse(HOBBY_AVATAR_DIR, hobby?.avatarFile || null, res);
});
function changeHobbyAvatar(hobby, dataUrl) {
  writeAvatar(HOBBY_AVATAR_DIR, hobby.id, hobby.avatarFile, dataUrl, name => setHobbyAvatar(hobby.id, name));
}
router.post('/hobbies/:id/avatar', (req, res) => {
  const hobby = getHobby(req.params.id);
  if (!hobby) return res.status(404).json({ error: '爱好不存在' });
  changeHobbyAvatar(hobby, req.body?.dataUrl ?? '');
  res.json({ ok: true });
});
router.delete('/hobbies/:id/avatar', (req, res) => {
  const hobby = getHobby(req.params.id);
  if (!hobby) return res.status(404).json({ error: '爱好不存在' });
  changeHobbyAvatar(hobby, null);
  res.json({ ok: true });
});
router.post('/hobbies/logs', writeJSON(req => createHobbyLog(req.body)));
router.patch('/hobbies/logs/:id', writeJSON(req => editHobbyLog(req.params.id, req.body)));
router.delete('/hobbies/logs/:id', writeJSON(req => ({ ok: deleteHobbyLog(req.params.id) })));

export default router;
