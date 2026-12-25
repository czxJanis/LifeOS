import { writeJSON } from './write-json.js';
import express from 'express';
import {
  createMood,
  createMilestone,
  createPerson,
  createRelation,
  deleteMood,
  deleteMilestone,
  deletePerson,
  deleteRelation,
  editMood,
  editMilestone,
  editPerson,
  editRelation,
  relationshipsOverview,
} from '../services/relationships.js';

const router = express.Router();

// ---------- 关系图谱 ----------
router.get('/relationships', (req, res) => res.json(relationshipsOverview()));

router.post('/persons', writeJSON(req => createPerson(req.body)));
router.patch('/persons/:id', writeJSON(req => editPerson(req.params.id, req.body)));
router.delete('/persons/:id', writeJSON(req => ({ ok: deletePerson(req.params.id) })));

router.post('/relations', writeJSON(req => createRelation(req.body)));
router.patch('/relations/:id', writeJSON(req => editRelation(req.params.id, req.body)));
router.delete('/relations/:id', writeJSON(req => ({ ok: deleteRelation(req.params.id) })));

// ---------- 大事记 ----------
router.post('/milestones', writeJSON(req => createMilestone(req.body)));
router.patch('/milestones/:id', writeJSON(req => editMilestone(req.params.id, req.body)));
router.delete('/milestones/:id', writeJSON(req => ({ ok: deleteMilestone(req.params.id) })));

// ---------- 情绪记录 ----------
router.post('/moods', writeJSON(req => createMood(req.body)));
router.patch('/moods/:id', writeJSON(req => editMood(req.params.id, req.body)));
router.delete('/moods/:id', writeJSON(req => ({ ok: deleteMood(req.params.id) })));

export default router;
