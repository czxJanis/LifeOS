import React from 'react';
import { Icon } from './ui';
import { Avatar } from './Avatar';
import { NAV, NAV_GROUPS, type Route } from '../lib/routes';
import type { AIStatus } from '../types';

export function Sidebar({
  route,
  navigate,
  status,
  name,
  age,
  avatar,
  onAvatarUpload,
  onAvatarRemove,
  onEditProfile,
  onOpenSettings,
  collapsed,
  onToggle,
}: {
  route: Route;
  navigate: (r: Route) => void;
  status: AIStatus | null;
  name: string;
  age: number | null;
  avatar: string | null;
  onAvatarUpload: (dataUrl: string) => Promise<void>;
  onAvatarRemove: () => Promise<void>;
  onEditProfile?: () => void;
  onOpenSettings?: () => void;
  collapsed: boolean;
  onToggle: () => void;
}) {
  const providerLabel =
    status?.provider === 'ollama' ? `Ollama · ${status.model || '未选择模型'}` : status?.provider === 'openai' ? `OpenAI 兼容 · ${status.model}` : '离线速记引擎';
  return (
    <aside className={`rail ${collapsed ? 'collapsed' : ''}`}>
      <button className="rail-toggle" onClick={onToggle} aria-label={collapsed ? '展开侧边栏' : '收起侧边栏'} title={collapsed ? '展开侧边栏' : '收起侧边栏'}>
        <Icon name="arrow" size={14} />
      </button>
      <div>
        <div className="brand">
          <Avatar url={avatar} fallback={(name || 'J').slice(0, 1).toUpperCase()} onUpload={onAvatarUpload} onRemove={onAvatarRemove} onEdit={onEditProfile} />
          <div className="brand-text">
            <div className="brand-name">LIFE OS</div>
            <div className="brand-sub">
              {name}{age != null ? ` · ${age} 岁` : ''} · 私人档案
            </div>
          </div>
          <button className="brand-settings" onClick={onOpenSettings} title="设置" aria-label="设置">
            <Icon name="settings" size={15} />
          </button>
        </div>
        <nav className="nav" style={{ marginTop: 22 }}>
          {NAV_GROUPS.map((group) => (
            <div key={group} className="nav-group">
              <div className="nav-group-label">{group}</div>
              {NAV.filter((item) => item.group === group).map((item) => (
                <button
                  key={item.key}
                  aria-current={route === item.key ? 'page' : undefined}
                  className={`nav-item ${route === item.key ? 'active' : ''}`}
                  onClick={() => navigate(item.key)}
                  title={item.label}
                >
                  <Icon name={item.icon} size={17} />
                  <span className="nav-label">{item.label}</span>
                  <span className="num">{item.num}</span>
                </button>
              ))}
            </div>
          ))}
        </nav>
      </div>

      <div className="rail-foot">
        <button className="ai-chip" onClick={() => navigate('assistant')} style={{ textAlign: 'left', cursor: 'pointer', color: 'inherit', width: '100%' }}>
          <span className={`dot ${status?.ready ? 'on' : ''}`} />
          <div className="ai-chip-text" style={{ minWidth: 0 }}>
            <div className="ai-title truncate">{providerLabel}</div>
            <small>{status?.detail || '正在检测 AI 通道…'}</small>
          </div>
        </button>
        <div className="rail-note">生活里的每一份积累，都值得被记住。</div>
      </div>
    </aside>
  );
}

export function TabBar({ route, navigate }: { route: Route; navigate: (r: Route) => void }) {
  return (
    <nav className="tabbar">
      {NAV.map((item) => (
        <button key={item.key} aria-current={route === item.key ? 'page' : undefined} className={`tab ${route === item.key ? 'active' : ''}`} onClick={() => navigate(item.key)}>
          <Icon name={item.icon} size={18} />
          <span>{item.label}</span>
        </button>
      ))}
    </nav>
  );
}

export function PageHeader({
  eyebrow,
  title,
  desc,
  actions,
}: {
  eyebrow: string;
  title: React.ReactNode;
  desc?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  const [now] = React.useState(() => new Date());
  const dateText = `${now.getFullYear()} 年 ${now.getMonth() + 1} 月 ${now.getDate()} 日 · 周${
    ['日', '一', '二', '三', '四', '五', '六'][now.getDay()]
  }`;
  return (
    <header className="topbar">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <div className="page-title">{title}</div>
        {desc && <div className="card-sub" style={{ marginTop: 7, fontSize: 14, maxWidth: 620 }}>{desc}</div>}
      </div>
      <div className="topbar-side">
        {actions}
        <span className="tag line hide-sm">{dateText}</span>
      </div>
    </header>
  );
}
