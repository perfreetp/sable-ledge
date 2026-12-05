import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchFollowups } from '../lib/data.js';
import { useInfiniteList } from '../hooks/useApi.js';
import { useAppStore } from '../store/app.js';
import { useTransitionNavigate } from '../lib/navigate.js';
import VirtualList from '../components/VirtualList.jsx';
import SubmitModal from '../components/SubmitModal.jsx';
import { SkTable } from '../components/Skeleton.jsx';
import { ErrorState, EmptyState, GradeBadge, StatusBadge } from '../components/Common.jsx';
import { fmtTime, KIND_LABEL, REACTION_LABEL } from '../lib/constants.js';

const PAGE_SIZE = 15;
const ROW_H = 76;

export default function Workbench() {
  const navigate = useTransitionNavigate();
  const [tab, setTab] = useState('pending'); // pending | done | all
  const [date, setDate] = useState('');
  const [modalFu, setModalFu] = useState(null);
  const dataVersion = useAppStore((s) => s.dataVersion);
  const mode = useAppStore((s) => s.mode);

  const fetchPage = useCallback((page, pageSize) => {
    const params = { page, pageSize };
    if (tab !== 'all') params.status = tab;
    if (date) params.date = date;
    return fetchFollowups(params);
  }, [tab, date]);

  const { items, total, loading, loadingMore, error, hasMore, sentinelRef, retry } =
    useInfiniteList(fetchPage, { pageSize: PAGE_SIZE, deps: [tab, date, dataVersion] });

  const pendingCount = useMemo(() => items.filter((x) => x.status === 'pending').length, [items]);

  const header = (
    <table className="tbl" style={{ tableLayout: 'fixed' }}>
      <thead>
        <tr>
          <th style={{ width: 110 }}>任务编号</th>
          <th style={{ width: 130 }}>病人 / 床位</th>
          <th style={{ width: 190 }}>手术 / 任务</th>
          <th style={{ width: 150 }}>计划时间</th>
          <th style={{ width: 100 }}>状态 / 评分</th>
          <th>不良反应</th>
          <th style={{ width: 150 }}>操作</th>
        </tr>
      </thead>
    </table>
  );

  const renderRow = (f) => (
    <div style={{ display: 'flex', alignItems: 'center', width: '100%', gap: 8, fontSize: 13 }}>
      <div style={{ width: 110 }} className="small muted">{f.id}</div>
      <div style={{ width: 130 }}>
        <Link to={`/patients/${f.patient_id}`}>{f.patient?.name || f.patient_id}</Link>
        <div className="small muted">{f.patient?.bed} · {f.patient?.mrn?.slice(-6)}</div>
      </div>
      <div style={{ width: 190 }}>
        <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={f.patient?.surgery}>
          {f.patient?.surgery}
        </div>
        <div className="small muted">{KIND_LABEL[f.kind] || f.title}</div>
      </div>
      <div style={{ width: 150 }} className="small">{fmtTime(f.scheduled_at)}</div>
      <div style={{ width: 100, display: 'flex', flexDirection: 'column', gap: 4 }}>
        <StatusBadge status={f.status} />
        {f.status === 'done' && <GradeBadge score={f.aldrete} />}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        {(f.reactions || []).length
          ? f.reactions.slice(0, 3).map((r) => (
            <span key={r} className="badge reaction">{REACTION_LABEL[r] || r}</span>
          ))
          : <span className="muted small">—</span>}
      </div>
      <div style={{ width: 150 }}>
        {f.status === 'pending' ? (
          <button className="btn primary sm" onClick={() => setModalFu(f)}>📝 登记评分</button>
        ) : (
          <button className="btn sm" onClick={() => navigate(`/patients/${f.patient_id}`)}>查看详情</button>
        )}
      </div>
    </div>
  );

  return (
    <div className="page-fade">
      <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <div>
          <h3 style={{ margin: 0 }}>📋 护士工作台 · 待随访任务</h3>
          <div className="small muted" style={{ marginTop: 4 }}>
            {mode === 'on'
              ? '优化开启:列表窗口化渲染 + 滚动到底接口分页加载'
              : '优化关闭:全量数据已在启动时一次加载,本地分页过滤'}
            {' · '}共 {total} 条,当前已渲染 {items.length} 条(实际 DOM 仅保留可见行)
          </div>
        </div>
        <div style={{ flex: 1 }} />
        <div className="mode-switch workbench-tabs">
          {[
            ['pending', '待随访'],
            ['done', '已完成'],
            ['all', '全部'],
          ].map(([k, label]) => (
            <button key={k} data-tab={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{label}</button>
          ))}
        </div>
        <input
          type="date"
          className="input"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          aria-label="按日期筛选"
        />
        {date && <button className="btn sm" onClick={() => setDate('')}>清除日期</button>}
      </div>

      <div className="grid grid-4" style={{ margin: '18px 0' }}>
        <div className="card stat">
          <div className="label">本列表任务总数</div>
          <div className="value">{total}</div>
        </div>
        <div className="card stat">
          <div className="label">已加载记录</div>
          <div className="value">{items.length}</div>
          <div className="sub">滚动到底自动加载下一页({PAGE_SIZE} 条/页)</div>
        </div>
        <div className="card stat">
          <div className="label">待随访(已加载部分)</div>
          <div className="value" style={{ color: 'var(--amber)' }}>{pendingCount}</div>
        </div>
        <div className="card stat accent">
          <div className="label">窗口化渲染</div>
          <div className="value" style={{ fontSize: 20 }}>仅可见行在 DOM 中</div>
          <div className="sub">行高 {ROW_H}px · 缓冲 6 行</div>
        </div>
      </div>

      {loading && <SkTable rows={9} cols={7} />}

      {/* 出错但已有数据:保留列表,在上方展示紧凑重试条(断网场景) */}
      {!loading && error && items.length > 0 && (
        <div style={{ marginBottom: 12 }}><ErrorState error={error} onRetry={retry} compact /></div>
      )}
      {!loading && error && items.length === 0 && (
        <ErrorState error={error} onRetry={retry} />
      )}

      {!loading && !error && items.length === 0 && <EmptyState text="当前筛选条件下没有随访任务" />}

      {!loading && items.length > 0 && (
        <VirtualList
          items={items}
          rowHeight={ROW_H}
          height={608}
          renderRow={renderRow}
          header={header}
          sentinel={(
            <div ref={sentinelRef} className="vlist-sentinel">
              {loadingMore && '⏳ 正在加载下一页…'}
              {!loadingMore && hasMore && '向下滚动加载更多'}
              {!hasMore && `✅ 已加载全部 ${total} 条记录`}
            </div>
          )}
        />
      )}

      {modalFu && (
        <SubmitModal
          followup={modalFu}
          onClose={() => setModalFu(null)}
        />
      )}
    </div>
  );
}
