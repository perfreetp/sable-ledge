import { lazy, Suspense, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchFollowups, fetchVitals } from '../lib/data.js';
import { useApi } from '../hooks/useApi.js';
import { useAppStore } from '../store/app.js';
import { useAuthStore } from '../store/auth.js';
import { SkCard, SkLine } from '../components/Skeleton.jsx';
import { ErrorState, EmptyState, GradeBadge } from '../components/Common.jsx';
import { GRADE_BANDS, fmtDay } from '../lib/constants.js';

const VitalsLineChart = lazy(() =>
  import('../components/charts/Charts.jsx').then((m) => ({ default: m.VitalsLineChart })),
);
const DailyTrendChart = lazy(() =>
  import('../components/charts/Charts.jsx').then((m) => ({ default: m.DailyTrendChart })),
);

export default function Doctor() {
  const user = useAuthStore((s) => s.user);
  const dataVersion = useAppStore((s) => s.dataVersion);
  const [selected, setSelected] = useState(null);
  const { data, loading, error, retry } = useApi(
    () => fetchFollowups({ pageSize: 100 }),
    [dataVersion],
  );

  // 按病人聚合:平均分、最近评分、随访次数、不良反应
  const patients = useMemo(() => {
    if (!data?.list) return [];
    const map = new Map();
    for (const f of data.list) {
      const pid = f.patient_id;
      if (!map.has(pid)) {
        map.set(pid, {
          id: pid,
          name: f.patient?.name || pid,
          bed: f.patient?.bed,
          surgery: f.patient?.surgery,
          scores: [],
          reactions: 0,
          pending: 0,
          done: 0,
          latestAt: null,
        });
      }
      const a = map.get(pid);
      if (f.status === 'done') {
        a.scores.push(f.aldrete);
        a.reactions += (f.reactions || []).length;
        a.done += 1;
        if (!a.latestAt || f.completed_at > a.latestAt) a.latestAt = f.completed_at;
      } else {
        a.pending += 1;
      }
    }
    return [...map.values()].map((a) => ({
      ...a,
      avg: a.scores.length ? Number((a.scores.reduce((s, x) => s + x, 0) / a.scores.length).toFixed(1)) : null,
      latest: a.scores.length ? a.scores[a.scores.length - 1] : null,
    })).sort((a, b) => (b.pending - a.pending) || (a.avg ?? 99) - (b.avg ?? 99));
  }, [data]);

  const overview = useMemo(() => {
    const allScores = patients.flatMap((p) => p.scores);
    const avg = allScores.length ? (allScores.reduce((a, b) => a + b, 0) / allScores.length).toFixed(1) : '—';
    const poor = patients.filter((p) => p.avg != null && p.avg < 7).length;
    return {
      patients: patients.length,
      pending: patients.reduce((s, p) => s + p.pending, 0),
      avg,
      poor,
    };
  }, [patients]);

  // 每日趋势(接口返回的全量任务本地汇总)
  const daily = useMemo(() => {
    const map = {};
    for (const f of data?.list || []) {
      const d = fmtDay(f.scheduled_at);
      map[d] ??= { d, done_n: 0, pending_n: 0, sum: 0, n: 0 };
      if (f.status === 'done') { map[d].done_n += 1; map[d].sum += f.aldrete; map[d].n += 1; }
      else map[d].pending_n += 1;
    }
    return Object.values(map).sort((a, b) => a.d.localeCompare(b.d)).slice(-14)
      .map((x) => ({ ...x, avg_score: x.n ? Number((x.sum / x.n).toFixed(2)) : null }));
  }, [data]);

  if (loading) {
    return (
      <div className="page-fade">
        <div className="grid grid-4">{Array.from({ length: 4 }).map((_, i) => <SkCard key={i} />)}</div>
        <div className="card" style={{ marginTop: 18 }}><SkLine width="40%" /><SkLine width="80%" /><SkLine width="60%" /></div>
      </div>
    );
  }
  if (error) return <ErrorState error={error} onRetry={retry} />;
  if (!patients.length) return <EmptyState text="当前没有分配给您的病人" />;

  return (
    <div className="page-fade">
      <div className="card">
        <h3>🩺 {user.name} · 我的病人复苏趋势</h3>
        <div className="small muted">数据范围:仅展示麻醉责任医生为您本人的病人(后端强制过滤)</div>
      </div>

      <div className="grid grid-4" style={{ margin: '18px 0' }}>
        <div className="card stat"><div className="label">负责病人</div><div className="value">{overview.patients}</div></div>
        <div className="card stat"><div className="label">待随访任务</div><div className="value" style={{ color: 'var(--amber)' }}>{overview.pending}</div></div>
        <div className="card stat accent"><div className="label">平均 Aldrete 分</div><div className="value">{overview.avg}</div></div>
        <div className="card stat"><div className="label">均分待改进病人</div><div className="value" style={{ color: 'var(--red)' }}>{overview.poor}</div></div>
      </div>

      <div className="card">
        <h3>📈 近 14 天随访量与平均分趋势</h3>
        <Suspense fallback={<div className="skeleton" style={{ height: 240, borderRadius: 10 }} />}>
          <DailyTrendChart daily={daily} />
        </Suspense>
      </div>

      <div className="card" style={{ marginTop: 18 }}>
        <h3>👤 病人复苏明细(按待办量、均分排序)</h3>
        <div style={{ overflowX: 'auto' }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>病人</th><th>手术 / 床位</th><th>随访(完成/待办)</th>
                <th>最新评分</th><th>平均分</th><th>不良反应次数</th><th>最近随访</th><th>操作</th>
              </tr>
            </thead>
            <tbody>
              {patients.map((p) => (
                <tr key={p.id}>
                  <td><b>{p.name}</b><div className="small muted">{p.id}</div></td>
                  <td className="small">{p.surgery}<div className="muted">{p.bed}床</div></td>
                  <td>{p.done} / <span style={{ color: 'var(--amber)' }}>{p.pending}</span></td>
                  <td>{p.latest != null ? <GradeBadge score={p.latest} /> : '—'}</td>
                  <td>
                    {p.avg != null
                      ? <b style={{ color: p.avg >= 9 ? 'var(--green)' : p.avg >= 7 ? 'var(--amber)' : 'var(--red)' }}>{p.avg}</b>
                      : '—'}
                  </td>
                  <td>{p.reactions || '—'}</td>
                  <td className="small">{p.latestAt ? fmtDay(p.latestAt) : '—'}</td>
                  <td>
                    <button className="btn sm" onClick={() => setSelected(p.id)}>体征曲线</button>
                    <Link className="btn sm" style={{ marginLeft: 6 }} to={`/patients/${p.id}`}>档案</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="small muted" style={{ marginTop: 10 }}>
          档位口径:{GRADE_BANDS.map((g) => g.label).join(' / ')}
        </div>
      </div>

      {selected && (
        <div className="modal-mask" onClick={() => setSelected(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>💓 {patients.find((p) => p.id === selected)?.name} · 生命体征曲线</h3>
              <button className="btn sm" onClick={() => setSelected(null)}>✕</button>
            </div>
            <div className="modal-body">
              <Suspense fallback={<div className="skeleton" style={{ height: 300, borderRadius: 10 }} />}>
                <MiniVitals patientId={selected} />
              </Suspense>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function MiniVitals({ patientId }) {
  const { data, loading, error, retry } = useApi(() => fetchVitals(patientId), [patientId]);
  if (loading) return <div className="skeleton" style={{ height: 300, borderRadius: 10 }} />;
  if (error) return <ErrorState error={error} onRetry={retry} compact />;
  return <VitalsLineChart data={data} />;
}
