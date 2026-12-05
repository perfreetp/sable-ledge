import { useAppStore } from '../store/app.js';
import { pingHealth } from '../lib/http.js';

export function ErrorState({ error, onRetry, compact = false }) {
  const offline = error?.offline;
  return (
    <div className={compact ? 'error-box' : 'state-box'} style={compact ? undefined : { background: 'var(--surface)', borderRadius: 12, border: '1px solid #fecaca' }}>
      <div>
        <div className="big">{offline ? '📡' : '⚠️'}</div>
        <div style={{ fontWeight: 600, marginBottom: 4 }}>
          {offline ? '网络连接中断' : error?.message || '加载失败'}
        </div>
        <div className="small muted" style={{ marginBottom: 12 }}>
          {offline ? '已加载的内容仍然保留,网络恢复后可重试' : '请稍后重试,或联系系统管理员'}
        </div>
        {onRetry && (
          <button className="btn primary sm" onClick={onRetry}>
            🔄 重试
          </button>
        )}
      </div>
    </div>
  );
}

export function EmptyState({ text = '暂无数据' }) {
  return (
    <div className="state-box">
      <div className="big">🗂️</div>
      <div>{text}</div>
    </div>
  );
}

export function LoadingState({ text = '数据加载中…' }) {
  return (
    <div className="state-box">
      <div className="big">⏳</div>
      <div>{text}</div>
    </div>
  );
}

/** 全局断网横幅:真实断网或演示用模拟断网;恢复探测成功后消失 */
export function OfflineBanner() {
  const { online, simOffline, setSimOffline, setOnline } = useAppStore();
  if (online) return null;

  const retry = async () => {
    if (simOffline) {
      setSimOffline(false);
      setOnline(true);
      return;
    }
    const ok = await pingHealth();
    if (ok) setOnline(true);
  };

  return (
    <div className="offline-banner">
      <span>📡 {simOffline ? '已开启模拟断网(请求被拦截,已加载内容保留)' : '检测到网络断开,当前展示离线保留内容'}</span>
      <button className="btn" onClick={retry}>重试连接</button>
      {simOffline && (
        <button className="btn" onClick={() => { setSimOffline(false); setOnline(true); }}>
          关闭模拟断网
        </button>
      )}
    </div>
  );
}

export function Toast() {
  const toast = useAppStore((s) => s.toast);
  if (!toast) return null;
  return <div className="toast" key={toast.id}>✅ {toast.message}</div>;
}

export function Modal({ title, onClose, children, footer, width = 760 }) {
  return (
    <div className="modal-mask" onClick={onClose}>
      <div className="modal" style={{ maxWidth: width }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="btn sm" onClick={onClose}>✕ 关闭</button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function GradeBadge({ score }) {
  if (score == null) return <span className="badge neutral">未评</span>;
  const g = score >= 9 ? 'good' : score >= 7 ? 'fair' : 'poor';
  return <span className={`badge ${g}`}>{score} 分</span>;
}

export function StatusBadge({ status }) {
  return status === 'done'
    ? <span className="badge done">已完成</span>
    : <span className="badge pending">待随访</span>;
}
