import { useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchPatients } from '../lib/data.js';
import { useInfiniteList } from '../hooks/useApi.js';
import VirtualList from '../components/VirtualList.jsx';
import { SkTable } from '../components/Skeleton.jsx';
import { ErrorState, EmptyState } from '../components/Common.jsx';
import { fmtDay } from '../lib/constants.js';
import { useAuthStore, ROLE_LABEL } from '../store/auth.js';
import { useAppStore } from '../store/app.js';

const PAGE_SIZE = 12;
const ROW_H = 64;

export default function PatientList() {
  const [q, setQ] = useState('');
  const [kw, setKw] = useState('');
  const user = useAuthStore((s) => s.user);
  const dataVersion = useAppStore((s) => s.dataVersion);
  const mode = useAppStore((s) => s.mode);

  const { items, total, loading, loadingMore, error, hasMore, sentinelRef, retry } =
    useInfiniteList((page, pageSize) => fetchPatients({ page, pageSize, q: kw }), {
      pageSize: PAGE_SIZE,
      deps: [kw, dataVersion],
    });

  const renderRow = (p) => (
    <div style={{ display: 'flex', alignItems: 'center', width: '100%', gap: 10, fontSize: 13 }}>
      <div style={{ width: 46, height: 46, borderRadius: '50%', background: 'var(--primary-soft)', color: 'var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, flexShrink: 0 }}>
        {p.name[0]}
      </div>
      <div style={{ width: 130 }}>
        <Link to={`/patients/${p.id}`}><b>{p.name}</b></Link>
        <div className="small muted">{p.gender} · {p.age}岁 · {p.bed}床</div>
      </div>
      <div style={{ width: 170 }}>
        <div style={{ overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }} title={p.surgery}>{p.surgery}</div>
        <div className="small muted">{p.anesthesia} · ASA {p.asa}</div>
      </div>
      <div style={{ width: 200 }} className="small muted">{p.ward}</div>
      <div style={{ width: 120 }} className="small">{fmtDay(p.surgery_date)}</div>
      <div style={{ flex: 1 }}>
        <span className={`badge ${p.status === 'in_pacu' ? 'pending' : 'done'}`}>
          {p.status === 'in_pacu' ? 'PACU 监护中' : '已转出'}
        </span>
      </div>
      <div style={{ width: 90 }}>
        <Link className="btn sm" to={`/patients/${p.id}`}>详情 →</Link>
      </div>
    </div>
  );

  return (
    <div className="page-fade">
      <div className="card" style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <h3 style={{ margin: 0 }}>🧑‍⚕️ 病人档案
          <span className="pill" style={{ marginLeft: 8 }}>{ROLE_LABEL[user.role]}视图 · 服务端按角色隔离</span>
        </h3>
        <div style={{ flex: 1 }} />
        <input
          className="input"
          placeholder="搜索姓名 / 住院号 / 手术 / 床位"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && setKw(q)}
          style={{ minWidth: 260 }}
        />
        <button className="btn primary" onClick={() => setKw(q)}>搜索</button>
        {kw && <button className="btn" onClick={() => { setQ(''); setKw(''); }}>重置</button>}
      </div>

      <div className="small muted" style={{ margin: '12px 4px' }}>
        {mode === 'on' ? '按需分页接口' : '全量 bulk 本地过滤'} · 共 {total} 位病人,已加载 {items.length} 位,窗口化渲染
      </div>

      {loading && <SkTable rows={10} cols={6} />}
      {!loading && error && items.length === 0 && <ErrorState error={error} onRetry={retry} />}
      {!loading && error && items.length > 0 && (
        <div style={{ marginBottom: 12 }}><ErrorState error={error} onRetry={retry} compact /></div>
      )}
      {!loading && !error && items.length === 0 && <EmptyState text="没有匹配的病人" />}

      {!loading && items.length > 0 && (
        <VirtualList
          items={items}
          rowHeight={ROW_H}
          height={620}
          renderRow={renderRow}
          sentinel={(
            <div ref={sentinelRef} className="vlist-sentinel">
              {loadingMore && '⏳ 加载下一页…'}
              {!loadingMore && hasMore && '滚动加载更多'}
              {!hasMore && `✅ 全部 ${total} 位病人`}
            </div>
          )}
        />
      )}
    </div>
  );
}
