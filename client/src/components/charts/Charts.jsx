import { useMemo, useState } from 'react';

const COLORS = {
  hr: '#dc2626', sbp: '#0e7490', dbp: '#67e8f9',
  spo2: '#7c3aed', rr: '#d97706', temp: '#059669',
};
const LABELS = { hr: '心率', sbp: '收缩压', dbp: '舒张压', spo2: 'SpO₂', rr: '呼吸', temp: '体温' };
const UNITS = { hr: 'bpm', sbp: 'mmHg', dbp: 'mmHg', spo2: '%', rr: '次/分', temp: '℃' };

/** 生命体征多系列折线图(自绘 SVG,无第三方图表库) */
export function VitalsLineChart({ data }) {
  const [series, setSeries] = useState(['hr', 'sbp', 'spo2']);
  const W = 860;
  const H = 300;
  const PAD = { l: 44, r: 16, t: 18, b: 36 };

  const { paths, yTicks, xLabels } = useMemo(() => {
    if (!data?.length) return { paths: {}, yTicks: [], xLabels: [] };
    const keys = Object.keys(COLORS);
    const allVals = data.flatMap((d) => keys.map((k) => d[k]).filter((v) => v != null));
    const min = Math.floor(Math.min(...allVals) - 2);
    const max = Math.ceil(Math.max(...allVals) + 2);
    const x = (i) => PAD.l + (i / Math.max(1, data.length - 1)) * (W - PAD.l - PAD.r);
    const y = (v) => PAD.t + (1 - (v - min) / (max - min)) * (H - PAD.t - PAD.b);

    const result = {};
    for (const k of keys) {
      const pts = data.map((d, i) => (d[k] == null ? null : [x(i), y(d[k])])).filter(Boolean);
      result[k] = {
        line: pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' '),
        dots: pts,
      };
    }
    const ticks = Array.from({ length: 5 }, (_, i) => {
      const v = min + ((max - min) / 4) * i;
      return { v: Math.round(v * 10) / 10, y: y(v) };
    });
    const labelIdx = data.length <= 8
      ? data.map((_, i) => i)
      : Array.from({ length: 8 }, (_, i) => Math.round((i / 7) * (data.length - 1)));
    const labels = [...new Set(labelIdx)].map((i) => ({
      i, x: x(i),
      t: new Date(data[i].ts).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
    }));
    return { paths: result, yTicks: ticks, xLabels: labels };
  }, [data]);

  if (!data?.length) return <div className="state-box">暂无体征数据</div>;

  const toggle = (k) => setSeries((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]));

  return (
    <div>
      <div className="legend">
        {Object.keys(COLORS).map((k) => (
          <label key={k} style={{ cursor: 'pointer', opacity: series.includes(k) ? 1 : .35 }}>
            <input type="checkbox" checked={series.includes(k)} onChange={() => toggle(k)} style={{ marginRight: 4 }} />
            <i style={{ background: COLORS[k] }} />
            {LABELS[k]}({UNITS[k]})
          </label>
        ))}
      </div>
      <div className="chart-wrap">
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ maxWidth: '100%', minWidth: 0 }} role="img" aria-label="生命体征曲线">
          {yTicks.map((t) => (
            <g key={t.v}>
              <line x1={PAD.l} x2={W - PAD.r} y1={t.y} y2={t.y} stroke="#e2e8f0" />
              <text x={PAD.l - 8} y={t.y + 4} textAnchor="end" fontSize="11" fill="#94a3b8">{t.v}</text>
            </g>
          ))}
          {xLabels.map((l) => (
            <text key={l.i} x={l.x} y={H - 12} textAnchor="middle" fontSize="11" fill="#94a3b8">{l.t}</text>
          ))}
          {series.map((k) => paths[k] && (
            <g key={k}>
              <path d={paths[k].line} fill="none" stroke={COLORS[k]} strokeWidth="2" />
              {paths[k].dots.map((p, i) => (
                <circle key={i} cx={p[0]} cy={p[1]} r="2.6" fill={COLORS[k]}>
                  <title>{`${LABELS[k]} ${data[i]?.[k]} ${UNITS[k]}`}</title>
                </circle>
              ))}
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}

/** 柱状趋势:每日完成/待办 + 平均分折线(双轴简化为柱+数字) */
export function DailyTrendChart({ daily }) {
  if (!daily?.length) return <div className="state-box">暂无趋势数据</div>;
  const max = Math.max(...daily.map((d) => d.done_n + d.pending_n), 1);
  return (
    <div className="chart-wrap">
      <svg viewBox={`0 0 ${Math.max(640, daily.length * 64)} 260`} width="100%" style={{ maxWidth: '100%', minWidth: 0 }}>
        {daily.map((d, i) => {
          const bw = 30;
          const gap = 64;
          const x = 30 + i * gap;
          const doneH = (d.done_n / max) * 170;
          const pendH = (d.pending_n / max) * 170;
          return (
            <g key={d.d}>
              <rect x={x} y={200 - doneH} width={bw} height={doneH} rx="4" fill="#0e7490">
                <title>{`${d.d} 完成 ${d.done_n}`}</title>
              </rect>
              <rect x={x} y={200 - doneH - pendH} width={bw} height={pendH} rx="4" fill="#f59e0b">
                <title>{`${d.d} 待办 ${d.pending_n}`}</title>
              </rect>
              <text x={x + bw / 2} y={218} textAnchor="middle" fontSize="10" fill="#64748b">{d.d.slice(5)}</text>
              <text x={x + bw / 2} y={234} textAnchor="middle" fontSize="10" fill="#0e7490" fontWeight="600">
                {d.avg_score ?? '—'}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="legend">
        <span><i style={{ background: '#0e7490' }} />当日完成</span>
        <span><i style={{ background: '#f59e0b' }} />待随访</span>
        <span>柱下数字为当日平均 Aldrete 分</span>
      </div>
    </div>
  );
}

/** 水平占比条 */
export function DistributionBars({ items, total }) {
  if (!total) return <div className="muted small">暂无已完成评分</div>;
  return (
    <div>
      {items.map((it) => (
        <div key={it.key} style={{ marginBottom: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
            <span>{it.label}</span>
            <b>{it.count} 例 · {((it.count / total) * 100).toFixed(1)}%</b>
          </div>
          <div className="progress">
            <i style={{ width: `${(it.count / total) * 100}%`, background: it.color }} />
          </div>
        </div>
      ))}
    </div>
  );
}
