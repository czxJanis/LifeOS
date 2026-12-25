import { createHash } from 'node:crypto';
import { getDb, transact } from '../store.js';
import { extractActions } from './actions.js';
import { isPrivateMessage, systemPrompt } from './chat-context.js';
import { createMessage, recentMessages, resolveChat, saveChat, trackPendingMessage } from './chat-sessions.js';
import { executeBatch } from './execute-batch.js';
import { memoryAction, memoryAnswer, relevantMemories } from './memory.js';
import { completeForStatus } from './model.js';
import { historicalFinanceAnswer, offlineReply } from './offline.js';
import { amountIssue, FINANCE_WORDS, isFinancePlan } from './finance-language.js';
import { planAmountCorrection } from './record-target.js';
import { planEntries } from './entry-parser.js';
import { getStatus } from './status.js';
import { mayWrite } from './write-intent.js';

export { chatMessages, clearChat, createChat, deleteChat, deleteMemory, deleteMessage, listChats, listMemories } from './chat-sessions.js';
export { getStatus } from './status.js';
export { locateWithAI } from './location.js';

const offlineStatus = { provider: 'offline', model: '', ready: true };
const claimsSaved = /已保存|已记录|记录成功|记好了/;
const pendingRequests = new Map();
const commitActions = (actions, text, options) => executeBatch(actions, text, { ...options, durable: false });
const localRecordTypes = new Set([
  'add_balance',
  'add_transfer',
  'update_balance',
  'delete_balance',
  'update_transfer',
  'delete_transfer',
  'add_body_metric',
  'add_diary',
]);

function writeReply({ results, errors }) {
  if (!results.length) {
    return errors.length
      ? '尚未写入业务数据。' + errors.join('；')
      : '尚未写入业务数据。请补充具体内容，或明确要记录的模块与字段。';
  }
  const summary = results.map(action => '· ' + action.summary).join('\n');
  return `已保存 ${results.length} 项：\n${summary}${errors.length ? '\n未执行：' + errors.join('；') : ''}`;
}

async function respond(text, history, { statusProvider, generate }) {
  const explicitMemory = memoryAction(text);
  if (explicitMemory) {
    return () => {
      const result = commitActions([explicitMemory], text);
      return { reply: writeReply(result), actions: result.results, ...offlineStatus };
    };
  }

  const writable = mayWrite(text);
  const historical = !writable ? historicalFinanceAnswer(text) : '';
  if (historical) return { reply: historical, actions: [], ...offlineStatus };
  const correction = writable ? planAmountCorrection(text) : null;
  if (correction) {
    return () => {
      const result = correction.error ? { results: [], errors: [correction.error] } : commitActions([correction.action], text, { local: true });
      return { reply: writeReply(result), actions: result.results, ...offlineStatus };
    };
  }
  const entries = writable ? planEntries(text) : undefined;
  if (entries?.issue) return { reply: writeReply({ results: [], errors: [entries.issue] }), actions: [], ...offlineStatus };
  if (entries?.count === 1 && !entries.actions.length && FINANCE_WORDS.test(text)) {
    const issue = isFinancePlan(text) ? '预算或消费计划未作为已发生支出入账' : amountIssue(text);
    if (issue) return { reply: writeReply({ results: [], errors: [issue] }), actions: [], ...offlineStatus };
  }
  if (entries && (entries.localOnly || entries.count > 1 || entries.actions.some(action => localRecordTypes.has(action.type)))) {
    return () => ({ ...offlineReply(text, entries, commitActions), model: '' });
  }
  const memories = writable ? [] : relevantMemories(text);
  const recalled = memoryAnswer(text, memories);
  if (recalled && !writable && /记得|记忆|记住了/.test(text)) {
    return { reply: recalled, actions: [], ...offlineStatus };
  }

  const status = isPrivateMessage(text) ? offlineStatus : await statusProvider();
  let notice = status.ready ? '' : '大模型暂不可用，已切回离线速记。';
  if (status.ready && status.provider !== 'offline') {
    const previousQuestion = history.findLast(message => message.role === 'user')?.content;
    const prompt = systemPrompt({ question: text, previousQuestion, writable, memories: memories.filter(memory => !isPrivateMessage(memory)) });
    const messages = [
      { role: 'system', content: prompt },
      ...history,
      { role: 'user', content: text },
    ];
    let raw;
    try {
      raw = await generate(messages, status, { maxTokens: writable ? 2400 : 1200 });
    } catch {
      notice = '大模型暂不可用，已切回离线速记。';
    }

    if (raw) {
      const parsed = extractActions(raw);
      if (writable) {
        const candidates = parsed.actions.length ? parsed.actions : entries.actions;
        return () => {
          const result = commitActions(candidates, text);
          return { reply: writeReply(result), actions: result.results, provider: status.provider, model: status.model };
        };
      }
      if (parsed.text && !claimsSaved.test(parsed.text)) {
        return { reply: parsed.text, actions: [], provider: status.provider, model: status.model };
      }
    }
  }

  return () => {
    const fallback = offlineReply(text, entries, commitActions);
    return { ...fallback, reply: !writable && recalled ? recalled : fallback.reply, model: '', notice };
  };
}

