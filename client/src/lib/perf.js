/**
 * 前端性能采集:
 * - Paint Timing: FP / FCP
 * - Largest Contentful Paint: LCP
 * - Resource Timing: 首屏 JS/CSS/图片资源体积与请求数
 * - XHR 计量由 http.js 写入
 * 模式切换会整页刷新,因此每个会话的采集天然隔离。
 */

const state = {
  fp: null,
  fcp: null,
  lcp: null,
  xhr: [],
  startedAt: performance.now(),
};

try {
  const po = new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      if (e.name === 'first-paint') state.fp = e.startTime;
      if (e.name === 'first-contentful-paint') state.fcp = e.startTime;
    }
  });
  po.observe({ type: 'paint', buffered: true });
} catch { /* 老浏览器忽略 */ }

try {
  const lcpObserver = new PerformanceObserver((list) => {
    const entries = list.getEntries();
    state.lcp = entries[entries.length - 1].startTime;
  });
  lcpObserver.observe({ type: 'largest-contentful-paint', buffered: true });
} catch { /* ignore */ }

export function recordXhr(entry) {
  state.xhr.push({ ...entry, at: performance.now() - state.startedAt });
}

function resourceStats() {
  const resources = performance.getEntriesByType('resource');
  let jsBytes = 0, cssBytes = 0, imgBytes = 0, totalBytes = 0;
  const jsChunks = [];
  for (const r of resources) {
    const size = r.transferSize || r.encodedBodySize || 0;
    totalBytes += size;
    if (r.initiatorType === 'script' || r.name.endsWith('.js') || r.name.includes('.js?')) {
      jsBytes += size;
      const name = r.name.split('/').pop().split('?')[0];
      jsChunks.push({ name, bytes: size });
    } else if (r.initiatorType === 'css' || r.name.endsWith('.css')) {
      cssBytes += size;
    } else if (r.initiatorType === 'img' || r.initiatorType === 'image') {
      imgBytes += size;
    }
  }
  return {
    resourceCount: resources.length,
    jsBytes, cssBytes, imgBytes, totalBytes,
    jsChunks: jsChunks.sort((a, b) => b.bytes - a.bytes),
  };
}

export function snapshot() {
  const rs = resourceStats();
  const xhrBytes = state.xhr.reduce((s, x) => s + (x.bytes || 0), 0);
  return {
    fp: state.fp,
    fcp: state.fcp,
    lcp: state.lcp,
    ...rs,
    xhrCount: state.xhr.length,
    xhrBytes,
    xhrList: [...state.xhr],
    totalTransfer: rs.totalBytes + xhrBytes,
    recordedAt: Date.now(),
  };
}

export function liveMetrics() {
  return snapshot();
}

const BENCH_KEY = 'afu-perf-bench-v1';

export function loadBench() {
  try { return JSON.parse(localStorage.getItem(BENCH_KEY)) || {}; }
  catch { return {}; }
}

export function saveBench(mode, snap) {
  const all = loadBench();
  all[mode] = snap;
  localStorage.setItem(BENCH_KEY, JSON.stringify(all));
  return all;
}

export function fmtBytes(n) {
  if (n == null) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

export function fmtMs(n) {
  if (n == null) return '—';
  return `${Math.round(n)} ms`;
}
