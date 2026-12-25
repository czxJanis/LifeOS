import { writeJSON } from './write-json.js';
import express from 'express';
import { randomUUID } from 'node:crypto';
import { removeFilesAfterCommit, stageFile } from '../lib/file-commit.js';
import { addCredentialFile, createCredential, credentialsOverview, deleteCredential, editCredential, getCredential, removeCredentialFile } from '../services/credentials.js';
import { UPLOAD_DIR, CREDENTIAL_DIR, decodeFile, sendStoredFile, safeName, storedPath } from '../lib/uploads.js';

const router = express.Router();
const MAX_FILES = 10;
const FILE_OPTIONS = { max: 6 * 1024 * 1024, allow: ['png', 'jpg', 'webp', 'gif', 'pdf'] };

// ---------- 证件 ----------
router.get('/credentials', (req, res) => res.json(credentialsOverview()));
router.post('/credentials', writeJSON((req, context) => {
  const files = req.body?.files ?? [];
  if (!Array.isArray(files)) throw new Error('附件必须为列表');
  if (files.length > MAX_FILES) throw new Error(`最多上传 ${MAX_FILES} 个文件`);
  const decoded = files.map(dataUrl => decodeFile(dataUrl, FILE_OPTIONS));
  const record = createCredential({ ...req.body, files: [] });
  const uploaded = [];
  for (const { buf, ext, mime } of decoded) {
    const name = `${record.id}-${uploaded.length}.${ext}`;
    stageFile(storedPath(CREDENTIAL_DIR, name), buf, context);
    uploaded.push({ file: `credentials/${name}`, name: safeName(`${record.title}.${ext}`), mime, size: buf.length });
  }
  const updated = uploaded.length ? editCredential(record.id, { files: uploaded }) : record;
  return updated;
}));
router.patch('/credentials/:id', writeJSON(req => editCredential(req.params.id, req.body)));
router.delete('/credentials/:id', writeJSON((req, context) => {
  const item = getCredential(req.params.id);
  const ok = deleteCredential(req.params.id);
  if (ok) removeFilesAfterCommit((item?.files || []).map(file => storedPath(UPLOAD_DIR, file.file)), context);
  return { ok };
}));
router.post('/credentials/:id/files', writeJSON((req, context) => {
  const item = getCredential(req.params.id);
  if (!item) throw Object.assign(new Error('证件不存在'), { status: 404 });
  if ((item.files || []).length >= MAX_FILES) throw new Error(`最多上传 ${MAX_FILES} 个文件`);
  const { buf, ext, mime } = decodeFile(req.body?.dataUrl, FILE_OPTIONS);
  const name = item.id + '-' + randomUUID() + '.' + ext;
  stageFile(storedPath(CREDENTIAL_DIR, name), buf, context);
  const file = { file: 'credentials/' + name, name: safeName(item.title + '.' + ext), mime, size: buf.length };
  return addCredentialFile(item.id, file);
}));
router.delete('/credentials/:id/files/:index', writeJSON((req, context) => {
  const removed = removeCredentialFile(req.params.id, Number(req.params.index));
  if (removed?.file && !getCredential(req.params.id)?.files?.some(file => file.file === removed.file)) {
    removeFilesAfterCommit([storedPath(UPLOAD_DIR, removed.file)], context);
  }
  return { ok: true };
}));
router.get('/credentials/:id/files/:index', (req, res) => {
  const item = getCredential(req.params.id);
  const file = item?.files?.[Number(req.params.index)];
  if (!file) return res.status(404).json({ error: '文件不存在' });
  sendStoredFile(res, file.file, req.query.download === '1' ? file.name : undefined);
});

export default router;
