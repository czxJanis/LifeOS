import React from 'react';
import { Sidebar, TabBar } from './components/AppShell';
import { PageBoundary } from './components/PageBoundary';
import { Loading, Toaster } from './components/ui';
import { ProfileModal } from './components/ProfileModal';
import { SettingsModal } from './components/SettingsModal';
import { Cover } from './pages/Cover';
import { useFetch, useHashRoute } from './lib/hooks';
import { connectDataEvents } from './lib/data-events';
import { endpoints } from './lib/api';
import { toast } from './lib/toast';
import type { AIStatus, Overview } from './types';
const Dashboard = React.lazy(() => import('./pages/Dashboard').then(module => ({ default: module.Dashboard })));
const Finance = React.lazy(() => import('./pages/Finance').then(module => ({ default: module.Finance })));
const Body = React.lazy(() => import('./pages/Body').then(module => ({ default: module.Body })));
const Health = React.lazy(() => import('./pages/Health').then(module => ({ default: module.Health })));
const Hobby = React.lazy(() => import('./pages/Hobby').then(module => ({ default: module.Hobby })));
const Diary = React.lazy(() => import('./pages/Diary').then(module => ({ default: module.Diary })));
const Vault = React.lazy(() => import('./pages/Vault').then(module => ({ default: module.Vault })));
const Career = React.lazy(() => import('./pages/Career').then(module => ({ default: module.Career })));
const Credentials = React.lazy(() => import('./pages/Credentials').then(module => ({ default: module.Credentials })));
const Media = React.lazy(() => import('./pages/Media').then(module => ({ default: module.Media })));
const Trips = React.lazy(() => import('./pages/Trips').then(module => ({ default: module.Trips })));
const Rpg = React.lazy(() => import('./pages/Rpg').then(module => ({ default: module.Rpg })));
const Relations = React.lazy(() => import('./pages/Relations').then(module => ({ default: module.Relations })));
const Assistant = React.lazy(() => import('./pages/Assistant').then(module => ({ default: module.Assistant })));

export default function App() {
  const { route, navigate } = useHashRoute();
  const { data: overview, loading: overviewLoading, error: overviewError, refresh: refreshOverview } = useFetch<Overview>('/overview');
  const [status, setStatus] = React.useState<AIStatus | null>(null);
  const [avatarVer, setAvatarVer] = React.useState(0);
  const [collapsed, setCollapsed] = React.useState(() => localStorage.getItem('rail.collapsed') === '1');
  const toggleRail = React.useCallback(() => {
    setCollapsed(c => {
      localStorage.setItem('rail.collapsed', c ? '0' : '1');
      return !c;
    });
  }, []);

  const loadStatus = React.useCallback(() => {
    endpoints
      .aiStatus()
      .then(setStatus)
      .catch(() => setStatus(null));
  }, []);

  React.useEffect(() => {
    loadStatus();
    const timer = setInterval(loadStatus, 20000);
    return () => clearInterval(timer);
  }, [loadStatus]);

  React.useEffect(() => {
    connectDataEvents();
  }, []);

  const profile = overview?.profile || { name: '', age: null, birthday: '', avatarFile: undefined };
  const avatarUrl = profile.avatarFile ? `/api/profile/avatar?v=${avatarVer}` : null;

  const uploadAvatar = React.useCallback(
    async (dataUrl: string) => {
      await endpoints.uploadAvatar(dataUrl);
      setAvatarVer(Date.now());
    },
    []
  );
  const removeAvatar = React.useCallback(async () => {
    await endpoints.deleteAvatar();
    setAvatarVer(Date.now());
  }, []);

  const [profileOpen, setProfileOpen] = React.useState(false);
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const saveProfile = React.useCallback(
    async (patch: { name: string; birthday?: string; gender: string }) => {
      await endpoints.updateProfile(patch);
      await refreshOverview();
      toast('个人资料已更新');
    },
    [refreshOverview]
  );

  if (route === 'cover') {
    return (
      <>
        <Cover onEnter={() => navigate('overview')} />
        <Toaster />
      </>
    );
  }

  return (
    <div className={`app route-${route} ${collapsed ? 'rail-collapsed' : ''}`}>
      <div className="page-bg" aria-hidden="true" />
      <a className="skip-link" href="#main-content" onClick={event => { event.preventDefault(); document.getElementById('main-content')?.focus(); }}>跳到主要内容</a>
      <Sidebar
        route={route}
        navigate={navigate}
        status={status}
        name={profile.name}
        age={profile.age}
        avatar={avatarUrl}
        onAvatarUpload={uploadAvatar}
        onAvatarRemove={removeAvatar}
        onEditProfile={() => setProfileOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        collapsed={collapsed}
        onToggle={toggleRail}
      />
      <main className="main" id="main-content" tabIndex={-1}>
        <PageBoundary key={route}>
        <React.Suspense fallback={<div className="card"><Loading /></div>}>
          {route === 'overview' && (
            overviewError && !overviewLoading ? (
              <section className="card" role="alert">
                <h2>暂时无法载入生活总览</h2>
                <p className="card-sub">{overviewError}</p>
                <button className="btn primary" onClick={refreshOverview}>重新加载</button>
              </section>
            ) : <Dashboard data={overview} navigate={navigate} />
          )}
          {route === 'finance' && <Finance />}
          {route === 'body' && <Body />}
          {route === 'health' && <Health />}
          {route === 'hobby' && <Hobby />}
          {route === 'diary' && <Diary />}
          {route === 'vault' && <Vault />}
          {route === 'career' && <Career />}
          {route === 'credentials' && <Credentials />}
          {route === 'media' && <Media />}
          {route === 'trips' && <Trips />}
          {route === 'rpg' && <Rpg />}
          {route === 'relations' && <Relations />}
          {route === 'assistant' && <Assistant status={status} refreshStatus={loadStatus} onNavigate={navigate} avatar={avatarUrl} userInitial={(profile.name || 'J').slice(0, 1).toUpperCase()} />}
          </React.Suspense>
        </PageBoundary>
      </main>
      <TabBar route={route} navigate={navigate} />
      <Toaster />
      <ProfileModal
        open={profileOpen}
        name={profile.name || ''}
        birthday={profile.birthday || ''}
        age={profile.age}
        gender={(profile as { gender?: string }).gender || ''}
        avatarUrl={avatarUrl}
        onClose={() => setProfileOpen(false)}
        onUpload={uploadAvatar}
        onRemove={removeAvatar}
        onSave={saveProfile}
      />
      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}
