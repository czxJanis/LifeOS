import React from 'react';
import { Modal } from './ui';
import { endpoints } from '../lib/api';
import { toast } from '../lib/toast';
import type { AutostartState } from '../types';

export function SettingsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [state, setState] = React.useState<AutostartState | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setState(null);
    endpoints.autostart()
      .then(setState)
      .catch((err: any) => toast(err?.message || '读取设置失败', 'error'));
  }, [open]);

  const toggle = async (next: boolean) => {
    setBusy(true);
    try {
      const res = await endpoints.setAutostart(next);
      setState(res);
      toast(next ? '已开启开机自启动' : '已关闭开机自启动');
    } catch (err: any) {
      toast(err?.message || '设置失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} title="设置" width={480} onClose={onClose}>
      <div className="settings-row">
        <div className="settings-row-main">
          <div className="settings-row-title">开机自启动</div>
          <div className="settings-row-desc">
            登录系统后自动在后台运行 LifeOS 服务（不弹出窗口），手机端可随时同步。
            开启后请勿移动 LifeOS 的安装目录，否则启动项会失效。
          </div>
          {state?.stale && (
            <div className="settings-warn">检测到一个指向旧路径的失效启动项，开启自启动时会自动清理。</div>
          )}
          {state?.error && <div className="settings-warn">{state.error}</div>}
        </div>
        <button
          type="button"
          className={`switch ${state?.enabled ? 'on' : ''}`}
          role="switch"
          aria-checked={!!state?.enabled}
          disabled={busy || !state}
          onClick={() => state && toggle(!state.enabled)}
        >
          <span className="switch-thumb" />
        </button>
      </div>
    </Modal>
  );
}
