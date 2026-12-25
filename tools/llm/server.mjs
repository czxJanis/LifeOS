/**
 * Life OS 本地 AI 通道
 * llama.cpp（node-llama-cpp 预编译版）+ Qwen2.5-1.5B-Instruct Q4_K_M
 * 对外提供 OpenAI 兼容接口：GET /v1/models、POST /v1/chat/completions（支持 SSE）
 */
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getLlama, JinjaTemplateChatWrapper, LlamaChatSession, readGgufFileInfo } from 'node-llama-cpp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const MODEL_PATH = process.env.LLM_MODEL || path.resolve(__dirname, '../../models/qwen2.5-1.5b-instruct-q4_k_m.gguf');
const MODEL_NAME = process.env.LLM_NAME || 'qwen2.5-1.5b';
const PORT = Number(process.env.LLM_PORT || 11435);
const HOST = process.env.LLM_HOST || '127.0.0.1';
const CONTEXT_SIZE = Number(process.env.LLM_CONTEXT || 8192);
const DEFAULT_MAX_TOKENS = Number(process.env.LLM_MAX_TOKENS || 400);

const state = { ready: false, loading: true, error: '', llama: null, model: null, context: null, sequence: null, chatWrapper: null };

let queue = Promise.resolve();
function enqueue(task) {
  const run = queue.then(task, task);
  queue = run.then(
    () => {},
    () => {}
  );
  return run;
}

function log(...args) {
  console.log('[llm]', ...args);
}

async function init() {
  log('加载模型', MODEL_PATH);
  try {
    const info = await readGgufFileInfo(MODEL_PATH);
    const template = info.metadata?.tokenizer?.chat_template;
    if (template) {
      state.chatWrapper = new JinjaTemplateChatWrapper({ template, convertUnsupportedSystemMessagesToUserMessages: false });
      log('使用模型内置聊天模板');
    }
    const llama = await getLlama({ gpu: false });
    state.llama = llama;
    const model = await llama.loadModel({ modelPath: MODEL_PATH });
    const context = await model.createContext({ contextSize: CONTEXT_SIZE, sequences: 1 });
    state.model = model;
    state.context = context;
    state.sequence = context.getSequence();
    // Only accept real requests when the warm-up releases the shared sequence.
    const warm = new LlamaChatSession({ contextSequence: state.sequence, chatWrapper: state.chatWrapper ?? 'auto', autoDisposeSequence: false });
    try {
      await warm.prompt('你好', { maxTokens: 8, temperature: 0.2 });
    } finally {
      warm.dispose({ disposeSequence: false });
    }
    state.ready = true;
    state.loading = false;
    log(`模型就绪：${MODEL_NAME}，上下文 ${CONTEXT_SIZE}`);
  } catch (err) {
    state.loading = false;
    state.ready = false;
    state.error = err.message || String(err);
    log('模型加载失败：', state.error);
  }
}

