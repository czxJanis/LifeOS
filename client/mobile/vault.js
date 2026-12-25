const vaultKinds = new Set(['vault-account', 'subscription']);
const encoder = new TextEncoder();

export const isVaultKind = kind => vaultKinds.has(kind);
export const needsVaultForm = text => /密码|口令|密钥|验证码|应用账号\s*[:：]|API[ _-]?Key|password|passcode|secret/i.test(text);

function decode(value) {
  return Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
}

function encode(value) {
  return btoa(Array.from(new Uint8Array(value), byte => String.fromCharCode(byte)).join(''))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export async function sealVaultDraft(descriptor, { id, kind, date, data }) {
  if (descriptor?.version !== 1 || !descriptor.publicKey || !descriptor.keyId) {
    throw new Error('请先连接已配对的电脑，并同步加密录入所需的公钥。');
  }
  const { version, keyId } = descriptor;
  const publicKey = await crypto.subtle.importKey('spki', decode(descriptor.publicKey),
    { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['wrapKey']);
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const additionalData = encoder.encode(JSON.stringify([version, id, kind, date, keyId]));
  const [wrappedKey, ciphertext] = await Promise.all([
    crypto.subtle.wrapKey('raw', key, publicKey, { name: 'RSA-OAEP' }),
    crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData, tagLength: 128 }, key, encoder.encode(JSON.stringify(data))),
  ]);
  return { version, keyId, wrappedKey: encode(wrappedKey), iv: encode(iv), ciphertext: encode(ciphertext) };
}
