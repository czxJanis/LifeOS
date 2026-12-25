import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import { createMobileApp } from './app.js';
import { readMobileConfig } from './config.js';
import { loadMobileVaultCipher } from './vault-crypto.js';

export function startMobileListener(dataDir, assets) {
  try {
    const config = readMobileConfig(dataDir);
    if (!config) return null;
    const { certificateDirectory, address, port, origin } = config;
    const options = {
      key: fs.readFileSync(path.join(certificateDirectory, 'key.pem')),
      cert: fs.readFileSync(path.join(certificateDirectory, 'server.pem')),
    };
    let vaultCipher;
    try {
      vaultCipher = loadMobileVaultCipher(dataDir);
    } catch (error) {
      console.error('[mobile] 暂时无法启用加密录入：', error.code || error.message);
    }
    const server = https.createServer(options, createMobileApp({ ...config, assets, vaultCipher }));
    server.on('error', error => console.error('[mobile] 手机录入监听失败：', error.code || error.message));
    server.listen(port, address, () => console.log('Life OS 手机录入页 · ' + origin));
    return server;
  } catch (error) {
    console.error('[mobile] 手机录入当前未启用：', error.code || error.message);
    return null;
  }
}
