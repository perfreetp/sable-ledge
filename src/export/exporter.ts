/**
 * 导出工具：
 *  - downloadBlob：浏览器下载；
 *  - buildProjectJSON：工程数据（地形参数 / 曲线 / 图层 / 区域 / 节点）；
 *  - buildReportHTML：自包含汇报页（关键帧截图 dataURL + 曲线 SVG + 节点配文）；
 *  - FilmRecorder：把 Babylon 画布与字幕合成到 1280×720 离屏画布并录制 WebM。
 */
import type { AppState, CurvePoint, KeyMarker } from '../core/types';
import { TERRAIN_META } from '../sim/terrain';
import { wrapChineseText } from '../core/math';

export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function downloadText(filename: string, text: string, mime = 'application/json'): void {
  downloadBlob(filename, new Blob([text], { type: `${mime};charset=utf-8` }));
}

function stamp(): string {
  const d = new Date();
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

// ------------------------------------------------------------- JSON 工程

export function buildProjectJSON(state: AppState): string {
  const project = {
    title: state.projectName,
    exportedAt: new Date().toISOString(),
    timeline: { totalFrames: state.totalFrames, fps: state.fps, inFrame: state.inFrame, outFrame: state.outFrame, loop: state.loop },
    terrain: TERRAIN_META,
    currentLayers: state.layers.map((l) => ({
      id: l.id,
      name: l.name,
      depthLabel: l.depthLabel,
      observedSpeedMps: l.observedSpeed,
      observedDirDeg: l.observedDir,
      station: l.station,
      visualBaseSpeedPerFrame: l.baseSpeed,
      speedScale: l.speedScale,
    })),
    densityCurve: state.densityCurve,
    velocityCurve: state.velocityCurve,
    regions: state.regions,
    keyMarkers: state.markers.map((m) => ({ frame: m.frame, note: m.note })),
    simulation: {
      particleModel: '代表性示踪颗粒 SoA 逐帧推进；层流沿等深线切向 + 地形坡降蠕移',
      maxParticles: 14000,
      densityMapping: '密度曲线值为物理关键帧（颗/m²），渲染颗粒为代表性示踪体',
    },
  };
  return JSON.stringify(project, null, 2);
}

// ------------------------------------------------------------- 曲线 SVG

function curveSvg(points: CurvePoint[], color: string, min: number, max: number, unit: string): string {
  const W = 640;
  const H = 190;
  const PAD = { l: 46, r: 16, t: 16, b: 28 };
  const total = 240;
  const x = (f: number): number => PAD.l + (f / total) * (W - PAD.l - PAD.r);
  const y = (v: number): number => H - PAD.b - ((v - min) / (max - min)) * (H - PAD.t - PAD.b);
  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.f).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const area = `${line} L${x(points[points.length - 1].f)},${H - PAD.b} L${x(points[0].f)},${H - PAD.b} Z`;
  const grid: string[] = [];
  for (let i = 0; i <= 4; i++) {
    const v = min + ((max - min) * i) / 4;
    const yy = y(v);
    grid.push(`<line x1="${PAD.l}" y1="${yy}" x2="${W - PAD.r}" y2="${yy}" stroke="#1c3a57" stroke-width="1"/>`);
    grid.push(`<text x="${PAD.l - 8}" y="${yy + 4}" fill="#7fa3c0" font-size="11" text-anchor="end" font-family="monospace">${v.toFixed(unit === '×' ? 1 : 0)}</text>`);
  }
  for (let f = 0; f <= total; f += 40) {
    grid.push(`<text x="${x(f)}" y="${H - 8}" fill="#7fa3c0" font-size="11" text-anchor="middle" font-family="monospace">${f}帧</text>`);
  }
  const dots = points
    .map((p) => `<circle cx="${x(p.f)}" cy="${y(p.v)}" r="4.5" fill="#06121f" stroke="${color}" stroke-width="2.5"/>`)
    .join('');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:680px">${grid.join('')}
    <path d="${area}" fill="${color}" opacity="0.14"/>
    <path d="${line}" fill="none" stroke="${color}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>
    ${dots}</svg>`;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface ReportShot {
  marker: KeyMarker;
  dataUrl: string;
}

/** 生成自包含汇报 HTML（图片以 dataURL 内嵌，可离线打开 / 打印 / 转发） */
export function buildReportHTML(state: AppState, shots: ReportShot[]): string {
  const markerRows = [...state.markers]
    .sort((a, b) => a.frame - b.frame)
    .map((m) => {
      const shot = shots.find((s) => s.marker.id === m.id);
      return `
      <figure class="shot">
        ${shot ? `<img src="${shot.dataUrl}" alt="第${m.frame}帧画面"/>` : `<div class="noimg">第 ${m.frame} 帧（未截图）</div>`}
        <figcaption><span class="frame-badge">帧 ${m.frame}</span>${escapeHtml(m.note)}</figcaption>
      </figure>`;
    })
    .join('');

  const layerRows = state.layers
    .map(
      (l) => `<tr>
        <td><span class="dot" style="background:${l.color}"></span>${l.name}</td>
        <td>${escapeHtml(l.depthLabel)}</td>
        <td>${l.observedSpeed.toFixed(2)} m/s</td>
        <td>${l.observedDir}°</td>
        <td>×${l.speedScale.toFixed(2)}</td>
        <td>${escapeHtml(l.station)}</td>
      </tr>`,
    )
    .join('');

  const regionRows =
    state.regions.length > 0
      ? state.regions
          .map(
            (r) => `<tr><td><span class="dot" style="background:${r.color}"></span>${escapeHtml(r.name)}</td>
        <td>[${Math.round(r.xmin)}, ${Math.round(r.xmax)}] × [${Math.round(r.zmin)}, ${Math.round(r.zmax)}] m</td>
        <td>${r.density} 颗/m²</td></tr>`,
          )
          .join('')
      : `<tr><td colspan="3" class="muted">本次未框选区域（密度关键帧作用于源区输运过程）</td></tr>`;

  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"/>
<title>${escapeHtml(state.projectName)} · 搬运过程汇报</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;background:#eef3f8;color:#10233a;font-family:"Microsoft YaHei","PingFang SC","Segoe UI",sans-serif;line-height:1.7}
  .hero{background:linear-gradient(135deg,#071421,#0e3a5c 60%,#0b5e8a);color:#eaf7ff;padding:54px 8vw 46px}
  .hero h1{margin:0 0 10px;font-size:30px;letter-spacing:1px}
  .hero p{margin:4px 0;color:#b9d8ee;font-size:14px}
  .hero .meta{margin-top:18px;font-size:12.5px;color:#8fc3e4;font-family:Consolas,monospace}
  .wrap{max-width:1080px;margin:0 auto;padding:34px 28px 70px}
  h2{font-size:21px;border-left:5px solid #0ea5e9;padding-left:12px;margin:42px 0 16px;color:#0b2a47}
  .lead{background:#fff;border:1px solid #d7e4f0;border-radius:14px;padding:22px 26px;box-shadow:0 8px 30px rgba(16,42,71,.08);font-size:14.5px}
  .grid2{display:grid;grid-template-columns:1fr 1fr;gap:18px}
  .card{background:#fff;border:1px solid #d7e4f0;border-radius:14px;padding:18px 22px;box-shadow:0 8px 30px rgba(16,42,71,.06)}
  table{width:100%;border-collapse:collapse;font-size:13px;background:#fff;border-radius:12px;overflow:hidden}
  th,td{border:1px solid #dde8f2;padding:9px 11px;text-align:left;vertical-align:top}
  th{background:#0e3a5c;color:#eaf7ff;font-weight:600}
  .dot{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:7px;box-shadow:0 0 6px currentColor}
  .shots{display:grid;grid-template-columns:1fr 1fr;gap:20px}
  figure.shot{margin:0;background:#fff;border:1px solid #d7e4f0;border-radius:14px;overflow:hidden;box-shadow:0 10px 30px rgba(16,42,71,.1)}
  figure.shot img{width:100%;display:block;background:#040b14;aspect-ratio:16/9;object-fit:cover}
  .noimg{aspect-ratio:16/9;display:grid;place-items:center;background:#0b1d2f;color:#7fa3c0;font-size:13px}
  figcaption{padding:12px 16px;font-size:13px;color:#23415f}
  .frame-badge{display:inline-block;background:#ede9fe;color:#5b21b6;font-family:Consolas,monospace;font-weight:700;border-radius:6px;padding:1px 8px;margin-right:8px;font-size:12px}
  .curve-card svg{background:#f7fafd;border:1px solid #e2ecf5;border-radius:10px}
  ul.feat{columns:2;column-gap:40px;font-size:14px;padding-left:20px}
  ul.feat li{margin-bottom:7px}
  .footer{margin-top:48px;text-align:center;color:#7fa3c0;font-size:12px}
  @media (max-width:820px){.grid2,.shots{grid-template-columns:1fr}ul.feat{columns:1}}
  @media print{body{background:#fff}.hero{-webkit-print-color-adjust:exact;print-color-adjust:exact}figure.shot{break-inside:avoid}}
</style></head>
<body>
<header class="hero">
  <h1>洋流分层搬运过程模拟 · 项目汇报</h1>
  <p>${escapeHtml(state.projectName)}</p>
  <p>原生 TypeScript + Web Components 界面 · Babylon.js 三维场景与时间轴 · 分层等深线流场 / 颗粒输运 / 关键帧曲线</p>
  <div class="meta">生成时间：${new Date().toLocaleString('zh-CN')}　|　时间轴：${state.totalFrames} 帧 @ ${state.fps}fps　|　关键节点：${state.markers.length} 个</div>
</header>
<main class="wrap">
  <section class="lead">
    本报告基于海底地形数值场与浮标 / 数值模拟分层流速流向，将三层流场沿等深线挂接到地形面：
    示踪颗粒从设定源区逐帧推进，<b>沿地形坡度与层流方向运动，遇海山隆起绕行、入蜿蜒凹槽汇聚</b>；
    中层与底层流速差异化使颗粒群呈现快慢分层。时间轴关键帧记录了密度加密（第 40 帧 80 颗/m²）
    与速度倍率抬升（第 40 帧 1.4× 后缓降）等过程，下列关键节点画面与配文可直接用于项目汇报与科普宣传。
  </section>

  <h2>一、关键帧曲线</h2>
  <div class="grid2">
    <div class="card curve-card"><h3 style="margin:0 0 8px;color:#047857">颗粒密度曲线（颗/m²）</h3>${curveSvg(state.densityCurve, '#059669', 0, 100, '颗/m²')}</div>
    <div class="card curve-card"><h3 style="margin:0 0 8px;color:#b45309">运动速度曲线（倍率）</h3>${curveSvg(state.velocityCurve, '#d97706', 0.5, 1.8, '×')}</div>
  </div>

  <h2>二、关键节点画面与说明</h2>
  <div class="shots">${markerRows}</div>

  <h2>三、分层流场数据</h2>
  <table><thead><tr><th>深度层</th><th>深度范围</th><th>实测流速</th><th>流向角</th><th>动画倍率</th><th>数据来源</th></tr></thead>
  <tbody>${layerRows}</tbody></table>

  <h2>四、框选密度区域</h2>
  <table><thead><tr><th>区域</th><th>范围（世界坐标 m）</th><th>设定密度</th></tr></thead><tbody>${regionRows}</tbody></table>

  <h2>五、地形与模型参数</h2>
  <div class="card"><table style="box-shadow:none"><tbody>
    <tr><th style="width:170px">计算域</th><td>${TERRAIN_META.domainMeters}（x ∈ [-600,600]，z ∈ [-450,450]）</td></tr>
    <tr><th>网格</th><td>${TERRAIN_META.gridSpacingMeters} m 规则网格（161 × 121），等深线由 Marching Squares 提取</td></tr>
    <tr><th>区域陆坡</th><td>${TERRAIN_META.regionalSlope}</td></tr>
    <tr><th>隆起地形</th><td>${TERRAIN_META.rise}；${TERRAIN_META.secondaryRise}</td></tr>
    <tr><th>凹槽地形</th><td>${TERRAIN_META.channel}</td></tr>
    <tr><th>源区</th><td>${TERRAIN_META.source}</td></tr>
    <tr><th>运动模型</th><td>颗粒速度 = 等深线切向层流 × 层基础速度 × 速度曲线倍率 + 地形坡降蠕移（底层加权）+ 微幅摆动；浅滩滑行避让、出界消亡；检查点支持任意帧确定性重放。</td></tr>
  </tbody></table></div>

  <h2>六、操作与导出说明</h2>
  <div class="card">
    <ul class="feat">
      <li>时间轴可拖动预览、设置入 / 出点、逐帧与循环播放</li>
      <li>密度 / 速度曲线由控制点拉出，双击可增减控制点</li>
      <li>在三维地形上框选区域，按 10 颗/m² 步进增减密度</li>
      <li>自由轨道 / 俯视全域 / 跟随颗粒三种相机</li>
      <li>跟随模式记录颗粒搬运轨迹线</li>
      <li>可导出工程 JSON、本汇报 HTML 与带字幕 WebM 短片</li>
    </ul>
  </div>

  <div class="footer">洋流分层搬运模拟系统 · 原生 TypeScript + Web Components + Babylon.js · 供项目汇报与科普宣传使用</div>
</main>
</body></html>`;
}

