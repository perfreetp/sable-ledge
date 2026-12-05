import { Segmented } from 'antd'
import { UserOutlined, SafetyCertificateOutlined } from '@ant-design/icons'
import { usePrefs } from '../store/PrefsContext'

/** 分析员/主管身份切换(演示双角色流转; 持久化, 接口按角色鉴权) */
export default function RoleSwitch({ compact = false }: { compact?: boolean }) {
  const { userId, setUserId } = usePrefs()
  return (
    <Segmented
      value={userId}
      onChange={(v) => setUserId(v as string)}
      options={[
        { value: 'u-analyst', label: compact ? <UserOutlined /> : <span><UserOutlined /> 分析员</span> },
        { value: 'u-supervisor', label: compact ? <SafetyCertificateOutlined /> : <span><SafetyCertificateOutlined /> 主管</span> },
      ]}
    />
  )
}
