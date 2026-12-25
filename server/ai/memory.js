import { getDb } from '../store.js';

const MEMORY_QUERY = /(?:记得|记住了|还记得|记忆|我的偏好)/;

export function memoryAction(text) {
  if (/[？?]$/.test(text)) return null;
  const remember = text.match(/^(?:请\s*)?(?:帮我\s*)?记住[:：]?\s*(.{2,200})$/);
  if (remember) return { type: 'remember', data: { text: remember[1].trim() } };
  const forget = text.match(/^(?:请\s*)?(?:帮我\s*)?(?:忘掉|别记了?|忘记)[:：]?\s*(.{1,100})$/);
  return forget ? { type: 'forget', data: { text: forget[1].trim() } } : null;
}

function terms(text) {
  const normalized = String(text || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  return new Set(Array.from({ length: Math.max(0, normalized.length - 1) }, (_, i) => normalized.slice(i, i + 2)));
}

export function relevantMemories(text) {
  const query = terms(text);
  const ranked = (getDb().memories || [])
    .map(memory => {
      const matches = [...terms(memory.text)].filter(term => query.has(term)).length;
      return { text: memory.text, matches };
    })
    .filter(memory => memory.matches >= 2)
    .sort((a, b) => b.matches - a.matches);
  const cutoff = ranked[0]?.matches || 0;
  return ranked.filter(memory => memory.matches >= cutoff)
    .slice(0, 3)
    .map(memory => memory.text);
}

export function memoryAnswer(text, matches) {
  if (/记得(?:什么|哪些)|记住了(?:什么|哪些)|(?:列出|查看|有哪些).{0,8}记忆|我的(?:长期)?记忆/.test(text)) {
    const memories = (getDb().memories || []).slice(-10);
    return memories.length
      ? '最近记住的内容：\n' + memories.map(memory => '· ' + memory.text).join('\n')
      : '目前还没有长期记忆。可以说「记住：我喜欢周日复盘」。';
  }
  if (!matches.length) return MEMORY_QUERY.test(text) ? '没有找到相关记忆。可以换个关键词，或在 AI 设置里查看长期记忆。' : '';
  return '你之前让我记住过：\n' + matches.map(memory => '· ' + memory).join('\n');
}
