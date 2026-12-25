/** 数据变更 SSE 广播：任意写入落盘后，通知所有已连接的桌面端窗口刷新当前页面。 */
const clients = new Set();
let pending = false;
const MERGE_MS = 50;

export function subscribe(res) {
  clients.add(res);
  res.on('close', () => clients.delete(res));
  res.on('error', () => clients.delete(res));
}

export function broadcast() {
  if (pending) return;
  pending = true;
  setTimeout(() => {
    pending = false;
    if (!clients.size) return;
    const payload = `event: data-changed\ndata: ${JSON.stringify({ at: new Date().toISOString() })}\n\n`;
    for (const res of clients) {
      try {
        res.write(payload);
      } catch {
        clients.delete(res);
      }
    }
  }, MERGE_MS);
}
