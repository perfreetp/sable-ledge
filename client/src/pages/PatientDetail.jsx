import { lazy, Suspense, useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { fetchPatient, fetchVitals, fetchPhotos, fetchFollowups } from '../lib/data.js';
import { useApi } from '../hooks/useApi.js';
import LazyImage from '../components/LazyImage.jsx';
import { SkDetail, SkLine } from '../components/Skeleton.jsx';
import { ErrorState, EmptyState, GradeBadge, StatusBadge } from '../components/Common.jsx';
import { fmtTime, KIND_LABEL, REACTION_LABEL } from '../lib/constants.js';

// 图表库体在独立 chunk,进入详情路由后才下载(优化开启模式)
const VitalsLineChart = lazy(() =>
  import('../components/charts/Charts.jsx').then((m) => ({ default: m.VitalsLineChart })),
);

function ChartSkeleton() {
  return (
    <div>
      <SkLine width="30%" />
      <div className="skeleton" style={{ height: 300, borderRadius: 10, marginTop: 12 }} />
    </div>
  );
}
function PhotosSkeleton() {
  return (
    <div className="grid grid-3">
      {Array.from({ length: 6 }).map((_, i) => <div key={i} className="skeleton skel-photo" />)}
    </div>
  );
}

export default function PatientDetail() {
  const { id } = useParams();
  const patient = useApi(() => fetchPatient(id), [id]);
  const vitals = useApi(() => fetchVitals(id), [id]);
  const photos = useApi(() => fetchPhotos(id), [id]);
  const followups = useApi(() => fetchFollowups({ patientId: id, pageSize: 50 }), [id]);

  useEffect(() => { window.scrollTo(0, 0); }, [id]);

  if (patient.loading) return <SkDetail />;
  if (patient.error) return <ErrorState error={patient.error} onRetry={patient.retry} />;

  const p = patient.data;
  const fuList = followups.data?.list ?? [];

  return (
    <div className="page-fade">
      <div className="small muted" style={{ marginBottom: 10 }}>
        <Link to="/patients">← 病人列表</Link>
      </div>

      <div className="card">
        <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--primary-soft)', color: 'var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 26, fontWeight: 700 }}>
            {p.name?.[0]}
          </div>
          <div style={{ flex: 1, minWidth: 240 }}>
            <h3 style={{ margin: '0 0 6px', fontSize: 19 }}>
              {p.name}
              <span className="badge neutral" style={{ marginLeft: 10 }}>{p.gender} · {p.age}岁</span>
              <span className={`badge ${p.status === 'in_pacu' ? 'pending' : 'done'}`} style={{ marginLeft: 6 }}>
                {p.status === 'in_pacu' ? 'PACU 监护中' : '已转出'}
              </span>
            </h3>
            <div className="small muted">
              住院号 {p.mrn} · {p.ward} {p.bed}床 · ASA {p.asa} 级
            </div>
          </div>
          <div className="grid grid-2" style={{ gap: 10, minWidth: 320 }}>
            <Info label="手术" value={p.surgery} />
            <Info label="麻醉方式" value={p.anesthesia} />
            <Info label="手术日期" value={fmtTime(p.surgery_date)} />
            <Info label="主刀 / 责任" value={`${p.surgeon} / 护士 ${p.nurse_id}`} />
          </div>
        </div>
      </div>

      <div className="grid grid-4" style={{ margin: '18px 0' }}>
        <div className="card stat"><div className="label">随访完成</div><div className="value">{p.doneCount ?? '—'}</div></div>
        <div className="card stat"><div className="label">待随访</div><div className="value" style={{ color: 'var(--amber)' }}>{p.pendingCount ?? '—'}</div></div>
        <div className="card stat"><div className="label">体征采样点</div><div className="value">{vitals.data?.length ?? '…'}</div></div>
        <div className="card stat"><div className="label">随访照片</div><div className="value">{photos.data?.length ?? '…'}</div></div>
      </div>

      <div className="card">
        <h3>💓 生命体征曲线
          <span className="pill">独立 chunk 懒加载 · 骨架屏占位</span>
        </h3>
        {vitals.loading && <ChartSkeleton />}
        {vitals.error && <ErrorState error={vitals.error} onRetry={vitals.retry} compact />}
        {!vitals.loading && !vitals.error && (
          <Suspense fallback={<ChartSkeleton />}>
            <VitalsLineChart data={vitals.data} />
          </Suspense>
        )}
      </div>

      <div className="card">
        <h3>📷 随访照片
          <span className="pill">进入可视区域才加载 · 色块占位</span>
        </h3>
        {photos.loading && <PhotosSkeleton />}
        {photos.error && <ErrorState error={photos.error} onRetry={photos.retry} compact />}
        {!photos.loading && !photos.error && photos.data.length === 0 && <EmptyState text="该病人暂无随访照片" />}
        {!photos.loading && !photos.error && photos.data.length > 0 && (
          <div className="grid grid-3">
            {photos.data.map((ph) => (
              <div key={ph.id}>
                <LazyImage src={ph.url} hue={ph.hue} label={`${ph.label} · ${fmtTime(ph.taken_at)}`} />
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card">
        <h3>📝 随访记录时间线({fuList.length})</h3>
        {followups.loading && <SkLine width="60%" />}
        {followups.error && <ErrorState error={followups.error} onRetry={followups.retry} compact />}
        {!followups.loading && !followups.error && fuList.length === 0 && <EmptyState text="暂无随访记录" />}
        <div style={{ overflowX: 'auto' }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>时间</th><th>类型</th><th>状态</th><th>Aldrete</th><th>不良反应</th><th>备注</th>
              </tr>
            </thead>
            <tbody>
              {fuList.map((f) => (
                <tr key={f.id}>
                  <td className="small">{fmtTime(f.completed_at || f.scheduled_at)}</td>
                  <td>{KIND_LABEL[f.kind] || f.title}</td>
                  <td><StatusBadge status={f.status} /></td>
                  <td>{f.status === 'done' ? <GradeBadge score={f.aldrete} /> : '—'}</td>
                  <td>
                    {(f.reactions || []).map((r) => (
                      <span key={r} className="badge reaction">{REACTION_LABEL[r] || r}</span>
                    ))}
                  </td>
                  <td className="small muted" style={{ maxWidth: 260 }}>{f.note || f.reaction_note || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function Info({ label, value }) {
  return (
    <div>
      <div className="small muted">{label}</div>
      <div style={{ fontWeight: 600 }}>{value}</div>
    </div>
  );
}
