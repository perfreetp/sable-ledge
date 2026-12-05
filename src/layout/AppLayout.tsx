import { useMemo } from 'react'
import { Layout, Menu, Button, Tag, Dropdown, Avatar, Badge, Tooltip, type MenuProps } from 'antd'
import {
  ContainerOutlined,
  ExperimentOutlined,
  AccountBookOutlined,
  MonitorOutlined,
  LogoutOutlined,
  UserOutlined,
  DatabaseOutlined,
  BellOutlined,
} from '@ant-design/icons'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { useMonitorEvents } from '../hooks/useMonitor'
import { RoleTag } from '../components/StatusTags'

const { Sider, Header, Content } = Layout

const MENU: MenuProps['items'] = [
  { key: '/batches', icon: <ContainerOutlined />, label: '批次登记' },
  { key: '/pressing', icon: <ExperimentOutlined />, label: '榨油工序' },
  { key: '/settlements', icon: <AccountBookOutlined />, label: '结算单' },
  { key: '/monitor', icon: <MonitorOutlined />, label: '请求监控' },
]

const PAGE_TITLES: Record<string, { title: string; desc: string }> = {
  '/batches': { title: '批次登记', desc: '收果员登记各地块采摘的鲜果批次，跟踪重量与领果进度' },
  '/pressing': { title: '榨油工序', desc: '榨油坊按批次领果，出油后登记出油率与油品等级' },
  '/settlements': { title: '结算单', desc: '理事长按出油量与等级价结算各批次款项并出具结算单' },
  '/monitor': { title: '请求监控', desc: '逐条查看排队、合并、重放、缓存命中的请求及耗时与最终状态' },
}

export default function AppLayout() {
  const navigate = useNavigate()
  const location = useLocation()
  const { user, logout } = useAuth()
  const events = useMonitorEvents()

  const pendingCount = useMemo(() => events.filter((e) => e.status === 'pending').length, [events])
  const failedCount = useMemo(() => events.filter((e) => e.status === 'error').length, [events])

  const selectedKey = MENU?.some((m) => (m as { key: string }).key === location.pathname)
    ? location.pathname
    : '/batches'
  const pageMeta = PAGE_TITLES[selectedKey] ?? PAGE_TITLES['/batches']

  const userMenu: MenuProps['items'] = [
    {
      key: 'role',
      label: (
        <span style={{ color: '#888' }}>
          当前角色：{user ? <RoleTag role={user.role} /> : null}
        </span>
      ),
      disabled: true,
    },
    { type: 'divider' },
    {
      key: 'monitor',
      icon: <MonitorOutlined />,
      label: '前往请求监控',
      onClick: () => navigate('/monitor'),
    },
    {
      key: 'logout',
      icon: <LogoutOutlined />,
      label: '退出登录（其他页签同步退出）',
      danger: true,
      onClick: async () => {
        await logout()
        navigate('/login', { replace: true })
      },
    },
  ]

  return (
    <Layout className="app-layout" style={{ minHeight: '100vh' }}>
      <Sider
        className="app-sider"
        width={224}
        breakpoint="lg"
        collapsedWidth={72}
        theme="dark"
      >
        <div className="brand">
          <div className="brand-emblem">茶</div>
          <div className="brand-text">
            <div className="brand-name">青岭油茶合作社</div>
            <div className="brand-sub">采收批次 · 榨油结算</div>
          </div>
        </div>
        <Menu
          className="app-menu"
          theme="dark"
          mode="inline"
          selectedKeys={[selectedKey]}
          items={MENU}
          onClick={({ key }) => navigate(key)}
        />
        <div className="sider-foot">
          <DatabaseOutlined />
          <span>数据存于本机浏览器</span>
        </div>
      </Sider>

      <Layout style={{ minWidth: 0 }}>
        <Header className="app-header">
          <div className="header-titles">
            <h1 className="header-title">{pageMeta.title}</h1>
            <span className="header-desc">{pageMeta.desc}</span>
          </div>
          <div className="header-actions">
            <Tooltip title="请求监控：查看排队 / 合并 / 重放 / 缓存记录">
              <Button
                type="text"
                className="header-monitor-btn"
                icon={
                  <Badge count={pendingCount} size="small" offset={[4, -2]}>
                    <MonitorOutlined style={{ fontSize: 18 }} />
                  </Badge>
                }
                onClick={() => navigate('/monitor')}
              >
                {failedCount > 0 ? (
                  <Badge count={failedCount} size="small" color="#ff4d4f" offset={[10, 0]} />
                ) : null}
                请求
              </Button>
            </Tooltip>
            <Dropdown menu={{ items: userMenu }} placement="bottomRight" trigger={['click']}>
              <div className="user-chip">
                <Avatar size={34} className="user-avatar" icon={<UserOutlined />} />
                <div className="user-meta">
                  <span className="user-name">{user?.name ?? '未登录'}</span>
                  <RoleTag role={user?.role ?? 'collector'} />
                </div>
              </div>
            </Dropdown>
          </div>
        </Header>

        <Content className="app-content">
          <Outlet />
        </Content>

        <footer className="app-footer">
          青岭油茶专业合作社 · 采收批次与榨油结算系统 ｜ React + Ant Design ｜ 接口契约自动生成类型 ｜
          本地数据持久化
        </footer>
      </Layout>
    </Layout>
  )
}
