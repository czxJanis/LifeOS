import { getDb, insert, list, remove, todayISO, transact, update } from '../store.js';
import { isValidDate, recentWeeks, shiftDate } from '../lib/dates.js';
import { removeFilesAfterCommit } from '../lib/file-commit.js';
import { HOBBY_AVATAR_DIR, storedPath } from '../lib/uploads.js';
import { createTransaction, deleteTransaction, editTransaction } from './finance.js';

export function hobbiesOverview() {
  const db = getDb();
  const logs = list('hobbyLogs').sort((a, b) => (b.date > a.date ? 1 : b.date < a.date ? -1 : 0));

  // 爱好支出：优先按 hobbyId 关联记账，兼容历史「爱好/学习」分类的支出
  const spendRows = db.transactions.filter((t) => t.type === 'expense' && (t.hobbyId || t.category === '爱好' || t.category === '学习'));
  const spendOf = (hobbyId) => spendRows.filter((t) => t.hobbyId === hobbyId).reduce((acc, t) => acc + (Number(t.amount) || 0), 0);

  const hobbies = list('hobbies').map((h) => {
    const own = logs.filter((l) => l.hobbyId === h.id);
    const totalMinutes = own.reduce((acc, l) => acc + (Number(l.minutes) || 0), 0);
    const outputs = own.filter((l) => l.output);
    const uniqueDays = new Set(own.map((l) => l.date));
    return {
      ...h,
      totalMinutes,
      sessions: uniqueDays.size,
      outputCount: outputs.length,
      spend: Math.round(spendOf(h.id) * 100) / 100,
      lastAt: own[0]?.date || null,
      recentOutputs: outputs.slice(0, 4),
    };
  });

  const weeks = recentWeeks(todayISO(), 8);
  const weekly = weeks.map((week) => {
    const endStr = shiftDate(week, 6);
    const rows = logs.filter((l) => l.date >= week && l.date <= endStr);
    return {
      week,
      minutes: rows.reduce((acc, l) => acc + (Number(l.minutes) || 0), 0),
      outputs: rows.filter((l) => l.output).length,
    };
  });

  const hobbySpend = spendRows.reduce((acc, t) => acc + (Number(t.amount) || 0), 0);

  const totalMinutes = hobbies.reduce((acc, h) => acc + h.totalMinutes, 0);
  const outputCount = hobbies.reduce((acc, h) => acc + h.outputCount, 0);
  const activeDays = new Set(logs.map((l) => l.date)).size;

  return {
    hobbies,
    logs,
    weekly,
    stats: {
      totalMinutes,
      totalHours: Math.round((totalMinutes / 60) * 10) / 10,
      outputCount,
      activeDays,
      hobbySpend,
      avgSession: logs.length ? Math.round(totalMinutes / logs.length) : 0,
    },
    recentOutputs: logs.filter((l) => l.output).slice(0, 6),
  };
}

export function createHobby(input) {
  const name = (input.name || '').trim();
  if (!name) throw new Error('爱好名称不能为空');
  return insert(
    'hobbies',
    {
      name,
      category: (input.category || '其他').slice(0, 20),
      status: (input.status || '入门').slice(0, 20),
      startedAt: isValidDate(input.startedAt) ? input.startedAt : todayISO(),
      note: (input.note || '').slice(0, 200),
    },
    'hb',
  );
}

export function editHobby(id, patch) {
  return update('hobbies', id, {
    ...(patch.name !== undefined ? { name: patch.name } : {}),
    ...(patch.category !== undefined ? { category: patch.category } : {}),
    ...(patch.status !== undefined ? { status: patch.status } : {}),
    ...(patch.startedAt !== undefined && isValidDate(patch.startedAt) ? { startedAt: patch.startedAt } : {}),
    ...(patch.note !== undefined ? { note: patch.note } : {}),
  });
}

export function deleteHobby(id) {
  return transact(context => {
    const hobby = getHobby(id);
    const avatar = hobby?.avatarFile ? storedPath(HOBBY_AVATAR_DIR, hobby.avatarFile) : null;
    const db = getDb();
    const ownLogs = db.hobbyLogs.filter((l) => l.hobbyId === id);
    ownLogs.forEach((l) => {
      if (l.transactionId) deleteTransaction(l.transactionId);
    });
    db.hobbyLogs = db.hobbyLogs.filter((l) => l.hobbyId !== id);
    db.transactions = db.transactions.filter((t) => t.hobbyId !== id);
    const removed = remove('hobbies', id);
    if (removed && avatar) removeFilesAfterCommit([avatar], context);
    return removed;
  });
}

