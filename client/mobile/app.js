import { send } from './api.js';
import { updateCatalog } from './catalog.js';
import { clearSyncedEntries, listEntries, readCatalog, removeEntry, saveEntry } from './queue.js';
import { isHealthKind, renderHealthOptions } from './health.js';
import { forms, isPrivateDatedKind, isProtectedKind, secureOptionsReady } from './forms.js';
import { renderIdentity, setupIntakeMenu, startClock } from './home.js';
import { startMemo } from './memo.js';
import { renderMediaOptions } from './media.js';
import { parseTags, renderCatalogChoices } from './options.js';
import { isRelationshipKind, renderRelationshipOptions } from './relationships.js';
import { syncQueue } from './sync.js';
import { mountTripPhotos, TRIP_PHOTO_BUDGET, tripPhotoBytes } from './trip-photos.js';
import { needsVaultForm, sealVaultDraft } from './vault.js';

// 锁定背景层高度为像素值：仅在加载/旋转/resize 后更新，滚动过程中绝不重算，
// 避免地址栏伸缩使 cover 背景被反复缩放而产生“晃动”
const lockBackgroundHeight = () => {
  document.documentElement.style.setProperty('--bg-h', `${window.innerHeight}px`);
};
lockBackgroundHeight();
window.addEventListener('resize', lockBackgroundHeight);
window.addEventListener('orientationchange', lockBackgroundHeight);

const element = id => document.getElementById(id);
const text = (id, message) => { element(id).textContent = message; };
const form = element('record-form');
const kindField = element('kind');
const dateField = element('date');
const saveButton = element('save');
const syncButton = element('sync');
const cleanButton = element('clear-receipts');
let editId;
let tripPhotos;
let syncing = false;
let queueReady = false;
let cachedCatalog;
let catalogRefresh;
let catalogAttempt = 0;

const updateMenu = setupIntakeMenu(kindField, kind => {
  if (kindField.disabled) return false;
  if (kind !== kindField.value) {
    kindField.value = kind;
    resetForm();
    text('form-status', '');
  }
  element('form-title').focus({ preventScroll: true });
  return true;
});
element('profile-avatar').addEventListener('error', event => { event.currentTarget.hidden = true; });
startClock();
startMemo();

function localDate() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

function renderFields(values = {}) {
  const fields = element('fields');
  fields.replaceChildren();
  const kind = kindField.value;
  const schema = forms[kind];
  text('form-title', schema.label);
  updateMenu(kind);
  text('date-label', schema.dateLabel || '记录日期');
  for (const [name, title, definition] of schema.fields) {
    const { multiline, options, catalogField, ...attributes } = definition;
    const field = document.createElement(options ? 'select' : multiline ? 'textarea' : 'input');
    const label = document.createElement('label');
    Object.assign(field, { id: 'entry-' + name, name, ...attributes });
    label.htmlFor = field.id;
    label.textContent = title;
    if (options) for (const [value, caption] of options) field.add(new Option(caption, value));
    if (Object.hasOwn(values, name)) {
      const value = Array.isArray(values[name]) ? values[name].join('，') : values[name];
      if (catalogField) field.dataset.preferred = value;
      else field.value = value;
    }
    if (name === 'accountId' && values.accountName) field.dataset.accountName = values.accountName;
    if (field.type !== 'hidden') fields.append(label);
    fields.append(field);
  }
  tripPhotos = kind === 'trip' ? mountTripPhotos(fields, values.photos) : undefined;
  renderCurrentOptions();
}

function renderCurrentOptions() {
  const kind = kindField.value;
  const catalog = cachedCatalog?.data;
  renderCatalogChoices(kind, catalog);
  renderHealthOptions(kind, catalog?.health);
  if (kind === 'media') renderMediaOptions(catalog?.media);
  if (isRelationshipKind(kind)) renderRelationshipOptions(kind, catalog?.relationships);
  text('protected-status', isProtectedKind(kind) && !secureOptionsReady(kind, catalog) ? '请先配对并同步。' : '');
}

function resetForm() {
  editId = undefined;
  const kind = kindField.value;
  form.reset();
  kindField.value = kind;
  dateField.value = localDate();
  text('save', '暂存');
  element('cancel-edit').hidden = true;
  renderFields();
}

