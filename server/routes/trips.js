import { writeJSON } from './write-json.js';
import express from 'express';
import { removeFilesAfterCommit } from '../lib/file-commit.js';
import { locateWithAI } from '../ai/location.js';
import { createTrip, deleteTrip, editTrip, getTrip, removeTripMedia, setTripCover, tripsOverview } from '../services/trips.js';
import { attachTripMedia } from '../services/trip-media.js';
import { resolvePlaceLocal } from '../lib/geo.js';
import { UPLOAD_DIR, TRIP_DIR, decodeFile, sendStoredFile, storedPath, writeCover } from '../lib/uploads.js';

const router = express.Router();

// ---------- 旅行 ----------
router.get('/trips', (req, res) => res.json(tripsOverview()));
router.post('/trips/resolve', async (req, res) => {
  const input = {
    place: String(req.body?.place || ''),
    region: String(req.body?.region || ''),
    title: String(req.body?.title || ''),
  };
  const local = resolvePlaceLocal(input);
  if (local) return res.json(local);
  try {
    const ai = await locateWithAI(input);
    if (ai) return res.json(ai);
  } catch {
    /* AI 不可用时保持未定位，前端可手动填写经纬度 */
  }
  res.json({ lat: null, lng: null, place: input.place, region: input.region, source: 'none' });
});
router.post('/trips', writeJSON(req => createTrip(req.body)));
router.patch('/trips/:id', writeJSON(req => editTrip(req.params.id, req.body)));
router.delete('/trips/:id', writeJSON((req, context) => {
  const trip = getTrip(req.params.id);
  if (!trip) return { ok: false };
  const files = [trip.coverFile, ...(trip.photos || []).map(item => item.file), ...(trip.videos || []).map(item => item.file)];
  const ok = deleteTrip(trip.id);
  if (ok) removeFilesAfterCommit(files.filter(Boolean).map(file => storedPath(UPLOAD_DIR, file)), context);
  return { ok };
}));
function changeTripCover(trip, dataUrl) {
  const referenced = [...(trip.photos || []), ...(trip.videos || [])].some(item => item.file === trip.coverFile);
  const options = {
    directory: storedPath(TRIP_DIR, trip.id), relativeDirectory: 'trips/' + trip.id, baseName: 'cover',
    previous: referenced ? null : trip.coverFile, dataUrl, max: 6 * 1024 * 1024,
    apply: file => setTripCover(trip.id, file),
  };
  return writeCover(options);
}
router.post('/trips/:id/cover', (req, res) => {
  const trip = getTrip(req.params.id);
  if (!trip) return res.status(404).json({ error: '旅行不存在' });
  res.json({ ok: true, coverFile: changeTripCover(trip, req.body?.dataUrl ?? '') });
});
router.get('/trips/:id/cover', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const trip = getTrip(req.params.id);
  const file = trip?.coverFile || trip?.photos?.[0]?.file;
  if (!file) return res.status(404).json({ error: '暂无封面' });
  sendStoredFile(res, file);
});
router.delete('/trips/:id/cover', (req, res) => {
  const trip = getTrip(req.params.id);
  if (!trip) return res.status(404).json({ error: '旅行不存在' });
  changeTripCover(trip, null);
  res.json({ ok: true });
});
function uploadTripMedia(kind, maximum, formats, maxBytes) {
  return writeJSON((req, context) => {
    const trip = getTrip(req.params.id);
    if (!trip) throw Object.assign(new Error('旅行不存在'), { status: 404 });
    const collection = kind === 'video' ? 'videos' : 'photos';
    if ((trip[collection] || []).length >= maximum) throw new Error(kind === 'video' ? '最多 20 段视频' : '最多 60 张照片');
    const decoded = decodeFile(req.body?.dataUrl, { max: maxBytes, allow: formats });
    return attachTripMedia(trip, kind, { ...decoded, name: req.body?.name, caption: req.body?.caption }, context);
  });
}
router.post('/trips/:id/photos', uploadTripMedia('photo', 60, ['png', 'jpg', 'webp', 'gif'], 6 * 1024 * 1024));
router.post('/trips/:id/videos', uploadTripMedia('video', 20, ['mp4', 'webm', 'mov'], 100 * 1024 * 1024));
router.delete('/trips/:id/:kind/:index', writeJSON((req, context) => {
  if (!['photos', 'videos'].includes(req.params.kind)) throw new Error('类型错误');
  const removed = removeTripMedia(req.params.id, req.params.kind === 'videos' ? 'video' : 'photo', Number(req.params.index));
  if (removed?.file) {
    const trip = getTrip(req.params.id);
    const alsoAttached = [...(trip.photos || []), ...(trip.videos || [])].some(item => item.file === removed.file);
    if (!alsoAttached) {
      if (trip.coverFile === removed.file) setTripCover(trip.id, null);
      removeFilesAfterCommit([storedPath(UPLOAD_DIR, removed.file)], context);
    }
  }
  return { ok: true };
}));
router.get('/trips/:id/:kind/:index/file', (req, res) => {
  const trip = getTrip(req.params.id);
  if (!trip || !['photos', 'videos'].includes(req.params.kind)) return res.status(404).json({ error: '文件不存在' });
  const file = trip[req.params.kind]?.[Number(req.params.index)];
  if (!file?.file) return res.status(404).json({ error: '文件不存在' });
  sendStoredFile(res, file.file, req.query.download === '1' ? file.name : undefined);
});

export default router;
