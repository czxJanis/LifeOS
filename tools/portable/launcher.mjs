import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { dataDirectoryId, resolveDataLocation } from '../../server/storage/data-location.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { directory: DATA } = resolveDataLocation({ root: ROOT });
const DATA_ID = dataDirectoryId(DATA);
const CONTROL = path.join(DATA, '.runtime'), LOGS = path.join(DATA, 'logs');
const PORT = Number(process.env.PORT) || 5180, AI_PORT = Number(process.env.LLM_PORT) || 11435;
const URL = 'http://127.0.0.1:' + PORT;
const HEALTH = URL + '/api/health';
const LAUNCH_LOG = path.join(LOGS, 'launcher.log');
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const readState = (mode) => { try { return JSON.parse(fs.readFileSync(path.join(CONTROL, mode + '.json'), 'utf8')); } catch { return null; } };

function writeState(mode, state) {
  fs.mkdirSync(CONTROL, { recursive: true });
  fs.writeFileSync(path.join(CONTROL, mode + '.json'), JSON.stringify(state));
}

function log(message) {
  try {
    fs.mkdirSync(LOGS, { recursive: true });
    fs.appendFileSync(LAUNCH_LOG, new Date().toISOString() + ' ' + message + '\n');
  } catch { /* 日志写不进去不影响启动 */ }
}

async function healthy(url) {
  try { return (await fetch(url, { signal: AbortSignal.timeout(1500) })).ok; } catch { return false; }
}

/** 读取 health 里的实例身份（app / root），用于判断端口上是哪一份 Life OS */
async function healthInfo(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(1500) });
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; }
}

function sameRoot(root) {
  if (!root) return false;
  const norm = (value) => path.resolve(value).replace(/[\\/]+$/, '').toLowerCase();
  return norm(root) === norm(ROOT);
}

function run(cmd, args) {
  return new Promise((resolve) => {
    let out = '';
    let child;
    try { child = spawn(cmd, args, { windowsHide: true }); } catch { return resolve(''); }
    child.stdout?.on('data', (chunk) => (out += chunk));
    child.stderr?.on('data', () => {});
    child.on('error', () => resolve(''));
    child.on('close', () => resolve(out));
  });
}

/** 找到正在监听指定端口的进程 */
async function portOwner(port) {
  const out = await run('netstat', ['-ano', '-p', 'TCP']);
  const line = out.split(/\r?\n/).find((l) => /LISTENING/i.test(l) && new RegExp('[:.]' + port + '\\s').test(l));
  if (!line) return null;
  const pid = Number(line.trim().split(/\s+/).pop());
  return Number.isInteger(pid) && pid > 0 ? pid : null;
}

async function processCommand(pid) {
  const out = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `(Get-CimInstance Win32_Process -Filter "ProcessId=${pid}").CommandLine`]);
  return out.trim();
}

async function startWorker(mode) {
  const port = mode === 'app' ? PORT : AI_PORT;
  const url = mode === 'app' ? HEALTH : 'http://127.0.0.1:' + AI_PORT + '/health';
  if (mode === 'ai' && (await healthy(url))) {
    console.log('Using an already running local AI service.');
    return null;
  }
  const owner = await portOwner(port);
  if (owner) throw new Error(`端口 ${port} 已被占用。请正常停止占用端口的服务，或为 Life OS 指定其他端口。`);
  const previous = readState(mode);
  if (previous?.root === ROOT && alive(previous.pid) && /service\.mjs/i.test(await processCommand(previous.pid))) {
    throw new Error(mode + ' 服务正在启动或退出，请稍后重试。');
  }
  fs.mkdirSync(CONTROL, { recursive: true });
  fs.mkdirSync(LOGS, { recursive: true });
  const token = randomUUID(), out = fs.openSync(path.join(LOGS, mode + '.log'), 'a'), err = fs.openSync(path.join(LOGS, mode + '-error.log'), 'a');
  let worker;
  try {
    worker = spawn(process.execPath, [path.join(ROOT, 'tools/portable/service.mjs'), mode], {
      cwd: ROOT,
      windowsHide: true,
      detached: true,
      stdio: ['ignore', out, err],
      env: {
        ...process.env,
        LIFE_OS_DATA_DIR: DATA,
        LIFE_OS_CONTROL_DIR: CONTROL,
        LIFE_OS_WORKER_TOKEN: token,
        PORT: String(PORT),
        HOST: '127.0.0.1',
        LLM_PORT: String(AI_PORT),
        LLM_HOST: '127.0.0.1',
        LLM_MODEL: path.join(ROOT, 'models/qwen2.5-1.5b-instruct-q4_k_m.gguf'),
      },
    });
    await new Promise((resolve, reject) => { worker.once('spawn', resolve); worker.once('error', reject); });
    const state = { pid: worker.pid, token, root: ROOT, port, at: new Date().toISOString() };
    writeState(mode, state);
    worker.unref();
    return state;
  } finally {
    // 不关闭 out/err：子进程仍以这两个 fd 作为 stdout/stderr，父进程提前 closeSync 会让
    // 子进程继承的 stdio 失效，后续 console 写入触发崩溃。父进程退出时由操作系统回收自身副本。
  }
}

