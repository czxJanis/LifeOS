import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from '../server/config.js';
import { isMobileAddress, mobileConfigDirectory, readMobileConfig } from '../server/mobile/config.js';

function openssl(directory, ...args) {
  const executable = process.env.LIFE_OS_OPENSSL || 'openssl';
  const result = spawnSync(executable, args, {
    cwd: directory, windowsHide: true, encoding: 'utf8',
    env: { ...process.env, OPENSSL_CONF: path.join(directory, 'openssl.cnf') },
  });
  if (result.error?.code === 'ENOENT') throw new Error('未找到 OpenSSL，请安装或设置 LIFE_OS_OPENSSL 为 openssl.exe 的完整路径');
  if (result.status !== 0) throw new Error(result.error?.message || result.stderr.trim() || 'OpenSSL 执行失败');
}

function configure(address, port) {
  const directory = mobileConfigDirectory(DATA_DIR);
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const generation = randomBytes(16).toString('hex');
  const certificateDirectory = path.join(directory, generation);
  const temporaryConfig = path.join(directory, generation + '.json');
  const configFile = path.join(directory, 'mobile.json');
  fs.mkdirSync(certificateDirectory, { mode: 0o700 });
  let published = false;
  try {
    fs.writeFileSync(path.join(certificateDirectory, 'openssl.cnf'), '[req]\ndistinguished_name=dn\n[dn]\n');
    openssl(certificateDirectory, 'req', '-x509', '-newkey', 'rsa:2048', '-noenc', '-sha256', '-days', '825',
      '-keyout', 'ca-key.pem', '-out', 'ca.pem', '-subj', '/CN=LifeOS Mobile Local CA',
      '-addext', 'basicConstraints=critical,CA:TRUE,pathlen:0', '-addext', 'keyUsage=critical,keyCertSign,cRLSign');
    openssl(certificateDirectory, 'req', '-new', '-newkey', 'rsa:2048', '-noenc', '-sha256',
      '-keyout', 'key.pem', '-out', 'server.csr', '-subj', '/CN=LifeOS Mobile');
    fs.writeFileSync(path.join(certificateDirectory, 'extensions.cnf'), [
      'basicConstraints=critical,CA:FALSE', 'keyUsage=critical,digitalSignature,keyEncipherment',
      'extendedKeyUsage=serverAuth', 'subjectKeyIdentifier=hash', 'authorityKeyIdentifier=keyid,issuer',
      `subjectAltName=IP:${address}`,
    ].join('\n'));
    openssl(certificateDirectory, 'x509', '-req', '-in', 'server.csr', '-CA', 'ca.pem', '-CAkey', 'ca-key.pem',
      '-CAcreateserial', '-out', 'server.pem', '-days', '365', '-sha256', '-extfile', 'extensions.cnf');
    openssl(certificateDirectory, 'verify', '-CAfile', 'ca.pem', '-verify_ip', address, 'server.pem');
    openssl(certificateDirectory, 'x509', '-in', 'ca.pem', '-outform', 'DER', '-out', 'LifeOS-Mobile-CA.cer');
    const pairingCode = randomBytes(16).toString('base64url');
    fs.writeFileSync(temporaryConfig, JSON.stringify({ address, port, generation, pairingCode }, null, 2), { mode: 0o600, flush: true });
    let previous;
    try {
      previous = readMobileConfig(DATA_DIR);
    } catch (error) {
      if (!(error instanceof SyntaxError) && error.code !== 'INVALID_MOBILE_CONFIG') throw error;
    }
    fs.renameSync(temporaryConfig, configFile);
    published = true;
    if (previous) {
      // The generation path was validated by readMobileConfig.
      for (const file of ['key.pem', 'server.pem', 'LifeOS-Mobile-CA.cer']) {
        fs.rmSync(path.join(previous.certificateDirectory, file), { force: true });
      }
    }
  } finally {
    fs.rmSync(temporaryConfig, { force: true });
    const transient = ['ca-key.pem', 'ca.pem', 'ca.srl', 'server.csr', 'extensions.cnf', 'openssl.cnf'];
    if (!published) transient.push('key.pem', 'server.pem', 'LifeOS-Mobile-CA.cer');
    for (const file of transient) fs.rmSync(path.join(certificateDirectory, file), { force: true });
  }
}

try {
  const [command, address, portArg, ...extra] = process.argv.slice(2);
  if (command === 'setup') {
    const port = Number(portArg ?? 5443);
    if (extra.length || !isMobileAddress(address) || !Number.isInteger(port) || port < 1024 || port > 65535) {
      throw new Error('用法：npm run mobile -- setup <本机局域网 IPv4> [端口，默认 5443]');
    }
    configure(address, port);
  } else if (command !== 'info' || address) {
    throw new Error('用法：npm run mobile -- setup <本机局域网 IPv4> [端口]，或 npm run mobile -- info');
  }
  const config = readMobileConfig(DATA_DIR);
  if (!config) throw new Error('手机录入尚未配置');
  console.log('手机地址 ' + config.origin);
  console.log('配对码 ' + config.pairingCode);
  console.log('只传此证书到手机 ' + path.join(config.certificateDirectory, 'LifeOS-Mobile-CA.cer'));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
