import { NavLink, Outlet } from 'react-router-dom';
import { Suspense } from 'react';
import { useAuthStore, ROLE_LABEL } from '../store/auth.js';
import { useAppStore } from '../store/app.js';
import { useTransitionNavigate } from '../lib/navigate.js';
import { OfflineBanner, Toast } from './Common.jsx';

const NAV = {
  nurse: [
    { section: '随访工作' },
    { to: '/workbench', icon: '📋', label: '护士工作台' },
    { to: '/', icon: '📊', label: '性能对比看板', end: true },
    { section: '档案查询' },
    { to: '/patients', icon: '🧑‍⚕️', label: '病人列表' },
  ],
  doctor: [
    { section: '诊疗视图' },
    { to: '/doctor', icon: '📈', label: '我的病人趋势' },
    { to: '/patients', icon: '🧑‍⚕️', label: '病人列表' },
    { section: '系统' },
    { to: '/', icon: '📊', label: '性能对比看板', end: true },
  ],
  qc: [
    { section: '质量控制' },
    { to: '/qc', icon: '🛡️', label: '质控总览' },
    { to: '/patients', icon: '🧑‍⚕️', label: '全量病人' },
    { section: '系统' },
    { to: '/', icon: '📊', label: '性能对比看板', end: true },
  ],
};

function ModeSwitch() {
  const mode = useAppStore((s) => s.mode);
  const setMode = useAppStore((s) => s.setMode);
  return (
    <div className="mode-switch" title="切换前端优化模式,页面会整体刷新并重新计量">
      <button className={mode === 'on' ? 'on' : ''} onClick={() => setMode('on')}>
        ⚡ 优化开启
      </button>
      <button className={mode === 'off' ? 'on' : ''} onClick={() => setMode('off')}>
        📦 优化关闭
      </button>
    </div>
  );
}

export default function AppLayout() {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const { simOffline, setSimOffline, online } = useAppStore();
  const navigate = useTransitionNavigate();
  const nav = NAV[user?.role] || [];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <h1>🏥 麻醉复苏随访</h1>
          <small>PACU Follow-up Portal</small>
        </div>
        <nav className="nav">
          {nav.map((item, i) => (item.section
            ? <div className="nav-section" key={i}>{item.section}</div>
            : (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              >
                <span className="ico">{item.icon}</span>
                <span>{item.label}</span>
              </NavLink>
            )))}
        </nav>
        <div className="user-card">
          <div className="uname">{user?.name}</div>
          <div className="urole">{ROLE_LABEL[user?.role]} · {user?.title}</div>
          <button
            className="btn sm"
            style={{ width: '100%', background: 'rgba(255,255,255,.08)', color: '#e2e8f0', borderColor: 'rgba(255,255,255,.15)' }}
            onClick={() => { logout(); navigate('/login'); }}
          >
            切换身份
          </button>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <h2>术后麻醉复苏随访门户</h2>
          <label className="small" style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={simOffline}
              onChange={(e) => setSimOffline(e.target.checked)}
            />
            模拟断网
          </label>
          <span className={`badge ${online ? 'done' : 'pending'}`}>
            {online ? '在线' : '离线'}
          </span>
          <ModeSwitch />
        </header>
        <OfflineBanner />
        <main className="content">
          <Suspense fallback={<RouteFallback />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
      <Toast />
    </div>
  );
}

function RouteFallback() {
  return (
    <div className="page-fade">
      <div className="card">
        <span className="skeleton sk-title" />
        <span className="skeleton sk-line" style={{ width: '80%' }} />
        <span className="skeleton sk-line" style={{ width: '60%' }} />
      </div>
    </div>
  );
}
