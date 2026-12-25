import type { Route } from '../lib/routes';
import React from 'react';
import { PageHeader } from '../components/AppShell';
import { Icon, Loading, Modal, Tag } from '../components/ui';
import { api, endpoints, streamChat } from '../lib/api';
import { toast } from '../lib/toast';
import type { AIStatus, ChatAction, ChatMessage, ChatSession, Memory } from '../types';

const ENTITY_ROUTE: Record<string, Route> = {
  accounts: 'finance',
  profile: 'body',
  diaries: 'diary',
  careerProfile: 'career',
  careerExperiences: 'career',
  careerEducation: 'career',
  careerGoals: 'career',
  mediaItems: 'media',
  trips: 'trips',
  credentials: 'credentials',
  subscriptions: 'vault',
  vaultAccounts: 'vault',
  transactions: 'finance',
  bodyMetrics: 'body',
  workouts: 'body',
  exercises: 'body',
  hobbyLogs: 'hobby',
  hobbies: 'hobby',
};

const ACTION_ENDPOINT: Record<string, (id: string) => string> = {
  accounts: (id) => `/accounts/${id}`,
  diaries: (id) => `/diaries/${id}`,
  careerExperiences: (id) => `/career/experiences/${id}`,
  careerEducation: (id) => `/career/education/${id}`,
  careerGoals: (id) => `/career/goals/${id}`,
  mediaItems: (id) => `/media/${id}`,
  trips: (id) => `/trips/${id}`,
  credentials: (id) => `/credentials/${id}`,
  subscriptions: (id) => `/vault/subscriptions/${id}`,
  vaultAccounts: (id) => `/vault/accounts/${id}`,
  transactions: (id) => `/transactions/${id}`,
  bodyMetrics: (id) => `/body/metrics/${id}`,
  workouts: (id) => `/fitness/workouts/${id}`,
  hobbyLogs: (id) => `/hobbies/logs/${id}`,
  hobbies: (id) => `/hobbies/${id}`,
  exercises: (id) => `/fitness/exercises/${id}`,
};

const QUICK_PROMPTS = [
  '午餐 35 元，打车 18 元',
  '今天练了高位下拉 32kg，3 组 10 次',
  '帮我看看这个月钱花在哪了',
  '体重 59.6kg，腰围 71cm',
  '记住我不喝奶茶',
  '读完《活着》，评分4分',
  '日记：今天完成了项目复盘',
  '给我一份整体分析',
];

