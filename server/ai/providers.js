const TIMEOUT = 4000;
const gatewayPort = Number(process.env.LLM_PORT) || 11435;
export const localGateway = 'http://127.0.0.1:' + gatewayPort;

export function isLocalGateway(baseUrl) {
  if (!baseUrl) return false;
  try {
    const { protocol, hostname, port } = new URL(baseUrl);
    return protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(hostname) && Number(port) === gatewayPort;
  } catch {
    return false;
  }
}

function trimSlash(url = '') {
  return url.replace(/\/+$/, '');
}

export async function detectOllama(baseUrl) {
  const url = trimSlash(baseUrl || 'http://127.0.0.1:11434');
  try {
    const res = await fetch(`${url}/api/tags`, { signal: AbortSignal.timeout(TIMEOUT) });
    if (!res.ok) return { online: false, models: [], error: `HTTP ${res.status}` };
    const data = await res.json();
    const models = (data.models || []).map((m) => m.name).filter(Boolean);
    return { online: true, models };
  } catch (err) {
    return { online: false, models: [], error: err.message };
  }
}

export async function ollamaChat({ baseUrl, model, messages, maxTokens = 700, temperature = 0.4, jsonSchema, timeoutMs = 90000 }) {
  const url = trimSlash(baseUrl || 'http://127.0.0.1:11434');
  const res = await fetch(`${url}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, messages, ...(jsonSchema ? { format: jsonSchema } : {}), stream: false, options: { temperature, num_predict: maxTokens } }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Ollama 返回 ${res.status}${text ? `：${text.slice(0, 160)}` : ''}`);
  }
  const data = await res.json();
  return (data.message?.content || '').trim();
}

export async function openaiChat({ baseUrl, apiKey, model, messages, maxTokens = 800, temperature = 0.4, jsonSchema, structuredSchema, timeoutMs = 60000 }) {
  const base = trimSlash(baseUrl || 'https://api.openai.com/v1');
  const responseFormat = !jsonSchema ? undefined : (structuredSchema || isLocalGateway(base))
    ? { type: 'json_schema', json_schema: { name: 'lifeos_result', strict: true, schema: jsonSchema } }
    : { type: 'json_object' };
  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ model, messages, temperature, max_tokens: maxTokens, ...(responseFormat ? { response_format: responseFormat } : {}) }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`接口返回 ${res.status}${text ? `：${text.slice(0, 160)}` : ''}`);
  }
  const data = await res.json();
  return (data.choices?.[0]?.message?.content || '').trim();
}

export async function detectOpenai({ baseUrl, apiKey }) {
  if (!apiKey) return { online: false, models: [], error: '未填写 API Key' };
  const base = trimSlash(baseUrl || 'https://api.openai.com/v1');
  try {
    const res = await fetch(`${base}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(TIMEOUT),
    });
    if (!res.ok) return { online: false, models: [], error: `HTTP ${res.status}` };
    const data = await res.json();
    return { online: true, models: (data.data || []).map((m) => m.id).slice(0, 50) };
  } catch (err) {
    return { online: false, models: [], error: err.message };
  }
}
