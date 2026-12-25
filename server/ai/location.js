import { completeForStatus } from './model.js';
import { getStatus } from './status.js';
import { parseModelJson } from './json.js';

/** 让大模型把地点解析成经纬度；模型不可用或结果非法时返回 null */
export async function locateWithAI(input = {}) {
  const query = [input.place, input.region, input.title]
    .map((s) => String(s || '').trim())
    .filter(Boolean)
    .join(' · ');
  if (!query) return null;

  const status = await getStatus();
  if (!status.ready || status.provider === 'offline') return null;

  const messages = [
    {
      role: 'system',
      content:
        '你是地理定位助手。根据用户给出的地点，返回该地点的经纬度。只输出一个 JSON 对象，不要解释、不要代码块。格式：{"lat":数字,"lng":数字,"place":"规范城市名","region":"国家或地区"}',
    },
    { role: 'user', content: `地点：${query}` },
  ];

  const raw = await completeForStatus(messages, status);
  let data;
  try {
    data = parseModelJson(raw);
  } catch {
    return null;
  }
  if (data.lat == null || data.lng == null || data.lat === '' || data.lng === '') return null;
  const lat = Number(data.lat);
  const lng = Number(data.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;

  return {
    lat: Math.round(lat * 1000) / 1000,
    lng: Math.round(lng * 1000) / 1000,
    place: String(data.place || input.place || '').slice(0, 60),
    region: String(data.region || input.region || '').slice(0, 40),
    source: 'ai',
  };
}
