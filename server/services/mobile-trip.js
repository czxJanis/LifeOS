import { decodeFile } from '../lib/uploads.js';
import { isValidDate } from '../lib/dates.js';
import { attachTripMedia } from './trip-media.js';
import { createTrip } from './trips.js';

const MAX_PHOTOS = 3;
const MAX_BYTES = 1024 * 1024;

function decodePhoto(dataUrl) {
  const photo = decodeFile(dataUrl, { allow: ['jpg'], max: MAX_BYTES });
  const { buf } = photo;
  if (buf.length < 5 || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff ||
      buf.at(-2) !== 0xff || buf.at(-1) !== 0xd9) {
    throw new Error('照片内容无效，请重新选择照片。');
  }
  return photo;
}

export function createMobileTrip(data, date, context) {
  const { title, place, region, companions, highlights, gain, tags, endDate, photos = [] } = data;
  if (endDate && (!isValidDate(endDate) || endDate < date)) throw new Error('结束日期不能早于出发日期');
  if (!Array.isArray(photos) || photos.length > MAX_PHOTOS) throw new Error(`每条旅行最多暂存 ${MAX_PHOTOS} 张照片`);
  const decoded = photos.map(decodePhoto);
  const trip = createTrip({ title, place, region, companions, highlights, gain, tags, startDate: date, endDate });
  for (const [index, photo] of decoded.entries()) {
    attachTripMedia(trip, 'photo', { ...photo, name: `旅行照片-${index + 1}.jpg` }, context);
  }
  return { id: trip.id, summary: decoded.length ? `旅行 · ${trip.title} · ${decoded.length} 张照片` : `旅行 · ${trip.title}` };
}
