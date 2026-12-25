import { writeJSON } from './write-json.js';
import express from 'express';
import { randomUUID } from 'node:crypto';
import { removeFilesAfterCommit, stageFile } from '../lib/file-commit.js';
import path from 'node:path';
import { addVaultCard, createSubscription, createVaultAccount, deleteSubscription, deleteVaultAccount, editSubscription, editVaultAccount, getVaultAccount, removeVaultCard, vaultOverview } from '../services/vault.js';
import { UPLOAD_DIR, VAULT_DIR, decodeFile, sendStoredFile, safeName, storedPath } from '../lib/uploads.js';

const router = express.Router();

// ---------- 密码 & 续费 ----------
router.get('/vault', (req, res) => res.json(vaultOverview()));
router.post('/vault/accounts', writeJSON(req => createVaultAccount(req.body)));
router.patch('/vault/accounts/:id', writeJSON(req => editVaultAccount(req.params.id, req.body)));
router.delete('/vault/accounts/:id', writeJSON((req, context) => {
  const account = getVaultAccount(req.params.id);
  const ok = deleteVaultAccount(req.params.id);
  if (ok) removeFilesAfterCommit((account?.cards || []).map(card => storedPath(UPLOAD_DIR, card.file)), context);
  return { ok };
}));
router.post('/vault/accounts/:id/cards', writeJSON((req, context) => {
  const account = getVaultAccount(req.params.id);
  if (!account) throw Object.assign(new Error('账号不存在'), { status: 404 });
  if ((account.cards || []).length >= 4) throw new Error('最多上传 4 张卡片');
  const { buf, ext, mime } = decodeFile(req.body?.dataUrl, { max: 10 * 1024 * 1024, allow: ['png', 'jpg', 'webp'] });
  const name = account.id + '-' + randomUUID() + '.' + ext;
  stageFile(storedPath(path.join(VAULT_DIR, account.id), name), buf, context);
  return addVaultCard(account.id, { file: 'vault/' + account.id + '/' + name, name: safeName(req.body?.name || '卡片.' + ext), mime, size: buf.length });
}));
router.delete('/vault/accounts/:id/cards/:index', writeJSON((req, context) => {
  const removed = removeVaultCard(req.params.id, Number(req.params.index));
  if (removed?.file && !getVaultAccount(req.params.id)?.cards?.some(card => card.file === removed.file)) {
    removeFilesAfterCommit([storedPath(UPLOAD_DIR, removed.file)], context);
  }
  return { ok: true };
}));
router.get('/vault/accounts/:id/cards/:index/file', (req, res) => {
  const card = getVaultAccount(req.params.id)?.cards?.[Number(req.params.index)];
  if (!card) return res.status(404).json({ error: '卡片不存在' });
  res.setHeader('Cache-Control', 'no-store');
  sendStoredFile(res, card.file, req.query.download === '1' ? card.name : undefined);
});
router.post('/vault/subscriptions', writeJSON(req => createSubscription(req.body)));
router.patch('/vault/subscriptions/:id', writeJSON(req => editSubscription(req.params.id, req.body)));
router.delete('/vault/subscriptions/:id', writeJSON(req => ({ ok: deleteSubscription(req.params.id) })));

export default router;
