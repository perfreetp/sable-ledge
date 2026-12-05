// 评审交付：分享链接、状态 JSON、地图 PNG、自包含 HTML 比选报告
import { actions, state } from '../state/store';
import { getMapApi } from '../map/registry';
import type { CityData } from '../data/types';
import { computeDistrictMetrics, fmtNum, fmtPct } from '../data/metrics';
import { showToast } from '../state/ui';

export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function downloadText(filename: string, text: string, mime = 'application/json') {
  downloadBlob(filename, new Blob([text], { type: `${mime};charset=utf-8` }));
}

export async function copyReviewLink(): Promise<boolean> {
  const link = actions.reviewLink();
  try {
    await navigator.clipboard.writeText(link);
    showToast('评审链接已复制，打开即可恢复当前视图与图层');
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = link;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      showToast('评审链接已复制');
      return true;
    } catch {
      window.prompt('请手动复制评审链接：', link);
      return false;
    }
  }
}

export function exportStateJson() {
  const payload = {
    app: 'yunzhou-transit-atlas',
    exportedAt: new Date().toISOString(),
    city: '云州市（程序化演示数据）',
    state: actions.reviewPayload(),
    dataCounts: undefined as never,
  };
  downloadText('云州市线网方案状态.json', JSON.stringify(payload, null, 2));
  showToast('图层与视图状态 JSON 已导出');
}

