import { isDeepStrictEqual } from 'node:util';
import { getDb } from '../store.js';
import { detectOllama, detectOpenai, isLocalGateway, localGateway } from './providers.js';
import { readConnectionSettings } from './settings.js';

async function findBundledModel(baseUrl) {
  try {
    const response = await fetch(new URL('/health', baseUrl), { signal: AbortSignal.timeout(1000) });
    if (!response.ok) return '';
    const data = await response.json();
    return data.ready && typeof data.model === 'string' ? data.model : '';
  } catch {
    return '';
  }
}

let cache;
const connectionSettings = new WeakMap();
const currentConnectionSettings = () => readConnectionSettings(getDb().settings);

export function settingsForModel(status) {
  const settings = connectionSettings.get(status);
  if (!settings || !isDeepStrictEqual(settings, currentConnectionSettings())) {
    throw Object.assign(new Error('AI 通道配置已更新，请重试。'), { status: 503 });
  }
  return settings;
}

function pickModel(models, preferred) {
  if (preferred && models.includes(preferred)) return preferred;
  const hints = ['qwen3', 'qwen2.5', 'qwen', 'llama3.2', 'gemma3', 'deepseek', 'mistral'];
  for (const hint of hints) {
    const hit = models.find((m) => m.toLowerCase().includes(hint));
    if (hit) return hit;
  }
  return models[0] || '';
}

export async function getStatus(force = false) {
  for (;;) {
    const settings = currentConnectionSettings();
    if (!force && cache && Date.now() - cache.at < 5000 && isDeepStrictEqual(settings, connectionSettings.get(cache.value))) {
      return cache.value;
    }
    const value = await resolveStatus(settings);
    if (!isDeepStrictEqual(settings, currentConnectionSettings())) {
      force = false;
      continue;
    }
    connectionSettings.set(value, settings);
    cache = { at: Date.now(), value };
    return value;
  }
}

async function resolveStatus(settings) {
  const providerPref = settings.provider || 'auto';

  const ollama = ['auto', 'ollama'].includes(providerPref) ? await detectOllama(settings.ollamaUrl) : { online: false, models: [] };
  const ollamaModel = pickModel(ollama.models, settings.ollamaModel);
  const openaiReady = !!(settings.openaiKey && settings.openaiModel);
  const localChannel = isLocalGateway(settings.openaiBaseUrl);
  const openaiProbe = localChannel && openaiReady && ['auto', 'openai'].includes(providerPref)
    ? await detectOpenai({ baseUrl: settings.openaiBaseUrl, apiKey: settings.openaiKey })
    : null;
  const openaiOnline = !openaiProbe || openaiProbe.online;
  const bundledModel = providerPref === 'auto' && !ollamaModel && !(openaiReady && openaiOnline)
    ? await findBundledModel(localGateway)
    : '';

  let effectiveOpenaiBaseUrl = settings.openaiBaseUrl;
  let bundled = false;
  let provider = 'offline';
  let ready = true;
  let model = '';
  let detail = '未检测到本地模型，使用内置离线速记引擎';
  let hint = '';

  if (providerPref === 'ollama') {
    provider = 'ollama';
    ready = ollama.online && !!ollamaModel;
    model = ollamaModel;
    detail = ready ? '已连接 Ollama 本地模型' : ollama.online ? 'Ollama 已启动，但还没有可用模型' : 'Ollama 未启动';
    hint = ready ? '' : '在终端执行：ollama serve，并 ollama pull qwen2.5:1.5b';
  } else if (providerPref === 'openai') {
    provider = 'openai';
    ready = openaiReady && openaiOnline;
    model = settings.openaiModel || '';
    detail = ready ? (localChannel ? '已连接本地 llama.cpp 模型' : '已配置 OpenAI 兼容接口') : '缺少 API Key 或模型名';
    if (!openaiReady) hint = '在 AI 设置中填写 Base URL、API Key 与模型名';
    else if (!openaiOnline) {
      detail = '本地 AI 通道未启动，已回落到离线引擎';
      hint = '在项目目录运行 npm run llm';
    }
  } else if (providerPref === 'auto') {
    if (ollama.online && ollamaModel) {
      provider = 'ollama';
      ready = true;
      model = ollamaModel;
      detail = '已自动连接 Ollama 本地模型';
    } else if (openaiReady && openaiOnline) {
      provider = 'openai';
      ready = true;
      model = settings.openaiModel;
      detail = localChannel ? '已自动连接本地 llama.cpp 模型' : '使用已配置的 OpenAI 兼容接口';
    } else if (bundledModel) {
      provider = 'openai';
      model = bundledModel;
      bundled = true;
      effectiveOpenaiBaseUrl = localGateway + '/v1';
      detail = '已自动连接本地 llama.cpp 模型';
    } else if (openaiReady && !openaiOnline) {
      provider = 'offline';
      ready = true;
      model = settings.openaiModel;
      detail = '本地 AI 通道未启动，使用内置离线速记引擎';
      hint = '在项目目录运行 npm run llm 即可启用本地模型';
    } else {
      provider = 'offline';
      ready = true;
      detail = '未检测到大模型，使用内置离线速记引擎（记账/查询全部可用）';
      hint = '想要更强的对话能力：安装 Ollama 后执行 ollama pull qwen2.5:1.5b，再刷新即可自动启用';
    }
  } else {
    provider = 'offline';
    ready = true;
    detail = '使用内置离线速记引擎';
  }

  return {
    provider,
    ready,
    bundled,
    effectiveOpenaiBaseUrl,
    model,
    models: ollama.models,
    ollamaOnline: ollama.online,
    ollamaUrl: settings.ollamaUrl,
    openaiReady,
    preference: providerPref,
    detail,
    hint,
    settings: {
      provider: settings.provider,
      ollamaUrl: settings.ollamaUrl,
      ollamaModel: settings.ollamaModel,
      openaiBaseUrl: settings.openaiBaseUrl,
      openaiModel: settings.openaiModel,
      hasOpenaiKey: !!settings.openaiKey,
    },
  };
}

