import { Router } from 'express';
import { getAutostart, setAutostart } from '../services/autostart.js';

const router = Router();

// ---------- 开机自启动（管理 Windows「启动」文件夹里的快捷方式） ----------
router.get('/settings/autostart', (req, res) => res.json(getAutostart()));
router.put('/settings/autostart', (req, res) => res.json(setAutostart(!!req.body?.enabled)));

export default router;
