import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAppStore } from '../store/app.js';
import { useAuthStore, ROLE_HOME, ROLE_LABEL } from '../store/auth.js';
import { liveMetrics, loadBench, saveBench, fmtBytes, fmtMs } from '../lib/perf.js';

function useTick(ms = 1200) {
  const [, setN] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setN((x) => x + 1), ms);
    return () => clearInterval(t);
  }, [ms]);
}

function MetricCard({ label, value, sub, accent }) {
  return (
    <div className={`card stat ${accent ? 'accent' : ''}`}>
      <div className="label">{label}</div>
      <div className="value">{value}</div>
      {sub && <div className="sub">{sub}</div>}
    </div>
  );
}

function Waterfall({ xhrList, jsChunks }) {
  const all = [
    ...jsChunks.map((c, i) => ({ name: c.name, bytes: c.bytes, type: 'js', at: i * 18, dur: 24 + (c.bytes % 40) })),
    ...xhrList.map((x) => ({ name: `${x.method} ${x.path}`, bytes: x.bytes, type: 'xhr', at: x.at, dur: x.duration })),
  ];
  const maxAt = Math.max(400, ...all.map((x) => x.at + x.dur));
  return (
    <div className="waterfall">
      {all.slice(0, 24).map((x, i) => (
        <div className="req" key={i}>
          <div style={{ width: 230, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }} title={x.name}>
            {x.type === 'js' ? '🧩' : '🔌'} {x.name}
          </div>
          <div style={{ flex: 1, position: 'relative', height: 16 }}>
            <div
              className={`bar ${x.type === 'js' ? 'js' : ''}`}
              style={{
                position: 'absolute',
                left: `${(x.at / maxAt) * 100}%`,
                width: `${Math.max(2, (x.dur / maxAt) * 100)}%`,
                background: x.type === 'js' ? '#818cf8' : '#22d3ee',
              }}
            />
          </div>
          <div style={{ width: 90, textAlign: 'right' }} className="muted">{fmtBytes(x.bytes)}</div>
        </div>
      ))}
      {all.length === 0 && <div className="muted small">暂无请求记录</div>}
    </div>
  );
}

