import { writeJSON } from './write-json.js';
import express from 'express';
import {
  addCheckup,
  addEpisode,
  addHealthMetric,
  addPeriod,
  deleteCheckup,
  deleteEpisode,
  deleteHealthMetric,
  deletePeriod,
  editCheckup,
  editEpisode,
  editHealthMetric,
  editPeriod,
  finishPeriod,
  healthSummary,
  recoverEpisode,
} from '../services/health.js';

const router = express.Router();

// ---------- 健康 ----------
router.get('/health/summary', (req, res) => res.json(healthSummary()));

router.post('/health/episodes', writeJSON(req => addEpisode(req.body)));
router.patch('/health/episodes/:id', writeJSON(req => editEpisode(req.params.id, req.body)));
router.post('/health/episodes/:id/recover', writeJSON(req => recoverEpisode(req.params.id, req.body?.endDate)));
router.delete('/health/episodes/:id', writeJSON(req => ({ ok: deleteEpisode(req.params.id) })));

router.post('/health/metrics', writeJSON(req => addHealthMetric(req.body)));
router.patch('/health/metrics/:id', writeJSON(req => editHealthMetric(req.params.id, req.body)));
router.delete('/health/metrics/:id', writeJSON(req => ({ ok: deleteHealthMetric(req.params.id) })));

// ---------- 检查记录（体检 / 洗牙 等） ----------
router.post('/health/checkups', writeJSON(req => addCheckup(req.body)));
router.patch('/health/checkups/:id', writeJSON(req => editCheckup(req.params.id, req.body)));
router.delete('/health/checkups/:id', writeJSON(req => ({ ok: deleteCheckup(req.params.id) })));

// ---------- 经期记录 ----------
router.post('/health/periods', writeJSON(req => addPeriod(req.body)));
router.patch('/health/periods/:id', writeJSON(req => editPeriod(req.params.id, req.body)));
router.post('/health/periods/:id/finish', writeJSON(req => finishPeriod(req.params.id, req.body?.endDate)));
router.delete('/health/periods/:id', writeJSON(req => ({ ok: deletePeriod(req.params.id) })));

export default router;
