import { TRIP_PHOTO_BUDGET, tripPhotoBytes } from './trip-photos.js';

const ENTRIES = 'entries';
const CATALOG = 'catalog';
let database;

function openQueue() {
  if (database) return database;
  const opening = new Promise((resolve, reject) => {
    const request = indexedDB.open('lifeos-mobile', 2);
    let blocked = false;
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(ENTRIES)) db.createObjectStore(ENTRIES, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(CATALOG)) db.createObjectStore(CATALOG);
    };
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) return db.close();
      db.onversionchange = () => { db.close(); forget(); };
      db.onclose = forget;
      resolve(db);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      blocked = true;
      reject(new Error('请关闭其他 LifeOS 手机录入页面后再试'));
    };
    function forget() {
      if (database === opening) database = undefined;
    }
  });
  database = opening;
  void opening.catch(() => { if (database === opening) database = undefined; });
  return opening;
}

async function inDatabase(store, mode, operation) {
  const db = await openQueue();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(store, mode);
    let value;
    transaction.oncomplete = () => resolve(value);
    transaction.onabort = () => reject(transaction.error || new Error('手机暂存未完成'));
    operation(transaction.objectStore(store), result => { value = result; });
  });
}

export function listEntries() {
  return inDatabase(ENTRIES, 'readonly', (store, setResult) => {
    const request = store.getAll();
    request.onsuccess = () => setResult(request.result.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  });
}

function canReplace(previous) {
  return previous?.state === 'failed' || (previous?.state === 'pending' && !previous.attempted);
}

export async function saveEntry(entry, replacedId) {
  const photoBytes = tripPhotoBytes(entry);
  const result = await inDatabase(ENTRIES, 'readwrite', (store, setResult) => {
    const insert = (previous, used = 0) => {
      if (replacedId && !canReplace(previous)) return setResult(false);
      if (used + photoBytes > TRIP_PHOTO_BUDGET) return setResult('photo-budget');
      if (replacedId) store.delete(replacedId);
      store.add(entry);
      setResult(true);
    };
    if (photoBytes) {
      const request = store.getAll();
      request.onsuccess = () => {
        const rows = request.result;
        const used = rows.reduce((sum, row) => row.id === replacedId ? sum : sum + tripPhotoBytes(row), 0);
        insert(rows.find(row => row.id === replacedId), used);
      };
      return;
    }
    if (!replacedId) return insert();
    const request = store.get(replacedId);
    request.onsuccess = () => insert(request.result);
  });
  if (result === 'photo-budget') {
    throw Object.assign(new Error('手机暂存照片已达到上限，请先同步旧照片，或移除不需要的暂存照片。'), { code: 'photo-budget' });
  }
  return result;
}

export function changeEntry(id, decide) {
  return inDatabase(ENTRIES, 'readwrite', (store, setResult) => {
    const request = store.get(id);
    request.onsuccess = () => {
      const current = request.result;
      if (!current) return;
      const next = decide(current);
      if (next === null) store.delete(id);
      else if (next) store.put(next);
      setResult(next);
    };
  });
}

export async function removeEntry(snapshot) {
  const removed = await changeEntry(snapshot.id, current =>
    current.state === snapshot.state && Boolean(current.attempted) === Boolean(snapshot.attempted) ? null : undefined);
  return removed === null;
}

export function clearSyncedEntries() {
  return inDatabase(ENTRIES, 'readwrite', (store, setResult) => {
    let removed = 0;
    const request = store.openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return setResult(removed);
      if (cursor.value.state === 'synced') {
        cursor.delete();
        removed++;
      }
      cursor.continue();
    };
  });
}

export function readCatalog() {
  return inDatabase(CATALOG, 'readonly', (store, setResult) => {
    const request = store.get('current');
    request.onsuccess = () => setResult(request.result);
  });
}

export function saveCatalog(catalog) {
  return inDatabase(CATALOG, 'readwrite', store => store.put(catalog, 'current'));
}

