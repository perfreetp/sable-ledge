import { lazy, Suspense, useCallback, useMemo, useState } from 'react';
import { fetchStats, fetchFollowups } from '../lib/data.js';
import { useApi, useInfiniteList } from '../hooks/useApi.js';
import { useAppStore } from '../store/app.js';
import { SkCard, SkTable, SkLine } from '../components/Skeleton.jsx';
import { ErrorState, GradeBadge, StatusBadge } from '../components/Common.jsx';
import VirtualList from '../components/VirtualList.jsx';
import { GRADE_BANDS, GRADE_LABEL, REACTION_LABEL, fmtTime, KIND_LABEL } from '../lib/constants.js';

const DailyTrendChart = lazy(() =>
  import('../components/charts/Charts.jsx').then((m) => ({ default: m.DailyTrendChart })),
);
const DistributionBars = lazy(() =>
  import('../components/charts/Charts.jsx').then((m) => ({ default: m.DistributionBars })),
);

const GRADE_COLORS = { good: '#15803d', fair: '#b45309', poor: '#b91c1c' };

function toCsv(rows) {
  const header = ['任务编号', '病人ID', '病人姓名', '类型', '计划时间', '完成时间', '状态', 'Aldrete评分', '档位', '不良反应', '备注'];
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [header.map(esc).join(',')];
  for (const f of rows) {
    const grade = f.aldrete == null ? '' : GRADE_LABEL[f.aldrete >= 9 ? 'good' : f.aldrete >= 7 ? 'fair' : 'poor'];
    lines.push([
      f.id, f.patient_id, f.patient?.name || '',
      KIND_LABEL[f.kind] || f.title || '',
      f.scheduled_at, f.completed_at || '',
      f.status === 'done' ? '已完成' : '待随访',
      f.aldrete ?? '', grade,
      (f.reactions || []).map((r) => REACTION_LABEL[r] || r).join('|'),
      f.note || f.reaction_note || '',
    ].map(esc).join(','));
  }
  // Excel 兼容中文:加 BOM
  return `﻿${lines.join('\r\n')}`;
}

