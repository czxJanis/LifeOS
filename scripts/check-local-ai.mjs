import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const listener = net.createServer().listen(0, '127.0.0.1');
await once(listener, 'listening');
process.env.LLM_PORT = String(listener.address().port);
await new Promise(resolve => listener.close(resolve));

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lifeos-model-check-'));
process.env.LIFE_OS_DATA_DIR = dir;
const worker = spawn(process.execPath, ['tools/llm/server.mjs'], {
  env: { ...process.env, LLM_HOST: '127.0.0.1' },
  windowsHide: true,
  stdio: ['ignore', 'ignore', 'inherit'],
});
const stopped = once(worker, 'exit');

async function waitForModel() {
  const url = 'http://127.0.0.1:' + process.env.LLM_PORT + '/health';
  for (let attempt = 0; attempt < 120; attempt++) {
    if (worker.exitCode !== null) throw new Error('本地推理进程启动失败，请检查 tools/llm 的依赖');
    const response = await fetch(url, { signal: AbortSignal.timeout(1000) }).catch(() => null);
    if (response?.ok) return;
    if (response?.status === 500) throw new Error((await response.json()).error);
    await delay(500);
  }
  throw new Error('等待本地模型加载超时');
}

try {
  const { todayISO } = await import('../server/store.js');
  fs.writeFileSync(path.join(dir, 'db.json'), JSON.stringify({
    accounts: [{ id: 'example', name: '示例账户', bucket: 'daily', openingBalance: 1000 }],
    transactions: [{ id: 'example-meal', type: 'expense', accountId: 'example', date: todayISO(), amount: 311, category: '餐饮' }],
    careerGoals: [{ id: 'example-goal', title: '交付用户手册', detail: '整理常用流程并安排同事试用', status: '进行中', progress: 30 }],
    settings: { provider: 'auto', ollamaUrl: 'http://127.0.0.1:1', budgets: { daily: 1000, rent: 0 } },
  }));
  const { getStatus } = await import('../server/ai/status.js');
  const { analyzeSection } = await import('../server/ai/analysis.js');
  const { chat, createChat } = await import('../server/ai/index.js');
  await waitForModel();
  const status = await getStatus(true);
  assert.equal(status.bundled, true);
  console.log('已识别本地模型 ' + status.model);

  for (const section of ['finance', 'diary']) {
    const result = await analyzeSection(section, 'model');
    assert.equal(result.source, 'model');
    assert.ok(result.evidenceIds.length);
    console.log('模型分析通过 ' + section);
  }
  const goal = await analyzeSection('career-goal', 'model', { subjectId: 'example-goal' });
  assert.equal(goal.source, 'model');
  assert.match(goal.summary, /进行中.*30%/);
  assert.doesNotMatch(goal.summary, /已交付/);
  assert.ok(goal.evidenceIds.includes('progress'));
  console.log('模型建议与职业目标状态一致');

  const answer = await chat('本月一共花了多少钱？只回答支出金额。', createChat().id);
  assert.equal(answer.provider, 'openai');
  assert.match(answer.reply, /311/);
  assert.equal(answer.actions.length, 0);

  const multi = await chat('午餐35元，打车18元', createChat().id);
  assert.deepEqual(multi.actions.map(action => action.record.amount), [35, 18]);
  const mixed = await chat('帮我记录午餐45元，今天体重61kg', createChat().id);
  assert.deepEqual(mixed.actions.map(action => action.type), ['add_transaction', 'add_body_metric']);
  assert.equal(mixed.actions[1].record.weight, 61);
  const incomplete = await chat('午餐15元，打车费用还没确认', createChat().id);
  assert.equal(incomplete.actions.length, 1);
  assert.match(incomplete.reply, /未识别「打车费用还没确认」/);
  console.log('同板块、跨板块录入与未录入提示通过');

  const receipt = await chat('新增工作经历：示例设计社，职位：交互设计师');
  assert.equal(receipt.actions.length, 1);
  assert.equal(receipt.actions[0].entity, 'careerExperiences');
  const persisted = JSON.parse(fs.readFileSync(path.join(dir, 'db.json'), 'utf8'));
  assert.equal(persisted.careerExperiences[0].company, '示例设计社');
  await chat('记住：我喜欢周日复盘');
  const recalled = await chat('你还记得我喜欢哪天复盘吗？', createChat().id);
  assert.match(recalled.reply, /周日/);
  console.log('问答、数据写入和跨会话记忆通过');
} finally {
  if (worker.exitCode === null) worker.kill();
  await stopped;
  fs.rmSync(dir, { recursive: true, force: true });
}
