import { getDb, insert, list, remove, update } from '../store.js';
import { isValidDate } from '../lib/dates.js';
import { resolvePlaceLocal } from '../lib/geo.js';

function daysBetween(start, end) {
  if (!isValidDate(start)) return 0;
  const s = new Date(`${start}T00:00:00`);
  const e = isValidDate(end) ? new Date(`${end}T00:00:00`) : s;
  return Math.max(1, Math.round((e - s) / 86400000) + 1);
}

/** 经纬度优先用已存坐标，缺失时用本地地点库兜底，不写库 */
function located(trip) {
  const lat = Number(trip.lat);
  const lng = Number(trip.lng);
  if (Number.isFinite(lat) && Number.isFinite(lng) && String(trip.lat ?? '').trim() !== '' && String(trip.lng ?? '').trim() !== '') {
    return { lat, lng, geoSource: trip.geoSource || 'manual' };
  }
  const found = resolvePlaceLocal({ place: trip.place, region: trip.region, title: trip.title });
  return found ? { lat: found.lat, lng: found.lng, geoSource: 'local' } : { lat: null, lng: null, geoSource: '' };
}

function coverOf(trip) {
  return trip.coverFile || trip.photos?.[0]?.file || null;
}

export function tripsOverview() {
  const trips = list('trips').sort((a, b) => String(b.startDate || b.createdAt).localeCompare(String(a.startDate || a.createdAt)));
  const places = new Set(trips.map((t) => t.place).filter(Boolean));
  const countries = new Set(trips.map((t) => t.region).filter(Boolean));
  const totalDays = trips.reduce((acc, t) => acc + daysBetween(t.startDate, t.endDate), 0);
  const photoCount = trips.reduce((acc, t) => acc + (t.photos || []).length, 0);
  const videoCount = trips.reduce((acc, t) => acc + (t.videos || []).length, 0);
  const regionMap = new Map();
  for (const t of trips) {
    if (!t.region) continue;
    if (!regionMap.has(t.region)) regionMap.set(t.region, { region: t.region, trips: 0, days: 0 });
    const row = regionMap.get(t.region);
    row.trips += 1;
    row.days += daysBetween(t.startDate, t.endDate);
  }
  const regions = [...regionMap.values()].sort((a, b) => b.trips - a.trips);

  const locatedTrips = trips.map((t) => ({ ...t, ...located(t) }));

  const mapPoints = locatedTrips
    .filter((t) => Number.isFinite(t.lat) && Number.isFinite(t.lng))
    .map((t) => ({
      id: t.id,
      title: t.title,
      place: t.place,
      region: t.region || '',
      lat: t.lat,
      lng: t.lng,
      date: t.startDate || '',
      cover: coverOf(t),
    }));

  return {
    trips: locatedTrips.map((t) => ({ ...t, days: daysBetween(t.startDate, t.endDate), cover: coverOf(t) })),
    regions,
    mapPoints,
    stats: {
      count: trips.length,
      places: places.size,
      countries: countries.size,
      regions: regions.length,
      days: totalDays,
      photoCount,
      videoCount,
    },
  };
}

const GEO_SOURCES = ['manual', 'local', 'ai'];

