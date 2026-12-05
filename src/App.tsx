import type { ReactNode } from 'react'
import { HashRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { AuthProvider, useAuth } from './auth/AuthContext'
import AppLayout from './layout/AppLayout'
import LoginPage from './pages/LoginPage'
import BatchRegisterPage from './pages/BatchRegisterPage'
import PressingPage from './pages/PressingPage'
import SettlementPage from './pages/SettlementPage'
import MonitorPage from './pages/MonitorPage'

/** 登录守卫：未登录访问业务页 → 登录页，并记录来源 */
function RequireAuth({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const location = useLocation()
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }
  return <>{children}</>
}

/** 已登录访问登录页 → 直接进批次登记 */
function GuestOnly({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  if (user) return <Navigate to="/batches" replace />
  return <>{children}</>
}

export default function App() {
  return (
    <HashRouter>
      <AuthProvider>
        <Routes>
          <Route
            path="/login"
            element={
              <GuestOnly>
                <LoginPage />
              </GuestOnly>
            }
          />
          <Route
            element={
              <RequireAuth>
                <AppLayout />
              </RequireAuth>
            }
          >
            <Route path="/batches" element={<BatchRegisterPage />} />
            <Route path="/pressing" element={<PressingPage />} />
            <Route path="/settlements" element={<SettlementPage />} />
            <Route path="/monitor" element={<MonitorPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/batches" replace />} />
        </Routes>
      </AuthProvider>
    </HashRouter>
  )
}
