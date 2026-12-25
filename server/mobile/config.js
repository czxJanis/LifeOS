import fs from 'node:fs';
import { isIPv4 } from 'node:net';
import path from 'node:path';

export const mobileConfigDirectory = dataDir => path.join(dataDir, '.runtime', 'mobile');

export function isMobileAddress(address) {
  if (typeof address !== 'string' || !isIPv4(address)) return false;
  const [first, second] = address.split('.').map(Number);
  return address === '127.0.0.1' || first === 10 || (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168);
}

export function readMobileConfig(dataDir) {
  const directory = mobileConfigDirectory(dataDir);
  let raw;
  try {
    raw = fs.readFileSync(path.join(directory, 'mobile.json'), 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  const config = JSON.parse(raw);
  const { address, port, pairingCode, generation } = config ?? {};
  if (!isMobileAddress(address) || !Number.isInteger(port) || port < 1024 || port > 65535 ||
      !/^[a-zA-Z0-9_-]{22}$/.test(pairingCode || '') || !/^[a-f0-9]{32}$/.test(generation || '')) {
    throw Object.assign(new Error('手机录入设置无效，请重新运行配置命令'), { code: 'INVALID_MOBILE_CONFIG' });
  }
  const certificateDirectory = path.join(directory, generation);
  return { address, port, pairingCode, origin: `https://${address}:${port}`, certificateDirectory };
}
