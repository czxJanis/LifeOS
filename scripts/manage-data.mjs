import path from 'node:path';
import { assertDataDirectory, resolveDataLocation } from '../server/storage/data-location.js';
import { readDataVersion } from '../server/storage/data-version.js';
import { createBackup, restoreBackup, verifyBackup } from '../server/storage/data-transfer.js';

const root = path.resolve(import.meta.dirname, '..');
const [command, first, second, ...extra] = process.argv.slice(2);
const usage = [
  'npm run data -- path',
  'npm run data -- backup <新备份目录> [数据目录]',
  'npm run data -- verify <备份目录>',
  'npm run data -- restore <备份目录> <新数据目录>',
].join('\n');

try {
  let result;
  if (command === 'path' && !first) {
    const location = resolveDataLocation({ root });
    const { hasDatabase } = assertDataDirectory(location.directory);
    result = { ...location, hasDatabase, schema: hasDatabase ? readDataVersion(path.join(location.directory, 'db.json')) : null };
  } else if (command === 'backup' && first && !extra.length) {
    result = createBackup(second || resolveDataLocation({ root }).directory, first);
  } else if (command === 'verify' && first && !second) {
    result = verifyBackup(first);
  } else if (command === 'restore' && first && second && !extra.length) {
    result = restoreBackup(first, second);
  } else {
    if (command && command !== '--help') process.exitCode = 1;
    console.log(usage);
  }
  if (result) console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error('Life OS 数据维护：' + error.message);
  process.exitCode = 1;
}
