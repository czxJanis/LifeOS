import { changeEntry } from './queue.js';
import { send } from './api.js';

async function syncEntries(ids) {
  let saved = 0;
  let failed = 0;
  for (const id of ids) {
    const entry = await changeEntry(id, row => row.state === 'pending' ? { ...row, attempted: true } : undefined);
    if (!entry) continue;
    const { kind, date, data } = entry;
    let receipt;
    try {
      receipt = kind === 'trip'
        ? await send('/api/trip-intake', { id, kind, date, data }, 30_000)
        : await send('/api/intake', { id, kind, date, data });
      if (receipt?.id !== id || !Array.isArray(receipt.entries) || !receipt.entries.length ||
          !receipt.entries.every(row => typeof row?.summary === 'string')) {
        throw new Error('未收到有效回执');
      }
    } catch (error) {
      if ([400, 409, 413, 422].includes(error.status)) {
        const updated = await changeEntry(id, row => row.state === 'pending' ? { ...row, state: 'failed', error: error.message } : undefined);
        if (updated) failed++;
        continue;
      }
      return { saved, failed, issue: error.status === 401 ? 'pair' : 'unreachable' };
    }
    const confirmed = await changeEntry(id, row => row.state === 'pending' ? {
      id, kind, date, createdAt: row.createdAt, state: 'synced',
      summaries: receipt.entries.map(result => result.summary),
    } : undefined);
    if (confirmed) saved += receipt.entries.length;
  }
  return { saved, failed };
}

export function syncQueue(ids) {
  // Browsers with Web Locks avoid concurrent queue processing across tabs.
  if (navigator.locks) {
    return navigator.locks.request('lifeos-mobile-sync', { ifAvailable: true }, lock => lock ? syncEntries(ids) : { saved: 0, failed: 0 });
  }
  return syncEntries(ids);
}
