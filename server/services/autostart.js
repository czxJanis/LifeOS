import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT } from '../config.js';

/** 我们管理的开机启动快捷方式名称 */
const SHORTCUT_NAME = 'LifeOS.lnk';
/** 旧版（失效）启动项名称，指向已不存在的 F:\life 路径 */
const LEGACY_NAME = 'Life OS.lnk';

const VBS = path.join(ROOT, 'Start-LifeOS.vbs');
const ICON = path.join(ROOT, 'lifeos.ico');

function startupDir() {
  const appdata = process.env.APPDATA;
  if (!appdata) throw new Error('无法定位当前用户的启动目录（APPDATA 未设置）');
  return path.join(appdata, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup');
}

function runPs(script) {
  return execFileSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
    { encoding: 'utf8', windowsHide: true, timeout: 15000 },
  );
}

const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";

/** 读取启动目录里与 LifeOS 相关的快捷方式，返回 [{ name, target, args }] */
function readShortcuts() {
  const dir = startupDir();
  const script = `
$ws = New-Object -ComObject WScript.Shell
$dir = ${q(dir)}
$tab = [char]9
$nl = [Environment]::NewLine
$out = @()
foreach ($n in @(${q(SHORTCUT_NAME)}, ${q(LEGACY_NAME)})) {
  $p = Join-Path $dir $n
  if (Test-Path -LiteralPath $p) {
    $s = $ws.CreateShortcut($p)
    $out += ($n + $tab + $s.TargetPath + $tab + $s.Arguments)
  }
}
$out -join $nl
`.trim();
  const out = runPs(script);
  return out
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [name, target = '', args = ''] = line.split('\t');
      return { name, target, args };
    });
}

/** 判断快捷方式是否指向我们当前这份安装的 vbs */
function pointsToUs(item) {
  const target = String(item.target || '').toLowerCase();
  const args = String(item.args || '');
  return /wscript\.exe$/.test(target) && /--no-window/.test(args) && args.toLowerCase().includes(VBS.toLowerCase());
}

/** 失效旧启动项：存在但目标文件不存在 */
function isStaleLegacy(item) {
  // 从 Arguments 里提取被引号包裹的 vbs 路径
  const m = /"([^"]+)"/.exec(String(item.args || ''));
  const candidate = m ? m[1] : item.target;
  return !!candidate && !fs.existsSync(candidate);
}

export function getAutostart() {
  let items = [];
  try {
    items = readShortcuts();
  } catch (err) {
    return { enabled: false, stale: false, error: String(err.message || err) };
  }
  const ours = items.find((i) => i.name === SHORTCUT_NAME);
  const legacy = items.find((i) => i.name === LEGACY_NAME);
  return {
    enabled: !!ours && pointsToUs(ours),
    stale: !!legacy && isStaleLegacy(legacy),
  };
}

export function setAutostart(enabled) {
  const dir = startupDir();
  fs.mkdirSync(dir, { recursive: true });
  const lnkPath = path.join(dir, SHORTCUT_NAME);

  if (enabled) {
    // 先清理指向旧路径的失效启动项，避免开机报错
    const legacyPath = path.join(dir, LEGACY_NAME);
    if (fs.existsSync(legacyPath)) {
      try {
        const info = readShortcuts().find((i) => i.name === LEGACY_NAME);
        if (!info || isStaleLegacy(info)) fs.rmSync(legacyPath, { force: true });
      } catch { /* 清理失败不阻断主流程 */ }
    }
    const script = `
$ws = New-Object -ComObject WScript.Shell
$lnk = $ws.CreateShortcut(${q(lnkPath)})
$lnk.TargetPath = 'C:\\Windows\\System32\\wscript.exe'
$lnk.Arguments = '"${VBS}" --no-window'
$lnk.WorkingDirectory = ${q(ROOT)}
$lnk.IconLocation = '${ICON},0'
$lnk.WindowStyle = 7
$lnk.Description = 'LifeOS background service (auto-start, no window)'
$lnk.Save()
Write-Output 'ok'
`.trim();
    runPs(script);
    if (!fs.existsSync(lnkPath)) throw new Error('快捷方式创建失败');
  } else {
    if (fs.existsSync(lnkPath)) fs.rmSync(lnkPath, { force: true });
  }
  return getAutostart();
}