function beginEdit(row) {
  if (saveButton.disabled) return;
  editId = row.id;
  kindField.value = row.kind;
  dateField.value = row.date;
  const protectedDraft = isProtectedKind(row.kind);
  renderFields(protectedDraft ? {} : row.data);
  text('save', '保存修改');
  element('cancel-edit').hidden = false;
  text('form-status', protectedDraft ? '请重新填写。' : '');
  const heading = element('form-title');
  heading.focus({ preventScroll: true });
  heading.scrollIntoView({ block: 'start' });
}

function addButton(container, label, click) {
  const button = document.createElement('button');
  button.className = 'secondary';
  button.type = 'button';
  button.textContent = label;
  button.addEventListener('click', click);
  container.append(button);
}

function shortDescription(row) {
  if (row.summaries) return row.summaries.join('；');
  if (isProtectedKind(row.kind)) return '已加密暂存';
  const { data } = row;
  if (row.kind === 'finance') return data.type === 'transfer'
    ? `储蓄转入日常 ¥${data.amount}${data.note ? ' ' + data.note : ''}`.trim()
    : `余额更新 ¥${data.amount}${data.accountName ? ' · ' + data.accountName : ''}${data.note ? ' ' + data.note : ''}`.trim();
  if (row.kind === 'body') return `体重 ${data.weight} kg`;
  if (row.kind === 'hobby-log') return data.minutes ? `${data.hobbyName} · ${data.minutes} 分钟` : `${data.hobbyName} · 消费 ¥${data.cost}`;
  if (row.kind === 'hobby') return data.name;
  if (row.kind === 'trip') return data.photos?.length ? `${data.title} · ${data.photos.length} 张照片` : data.title;
  if (row.kind === 'career-challenge') return `目标挑战 · ${data.challenge || ''}`.slice(0, 150);
  return String(data.message || data.title || data.exercise || data.content || '').slice(0, 150);
}

async function renderQueue(snapshot) {
  const entries = snapshot ?? await listEntries();
  const list = element('records');
  list.replaceChildren();
  syncButton.disabled = syncing || !queueReady;
  const confirmed = entries.filter(row => row.state === 'synced').length;
  const outstanding = entries.length - confirmed;
  const photoBytes = entries.reduce((total, row) => total + tripPhotoBytes(row), 0);
  const mb = (photoBytes / (1024 * 1024)).toFixed(1);
  text('storage-usage', `待处理 ${outstanding} · 回执 ${confirmed} · 照片 ${mb} / ${TRIP_PHOTO_BUDGET / (1024 * 1024)} MB`);
  cleanButton.disabled = !confirmed;
  for (const row of entries) {
    const li = document.createElement('li');
    const head = document.createElement('div');
    const type = document.createElement('strong');
    const state = document.createElement('span');
    const summary = document.createElement('p');
    const controls = document.createElement('div');
    head.className = 'row-head';
    state.className = 'entry-state';
    controls.className = 'buttons';
    type.textContent = isPrivateDatedKind(row.kind) ? forms[row.kind].label : `${forms[row.kind].label} · ${row.date}`;
    state.textContent = { synced: '已同步', pending: '待同步', failed: '需要修改' }[row.state];
    summary.textContent = shortDescription(row);
    head.append(type, state);
    li.append(head, summary);
    if (row.error) {
      const detail = document.createElement('p');
      detail.className = 'entry-error';
      detail.textContent = row.error;
      li.append(detail);
    }
    if (row.state === 'failed' || (row.state === 'pending' && !row.attempted)) {
      addButton(controls, isProtectedKind(row.kind) ? '重新填写' : '编辑', () => beginEdit(row));
    }
    addButton(controls, row.state === 'synced' ? '移除回执' : '移除暂存', async () => {
      const prompt = row.state === 'pending' && row.attempted
        ? '这条记录可能已经写入电脑，只是手机尚未拿到回执。移除手机上的记录？'
        : '移除手机上的这条记录？';
      if (!window.confirm(prompt)) return;
      try {
        const removed = await removeEntry(row);
        if (removed && editId === row.id) resetForm();
        if (!removed) text('sync-status', '记录状态已变更，请核对后再移除。');
        await renderQueue();
      } catch {
        text('sync-status', '手机存储暂时不可用，请重试。');
      }
    });
    li.append(controls);
    list.append(li);
  }
  if (!entries.length) {
    const message = document.createElement('li');
    message.textContent = '暂无记录';
    list.append(message);
  }
}

