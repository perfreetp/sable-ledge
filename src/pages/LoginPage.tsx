import { useState, type ReactNode } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { Button, Form, Input, Card, Alert, Spin } from 'antd'
import {
  UserOutlined,
  LockOutlined,
  ContainerOutlined,
  ExperimentOutlined,
  AccountBookOutlined,
  MonitorOutlined,
  ApiOutlined,
  CloudSyncOutlined,
} from '@ant-design/icons'
import { useAuth } from '../auth/AuthContext'
import { isApiError } from '../api/http'
import type { Role } from '../api/generated/contract-types'

interface DemoAccount {
  role: Role
  name: string
  username: string
  password: string
  desc: string
  icon: ReactNode
}

const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    role: 'collector',
    name: '周建国 · 收果员',
    username: 'shouguo',
    password: '123456',
    desc: '登记地块鲜果批次',
    icon: <ContainerOutlined />,
  },
  {
    role: 'mill',
    name: '林秀兰 · 记账员',
    username: 'zhayou',
    password: '123456',
    desc: '按批领果 · 登记出油',
    icon: <ExperimentOutlined />,
  },
  {
    role: 'chairman',
    name: '陈德海 · 理事长',
    username: 'lishizhang',
    password: '123456',
    desc: '结算款项 · 出具结算单',
    icon: <AccountBookOutlined />,
  },
]

const FEATURES = [
  { icon: <ContainerOutlined />, text: '批次登记：地块、品种、鲜果重量全流程建档' },
  { icon: <ExperimentOutlined />, text: '榨油工序：领果超额拦截、出油率异常黄标复核' },
  { icon: <AccountBookOutlined />, text: '结算单：出油量 × 等级价自动算款，含大写金额' },
  { icon: <MonitorOutlined />, text: '请求监控：排队 / 合并 / 重放 / 缓存逐条可查' },
]

export default function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { login } = useAuth()
  const [form] = Form.useForm<{ username: string; password: string }>()
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [quickRole, setQuickRole] = useState<Role | null>(null)

  const from = (location.state as { from?: string } | null)?.from ?? '/batches'

  async function doLogin(username: string, password: string, role?: Role) {
    setError(null)
    if (role) setQuickRole(role)
    setSubmitting(true)
    try {
      await login(username, password)
      navigate(from, { replace: true })
    } catch (e) {
      setError(isApiError(e) ? e.message : '登录失败，请检查本地数据或重试')
    } finally {
      setSubmitting(false)
      setQuickRole(null)
    }
  }

  const onFinish = (values: { username: string; password: string }) =>
    doLogin(values.username.trim(), values.password)

  return (
    <div className="login-page">
      <div className="login-hero">
        <div className="login-brand">
          <div className="brand-emblem large">茶</div>
          <div>
            <div className="login-coop">青岭油茶专业合作社</div>
            <div className="login-system">采收批次与榨油结算系统</div>
          </div>
        </div>
        <p className="login-hero-slogan">
          从地头鲜果批次，到榨油坊出油登记，再到理事长结算出单——
          <br />
          一批一档、重量可控、油价可算、请求可监控。
        </p>
        <ul className="login-features">
          {FEATURES.map((f) => (
            <li key={f.text}>
              <span className="login-feature-icon">{f.icon}</span>
              <span>{f.text}</span>
            </li>
          ))}
        </ul>
        <div className="login-hero-note">
          <ApiOutlined /> 接口类型由契约自动生成 · 全部数据保存在浏览器本地
          <br />
          <CloudSyncOutlined /> 可开两个页签登录同一账号，测试一个页签退出、另一个同步登出
        </div>
      </div>

      <div className="login-panel">
        <Card className="login-card" variant="borderless">
          <div className="login-card-head">
            <h2>账号登录</h2>
            <span>请使用合作社分配的角色账号</span>
          </div>

          {error && (
            <Alert
              type="error"
              showIcon
              message="登录失败"
              description={error}
              style={{ marginBottom: 16 }}
            />
          )}

          <Form
            form={form}
            layout="vertical"
            size="large"
            initialValues={{ username: 'shouguo', password: '123456' }}
            onFinish={onFinish}
            requiredMark={false}
          >
            <Form.Item
              name="username"
              label="账号"
              rules={[{ required: true, message: '请输入账号' }]}
            >
              <Input prefix={<UserOutlined />} placeholder="如 shouguo" autoComplete="username" />
            </Form.Item>
            <Form.Item
              name="password"
              label="密码"
              rules={[{ required: true, message: '请输入密码' }]}
            >
              <Input.Password
                prefix={<LockOutlined />}
                placeholder="演示密码：123456"
                autoComplete="current-password"
              />
            </Form.Item>
            <Form.Item style={{ marginBottom: 12 }}>
              <Button
                type="primary"
                htmlType="submit"
                block
                size="large"
                loading={submitting && !quickRole}
              >
                登 录
              </Button>
            </Form.Item>
          </Form>

          <div className="demo-title">
            <span>演示账号（点击直接登录）</span>
          </div>
          <div className="demo-accounts">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.username}
                type="button"
                className={`demo-account demo-account-${acc.role}`}
                disabled={submitting}
                onClick={() => {
                  form.setFieldsValue({ username: acc.username, password: acc.password })
                  void doLogin(acc.username, acc.password, acc.role)
                }}
              >
                <span className="demo-account-icon">
                  {quickRole === acc.role ? <Spin size="small" /> : acc.icon}
                </span>
                <span className="demo-account-body">
                  <span className="demo-account-name">{acc.name}</span>
                  <span className="demo-account-desc">{acc.desc}</span>
                  <span className="demo-account-cred">
                    {acc.username} / {acc.password}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </Card>
        <div className="login-foot">© 2026 青岭油茶专业合作社 · 本地演示系统</div>
      </div>
    </div>
  )
}
