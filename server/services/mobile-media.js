import { createMedia, MEDIA_KINDS, MEDIA_STATUSES } from './media.js';

export function mobileMediaOptions() {
  return { kinds: MEDIA_KINDS, statuses: MEDIA_STATUSES };
}

export function createMobileMedia(data, date) {
  const { kind, title, creator, status, review, gain, tags } = data;
  if (typeof kind !== 'string' || !Object.hasOwn(MEDIA_STATUSES, kind)) throw new Error('请选择书影音类型');
  const statuses = MEDIA_STATUSES[kind];
  if (!statuses.includes(status)) throw new Error('请选择与类型对应的状态');
  const rating = data.rating === '' || data.rating === undefined ? 0 : Number(data.rating);
  if (!Number.isInteger(rating) || rating < 0 || rating > 5) throw new Error('评分须在 0 到 5 之间');
  const record = createMedia({
    kind, title, creator, status, rating, review, gain, tags,
    finishedAt: status === statuses.at(-1) ? date : '',
  });
  return { id: record.id, summary: `书影音 · ${record.title}` };
}
