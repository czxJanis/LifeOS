import { notifyChanged } from './http';
import { readEvents } from './sse';

type ChatHandlers = {
  onMeta?: (data: { provider: string; model: string; notice?: string; chatId?: string; title?: string }) => void;
  onToken?: (text: string) => void;
  onAction?: (action: { type: string; summary: string; entity: string; label?: string; id?: string | null }) => void;
  onDone?: () => void;
  onError?: (message: string) => void;
};

type PendingChat = { requestId: string; fingerprint: string; chatId?: string; resolvedChatId?: string };
const pendingKey = 'lifeos:pending-chat';
let memoryPending: PendingChat[] = [];

function pending(): PendingChat[] {
  try {
    const saved = sessionStorage.getItem(pendingKey);
    const parsed = saved ? JSON.parse(saved) : memoryPending;
    return Array.isArray(parsed) ? parsed : memoryPending;
  } catch {
    return memoryPending;
  }
}

function remember(entry: PendingChat, keep: boolean) {
  const next = pending().filter(item => item.requestId !== entry.requestId);
  if (keep) next.push(entry);
  memoryPending = next.slice(-20);
  try {
    if (memoryPending.length) sessionStorage.setItem(pendingKey, JSON.stringify(memoryPending));
    else sessionStorage.removeItem(pendingKey);
  } catch {
    // The in-memory pointer still protects retries in the current page.
  }
}

async function prepare(message: string, chatId?: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(message));
  const fingerprint = Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
  const previous = pending().find(item => item.fingerprint === fingerprint &&
    (item.chatId === chatId || item.resolvedChatId === chatId || (!item.chatId && !item.resolvedChatId)));
  const entry = previous || { requestId: crypto.randomUUID(), fingerprint, chatId };
  remember(entry, true);
  return entry;
}

export async function streamChat(message: string, chatId: string | undefined, handlers: ChatHandlers) {
  const entry = await prepare(message, chatId);
  const res = await fetch('/api/ai/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, chatId: entry.chatId, requestId: entry.requestId }),
  });
  if (!res.ok) {
    if (res.status >= 400 && res.status < 500) remember(entry, false);
    let error = `请求失败（${res.status}）`;
    try { error = (await res.json())?.error || error; } catch { /* Retain HTTP error. */ }
    throw new Error(error);
  }
  if (!res.body) throw new Error('浏览器不支持流式响应');

  try {
    for await (const { event, data } of readEvents(res.body)) {
      let payload;
      try { payload = JSON.parse(data); } catch { continue; }
      if (event === 'meta') {
        if (payload.chatId) {
          entry.resolvedChatId = payload.chatId;
          remember(entry, true);
        }
        handlers.onMeta?.(payload);
      }
      if (event === 'token') handlers.onToken?.(payload.text || '');
      if (event === 'action') handlers.onAction?.(payload);
      if (event === 'done') {
        remember(entry, false);
        handlers.onDone?.();
        return;
      }
      if (event === 'error') {
        handlers.onError?.(payload.message);
        return;
      }
    }
    throw new Error('连接中断，未收到完整回执。重发同一句可查询原处理结果。');
  } finally {
    notifyChanged();
  }
}
