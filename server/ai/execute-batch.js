import { executeAction, normalizeType } from './actions.js';
import { verifyModelPatch } from './record-patch.js';
import { verifyActionTarget } from './record-target.js';
import { validateActionIntent } from './write-intent.js';
import { transact } from '../store.js';

export function executeBatch(actions, message, { local = false, durable = true, source } = {}) {
  if (!actions.length) return { results: [], errors: [] };
  const run = () => {
    const results = [], errors = [];
    if (actions.length > 20) errors.push('单条消息最多写入20项，其余项目未执行');
    for (const action of actions.slice(0,20)) {
      try {
        const type = normalizeType(action?.type || action?.action || action?.name);
        validateActionIntent(message, type, !local);
        const data = action.data || action.args || action.payload;
        verifyActionTarget(type, data, message);
        if (!local) verifyModelPatch(type, data, message);
        results.push(executeAction(action, { source }));
      } catch (error) { errors.push(error.message); }
    }
    return { results, errors };
  };
  return durable ? transact(run) : run();
}