/** 端口上已有健康服务时直接接管：更新状态文件，让 stop 与后续判断指向真实进程 */
async function adopt() {
  const owner = await portOwner(PORT);
  const state = readState('app');
  if (!owner) return state;
  const cmd = await processCommand(owner);
  // token 只对 service.mjs 启动的进程有效；独立服务仍由原终端停止
  const workerOwned = !!(state && state.root === ROOT && state.pid === owner && state.token && /service\.mjs/i.test(cmd));
  const merged = { pid: owner, token: workerOwned ? state.token : undefined, root: ROOT, port: PORT, at: new Date().toISOString(), adopted: !workerOwned };
  writeState('app', merged);
  return merged;
}

function sameInstance(info) {
  return sameRoot(info?.root) && info.storageId === DATA_ID;
}

async function waitReady(state) {
  for (let i = 0; i < 120; i++) {
    if (sameInstance(await healthInfo(HEALTH))) return true;
    if (state && !alive(state.pid)) return false;
    await pause(250);
  }
  return false;
}

async function start() {
  const info = await healthInfo(HEALTH);
  let state;
  if (info?.ok) {
    if (!sameInstance(info)) throw new Error('端口已由其他版本或数据目录的实例使用，请正常退出原实例或更换端口。');
    state = await adopt();
    console.log('Life OS is already running: ' + URL);
  } else {
    state = await startWorker('app');
    if (!(await waitReady(state))) throw new Error('Life OS 没有成功启动，请查看 ' + LOGS);
  }
  if (!process.argv.includes('--no-ai') && fs.existsSync(path.join(ROOT, 'models/qwen2.5-1.5b-instruct-q4_k_m.gguf'))) {
    try { await startWorker('ai'); console.log('Local AI is starting; the app remains usable while it loads.'); } catch (error) { console.error('AI startup:', error.message); }
  }
  console.log('Life OS is ready: ' + URL);
  log('start ok pid=' + (state && state.pid) + ' url=' + URL);
  if (process.argv.includes('--no-window')) return;
  const candidates = [
    process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft/Edge/Application/msedge.exe'),
    process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft/Edge/Application/msedge.exe'),
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Microsoft/Edge/Application/msedge.exe'),
  ].filter(Boolean);
  const browser = candidates.find((file) => fs.existsSync(file));
  if (!browser) { console.log('Open the URL above in your browser. Microsoft Edge was not found.'); return; }
  const window = spawn(browser, ['--app=' + URL, '--user-data-dir=' + path.join(DATA, 'window-profile'), '--no-first-run', '--no-default-browser-check', '--window-size=1280,860'], { detached: true, windowsHide: true, stdio: 'ignore' });
  window.on('error', (error) => console.error('Browser:', error.message));
  window.unref();
}

async function stop() {
  for (const mode of ['app', 'ai']) {
    const state = readState(mode);
    if (!state || state.root !== ROOT || !alive(state.pid)) continue;
    if (!state.token) {
      console.log(mode + ' was started independently. Stop it from the terminal that launched it.');
      continue;
    }
    fs.writeFileSync(path.join(CONTROL, mode + '.stop'), JSON.stringify({ token: state.token }));
    for (let i = 0; i < 80 && alive(state.pid); i++) await pause(100);
    if (alive(state.pid)) console.log(mode + ' is finishing active requests. Please wait before copying data.');
    else console.log(mode + ' stopped.');
  }
}

if (process.platform !== 'win32' || process.arch !== 'x64') {
  console.error('This portable edition requires Windows x64.');
  process.exitCode = 1;
} else {
  try {
    if (process.argv[2] === 'stop') await stop();
    else await start();
  } catch (error) {
    console.error(error.message);
    log('start failed: ' + error.message);
    process.exitCode = 1;
  }
}
