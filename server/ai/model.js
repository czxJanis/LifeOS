import { getStatus, settingsForModel } from './status.js';
import { localGateway, ollamaChat, openaiChat } from './providers.js';

export function completeForStatus(messages, status, options = {}) {
  const settings = settingsForModel(status);
  const input = { ...options, model: status.model, messages };
  if (status.provider === 'ollama') return ollamaChat({ ...input, baseUrl: settings.ollamaUrl });
  return openaiChat({
    ...input,
    baseUrl: status.bundled ? localGateway + '/v1' : settings.openaiBaseUrl,
    apiKey: status.bundled ? 'local-lifeos' : settings.openaiKey,
    structuredSchema: status.bundled,
  });
}

export async function complete(messages, options = {}) {
  const status = await getStatus();
  if (!status.ready || status.provider === 'offline') {
    const error = new Error('当前没有可用的大模型，请在 AI 助理设置中检查模型通道。');
    error.status = 503;
    throw error;
  }
  const text = await completeForStatus(messages, status, options);
  return { text, model: status.model, provider: status.provider };
}
