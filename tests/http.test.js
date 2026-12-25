import test from 'node:test';
import assert from 'node:assert/strict';
import { api, DATA_CHANGED } from '../client/src/lib/http.ts';
import { readEvents } from '../client/src/lib/sse.ts';
import { uploadMime } from '../client/src/lib/upload.ts';

const encoder = new TextEncoder();

test('upload rules recover absent MIME types and reject empty, unsupported and oversized files', () => {
  const sample = { name: '扫描件.JPG', type: '', size: 10 };
  assert.equal(uploadMime(sample, 'cover'), 'image/jpeg');
  assert.equal(uploadMime({ ...sample, name: '简历.docx', type: 'application/octet-stream' }, 'resume'),
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  assert.equal(uploadMime({ ...sample, name: '旅行.m4v', type: 'video/x-m4v' }, 'tripVideo'), 'video/mp4');
  assert.throws(() => uploadMime({ ...sample, type: 'image/gif' }, 'card'), /不受支持/);
  assert.throws(() => uploadMime({ ...sample, size: 4 * 1024 * 1024 + 1 }, 'cover'), /4MB/);
  assert.throws(() => uploadMime({ ...sample, size: 0 }, 'credential'), /空文件/);
});
function stream(chunks) {
  return new ReadableStream({ start(controller) { for (const chunk of chunks) controller.enqueue(chunk); controller.close(); } });
}

test('HTTP reads, writes, cancellation and malformed replies share one transport', async t => {
  const target = new EventTarget();
  const previous = globalThis.window;
  globalThis.window = target;
  t.after(() => { globalThis.window = previous; });
  let changes = 0;
  target.addEventListener(DATA_CHANGED, () => changes++);
  t.mock.method(globalThis, 'fetch', async () => new Response('{"ok":true}', { status: 200 }));
  assert.deepEqual(await api.get('/test'), { ok: true });
  assert.equal(changes, 0);
  await api.post('/test', { value: 1 });
  assert.equal(changes, 1);
  globalThis.fetch.mock.mockImplementation(async () => new Response('{"error":"validation"}', { status: 400 }));
  await assert.rejects(api.post('/test', {}), /validation/);
  assert.equal(changes, 1);
  globalThis.fetch.mock.mockImplementation(async () => new Response('<html>unavailable</html>', { status: 503 }));
  await assert.rejects(api.get('/test'), /503/);
  globalThis.fetch.mock.mockImplementation(async (_url, init) => { init.signal.throwIfAborted(); return new Response('{}'); });
  const controller = new AbortController(); controller.abort();
  await assert.rejects(api.get('/test', { signal: controller.signal }), { name: 'AbortError' });
});

test('SSE supports split UTF-8, CRLF, multiline fields and the final frame', async () => {
  const bytes = encoder.encode('event: token\r\ndata: {"text":"你好"}\r\n\r\nevent: meta\ndata: first\ndata: second\n\nevent: done\ndata: {}');
  const chunks = [...bytes].map(byte => Uint8Array.of(byte));
  const events = [];
  for await (const event of readEvents(stream(chunks))) events.push(event);
  assert.deepEqual(events, [
    { event: 'token', data: '{"text":"你好"}' },
    { event: 'meta', data: 'first\nsecond' },
    { event: 'done', data: '{}' },
  ]);
});

test('SSE releases its reader when interrupted or failing', async () => {
  let cancelled = false;
  const source = new ReadableStream({ start(c) { c.enqueue(encoder.encode('event: token\ndata: {}\n\n')); }, cancel() { cancelled = true; } });
  for await (const event of readEvents(source)) { assert.equal(event.event, 'token'); break; }
  assert.equal(cancelled, true);
  assert.equal(source.locked, false);
  const failed = new ReadableStream({ start(c) { c.error(new Error('disconnected')); } });
  await assert.rejects(async () => { for await (const _ of readEvents(failed)) {} }, /disconnected/);
  assert.equal(failed.locked, false);
});
