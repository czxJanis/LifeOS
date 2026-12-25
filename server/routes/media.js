import { writeJSON } from './write-json.js';
import express from 'express';
import { createMedia, deleteMedia, editMedia, getMedia, mediaOverview, setMediaCover } from '../services/media.js';
import { MEDIA_DIR, sendStoredFile, writeCover } from '../lib/uploads.js';

const router = express.Router();

// ---------- 读书 / 影音 ----------
router.get('/media', (req, res) => res.json(mediaOverview()));
router.post('/media', writeJSON(req => createMedia(req.body)));
router.patch('/media/:id', writeJSON(req => editMedia(req.params.id, req.body)));
router.delete('/media/:id', writeJSON(req => ({ ok: deleteMedia(req.params.id) })));
router.post('/media/:id/cover', (req, res) => {
  const item = getMedia(req.params.id);
  if (!item) return res.status(404).json({ error: '条目不存在' });
  const coverFile = writeCover({
    directory: MEDIA_DIR, relativeDirectory: 'media', baseName: item.id, previous: item.coverFile,
    dataUrl: req.body?.dataUrl ?? '', max: 4 * 1024 * 1024,
    apply: file => setMediaCover(item.id, file),
  });
  res.json({ ok: true, coverFile });
});
router.get('/media/:id/cover', (req, res) => {
  const item = getMedia(req.params.id);
  if (!item?.coverFile) return res.status(404).json({ error: '暂无封面' });
  sendStoredFile(res, item.coverFile);
});

export default router;