const API_PRESETS: { name: string; baseUrl: string; model: string; key?: string; tip: string }[] = [
  { name: '本地 llama.cpp', baseUrl: 'http://127.0.0.1:11435/v1', model: 'qwen2.5-1.5b', key: 'local', tip: '内置模型，npm run llm 启动' },
  { name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', tip: '需填写 platform.deepseek.com 的 Key' },
  { name: '通义千问', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus', tip: '需填写阿里云百炼 Key' },
  { name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', tip: '需填写 OpenAI Key' },
];

const providerLabel = (status: AIStatus | null) => {
  if (!status) return '正在检测 AI 通道';
  if (status.provider === 'ollama') return `Ollama · ${status.model || '未选择模型'}`;
  if (status.provider === 'openai') return `OpenAI 兼容 · ${status.model}`;
  return '内置离线引擎';
};

function timeOf(at: string) {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
}

function dayOf(at: string) {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return '';
  const today = new Date().toDateString() === d.toDateString();
  return today ? '今天' : `${d.getMonth() + 1}/${d.getDate()}`;
}

export function Assistant({
  status,
  refreshStatus,
  onNavigate,
  avatar,
  userInitial,
}: {
  status: AIStatus | null;
  refreshStatus: () => void;
  onNavigate: (r: any) => void;
  avatar: string | null;
  userInitial: string;
}) {
  const [chats, setChats] = React.useState<ChatSession[]>([]);
  const [activeId, setActiveId] = React.useState('');
  const [messages, setMessages] = React.useState<ChatMessage[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [input, setInput] = React.useState('');
  const [notice, setNotice] = React.useState('');
  const [undone, setUndone] = React.useState<Record<string, boolean>>({});
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const [memories, setMemories] = React.useState<Memory[]>([]);
  const inputRef = React.useRef<HTMLInputElement>(null);

  // 进入会话 / 发送完成后自动聚焦输入框
  React.useEffect(() => {
    if (!busy) inputRef.current?.focus();
  }, [busy, activeId]);
  const [form, setForm] = React.useState({
    provider: 'auto',
    ollamaUrl: 'http://127.0.0.1:11434',
    ollamaModel: '',
    openaiBaseUrl: 'https://api.openai.com/v1',
    openaiModel: '',
    openaiKey: '',
  });
  const [pendingPrompt, setPendingPrompt] = React.useState('');

  const streamRef = React.useRef<HTMLDivElement | null>(null);
  const busyRef = React.useRef(false);
  const liveIdRef = React.useRef('');
  const activeIdRef = React.useRef('');
  activeIdRef.current = activeId;

  const refreshChats = React.useCallback(async (preferId?: string) => {
    const list = await endpoints.chats();
    setChats(list);
    return preferId || activeIdRef.current || list[0]?.id || '';
  }, []);

  const loadMessages = React.useCallback(async (chatId: string) => {
    if (!chatId) {
      setMessages([]);
      return;
    }
    const msgs = await endpoints.chatMessages(chatId);
    setMessages(msgs);
  }, []);

  React.useEffect(() => {
    (async () => {
      try {
        const first = await refreshChats();
        setActiveId(first);
        await loadMessages(first);
      } catch (err: any) {
        toast(err.message, 'error');
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useEffect(() => {
    const prompt = sessionStorage.getItem('lifeos:prompt');
    if (!prompt) return;
    sessionStorage.removeItem('lifeos:prompt');
    setPendingPrompt(prompt);
  }, []);

  React.useEffect(() => {
    const el = streamRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, busy]);

  const selectChat = async (id: string) => {
    if (busyRef.current || id === activeIdRef.current) return;
    setActiveId(id);
    setNotice('');
    try {
      await loadMessages(id);
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const newChat = async () => {
    if (busyRef.current) return;
    try {
      const chat = await endpoints.createChat();
      const next = await refreshChats(chat.id);
      setActiveId(next);
      await loadMessages(next);
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const removeChat = async (chat: ChatSession) => {
    try {
      const { chats: rest } = await endpoints.deleteChat(chat.id);
      setChats(rest);
      if (chat.id === activeIdRef.current) {
        const next = rest[0]?.id || '';
        setActiveId(next);
        await loadMessages(next);
      }
      toast('会话已删除');
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const patchLive = (patch: (msg: ChatMessage) => ChatMessage) =>
    setMessages((prev) => prev.map((m) => (m.id === liveIdRef.current ? patch(m) : m)));

  const send = async (raw?: string) => {
    const text = (raw ?? input).trim();
    if (!text || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setNotice('');
    setInput('');

    const liveId = `live_${Date.now().toString(36)}`;
    liveIdRef.current = liveId;
    setMessages((prev) => [
      ...prev,
      { id: `local_${Date.now().toString(36)}`, role: 'user', content: text, at: new Date().toISOString() },
      { id: liveId, role: 'assistant', content: '', at: new Date().toISOString(), actions: [] },
    ]);

    let replyChatId: string | undefined;
    let completed = false;
    try {
      await streamChat(text, activeIdRef.current || undefined, {
        onMeta: (meta) => {
          replyChatId = meta.chatId;
          setNotice(meta.notice || '');
          patchLive((m) => ({ ...m, provider: meta.provider }));
          if (meta.chatId && meta.chatId !== activeIdRef.current) setActiveId(meta.chatId);
        },
        onToken: (chunk) => patchLive((m) => ({ ...m, content: m.content + chunk })),
        onAction: (action) => patchLive((m) => ({ ...m, actions: [...(m.actions || []), action as ChatAction] })),
        onDone: () => { completed = true; },
        onError: (message) => {
          toast(message, 'error');
          setInput(current => current || text);
          patchLive((entry) => ({ ...entry, content: message }));
        },
      });
    } catch (err: any) {
      toast(err.message || '对话失败', 'error');
      setInput(text);
      patchLive((m) => ({ ...m, content: m.content || '这次没有收到完整回执，可以重发同一句。' }));
    } finally {
      if (completed && replyChatId) {
        try {
          await loadMessages(replyChatId);
        } catch {
          // Keep the streamed receipt if refreshing the saved messages fails.
        }
      }
      patchLive((m) => ({ ...m, content: m.content || '（没有收到内容，请再试一次）' }));
      busyRef.current = false;
      setBusy(false);
      refreshStatus();
      void refreshChats();
    }
  };

  React.useEffect(() => {
    if (loading || !pendingPrompt) return;
    const text = pendingPrompt;
    setPendingPrompt('');
    void send(text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, pendingPrompt]);

  const clearCurrent = async () => {
    if (!activeId) return toast('当前没有会话', 'error');
    try {
      await endpoints.clearChat(activeId);
      await loadMessages(activeId);
      setNotice('');
      toast('当前会话已清空');
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const removeMessage = async (msg: ChatMessage) => {
    if (!activeId || !msg.id.startsWith('msg_')) return;
    try {
      await endpoints.deleteMessage(activeId, msg.id);
      setMessages((prev) => prev.filter((m) => m.id !== msg.id));
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const undoSingle = async (action: ChatAction) => {
    if (!action.id) return toast('这条记录缺少编号，无法撤销', 'error');
    const key = `${action.entity}:${action.id}`;
    const builder = ACTION_ENDPOINT[action.entity];
    if (!builder) return toast('暂不支持撤销该类型', 'error');
    try {
      await api.del(builder(action.id));
      setUndone((prev) => ({ ...prev, [key]: true }));
      toast('已撤销这条记录');
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const openSettings = () => {
    if (status) {
      setForm({
        provider: status.settings.provider || 'auto',
        ollamaUrl: status.settings.ollamaUrl || 'http://127.0.0.1:11434',
        ollamaModel: status.settings.ollamaModel || '',
        openaiBaseUrl: status.settings.openaiBaseUrl || 'https://api.openai.com/v1',
        openaiModel: status.settings.openaiModel || '',
        openaiKey: '',
      });
    }
    endpoints.memories().then(setMemories).catch(() => {});
    setSettingsOpen(true);
  };

  const removeMemory = async (id: string) => {
    try {
      await endpoints.deleteMemory(id);
      setMemories((prev) => prev.filter((m) => m.id !== id));
      toast('已删除这条记忆');
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const applyPreset = (preset: (typeof API_PRESETS)[number]) => {
    setForm((prev) => ({
      ...prev,
      provider: prev.provider === 'ollama' ? prev.provider : prev.provider === 'offline' ? 'auto' : prev.provider,
      openaiBaseUrl: preset.baseUrl,
      openaiModel: preset.model,
      openaiKey: preset.key ?? prev.openaiKey,
    }));
    toast(preset.tip);
  };

  const saveSettings = async () => {
    try {
      const payload: Record<string, unknown> = {
        provider: form.provider,
        ollamaUrl: form.ollamaUrl,
        ollamaModel: form.ollamaModel,
        openaiBaseUrl: form.openaiBaseUrl,
        openaiModel: form.openaiModel,
      };
      if (form.openaiKey) payload.openaiKey = form.openaiKey;
      await api.patch('/ai/settings', payload);
      toast('AI 设置已保存');
      setSettingsOpen(false);
      refreshStatus();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="ASSISTANT · 小账"
        title="说一句，就记下了"
        desc="用自然语言记账、记身材、记训练与爱好，也可以让它修改、删除记录或记住你的偏好。"
        actions={
          <>
            <button className="btn ghost sm" onClick={openSettings}><Icon name="settings" size={13} /> AI 设置</button>
            <button className="btn ghost sm" onClick={clearCurrent}><Icon name="trash" size={13} /> 清空本会话</button>
          </>
        }
      />

      <div className="provider-bar">
        <span className="provider-pill">
          <span className={`dot ${status?.ready ? 'on' : ''}`} />
          {providerLabel(status)}
        </span>
        {status?.detail && <span className="provider-pill">{status.detail}</span>}
        {status?.hint && <span className="provider-pill" style={{ borderColor: 'rgba(176,138,82,.4)', color: 'var(--gold-deep)' }}>{status.hint}</span>}
      </div>

      {notice && (
        <div className="eval-box" style={{ marginBottom: 12 }}>{notice}</div>
      )}

      <div className="chat-layout">
        <aside className="chat-side">
          <button className="btn primary sm chat-new" onClick={newChat} disabled={busy}>
            <Icon name="plus" size={13} /> 新会话
          </button>
          <div className="chat-list">
            {chats.map((chat) => (
              <div
                key={chat.id}
                className={`chat-item ${chat.id === activeId ? 'active' : ''}`}
                onClick={() => void selectChat(chat.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && void selectChat(chat.id)}
              >
                <div className="chat-item-main">
                  <span className="chat-item-title">{chat.title || '新会话'}</span>
                  <span className="chat-item-sub">{dayOf(chat.lastAt)} · {chat.count} 条</span>
                </div>
                <button
                  className="chat-item-del"
                  aria-label="删除会话"
                  onClick={(e) => {
                    e.stopPropagation();
                    void removeChat(chat);
                  }}
                >
                  <Icon name="trash" size={12} />
                </button>
              </div>
            ))}
            {!chats.length && <div className="tiny muted" style={{ padding: '10px 4px' }}>还没有会话，点击「新会话」开始。</div>}
          </div>
        </aside>

        <div className="card chat-main">
          {loading ? (
            <Loading label="正在读取对话记录" />
          ) : (
            <div className="chat-shell">
              <div className="chat-stream" ref={streamRef}>
                {!messages.length && (
                  <div className="empty">
                    <strong>还没有对话</strong>
                    <span>在下面说一句「午餐 35 元」，或问我「这个月钱花在哪了」。</span>
                  </div>
                )}
                {messages.map((msg) => {
                  const mine = msg.role === 'user';
                  const deletable = msg.id.startsWith('msg_') && !busy;
                  return (
                    <div className={`msg ${mine ? 'user' : ''}`} key={msg.id}>
                      <div className="msg-avatar">{mine ? (avatar ? <img src={avatar} alt="" draggable={false} /> : userInitial) : '账'}</div>
                      <div className="msg-body">
                        <div className="bubble-row">
                          <div className="bubble">
                            {msg.content || (busy && msg.id === liveIdRef.current ? (
                              <span className="typing"><i /><i /><i /></span>
                            ) : '')}
                          </div>
                          {deletable && (
                            <button className="msg-del" aria-label="删除这条消息" onClick={() => void removeMessage(msg)}>
                              <Icon name="close" size={11} />
                            </button>
                          )}
                        </div>

                        {!!msg.actions?.length && (
                          <div className="action-stack">
                            {msg.actions.map((action, index) => {
                              const key = `${action.entity}:${action.id || index}`;
                              const undoable = action.id && ACTION_ENDPOINT[action.entity] && action.type.startsWith('add_');
                              return (
                                <div className="action-card" key={key}>
                                  <span className="ok"><Icon name="check" size={10} /></span>
                                  <div className="grow" style={{ minWidth: 0 }}>
                                    <div style={{ fontWeight: 550 }}>{action.summary}</div>
                                    <div className="tiny muted" style={{ marginTop: 2 }}>已保存 · {action.label || action.entity}{action.id ? ` · ${action.id}` : ''}</div>
                                  </div>
                                  {ENTITY_ROUTE[action.entity] && (
                                    <button className="btn ghost sm" onClick={() => onNavigate(ENTITY_ROUTE[action.entity])}>查看</button>
                                  )}
                                  {undoable && (
                                    undone[key] ? (
                                      <Tag tone="line">已撤销</Tag>
                                    ) : (
                                      <button className="btn ghost sm" onClick={() => undoSingle(action)}>撤销</button>
                                    )
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        <div className="msg-time">{timeOf(msg.at)}{msg.provider ? ` · ${msg.provider === 'offline' ? '本地速记' : msg.provider}` : ''}</div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="composer">
                <input
                  ref={inputRef}
                  className="input"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      void send();
                    }
                  }}
                  placeholder="直接说要记录的内容，例如：午餐 35 元 / 把刚才那笔改成 38 / 记住我不喝奶茶"
                  disabled={busy}
                />
                <button className="send-btn" onClick={() => void send()} disabled={busy || !input.trim()} aria-label="发送">
                  <Icon name="send" size={17} />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="quickask" style={{ marginTop: 14 }}>
        {QUICK_PROMPTS.map((prompt) => (
          <button key={prompt} className="pill" onClick={() => void send(prompt)} disabled={busy}>
            <Icon name="spark" size={12} /> {prompt}
          </button>
        ))}
      </div>

      <div className="tiny muted" style={{ marginTop: 14, lineHeight: 1.7 }}>
        可以让我记录、查询、修改或删除数据，也可以说「记住…」让我长期记住你的偏好（在 AI 设置里可管理记忆）。会话支持新建、切换与删除。
      </div>

      <Modal
        open={settingsOpen}
        title="AI 通道设置"
        sub="自动模式会优先使用 Ollama，其次使用已配置的兼容接口，全都不可用时回落到内置离线引擎。"
        onClose={() => setSettingsOpen(false)}
        footer={<><button className="btn" onClick={() => setSettingsOpen(false)}>取消</button><button className="btn primary" onClick={saveSettings}>保存</button></>}
      >
        <div className="form-grid">
          <div className="field full">
            <label>使用方式</label>
            <select className="select" value={form.provider} onChange={(e) => setForm({ ...form, provider: e.target.value })}>
              <option value="auto">自动（推荐）</option>
              <option value="ollama">优先 Ollama 本地模型</option>
              <option value="openai">OpenAI 兼容接口</option>
              <option value="offline">只用离线引擎</option>
            </select>
          </div>
          <div className="field full">
            <label>Ollama 地址</label>
            <input className="input" value={form.ollamaUrl} onChange={(e) => setForm({ ...form, ollamaUrl: e.target.value })} placeholder="http://127.0.0.1:11434" />
          </div>
          <div className="field full">
            <label>Ollama 模型</label>
            <input className="input" list="ollama-models" value={form.ollamaModel} onChange={(e) => setForm({ ...form, ollamaModel: e.target.value })} placeholder="例如：qwen2.5:1.5b" />
            <datalist id="ollama-models">
              {(status?.models || []).map((m) => <option key={m} value={m} />)}
            </datalist>
          </div>

          <div className="field full">
            <label>自定义接口（OpenAI 兼容）· 快捷接入</label>
            <div className="preset-row">
              {API_PRESETS.map((preset) => (
                <button key={preset.name} type="button" className="pill" onClick={() => applyPreset(preset)}>
                  {preset.name}
                </button>
              ))}
            </div>
          </div>
          <p className="form-note full">选择远程模型时，聊天内容及回答所需的记录会发给该服务。各业务页的 AI 解读会发送当前板块的统计数据。</p>
          <div className="field full"><label>Base URL</label><input className="input" value={form.openaiBaseUrl} onChange={(e) => setForm({ ...form, openaiBaseUrl: e.target.value })} placeholder="https://api.openai.com/v1" /></div>
          <div className="field"><label>API Key</label><input className="input" type="password" value={form.openaiKey} onChange={(e) => setForm({ ...form, openaiKey: e.target.value })} placeholder={status?.settings.hasOpenaiKey ? '已保存，留空则不修改' : '可留空'} /></div>
          <div className="field"><label>模型名</label><input className="input" value={form.openaiModel} onChange={(e) => setForm({ ...form, openaiModel: e.target.value })} placeholder="例如：gpt-4o-mini" /></div>

          <div className="field full">
            <label>长期记忆（{memories.length} 条）</label>
            {memories.length ? (
              <div className="memory-list">
                {memories.map((memory) => (
                  <div className="memory-item" key={memory.id}>
                    <span className="grow">{memory.text}</span>
                    <button className="chat-item-del" aria-label="删除记忆" onClick={() => void removeMemory(memory.id)}>
                      <Icon name="trash" size={12} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="tiny muted">对我说「记住…」我就会长期记住，比如「记住我不吃香菜」。</div>
            )}
          </div>

          <div className="field full">
            <div className="eval-box">
              <b>本机本地通道</b>：运行 <span className="mono">npm run llm</span> 后点上方「本地 llama.cpp」预设即可。<br />
              <b>Ollama</b>：安装后执行 <span className="mono">ollama pull qwen2.5:1.5b</span>，保持 <span className="mono">ollama serve</span> 运行，自动模式会优先使用它。
            </div>
          </div>
        </div>
      </Modal>
    </>
  );
}
