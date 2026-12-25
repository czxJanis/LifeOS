import { DATA_CHANGED } from './http';

let source: EventSource | null = null;

/**
 * 建立与服务端的常驻 SSE 连接。任意设备（手机或其他电脑端窗口）写入数据后，
 * 服务端会推送 data-changed 事件，这里转成本地 DATA_CHANGED 事件，
 * 复用 useFetch 现有的刷新逻辑（60ms 合并），让当前页面自动更新。
 * EventSource 断线后会自动重连。
 */
export function connectDataEvents() {
  if (source || typeof EventSource === 'undefined') return;
  source = new EventSource('/api/events');
  source.addEventListener('data-changed', () => {
    window.dispatchEvent(new Event(DATA_CHANGED));
  });
}
