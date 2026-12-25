import express from 'express';
import { timingSafeEqual } from 'node:crypto';
import { mobileCatalog } from '../services/mobile-catalog.js';
import { commitMobileEntry } from '../services/mobile-intake.js';
import { readMobileAvatar } from '../services/profile.js';

const COOKIE = '__Host-lifeos-mobile';

function secretMatches(actual, expected) {
  if (typeof actual !== 'string') return false;
  const received = Buffer.from(actual);
  const secret = Buffer.from(expected);
  return received.length === secret.length && timingSafeEqual(received, secret);
}

function sessionToken(req) {
  const prefix = COOKIE + '=';
  return (req.headers.cookie || '').split(';').map(part => part.trim())
    .find(part => part.startsWith(prefix))?.slice(prefix.length);
}

export function createMobileApp({ origin, pairingCode, assets, vaultCipher }) {
  const app = express();
  const expectedHost = new URL(origin).host;
  function requirePairing(req, res, next) {
    if (!secretMatches(sessionToken(req), pairingCode)) return res.status(401).json({ error: '请先配对手机' });
    next();
  }
  const smallJson = express.json({ limit: '128kb' });
  const tripJson = express.json({ limit: '5mb' });
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    if (req.headers.host !== expectedHost) return res.status(403).json({ error: '请使用已配置的手机录入地址' });
    // 指南页使用内联样式，单独放行；其余页面保持原有安全策略
    const isGuide = req.path === '/guide.html' || req.path === '/docs/mobile';
    const csp = isGuide
      ? "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
      : "default-src 'self'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'";
    res.setHeader('Content-Security-Policy', csp);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST' || req.headers.origin !== origin) {
      return res.status(403).json({ error: '请从手机录入页发送请求' });
    }
    next();
  });

  app.post('/api/pair', smallJson, (req, res) => {
    if (!secretMatches(req.body?.code, pairingCode)) return res.status(401).json({ error: '配对码不正确' });
    res.cookie(COOKIE, pairingCode, { httpOnly: true, secure: true, sameSite: 'strict', path: '/', maxAge: 365 * 86400_000 });
    res.json({ ok: true });
  });
  app.post('/api/catalog', requirePairing, smallJson, (req, res) => res.json({
    ...mobileCatalog(), vaultKey: vaultCipher?.descriptor || null,
  }));
  app.post('/api/profile-avatar', requirePairing, smallJson, (req, res) => {
    const avatar = readMobileAvatar(req.body?.version);
    if (!avatar) return res.status(404).json({ error: '头像不可用' });
    res.json(avatar);
  });
  app.post('/api/intake', requirePairing, smallJson, (req, res) => {
    if (req.body?.kind === 'trip') return res.status(400).json({ error: '请使用手机旅行录入入口' });
    res.json(commitMobileEntry(req.body, { openVaultDraft: vaultCipher?.openDraft }));
  });
  app.post('/api/trip-intake', requirePairing, tripJson, (req, res) => {
    if (req.body?.kind !== 'trip') return res.status(400).json({ error: '此入口仅接受旅行记录' });
    res.json(commitMobileEntry(req.body));
  });
  app.use('/api', (req, res) => res.status(404).json({ error: '此接口不在手机录入服务中' }));
  app.use(express.static(assets, {
    dotfiles: 'deny',
    // 手机端文件小，直接禁用缓存，确保每次打开都拿到最新版本（避免手机浏览器缓存旧页面）
    setHeaders: (res) => res.setHeader('Cache-Control', 'no-store'),
  }));
  app.use((req, res) => res.sendStatus(404));
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (typeof error.syscall === 'string') {
      console.error('[mobile] 文件访问失败：', error.code || error.syscall);
      return res.status(500).json({ error: '电脑暂时无法读写数据，手机记录已保留，请稍后重试。' });
    }
    const status = Number.isInteger(error.status) ? error.status : 400;
    const message = error.type === 'entity.parse.failed' ? '请求内容格式无效'
      : error.type === 'entity.too.large' ? '录入数据过大，请减少附件后重试。' : error.message;
    res.status(status).json({ error: message });
  });
  return app;
}