export default function Home() {
  useTick();
  const mode = useAppStore((s) => s.mode);
  const setMode = useAppStore((s) => s.setMode);
  const user = useAuthStore((s) => s.user);
  const [bench, setBench] = useState(loadBench());
  const live = liveMetrics();

  // 首屏指标稳定后自动留档,供两种模式横向对比
  useEffect(() => {
    if (live.fcp && live.lcp && live.recordedAt) {
      const saved = loadBench();
      if (!saved[mode] || saved[mode].fcp == null) {
        setBench(saveBench(mode, live));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live.fcp, live.lcp]);

  const saveSnapshot = () => setBench(saveBench(mode, liveMetrics()));

  const rows = useMemo(() => {
    const on = bench.on;
    const off = bench.off;
    const defs = [
      { key: 'fcp', label: '首屏渲染时间 FCP', get: (s) => s?.fcp, fmt: fmtMs, lowerBetter: true },
      { key: 'lcp', label: '最大内容绘制 LCP', get: (s) => s?.lcp, fmt: fmtMs, lowerBetter: true },
      { key: 'jsBytes', label: '首屏 JS 体积', get: (s) => s?.jsBytes, fmt: fmtBytes, lowerBetter: true },
      { key: 'totalBytes', label: '首屏静态资源总体积', get: (s) => s?.totalBytes, fmt: fmtBytes, lowerBetter: true },
      { key: 'xhrCount', label: '首屏接口请求数', get: (s) => s?.xhrCount, fmt: (v) => `${v ?? 0} 个`, lowerBetter: true },
      { key: 'xhrBytes', label: '首屏接口载荷', get: (s) => s?.xhrBytes, fmt: fmtBytes, lowerBetter: true },
      { key: 'totalTransfer', label: '首屏总传输量(资源+接口)', get: (s) => s?.totalTransfer, fmt: fmtBytes, lowerBetter: true },
      { key: 'resourceCount', label: '首屏资源请求数', get: (s) => s?.resourceCount, fmt: (v) => `${v ?? 0} 个`, lowerBetter: true },
    ];
    return defs.map((d) => {
      const a = on ? d.get(on) : null;
      const b = off ? d.get(off) : null;
      let winner = '';
      if (a != null && b != null && a !== b) {
        winner = a < b ? 'on' : 'off';
      }
      return { ...d, onV: a, offV: b, winner };
    });
  }, [bench]);

  return (
    <div className="page-fade">
      <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
        <div>
          <h3 style={{ margin: 0 }}>📊 前端性能对比看板</h3>
          <div className="small muted" style={{ marginTop: 4 }}>
            当前身份:{user?.name}({ROLE_LABEL[user?.role]}) · 当前模式:
            <b style={{ color: mode === 'on' ? 'var(--green)' : 'var(--amber)' }}>
              {mode === 'on' ? ' 优化开启 — 路由拆包懒加载 + 接口分页' : ' 优化关闭 — 全部路由 + 全量数据一次加载'}
            </b>
          </div>
        </div>
        <div className="spacer" style={{ flex: 1 }} />
        <button className="btn" onClick={saveSnapshot}>📌 保存当前快照</button>
        <button className="btn primary" onClick={() => setMode(mode === 'on' ? 'off' : 'on')}>
          切换到{mode === 'on' ? '优化关闭' : '优化开启'}模式
        </button>
        <Link className="btn" to={ROLE_HOME[user.role]}>进入我的工作台 →</Link>
      </div>

      <div className="grid grid-4" style={{ marginTop: 18 }}>
        <MetricCard label="首屏渲染 FCP" value={fmtMs(live.fcp)} sub="First Contentful Paint" accent />
        <MetricCard label="最大内容绘制 LCP" value={fmtMs(live.lcp)} sub="Largest Contentful Paint" accent />
        <MetricCard label="首屏 JS 体积" value={fmtBytes(live.jsBytes)} sub={`${live.jsChunks.length} 个 chunk`} />
        <MetricCard label="首屏总传输量" value={fmtBytes(live.totalTransfer)} sub={`资源 ${live.resourceCount} 个 · 接口 ${live.xhrCount} 个`} />
      </div>

      <div className="card">
        <h3>🔀 两种模式实测对比(快照自动留档,切换模式后刷新本页即可对照)</h3>
        <div style={{ overflowX: 'auto' }}>
          <table className="tbl metric-table">
            <thead>
              <tr>
                <th>指标</th>
                <th style={{ width: 170 }}>⚡ 优化开启</th>
                <th style={{ width: 170 }}>📦 优化关闭</th>
                <th style={{ width: 110 }}>优势方</th>
                <th>差异</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const diff = r.onV != null && r.offV != null && r.offV !== 0
                  ? `${(((r.offV - r.onV) / r.offV) * 100).toFixed(1)}%`
                  : '—';
                return (
                  <tr key={r.key}>
                    <td>{r.label}</td>
                    <td className={r.winner === 'on' ? 'win' : ''}>{r.onV != null ? r.fmt(r.onV) : '未采集'}</td>
                    <td className={r.winner === 'off' ? 'win' : ''}>{r.offV != null ? r.fmt(r.offV) : '未采集'}</td>
                    <td>
                      {r.winner === 'on' && <span className="badge good">优化开启</span>}
                      {r.winner === 'off' && <span className="badge poor">优化关闭</span>}
                      {!r.winner && <span className="muted small">持平/待采集</span>}
                    </td>
                    <td className="small muted">
                      {diff !== '—' ? `开启模式${r.offV - r.onV >= 0 ? '减少' : '增加'} ${diff}` : '两种模式都访问后自动计算'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="small muted" style={{ marginTop: 10 }}>
          说明:优化开启时工作台/详情页各自独立 chunk,进入对应路由才下载;优化关闭时启动即预载全部 chunk 并调用一次 /api/bulk 拉全量数据。
        </div>
      </div>

      <div className="grid grid-2" style={{ marginTop: 18 }}>
        <div className="card">
          <h3>🧩 已加载 JS Chunk({live.jsChunks.length})</h3>
          <div className="waterfall">
            {live.jsChunks.map((c) => (
              <div className="req" key={c.name}>
                <div style={{ width: 200, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }} title={c.name}>{c.name}</div>
                <div style={{ flex: 1 }}>
                  <div className="bar js" style={{ width: `${Math.max(4, (c.bytes / Math.max(...live.jsChunks.map((x) => x.bytes), 1)) * 100)}%`, background: '#818cf8' }} />
                </div>
                <div style={{ width: 80, textAlign: 'right' }} className="muted">{fmtBytes(c.bytes)}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="card">
          <h3>🔌 请求瀑布(资源 + 接口,实时)</h3>
          <Waterfall xhrList={live.xhrList} jsChunks={[]} />
        </div>
      </div>
    </div>
  );
}
