export async function send(path, body, timeout = 5000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(path, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    let data;
    try { data = await response.json(); } catch { /* Keep the response status. */ }
    if (!response.ok) throw Object.assign(new Error(data?.error || '电脑暂时无法同步'), { status: response.status });
    return data;
  } finally {
    clearTimeout(timer);
  }
}