function readBody(req, limit = 8 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sendJSON(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

function newId() {
  return `chatcmpl-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function toHistory(messages) {
  const history = [];
  for (const m of messages) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant')) continue;
    const text = String(m.content ?? '');
    if (!text) continue;
    if (m.role === 'user') history.push({ type: 'user', text: text.slice(0, 2000) });
    else history.push({ type: 'model', response: [text.slice(0, 2000)] });
  }
  return history;
}

async function handleChat(req, res) {
  let payload;
  try {
    payload = JSON.parse(await readBody(req) || '{}');
  } catch (err) {
    return sendJSON(res, 400, { error: { message: `请求解析失败：${err.message}` } });
  }

  const messages = Array.isArray(payload.messages) ? payload.messages : [];
  const rest = messages.filter((m) => m && m.role !== 'system');
  const last = rest[rest.length - 1];
  if (!last || last.role !== 'user' || !String(last.content || '').trim()) {
    return sendJSON(res, 400, { error: { message: 'messages 末尾需要一条 user 消息' } });
  }

  const systemPrompt = messages
    .filter((m) => m && m.role === 'system')
    .map((m) => String(m.content ?? ''))
    .join('\n\n')
    .trim();

  const userText = String(last.content).trim();
  const history = toHistory(rest.slice(0, -1)).slice(-8);
  const stream = !!payload.stream;
  const maxTokens = Math.min(Math.max(Number(payload.max_tokens) || DEFAULT_MAX_TOKENS, 32), Math.floor(CONTEXT_SIZE * .4), 4096);
  const temperature = Number.isFinite(Number(payload.temperature)) ? Number(payload.temperature) : 0.4;

  if (!state.ready) {
    return sendJSON(res, 503, {
      error: { message: state.loading ? '模型加载中，请稍后再试' : `本地模型不可用：${state.error}` },
    });
  }

  const id = newId();
  const created = Math.floor(Date.now() / 1000);
  const controller = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) controller.abort();
  });

  await enqueue(async () => {
    let session;
    const startedAt = Date.now();
    try {
      session = new LlamaChatSession({
        contextSequence: state.sequence,
        chatWrapper: state.chatWrapper ?? 'auto',
        systemPrompt: systemPrompt || undefined,
        autoDisposeSequence: false,
      });
      if (history.length) session.setChatHistory(history);
      const schema = payload.response_format?.json_schema?.schema;
      const grammar = schema ? await state.llama.createGrammarForJsonSchema(schema) : undefined;
      // 结构化输出（JSON Schema）时，小模型极易陷入逐字重复循环：
      // 启用 DRY 惩罚阻止逐字循环，加强重复惩罚，并用略高于 0 的温度打破确定性
      const structured = !!grammar;
      const promptOptions = {
        maxTokens,
        grammar,
        temperature: structured ? Math.max(temperature, 0.05) : temperature,
        signal: controller.signal,
        trimWhitespaceSuffix: true,
        ...(structured ? {
          repeatPenalty: { penalty: 1.2, frequencyPenalty: 0.3, presencePenalty: 0.2, lastTokens: 128 },
          dryRepeatPenalty: { strength: 0.8, allowedLength: 2 },
        } : {}),
      };

      if (stream) {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        });
        const chunk = (delta, finish = null) =>
          res.write(
            `data: ${JSON.stringify({
              id,
              object: 'chat.completion.chunk',
              created,
              model: MODEL_NAME,
              choices: [{ index: 0, delta, finish_reason: finish }],
            })}\n\n`
          );
        chunk({ role: 'assistant', content: '' });
        const text = await session.prompt(userText, {
          ...promptOptions,
          onTextChunk: (delta) => chunk({ content: delta }),
        });
        chunk({}, 'stop');
        res.write('data: [DONE]\n\n');
        res.end();
        log(`流式完成 ${text.length} 字，用时 ${Date.now() - startedAt}ms`);
      } else {
        const text = await session.prompt(userText, promptOptions);
        sendJSON(res, 200, {
          id,
          object: 'chat.completion',
          created,
          model: MODEL_NAME,
          choices: [{ index: 0, message: { role: 'assistant', content: text }, finish_reason: 'stop' }],
        });
        log(`完成 ${text.length} 字，用时 ${Date.now() - startedAt}ms`);
      }
    } catch (err) {
      const aborted = controller.signal.aborted || err?.name === 'AbortError';
      if (!res.headersSent) {
        sendJSON(res, 500, { error: { message: err.message || String(err) } });
      } else if (!res.writableEnded) {
        res.end();
      }
      log(aborted ? '请求被中断' : `推理失败：${err.message || err}`);
    } finally {
      session?.dispose({ disposeSequence: false });
    }
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  if (req.method === 'GET' && (url.pathname === '/health' || url.pathname === '/')) {
    return sendJSON(res, state.ready ? 200 : state.loading ? 503 : 500, {
      status: state.ready ? 'ok' : state.loading ? 'loading' : 'error',
      model: MODEL_NAME,
      ready: state.ready,
      error: state.error || undefined,
    });
  }

  if (req.method === 'GET' && (url.pathname === '/v1/models' || url.pathname === '/models')) {
    if (!state.ready) return sendJSON(res, 503, { error: { message: '本地模型仍在加载或启动失败' } });
    return sendJSON(res, 200, {
      object: 'list',
      data: [{ id: MODEL_NAME, object: 'model', created: Math.floor(Date.now() / 1000), owned_by: 'life-os' }],
    });
  }

  if (req.method === 'POST' && (url.pathname === '/v1/chat/completions' || url.pathname === '/chat/completions')) {
    handleChat(req, res);
    return;
  }

  sendJSON(res, 404, { error: { message: `未找到接口 ${req.method} ${url.pathname}` } });
});

init();
server.listen(PORT, HOST, () => {
  log(`OpenAI 兼容接口：http://${HOST}:${PORT}/v1（模型 ${MODEL_NAME}）`);
});

function shutdown() {
  log('正在退出');
  try {
    state.context?.dispose();
    state.model?.dispose();
  } catch {}
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1000);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
