import React from 'react'
import ReactDOM from 'react-dom/client'
import { ConfigProvider, App as AntdApp } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import dayjs from 'dayjs'
import 'dayjs/locale/zh-cn'
import App from './App'
import './styles.css'

dayjs.locale('zh-cn')

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ConfigProvider
      locale={zhCN}
      theme={{
        token: {
          colorPrimary: '#2f7d5b',
          colorInfo: '#2f7d5b',
          colorSuccess: '#389e0d',
          colorWarning: '#d48806',
          colorError: '#cf1322',
          borderRadius: 8,
          fontSize: 14,
          fontFamily:
            "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Helvetica Neue', Arial, sans-serif",
        },
        components: {
          Layout: {
            headerBg: '#ffffff',
            siderBg: '#1d4a38',
            bodyBg: '#f4f6f4',
          },
          Menu: {
            darkItemBg: 'transparent',
            darkSubMenuItemBg: 'transparent',
            darkItemSelectedBg: 'rgba(201, 150, 46, 0.92)',
            darkItemColor: 'rgba(255,255,255,0.78)',
            darkItemHoverColor: '#ffffff',
            darkItemSelectedColor: '#1d3a2c',
          },
          Table: {
            headerBg: '#eef4f0',
            headerColor: '#274d3e',
            rowHoverBg: '#f2f8f4',
          },
          Card: {
            borderRadiusLG: 12,
          },
          Button: {
            fontWeight: 500,
          },
        },
      }}
    >
      <AntdApp>
        <App />
      </AntdApp>
    </ConfigProvider>
  </React.StrictMode>,
)
