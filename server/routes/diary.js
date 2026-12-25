import { writeJSON } from './write-json.js';
import express from 'express';
import { createDiary, deleteDiary, diaryOverview, editDiary } from '../services/diary.js';

const router = express.Router();

// ---------- 日记 ----------
router.get('/diaries', (req, res) => res.json(diaryOverview()));
router.post('/diaries', writeJSON(req => createDiary(req.body)));
router.patch('/diaries/:id', writeJSON(req => editDiary(req.params.id, req.body)));
router.delete('/diaries/:id', writeJSON(req => ({ ok: deleteDiary(req.params.id) })));

export default router;
