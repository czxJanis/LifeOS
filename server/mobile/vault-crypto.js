import {
  constants, createDecipheriv, createHash, createPrivateKey, createPublicKey, generateKeyPairSync, privateDecrypt, randomUUID,
} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { mobileConfigDirectory } from './config.js';

function readPrivateKey(directory) {
  const file = path.join(directory, 'vault-intake.pem');
  try {
    return createPrivateKey(fs.readFileSync(file));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const stage = path.join(directory, 'vault-intake-' + randomUUID() + '.tmp');
  try {
    fs.writeFileSync(stage, privateKey.export({ type: 'pkcs8', format: 'pem' }), { flag: 'wx', mode: 0o600, flush: true });
    fs.renameSync(stage, file);
  } finally {
    fs.rmSync(stage, { force: true });
  }
  return privateKey;
}

function decode(value, minimum, maximum = minimum) {
  if (typeof value !== 'string' || value.length > Math.ceil(maximum * 4 / 3) || !/^[a-zA-Z0-9_-]+$/.test(value)) {
    throw new Error('无效的密文');
  }
  const bytes = Buffer.from(value, 'base64url');
  if (bytes.length < minimum || bytes.length > maximum) throw new Error('无效的密文');
  return bytes;
}

export function loadMobileVaultCipher(dataDir) {
  const directory = mobileConfigDirectory(dataDir);
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const privateKey = readPrivateKey(directory);
  if (privateKey.asymmetricKeyType !== 'rsa' || privateKey.asymmetricKeyDetails?.modulusLength !== 2048) {
    throw new Error('手机录入密钥格式无效');
  }
  const publicKey = createPublicKey(privateKey).export({ type: 'spki', format: 'der' });
  const keyId = createHash('sha256').update(publicKey).digest('base64url');
  const version = 1;
  return {
    descriptor: { version, keyId, publicKey: publicKey.toString('base64url') },
    openDraft({ id, kind, date, data }) {
      if (data.version !== version || data.keyId !== keyId) {
        throw Object.assign(new Error('这条加密草稿需要原电脑的录入密钥，或请在手机上重新填写。'), { status: 422 });
      }
      try {
        const key = privateDecrypt({ key: privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
          decode(data.wrappedKey, 256));
        const encrypted = decode(data.ciphertext, 17, 8192);
        const decipher = createDecipheriv('aes-256-gcm', key, decode(data.iv, 12));
        decipher.setAAD(Buffer.from(JSON.stringify([version, id, kind, date, keyId])));
        decipher.setAuthTag(encrypted.subarray(-16));
        const values = JSON.parse(Buffer.concat([decipher.update(encrypted.subarray(0, -16)), decipher.final()]).toString('utf8'));
        if (!values || typeof values !== 'object' || Array.isArray(values)) throw new Error('无效的录入字段');
        return values;
      } catch {
        throw Object.assign(new Error('这条加密草稿无法验证，请重新填写。'), { status: 422 });
      }
    },
  };
}
