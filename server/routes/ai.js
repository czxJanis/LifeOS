import { writeJSON } from './write-json.js';
import express from 'express';
import { analyzeSection } from '../ai/analysis.js';
import { parseAiSettingsPatch } from '../ai/settings.js';
import { transact, updateSettings } from '../store.js';
import { chat, chatMessages, clearChat, createChat, deleteChat, deleteMemory, deleteMessage, getStatus, listChats, listMemories } from '../ai/index.js';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const router = express.Router();

// ---------- AI ----------
router.get('/ai/status', async (req, res) => res.json(await getStatus(req.query.refresh === '1')));
router.get('/ai/chats', (req, res) => res.json(listChats()));
router.post('/ai/chats', writeJSON(req => createChat(req.body?.title)));
router.delete('/ai/chats/:id', writeJSON(req => ({ ok: deleteChat(req.params.id), chats: listChats() })));
router.get('/ai/chats/:id/messages', (req, res) => res.json(chatMessages(req.params.id)));
router.delete('/ai/chats/:id/messages', writeJSON(req => ({ ok: clearChat(req.params.id) })));
router.delete('/ai/chats/:id/messages/:msgId', writeJSON(req => ({ ok: deleteMessage(req.params.id, req.params.msgId) })));
router.get('/ai/memories', (req, res) => res.json(listMemories()));
router.delete('/ai/memories/:id', writeJSON(req => ({ ok: deleteMemory(req.params.id) })));
router.patch('/ai/settings', async (req, res) => {
  const patch = parseAiSettingsPatch(req.body);
  const settings = transact(() => updateSettings(patch));
  res.json({ ok: true, status: await getStatus(true), settings: { ...settings, openaiKey: undefined } });
});

router.post('/ai/analysis/:section', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(await analyzeSection(req.params.section, req.body?.mode, { subjectId: req.body?.subjectId }));
});

router.post('/ai/chat', async (req, res) => {
  const message = (req.body?.message || '').toString().trim();
  const chatId = (req.body?.chatId || '').toString().trim() || undefined;
  const requestId = req.body?.requestId;
  if (requestId !== undefined && (typeof requestId !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(requestId))) {
    return res.status(400).json({ error: '发送请求编号无效' });
  }
  if (!message) return res.status(400).json({ error: '消息不能为空' });

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders?.();
  const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  send('start', { at: Date.now() });

  try {
    const result = await chat(message, chatId, { requestId });
    send('meta', { provider: result.provider, model: result.model, notice: result.notice, chatId: result.chatId, title: result.title });
    const chunks = result.reply.match(/([\s\S]{1,6})/g) || [];
    for (const chunk of chunks) {
      send('token', { text: chunk });
      await sleep(12);
    }
    for (const action of result.actions) {
      send('action', {
        type: action.type,
        summary: action.summary,
        entity: action.entity,
        label: action.label,
        id: action.record?.id || null,
      });
    }
    send('done', { ok: true });
  } catch (err) {
    send('error', { message: err.message });
  }
  res.end();
});

export default router;