export function createTrip(input) {
  const title = String(input.title || '').trim();
  if (!title) throw new Error('旅行名称不能为空');
  const lat = Number(input.lat);
  const lng = Number(input.lng);
  const hasCoords = Number.isFinite(lat) && Number.isFinite(lng) && String(input.lat).trim() !== '' && String(input.lng).trim() !== '';
  return insert(
    'trips',
    {
      title: title.slice(0, 60),
      place: String(input.place || '').slice(0, 60),
      region: String(input.region || '').slice(0, 40),
      lat: Number.isFinite(lat) && String(input.lat).trim() !== '' ? Math.max(-90, Math.min(90, lat)) : null,
      lng: Number.isFinite(lng) && String(input.lng).trim() !== '' ? Math.max(-180, Math.min(180, lng)) : null,
      geoSource: hasCoords ? (GEO_SOURCES.includes(input.geoSource) ? input.geoSource : 'manual') : '',
      startDate: isValidDate(input.startDate) ? input.startDate : '',
      endDate: isValidDate(input.endDate) ? input.endDate : '',
      companions: String(input.companions || '').slice(0, 60),
      highlights: String(input.highlights || '').slice(0, 800),
      gain: String(input.gain || '').slice(0, 500),
      photos: [],
      videos: [],
      coverFile: null,
      tags: (Array.isArray(input.tags) ? input.tags : String(input.tags || '').split(/[,，、\s]+/)).map((t) => String(t).trim()).filter(Boolean).slice(0, 6),
    },
    'trip',
  );
}

export function editTrip(id, patch) {
  if (!getDb().trips.some((t) => t.id === id)) throw new Error('旅行不存在');
  const lat = Number(patch.lat);
  const lng = Number(patch.lng);
  return update('trips', id, {
    ...(patch.title !== undefined ? { title: String(patch.title).slice(0, 60) } : {}),
    ...(patch.place !== undefined ? { place: String(patch.place).slice(0, 60) } : {}),
    ...(patch.region !== undefined ? { region: String(patch.region).slice(0, 40) } : {}),
    ...(patch.lat !== undefined ? { lat: Number.isFinite(lat) && String(patch.lat).trim() !== '' ? Math.max(-90, Math.min(90, lat)) : null } : {}),
    ...(patch.lng !== undefined ? { lng: Number.isFinite(lng) && String(patch.lng).trim() !== '' ? Math.max(-180, Math.min(180, lng)) : null } : {}),
    ...(patch.geoSource !== undefined ? { geoSource: GEO_SOURCES.includes(patch.geoSource) ? patch.geoSource : '' } : {}),
    ...(patch.startDate !== undefined ? { startDate: isValidDate(patch.startDate) ? patch.startDate : '' } : {}),
    ...(patch.endDate !== undefined ? { endDate: isValidDate(patch.endDate) ? patch.endDate : '' } : {}),
    ...(patch.companions !== undefined ? { companions: String(patch.companions).slice(0, 60) } : {}),
    ...(patch.highlights !== undefined ? { highlights: String(patch.highlights).slice(0, 800) } : {}),
    ...(patch.gain !== undefined ? { gain: String(patch.gain).slice(0, 500) } : {}),
    ...(patch.tags !== undefined ? { tags: (Array.isArray(patch.tags) ? patch.tags : String(patch.tags || '').split(/[,，、\s]+/)).map((t) => String(t).trim()).filter(Boolean).slice(0, 6) } : {}),
  });
}

export function getTrip(id) {
  return getDb().trips.find((t) => t.id === id) || null;
}

export function addTripMedia(id, kind, item) {
  const trip = getTrip(id);
  if (!trip) throw new Error('旅行不存在');
  const key = kind === 'video' ? 'videos' : 'photos';
  const list2 = [...(trip[key] || []), item].slice(0, 60);
  return update('trips', id, { [key]: list2 });
}

export function removeTripMedia(id, kind, index) {
  const trip = getTrip(id);
  if (!trip) throw new Error('旅行不存在');
  const key = kind === 'video' ? 'videos' : 'photos';
  const rows = [...(trip[key] || [])];
  if (!Number.isInteger(index) || index < 0 || index >= rows.length) return null;
  const [removed] = rows.splice(index, 1);
  update('trips', id, { [key]: rows });
  return removed || null;
}

export function setTripCover(id, file) {
  if (!getTrip(id)) throw new Error('旅行不存在');
  return update('trips', id, { coverFile: file });
}

export function deleteTrip(id) {
  const trip = getTrip(id);
  if (!trip) return false;
  return remove('trips', id);
}
