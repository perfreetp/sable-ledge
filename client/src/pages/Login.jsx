import { useEffect } from 'react';
import { useTransitionNavigate } from '../lib/navigate.js';
import { useAuthStore, ROLE_LABEL, ROLE_HOME } from '../store/auth.js';
import { useAppStore } from '../store/app.js';
import { useApi } from '../hooks/useApi.js';
import { LoadingState } from '../components/Common.jsx';

const ROLE_DESC = {
  nurse: '查看待随访病人,登记 Aldrete 复苏评分与不良反应',
  doctor: '查看本人负责病人的复苏趋势与随访记录',
  qc: '监控整体完成率,按日期/档位筛选并导出汇总',
};
const ROLE_ICON = { nurse: '💉', doctor: '🩺', qc: '🛡️' };

export default function Login() {
  const navigate = useTransitionNavigate();
  const { users, login, user } = useAuthStore();
  const mode = useAppStore((s) => s.mode);
  const { loading } = useApi(() => useAuthStore.getState().loadUsers(), []);

  useEffect(() => {
    if (user) navigate(ROLE_HOME[user.role], { replace: true });
  }, [user, navigate]);

  const onPick = async (id) => {
    const u = await login(id);
    navigate(ROLE_HOME[u.role], { replace: true });
  };

  if (loading && !users.length) return <LoadingState text="正在加载人员目录…" />;

  return (
    <div style={{ minHeight: '100vh', background: 'linear-gradient(135deg,#0f2b3d,#155e75)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <div className="card" style={{ width: '100%', maxWidth: 860, padding: 32 }}>
        <div style={{ textAlign: 'center', marginBottom: 26 }}>
          <div style={{ fontSize: 38 }}>🏥</div>
          <h1 style={{ margin: '8px 0 4px', fontSize: 22 }}>术后麻醉复苏随访门户</h1>
          <div className="muted small">
            PACU 复苏评分 · 不良反应登记 · 趋势分析 · 质控闭环
            <span className="pill" style={{ marginLeft: 8 }}>当前:{mode === 'on' ? '优化开启(按需加载)' : '优化关闭(全量加载)'}</span>
          </div>
        </div>
        <div className="grid grid-3">
          {users.map((u) => (
            <button
              key={u.id}
              className="card"
              style={{ textAlign: 'left', cursor: 'pointer', padding: 20, border: '1px solid var(--border)' }}
              onClick={() => onPick(u.id)}
            >
              <div style={{ fontSize: 26 }}>{ROLE_ICON[u.role]}</div>
              <div style={{ fontSize: 16, fontWeight: 700, margin: '8px 0 2px' }}>{u.name}</div>
              <div className="small" style={{ color: 'var(--primary)', fontWeight: 600 }}>{ROLE_LABEL[u.role]}</div>
              <div className="small muted" style={{ marginTop: 8, minHeight: 36 }}>{ROLE_DESC[u.role]}</div>
              <div className="small muted">{u.department}</div>
            </button>
          ))}
        </div>
        <div className="small muted" style={{ textAlign: 'center', marginTop: 20 }}>
          选择身份进入对应工作台 · 角色不同,可见页面与数据范围不同(服务端同步强制隔离)
        </div>
      </div>
    </div>
  );
}
