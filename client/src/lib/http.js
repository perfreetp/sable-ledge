import { recordXhr } from './perf.js';
import { useAppStore } from '../store/app.js';

export class ApiError extends Error {
  constructor(message, { status = 0, offline = false } = {}) {
    super(message);
    this.status = status;
    this.offline = offline;
  }
}

function isSimulatedOffline() {
  try { return useAppStore.getState().simOffline; } catch { return false; }
}

function getUserId() {
  try { return useAppStore.getState().userId || localStorage.getItem('afu-user-id') || 'u-n1'; }
  catch { return localStorage.getItem('afu-user-id') || 'u-n1'; }
}

/**
 * 统一请求层:
 * - 自动带身份头、统一错误结构
 * - 断网(真实/模拟)抛出 offline 错误,由调用方展示重试并保留已加载内容
 * - 记录每次请求的耗时与载荷体积,供首页性能对比
 */
export async function request(path, { method = 'GET', body, silent = false } = {}) {
  if (!navigator.onLine || isSimulatedOffline()) {
    throw new ApiError('网络已断开,请求未发出', { offline: true });
  }
  const start = performance.now();
  let resp;
  try {
    resp = await fetch(path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'X-User-Id': getUserId(),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    throw new ApiError(navigator.onLine ? `请求失败:${err.message}` : '网络连接中断', { offline: !navigator.onLine });
  }

  const text = await resp.text();
  const duration = performance.now() - start;
  let payload = null;
  try { payload = text ? JSON.parse(text) : null; } catch { /* 非 JSON */ }

  if (!silent) {
    recordXhr({
      path: path.split('?')[0],
      method,
      status: resp.status,
      duration,
      bytes: new Blob([text]).size,
      ok: resp.ok,
    });
  }

  if (!resp.ok) {
    const msg = payload?.message || `接口错误(${resp.status})`;
    throw new ApiError(msg, { status: resp.status, offline: resp.status === 0 });
  }
  return payload?.data ?? payload;
}

export const get = (path, opts) => request(path, { ...opts, method: 'GET' });
export const post = (path, body, opts) => request(path, { ...opts, method: 'POST', body });

/** 探测网络是否恢复(健康检查不走延迟、不计入统计) */
export async function pingHealth() {
  if (isSimulatedOffline()) return false;
  try {
    const r = await fetch('/api/health', { headers: { 'X-User-Id': getUserId() } });
    return r.ok;
  } catch { return false; }
}
