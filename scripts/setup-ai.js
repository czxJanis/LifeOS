#!/usr/bin/env node
/**
 * 检测本机 AI 通道：
 * 1. 优先检测 Ollama（默认 http://127.0.0.1:11434）
 * 2. 未安装时给出明确的安装与拉模型指引
 * 3. 内置离线引擎始终可用，不影响记账与查询
 */

const OLLAMA = process.env.OLLAMA_URL || 'http://127.0.0.1:11434';
const MODEL = 'qwen2.5:1.5b';

const line = (text = '') => console.log(text);

async function detect() {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(`${OLLAMA}/api/tags`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return { online: false, models: [] };
    const data = await res.json();
    const models = (data.models || []).map((m) => m.name).filter(Boolean);
    return { online: true, models };
  } catch {
    return { online: false, models: [] };
  }
}

async function main() {
  line('Life OS · AI 通道自检');
  line('----------------------');
  const result = await detect();

  if (!result.online) {
    line(`✗ 未检测到 Ollama（${OLLAMA}）`);
    line('');
    line('安装步骤：');
    line('1. 打开 https://ollama.com/download 下载并安装 Ollama');
    line('2. 终端执行：ollama serve');
    line(`3. 另开终端执行：ollama pull ${MODEL}`);
    line('4. 回到 Life OS 的「AI 助理」页，保存设置后会自动连接');
    line('');
    line('提示：即使不安装 Ollama，内置离线引擎也能完成记账、');
    line('     身材、训练、爱好四类录入与查询，功能不受影响。');
    return;
  }

  line(`✓ Ollama 已启动：${OLLAMA}`);
  if (!result.models.length) {
    line('✗ 还没有已下载的模型');
    line(`  执行：ollama pull ${MODEL}`);
    return;
  }

  line(`✓ 已安装模型：${result.models.join(', ')}`);
  const hit = result.models.find((m) => m.includes('qwen2.5:1.5b')) || result.models.find((m) => m.includes('qwen'));
  if (hit) {
    line(`✓ 推荐模型可用：${hit}`);
  } else {
    line(`· 若想要更轻的中文模型，可执行：ollama pull ${MODEL}`);
  }
  line('');
  line('完成。打开 http://127.0.0.1:5180 的「AI 助理」页即可对话与记数据。');
}

main();