async function processTurn(text, chatId, { statusProvider, generate }, receipt) {
  const originalSession = resolveChat(chatId, false);
  if (chatId && !originalSession) {
    throw new Error('会话已删除或不存在，请切换或新建会话后重试。');
  }
  const sessionId = originalSession?.id;
  const history = recentMessages(originalSession, 6)
    .filter(message => !isPrivateMessage(message.content))
    .map(message => ({ ...message, content: String(message.content || '').slice(0, 500) }));
  const userMessage = createMessage('user', text);
  const pending = trackPendingMessage(sessionId, userMessage);
  try {
    const prepared = await respond(text, history, { statusProvider, generate });
    return transact(() => {
      const existing = sessionId && resolveChat(sessionId, false);
      if (!pending.active() || (sessionId && !existing)) {
        throw new Error('这条消息或会话已清除，本次处理已取消');
      }
      const session = existing || resolveChat();
      saveChat(session, userMessage);
      const result = typeof prepared === 'function' ? prepared() : prepared;
      const assistant = createMessage('assistant', result.reply, result.actions.map(action => ({
        type: action.type,
        summary: action.summary,
        entity: action.entity,
        label: action.label,
        id: action.record?.id,
      })));
      Object.assign(assistant, { provider: result.provider, model: result.model, notice: result.notice });
      saveChat(session, assistant);
      if (receipt) {
        getDb().chatRequests[receipt.id] = { fingerprint: receipt.fingerprint, chatId: session.id, messageId: assistant.id };
      }
      return { ...result, chatId: session.id, title: session.title };
    });
  } finally {
    pending.release();
  }
}

function replayReceipt(receipt) {
  const session = resolveChat(receipt.chatId, false);
  const answer = session?.messages.find(message => message.id === receipt.messageId);
  return {
    chatId: session?.id,
    title: session?.title,
    provider: answer?.provider || 'offline',
    model: answer?.model || '',
    notice: answer?.notice || '',
    reply: answer?.content || '这条请求已处理，原回执已删除。',
    actions: (answer?.actions || []).map(action => ({ ...action, record: { id: action.id } })),
  };
}

export async function chat(message, chatId, { statusProvider = getStatus, generate = completeForStatus, requestId } = {}) {
  const text = String(message || '').trim();
  if (!text) throw new Error('消息不能为空');
  if (!requestId) return processTurn(text, chatId, { statusProvider, generate });
  const fingerprint = createHash('sha256').update(JSON.stringify([chatId || '', text])).digest('hex');
  const completed = getDb().chatRequests[requestId];
  const pending = pendingRequests.get(requestId);
  if ((completed || pending) && (completed || pending).fingerprint !== fingerprint) {
    throw new Error('这个发送请求编号已用于另一条消息');
  }
  if (completed) return replayReceipt(completed);
  if (pending) return pending.result;
  const result = processTurn(text, chatId, { statusProvider, generate }, { id: requestId, fingerprint });
  pendingRequests.set(requestId, { fingerprint, result });
  try {
    return await result;
  } finally {
    pendingRequests.delete(requestId);
  }
}