export function getHobby(id) {
  return getDb().hobbies.find((h) => h.id === id) || null;
}

export function setHobbyAvatar(id, file) {
  if (!getHobby(id)) throw new Error('爱好不存在');
  return update('hobbies', id, { avatarFile: file });
}

export function clearHobbyAvatar(id) {
  return update('hobbies', id, { avatarFile: null });
}

function hobbyTxnNote(hobbyName, output) {
  return `${hobbyName}${output ? ` · ${output}` : ''}`.slice(0, 120);
}

export function createHobbyLog(input) {
  const db = getDb();
  let hobbyId = input.hobbyId;
  if (!hobbyId && input.hobby) {
    const match = db.hobbies.find((h) => h.name === input.hobby || h.name.includes(input.hobby));
    if (match) hobbyId = match.id;
  }
  const hobby = db.hobbies.find((h) => h.id === hobbyId);
  if (!hobby) throw new Error('请选择要记录的爱好');
  // 只记消费（例如购买工具或材料）时允许不填投入时长，两者至少填一项
  const rawMinutes = Number(input.minutes);
  const minutes = Number.isFinite(rawMinutes) && rawMinutes > 0 ? Math.round(rawMinutes) : 0;
  const date = isValidDate(input.date) ? input.date : todayISO();
  const output = (input.output || '').slice(0, 80);
  const cost = Math.max(0, Math.round((Number(input.cost) || 0) * 100) / 100);
  if (!minutes && !cost) throw new Error('请填写投入时长或支出，至少一项');

  let transactionId = null;
  if (cost > 0) {
    const txn = createTransaction({
      type: 'expense',
      amount: cost,
      category: '爱好',
      note: hobbyTxnNote(hobby.name, output),
      date,
      hobbyId,
      source: 'hobby',
    });
    transactionId = txn.id;
  }

  return insert(
    'hobbyLogs',
    {
      hobbyId,
      date,
      minutes,
      cost,
      transactionId,
      output,
      note: (input.note || '').slice(0, 120),
      source: input.source || 'manual',
    },
    'hlog',
  );
}

export function editHobbyLog(id, patch) {
  const db = getDb();
  const current = db.hobbyLogs.find((l) => l.id === id);
  if (!current) throw new Error('记录不存在');

  const next = {
    ...(patch.hobbyId !== undefined ? { hobbyId: patch.hobbyId } : {}),
    ...(patch.date !== undefined && isValidDate(patch.date) ? { date: patch.date } : {}),
    ...(patch.minutes !== undefined ? { minutes: Math.max(0, Math.round(Number(patch.minutes) || 0)) } : {}),
    ...(patch.output !== undefined ? { output: patch.output } : {}),
    ...(patch.note !== undefined ? { note: patch.note } : {}),
    ...(patch.cost !== undefined ? { cost: Math.max(0, Math.round((Number(patch.cost) || 0) * 100) / 100) } : {}),
  };
  const merged = { ...current, ...next };
  if (!(Number(merged.minutes) > 0) && !(Number(merged.cost) > 0)) throw new Error('请填写投入时长或支出，至少一项');
  const hobby = db.hobbies.find((h) => h.id === merged.hobbyId);
  const note = hobbyTxnNote(hobby?.name || '爱好', merged.output);

  let transactionId = current.transactionId || null;
  if (merged.cost > 0) {
    if (transactionId) {
      editTransaction(transactionId, {
        amount: merged.cost,
        date: merged.date,
        note,
        category: '爱好',
        hobbyId: merged.hobbyId,
        source: 'hobby',
      });
    } else {
      const txn = createTransaction({
        type: 'expense',
        amount: merged.cost,
        category: '爱好',
        note,
        date: merged.date,
        hobbyId: merged.hobbyId,
        source: 'hobby',
      });
      transactionId = txn.id;
    }
  } else if (transactionId) {
    deleteTransaction(transactionId);
    transactionId = null;
  }

  return update('hobbyLogs', id, { ...next, transactionId });
}

export function deleteHobbyLog(id) {
  const log = getDb().hobbyLogs.find((l) => l.id === id);
  if (log?.transactionId) deleteTransaction(log.transactionId);
  return remove('hobbyLogs', id);
}