export default function Quality() {
  const [date, setDate] = useState('');
  const [grade, setGrade] = useState('');
  const dataVersion = useAppStore((s) => s.dataVersion);
  const showToast = useAppStore((s) => s.showToast);
  const mode = useAppStore((s) => s.mode);

  const filters = useMemo(() => {
    const f = {};
    if (date) f.date = date;
    if (grade) f.grade = grade;
    return f;
  }, [date, grade]);

  const { data: stats, loading, error, retry } = useApi(() => fetchStats(filters), [date, grade, dataVersion]);

  // 筛选后的明细分页(窗口化 + 无限滚动),用于导出与下钻
  const fetchPage = useCallback((page, pageSize) => {
    const params = { page, pageSize, ...filters };
    return fetchFollowups(params);
  }, [JSON.stringify(filters)]); // eslint-disable-line react-hooks/exhaustive-deps

  const { items, total, loading: listLoading, error: listError, loadingMore, hasMore, sentinelRef, retry: retryList } =
    useInfiniteList(fetchPage, { pageSize: 15, deps: [date, grade, dataVersion] });

  const exportCsv = async () => {
    try {
      // 导出当前筛选条件下的全量(分页拉满,最多 1000 条)
      const all = await fetchFollowups({ ...filters, page: 1, pageSize: 100 });
      const blob = new Blob([toCsv(all.list)], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `质控随访汇总_${date || '全部日期'}${grade ? '_' + GRADE_LABEL[grade] : ''}_${all.total}条.csv`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`已导出 ${all.list.length} 条汇总记录(当前筛选口径)`);
    } catch (e) {
      showToast(e.offline ? '断网状态无法导出,请恢复后重试' : `导出失败:${e.message}`);
    }
  };

  if (loading && !stats) {
    return (
      <div className="page-fade">
        <div className="grid grid-4">{Array.from({ length: 4 }).map((_, i) => <SkCard key={i} />)}</div>
        <div className="card" style={{ marginTop: 18 }}><SkLine width="40%" /><SkLine width="70%" /></div>
        <SkTable rows={8} cols={6} />
      </div>
    );
  }
  if (error) return <ErrorState error={error} onRetry={retry} />;

  const gradeItems = GRADE_BANDS.map((b) => ({
    key: b.key, label: b.label, count: stats.gradeCount[b.key] || 0, color: GRADE_COLORS[b.key],
  }));
  const doneTotal = Object.values(stats.gradeCount).reduce((a, b) => a + b, 0);

  return (
    <div className="page-fade">
      <div className="card" style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <h3 style={{ margin: 0 }}>🛡️ 质控总览
          <span className="pill" style={{ marginLeft: 8 }}>{mode === 'on' ? '按需接口' : 'bulk 本地聚合'}</span>
        </h3>
        <div style={{ flex: 1 }} />
        <label className="small muted">日期
          <input type="date" className="input" style={{ marginLeft: 6 }} value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <select className="input" value={grade} onChange={(e) => setGrade(e.target.value)}>
          <option value="">全部评分档位</option>
          {GRADE_BANDS.map((b) => <option key={b.key} value={b.key}>{b.label}</option>)}
        </select>
        {(date || grade) && (
          <button className="btn sm" onClick={() => { setDate(''); setGrade(''); }}>清除筛选</button>
        )}
        <button className="btn primary" onClick={exportCsv}>⬇️ 导出汇总 CSV</button>
      </div>

      <div className="small muted" style={{ margin: '10px 4px' }}>
        当前筛选:{date || '全部日期'} · {grade ? GRADE_LABEL[grade] : '全部档位'} · 护士提交评分后本页统计自动同步刷新
      </div>

      <div className="grid grid-4" style={{ marginBottom: 18 }}>
        <div className="card stat accent">
          <div className="label">随访完成率</div>
          <div className="value">{stats.completionRate}%</div>
          <div className="sub">{stats.done} / {stats.total} 已完成</div>
        </div>
        <div className="card stat">
          <div className="label">待随访任务</div>
          <div className="value" style={{ color: 'var(--amber)' }}>{stats.pending}</div>
          <div className="sub">需跟进闭环</div>
        </div>
        <div className="card stat">
          <div className="label">已完成评分</div>
          <div className="value">{doneTotal}</div>
          <div className="sub">优 {stats.gradeCount.good} · 良 {stats.gradeCount.fair} · 待改进 {stats.gradeCount.poor}</div>
        </div>
        <div className="card stat">
          <div className="label">不良反应记录</div>
          <div className="value">{Object.values(stats.reactionCount).reduce((a, b) => a + b, 0)}</div>
          <div className="sub">{Object.keys(stats.reactionCount).length} 种类型</div>
        </div>
      </div>

      <div className="grid grid-2" style={{ marginBottom: 18 }}>
        <div className="card">
          <h3>📊 评分档位分布</h3>
          <Suspense fallback={<SkLine width="80%" />}>
            <DistributionBars items={gradeItems} total={doneTotal} />
          </Suspense>
        </div>
        <div className="card">
          <h3>⚠️ 不良反应构成</h3>
          {Object.keys(stats.reactionCount).length === 0 && <div className="muted small">当前筛选下无不良反应记录</div>}
          {Object.entries(stats.reactionCount)
            .sort((a, b) => b[1] - a[1])
            .map(([k, v]) => (
              <div key={k} style={{ marginBottom: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                  <span>{REACTION_LABEL[k] || k}</span><b>{v} 例</b>
                </div>
                <div className="progress"><i style={{ width: `${(v / Math.max(...Object.values(stats.reactionCount))) * 100}%`, background: '#b91c1c' }} /></div>
              </div>
            ))}
        </div>
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <h3>📈 近 14 天完成趋势与平均分</h3>
        <Suspense fallback={<div className="skeleton" style={{ height: 240, borderRadius: 10 }} />}>
          <DailyTrendChart daily={stats.daily} />
        </Suspense>
      </div>

      <div className="card">
        <h3>👩‍⚕️ 护士工作量</h3>
        <table className="tbl">
          <thead><tr><th>护士</th><th>已完成</th><th>待随访</th><th>完成率</th><th style={{ width: 220 }}>占比</th></tr></thead>
          <tbody>
            {stats.nurses.map((n) => {
              const t = n.done_n + n.pending_n;
              const rate = t ? Math.round((n.done_n / t) * 100) : 0;
              return (
                <tr key={n.id}>
                  <td><b>{n.name}</b></td>
                  <td>{n.done_n}</td>
                  <td>{n.pending_n}</td>
                  <td>{rate}%</td>
                  <td><div className="progress"><i style={{ width: `${rate}%` }} /></div></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="card" style={{ marginTop: 18 }}>
        <h3>📋 筛选明细({total} 条 · 窗口化渲染,滚动分页)</h3>
        {listLoading && <SkTable rows={6} cols={6} />}
        {listError && items.length === 0 && <ErrorState error={listError} onRetry={retryList} compact />}
        {listError && items.length > 0 && (
          <div style={{ marginBottom: 10 }}><ErrorState error={listError} onRetry={retryList} compact /></div>
        )}
        {!listLoading && (
          <VirtualList
            items={items}
            rowHeight={64}
            height={480}
            renderRow={(f) => (
              <div style={{ display: 'flex', alignItems: 'center', width: '100%', gap: 10, fontSize: 13 }}>
                <div style={{ width: 90 }} className="small muted">{f.id}</div>
                <div style={{ width: 110 }}><b>{f.patient?.name || f.patient_id}</b><div className="small muted">{f.patient?.bed}</div></div>
                <div style={{ width: 150 }} className="small">{KIND_LABEL[f.kind] || f.title}</div>
                <div style={{ width: 140 }} className="small">{fmtTime(f.scheduled_at)}</div>
                <div style={{ width: 90 }}><StatusBadge status={f.status} /></div>
                <div style={{ width: 90 }}>{f.status === 'done' ? <GradeBadge score={f.aldrete} /> : '—'}</div>
                <div style={{ flex: 1 }} className="small muted">
                  {(f.reactions || []).map((r) => REACTION_LABEL[r] || r).join('、') || '—'}
                </div>
              </div>
            )}
            sentinel={(
              <div ref={sentinelRef} className="vlist-sentinel">
                {loadingMore && '⏳ 加载更多…'}
                {!loadingMore && hasMore && '滚动加载下一页'}
                {!hasMore && `✅ 已加载全部 ${total} 条`}
              </div>
            )}
          />
        )}
      </div>
    </div>
  );
}
