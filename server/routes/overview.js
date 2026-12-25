import { Router } from 'express';
import { CATEGORIES } from '../services/finance.js';
import { PARTS } from '../services/fitness.js';
import { overview } from '../services/overview.js';
import { todayISO } from '../store.js';

const BUCKETS = [
  { key: 'savings', label: '储蓄' },
  { key: 'daily', label: '日常消费' },
];

const router = Router();
router.get('/meta', (req, res) => {
  res.json({ categories: CATEGORIES, parts: PARTS, buckets: BUCKETS, today: todayISO() });
});


router.get('/overview', (req, res) => res.json(overview()));
export default router;
