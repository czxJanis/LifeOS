// 本地备忘录：仅保存在手机本机（localStorage），不会进入同步队列、不会上传到电脑。
const KEY = 'lifeos-mobile-memos';
const element = id => document.getElementById(id);

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

function load() {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; }
}
function persist(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list)); return true; } catch { return false; }
}

function formatTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const pad = n => String(n).padStart(2, '0');
  if (d.toDateString() === now.toDateString()) return `今天 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return `${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function startMemo() {
  const listEl = element('memo-list');
  const input = element('memo-text');
  const addBtn = element('memo-add');
  const countEl = element('memo-count');
  if (!listEl || !input || !addBtn) return;

  function render() {
    const memos = load();
    countEl.textContent = memos.length ? `${memos.length} 条` : '';
    listEl.replaceChildren();
    if (!memos.length) {
      const li = document.createElement('li');
      li.className = 'memo-empty';
      li.textContent = '还没有备忘，记下待办或灵感吧。';
      listEl.append(li);
      return;
    }
    for (const memo of memos) {
      const li = document.createElement('li');
      const body = document.createElement('div');
      body.className = 'memo-text';
      body.textContent = memo.text;
      const meta = document.createElement('span');
      meta.className = 'memo-meta';
      meta.textContent = formatTime(memo.createdAt);
      body.append(meta);
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'memo-del';
      del.textContent = '删除';
      del.addEventListener('click', () => {
        const next = load().filter(item => item.id !== memo.id);
        if (persist(next)) render();
      });
      li.append(body, del);
      listEl.append(li);
    }
  }

  function add() {
    const text = input.value.trim();
    if (!text) return;
    const memos = load();
    memos.unshift({ id: uid(), text, createdAt: new Date().toISOString() });
    if (persist(memos)) {
      input.value = '';
      render();
    } else {
      input.setCustomValidity('本机存储空间不足，无法保存。');
      input.reportValidity();
    }
  }

  addBtn.addEventListener('click', add);
  input.addEventListener('keydown', event => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') add();
  });

  render();
}