async function refreshSync(manual = false) {
  if (!queueReady || syncing || (!manual && document.hidden)) return;
  syncing = true;
  syncButton.disabled = true;
  let snapshot;
  try {
    snapshot = await listEntries();
    const pendingIds = snapshot.filter(row => row.state === 'pending').reverse().map(row => row.id);
    if (!pendingIds.length) return;
    if (!navigator.onLine) {
      text('sync-status', manual ? '暂未连接电脑。' : '');
      return;
    }
    snapshot = undefined;
    const result = await syncQueue(pendingIds);
    const saved = result.saved ? `已同步 ${result.saved} 项。` : '';
    const failed = result.failed ? `有 ${result.failed} 条记录需要修改。` : '';
    if (result.issue === 'pair') {
      text('sync-status', saved + failed + '请先配对。');
      element('pairing').open = true;
    } else if (result.issue) {
      text('sync-status', saved + failed + '未确认的记录已保留。');
    } else if (saved || failed) {
      text('sync-status', saved + failed);
    }
  } catch {
    text('sync-status', '手机存储暂时不可用，请重试。');
  } finally {
    syncing = false;
    syncButton.disabled = false;
    try { await renderQueue(snapshot); } catch { text('sync-status', '刷新暂存列表失败，请重新打开页面。'); }
  }
}

async function refreshCatalog(force = false) {
  if (!queueReady || !navigator.onLine || (!force && document.hidden)) return;
  if (catalogRefresh) {
    if (force) {
      await catalogRefresh;
      return refreshCatalog(true);
    }
    return;
  }
  if (!force && Date.now() - catalogAttempt < 30_000) return;
  catalogAttempt = Date.now();
  const request = loadCatalog(force);
  catalogRefresh = request;
  try { await request; } finally { catalogRefresh = undefined; }
}

async function loadCatalog(force) {
  try {
    const previous = cachedCatalog;
    cachedCatalog = await updateCatalog(previous);
    const { data, avatar } = cachedCatalog;
    if (JSON.stringify(previous?.data) !== JSON.stringify(data)) renderCurrentOptions();
    renderIdentity(data.profile, avatar);
  } catch (error) {
    if (force && error.status === 401) {
      text('sync-status', '请先配对。');
      element('pairing').open = true;
    } else if (force && !syncing) text('sync-status', '暂未连接电脑。');
  }
}

function refreshAll(force = false) {
  if (force && !navigator.onLine) text('sync-status', '暂未连接电脑。');
  void refreshCatalog(force);
  void refreshSync(force);
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (!queueReady || saveButton.disabled) return;
  const kind = kindField.value;
  const date = dateField.value;
  const values = new FormData(form);
  const data = Object.fromEntries(forms[kind].fields.map(([key]) => [key, values.get(key)]));
  if (kind === 'diary') {
    data.tags = parseTags(data.tags);
    if (data.tags.length > 8 || data.tags.some(tag => tag.length > 12)) {
      text('form-status', '最多 8 个标签，每个标签最多 12 字。');
      return;
    }
  }
  if (kind === 'finance' && data.accountId) {
    const account = element('entry-accountId');
    data.accountName = cachedCatalog?.data.accounts.find(row => row.id === data.accountId)?.name || account.dataset.accountName ||
      account.selectedOptions[0]?.textContent;
  }
  if (kind === 'quick' && needsVaultForm(data.message)) {
    text('form-status', '请在「密码续费」里加密暂存账号或密码。');
    return;
  }
  if (kind === 'subscription') data.forever = data.forever === 'true';
  const health = isHealthKind(kind);
  if ((health || kind === 'trip') && data.endDate && data.endDate < date) {
    text('form-status', kind === 'trip' ? '结束日期不能早于出发日期。' : '结束日期不能早于开始日期。');
    return;
  }
  if (kind === 'trip') {
    if (tripPhotos.busy()) {
      text('form-status', '照片还在压缩，请稍等。');
      return;
    }
    data.photos = tripPhotos.photos();
  }
  const replacedId = editId;
  const privateDate = isPrivateDatedKind(kind);
  saveButton.disabled = true;
  kindField.disabled = true;
  const entry = {
    id: crypto.randomUUID(), kind, date: privateDate ? localDate() : date,
    data: privateDate ? { ...data, recordDate: date } : data, state: 'pending', createdAt: new Date().toISOString(),
  };
  try {
    if (isProtectedKind(kind)) {
      if (!secureOptionsReady(kind, cachedCatalog?.data)) {
        text('form-status', '请先配对并同步，输入已保留。');
        return;
      }
      if (isRelationshipKind(kind) && !cachedCatalog.data.relationships.persons.some(person => person.id === data.personId)) {
        text('form-status', '请刷新选项并选择仍在列表中的人物。');
        return;
      }
      entry.data = await sealVaultDraft(cachedCatalog.data.vaultKey, entry);
    }
    const saved = await saveEntry(entry, replacedId);
    if (!saved) {
      text('form-status', '该记录的同步状态已经变化。修改内容仍在表单里，请先核对队列。');
      return;
    }
  } catch (error) {
    text('form-status', error.code === 'photo-budget' ? error.message : '暂存失败，输入仍在表单里，请重试。');
    return;
  } finally {
    saveButton.disabled = false;
    kindField.disabled = false;
  }
  resetForm();
  text('form-status', '已暂存');
  navigator.storage?.persist?.().catch(() => {});
  try { await renderQueue(); } catch { text('sync-status', '刷新暂存列表失败，请重新打开页面。'); }
  void refreshSync();
});

