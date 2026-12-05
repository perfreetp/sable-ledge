import { ConfigProvider, App as AntApp, theme as antdTheme } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import dayjs from 'dayjs'
import 'dayjs/locale/zh-cn'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { PrefsProvider, usePrefs } from './store/PrefsContext'
import { UsersProvider } from './store/UsersContext'
import { WorkspaceProvider } from './store/WorkspaceContext'
import { CaseDataProvider } from './store/CaseDataContext'
import { BRANDS } from './theme/palettes'
import AppShell from './components/AppShell'
import CaseListPage from './pages/CaseListPage'
import SpectrumPage from './pages/SpectrumPage'
import PeaksPage from './pages/PeaksPage'
import FlowPage from './pages/FlowPage'
import SettingsPage from './pages/SettingsPage'
import './styles/theme.css'
import './styles/app.css'

dayjs.locale('zh-cn')

const FONT_STACK =
  '"Segoe UI", "PingFang SC", "Microsoft YaHei", "Hiragino Sans GB", -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif'

function ThemedApp() {
  const { themeMode, brand } = usePrefs()
  const dark = themeMode === 'dark'
  const t = BRANDS[brand].antd[themeMode]

  return (
    <ConfigProvider
      locale={zhCN}
      theme={{
        algorithm: dark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
        cssVar: false,
        token: {
          colorPrimary: t.primary,
          colorInfo: t.primary,
          colorLink: t.link,
          colorLinkHover: t.primaryHover,
          colorLinkActive: t.primaryActive,
          borderRadius: 10,
          fontFamily: FONT_STACK,
          fontSize: 14,
          colorBgBase: dark ? '#0b1220' : '#ffffff',
          colorBgContainer: dark ? '#141f33' : '#ffffff',
          colorBgElevated: dark ? '#1a2740' : '#ffffff',
          colorBgLayout: dark ? '#0b1220' : '#eef2f8',
          colorBorder: dark ? '#263550' : '#e2e8f2',
          colorBorderSecondary: dark ? '#223049' : '#edf1f7',
          colorText: dark ? '#e8eef8' : '#16202e',
          colorTextSecondary: dark ? '#b3c1d8' : '#46566c',
          colorTextTertiary: dark ? '#7e8da6' : '#8494ab',
          colorTextQuaternary: dark ? '#55647d' : '#aab6c8',
          wireframe: false,
        },
        components: {
          Table: {
            headerBg: dark ? '#1a2740' : '#f6f8fc',
            headerColor: dark ? '#b3c1d8' : '#46566c',
            rowHoverBg: dark ? '#1e2c46' : '#f1f5fa',
            borderColor: dark ? '#263550' : '#e2e8f2',
            cellPaddingBlock: 8,
          },
          Card: {
            colorBgContainer: dark ? '#141f33' : '#ffffff',
            headerBg: 'transparent',
          },
          Modal: {
            contentBg: dark ? '#141f33' : '#ffffff',
            headerBg: dark ? '#141f33' : '#ffffff',
          },
          Drawer: {
            colorBgElevated: dark ? '#141f33' : '#ffffff',
          },
          Tabs: {
            inkBarColor: t.primary,
            itemSelectedColor: t.primary,
            itemHoverColor: t.primaryHover,
          },
          Segmented: {
            itemSelectedBg: dark ? '#223049' : '#ffffff',
            itemSelectedColor: t.primary,
            trackBg: dark ? '#1a2740' : '#eef2f8',
          },
          Button: { fontWeight: 600 },
          Select: {
            optionSelectedBg: dark ? 'rgba(139,139,255,0.16)' : 'rgba(14,138,143,0.10)',
          },
        },
      }}
    >
      <AntApp>
        <BrowserRouter>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/" element={<Navigate to="/cases" replace />} />
              <Route path="/cases" element={<CaseListPage />} />
              <Route path="/spectrum" element={<SpectrumPage />} />
              <Route path="/peaks" element={<PeaksPage />} />
              <Route path="/flow" element={<FlowPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/cases" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </AntApp>
    </ConfigProvider>
  )
}

export default function App() {
  return (
    <PrefsProvider>
      <UsersProvider>
        <WorkspaceProvider>
          <CaseDataProvider>
            <ThemedApp />
          </CaseDataProvider>
        </WorkspaceProvider>
      </UsersProvider>
    </PrefsProvider>
  )
}
