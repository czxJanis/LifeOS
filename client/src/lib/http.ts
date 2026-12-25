/** 任何写操作成功后广播，页面据此自动刷新 */
export const DATA_CHANGED = 'life:data-changed';

export function notifyChanged() {
  window.dispatchEvent(new Event(DATA_CHANGED));
}

export async function request<T>(path: string, init?: RequestInit, { notify = true } = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
  const text = await res.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; }
  catch { throw new Error(res.ok ? '服务器返回了无效的数据' : `请求失败（${res.status}），请检查服务连接`); }
  if (!res.ok) throw new Error((data as { error?: string } | null)?.error || `请求失败（${res.status}）`);
  if (notify && init?.method && init.method !== 'GET') notifyChanged();
  return data as T;
}

export const api = {
  get: <T>(path: string, options?: RequestInit) => request<T>(path, options),
  post: <T>(path: string, body?: unknown) => request<T>(path, { method: 'POST', body: JSON.stringify(body ?? {}) }),
  patch: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PATCH', body: JSON.stringify(body ?? {}) }),
  put: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PUT', body: JSON.stringify(body ?? {}) }),
  del: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
};

