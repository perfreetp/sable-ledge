import { get, post } from './http.js';
import { useAppStore } from '../store/app.js';
import { useAuthStore } from '../store/auth.js';
import { gradeOf } from './constants.js';

/**
 * 数据访问层 —— 对页面屏蔽两种优化模式的差异:
 *  on(优化开启):每个场景独立请求,列表走接口分页,滚动到底再拉下一页
 *  off(优化关闭):启动时 /api/bulk 一次性拉全量,之后全部本地过滤/分页(模拟"全量数据一次加载")
 */

const bulkCache = { promise: null, data: null };

export function isOptOn() {
  return useAppStore.getState().mode === 'on';
}

export async function ensureBulk() {
  if (bulkCache.data) return bulkCache.data;
  if (!bulkCache.promise) bulkCache.promise = get('/api/bulk');
  bulkCache.data = await bulkCache.promise;
  return bulkCache.data;
}

export function invalidateBulk() {
  bulkCache.promise = null;
  bulkCache.data = null;
}

function qs(params) {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') sp.set(k, v);
  });
  const s = sp.toString();
  return s ? `?${s}` : '';
}

function slicePage(list, page, pageSize) {
  const offset = (page - 1) * pageSize;
  const rows = list.slice(offset, offset + pageSize);
  return { list: rows, page, pageSize, total: list.length, hasMore: offset + rows.length < list.length };
}

function attachPatients(followups, patients) {
  const map = Object.fromEntries(patients.map((p) => [p.id, p]));
  return followups.map((f) => ({
    ...f,
    patient: map[f.patient_id] ? {
      id: map[f.patient_id].id, name: map[f.patient_id].name,
      mrn: map[f.patient_id].mrn, bed: map[f.patient_id].bed,
      ward: map[f.patient_id].ward, surgery: map[f.patient_id].surgery,
    } : null,
  }));
}

/** 随访任务列表(分页) */
export async function fetchFollowups(params = {}) {
  if (isOptOn()) return get(`/api/followups${qs(params)}`);

  const bulk = await ensureBulk();
  let list = [...bulk.followups];
  if (params.status) list = list.filter((f) => f.status === params.status);
  if (params.patientId) list = list.filter((f) => f.patient_id === params.patientId);
  if (params.date) list = list.filter((f) => (f.scheduled_at || '').slice(0, 10) === params.date);
  if (params.grade) {
    const band = { good: [9, 10], fair: [7, 8], poor: [0, 6] }[params.grade];
    list = list.filter((f) => f.status === 'done' && f.aldrete >= band[0] && f.aldrete <= band[1]);
  }
  list.sort((a, b) => (b.scheduled_at || '').localeCompare(a.scheduled_at || ''));
  return slicePage(attachPatients(list, bulk.patients), params.page ?? 1, params.pageSize ?? 20);
}

export async function fetchFollowup(id) {
  if (isOptOn()) return get(`/api/followups/${id}`);
  const bulk = await ensureBulk();
  const f = bulk.followups.find((x) => x.id === id);
  if (!f) throw new Error('随访任务不存在');
  return { ...f, patient: bulk.patients.find((p) => p.id === f.patient_id) };
}

export async function fetchPatients(params = {}) {
  if (isOptOn()) return get(`/api/patients${qs(params)}`);
  const bulk = await ensureBulk();
  let list = [...bulk.patients];
  if (params.q) {
    const q = params.q.toLowerCase();
    list = list.filter((p) => [p.name, p.mrn, p.surgery, p.bed].some((v) => String(v).toLowerCase().includes(q)));
  }
  list.sort((a, b) => (b.surgery_date || '').localeCompare(a.surgery_date || ''));
  return slicePage(list, params.page ?? 1, params.pageSize ?? 20);
}

export async function fetchPatient(id) {
  if (isOptOn()) return get(`/api/patients/${id}`);
  const bulk = await ensureBulk();
  const p = bulk.patients.find((x) => x.id === id);
  if (!p) throw new Error('病人不存在');
  return p;
}

export async function fetchVitals(patientId) {
  if (isOptOn()) return get(`/api/patients/${patientId}/vitals`);
  const bulk = await ensureBulk();
  return bulk.vitals.filter((v) => v.patient_id === patientId);
}

export async function fetchPhotos(patientId) {
  if (isOptOn()) return get(`/api/patients/${patientId}/photos`);
  const bulk = await ensureBulk();
  return bulk.photos.filter((p) => p.patient_id === patientId);
}

/** 质控统计:off 模式用 bulk 本地聚合,保证两种模式行为一致 */
export async function fetchStats(filters = {}) {
  if (isOptOn()) return get(`/api/stats/overview${qs(filters)}`);

  const bulk = await ensureBulk();
  let list = [...bulk.followups];
  if (filters.date) list = list.filter((f) => (f.scheduled_at || '').slice(0, 10) === filters.date);
  if (filters.grade) {
    const band = { good: [9, 10], fair: [7, 8], poor: [0, 6] }[filters.grade];
    list = list.filter((f) => f.status === 'done' && f.aldrete >= band[0] && f.aldrete <= band[1]);
  }
  const done = list.filter((f) => f.status === 'done');
  const gradeCount = { good: 0, fair: 0, poor: 0 };
  const reactionCount = {};
  for (const f of done) {
    gradeCount[gradeOf(f.aldrete)] += 1;
    for (const r of f.reactions || []) reactionCount[r] = (reactionCount[r] ?? 0) + 1;
  }
  const byDay = {};
  for (const f of bulk.followups) {
    const d = (f.scheduled_at || '').slice(0, 10);
    byDay[d] ??= { d, done_n: 0, pending_n: 0, scoreSum: 0, scoreN: 0 };
    if (f.status === 'done') {
      byDay[d].done_n += 1;
      byDay[d].scoreSum += f.aldrete ?? 0;
      byDay[d].scoreN += 1;
    } else byDay[d].pending_n += 1;
  }
  const daily = Object.values(byDay).sort((a, b) => b.d.localeCompare(a.d)).slice(0, 14)
    .reverse().map((x) => ({ ...x, avg_score: x.scoreN ? Number((x.scoreSum / x.scoreN).toFixed(2)) : null }));
  const nurseRows = {};
  for (const f of bulk.followups) {
    nurseRows[f.nurse_id] ??= { id: f.nurse_id, done_n: 0, pending_n: 0 };
    if (f.status === 'done') nurseRows[f.nurse_id].done_n += 1;
    else nurseRows[f.nurse_id].pending_n += 1;
  }
  const userMap = Object.fromEntries((useAuthStore.getState().users || []).map((u) => [u.id, u.name]));
  const nurseAgg = Object.values(nurseRows).map((n) => ({ ...n, name: userMap[n.id] || n.id }));

  return {
    total: list.length,
    done: done.length,
    pending: list.length - done.length,
    completionRate: list.length ? Number((done.length / list.length * 100).toFixed(1)) : 0,
    gradeBands: [
      { key: 'good', label: '优(9-10分)' }, { key: 'fair', label: '良(7-8分)' }, { key: 'poor', label: '待改进(≤6分)' },
    ],
    gradeCount, reactionCount, daily,
    nurses: nurseAgg,
    filters: { date: filters.date ?? null, grade: filters.grade ?? null },
  };
}

/** 护士提交评分:成功后失效 bulk 缓存并广播数据版本,工作台/质控同步刷新 */
export async function submitFollowup(id, payload) {
  const result = await post(`/api/followups/${id}/submit`, payload);
  invalidateBulk();
  useAppStore.getState().bumpData();
  return result;
}
