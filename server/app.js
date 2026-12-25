import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, DIST, ROOT } from './config.js';
import { dataDirectoryId } from './storage/data-location.js';
import api from './routes/api.js';

export function createApp() {
  const app = express();
  app.use(express.json({ limit: '180mb' }));
  // root 用于让启动器识别端口上运行的是不是同一份 Life OS（避免连到旧拷贝）
  const storageId = dataDirectoryId(DATA_DIR);
  app.get('/api/health', (req, res) => res.json({ ok: true, app: 'life-os', root: ROOT, storageId, time: new Date().toISOString() }));
  app.use('/api', api);
  app.use('/api', (req, res) => res.status(404).json({ error: 'Not Found' }));

  // 手机端联通指南（桌面端入口）；手机端同源访问 /guide.html
  app.get('/docs/mobile', (req, res) => {
    const guide = path.join(ROOT, 'client', 'mobile', 'guide.html');
    if (!fs.existsSync(guide)) return res.status(404).send('指南页未找到');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.sendFile(guide);
  });

  if (fs.existsSync(DIST)) {
    app.use(express.static(DIST, {
      maxAge: '1h',
      index: false,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      },
    }));
    app.use((req, res, next) => {
      if (req.method !== 'GET') return next();
      const index = path.join(DIST, 'index.html');
      if (!fs.existsSync(index)) return next();
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      return res.sendFile(index);
    });
  } else {
    app.use((req, res) => res.status(200).type('html').send(
      '<html><body style="font-family:system-ui;padding:40px"><h3>服务已启动</h3><p>前端尚未构建。开发模式请运行 <code>npm run dev</code>，生产模式先运行 <code>npm run build</code>。</p></body></html>',
    ));
  }

  app.use((err, req, res, next) => {
    console.error('[api]', err.message);
    if (res.headersSent) return next(err);
    const status = Number.isInteger(err.status) && err.status >= 400 && err.status < 600 ? err.status : 400;
    res.status(status).json({ error: err.message || '请求失败' });
  });
  return app;
}