// ------------------------------------------------------------- WebM 录制

function pickMimeType(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
    'video/mp4',
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c)) return c;
  }
  return '';
}

export interface CaptionState {
  title: string;
  note: string;
  frame: number;
  total: number;
}

export class FilmRecorder {
  readonly width = 1280;
  readonly height = 720;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private mime = '';

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('无法创建录制画布');
    this.ctx = ctx;
  }

  get supported(): boolean {
    return pickMimeType() !== null;
  }

  start(): void {
    const mime = pickMimeType();
    if (mime === null) throw new Error('当前浏览器不支持 MediaRecorder 视频录制');
    this.mime = mime || 'video/webm';
    this.chunks = [];
    const stream = this.canvas.captureStream(30);
    this.recorder = new MediaRecorder(stream, {
      mimeType: this.mime,
      videoBitsPerSecond: 8_000_000,
    });
    this.recorder.ondataavailable = (e): void => {
      if (e.data.size > 0) this.chunks.push(e.data);
    };
    this.recorder.start(200);
  }

  /** 每帧合成：Babylon 画布（cover 裁切）+ 标题 + 节点字幕 + 帧号 */
  composite(source: HTMLCanvasElement, cap: CaptionState): void {
    const ctx = this.ctx;
    // cover 绘制 16:9 源
    const targetAspect = this.width / this.height;
    const srcAspect = source.width / source.height;
    let sx = 0;
    let sy = 0;
    let sw = source.width;
    let sh = source.height;
    if (srcAspect > targetAspect) {
      sw = source.height * targetAspect;
      sx = (source.width - sw) / 2;
    } else {
      sh = source.width / targetAspect;
      sy = (source.height - sh) / 2;
    }
    ctx.fillStyle = '#040b14';
    ctx.fillRect(0, 0, this.width, this.height);
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, this.width, this.height);

    // 顶部标题条
    const topGrad = ctx.createLinearGradient(0, 0, 0, 70);
    topGrad.addColorStop(0, 'rgba(3,10,18,0.78)');
    topGrad.addColorStop(1, 'rgba(3,10,18,0)');
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, this.width, 70);
    ctx.textBaseline = 'middle';
    ctx.font = '700 22px "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#eaf7ff';
    ctx.fillText('洋流分层搬运模拟 · 陆坡—海槽', 28, 34);
    ctx.font = '600 16px Consolas, monospace';
    ctx.fillStyle = '#7dd3fc';
    ctx.textAlign = 'right';
    ctx.fillText(`帧 ${String(cap.frame).padStart(3, '0')} / ${cap.total}`, this.width - 28, 34);
    ctx.textAlign = 'left';

    // 底部字幕条
    if (cap.note) {
      ctx.font = '600 24px "Microsoft YaHei", "PingFang SC", sans-serif';
      const lines = wrapChineseText(ctx, cap.note, this.width - 120);
      const boxH = 34 + lines.length * 34;
      const y0 = this.height - boxH - 22;
      const botGrad = ctx.createLinearGradient(0, y0 - 30, 0, this.height);
      botGrad.addColorStop(0, 'rgba(3,10,18,0)');
      botGrad.addColorStop(0.35, 'rgba(3,10,18,0.72)');
      botGrad.addColorStop(1, 'rgba(3,10,18,0.92)');
      ctx.fillStyle = botGrad;
      ctx.fillRect(0, y0 - 30, this.width, this.height - y0 + 30);

      ctx.fillStyle = '#fde68a';
      ctx.fillRect(28, y0 + 6, 6, boxH - 18);
      ctx.fillStyle = '#f4f9ff';
      ctx.textBaseline = 'top';
      lines.forEach((line, i) => {
        ctx.fillText(line, 52, y0 + 10 + i * 34);
      });
    }
  }

  stop(): Promise<Blob> {
    return new Promise((resolve, reject) => {
      if (!this.recorder) {
        reject(new Error('录制未开始'));
        return;
      }
      this.recorder.onstop = (): void => {
        const type = this.mime.includes('mp4') ? 'video/mp4' : 'video/webm';
        resolve(new Blob(this.chunks, { type }));
      };
      this.recorder.onerror = (): void => reject(new Error('录制过程出错'));
      this.recorder.stop();
    });
  }
}

export { stamp };
