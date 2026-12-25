import { writeJSON } from './write-json.js';
import express from 'express';
import { addBodyMetric, bodySummary, deleteBodyMetric, editBodyMetric, updateProfile } from '../services/body.js';
import { deleteBodyModel, saveBodyModel, sendBodyModel } from '../services/body-models.js';

const router = express.Router();

// ---------- 身材 ----------
router.get('/body', (req, res) => res.json(bodySummary()));
router.get('/body/model/:gender', (req, res) => sendBodyModel(req.params.gender, res));
router.post('/body/model', writeJSON(req => saveBodyModel(req.body || {})));
router.delete('/body/model/:gender', writeJSON(req => deleteBodyModel(req.params.gender)));
router.put('/body/profile', writeJSON(req => updateProfile(req.body)));
router.post('/body/metrics', writeJSON(req => addBodyMetric(req.body)));
router.patch('/body/metrics/:id', writeJSON(req => editBodyMetric(req.params.id, req.body)));
router.delete('/body/metrics/:id', writeJSON(req => ({ ok: deleteBodyMetric(req.params.id) })));

export default router;
