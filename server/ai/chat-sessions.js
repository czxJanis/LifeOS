import { getDb, save, transact, uid } from '../store.js';

const pendingMessages = new Map();

const WELCOME = {
  id: 'msg_welcome',
  role: 'assistant',
  content:
    '你好，我是你的生活助理。\n可以直接对我说「今天午餐花了 35 元」「体重 59.6kg」「高位下拉 32kg 3 组 10 次」「画画 1 小时」，我会自动记到对应的账本里；也可以问我「这个月花了多少」「我的身材评价如何」。',
};

function ensureChats() {
  const db = getDb();
  if (!Array.isArray(db.chats)) db.chats = [];
  return db.chats;
}

export function resolveChat(chatId, createIfMissing = true) {
  const chats = ensureChats();
  let target = chatId ? chats.find((c) => c.id === chatId) : chats[chats.length - 1];
  if (!target && createIfMissing) {
    target = { id: uid('chat'), title: '新会话', createdAt: new Date().toISOString(), messages: [] };
    chats.push(target);
    save();
  }
  return target;
}

export function listChats() {
  return ensureChats()
    .map((c) => ({
      id: c.id,
      title: c.title || '新会话',
      createdAt: c.createdAt,
      count: (c.messages || []).filter((m) => m.role === 'user').length,
      lastAt: c.messages?.length ? c.messages[c.messages.length - 1].at : c.createdAt,
      preview: c.messages?.length ? String(c.messages[c.messages.length - 1].content || '').slice(0, 40) : '',
    }))
    .sort((a, b) => String(b.lastAt).localeCompare(String(a.lastAt)));
}

export function createChat(title) {
  const chats = ensureChats();
  const chat = { id: uid('chat'), title: (title || '').trim() || '新会话', createdAt: new Date().toISOString(), messages: [] };
  chats.push(chat);
  save();
  return { id: chat.id, title: chat.title, createdAt: chat.createdAt, count: 0, lastAt: chat.createdAt, preview: '' };
}

export function deleteChat(chatId) {
  return transact(({ afterCommit }) => {
    const db = getDb();
    const chats = ensureChats();
    db.chats = chats.filter(c => c.id !== chatId);
    if (db.chats.length === chats.length) return false;
    save();
    afterCommit(() => pendingMessages.delete(chatId));
    return true;
  });
}

export function chatMessages(chatId) {
  const chat = resolveChat(chatId, false);
  const messages = [...(chat?.messages || []), ...(pendingMessages.get(chatId)?.values() || [])];
  if (!messages.length) return [{ ...WELCOME, at: new Date().toISOString() }];
  return messages.slice(-60);
}

export function deleteMessage(chatId, msgId) {
  return transact(({ afterCommit }) => {
    const chat = resolveChat(chatId, false);
    if (!chat) return false;
    const pending = pendingMessages.get(chatId);
    if (pending?.has(msgId)) {
      afterCommit(() => pending.delete(msgId));
      return true;
    }
    const before = (chat.messages || []).length;
    chat.messages = (chat.messages || []).filter(m => m.id !== msgId);
    if (chat.messages.length === before) return false;
    save();
    return true;
  });
}

export function clearChat(chatId) {
  return transact(({ afterCommit }) => {
    const chat = resolveChat(chatId, false);
    if (!chat) return true;
    chat.messages = [];
    save();
    afterCommit(() => pendingMessages.delete(chatId));
    return true;
  });
}

export function listMemories() {
  return (getDb().memories || []).slice().sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

export function deleteMemory(id) {
  const db = getDb();
  const before = (db.memories || []).length;
  db.memories = (db.memories || []).filter((m) => m.id !== id);
  if (db.memories.length !== before) save();
  return db.memories.length !== before;
}

export function recentMessages(chat, limit = 10) {
  return (chat?.messages || [])
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .slice(-limit)
    .map((m) => ({ role: m.role, content: m.content }));
}

export function createMessage(role, content, actions = []) {
  return {
    id: `msg_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    role,
    content,
    at: new Date().toISOString(),
    ...(actions.length ? { actions } : {}),
  };
}

export function trackPendingMessage(chatId, message) {
  if (!chatId) return { active: () => true, release: () => {} };
  const messages = pendingMessages.get(chatId) || new Map();
  pendingMessages.set(chatId, messages);
  messages.set(message.id, message);
  return {
    active: () => pendingMessages.get(chatId) === messages && messages.has(message.id),
    release: () => {
      messages.delete(message.id);
      if (!messages.size && pendingMessages.get(chatId) === messages) pendingMessages.delete(chatId);
    },
  };
}

export function saveChat(chat, message) {
  if (!chat.messages) chat.messages = [];
  chat.messages.push(message);
  if (message.role === 'user' && (!chat.title || chat.title === '新会话')) {
    chat.title = message.content.slice(0, 16) || '新会话';
  }
  save();
  return message;
}
