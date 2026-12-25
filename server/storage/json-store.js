import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';

/** No disk writes on read. Corrupt files are never replaced with defaults. First run starts from an empty database. */
export function createJsonStore({ file, defaults, migrate = () => {}, delay = 30, onError = console.error, onChange }) {
  let db;
  let timer;
  let dirty = false;
  let transaction;
  function get() {
    if (db) return db;
    let loaded;
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('数据文件格式无效');
      loaded = { ...defaults(), ...parsed };
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      loaded = defaults();
    }
    migrate(loaded);
    db = loaded;
    return db;
  }
  function persist() {
    clearTimeout(timer);
    timer = undefined;
    if (!dirty) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(get(), null, 2), { encoding: 'utf8', flush: true });
    fs.renameSync(tmp, file);
    dirty = false;
    if (onChange) { try { onChange(); } catch (error) { onError('[store] 变更通知失败：', error); } }
  }
  function save() {
    get();
    dirty = true;
    if (transaction) {
      transaction.changed = true;
      return;
    }
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      try { flush(); } catch (err) { onError('[store] 保存失败，内存更改仍待保存：', err); }
    }, delay);
  }
  function flush() {
    if (!transaction) persist();
  }

  function runHooks(hooks) {
    for (const hook of hooks) {
      try { hook(); } catch (error) { onError('[store] 附件清理失败：', error); }
    }
  }

  function transact(action) {
    if (transaction) return action(transaction);
    const current = get();
    const before = structuredClone(current);
    const wasDirty = dirty;
    const committed = [];
    const rolledBack = [];
    transaction = {
      changed: false,
      afterCommit: hook => committed.push(hook),
      afterRollback: hook => rolledBack.push(hook),
    };

    let result;
    try {
      result = action(transaction);
      if (result && typeof result.then === 'function') throw new Error('数据提交需要同步操作');
      try {
        if (transaction.changed) persist();
      } catch (cause) {
        const error = new Error('保存失败，本次操作已撤回，请检查数据目录后重试。', { cause });
        error.status = 500;
        throw error;
      }
    } catch (error) {
      for (const key of Object.keys(current)) if (!Object.hasOwn(before, key)) delete current[key];
      for (const key of Object.keys(before)) if (!isDeepStrictEqual(current[key], before[key])) current[key] = before[key];
      dirty = wasDirty;
      transaction = undefined;
      if (wasDirty) save();
      runHooks(rolledBack.reverse());
      throw error;
    }
    transaction = undefined;
    runHooks(committed);
    return result;
  }

  function reset() {
    const fresh = defaults();
    migrate(fresh);
    if (transaction) throw new Error('不能在数据提交期间重置数据库');
    db = fresh;
    dirty = true;
    flush();
    return db;
  }
  return { get, save, flush, transact, reset };
}
