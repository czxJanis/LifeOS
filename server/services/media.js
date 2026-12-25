import { getDb, insert, list, remove, transact, update } from '../store.js';
import { isValidDate } from '../lib/dates.js';
import { removeFilesAfterCommit } from '../lib/file-commit.js';
import { storedPath, UPLOAD_DIR } from '../lib/uploads.js';

export const MEDIA_KINDS = [
  { key: 'book', label: '书籍' },
  { key: 'movie', label: '电影' },
  { key: 'series', label: '剧集' },
  { key: 'music', label: '音乐' },
  { key: 'other', label: '其他' },
];

const KINDS = MEDIA_KINDS.map((k) => k.key);
const STATUSES = { book: ['想读', '在读', '读完'], movie: ['想看', '看过'], series: ['想看', '在追', '看完'], music: ['想听', '听过'], other: ['想看', '看过'] };

function kindLabel(key) {
  return (MEDIA_KINDS.find((k) => k.key === key) || MEDIA_KINDS[4]).label;
}

export function mediaOverview() {
  const items = list('mediaItems').sort((a, b) =>
    String(b.finishedAt || b.createdAt).localeCompare(String(a.finishedAt || a.createdAt)),
  );

  const byKind = MEDIA_KINDS.map((kind) => ({
    ...kind,
    count: items.filter((i) => i.kind === kind.key).length,
    done: items.filter((i) => i.kind === kind.key && /完|过/.test(i.status || '')).length,
  }));

  const rated = items.filter((i) => Number(i.rating) > 0);
  const avgRating = rated.length ? Math.round((rated.reduce((acc, i) => acc + Number(i.rating), 0) / rated.length) * 10) / 10 : 0;

  const yearMap = new Map();
  for (const item of items) {
    const year = String(item.finishedAt || '').slice(0, 4);
    if (!year) continue;
    if (!yearMap.has(year)) yearMap.set(year, { year, count: 0, rating: 0, rated: 0 });
    const row = yearMap.get(year);
    row.count += 1;
    if (Number(item.rating) > 0) {
      row.rating += Number(item.rating);
      row.rated += 1;
    }
  }
  const years = [...yearMap.values()]
    .map((r) => ({ year: r.year, count: r.count, avgRating: r.rated ? Math.round((r.rating / r.rated) * 10) / 10 : 0 }))
    .sort((a, b) => a.year.localeCompare(b.year));

  const thisYear = String(new Date().getFullYear());
  const currentYear = years.find((y) => y.year === thisYear);

  return {
    items,
    kinds: MEDIA_KINDS,
    statuses: STATUSES,
    byKind,
    years,
    stats: {
      count: items.length,
      doneCount: items.filter((i) => /完|过/.test(i.status || '')).length,
      ratingCount: rated.length,
      avgRating,
      thisYear: currentYear?.count || 0,
      topRated: items.filter((i) => Number(i.rating) >= 4).length,
      gainCount: items.filter((i) => String(i.gain || '').trim()).length,
    },
  };
}

export function createMedia(input) {
  const title = String(input.title || '').trim();
  if (!title) throw new Error('名称不能为空');
  const kind = KINDS.includes(input.kind) ? input.kind : 'book';
  return insert(
    'mediaItems',
    {
      kind,
      title: title.slice(0, 80),
      creator: String(input.creator || '').slice(0, 60),
      year: String(input.year || '').slice(0, 10),
      status: String(input.status || STATUSES[kind][0]).slice(0, 10),
      rating: Math.max(0, Math.min(5, Number(input.rating) || 0)),
      review: String(input.review || '').slice(0, 1000),
      gain: String(input.gain || '').slice(0, 500),
      finishedAt: isValidDate(input.finishedAt) ? input.finishedAt : '',
      tags: (Array.isArray(input.tags) ? input.tags : String(input.tags || '').split(/[,，、\s]+/)).map((t) => String(t).trim()).filter(Boolean).slice(0, 6),
    },
    'md',
  );
}

export function editMedia(id, patch) {
  if (!getDb().mediaItems.some((m) => m.id === id)) throw new Error('条目不存在');
  return update('mediaItems', id, {
    ...(patch.kind !== undefined && KINDS.includes(patch.kind) ? { kind: patch.kind } : {}),
    ...(patch.title !== undefined ? { title: String(patch.title).slice(0, 80) } : {}),
    ...(patch.creator !== undefined ? { creator: String(patch.creator).slice(0, 60) } : {}),
    ...(patch.year !== undefined ? { year: String(patch.year).slice(0, 10) } : {}),
    ...(patch.status !== undefined ? { status: String(patch.status).slice(0, 10) } : {}),
    ...(patch.rating !== undefined ? { rating: Math.max(0, Math.min(5, Number(patch.rating) || 0)) } : {}),
    ...(patch.review !== undefined ? { review: String(patch.review).slice(0, 1000) } : {}),
    ...(patch.gain !== undefined ? { gain: String(patch.gain).slice(0, 500) } : {}),
    ...(patch.finishedAt !== undefined ? { finishedAt: isValidDate(patch.finishedAt) ? patch.finishedAt : '' } : {}),
    ...(patch.tags !== undefined ? { tags: (Array.isArray(patch.tags) ? patch.tags : String(patch.tags || '').split(/[,，、\s]+/)).map((t) => String(t).trim()).filter(Boolean).slice(0, 6) } : {}),
  });
}

export function getMedia(id) {
  return getDb().mediaItems.find((m) => m.id === id) || null;
}

export function setMediaCover(id, file) {
  if (!getMedia(id)) throw new Error('条目不存在');
  return update('mediaItems', id, { coverFile: file });
}

export function deleteMedia(id) {
  return transact(context => {
    const item = getMedia(id);
    if (!item) return false;
    const cover = item.coverFile ? storedPath(UPLOAD_DIR, item.coverFile) : null;
    const removed = remove('mediaItems', id);
    if (removed && cover) removeFilesAfterCommit([cover], context);
    return removed;
  });
}

export { kindLabel, STATUSES as MEDIA_STATUSES };
