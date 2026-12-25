import express from 'express';
import { rpgOverview } from '../services/rpg.js';

const router = express.Router();

// ---------- RPG ----------
router.get('/rpg', (req, res) => res.json(rpgOverview()));

export default router;
