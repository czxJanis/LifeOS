import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const files = fs.readdirSync('server', { recursive: true }).filter(f => f.endsWith('.js')).map(f => path.join('server', f));
files.push('scripts/manage-data.mjs', 'scripts/setup-mobile.mjs', 'scripts/bake-male-body.mjs', 'tools/portable/launcher.mjs');
files.push(...fs.readdirSync('client/mobile').filter(file => file.endsWith('.js')).map(file => path.join('client/mobile', file)));
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (result.status !== 0) { console.error(result.stderr); process.exit(1); }
}
console.log('Server and launcher syntax OK:', files.length, 'files');