element('pair-form').addEventListener('submit', async event => {
  event.preventDefault();
  const field = element('code');
  try {
    const result = await send('/api/pair', { code: field.value.trim() });
    if (!result?.ok) throw new Error();
    field.value = '';
    text('pair-status', '已配对');
    refreshAll(true);
  } catch (error) {
    text('pair-status', error.status === 401 ? error.message : '连不上电脑，请核对 Wi-Fi、地址和 LifeOS 是否正在运行。');
  }
});

kindField.addEventListener('change', () => {
  renderFields();
  text('form-status', '');
});
element('cancel-edit').addEventListener('click', () => {
  if (saveButton.disabled) return;
  resetForm();
  text('form-status', '');
});
syncButton.addEventListener('click', event => { event.stopPropagation(); refreshAll(true); });
cleanButton.addEventListener('click', async () => {
  if (!window.confirm('清理手机上已同步的回执？待同步草稿和电脑记录会保留。')) return;
  cleanButton.disabled = true;
  try {
    const removed = await clearSyncedEntries();
    text('storage-status', `已清理 ${removed} 条手机回执。`);
    await renderQueue();
  } catch {
    text('storage-status', '清理暂时失败，请重试。');
    cleanButton.disabled = false;
  }
});
window.addEventListener('online', () => { catalogAttempt = 0; refreshAll(); });
window.addEventListener('focus', () => refreshAll());
document.addEventListener('visibilitychange', () => refreshAll());
setInterval(() => { if (!document.hidden && navigator.onLine) refreshAll(); }, 20_000);

kindField.value = 'quick';
resetForm();
try {
  cachedCatalog = await readCatalog();
  renderIdentity(cachedCatalog?.data.profile, cachedCatalog?.avatar);
  renderCurrentOptions();
  queueReady = true;
  await renderQueue();
  saveButton.disabled = !window.isSecureContext || typeof crypto.randomUUID !== 'function';
  if (!window.isSecureContext || !navigator.serviceWorker) throw new Error('当前浏览器不能启用离线页面，请检查 HTTPS 设置。');
  let reloadedForNewShell = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // 新版离线外壳接管后自动刷新一次，避免继续使用旧脚本
    if (reloadedForNewShell) return;
    reloadedForNewShell = true;
    window.location.reload();
  });
  try {
    await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
    await navigator.serviceWorker.ready;
  } catch (error) {
    console.warn('[LifeOS] Service Worker 注册失败：', error);
    text('sync-status', '离线暂存未启用：浏览器安全设置阻止了离线缓存。请换用 Chrome/Edge 打开，或在当前浏览器设置里关闭“安全浏览/网址安全检测”后下拉刷新重试。');
  }
  refreshAll();
} catch (error) {
  text('form-status', error.message || '暂时无法暂存');
}
