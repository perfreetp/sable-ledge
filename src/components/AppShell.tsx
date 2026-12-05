import { useEffect, useMemo, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Drawer, Select, Tooltip, App as AntApp } from 'antd'
import {
  AppstoreOutlined, LineChartOutlined, ColumnHeightOutlined, AuditOutlined,
  SettingOutlined, MenuOutlined, MoonOutlined, SunOutlined, ExperimentOutlined,
} from '@ant-design/icons'
import { api, CASES_CHANGED_EVENT } from '../api/client'
import { usePrefs } from '../store/PrefsContext'
import { useWorkspace } from '../store/WorkspaceContext'
import { useUsers } from '../store/UsersContext'
import RoleSwitch from './RoleSwitch'
import { STATUS_META } from '../utils/align'
import type { CaseSummary } from '../types'

const NAV = [
  { path: '/cases', label: '案件工作台', icon: <AppstoreOutlined />, key: 'cases' },
  { path: '/spectrum', label: '谱图审阅', icon: <LineChartOutlined />, key: 'spectrum' },
  { path: '/peaks', label: '峰表比对', icon: <ColumnHeightOutlined />, key: 'peaks' },
  { path: '/flow', label: '复核流转', icon: <AuditOutlined />, key: 'flow' },
  { path: '/settings', label: '主题与端点', icon: <SettingOutlined />, key: 'settings' },
]

function BrandMark() {
  return (
    <div className="brand-logo">
      <svg viewBox="0 0 32 32" fill="none" aria-hidden>
        <path d="M3 22 H8 L10.5 11 L14 27 L17 15 L19.5 20 H22 L24.5 9 L27 22 H29"
          stroke="#fff" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  )
}

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const location = useLocation()
  const navigate = useNavigate()
  const { pendingCount } = useShellData()
  return (
    <nav className="sider-nav">
      <div className="nav-group-label">质谱复核工作台</div>
      {NAV.map((item) => {
        const active = location.pathname === item.path || location.pathname.startsWith(item.path + '/')
        return (
          <button
            key={item.key}
            className={`nav-item ${active ? 'active' : ''}`}
            onClick={() => { navigate(item.path); onNavigate?.() }}
          >
            {item.icon}
            <span>{item.label}</span>
            {item.key === 'flow' && pendingCount > 0 && <span className="nav-badge">{pendingCount}</span>}
          </button>
        )
      })}
    </nav>
  )
}

// 外壳共享的案件列表数据(顶栏选择器 + 待复核角标)
function useShellData() {
  const [cases, setCases] = useState<CaseSummary[]>([])
  const [pendingCount, setPendingCount] = useState(0)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let alive = true
    api.cases({ limit: 200 }).then((r) => {
      if (!alive) return
      setCases(r.items)
      setPendingCount(r.counts.pending)
    }).catch(() => {})
    const handler = () => setTick((t) => t + 1)
    window.addEventListener(CASES_CHANGED_EVENT, handler)
    window.addEventListener('msrw:data-changed', handler)
    return () => {
      alive = false
      window.removeEventListener(CASES_CHANGED_EVENT, handler)
      window.removeEventListener('msrw:data-changed', handler)
    }
  }, [tick])
  return { cases, pendingCount }
}

function SiderFooter() {
  const { currentUser } = useUsers()
  return (
    <div className="sider-footer">
      <RoleSwitch />
      <div className="user-card">
        <span className="user-avatar" style={{ background: currentUser.color }}>{currentUser.name.slice(0, 1)}</span>
        <div className="user-meta">
          <div className="user-name">{currentUser.name}</div>
          <div className="user-role">{currentUser.title}</div>
        </div>
      </div>
    </div>
  )
}

export default function AppShell() {
  const [drawerOpen, setDrawerOpen] = useState(false)
  const { themeMode, setThemeMode } = usePrefs()
  const { caseId, selectCase } = useWorkspace()
  const { cases } = useShellData()
  const { currentUser } = useUsers()
  const navigate = useNavigate()
  const location = useLocation()
  const { message } = AntApp.useApp()

  const options = useMemo(() => cases.map((c) => ({
    value: c.id,
    searchText: `${c.code} ${c.sampleName} ${c.analyte}`,
    label: (
      <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
        <span className="code-mono" style={{ fontSize: 12 }}>{c.code}</span>
        <span style={{ color: 'var(--text-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.sampleName}</span>
        <span className={`status-tag ${STATUS_META[c.status].cls}`} style={{ marginLeft: 'auto', transform: 'scale(0.9)', transformOrigin: 'right center' }}>
          {STATUS_META[c.status].label}
        </span>
      </span>
    ),
  })), [cases])

  const currentCase = cases.find((c) => c.id === caseId)

  return (
    <div className="app-shell">
      {/* 桌面侧边栏 */}
      <aside className="app-sider">
        <div className="brand-block">
          <BrandMark />
          <div className="brand-text">
            <div className="brand-name">质谱谱图复核</div>
            <div className="brand-sub">MS Spectrum Review</div>
          </div>
        </div>
        <NavList />
        <SiderFooter />
      </aside>

      <div className="app-main">
        <header className="app-topbar">
          <button className="icon-btn topbar-menu-btn" aria-label="打开导航" onClick={() => setDrawerOpen(true)}>
            <MenuOutlined />
          </button>

          <div className="case-select-wrap">
            <Select
              value={caseId}
              onChange={(id) => { selectCase(id); message.info(`已切换复核单：${cases.find((c) => c.id === id)?.code ?? id}`) }}
              options={options}
              showSearch
              placeholder="选择复核单 / 样品"
              optionFilterProp="searchText"
              filterOption={(input, option) => String(option?.searchText ?? '').toLowerCase().includes(input.toLowerCase())}
              variant="filled"
              style={{ fontWeight: 550 }}
            />
          </div>

          <div className="topbar-spacer" />

          <div className="topbar-actions">
            <div className="role-switch-top">
              <RoleSwitch compact />
            </div>
            <Tooltip title={themeMode === 'light' ? '切换到深色模式' : '切换到浅色模式'}>
              <button
                className="icon-btn"
                aria-label="切换主题"
                onClick={() => setThemeMode(themeMode === 'light' ? 'dark' : 'light')}
              >
                {themeMode === 'light' ? <MoonOutlined /> : <SunOutlined />}
              </button>
            </Tooltip>
            <div className="topbar-user" title={currentUser.title}>
              <span className="user-avatar" style={{ background: currentUser.color }}>{currentUser.name.slice(0, 1)}</span>
              <span className="user-name">{currentUser.name} · {currentUser.role === 'supervisor' ? '主管' : '分析员'}</span>
            </div>
          </div>
        </header>

        <main className="app-content" key={location.pathname}>
          <Outlet />
        </main>
      </div>

      {/* 平板/手机抽屉导航 */}
      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        placement="left"
        width={272}
        className="mobile-drawer"
        styles={{ body: { padding: 14, display: 'flex', flexDirection: 'column', background: 'var(--surface)' } }}
        title={null}
        closable={false}
      >
        <div className="brand-block" style={{ borderBottom: '1px solid var(--border)' }}>
          <BrandMark />
          <div className="brand-text">
            <div className="brand-name" style={{ color: 'var(--text)' }}>质谱谱图复核</div>
            <div className="brand-sub" style={{ color: 'var(--text-3)' }}>MS Spectrum Review</div>
          </div>
        </div>
        <NavList onNavigate={() => setDrawerOpen(false)} />
        <div style={{ marginTop: 'auto' }}>
          <SiderFooter />
        </div>
      </Drawer>
    </div>
  )
}