export function exportMapPng(variant: Parameters<typeof getMapApi>[0], label: string) {
  const api = getMapApi(variant);
  if (!api) { showToast('地图尚未就绪'); return; }
  try {
    const url = api.exportPng();
    const a = document.createElement('a');
    a.href = url;
    a.download = `云州市线网-${label}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast(`${label}地图图片已导出`);
  } catch {
    showToast('图片导出失败，请重试');
  }
}

function esc(s: string | number): string {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
}

function metricsTable(data: CityData, ids: string[], radius: number): string {
  const rows = ids.map((id) => {
    const d = data.districts.find((x) => x.id === id)!;
    const m = computeDistrictMetrics(data, id, radius);
    return `
      <tr>
        <td class="dl">${esc(d.label)}</td>
        <td>${m.densityKmPerKm2.toFixed(2)}</td>
        <td>${fmtNum(Math.round(m.networkLengthKm * 10) / 10)}</td>
        <td>${fmtNum(m.stationCount)}</td>
        <td>${m.hubCount}</td>
        <td>${fmtPct(m.popCoverageRatio)}</td>
        <td>${fmtPct(m.areaCoverageRatio)}</td>
        <td>${fmtNum(m.pop)}</td>
      </tr>`;
  }).join('');
  return `
    <table>
      <thead><tr>
        <th>片区</th><th>线网密度<br/>(km/km²)</th><th>线网里程<br/>(km)</th>
        <th>站点数</th><th>换乘枢纽</th><th>人口覆盖<br/>(步行${radius}m)</th>
        <th>面积覆盖<br/>(步行${radius}m)</th><th>常住人口</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
}

/** 生成自包含评审报告 HTML（嵌入当前已挂载地图截图 + 状态 + 比选指标） */
export function exportReviewReport(data: CityData) {
  const s = state;
  const shots: { title: string; src: string }[] = [];
  const shotVariants: [Parameters<typeof getMapApi>[0], string][] = [
    ['overview', '全市线网总览'],
    ['detail', '片区放大细看'],
    ['settings', '图层与口径'],
    ['compareA', `对比 A · ${data.districts.find((d) => d.id === s.compare.a)?.label ?? ''}`],
    ['compareB', `对比 B · ${data.districts.find((d) => d.id === s.compare.b)?.label ?? ''}`],
  ];
  for (const [v, title] of shotVariants) {
    const api = getMapApi(v);
    if (api) {
      try { shots.push({ title, src: api.exportPng() }); } catch { /* 跳过 */ }
    }
  }
  const shotHtml = shots.length
    ? shots.map((sh) => `<figure><img src="${sh.src}" alt="${esc(sh.title)}"/><figcaption>${esc(sh.title)}</figcaption></figure>`).join('')
    : '<p class="muted">当前页面无地图截图（可在各页面导出 PNG）。</p>';

  const layerChips = (Object.keys(s.layers) as (keyof typeof s.layers)[]).map((k) => {
    const names: Record<string, string> = { bus: '公交', metro: '地铁', catchment: '步行接驳', population: '人口底图', roads: '道路底图', labels: '标注' };
    return `<span class="chip ${s.layers[k] ? 'on' : 'off'}">${names[k]} ${s.layers[k] ? '开' : '关'}</span>`;
  }).join('');

  const selectedLine = s.selection.lineId ? data.routeById.get(s.selection.lineId) : null;
  const compareIds = [s.compare.a, s.compare.b];
  const link = actions.reviewLink();

  const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>云州市公交地铁线网方案 · 评审比选报告</title>
<style>
  *{box-sizing:border-box} body{margin:0;font-family:"Microsoft YaHei","PingFang SC",system-ui,sans-serif;color:#1f2937;background:#f3f5f8;line-height:1.6}
  .wrap{max-width:1180px;margin:0 auto;padding:32px 28px 64px}
  header{background:linear-gradient(135deg,#0f2a5c,#1d4ed8);color:#fff;border-radius:16px;padding:28px 32px;margin-bottom:24px}
  header h1{margin:0 0 6px;font-size:26px} header p{margin:2px 0;opacity:.88;font-size:13px}
  section{background:#fff;border-radius:14px;padding:22px 26px;margin-bottom:20px;box-shadow:0 1px 3px rgba(15,23,42,.08)}
  h2{font-size:18px;margin:0 0 14px;padding-left:10px;border-left:4px solid #1d4ed8}
  .chips{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px}
  .chip{font-size:12.5px;padding:4px 12px;border-radius:999px;border:1px solid #cbd5e1;background:#f8fafc;color:#64748b}
  .chip.on{background:#dbeafe;border-color:#93c5fd;color:#1d4ed8;font-weight:600}
  .grid2{display:grid;grid-template-columns:1fr 1fr;gap:18px}
  table{width:100%;border-collapse:collapse;font-size:13px}
  th,td{border:1px solid #e2e8f0;padding:8px 10px;text-align:right}
  th{background:#f1f5f9;color:#334155;font-weight:600} td.dl,th:first-child{text-align:left;font-weight:600}
  figure{margin:0 0 18px;break-inside:avoid} figure img{width:100%;border:1px solid #e2e8f0;border-radius:10px;display:block}
  figcaption{font-size:13px;color:#475569;margin-top:6px;font-weight:600}
  .shots{display:grid;grid-template-columns:1fr 1fr;gap:16px}
  .muted{color:#94a3b8;font-size:13px} .linkbox{word-break:break-all;background:#f8fafc;border:1px dashed #cbd5e1;border-radius:10px;padding:12px;font-size:12px;color:#334155}
  .kv{display:grid;grid-template-columns:130px 1fr;gap:6px 14px;font-size:13.5px} .kv b{color:#0f172a}
  footer{color:#94a3b8;font-size:12px;text-align:center;margin-top:28px}
  @media(max-width:820px){.grid2,.shots{grid-template-columns:1fr}}
  @media print{body{background:#fff} section,header{box-shadow:none;break-inside:avoid}}
</style></head>
<body><div class="wrap">
<header>
  <h1>云州市公交地铁线网一张图 · 方案评审与比选报告</h1>
  <p>生成时间：${new Date().toLocaleString('zh-CN')}　|　数据口径：程序化生成的演示线网（非真实运营数据）</p>
  <p>规模：${fmtNum(data.meta.counts.stations)} 个站点（公交 ${fmtNum(data.meta.counts.busStations)} / 地铁 ${fmtNum(data.meta.counts.metroStations)}）· ${data.meta.counts.routes} 条线路（公交 ${data.meta.counts.busRoutes} / 地铁 ${data.meta.counts.metroRoutes}）· ${data.meta.counts.districts} 个片区</p>
</header>

<section>
  <h2>一、当前图层与口径状态</h2>
  <div class="chips">${layerChips}</div>
  <div class="kv">
    <span>步行接驳半径</span><b>${s.settings.walkRadiusM} m</span>
    <span>标注密度</span><b>${{ auto: '按层级自动抽稀', sparse: '稀疏', dense: '密集' }[s.settings.labelDensity]}</b>
    <span>线网显示口径</span><b>${{ auto: '随缩放层级展开', backbone: '仅骨干', all: '全部线路' }[s.settings.networkScope]}</b>
    <span>规划地铁</span><b>${s.settings.showPlannedMetro ? '显示' : '隐藏'}</b>
    <span>当前选中线路</span><b>${selectedLine ? `${selectedLine.name}（${selectedLine.kind === 'metro' ? '地铁' : '公交'} · ${selectedLine.stationIds.length} 站 · ${(selectedLine.lengthM / 1000).toFixed(1)} km）` : '无'}</b>
    <span>对比片区</span><b>${esc(data.districts.find((d) => d.id === s.compare.a)?.label ?? '')}　VS　${esc(data.districts.find((d) => d.id === s.compare.b)?.label ?? '')}</b>
  </div>
</section>

<section>
  <h2>二、片区线网密度与站点覆盖比选（步行 ${s.settings.walkRadiusM}m 接驳圈口径）</h2>
  ${metricsTable(data, compareIds, s.settings.walkRadiusM)}
</section>

<section>
  <h2>三、当前视图截图</h2>
  <div class="shots">${shotHtml}</div>
</section>

<section>
  <h2>四、评审复现链接</h2>
  <p class="muted">评审方打开以下链接即可恢复本报告对应的视图、图层开关、口径设置与选中线路（链接内含完整状态，无需登录）：</p>
  <div class="linkbox">${esc(link)}</div>
</section>

<footer>本报告由「云州市公交地铁线网一张图」(SolidJS + MapLibre GL JS) 自动生成 · 仅供方案比选演示</footer>
</div></body></html>`;

  downloadText('云州市线网方案评审报告.html', html, 'text/html');
  showToast('评审报告 HTML 已导出（含截图与比选指标）');
}
