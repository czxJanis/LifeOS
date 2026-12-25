const CONNECTION_FIELDS = ['provider', 'ollamaUrl', 'ollamaModel', 'openaiBaseUrl', 'openaiKey', 'openaiModel'];
const PROVIDERS = ['auto', 'ollama', 'openai', 'offline'];
const URL_FIELDS = { ollamaUrl: 'Ollama 地址', openaiBaseUrl: 'OpenAI 兼容接口地址' };

export function readConnectionSettings(settings) {
  return Object.fromEntries(CONNECTION_FIELDS.map(field => [
    field, typeof settings?.[field] === 'string' ? settings[field] : undefined,
  ]));
}

export function parseAiSettingsPatch(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('AI 设置必须是对象');
  const patch = {};
  for (const field of CONNECTION_FIELDS) {
    const value = body[field];
    if (value === undefined) continue;
    if (typeof value !== 'string') throw new Error(`AI 设置的 ${field} 必须是文本`);
    if (field === 'provider' && value && !PROVIDERS.includes(value)) throw new Error('不支持的 AI 通道');
    if (Object.hasOwn(URL_FIELDS, field) && value) {
      const url = URL.parse(value);
      if (!url || !['http:', 'https:'].includes(url.protocol)) {
        throw new Error(`${URL_FIELDS[field]}必须使用完整的 HTTP 或 HTTPS 地址`);
      }
    }
    patch[field] = value;
  }
  if (body.budgets !== undefined) patch.budgets = body.budgets;
  return patch;
}
