import path from 'node:path';
import { createApp } from './app.js';
import { DATA_DIR, ROOT } from './config.js';
import { startMobileListener } from './mobile/listener.js';
import { syncRecurringTransactions } from './services/finance.js';
import { flush, getDb } from './store.js';
import { assertDataDirectory } from './storage/data-location.js';
import { acquireDataLock } from './storage/data-lock.js';

const PORT = Number(process.env.PORT) || 5180;
const HOST = process.env.HOST || '127.0.0.1';

const unlock = acquireDataLock(DATA_DIR);
process.once('exit', () => {
  try { unlock(); } catch (error) { console.error('[store] 无法清理数据锁：', error.message); }
});

assertDataDirectory(DATA_DIR);
getDb();

function refreshBilling() {
  try {
    syncRecurringTransactions();
  } catch (error) {
    console.error('[finance] 自动续费同步失败：', error.message);
  }
}

refreshBilling();
const billingTimer = setInterval(refreshBilling, 60_000);
billingTimer.unref();
const server = createApp().listen(PORT, HOST, () => {
  console.log(`Life OS · http://127.0.0.1:${PORT} · 数据文件 ${path.join(DATA_DIR, 'db.json')}`);
});
const mobile = startMobileListener(DATA_DIR, path.join(ROOT, 'client', 'mobile'));

let closing = false;
function shutdown() {
  if (closing) return;
  closing = true;
  clearInterval(billingTimer);
  server.close();
  mobile?.close();
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
process.on('beforeExit', () => {
  try {
    flush();
  } catch (error) {
    console.error('[store] 退出前保存失败：', error.message);
    process.exitCode = 1;
  }
});
